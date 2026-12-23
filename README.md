# Менеджер задач (JS)

[![hexlet-check](https://github.com/FredNo94/fullstack-javascript-project-6/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/FredNo94/fullstack-javascript-project-6/actions)

На практике узнаете про проектирование баз данных, PaaS, мониторинг ошибок, Vite, ORM, фреймворк Fastify, шаблонизацию и Tailwind CSS.

Учебный проект Хекслета: https://ru.hexlet.io/programs/fullstack-javascript
Как это должно работать: https://files.hexlet.app/a/0rk6cs


## Стек

- JavaScript, Node.js 24+
- Fastify, Eta, i18next
- Drizzle ORM, PostgreSQL (локально — встроенный PGlite)
- Tailwind CSS, Vite
- Jest, oxlint, oxfmt

## Установка

Нужен Node.js 24 или новее и GNU Make. Для локальной работы отдельная база не требуется: без `DATABASE_URL` приложение использует встроенный PGlite и хранит данные в каталоге `.pglite/`.

```bash
git clone https://github.com/FredNo94/fullstack-javascript-project-6.git
cd fullstack-javascript-project-6
make setup
```

`make setup` создаёт `.env` из `.env.example` (если его ещё нет), ставит зависимости, собирает стили и применяет миграции. Переменные окружения описаны в `.env.example`: `SESSION_KEY` — ключ для подписи сессий, `DATABASE_URL` — строка подключения к PostgreSQL (в продакшене обязательна).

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
- `SESSION_KEY` — случайная строка длиной не меньше 32 байт

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы обучения с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.
