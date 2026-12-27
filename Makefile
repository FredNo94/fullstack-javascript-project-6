setup: prepare install build db-migrate

# Создаёт .env из .env.example со случайным SESSION_KEY (если .env ещё нет)
prepare:
	node -e "const fs=require('node:fs');if(fs.existsSync('.env'))process.exit(0);const key=require('node:crypto').randomBytes(32).toString('hex');const content=fs.readFileSync('.env.example','utf8').split('\n').map((line)=>line.startsWith('SESSION_KEY=')?'SESSION_KEY='+key:line).join('\n');fs.writeFileSync('.env',content);"

install:
	npm install

db-migrate:
	node server/db/migrate.js

db-generate:
	npx drizzle-kit generate

build:
	npm run build

# Бэкенд и пересборка стилей идут параллельно с подписанным выводом; падение одного гасит оба
start:
	npx concurrently -k -n backend,frontend "make start-backend" "make start-frontend"

start-backend:
	npm start -- --watch --verbose-watch --ignore-watch='node_modules .git .pglite'

start-frontend:
	npx vite build --watch

lint:
	npx oxlint --deny-warnings && npx oxfmt --check

test:
	npm test -s
