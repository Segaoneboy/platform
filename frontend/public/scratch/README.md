# Локальная сборка Scratch 3.0 (scratch-gui)

Сюда кладётся собранный `scratch-gui`: только такая сборка открывается в iframe —
TurboWarp (`window.parent !== window` → «Invalid TurboWarp Embed») и
scratch.mit.edu (`X-Frame-Options: SAMEORIGIN`) встраивание запрещают.

## Быстро

```bash
npm run scratch:build --prefix frontend
```

Скрипт клонирует `scratchfoundation/scratch-gui` в `frontend/.cache/scratch-gui`,
выполняет `npm install && npm run build` и копирует `build/` сюда.
Нужны git, node >= 18, ~2 ГБ диска и 10–20 минут; интернет — только на время сборки.

## Вручную

```bash
git clone https://github.com/scratchfoundation/scratch-gui.git
cd scratch-gui && npm install && npm run build
cp -r build/* <путь-к-репозиторию>/frontend/public/scratch/
```

## Настройка

По умолчанию фронтенд уже смотрит на `/scratch/index.html`
(`NEXT_PUBLIC_SCRATCH_URL`). Другой адрес (внешний статический сервер) можно задать
в `frontend/.env.local`:

```
NEXT_PUBLIC_SCRATCH_URL=http://localhost:8601/index.html
```

Пока папка пуста, вкладка Scratch показывает инструкцию и кнопку
«Открыть TurboWarp ↗» (в новой вкладке).
