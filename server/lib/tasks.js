// @ts-check

import { and, eq, exists, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import i18next from 'i18next';
import { labels, taskStatuses, tasks, tasksLabels, users } from '../db/schema.js';
import { findByIds as findLabelsByIds } from './labels.js';
import { findById as findStatusById } from './statuses.js';
import { findById as findUserById } from './users.js';

// задача ссылается на пользователей дважды, поэтому для join нужны псевдонимы
const creators = alias(users, 'creators');
const executors = alias(users, 'executors');

const selectTasks = (db) =>
  db
    .select({
      id: tasks.id,
      name: tasks.name,
      description: tasks.description,
      statusId: tasks.statusId,
      creatorId: tasks.creatorId,
      executorId: tasks.executorId,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      status: { id: taskStatuses.id, name: taskStatuses.name },
      creator: { id: creators.id, firstName: creators.firstName, lastName: creators.lastName },
      executor: { id: executors.id, firstName: executors.firstName, lastName: executors.lastName },
    })
    .from(tasks)
    .innerJoin(taskStatuses, eq(tasks.statusId, taskStatuses.id))
    .innerJoin(creators, eq(tasks.creatorId, creators.id))
    .leftJoin(executors, eq(tasks.executorId, executors.id));

const present = (row) => ({
  ...row,
  executor: row.executor?.id ? row.executor : null,
});

// условия фильтра списка задач; незаданные значения означают отсутствие ограничения
const buildFilterConditions = (db, { statusId, executorId, creatorId, labelId }) => {
  const conditions = [];

  if (statusId !== undefined) {
    conditions.push(eq(tasks.statusId, statusId));
  }
  if (executorId !== undefined) {
    conditions.push(eq(tasks.executorId, executorId));
  }
  if (creatorId !== undefined) {
    conditions.push(eq(tasks.creatorId, creatorId));
  }
  // метка связана с задачей через m2m, поэтому наличие связи проверяем подзапросом,
  // чтобы join не размножал строки задач
  if (labelId !== undefined) {
    conditions.push(
      exists(
        db
          .select({ taskId: tasksLabels.taskId })
          .from(tasksLabels)
          .where(and(eq(tasksLabels.taskId, tasks.id), eq(tasksLabels.labelId, labelId))),
      ),
    );
  }

  return conditions;
};

export const findAll = async (db, filters = {}) => {
  const conditions = buildFilterConditions(db, filters);
  const query = selectTasks(db);
  const filteredQuery = conditions.length > 0 ? query.where(and(...conditions)) : query;
  return (await filteredQuery.orderBy(tasks.id)).map(present);
};

export const findById = async (db, id) => {
  const [row] = await selectTasks(db).where(eq(tasks.id, id));
  if (!row) {
    return undefined;
  }
  const taskLabels = await db
    .select({ id: labels.id, name: labels.name })
    .from(tasksLabels)
    .innerJoin(labels, eq(tasksLabels.labelId, labels.id))
    .where(eq(tasksLabels.taskId, id))
    .orderBy(labels.id);
  return { ...present(row), labels: taskLabels };
};

const normalize = (data) => ({
  name: data.name,
  description: data.description ? data.description : null,
  statusId: Number(data.statusId),
  executorId: data.executorId ? Number(data.executorId) : null,
});

// из формы мультиселекта метки приходят массивом строк, из тестов — массивом чисел
const normalizeLabelIds = (data) => {
  const raw = data?.labelIds;
  const values = Array.isArray(raw)
    ? raw
    : raw === undefined || raw === null || raw === ''
      ? []
      : [raw];
  const ids = values
    .filter((value) => value !== '' && value !== null && value !== undefined)
    .map(Number);
  // дубликаты нарушили бы первичный ключ tasks_labels
  return [...new Set(ids)];
};

const insertLabels = async (tx, taskId, labelIds) => {
  if (labelIds.length === 0) {
    return;
  }
  await tx.insert(tasksLabels).values(labelIds.map((labelId) => ({ taskId, labelId })));
};

export const create = (db, data) =>
  db.transaction(async (tx) => {
    const [task] = await tx
      .insert(tasks)
      .values({ ...normalize(data), creatorId: data.creatorId })
      .returning({ id: tasks.id });
    await insertLabels(tx, task.id, normalizeLabelIds(data));
    return task;
  });

export const update = (db, id, data) =>
  db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({ ...normalize(data), updatedAt: new Date() })
      .where(eq(tasks.id, id));
    // набор меток задачи заменяется целиком
    await tx.delete(tasksLabels).where(eq(tasksLabels.taskId, id));
    await insertLabels(tx, id, normalizeLabelIds(data));
  });

export const remove = (db, id) =>
  db.transaction(async (tx) => {
    await tx.delete(tasksLabels).where(eq(tasksLabels.taskId, id));
    await tx.delete(tasks).where(eq(tasks.id, id));
  });

// используется, чтобы не удалить статус, на который ссылаются задачи
export const existsByStatus = async (db, statusId) => {
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.statusId, statusId))
    .limit(1);
  return Boolean(task);
};

// используется, чтобы не удалить пользователя, на которого ссылаются задачи
export const existsByUser = async (db, userId) => {
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(or(eq(tasks.creatorId, userId), eq(tasks.executorId, userId)))
    .limit(1);
  return Boolean(task);
};

// используется, чтобы не удалить метку, связанную хотя бы с одной задачей
export const existsByLabel = async (db, labelId) => {
  const [link] = await db
    .select({ taskId: tasksLabels.taskId })
    .from(tasksLabels)
    .where(eq(tasksLabels.labelId, labelId))
    .limit(1);
  return Boolean(link);
};

/**
 * Возвращает ошибки в виде { поле: [{ message }] }, пустой объект означает валидные данные.
 */
export const validate = async (db, data) => {
  const errors = {};
  const name = data?.name ?? '';

  if (name.length === 0) {
    errors.name = [{ message: i18next.t('validation.required') }];
  }

  const statusId = data?.statusId;
  if (!statusId) {
    errors.statusId = [{ message: i18next.t('validation.required') }];
  } else {
    const status = Number.isInteger(Number(statusId))
      ? await findStatusById(db, Number(statusId))
      : undefined;
    if (!status) {
      errors.statusId = [{ message: i18next.t('validation.tasks.statusNotFound') }];
    }
  }

  const executorId = data?.executorId;
  if (executorId) {
    const user = Number.isInteger(Number(executorId))
      ? await findUserById(db, Number(executorId))
      : undefined;
    if (!user) {
      errors.executorId = [{ message: i18next.t('validation.tasks.executorNotFound') }];
    }
  }

  const labelIds = normalizeLabelIds(data);
  if (labelIds.length > 0) {
    const allIdsAreValid = labelIds.every((labelId) => Number.isInteger(labelId) && labelId > 0);
    const existingLabels = allIdsAreValid ? await findLabelsByIds(db, labelIds) : [];
    const existingIds = new Set(existingLabels.map(({ id }) => id));
    if (labelIds.some((labelId) => !existingIds.has(labelId))) {
      errors.labelIds = [{ message: i18next.t('validation.tasks.labelNotFound') }];
    }
  }

  return errors;
};
