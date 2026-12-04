# Creitivika — платформа школы программирования (MVP)

Одно окно ученика: **Python IDE с настоящим запуском кода** и **Scratch 3.0** на одном экране.
Код ученика исполняется в одноразовом Docker-контейнере, вывод стримится в браузер по WebSocket.

```
┌──────────────────────────── браузер ────────────────────────────┐
│  Next.js 14 (App Router)                                        │
│  ├─ Header: переключатель Python IDE / Scratch 3.0              │
│  ├─ LessonPanel: теория + задание урока                         │
│  ├─ PythonWorkspace: Monaco + терминал                          │
│  └─ ScratchWorkspace: <iframe> scratch-gui (локально)           │
└───────────────┬─────────────────────────────────┬───────────────┘
                │ ws://host:4000/ws               │ https (iframe)
                ▼                                 ▼
┌───────────────────────────┐            ┌──────────────────┐
│ Express + ws + dockerode  │            │ scratch-gui      │
│  один контейнер на сессию │            │ (iframe)         │
└───────────────┬───────────┘            └──────────────────┘
                │ Docker API (/var/run/docker.sock)
                ▼
┌──────────────────────────────────────────┐
│ creitivika/python-sandbox:3.11           │
│ python:3.11-slim + requests, telebot,    │
│ colorama · non-root · 128 МБ · 0.5 CPU · │
│ без LAN · read-only rootfs · TTL 5 мин   │
└──────────────────────────────────────────┘
```

## Стек

| Часть | Технологии |
| --- | --- |
| `frontend/` | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, `@monaco-editor/react` |
| `backend/` | Node.js 20, Express 4, `ws`, `dockerode`, TypeScript (`tsx` в dev) |
| `backend/sandbox/` | `python:3.11-slim` + `requests`, `pyTelegramBotAPI`, `colorama` |

## Требования

- Node.js **20+** и npm 10+;
- Docker Engine/Desktop **20.10+**, доступный процессу бэкенда через `/var/run/docker.sock`;
- 2 ГБ RAM и ~1 ГБ диска на образ песочницы (плюс кэш `pip`).

> В окружении без Docker сервер запускается и отдаёт `503` на `/api/health`,
> а IDE показывает понятную ошибку «Docker-демон недоступен» вместо падения.

## Быстрый старт (разработка)

```bash
cd creitivika

# 1. Зависимости
npm run install:all

# 2. Образ песочницы (один раз, ~2–3 минуты)
npm run sandbox:build

# 3. Конфигурация
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local

# 4. Запуск (два терминала)
npm run dev:backend    # http://localhost:4000
npm run dev:frontend   # http://localhost:3000
```

Откройте <http://localhost:3000>, вставьте токен от `@BotFather` и нажмите «▶ Запустить» —
`print()` и трейсбеки появятся в терминале справа (или снизу на узких экранах).

Проверка готовности бэкенда:

```bash
curl -s localhost:4000/health      # {"ok":true,...}            — процесс жив
curl -s localhost:4000/api/health  # 200 + docker/image ready   — можно запускать код
```

### Hotkeys

- `Ctrl/Cmd + Enter` — запустить код;
- кнопки «■ Остановить» и «Сбросить» — остановка контейнера и возврат шаблона.

### Панели и их размеры

- перегородка между заданием и рабочей областью тянется мышью или пальцем (на экранах ≥1024px);
- перегородка между редактором и консолью меняет высоту консоли;
- кнопки в правой части шапки скрывают блок задания и рабочую область целиком;
- кнопка «Консоль» в тулбаре редактора скрывает и возвращает вывод программы;
- выбранные размеры и видимость запоминаются в `localStorage` (`creitivika:layout:*`,
  `creitivika:python:*`); двойной клик по перегородке или `Home` на ней возвращает
  размер по умолчанию.

## Запуск в Docker Compose

```bash
docker compose build
docker compose up -d
```

- `frontend` — <http://localhost:3000>, собирается в standalone-режиме;
- `backend` — <http://localhost:4000>, монтирует `/var/run/docker.sock` и создаёт
  контейнеры-песочницы на хосте.

Перед сборкой соберите образ песочницы на **хосте**:

```bash
npm run sandbox:build
```

Если платформа доступна не с `localhost`, передайте адрес бэкенда при сборке фронтенда:

```bash
docker compose build --build-arg NEXT_PUBLIC_WS_URL=ws://192.168.0.10:4000/ws frontend
```

## Продакшен-сборка локально

```bash
npm run build                                   # backend tsc + frontend next build
node backend/dist/index.js                      # API на :4000
cd frontend && node .next/standalone/server.js  # UI на :3000
```

`next start` с `output: "standalone"` работает, но выдаёт предупреждение —
для продакшена используйте `server.js` из `.next/standalone` (как в Dockerfile).
Статику и `public/` нужно скопировать рядом: `cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/`.

## Переменные окружения

### backend/.env

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT` / `HOST` | `4000` / `0.0.0.0` | HTTP + WebSocket сервер |
| `WS_PATH` | `/ws` | Путь WebSocket |
| `CORS_ORIGINS` | `*` | Список origin через запятую (проверяется и для WS) |
| `DOCKER_SOCKET` | `/var/run/docker.sock` | Сокет Docker (или `DOCKER_HOST=tcp://…`) |
| `SANDBOX_IMAGE` | `creitivika/python-sandbox:3.11` | Образ песочницы |
| `SANDBOX_NETWORK` / `SANDBOX_SUBNET` | `creitivika-sandbox` / `172.31.240.0/24` | Изолированная bridge-сеть |
| `SANDBOX_BLOCK_LAN` | `true` | Блокировка RFC1918 через `DOCKER-USER` (нужен root/iptables) |
| `SANDBOX_MEMORY` | `128m` | Лимит RAM (= swap, swap запрещён) |
| `SANDBOX_CPUS` | `0.5` | Лимит CPU |
| `SANDBOX_PIDS_LIMIT` | `128` | Лимит процессов |
| `SANDBOX_TTL_MS` | `300000` | Время жизни контейнера (5 мин) |
| `SANDBOX_MAX_OUTPUT` | `1m` | Лимит вывода на один запуск |
| `SANDBOX_MAX_CONCURRENT` | `8` | Одновременных контейнеров на бэкенд |
| `MAX_CODE_BYTES` | `256k` | Лимит размера кода ученика |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Graceful shutdown |

### frontend/.env.local

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `NEXT_PUBLIC_WS_URL` | — | Полный адрес WS, например `ws://192.168.0.10:4000/ws` |
| `NEXT_PUBLIC_WS_PORT` | `4000` | Порт WS, если `NEXT_PUBLIC_WS_URL` не задан |
| `NEXT_PUBLIC_SCRATCH_URL` | `/scratch/index.html` | Адрес редактора Scratch в iframe (см. ниже) |

## Scratch 3.0: почему локальная сборка

Онлайн-редакторы сознательно **не встраиваются в iframe**:

| Редактор | Что мешает |
| --- | --- |
| `https://turbowarp.org/editor` | в `src/playground/render-interface.jsx` есть `const isInvalidEmbed = window.parent !== window`; внутри рамки вместо редактора рисуется «Invalid TurboWarp Embed» (URL-параметром это не обходится) |
| `https://scratch.mit.edu/projects/editor/` | `X-Frame-Options: SAMEORIGIN` |

Поэтому вкладка Scratch грузит **собственную сборку scratch-gui** из
`frontend/public/scratch` (по умолчанию `NEXT_PUBLIC_SCRATCH_URL=/scratch/index.html`).
Если сборки нет, вкладка показывает инструкцию, а TurboWarp открывается кнопкой
«в новой вкладке».

Сборка одной командой (интернет нужен один раз, ~2 ГБ диска, 10–20 минут):

```bash
npm run scratch:build --prefix frontend   # клонирует scratch-gui в .cache/ и собирает в public/scratch
```

Ручной вариант:

```bash
git clone https://github.com/scratchfoundation/scratch-gui.git
cd scratch-gui && npm install && npm run build
cp -r build/* ../creitivika/frontend/public/scratch/
```

`webpack` в scratch-gui собирает статику с `publicPath: "auto"`, поэтому сборка
корректно работает из подкаталога `/scratch/`, а COOP/COEP для этого пути выдаёт
`next.config.mjs`. Готовая сборка занимает ~275 МБ и в git не попадает
(`frontend/public/scratch/*` в `.gitignore`). `next start` запоминает список файлов
`public/` при старте — после сборки перезапустите сервер (`next dev` подхватывает их сам).
Другой адрес редактора (внешний хост, отдельный статический сервер) задаётся через
`NEXT_PUBLIC_SCRATCH_URL`.

Файл `frontend/public/scratch/README.md` повторяет эту инструкцию.
Обе среды остаются смонтированными: переключение вкладок не сбрасывает проект Scratch
и не рвёт WebSocket-сессию Python.

> Сборка `scratch-gui` попадает в Docker-образ фронтенда как есть — достаточно положить её
> в `frontend/public/scratch` **до** `docker compose build` и передать
> `--build-arg NEXT_PUBLIC_SCRATCH_URL=/scratch/index.html`.

## WebSocket-протокол

Один JSON на сообщение, путь `/ws`.

Клиент → сервер:

```jsonc
{ "type": "run", "code": "print('hi')" }
{ "type": "stop" }
{ "type": "ping" }
```

Сервер → клиент:

```jsonc
{ "type": "hello", "sessionId": "…", "sandbox": { "image": "…", "ttlMs": 300000, "maxCodeBytes": 262144, "memoryBytes": 134217728, "nanoCpus": 500000000 } }
{ "type": "status", "status": "idle" | "starting" | "running" | "stopping" }
{ "type": "started", "containerId": "…", "name": "creitivika-run-…", "ttlMs": 300000, "startedAt": 1710000000000 }
{ "type": "output", "data": "…", "stream": "stdout" | "stderr" }
{ "type": "exit", "code": 0, "reason": "exited", "message": "…" }
{ "type": "error", "code": "docker-unavailable", "message": "…" }
{ "type": "pong", "at": 1710000000000 }
```

`reason` в `exit`: `exited` (само завершилось), `stopped` (кнопка), `timeout` (TTL),
`output-limit` (превышен лимит вывода), `disconnect` (закрылась вкладка), `error`.
`code` в `error`: `bad-message`, `bad-code`, `code-too-large`, `empty-code`,
`docker-unavailable`, `image-missing`, `capacity`, `internal`.

## Безопасность песочницы

Что сделано:

- **Один запуск = один контейнер**, удаляется сразу после завершения (`remove force`),
  плюс страховки: TTL 5 мин, закрытие WebSocket, reaper для осиротевших контейнеров (раз в 60 с).
- **Ресурсы**: 128 МБ RAM без swap, 0.5 CPU, 128 PID, лимит файловых дескрипторов.
- **Файловая система**: `ReadonlyRootfs`, `tmpfs` на `/tmp` и `/sandbox` по 16 МБ,
  процесс работает от uid 1000, `CapDrop: ALL`, `no-new-privileges`.
- **Сеть**: отдельная bridge-сеть `creitivika-sandbox` с выключенным ICC — контейнеры учеников
  не видят друг друга. Доступ к локальной сети хоста блокируется правилами `DOCKER-USER`
  для RFC1918 (требует прав на iptables; при их отсутствии сервер пишет предупреждение),
  при этом DNS (53/tcp и 53/udp) разрешён — иначе в школах с локальным резолвером
  не работали бы ни `requests`, ни Telegram API.
- **Ввод/вывод**: код передаётся base64-строкой в `python -u -c` (никакого shell и экранирования),
  вывод ограничен 1 МБ на запуск, ANSI-последовательности вырезаются на клиенте.
- **Протокол**: `maxPayload` у WebSocket, проверка origin по `CORS_ORIGINS`, ping/pong с обрывом
  мёртвых соединений, отброс устаревших событий по счётчику `generation`.

Чего **нет** (осознанно, это MVP):

- аутентификации и разграничения учеников — любой, кто открыл страницу, получает свою песочницу;
- сохранения проектов на сервере (Python-черновик лежит в `localStorage`, Scratch — в редакторе);
- учительской панели и проверки заданий;
- квот по IP/аккаунту (есть только общий лимит `SANDBOX_MAX_CONCURRENT`).

Вывод: платформа рассчитана на доверенную школьную сеть. Наружу в интернет её стоит выставлять
только вместе с аутентификацией на уровне reverse-proxy (nginx + OAuth/SSO).

## Структура проекта

```
creitivika/
├── backend/
│   ├── sandbox/            # Dockerfile + requirements.txt песочницы
│   └── src/
│       ├── config.ts       # env → типизированный конфиг
│       ├── docker/         # client, network (bridge + LAN block), sandboxRun, runner
│       ├── session.ts      # одна WS-сессия = максимум один контейнер
│       ├── ws.ts           # WebSocket-сервер, heartbeat, origin-check
│       ├── http.ts         # /health, /api/health, /api/config
│       └── index.ts        # bootstrap, graceful shutdown, reaper
├── frontend/
│   ├── scripts/copy-monaco.mjs   # Monaco из node_modules → public/monaco
│   └── src/
│       ├── app/            # layout + единственная страница-переключатель
│       ├── components/     # Header, LessonPanel, PythonWorkspace, CodeEditor, TerminalConsole, ScratchWorkspace
│       └── lib/            # useSandbox (WS-клиент), protocol, lessons, ansi
└── docker-compose.yml
```

## Диагностика

| Симптом | Причина / решение |
| --- | --- |
| `/api/health` → `503`, `docker.connected=false` | Docker не запущен или у процесса нет прав на сокет. Проверьте `docker info`; на Linux добавьте пользователя в группу `docker` (или запустите бэкенд от root). |
| `image.available=false` | Образ не собран: `npm run sandbox:build`. |
| В терминале «Нет связи» и reconnect | Бэкенд не запущен, порт 4000 закрыт файрволом или неверный `NEXT_PUBLIC_WS_URL`. |
| Запуск сразу возвращает `capacity` | Достигнут `SANDBOX_MAX_CONCURRENT` — подождите, пока завершатся чужие запуски. |
| `input()` падает с `EOFError` | Песочница без stdin (боты и обычный вывод работают). |
| `requests`/`telebot` не выходят в интернет | Проверьте `/api/health` → `network.warning`. Если `lanBlocked=true`, а резолвер школы недоступен из-за iptables, временно поставьте `SANDBOX_BLOCK_LAN=false`. |
| Scratch: «Редактор Scratch не установлен» | Не собрана локальная сборка: `npm run scratch:build --prefix frontend` (TurboWarp и scratch.mit.edu в iframe не встраиваются). |
| Monaco грузится с CDN | Не выполнен `npm run monaco:copy` (он же входит в `predev`/`prebuild`). |

## Полезные команды

```bash
npm run typecheck                      # tsc для backend + frontend
npm run build                          # сборка обоих пакетов
npm run lint --prefix frontend         # eslint (next lint)
npm run scratch:build --prefix frontend # собрать Scratch 3.0 в public/scratch
docker stats                           # посмотреть живые песочницы
docker ps -a --filter label=creitivika.sandbox=true
docker network inspect creitivika-sandbox
```
