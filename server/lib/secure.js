// @ts-check

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

// Стоимость bcrypt: число раундов хеширования. В тестах понижается через BCRYPT_ROUNDS
// (см. jest.setup.js), потому что проверяется логика, а не стойкость хеша.
const rounds = Number.parseInt(process.env.BCRYPT_ROUNDS ?? '', 10) || 10;

// Старый формат заготовки курса: SHA-256 без соли, 64 hex-символа
const legacyDigestPattern = /^[0-9a-f]{64}$/;

export const isLegacyDigest = (digest) =>
  typeof digest === 'string' && legacyDigestPattern.test(digest);

/** Хеширует пароль bcrypt-ом: у каждого хеша своя случайная соль */
export const hashPassword = (password) => bcrypt.hash(password, rounds);

/**
 * Проверяет пароль по сохранённому хешу.
 * Поддерживает bcrypt-хеши и старые SHA-256 (чтобы существующие пользователи
 * могли войти до тех пор, пока хеш не будет заменён на bcrypt).
 */
export const checkPassword = async (password, digest) => {
  if (typeof password !== 'string' || password.length === 0 || typeof digest !== 'string') {
    return false;
  }

  if (isLegacyDigest(digest)) {
    const actual = crypto.createHash('sha256').update(password).digest();
    return crypto.timingSafeEqual(actual, Buffer.from(digest, 'hex'));
  }

  try {
    return await bcrypt.compare(password, digest);
  } catch {
    return false;
  }
};
