"use client";

import { FileCode2, Play, RotateCcw, Square, Terminal } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { pythonStarterCode } from "@/lib/lessons";
import type { SessionPhase } from "@/lib/protocol";
import type { SandboxController } from "@/lib/useSandbox";
import { useStoredValue } from "@/lib/useStoredValue";
import { Splitter } from "./Splitter";
import { TerminalConsole } from "./TerminalConsole";

const CodeEditor = dynamic(() => import("./CodeEditor").then((module) => module.CodeEditor), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-console text-xs text-slate-400">Загружаю редактор…</div>,
});

const STORAGE_KEY = "creitivika:python-code:v1";

/** Высота консоли — доля рабочей области; границы те же, что и у перетаскивания. */
const CONSOLE_RATIO_DEFAULT = 0.4;
const CONSOLE_RATIO_MIN = 0.15;
const CONSOLE_RATIO_MAX = 0.7;
const CONSOLE_RATIO_STEP = 0.03;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundRatio(value: number) {
  return Math.round(value * 1000) / 1000;
}

const PHASE_VIEW: Record<SessionPhase, { label: string; className: string }> = {
  idle: { label: "Готов", className: "border-line bg-canvas text-ink-muted" },
  starting: { label: "Запуск…", className: "border-amber-200 bg-amber-50 text-amber-700" },
  running: { label: "Выполняется", className: "border-emerald-200 bg-emerald-50 text-run" },
  stopping: { label: "Остановка…", className: "border-amber-200 bg-amber-50 text-amber-700" },
};

const BUTTON =
  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";

export function PythonWorkspace({ sandbox }: { sandbox: SandboxController }) {
  const [code, setCode] = useState(pythonStarterCode);
  const [hydrated, setHydrated] = useState(false);

  // Консоль можно скрыть, а её высоту — подстроить перетаскиванием.
  const [consoleVisible, setConsoleVisible] = useStoredValue<boolean>(
    "creitivika:python:console-visible",
    true,
  );
  const [consoleRatioRaw, setConsoleRatio] = useStoredValue<number>(
    "creitivika:python:console-ratio",
    CONSOLE_RATIO_DEFAULT,
  );
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const consoleRatio = clamp(consoleRatioRaw, CONSOLE_RATIO_MIN, CONSOLE_RATIO_MAX);

  // Черновик ученика переживает перезагрузку страницы.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && saved.trim()) setCode(saved);
    } catch {
      /* приватный режим / отключённое хранилище */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, code);
      } catch {
        /* игнорируем квоту */
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [code, hydrated]);

  const handleRun = useCallback(() => {
    if (sandbox.isBusy) return;
    sandbox.run(code);
  }, [code, sandbox]);

  const handleReset = useCallback(() => {
    if (!window.confirm("Вернуть стартовый шаблон? Текущий код будет потерян.")) return;
    setCode(pythonStarterCode);
    sandbox.clear();
  }, [sandbox]);

  // Тянем горизонтальную перегородку: высота консоли считается от низа области.
  const handleConsoleDrag = useCallback(
    (clientY: number) => {
      const rect = bodyRef.current?.getBoundingClientRect();
      if (!rect || rect.height === 0) return;
      const next = clamp((rect.bottom - clientY) / rect.height, CONSOLE_RATIO_MIN, CONSOLE_RATIO_MAX);
      setConsoleRatio(roundRatio(next));
    },
    [setConsoleRatio],
  );

  const handleConsoleStep = useCallback(
    (direction: -1 | 1) => {
      setConsoleRatio((previous) =>
        roundRatio(
          clamp(previous + direction * CONSOLE_RATIO_STEP, CONSOLE_RATIO_MIN, CONSOLE_RATIO_MAX),
        ),
      );
    },
    [setConsoleRatio],
  );

  const resetConsoleRatio = useCallback(
    () => setConsoleRatio(CONSOLE_RATIO_DEFAULT),
    [setConsoleRatio],
  );

  const phase = PHASE_VIEW[sandbox.phase];
  const canRun = sandbox.connection === "online" && !sandbox.isBusy && code.trim().length > 0;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      {/* Тулбар редактора: файл, статус запуска и управление */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-canvas px-2 py-1 font-mono text-[11.5px] font-medium text-ink-soft">
          <FileCode2 size={13} strokeWidth={2} className="text-brand" aria-hidden />
          main.py
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${phase.className}`}
        >
          {sandbox.phase !== "idle" ? (
            <span className="h-1.5 w-1.5 animate-pulseSoft rounded-full bg-current" aria-hidden />
          ) : null}
          {phase.label}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConsoleVisible((visible) => !visible)}
            aria-pressed={consoleVisible}
            title={consoleVisible ? "Скрыть консоль" : "Показать консоль"}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12px] font-medium transition ${
              consoleVisible
                ? "text-ink-muted hover:text-ink"
                : "bg-brand-soft text-brand hover:text-brand-hover"
            }`}
          >
            <Terminal size={13} strokeWidth={2.2} aria-hidden />
            Консоль
          </button>
          <span className="mr-1 hidden font-mono text-[11px] text-ink-faint lg:inline">Ctrl+Enter</span>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12px] font-medium text-ink-muted transition hover:text-ink"
          >
            <RotateCcw size={13} strokeWidth={2.2} aria-hidden />
            Сбросить код
          </button>
          <button
            type="button"
            onClick={sandbox.stop}
            disabled={!sandbox.isBusy}
            className={`${BUTTON} border border-stop/30 text-stop hover:bg-stop/5`}
          >
            <Square size={12} strokeWidth={2.5} fill="currentColor" aria-hidden />
            Остановить
          </button>
          <button
            type="button"
            onClick={handleRun}
            disabled={!canRun}
            className={`${BUTTON} bg-run text-white hover:bg-run-hover`}
          >
            <Play size={13} strokeWidth={2.5} fill="currentColor" aria-hidden />
            Запустить
          </button>
        </div>
      </div>

      {/* Редактор сверху, консоль снизу: высоту делит перетаскиваемая перегородка,
          а консоль можно полностью скрыть кнопкой «Консоль» в тулбаре. */}
      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
        <div
          className={`min-h-0 flex-1 overflow-hidden ${
            consoleVisible ? "border-b border-line" : ""
          }`}
        >
          <CodeEditor value={code} onChange={setCode} onRun={handleRun} />
        </div>

        {consoleVisible ? (
          <>
            <Splitter
              orientation="horizontal"
              value={consoleRatio * 100}
              label="Высота консоли"
              onDrag={handleConsoleDrag}
              onStep={handleConsoleStep}
              onReset={resetConsoleRatio}
            />
            <div
              className="flex min-h-0 shrink-0 flex-col"
              style={{ flexBasis: `${consoleRatio * 100}%`, flexGrow: 0, flexShrink: 0 }}
            >
              <TerminalConsole lines={sandbox.lines} isBusy={sandbox.isBusy} onClear={sandbox.clear} />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
