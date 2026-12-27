// @ts-check

// Тесты не должны отправлять события в боевой Sentry, даже если SENTRY_DSN задан в .env.
// Тест доставки (__tests__/sentry.test.js) выставляет свой DSN локального коллектора сам.
delete process.env.SENTRY_DSN;

// В тестах bcrypt работает с минимальной стоимостью: проверяется логика, а не стойкость хеша
process.env.BCRYPT_ROUNDS ||= '4';
