// @ts-check

import fastify from 'fastify';

import init from '../server/plugin.js';
import { runMigrations } from '../server/db/index.js';
import { create, findAll, findById } from '../server/lib/statuses.js';
import { getTestData, prepareData } from './helpers/index.js';

describe('test statuses CRUD', () => {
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

  const findStatusByName = async (name) => {
    const statuses = await findAll(app.db);
    return statuses.find((status) => status.name === name);
  };

  // переходим по редиректу с куки из ответа, чтобы увидеть флеш-сообщение
  const followFlash = async (response, url) => {
    const [flashCookie] = response.cookies;
    return app.inject({
      method: 'GET',
      url,
      cookies: { [flashCookie.name]: flashCookie.value },
    });
  };

  it('index is not available for anonymous users', async () => {
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('statuses'),
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('root'));
  });

  it('new is not available for anonymous users', async () => {
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('newStatus'),
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('root'));
  });

  it('create, update and delete are not available for anonymous users', async () => {
    const [existingStatus] = await findAll(app.db);
    const statusesCount = (await findAll(app.db)).length;

    const createResponse = await app.inject({
      method: 'POST',
      url: app.reverse('statuses'),
      payload: {
        data: testData.statuses.new,
      },
    });
    expect(createResponse.statusCode).toBe(302);
    expect(createResponse.headers.location).toBe(app.reverse('root'));

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: existingStatus.id }),
      payload: {
        data: testData.statuses.updated,
      },
    });
    expect(updateResponse.statusCode).toBe(302);
    expect(updateResponse.headers.location).toBe(app.reverse('root'));

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteStatus', { id: existingStatus.id }),
    });
    expect(deleteResponse.statusCode).toBe(302);
    expect(deleteResponse.headers.location).toBe(app.reverse('root'));

    expect(await findAll(app.db)).toHaveLength(statusesCount);
    expect(await findStatusByName(testData.statuses.new.name)).toBeUndefined();
    const actualStatus = await findById(app.db, existingStatus.id);
    expect(actualStatus?.name).toBe(existingStatus.name);
  });

  it('statuses link is shown only to authenticated users', async () => {
    const anonymousResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
    });
    expect(anonymousResponse.body).not.toContain('href="/statuses"');

    const cookie = await signIn(testData.users.existing);
    const authenticatedResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
      cookies: cookie,
    });
    expect(authenticatedResponse.statusCode).toBe(200);
    expect(authenticatedResponse.body).toContain('href="/statuses"');
  });

  it('new page shows status form', async () => {
    const cookie = await signIn(testData.users.existing);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('newStatus'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('action="/statuses"');
    expect(response.body).toContain('data[name]');
    expect(response.body).toContain('id="data_name"');
  });

  it('index shows statuses with actions for any authenticated user', async () => {
    const cookie = await signIn(testData.users.existing);
    const statuses = await findAll(app.db);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('statuses'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    statuses.forEach((status) => {
      expect(response.body).toContain(status.name);
      expect(response.body).toContain(`/statuses/${status.id}/edit`);
      expect(response.body).toContain(`action="/statuses/${status.id}"`);
    });
  });

  it('create', async () => {
    const cookie = await signIn(testData.users.existing);
    const params = testData.statuses.new;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('statuses'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('statuses'));
    const status = await findStatusByName(params.name);
    expect(status).toMatchObject(params);
    // флеш-сообщение об успешном создании
    const indexResponse = await followFlash(response, app.reverse('statuses'));
    expect(indexResponse.body).toContain('Статус успешно создан');
  });

  it('create with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const statusesCount = (await findAll(app.db)).length;
    const invalidVariants = [
      // пустые поля
      {},
      // пустое название
      { name: '' },
    ];

    const responses = await Promise.all(
      invalidVariants.map((data) =>
        app.inject({
          method: 'POST',
          url: app.reverse('statuses'),
          cookies: cookie,
          payload: { data },
        }),
      ),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(200);
      // флеш-сообщение об ошибке
      expect(response.body).toContain('role="alert"');
      expect(response.body).toContain('Не удалось создать статус');
      // сообщение об ошибке валидации у поля ввода
      expect(response.body).toContain('border-red-500');
    });
    expect(await findAll(app.db)).toHaveLength(statusesCount);
  });

  it('create with duplicate name', async () => {
    const cookie = await signIn(testData.users.existing);
    const params = testData.statuses.new;
    const statusesCount = (await findAll(app.db)).length;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('statuses'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось создать статус');
    expect(response.body).toContain('Статус с таким наименованием уже существует');
    expect(await findAll(app.db)).toHaveLength(statusesCount);
  });

  it('update to a name of another status', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.new.name);
    // имя уже занято другим статусом из фикстур
    const [anotherStatus] = await findAll(app.db);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: status.id }),
      cookies: cookie,
      payload: {
        data: { name: anotherStatus.name },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось изменить статус');
    expect(response.body).toContain('Статус с таким наименованием уже существует');
    const actualStatus = await findById(app.db, status.id);
    expect(actualStatus?.name).toBe(status.name);
  });

  it('update keeps own name', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.new.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: status.id }),
      cookies: cookie,
      payload: {
        data: { name: status.name },
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('statuses'));
    const actualStatus = await findById(app.db, status.id);
    expect(actualStatus?.name).toBe(status.name);
  });

  it('edit page', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.new.name);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editStatus', { id: status.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(status.name);
    expect(response.body).toContain(`action="/statuses/${status.id}"`);
    expect(response.body).toContain('name="_method"');
    expect(response.body).toContain('value="patch"');
  });

  it('update with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.new.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: status.id }),
      cookies: cookie,
      payload: {
        data: { name: '' },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось изменить статус');
    expect(response.body).toContain('border-red-500');
    const actualStatus = await findById(app.db, status.id);
    expect(actualStatus?.name).toBe(status.name);
  });

  it('update', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.new.name);
    const params = testData.statuses.updated;
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: status.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('statuses'));
    const actualStatus = await findById(app.db, status.id);
    expect(actualStatus?.name).toBe(params.name);
    const indexResponse = await followFlash(response, app.reverse('statuses'));
    expect(indexResponse.body).toContain('Статус успешно изменён');
  });

  it('delete', async () => {
    const cookie = await signIn(testData.users.existing);
    const status = await findStatusByName(testData.statuses.updated.name);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteStatus', { id: status.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('statuses'));
    expect(await findById(app.db, status.id)).toBeUndefined();
    const indexResponse = await followFlash(response, app.reverse('statuses'));
    expect(indexResponse.body).toContain('Статус успешно удалён');
  });

  it('delete is forbidden for a status linked to a task', async () => {
    const cookie = await signIn(testData.users.existing);
    // первый статус из фикстур используется задачами из фикстур
    const [status] = await findAll(app.db);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteStatus', { id: status.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('statuses'));
    expect(await findById(app.db, status.id)).toBeDefined();
    const indexResponse = await followFlash(response, app.reverse('statuses'));
    expect(indexResponse.body).toContain('Не удалось удалить статус');
  });

  it('database rejects a status with a duplicate name', async () => {
    const [existingStatus] = await findAll(app.db);
    // 23505 — нарушение ограничения уникальности в PostgreSQL
    await expect(create(app.db, { name: existingStatus.name })).rejects.toMatchObject({
      cause: { code: '23505' },
    });
  });

  it('returns 404 for unknown status', async () => {
    const cookie = await signIn(testData.users.existing);
    const unknownId = 999999;

    const editResponse = await app.inject({
      method: 'GET',
      url: app.reverse('editStatus', { id: unknownId }),
      cookies: cookie,
    });
    expect(editResponse.statusCode).toBe(404);

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateStatus', { id: unknownId }),
      cookies: cookie,
      payload: { data: testData.statuses.new },
    });
    expect(updateResponse.statusCode).toBe(404);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteStatus', { id: unknownId }),
      cookies: cookie,
    });
    expect(deleteResponse.statusCode).toBe(404);

    const nonNumericResponse = await app.inject({
      method: 'GET',
      url: '/statuses/not-a-number/edit',
      cookies: cookie,
    });
    expect(nonNumericResponse.statusCode).toBe(404);
  });

  afterAll(async () => {
    await app.close();
  });
});
