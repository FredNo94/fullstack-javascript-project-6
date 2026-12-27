// @ts-check

import fastify from 'fastify';

import init from '../server/plugin.js';
import { runMigrations } from '../server/db/index.js';
import { create, findAll, findById } from '../server/lib/tasks.js';
import { findAll as findAllLabels } from '../server/lib/labels.js';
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

    // после редиректа гость видит сообщение о необходимости авторизации
    const [anonymousResponse] = responses;
    const flashResponse = await followFlash(anonymousResponse, app.reverse('root'));
    expect(flashResponse.statusCode).toBe(200);
    expect(flashResponse.body).toContain('Доступ запрещён! Пожалуйста, авторизируйтесь.');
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
    // метки выбираются из мультиселекта
    expect(response.body).toContain('data[labelIds]');
    expect(response.body).toContain('id="data_labelIds"');
    expect(response.body).toContain('multiple');
    // подписи полей формы
    expect(response.body).toContain('for="data_name">Наименование</label>');
    expect(response.body).toContain('for="data_description">Описание</label>');
    expect(response.body).toContain('for="data_statusId">Статус</label>');
    expect(response.body).toContain('for="data_executorId">Исполнитель</label>');
    expect(response.body).toContain('for="data_labelIds">Метки</label>');

    // в селектах есть все статусы, пользователи и метки
    const statuses = await findAllStatuses(app.db);
    statuses.forEach((status) => {
      expect(response.body).toContain(`>${status.name}</option>`);
    });
    const users = await findAllUsers(app.db);
    users.forEach((user) => {
      expect(response.body).toContain(`>${user.firstName} ${user.lastName}</option>`);
    });
    const labels = await findAllLabels(app.db);
    labels.forEach((label) => {
      expect(response.body).toContain(`>${label.name}</option>`);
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
      // кнопка удаления есть у всех задач: запрет на удаление чужой задачи проверяет сервер
      expect(response.body).toContain(`action="/tasks/${task.id}"`);
    });
  });

  it('index shows filter form', async () => {
    const cookie = await signIn(testData.users.existing);
    const response = await app.inject({
      method: 'GET',
      url: app.reverse('tasks'),
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('action="/tasks" method="get"');
    // селекты фильтра: статус, исполнитель и метка
    expect(response.body).toContain('id="data_status" name="statusId"');
    expect(response.body).toContain('for="data_status">Статус</label>');
    expect(response.body).toContain('id="data_executor" name="executorId"');
    expect(response.body).toContain('for="data_executor">Исполнитель</label>');
    expect(response.body).toContain('id="data_label" name="labelId"');
    expect(response.body).toContain('for="data_label">Метка</label>');
    // чекбокс «только мои задачи» и кнопка «показать»
    expect(response.body).toContain('id="data_isCreatorUser" name="isCreatorUser"');
    expect(response.body).toContain('Только мои задачи');
    expect(response.body).toContain('value="Показать"');

    const statuses = await findAllStatuses(app.db);
    statuses.forEach((status) => {
      expect(response.body).toContain(`>${status.name}</option>`);
    });
    const users = await findAllUsers(app.db);
    users.forEach((user) => {
      expect(response.body).toContain(`>${user.firstName} ${user.lastName}</option>`);
    });
    const labels = await findAllLabels(app.db);
    labels.forEach((label) => {
      expect(response.body).toContain(`>${label.name}</option>`);
    });
  });

  it('index filters tasks', async () => {
    const cookie = await signIn(testData.users.existing);
    const tasksUrl = app.reverse('tasks');
    // у задач из фикстур разные статусы, исполнители и метки
    const fixturesTasks = await findAll(app.db);
    const taskNames = fixturesTasks.map(({ name }) => name);

    const expectVisibleTasks = (response, visibleTaskNames) => {
      expect(response.statusCode).toBe(200);
      const visibleNames = taskNames.filter((name) => visibleTaskNames.includes(name));
      const hiddenNames = taskNames.filter((name) => !visibleTaskNames.includes(name));
      visibleNames.forEach((name) => expect(response.body).toContain(name));
      hiddenNames.forEach((name) => expect(response.body).not.toContain(name));
    };

    expectVisibleTasks(
      await app.inject({ method: 'GET', url: `${tasksUrl}?statusId=1`, cookies: cookie }),
      ['Подготовить отчёт'],
    );
    expectVisibleTasks(
      await app.inject({ method: 'GET', url: `${tasksUrl}?executorId=3`, cookies: cookie }),
      ['Починить фильтр задач'],
    );
    expectVisibleTasks(
      await app.inject({ method: 'GET', url: `${tasksUrl}?labelId=2`, cookies: cookie }),
      ['Настроить деплой'],
    );
    // условия фильтра объединяются
    expectVisibleTasks(
      await app.inject({
        method: 'GET',
        url: `${tasksUrl}?statusId=1&executorId=1&labelId=1`,
        cookies: cookie,
      }),
      ['Подготовить отчёт'],
    );
    expectVisibleTasks(
      await app.inject({
        method: 'GET',
        url: `${tasksUrl}?statusId=1&executorId=3`,
        cookies: cookie,
      }),
      [],
    );
  });

  it('index filters tasks by creator', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await findByEmail(app.db, testData.users.existing.email);
    const tasksUrl = app.reverse('tasks');
    const fixturesTasks = await findAll(app.db);

    // у текущего пользователя нет задач из фикстур
    const emptyResponse = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?isCreatorUser=on`,
      cookies: cookie,
    });
    expect(emptyResponse.statusCode).toBe(200);
    fixturesTasks.forEach((task) => {
      expect(emptyResponse.body).not.toContain(task.name);
    });

    const created = await create(app.db, {
      name: 'Задача текущего пользователя',
      description: 'Описание',
      statusId: 1,
      executorId: null,
      labelIds: [],
      creatorId: currentUser.id,
    });
    const response = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?isCreatorUser=on`,
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Задача текущего пользователя');
    expect(response.body).toContain(`href="/tasks/${created.id}"`);
    fixturesTasks.forEach((task) => {
      expect(response.body).not.toContain(task.name);
    });
  });

  it('index keeps filter values in form', async () => {
    const cookie = await signIn(testData.users.existing);
    const tasksUrl = app.reverse('tasks');
    const response = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?statusId=1&executorId=1&labelId=1&isCreatorUser=on`,
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    // выбранные значения остаются в форме после отправки
    expect(response.body).toContain('<option value="1" selected>В работе</option>');
    expect(response.body).toContain('<option value="1" selected>Elbert Abshire</option>');
    expect(response.body).toContain('<option value="1" selected>Важное</option>');
    expect(response.body).toContain(
      'id="data_isCreatorUser" name="isCreatorUser" type="checkbox" value="on" checked>',
    );

    // пустые и некорректные значения фильтра игнорируются
    const invalidResponse = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?statusId=unknown&executorId=0&labelId=&isCreatorUser=`,
      cookies: cookie,
    });
    expect(invalidResponse.statusCode).toBe(200);
    const tasks = await findAll(app.db);
    tasks.forEach((task) => {
      expect(invalidResponse.body).toContain(task.name);
    });
  });

  it('index filters tasks by label without duplicates', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await findByEmail(app.db, testData.users.existing.email);
    const tasksUrl = app.reverse('tasks');

    // задача сразу с двумя метками не должна выводиться дважды при фильтре по одной из них
    const created = await create(app.db, {
      name: 'Задача с двумя метками',
      description: '',
      statusId: 3,
      executorId: null,
      labelIds: [1, 3],
      creatorId: currentUser.id,
    });
    const response = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?labelId=1`,
      cookies: cookie,
    });

    expect(response.statusCode).toBe(200);
    const occurrences = response.body.split(`href="/tasks/${created.id}"`).length - 1;
    expect(occurrences).toBe(1);
    // метка есть только у этих задач, поэтому остальные не выводятся
    expect(response.body).toContain('Подготовить отчёт');
    expect(response.body).toContain('Задача с двумя метками');
    expect(response.body).not.toContain('Настроить деплой');
    expect(response.body).not.toContain('Починить фильтр задач');
  });

  it('index combines creator filter with other filters', async () => {
    const cookie = await signIn(testData.users.existing);
    const currentUser = await findByEmail(app.db, testData.users.existing.email);
    const otherUser = (await findAllUsers(app.db)).find((user) => user.id !== currentUser.id);
    const tasksUrl = app.reverse('tasks');

    const myTask = await create(app.db, {
      name: 'Моя задача в работе',
      description: '',
      statusId: 1,
      executorId: 1,
      labelIds: [2],
      creatorId: currentUser.id,
    });
    // такая же задача другого автора нужна, чтобы проверить чекбокс вместе с остальными фильтрами
    const otherTask = await create(app.db, {
      name: 'Чужая задача в работе',
      description: '',
      statusId: 1,
      executorId: 1,
      labelIds: [2],
      creatorId: otherUser.id,
    });

    const filteredResponse = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?statusId=1&executorId=1&labelId=2&isCreatorUser=on`,
      cookies: cookie,
    });
    expect(filteredResponse.statusCode).toBe(200);
    expect(filteredResponse.body).toContain('Моя задача в работе');
    expect(filteredResponse.body).toContain(`href="/tasks/${myTask.id}"`);
    expect(filteredResponse.body).not.toContain('Чужая задача в работе');
    expect(filteredResponse.body).not.toContain(`href="/tasks/${otherTask.id}"`);

    // без чекбокса под те же фильтры подходят задачи обоих авторов
    const allResponse = await app.inject({
      method: 'GET',
      url: `${tasksUrl}?statusId=1&executorId=1&labelId=2`,
      cookies: cookie,
    });
    expect(allResponse.statusCode).toBe(200);
    expect(allResponse.body).toContain('Моя задача в работе');
    expect(allResponse.body).toContain('Чужая задача в работе');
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
    // выбранные метки сохранились
    const taskDetails = await findById(app.db, task.id);
    expect(taskDetails.labels.map(({ id }) => id)).toEqual(params.labelIds);
    expect(taskDetails.labels.map(({ name }) => name)).toEqual(['Важное', 'Документация']);
    // флеш-сообщение об успешном создании
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Задача успешно создана');
  });

  it('create ignores duplicate labels', async () => {
    const cookie = await signIn(testData.users.existing);
    const params = {
      ...testData.tasks.new,
      name: 'Задача с дублями меток',
      labelIds: [1, 1, 3, 3],
    };
    const response = await app.inject({
      method: 'POST',
      url: app.reverse('tasks'),
      cookies: cookie,
      payload: {
        data: params,
      },
    });

    expect(response.statusCode).toBe(302);
    const task = await findTaskByName(params.name);
    const taskDetails = await findById(app.db, task.id);
    // связь с меткой создаётся один раз
    expect(taskDetails.labels.map(({ id }) => id)).toEqual([1, 3]);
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
      // несуществующая метка
      { ...testData.tasks.new, labelIds: [999999] },
      // метка не является числом
      { ...testData.tasks.new, labelIds: ['unknown'] },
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
      expect(response.body).toContain('Не удалось создать задачу');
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
    // метки задачи выводятся бейджами рядом со статусом
    const taskDetails = await findById(app.db, taskWithExecutor.id);
    expect(taskDetails.labels.length).toBeGreaterThan(0);
    taskDetails.labels.forEach((label) => {
      expect(response.body).toContain(
        `<span class="rounded bg-sky-500 px-2 py-0.5 text-sm font-medium text-white">${label.name}</span>`,
      );
    });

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
    const foundTask = await findTaskByName('Настроить деплой');
    const task = await findById(app.db, foundTask.id);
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
    // выбранные метки задачи отмечены в мультиселекте
    expect(response.body).toContain('name="data[labelIds]"');
    expect(response.body).toContain('multiple');
    task.labels.forEach((label) => {
      expect(response.body).toContain(
        `<option value="${label.id}" selected>${label.name}</option>`,
      );
    });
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
    expect(response.body).toContain('Не удалось изменить задачу');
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
    // набор меток задачи заменён на выбранный в форме
    expect(actualTask.labels.map(({ id }) => id)).toEqual(params.labelIds);
    const indexResponse = await followFlash(response, app.reverse('tasks'));
    expect(indexResponse.body).toContain('Задача успешно изменена');
  });

  it('update with unknown label', async () => {
    const cookie = await signIn(testData.users.existing);
    const task = await findTaskByName(testData.tasks.updated.name);
    const response = await app.inject({
      method: 'PATCH',
      url: app.reverse('updateTask', { id: task.id }),
      cookies: cookie,
      payload: {
        data: { ...testData.tasks.updated, labelIds: [999999] },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('Не удалось изменить задачу');
    expect(response.body).toContain('Метка не найдена');
    // набор меток задачи не изменился
    const actualTask = await findById(app.db, task.id);
    expect(actualTask.labels.map(({ id }) => id)).toEqual(testData.tasks.updated.labelIds);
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
          labelIds: [3],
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
    expect(actualTask.labels.map(({ id }) => id)).toEqual([3]);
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
    expect(indexResponse.body).toContain('Задачу может удалить только её автор');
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
    expect(indexResponse.body).toContain('Задача успешно удалена');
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
