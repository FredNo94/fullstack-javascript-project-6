// @ts-check

import fastify from 'fastify';

import init from '../server/plugin.js';
import { runMigrations } from '../server/db/index.js';
import { findAll, findById } from '../server/lib/tasks.js';
import { findAll as findAllStatuses } from '../server/lib/statuses.js';
import { findAll as findAllUsers, findByEmail } from '../server/lib/users.js';
import { getTestData, prepareData } from './helpers/index.js';

describe('test tasks CRUD', () => {
  let app;
  const testData = getTestData();
  const otherUserCredentials = {
    email: testData.users.new.email,
    password: testData.users.new.password,
  };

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

    // второй пользователь нужен, чтобы проверить запрет удаления чужой задачи
    await app.inject({
      method: 'POST',
      url: app.reverse('users'),
      payload: {
        data: testData.users.new,
      },
    });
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

  const findTaskByName = async (name) => {
    const tasks = await findAll(app.db);
    return tasks.find((task) => task.name === name);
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
    const [existingTask] = await findAll(app.db);
    const tasksCount = (await findAll(app.db)).length;

    const requests = [
      { method: 'GET', url: app.reverse('tasks') },
      { method: 'GET', url: app.reverse('newTask') },
      { method: 'GET', url: app.reverse('task', { id: existingTask.id }) },
      { method: 'GET', url: app.reverse('editTask', { id: existingTask.id }) },
      { method: 'POST', url: app.reverse('tasks'), payload: { data: testData.tasks.new } },
      {
        method: 'PATCH',
        url: app.reverse('updateTask', { id: existingTask.id }),
        payload: { data: testData.tasks.updated },
      },
      { method: 'DELETE', url: app.reverse('deleteTask', { id: existingTask.id }) },
    ];
    const responses = await Promise.all(
      requests.map((request) => app.inject(/** @type {any} */ (request))),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(app.reverse('root'));
    });
    expect(await findAll(app.db)).toHaveLength(tasksCount);
    expect(await findTaskByName(testData.tasks.new.name)).toBeUndefined();
    const actualTask = await findById(app.db, existingTask.id);
    expect(actualTask?.name).toBe(existingTask.name);
  });

  it('tasks link is shown only to authenticated users', async () => {
    const anonymousResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
    });
    expect(anonymousResponse.body).not.toContain('href="/tasks"');

    const cookie = await signIn(testData.users.existing);
    const authenticatedResponse = await app.inject({
      method: 'GET',
      url: app.reverse('root'),
      cookies: cookie,
    });
    expect(authenticatedResponse.statusCode).toBe(200);
    expect(authenticatedResponse.body).toContain('href="/tasks"');
  });

  it('new page shows task form', async () => {
    const cookie = await signIn(testData.users.existing);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('newTask'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('action="/tasks"');
    expect(response.body).toContain('data[name]');
    expect(response.body).toContain('id="data_name"');
    expect(response.body).toContain('data[description]');
    expect(response.body).toContain('id="data_description"');
    expect(response.body).toContain('data[statusId]');
    expect(response.body).toContain('id="data_statusId"');
    expect(response.body).toContain('data[executorId]');
    expect(response.body).toContain('id="data_executorId"');
    // подписи полей формы
    expect(response.body).toContain('for="data_name">Name</label>');
    expect(response.body).toContain('for="data_description">Description</label>');
    expect(response.body).toContain('for="data_statusId">Status</label>');
    expect(response.body).toContain('for="data_executorId">Executor</label>');

    // в селектах есть все статусы и пользователи
    const statuses = await findAllStatuses(app.db);
    statuses.forEach((status) => {
      expect(response.body).toContain(`>${status.name}</option>`);
    });
    const users = await findAllUsers(app.db);
    users.forEach((user) => {
      expect(response.body).toContain(`>${user.firstName} ${user.lastName}</option>`);
    });
  });

  it('index shows tasks', async () => {
    const cookie = await signIn(testData.users.existing);
    const tasks = await findAll(app.db);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('tasks'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    tasks.forEach((task) => {
      expect(response.body).toContain(task.name);
      expect(response.body).toContain(`href="/tasks/${task.id}"`);
      expect(response.body).toContain(`/tasks/${task.id}/edit`);
      // чужие задачи удалять нельзя, поэтому кнопки удаления нет
      expect(response.body).not.toContain(`action="/tasks/${task.id}"`);
    });
  });

  it('create', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await findByEmail(app.db, testData.users.existing.email);
    const params = testData.tasks.new;
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('tasks'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('tasks'));
    const task = await findTaskByName(params.name);
    expect(task).toMatchObject({
      name: params.name,
      description: params.description,
      statusId: params.statusId,
      creatorId: currentUser.id,
      executorId: params.executorId,
    });
    expect(task.status.name).toBe('В работе');
    expect(`${task.executor.firstName} ${task.executor.lastName}`).toBe('Nona Murray');
    // флеш-сообщение об успешном создании
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Task created successfully');
  });

  it('create with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const tasksCount = (await findAll(app.db)).length;
    const invalidVariants = [
      // пустые поля
      {},
      // пустое название
      { ...testData.tasks.new, name: '' },
      // не выбран статус
      { ...testData.tasks.new, statusId: '' },
      // статус не является числом
      { ...testData.tasks.new, statusId: 'unknown' },
      // несуществующий статус
      { ...testData.tasks.new, statusId: 999999 },
      // несуществующий исполнитель
      { ...testData.tasks.new, executorId: 999999 },
    ];

    const responses = await Promise.all(
      invalidVariants.map((data) =>
        app.inject({
          method: 'POST',
          url: app.reverse('tasks'),
          cookies: cookie,
          payload: { data },
        }),
      ),
    );

    responses.forEach((response) => {
      expect(response.statusCode).toBe(200);
      // флеш-сообщение об ошибке
      expect(response.body).toContain('role="alert"');
      expect(response.body).toContain('Failed to create task');
      // сообщение об ошибке валидации у поля ввода
      expect(response.body).toContain('border-red-500');
    });
    expect(await findAll(app.db)).toHaveLength(tasksCount);
  });

  it('show page', async () => {
    const cookie = await signIn(testData.users.existing);
    const tasks = await findAll(app.db);
    const taskWithExecutor = tasks.find((task) => task.executor !== null);
    const taskWithoutExecutor = tasks.find((task) => task.executor === null);

    const response = await app.inject({
      method: 'GET',
      url: app.reverse('task', { id: taskWithExecutor.id }),
      cookies: cookie,
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(taskWithExecutor.name);
    expect(response.body).toContain(taskWithExecutor.description);
    expect(response.body).toContain(taskWithExecutor.status.name);
    expect(response.body).toContain(
      `${taskWithExecutor.creator.firstName} ${taskWithExecutor.creator.lastName}`,
    );
    expect(response.body).toContain(
      `${taskWithExecutor.executor.firstName} ${taskWithExecutor.executor.lastName}`,
    );
    expect(response.body).toContain(`/tasks/${taskWithExecutor.id}/edit`);

    const responseWithoutExecutor = await app.inject({
      method: 'GET',
      url: app.reverse('task', { id: taskWithoutExecutor.id }),
      cookies: cookie,
    });
    expect(responseWithoutExecutor.statusCode).toBe(200);
    expect(responseWithoutExecutor.body).toContain(taskWithoutExecutor.name);
    expect(responseWithoutExecutor.body).toContain(taskWithoutExecutor.description);
    expect(responseWithoutExecutor.body).toContain(
      `${taskWithoutExecutor.creator.firstName} ${taskWithoutExecutor.creator.lastName}`,
    );
  });

  it('edit page', async () => {
    const cookie = await signIn(testData.users.existing);
    const task = await findTaskByName('Настроить деплой');
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('editTask', { id: task.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(`action="/tasks/${task.id}"`);
    expect(response.body).toContain(`value="${task.name}"`);
    expect(response.body).toContain(task.description);
    expect(response.body).toContain('name="_method"');
    expect(response.body).toContain('value="patch"');
    // выбранный статус задачи отмечен в селекте
    expect(response.body).toContain(`<option value="${task.statusId}" selected>`);
  });

  it('update with invalid data', async () => {
    const cookie = await signIn(testData.users.existing);
    const task = await findTaskByName(testData.tasks.new.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateTask', { id: task.id }),
      cookies: cookie,
      payload: {
        data: { ...testData.tasks.updated, name: '', statusId: '' },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Failed to update task');
    expect(response.body).toContain('border-red-500');
    const actualTask = await findById(app.db, task.id);
    expect(actualTask?.name).toBe(task.name);
    expect(actualTask?.statusId).toBe(task.statusId);
  });

  it('update', async () => {
    const cookie = await signIn(testData.users.existing);
    const task = await findTaskByName(testData.tasks.new.name);
    const params = testData.tasks.updated;
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateTask', { id: task.id }),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('tasks'));
    const actualTask = await findById(app.db, task.id);
    expect(actualTask).toMatchObject({
      name: params.name,
      description: params.description,
      statusId: params.statusId,
      // пустой исполнитель очищает поле
      executorId: null,
      // создатель задачи не меняется
      creatorId: task.creatorId,
    });
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Task updated successfully');
  });

  it('update is allowed for a non-creator user', async () => {
    const cookie = await signIn(otherUserCredentials);
    const task = await findTaskByName('Настроить деплой');
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateTask', { id: task.id }),
      cookies: cookie,
      payload: {
        data: {
          name: 'Настроить деплой (обновлено)',
          description: 'Обновлённое описание',
          statusId: 3,
          executorId: 1,
        },
      },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('tasks'));
    const actualTask = await findById(app.db, task.id);
    expect(actualTask).toMatchObject({
      name: 'Настроить деплой (обновлено)',
      statusId: 3,
      executorId: 1,
      // автор задачи остался прежним
      creatorId: task.creatorId,
    });
  });

  it('delete is forbidden for a non-creator user', async () => {
    const cookie = await signIn(otherUserCredentials);
    const task = await findTaskByName(testData.tasks.updated.name);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteTask', { id: task.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('tasks'));
    expect(await findById(app.db, task.id)).toBeDefined();
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Failed to delete task');
  });

  it('delete by creator', async () => {
    const cookie = await signIn(testData.users.existing);
    const task = await findTaskByName(testData.tasks.updated.name);
    const response = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteTask', { id: task.id }),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(app.reverse('tasks'));
    expect(await findById(app.db, task.id)).toBeUndefined();
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Task deleted successfully');
  });

  it('returns 404 for unknown task', async () => {
    const cookie = await signIn(testData.users.existing);
    const unknownId = 999999;

    const showResponse = await app.inject({
      method: 'GET',
      url: app.reverse('task', { id: unknownId }),
      cookies: cookie,
    });
    expect(showResponse.statusCode).toBe(404);

    const editResponse = await app.inject({
      method: 'GET',
      url: app.reverse('editTask', { id: unknownId }),
      cookies: cookie,
    });
    expect(editResponse.statusCode).toBe(404);

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateTask', { id: unknownId }),
      cookies: cookie,
      payload: { data: testData.tasks.new },
    });
    expect(updateResponse.statusCode).toBe(404);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: app.reverse('deleteTask', { id: unknownId }),
      cookies: cookie,
    });
    expect(deleteResponse.statusCode).toBe(404);

    const nonNumericResponse = await app.inject({
      method: 'GET',
      url: '/tasks/not-a-number',
      cookies: cookie,
    });
    expect(nonNumericResponse.statusCode).toBe(404);
  });

  afterAll(async () => {
    await app.close();
  });
});
