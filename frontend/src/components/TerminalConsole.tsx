"use client";

import { ArrowDown, Eraser } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LogKind, LogLine } from "@/lib/useSandbox";

const LINE_STYLE: Record<LogKind, string> = {
  stdout: "text-slate-100",
  stderr: "text-rose-300",
  system: "text-slate-500",
  error: "text-rose-400",
  success: "text-emerald-300",
};

interface TerminalConsoleProps {
  lines: LogLine[];
  isBusy: boolean;
  onClear: () => void;
}

export function TerminalConsole({ lines, isBusy, onClear }: TerminalConsoleProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [pinned, setPinned] = useState(true);

  // Автоскролл, пока пользователь сам не отлистал вверх
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !pinned) return;
    el.scrollTop = el.scrollHeight;
  }, [lines, pinned]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  const scrollToBottom = () => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setPinned(true);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">Консоль вывода</span>
        {isBusy ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-run">
            <span className="h-1.5 w-1.5 animate-pulseSoft rounded-full bg-run" aria-hidden />
            выполняется
          </span>
        ) : null}

        <span className="ml-auto font-mono text-[10.5px] text-ink-faint">{lines.length} строк</span>
        {!pinned ? (
          <button
            type="button"
            onClick={scrollToBottom}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-ink-muted transition hover:bg-canvas hover:text-ink"
          >
            <ArrowDown size={12} strokeWidth={2.2} aria-hidden /> вниз
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClear}
          disabled={lines.length === 0}
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-ink-muted transition hover:bg-canvas hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Eraser size={12} strokeWidth={2.2} aria-hidden /> Очистить
        </button>
      </div>

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        aria-live="polite"
        aria-label="Вывод программы"
        className="terminal console-scroll min-h-0 flex-1 overflow-y-auto bg-console px-3.5 py-3"
      >
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="text-[12.5px] text-slate-400">Здесь появится вывод программы.</p>
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              Нажмите «Запустить» или
              <kbd className="rounded-md border border-slate-700 bg-slate-800/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                Ctrl
              </kbd>
              +
              <kbd className="rounded-md border border-slate-700 bg-slate-800/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                Enter
              </kbd>
            </p>
          </div>
        ) : (
          lines.map((line) => (
            <div key={line.id} className={`terminal-line ${LINE_STYLE[line.kind]}`}>
              {line.text === "" ? "\u00a0" : line.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
