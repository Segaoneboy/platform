"use client";

import { ExternalLink, Puzzle, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Scratch 3.0 в том же окне.
 *
 * Онлайн-редактор в iframe не встроить ни у TurboWarp, ни у Scratch:
 *  - TurboWarp: src/playground/render-interface.jsx содержит
 *    `const isInvalidEmbed = window.parent !== window` и вместо редактора
 *    показывает страницу «Invalid TurboWarp Embed» (URL-параметром это не обходится);
 *  - scratch.mit.edu отдаёт `X-Frame-Options: SAMEORIGIN`.
 *
 * Поэтому в iframe грузится собственная сборка scratch-gui
 * (`frontend/public/scratch`, см. `npm run scratch:build`), а TurboWarp
 * доступен кнопкой «Открыть в новой вкладке».
 */
const TURBOWARP_URL = "https://turbowarp.org/editor";
const LOCAL_SRC = "/scratch/index.html";
const SCRATCH_GUI_REPO = "https://github.com/scratchfoundation/scratch-gui";

const CONFIGURED_SRC = process.env.NEXT_PUBLIC_SCRATCH_URL?.trim() ?? "";
const EDITOR_SRC = CONFIGURED_SRC || LOCAL_SRC;
const IS_LOCAL = EDITOR_SRC.startsWith("/");

/** Подпись источника сборки в шапке. */
function sourceLabel(): string {
  if (IS_LOCAL) return "локальная сборка";
  try {
    return new URL(EDITOR_SRC).host;
  } catch {
    return "внешний редактор";
  }
}

/** checking -> проверяем наличие /scratch/index.html; missing -> сборки нет. */
type Probe = "checking" | "ready" | "missing";

/**
 * У scratch-gui жёсткий минимум вёрстки: body { min-width: 1024px; min-height: 640px }.
 * В колонке рядом с уроком места меньше, поэтому iframe рендерится в виртуальном
 * окне 1024×640 и масштабируется целиком — иначе спрайты и сцена уезжают за край.
 */
const SCRATCH_MIN_WIDTH = 1024;
const SCRATCH_MIN_HEIGHT = 640;

const BUTTON =
  "inline-flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-1 text-[11.5px] font-medium text-ink-muted transition hover:border-brand-line hover:text-brand disabled:cursor-not-allowed disabled:opacity-40";
const PRIMARY =
  "inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-[12.5px] font-semibold text-white transition hover:bg-brand-hover";

export function ScratchWorkspace() {
  const [probe, setProbe] = useState<Probe>(IS_LOCAL ? "checking" : "ready");
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [slow, setSlow] = useState(false);
  const [scale, setScale] = useState(1);
  const frameRef = useRef<HTMLDivElement | null>(null);

  // Держим iframe вписанным в контейнер: масштаб считается от его реальных размеров.
  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const next = Math.min(1, width / SCRATCH_MIN_WIDTH, height / SCRATCH_MIN_HEIGHT);
      setScale(Math.round(next * 1000) / 1000);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Сборка лежит в public/, поэтому её наличие проверяется обычным запросом.
  useEffect(() => {
    if (!IS_LOCAL) return;
    const controller = new AbortController();
    setProbe("checking");
    fetch(EDITOR_SRC, { method: "HEAD", cache: "no-store", signal: controller.signal })
      .then((response) => setProbe(response.ok ? "ready" : "missing"))
      .catch((error: unknown) => {
        if ((error as { name?: string } | null)?.name !== "AbortError") setProbe("missing");
      });
    return () => controller.abort();
  }, [reloadKey]);

  // Если iframe так и не загрузился, подсказываем про новую вкладку.
  useEffect(() => {
    if (probe !== "ready" || loaded) return;
    const timer = setTimeout(() => setSlow(true), 20000);
    return () => clearTimeout(timer);
  }, [probe, loaded, reloadKey]);

  const reload = useCallback(() => {
    setLoaded(false);
    setSlow(false);
    setReloadKey((key) => key + 1);
  }, []);

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      {/* Одна тонкая служебная строка: сам Scratch внутри рамки уже со своей шапкой */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink">
          <Puzzle size={14} strokeWidth={2.2} className="text-brand" aria-hidden />
          Scratch 3.0
        </span>
        <span className="inline-flex items-center rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold leading-none text-[#111827]">
          {sourceLabel()}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={reload} className={BUTTON}>
            <RotateCw size={12} strokeWidth={2.2} aria-hidden />
            Перезагрузить
          </button>
          <a
            href={probe === "ready" ? EDITOR_SRC : TURBOWARP_URL}
            target="_blank"
            rel="noreferrer"
            className={BUTTON}
          >
            <ExternalLink size={12} strokeWidth={2.2} aria-hidden />
            {probe === "ready" ? "В новой вкладке" : "TurboWarp"}
          </a>
        </div>
      </div>

      <div ref={frameRef} className="relative min-h-0 flex-1 overflow-hidden bg-surface">
        {probe === "missing" ? (
          <div className="grid h-full place-items-center px-6">
            <div className="max-w-md text-center">
              <div
                className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand"
                aria-hidden
              >
                <Puzzle size={20} strokeWidth={2} />
              </div>
              <p className="mt-3 text-[15px] font-bold text-ink">Редактор Scratch не установлен</p>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-muted">
                TurboWarp и scratch.mit.edu запрещают встраивание в iframe (внутри рамки они показывают
                «Invalid TurboWarp Embed»), поэтому Scratch работает из локальной сборки. Соберите её
                один раз — интернет нужен только на время сборки:
              </p>
              <p className="mx-auto mt-3 w-fit rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-[11.5px] font-medium text-brand">
                npm run scratch:build
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                ~2 ГБ диска и 10–20 минут. После сборки перезапустите сервер: production-сборка
                запоминает список файлов в public/ при старте, `next dev` подхватывает их сам.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <a href={TURBOWARP_URL} target="_blank" rel="noreferrer" className={PRIMARY}>
                  Открыть TurboWarp
                  <ExternalLink size={13} strokeWidth={2.2} aria-hidden />
                </a>
                <a href={SCRATCH_GUI_REPO} target="_blank" rel="noreferrer" className={BUTTON}>
                  scratch-gui на GitHub
                </a>
              </div>
            </div>
          </div>
        ) : null}

        {probe === "ready" ? (
          <iframe
            key={`${EDITOR_SRC}#${reloadKey}`}
            src={EDITOR_SRC}
            title="Редактор Scratch 3.0"
            onLoad={() => setLoaded(true)}
            allow="camera; microphone; fullscreen; autoplay; clipboard-write; display-capture"
            style={
              scale < 1
                ? {
                    width: `${100 / scale}%`,
                    height: `${100 / scale}%`,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                  }
                : undefined
            }
            className={`h-full w-full border-0 transition-opacity duration-300 ${
              loaded ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}

        {probe !== "missing" && !loaded ? (
          <div className="absolute inset-0 grid place-items-center bg-surface">
            <div className="max-w-sm px-6 text-center">
              <div
                className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-line border-t-brand"
                aria-hidden
              />
              <p className="mt-3 text-[13px] font-semibold text-ink">
                {probe === "checking" ? "Проверяю сборку Scratch…" : "Загружаю Scratch 3.0…"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                Первый запуск может занять несколько секунд.
              </p>
            </div>
          </div>
        ) : null}

        {slow && !loaded ? (
          <p className="absolute inset-x-0 bottom-0 bg-hint-bg px-3 py-2 text-center text-[11px] leading-relaxed text-hint-ink">
            Если редактор так и не появился, откройте его в новой вкладке — встраивание иногда блокирует
            браузер.
          </p>
        ) : null}
      </div>
    </section>
  );
}
