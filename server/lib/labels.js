// @ts-check

import { eq, inArray } from 'drizzle-orm';
import i18next from 'i18next';
import { labels } from '../db/schema.js';

export const findAll = (db) => db.select().from(labels).orderBy(labels.id);

export const findById = async (db, id) => {
  const [label] = await db.select().from(labels).where(eq(labels.id, id));
  return label;
};

export const findByIds = (db, ids) =>
  db.select({ id: labels.id }).from(labels).where(inArray(labels.id, ids));

export const findByName = async (db, name) => {
  const [label] = await db.select().from(labels).where(eq(labels.name, name));
  return label;
};

export const create = (db, { name }) => db.insert(labels).values({ name });

export const update = (db, id, { name }) =>
  db.update(labels).set({ name, updatedAt: new Date() }).where(eq(labels.id, id));

export const remove = (db, id) => db.delete(labels).where(eq(labels.id, id));

/**
 * Возвращает ошибки в виде { поле: [{ message }] }, пустой объект означает валидные данные.
 * При обновлении существующей метки передавайте её id в options.id:
 * имя не считается занятым самой меткой.
 */
export const validate = async (db, data, options = {}) => {
  const { id: currentLabelId } = options;
  const errors = {};
  const name = data?.name ?? '';

  if (name.length === 0) {
    errors.name = [{ message: i18next.t('validation.required') }];
  } else {
    const existingLabel = await findByName(db, name);
    if (existingLabel && existingLabel.id !== currentLabelId) {
      errors.name = [{ message: i18next.t('validation.labels.nameTaken') }];
    }
  }

  return errors;
};
