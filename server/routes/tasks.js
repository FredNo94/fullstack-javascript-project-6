// @ts-check

import _ from 'lodash';
import i18next from 'i18next';
import { create, findAll, findById, remove, update, validate } from '../lib/tasks.js';
import { findAll as findAllLabels } from '../lib/labels.js';
import { findAll as findAllStatuses } from '../lib/statuses.js';
import { findAll as findAllUsers } from '../lib/users.js';

const getTaskId = (req) => Number(req.params.id);
const getCurrentUserId = (req) => _.get(req, 'user.id', null);
const getFormData = (req) => _.get(req.body, 'data', {});

const findTargetTaskId = (req, reply) => {
  const taskId = getTaskId(req);
  if (!Number.isInteger(taskId)) {
    reply.callNotFound();
    return null;
  }
  return taskId;
};

const getFullName = (user) => `${user.firstName} ${user.lastName}`.trim();

const getQueryValue = (query, name) => {
  const value = query[name];
  return Array.isArray(value) ? value[0] : value;
};

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
};

// чекбокс «Только мои задачи» отправляет значение «on», когда отмечен
const parseFlag = (value) => {
  if (value === undefined || value === null) {
    return false;
  }
  return !['', '0', 'false', 'off'].includes(String(value).toLowerCase());
};

// значения фильтра из query-строки: пустые и некорректные значения игнорируются
const getFilter = (req) => {
  const query = req.query ?? {};
  return {
    statusId: parseId(getQueryValue(query, 'statusId')),
    executorId: parseId(getQueryValue(query, 'executorId')),
    labelId: parseId(getQueryValue(query, 'labelId')),
    isCreatorUser: parseFlag(getQueryValue(query, 'isCreatorUser')),
  };
};

// варианты для селектов «Статус», «Исполнитель» и «Метка» в форме задачи и в фильтре списка
const getSelectOptions = async (app) => {
  const [statuses, users, allLabels] = await Promise.all([
    findAllStatuses(app.db),
    findAllUsers(app.db),
    findAllLabels(app.db),
  ]);
  return {
    statusOptions: statuses.map(({ id, name }) => ({ value: id, label: name })),
    userOptions: users.map((user) => ({ value: user.id, label: getFullName(user) })),
    labelOptions: allLabels.map(({ id, name }) => ({ value: id, label: name })),
  };
};

export default (app) => {
  // Задачи доступны только залогиненным пользователям
  const options = (name) => ({ name, preValidation: app.authenticate });

  app
    .get('/tasks', options('tasks'), async (req, reply) => {
      const filter = getFilter(req);
      const currentUserId = getCurrentUserId(req);
      const [tasks, selectOptions] = await Promise.all([
        findAll(app.db, {
          statusId: filter.statusId,
          executorId: filter.executorId,
          labelId: filter.labelId,
          // «Только мои задачи» ограничивает выборку задачами, где текущий пользователь — автор
          creatorId: filter.isCreatorUser ? currentUserId : undefined,
        }),
        getSelectOptions(app),
      ]);
      reply.render('tasks/index', { tasks, filter, currentUserId, ...selectOptions });
      return reply;
    })
    .get('/tasks/new', options('newTask'), async (_req, reply) => {
      const selectOptions = await getSelectOptions(app);
      reply.render('tasks/new', { task: {}, errors: {}, ...selectOptions });
      return reply;
    })
    .get('/tasks/:id/edit', options('editTask'), async (req, reply) => {
      const taskId = findTargetTaskId(req, reply);
      if (taskId === null) {
        return reply;
      }

      const task = await findById(app.db, taskId);
      if (!task) {
        return reply.callNotFound();
      }

      const selectOptions = await getSelectOptions(app);
      const taskWithLabelIds = { ...task, labelIds: task.labels.map(({ id }) => id) };
      reply.render('tasks/edit', { task: taskWithLabelIds, errors: {}, ...selectOptions });
      return reply;
    })
    .get('/tasks/:id', options('task'), async (req, reply) => {
      const taskId = findTargetTaskId(req, reply);
      if (taskId === null) {
        return reply;
      }

      const task = await findById(app.db, taskId);
      if (!task) {
        return reply.callNotFound();
      }

      reply.render('tasks/show', { task, currentUserId: getCurrentUserId(req) });
      return reply;
    })
    .post('/tasks', options('createTask'), async (req, reply) => {
      const data = getFormData(req);
      const errors = await validate(app.db, data);

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.tasks.create.error'));
        const selectOptions = await getSelectOptions(app);
        reply.render('tasks/new', { task: data, errors, ...selectOptions });
        return reply;
      }

      // создателем задачи всегда становится текущий пользователь
      await create(app.db, { ...data, creatorId: getCurrentUserId(req) });
      req.flash('info', i18next.t('flash.tasks.create.success'));
      reply.redirect(app.reverse('tasks'));
      return reply;
    })
    .patch('/tasks/:id', options('updateTask'), async (req, reply) => {
      const taskId = findTargetTaskId(req, reply);
      if (taskId === null) {
        return reply;
      }

      const task = await findById(app.db, taskId);
      if (!task) {
        return reply.callNotFound();
      }

      const data = getFormData(req);
      const errors = await validate(app.db, data);

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.tasks.update.error'));
        const selectOptions = await getSelectOptions(app);
        reply.render('tasks/edit', { task: { ...data, id: taskId }, errors, ...selectOptions });
        return reply;
      }

      await update(app.db, taskId, data);
      req.flash('info', i18next.t('flash.tasks.update.success'));
      reply.redirect(app.reverse('tasks'));
      return reply;
    })
    .delete('/tasks/:id', options('deleteTask'), async (req, reply) => {
      const taskId = findTargetTaskId(req, reply);
      if (taskId === null) {
        return reply;
      }

      const task = await findById(app.db, taskId);
      if (!task) {
        return reply.callNotFound();
      }

      // удалять задачу может только её создатель
      if (task.creatorId !== getCurrentUserId(req)) {
        req.flash('error', i18next.t('flash.tasks.delete.error'));
        reply.redirect(app.reverse('tasks'));
        return reply;
      }

      await remove(app.db, taskId);
      req.flash('info', i18next.t('flash.tasks.delete.success'));
      reply.redirect(app.reverse('tasks'));
      return reply;
    });
};
