// @ts-check

import * as Sentry from '@sentry/node';

// Sentry инициализируется до создания приложения: интеграция с Fastify перехватывает
// ошибки обработчиков маршрутов через диагностический канал.
// Без SENTRY_DSN коллектор отключён — локально и в тестах ошибки никуда не отправляются.
const dsn = process.env.SENTRY_DSN;
const mode = process.env.NODE_ENV || 'development';

if (dsn) {
  Sentry.init({
    dsn,
    environment: mode,
    integrations: [Sentry.fastifyIntegration()],
    // В Jest Sentry не может зарегистрировать runtime-инъекции диагностических каналов и пишет
    // предупреждение, а трейсинг в проекте не используется — в тестах инъекции отключаем
    enableRuntimeChannelInjection: mode !== 'test',
  });
}
