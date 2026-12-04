"use client";

import type { ConnectionStatus } from "@/lib/useSandbox";

const VIEW: Record<ConnectionStatus, { label: string; dot: string; text: string }> = {
  online: { label: "Сервер готов", dot: "bg-run", text: "text-ink-muted" },
  connecting: { label: "Подключение…", dot: "bg-amber-400 animate-pulseSoft", text: "text-ink-muted" },
  offline: { label: "Нет связи", dot: "bg-stop", text: "text-stop" },
};

/** Компактный статус песочницы: точка + подпись, без плашек и рамок. */
export function ConnectionPill({ status, compact = false }: { status: ConnectionStatus; compact?: boolean }) {
  const view = VIEW[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium ${view.text}`}
      title={view.label}
      aria-live="polite"
    >
      <span className={`h-2 w-2 rounded-full ${view.dot}`} aria-hidden />
      {compact ? <span className="sr-only">{view.label}</span> : <span className="hidden md:inline">{view.label}</span>}
    </span>
  );
}
