// @ts-check

import { eq } from 'drizzle-orm';
import i18next from 'i18next';
import { users } from '../db/schema.js';
import encrypt from './secure.js';

const minPasswordLength = 3;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const findAll = (db) => db.select().from(users).orderBy(users.id);

export const findByEmail = async (db, email) => {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return user;
};

export const findById = async (db, id) => {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user;
};

export const verifyPassword = (user, password) => encrypt(password) === user.passwordDigest;

export const create = (db, { firstName, lastName, email, password }) =>
  db.insert(users).values({
    firstName,
    lastName,
    email,
    passwordDigest: encrypt(password),
  });

export const update = (db, id, { firstName, lastName, email, password }) => {
  /** @type {{ firstName: string, lastName: string, email: string, updatedAt: Date, passwordDigest?: string }} */
  const values = {
    firstName,
    lastName,
    email,
    updatedAt: new Date(),
  };

  if (password) {
    values.passwordDigest = encrypt(password);
  }

  return db.update(users).set(values).where(eq(users.id, id));
};

export const remove = (db, id) => db.delete(users).where(eq(users.id, id));

/**
 * Возвращает ошибки в виде { поле: [{ message }] }, пустой объект означает валидные данные.
 * При обновлении существующего пользователя передавайте его id в options.id:
 * email не считается занятым самим пользователем, а пустой пароль означает «не менять».
 */
export const validate = async (db, data, options = {}) => {
  const { id: currentUserId } = options;
  const errors = {};
  const firstName = data?.firstName ?? '';
  const lastName = data?.lastName ?? '';
  const email = data?.email ?? '';
  const password = data?.password ?? '';

  if (firstName.length === 0) {
    errors.firstName = [{ message: i18next.t('validation.required') }];
  }

  if (lastName.length === 0) {
    errors.lastName = [{ message: i18next.t('validation.required') }];
  }

  if (email.length === 0) {
    errors.email = [{ message: i18next.t('validation.required') }];
  } else if (!emailPattern.test(email)) {
    errors.email = [{ message: i18next.t('validation.users.emailInvalid') }];
  } else {
    const existingUser = await findByEmail(db, email);
    if (existingUser && existingUser.id !== currentUserId) {
      errors.email = [{ message: i18next.t('validation.users.emailTaken') }];
    }
  }

  // При создании пользователя пароль обязателен и проверяется на минимальную длину.
  // При обновлении пустой пароль означает, что пользователь не хочет его менять.
  const passwordRequired = currentUserId === undefined;
  if ((passwordRequired || password.length > 0) && password.length < minPasswordLength) {
    errors.password = [{ message: i18next.t('validation.users.passwordLength') }];
  }

  return errors;
};
