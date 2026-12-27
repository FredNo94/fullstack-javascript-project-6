// @ts-check

import _ from 'lodash';
import crypto from 'node:crypto';
import fastify from 'fastify';

import init from '../server/plugin.js';
import { checkPassword, isLegacyDigest } from '../server/lib/secure.js';
import { users } from '../server/db/schema.js';
import { runMigrations } from '../server/db/index.js';
import { findAll, findByEmail, findById } from '../server/lib/users.js';
import { getTestData, prepareData } from './helpers/index.js';

describe('test users CRUD', () => {
  let app;
  const testData = getTestData();

  beforeAll(async () => {
    app = fastify({
      exposeHeadRoutes: false,
      logger: { target: 'pino-pretty' },
    });
    await init(app);

    // TODO: пока один раз перед тестами
    // тесты не должны зависеть друг от друга
    // перед каждым тестом выполняем миграции
    // и заполняем БД тестовыми данными
    await runMigrations(app.db);
    await prepareData(app);
  });

  const signIn = async (credentials) => {
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('session'),
      payload: {
        data: credentials,
      },
    });
    expect(response.statusCode).toBe(302);
    const [sessionCookie] = response.cookies;
    return { [sessionCookie.name]: sessionCookie.value };
  };

  const getExistingUser = async () => {
    const user = await findByEmail(app.db, testData.users.existing.email);
    return /** @type {any} */ (user);
  };

  const getUpdatedUser = async () => {
    const user = await findByEmail(app.db, testData.users.updated.email);
    return /** @type {any} */ (user);
  };

  const getOtherUser = async (currentUser) => {
    const users = await findAll(app.db);
    return /** @type {any} */ (users.find((user) => user.id !== currentUser.id));
  };

  it('index is available for anonymous users', async () => {
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
    });

    expect(response.statusCode).toBe(200);
    const users = await findAll(app.db);
    users.forEach(({ email }) => expect(response.body).toContain(email));
    // анонимному пользователю кнопки действий не показываются
    expect(response.body).not.toContain('/edit');
  });

  it('new', async () => {
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('newUser'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('data[firstName]');
    expect(response.body).toContain('data[lastName]');
    expect(response.body).toContain('data[email]');
    expect(response.body).toContain('data[password]');
  });

  it('create', async () => {
    const params = testData.users.new;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('users'),
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    const user = await findByEmail(app.db, params.email);
    expect(user).toMatchObject(_.omit(params, 'password'));
    // пароль хранится bcrypt-хешем со своей солью, а не SHA-256
    const digest = user?.passwordDigest ?? '';
    expect(digest.startsWith('$2')).toBe(true);
    await expect(checkPassword(params.password, digest)).resolves.toBe(true);
    await expect(checkPassword('another-password', digest)).resolves.toBe(false);
  });

  it('create with invalid data', async () => {
    const usersCount = (await findAll(app.db)).length;
    const invalidVariants = [
      // пустые поля
      {},
      // некорректный email
      { ...testData.users.new, email: 'invalid-email' },
      // email уже занят
      { ...testData.users.new, email: testData.users.existing.email },
      // слишком короткий пароль
      { ...testData.users.new, password: '12' },
    ];

    const responses = await Promise.all(
      invalidVariants.map((data) =>
        app.inject({
          method: 'POST',
          url: app.reverse('users'),
          payload: { data },
        }),
      ),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(200);
      // флеш-сообщение об ошибке
      expect(response.body).toContain('role="alert"');
      // сообщение об ошибке валидации у поля ввода
      expect(response.body).toContain('border-red-500');
    });
    expect(await findAll(app.db)).toHaveLength(usersCount);
    expect(await findByEmail(app.db, testData.users.new.email)).toMatchObject({
      email: testData.users.new.email,
    });
  });

  it('index shows actions to authenticated users and hides them from anonymous', async () => {
    const cookie = await signIn(testData.users.existing);
    const users = await findAll(app.db);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    // кнопки есть у всех строк: запрет на действия с чужим пользователем проверяет сервер
    users.forEach((user) => {
      expect(response.body).toContain(`/users/${user.id}/edit`);
      expect(response.body).toContain(`action="/users/${user.id}"`);
    });

    const anonymousResponse = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
    });

    expect(anonymousResponse.statusCode).toBe(200);
    users.forEach((user) => {
      expect(anonymousResponse.body).not.toContain(`/users/${user.id}/edit`);
      expect(anonymousResponse.body).not.toContain(`action="/users/${user.id}"`);
    });
  });

  it('edit is not available for anonymous users', async () => {
    const currentUser = await getExistingUser();
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editUser', { id: currentUser.id }),
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('root'));
  });

  it('edit is forbidden for another user', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const otherUser = await getOtherUser(currentUser);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editUser', { id: otherUser.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    // на странице списка пользователей показывается флеш-сообщение о запрете
    const [flashCookie] = response.cookies;
    const indexResponse = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
      cookies: { [flashCookie.name]: flashCookie.value },
    });
    expect(indexResponse.body).toContain(
      'Вы не можете редактировать или удалять другого пользователя',
    );
  });

  it('edit own profile', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editUser', { id: currentUser.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(currentUser.email);
    expect(response.body).toContain(currentUser.firstName);
    expect(response.body).toContain(`action="/users/${currentUser.id}"`);
  });

  it('update with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateUser', { id: currentUser.id }),
      cookies: cookie,
      payload: {
        data: { ...testData.users.updated, firstName: '', email: 'invalid-email' },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('border-red-500');
    const actualUser = await findById(app.db, currentUser.id);
    expect(actualUser?.email).toBe(currentUser.email);
    expect(actualUser?.firstName).toBe(currentUser.firstName);
  });

  it('update is forbidden for another user', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const otherUser = await getOtherUser(currentUser);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateUser', { id: otherUser.id }),
      cookies: cookie,
      payload: {
        data: testData.users.updated,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    const actualOtherUser = await findById(app.db, otherUser.id);
    expect(actualOtherUser).toMatchObject({
      firstName: otherUser.firstName,
      lastName: otherUser.lastName,
      email: otherUser.email,
      passwordDigest: otherUser.passwordDigest,
    });
  });

  it('delete is forbidden for another user', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const otherUser = await getOtherUser(currentUser);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteUser', { id: otherUser.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    expect(await findById(app.db, otherUser.id)).toBeDefined();
  });

  it('update own profile', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await getExistingUser();
    const params = testData.users.updated;
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateUser', { id: currentUser.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    const actualUser = await findById(app.db, currentUser.id);
    expect(actualUser).toMatchObject(_.omit(params, 'password'));
    await expect(checkPassword(params.password, actualUser?.passwordDigest ?? '')).resolves.toBe(
      true,
    );
    // старый email больше не используется
    expect(await findByEmail(app.db, testData.users.existing.email)).toBeUndefined();
  });

  it('update own profile does not treat own email as taken', async () => {
    const cookie = await signIn(testData.users.updated);
    const currentUser = await getUpdatedUser();
    const params = { ...testData.users.updated, firstName: 'Larry Jr' };
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateUser', { id: currentUser.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    const actualUser = await findById(app.db, currentUser.id);
    expect(actualUser?.firstName).toBe('Larry Jr');
    expect(actualUser?.email).toBe(testData.users.updated.email);
  });

  it('update own profile without password keeps the old password', async () => {
    const cookie = await signIn(testData.users.updated);
    const currentUser = await getUpdatedUser();
    const params = { ...testData.users.updated, lastName: 'Changed', password: '' };
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateUser', { id: currentUser.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    const actualUser = await findById(app.db, currentUser.id);
    expect(actualUser?.lastName).toBe('Changed');
    expect(actualUser?.passwordDigest).toBe(currentUser.passwordDigest);
  });

  it('delete own profile', async () => {
    const cookie = await signIn(testData.users.updated);
    const currentUser = await getUpdatedUser();
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteUser', { id: currentUser.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    expect(await findById(app.db, currentUser.id)).toBeUndefined();

    // после удаления аккаунта сессия перестаёт действовать
    const indexResponse = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
      cookies: cookie,
    });
    expect(indexResponse.statusCode).toBe(200);
    expect(indexResponse.body).not.toContain(`/users/${currentUser.id}/edit`);
  });

  it('cannot delete a user linked to a task', async () => {
    const cookie = await signIn(testData.users.new);
    const currentUser = await findByEmail(app.db, testData.users.new.email);
    // пользователь создаёт задачу и становится связан с ней как автор
    const createResponse = await app.inject({
      method: 'POST',
      url: app.reverse('tasks'),
      cookies: cookie,
      payload: {
        data: {
          name: 'Задача пользователя',
          description: '',
          statusId: 1,
          executorId: '',
        },
      },
    });
    expect(createResponse.statusCode).toBe(302);

    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteUser', { id: currentUser.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('users'));
    // пользователь не удалён, а флеш-сообщение говорит об ошибке
    expect(await findById(app.db, currentUser.id)).toBeDefined();
    const [flashCookie] = response.cookies;
    const indexResponse = await app.inject({
      method: 'GET',
      url: app.reverse('users'),
      cookies: { [flashCookie.name]: flashCookie.value },
    });
    expect(indexResponse.body).toContain('Не удалось удалить пользователя');
  });

  it('signs in a user with a legacy sha256 digest and upgrades it to bcrypt', async () => {
    const legacyPassword = 'legacy-password';
    const email = 'legacy_user@example.com';
    await app.db.insert(users).values({
      firstName: 'Legacy',
      lastName: 'User',
      email,
      passwordDigest: crypto.createHash('sha256').update(legacyPassword).digest('hex'),
    });
    const legacyUser = await findByEmail(app.db, email);
    expect(isLegacyDigest(legacyUser?.passwordDigest ?? '')).toBe(true);

    // неверный пароль не пускает и не трогает хеш
    const failedResponse = await app.inject({
      method: 'POST',
      url: app.reverse('session'),
      payload: { data: { email, password: 'wrong-password' } },
    });
    expect(failedResponse.statusCode).toBe(200);
    const failedUser = await findByEmail(app.db, email);
    expect(isLegacyDigest(failedUser?.passwordDigest ?? '')).toBe(true);

    // верный пароль пускает: хеш прозрачно заменяется на bcrypt
    await signIn({ email, password: legacyPassword });
    const upgradedDigest = (await findByEmail(app.db, email))?.passwordDigest ?? '';
    expect(isLegacyDigest(upgradedDigest)).toBe(false);
    await expect(checkPassword(legacyPassword, upgradedDigest)).resolves.toBe(true);

    // повторный вход работает уже по bcrypt-хешу
    await signIn({ email, password: legacyPassword });
  });

  afterAll(async () => {
    await app.close();
  });
});
