-- Колонки добавляются с временным DEFAULT, чтобы миграция прошла на базе,
-- где уже есть пользователи, зарегистрированные до шага 4. После заполнения
-- DEFAULT снимается: схема остаётся строгой (NOT NULL без значения по умолчанию).
ALTER TABLE "users" ADD COLUMN "first_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "first_name" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "last_name" DROP DEFAULT;