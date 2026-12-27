# Менеджер задач (JS)

[![CI](https://github.com/FredNo94/fullstack-javascript-project-6/actions/workflows/ci.yml/badge.svg)](https://github.com/FredNo94/fullstack-javascript-project-6/actions/workflows/ci.yml)
[![hexlet-check](https://github.com/FredNo94/fullstack-javascript-project-6/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/FredNo94/fullstack-javascript-project-6/actions)

На практике узнаете про проектирование баз данных, PaaS, мониторинг ошибок, Vite, ORM, фреймворк Fastify, шаблонизацию и Tailwind CSS.

Учебный проект Хекслета: https://ru.hexlet.io/programs/fullstack-javascript
Как это должно работать: https://files.hexlet.app/a/0rk6cs


## Стек

- JavaScript, Node.js 24+
- Fastify, Eta, i18next (интерфейс русский, как в демонстрационном проекте; переводы — в `server/locales/`, английский — fallback)
- Аутентификация: `@fastify/passport` + `@fastify/secure-session`, пароли — bcrypt (`bcryptjs`)
- Drizzle ORM, PostgreSQL (локально — встроенный PGlite)
- Tailwind CSS, Vite
- Sentry (`@sentry/node`) — сбор ошибок в продакшене
- Jest, oxlint, oxfmt

## Установка

Нужен Node.js 24 или новее и GNU Make. Для локальной работы отдельная база не требуется: без `DATABASE_URL` приложение использует встроенный PGlite и хранит данные в каталоге `.pglite/`.

```bash
git clone https://github.com/FredNo94/fullstack-javascript-project-6.git
cd fullstack-javascript-project-6
make setup
```

`make setup` создаёт `.env` из `.env.example` (если его ещё нет) со случайным `SESSION_KEY`, ставит зависимости, собирает стили и применяет миграции. Переменные окружения описаны в `.env.example`: `SESSION_KEY` — ключ шифрования сессионных cookie, `DATABASE_URL` — строка подключения к PostgreSQL (в продакшене обязательна), `SENTRY_DSN` — DSN коллектора ошибок (без него Sentry отключён).

## Использование

```bash
make start   # сервер и сборка стилей в watch-режиме, http://localhost:3000
make test    # тесты
make lint    # линтер и проверка форматирования
make build   # сборка стилей в dist/
```

## Деплой

Приложение развёрнуто на Render: <https://fullstack-javascript-project-6-ye1h.onrender.com>

Render собирает сервис по `Dockerfile` (образ `node:26-slim`): на этапе сборки ставятся зависимости и собираются стили, при старте контейнера `npm start` применяет миграции и запускает сервер на `0.0.0.0`.

Переменные окружения сервиса на Render:

- `DATABASE_URL` — строка подключения к PostgreSQL (Render Postgres)
- `SESSION_KEY` — ключ шифрования сессионных cookie: 32 случайных байта в hex. Сгенерировать свой: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Значение из репозитория не используйте; после смены ключа все сессии сбрасываются
- `SENTRY_DSN` — DSN проекта Sentry: ошибки приложения (ответы 5xx и необработанные исключения) отправляются в коллектор. DSN — секрет, поэтому задаётся только в переменных окружения, не в репозитории. Без переменной Sentry выключен.

## Безопасность

- Пароли хранятся только в виде bcrypt-хешей (`server/lib/secure.js`, пакет `bcryptjs` — чистый JavaScript, без нативной сборки): у каждого хеша своя случайная соль, стоимость — 10 раундов (в тестах понижается через `BCRYPT_ROUNDS`). Старые хеши SHA-256 из заготовки курса поддерживаются: при успешном входе пароль прозрачно перехешируется в bcrypt (`verifyCredentials` в `server/lib/users.js`).
- `SESSION_KEY` и `SENTRY_DSN` — секреты: в репозитории только пустые плейсхолдеры в `.env.example`, боевые значения задаются в `.env` локально и в Environment на Render. Без `SESSION_KEY` приложение не падает, а генерирует случайный ключ на процесс (сессии не переживут перезапуск) и пишет предупреждение в лог.

## Мониторинг ошибок

Sentry подключается в `server/instrument.js`, который импортируется первым в `server/plugin.js`. Интеграция с Fastify (`Sentry.fastifyIntegration()`) перехватывает ошибки обработчиков маршрутов и отправляет события в коллектор; ответы 3xx/4xx не отправляются. Значение `SENTRY_DSN` читается из переменных окружения при старте приложения.

DSN — секрет: он задаётся только в переменных окружения (в `.env` локально и в Environment на Render) и не коммитится в репозиторий. Чтобы ошибки отправлялись и при локальном запуске, добавьте `SENTRY_DSN` в `.env`; тесты его игнорируют (`jest.setup.js` удаляет переменную), поэтому события из тестов в коллектор не попадают.

Проверка доставки на задеплоенном сервисе: временно бросьте исключение в любом обработчике маршрута, откройте страницу и убедитесь, что событие появилось в Sentry, после чего уберите исключение. Интеграционный тест `__tests__/sentry.test.js` проверяет отправку ошибок на локальный коллектор без внешнего сервиса.

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы обучения с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.
