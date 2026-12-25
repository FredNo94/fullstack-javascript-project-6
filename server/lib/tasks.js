// @ts-check

import { eq, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import i18next from 'i18next';
import { taskStatuses, tasks, users } from '../db/schema.js';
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

export const findAll = async (db) => (await selectTasks(db).orderBy(tasks.id)).map(present);

export const findById = async (db, id) => {
  const [row] = await selectTasks(db).where(eq(tasks.id, id));
  return row ? present(row) : undefined;
};

const normalize = (data) => ({
  name: data.name,
  description: data.description ? data.description : null,
  statusId: Number(data.statusId),
  executorId: data.executorId ? Number(data.executorId) : null,
});

export const create = (db, data) =>
  db.insert(tasks).values({ ...normalize(data), creatorId: data.creatorId });

export const update = (db, id, data) =>
  db
    .update(tasks)
    .set({ ...normalize(data), updatedAt: new Date() })
    .where(eq(tasks.id, id));

export const remove = (db, id) => db.delete(tasks).where(eq(tasks.id, id));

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

  return errors;
};
