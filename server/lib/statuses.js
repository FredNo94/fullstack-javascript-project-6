// @ts-check

import { eq } from 'drizzle-orm';
import i18next from 'i18next';
import { taskStatuses } from '../db/schema.js';

export const findAll = (db) => db.select().from(taskStatuses).orderBy(taskStatuses.id);

export const findById = async (db, id) => {
  const [status] = await db.select().from(taskStatuses).where(eq(taskStatuses.id, id));
  return status;
};

export const create = (db, { name }) => db.insert(taskStatuses).values({ name });

export const update = (db, id, { name }) =>
  db.update(taskStatuses).set({ name, updatedAt: new Date() }).where(eq(taskStatuses.id, id));

export const remove = (db, id) => db.delete(taskStatuses).where(eq(taskStatuses.id, id));

/**
 * Возвращает ошибки в виде { поле: [{ message }] }, пустой объект означает валидные данные.
 */
export const validate = (data) => {
  const errors = {};
  const name = data?.name ?? '';

  if (name.length === 0) {
    errors.name = [{ message: i18next.t('validation.required') }];
  }

  return errors;
};
