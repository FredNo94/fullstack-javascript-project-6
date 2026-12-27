// @ts-check

import { eq } from 'drizzle-orm';
import i18next from 'i18next';
import { users } from '../db/schema.js';
import { checkPassword, hashPassword, isLegacyDigest } from './secure.js';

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

/**
 * Проверяет пару email/пароль и возвращает пользователя или null.
 * Старые SHA-256 хеши (формат заготовки курса) принимаются, а при успешном входе
 * прозрачно заменяются на bcrypt — так существующие пользователи сохраняют доступ.
 */
export const verifyCredentials = async (db, email, password) => {
  const user = await findByEmail(db, email);
  if (!user || !(await checkPassword(password, user.passwordDigest))) {
    return null;
  }

  if (isLegacyDigest(user.passwordDigest)) {
    const passwordDigest = await hashPassword(password);
    await db.update(users).set({ passwordDigest }).where(eq(users.id, user.id));
  }

  return user;
};

export const create = async (db, { firstName, lastName, email, password }) =>
  db.insert(users).values({
    firstName,
    lastName,
    email,
    passwordDigest: await hashPassword(password),
  });

export const update = async (db, id, { firstName, lastName, email, password }) => {
  /** @type {{ firstName: string, lastName: string, email: string, updatedAt: Date, passwordDigest?: string }} */
  const values = {
    firstName,
    lastName,
    email,
    updatedAt: new Date(),
  };

  if (password) {
    values.passwordDigest = await hashPassword(password);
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
