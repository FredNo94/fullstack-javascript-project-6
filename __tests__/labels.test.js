// @ts-check

import fastify from 'fastify';

import init from '../server/plugin.js';
import { runMigrations } from '../server/db/index.js';
import { create, findAll, findById } from '../server/lib/labels.js';
import { getTestData, prepareData } from './helpers/index.js';

describe('test labels CRUD', () => {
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

  const findLabelByName = async (name) => {
    const labels = await findAll(app.db);
    return labels.find((label) => label.name === name);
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

  it('routes are not available for anonymous users', async () => {
    const [existingLabel] = await findAll(app.db);
    const labelsCount = (await findAll(app.db)).length;

    const requests = [
      { method: 'GET', url: app.reverse('labels') },
      { method: 'GET', url: app.reverse('newLabel') },
      { method: 'GET', url: app.reverse('editLabel', { id: existingLabel.id }) },
      { method: 'POST', url: app.reverse('labels'), payload: { data: testData.labels.new } },
      {
        method: 'PATCH',
        url: app.reverse('updateLabel', { id: existingLabel.id }),
        payload: { data: testData.labels.updated },
      },
      { method: 'DELETE', url: app.reverse('deleteLabel', { id: existingLabel.id }) },
    ];
    const responses = await Promise.all(
      requests.map((request) => app.inject(/** @type {any} */ (request))),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(app.reverse('root'));
    });
    expect(await findAll(app.db)).toHaveLength(labelsCount);
    expect(await findLabelByName(testData.labels.new.name)).toBeUndefined();
    const actualLabel = await findById(app.db, existingLabel.id);
    expect(actualLabel?.name).toBe(existingLabel.name);
  });

  it('labels link is shown only to authenticated users', async () => {
    const anonymousResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
    });
    expect(anonymousResponse.body).not.toContain('href="/labels"');

    const cookie = await signIn(testData.users.existing);
    const authenticatedResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
      cookies: cookie,
    });
    expect(authenticatedResponse.statusCode).toBe(200);
    expect(authenticatedResponse.body).toContain('href="/labels"');
  });

  it('new page shows label form', async () => {
    const cookie = await signIn(testData.users.existing);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('newLabel'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('action="/labels"');
    expect(response.body).toContain('data[name]');
    expect(response.body).toContain('id="data_name"');
  });

  it('index shows labels with actions for any authenticated user', async () => {
    const cookie = await signIn(testData.users.existing);
    const labels = await findAll(app.db);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('labels'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('href="/labels/new"');
    labels.forEach((label) => {
      expect(response.body).toContain(label.name);
      expect(response.body).toContain(`/labels/${label.id}/edit`);
      expect(response.body).toContain(`action="/labels/${label.id}"`);
    });
  });

  it('create', async () => {
    const cookie = await signIn(testData.users.existing);
    const params = testData.labels.new;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('labels'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('labels'));
    const label = await findLabelByName(params.name);
    expect(label).toMatchObject(params);
    // флеш-сообщение об успешном создании
    const indexResponse = await followFlash(response, app.reverse('labels'));
    expect(indexResponse.body).toContain('Метка успешно создана');
  });

  it('create with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const labelsCount = (await findAll(app.db)).length;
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
          url: app.reverse('labels'),
          cookies: cookie,
          payload: { data },
        }),
      ),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(200);
      // флеш-сообщение об ошибке
      expect(response.body).toContain('role="alert"');
      expect(response.body).toContain('Не удалось создать метку');
      // сообщение об ошибке валидации у поля ввода
      expect(response.body).toContain('border-red-500');
    });
    expect(await findAll(app.db)).toHaveLength(labelsCount);
  });

  it('create with duplicate name', async () => {
    const cookie = await signIn(testData.users.existing);
    const params = testData.labels.new;
    const labelsCount = (await findAll(app.db)).length;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('labels'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось создать метку');
    expect(response.body).toContain('Метка с таким наименованием уже существует');
    expect(await findAll(app.db)).toHaveLength(labelsCount);
  });

  it('update to a name of another label', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.new.name);
    // имя уже занято другой меткой из фикстур
    const [anotherLabel] = await findAll(app.db);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateLabel', { id: label.id }),
      cookies: cookie,
      payload: {
        data: { name: anotherLabel.name },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось изменить метку');
    expect(response.body).toContain('Метка с таким наименованием уже существует');
    const actualLabel = await findById(app.db, label.id);
    expect(actualLabel?.name).toBe(label.name);
  });

  it('update keeps own name', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.new.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateLabel', { id: label.id }),
      cookies: cookie,
      payload: {
        data: { name: label.name },
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('labels'));
    const actualLabel = await findById(app.db, label.id);
    expect(actualLabel?.name).toBe(label.name);
  });

  it('edit page', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.new.name);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editLabel', { id: label.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(label.name);
    expect(response.body).toContain(`action="/labels/${label.id}"`);
    expect(response.body).toContain('name="_method"');
    expect(response.body).toContain('value="patch"');
  });

  it('update with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.new.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateLabel', { id: label.id }),
      cookies: cookie,
      payload: {
        data: { name: '' },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось изменить метку');
    expect(response.body).toContain('border-red-500');
    const actualLabel = await findById(app.db, label.id);
    expect(actualLabel?.name).toBe(label.name);
  });

  it('update', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.new.name);
    const params = testData.labels.updated;
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateLabel', { id: label.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('labels'));
    const actualLabel = await findById(app.db, label.id);
    expect(actualLabel?.name).toBe(params.name);
    const indexResponse = await followFlash(response, app.reverse('labels'));
    expect(indexResponse.body).toContain('Метка успешно изменена');
  });

  it('delete', async () => {
    const cookie = await signIn(testData.users.existing);
    const label = await findLabelByName(testData.labels.updated.name);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteLabel', { id: label.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('labels'));
    expect(await findById(app.db, label.id)).toBeUndefined();
    const indexResponse = await followFlash(response, app.reverse('labels'));
    expect(indexResponse.body).toContain('Метка успешно удалена');
  });

  it('delete is forbidden for a label linked to a task', async () => {
    const cookie = await signIn(testData.users.existing);
    // первая метка из фикстур связана с задачей из фикстур
    const [label] = await findAll(app.db);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteLabel', { id: label.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('labels'));
    expect(await findById(app.db, label.id)).toBeDefined();
    const indexResponse = await followFlash(response, app.reverse('labels'));
    expect(indexResponse.body).toContain('Не удалось удалить метку');
  });

  it('database rejects a label with a duplicate name', async () => {
    const [existingLabel] = await findAll(app.db);
    // 23505 — нарушение ограничения уникальности в PostgreSQL
    await expect(create(app.db, { name: existingLabel.name })).rejects.toMatchObject({
      cause: { code: '23505' },
    });
  });

  it('returns 404 for unknown label', async () => {
    const cookie = await signIn(testData.users.existing);
    const unknownId = 999999;

    const editResponse = await app.inject({
      method: 'GET',
      url: app.reverse('editLabel', { id: unknownId }),
      cookies: cookie,
    });
    expect(editResponse.statusCode).toBe(404);

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateLabel', { id: unknownId }),
      cookies: cookie,
      payload: { data: testData.labels.new },
    });
    expect(updateResponse.statusCode).toBe(404);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteLabel', { id: unknownId }),
      cookies: cookie,
    });
    expect(deleteResponse.statusCode).toBe(404);

    const nonNumericResponse = await app.inject({
      method: 'GET',
      url: '/labels/not-a-number/edit',
      cookies: cookie,
    });
    expect(nonNumericResponse.statusCode).toBe(404);
  });

  afterAll(async () => {
    await app.close();
  });
});
