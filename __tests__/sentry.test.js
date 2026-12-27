// @ts-check

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import http from 'node:http';
import fastify from 'fastify';

const originalDsn = process.env.SENTRY_DSN;
// Доставка события может занимать несколько секунд, поэтому ждём с запасом
const deliveryTimeout = 20000;

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const waitFor = async (predicate, timeout = deliveryTimeout) => {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeout) {
      throw new Error('Коллектор не получил событие');
    }
    await sleep(20);
  }
};

describe('sentry', () => {
  /** @type {http.Server} */
  let collector;
  /** @type {string[]} */
  const payloads = [];
  let app;
  /** @type {typeof import('@sentry/node')} */
  let Sentry;

  // Sentry шлёт в коллектор разные конверты: события об ошибках, сессии, client reports.
  // Событием об ошибке считаем только конверт с элементом события.
  const errorEvents = () => payloads.filter((payload) => /"type"\s*:\s*"event"/.test(payload));

  beforeAll(async () => {
    // Локальный коллектор заменяет Sentry: принимает события по DSN и складывает их в payloads
    collector = http.createServer((req, res) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        payloads.push(body);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
      });
    });
    await new Promise((resolve) => {
      collector.listen(0, '127.0.0.1', () => resolve(undefined));
    });
    const address = collector.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Не удалось определить порт коллектора');
    }

    // Как и fastify-cli, создаём приложение до подключения плагина
    app = fastify({ exposeHeadRoutes: false, logger: false });
    app.get('/__test-error', async () => {
      throw new Error('Sentry test failure');
    });

    // DSN читается при импорте плагина, поэтому задаём его до импорта
    process.env.SENTRY_DSN = `http://publickey@127.0.0.1:${address.port}/1`;
    const { default: init } = await import('../server/plugin.js');
    Sentry = await import('@sentry/node');
    await init(app);
    await app.ready();
  }, 30000);

  it('отправляет в коллектор ошибки обработчиков маршрутов', async () => {
    const res = await app.inject({ method: 'GET', url: '/__test-error' });
    expect(res.statusCode).toBe(500);

    await Sentry.flush(2000);
    await waitFor(() => errorEvents().length > 0);
    expect(errorEvents()).toHaveLength(1);
    expect(errorEvents()[0]).toContain('Sentry test failure');
  }, 30000);

  it('не отправляет в коллектор ответы 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/wrong-path' });
    expect(res.statusCode).toBe(404);

    await Sentry.flush(500);
    await sleep(1000);
    expect(errorEvents()).toHaveLength(1);
  }, 30000);

  afterAll(async () => {
    await app.close();
    await Sentry.close(500);
    await new Promise((resolve) => {
      collector.close(() => resolve(undefined));
    });
    if (originalDsn === undefined) {
      delete process.env.SENTRY_DSN;
    } else {
      process.env.SENTRY_DSN = originalDsn;
    }
  });
});
