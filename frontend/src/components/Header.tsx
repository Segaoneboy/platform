"use client";

import { Blocks, Braces, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import type { Environment } from "@/lib/lessons";
import type { ConnectionStatus } from "@/lib/useSandbox";
import { ConnectionPill } from "./ConnectionPill";

interface HeaderProps {
  active: Environment;
  onChange: (environment: Environment) => void;
  connection: ConnectionStatus;
  /** Видимость панели задания и рабочей области (кнопки в правой части шапки). */
  lessonVisible: boolean;
  workspaceVisible: boolean;
  onToggleLesson: () => void;
  onToggleWorkspace: () => void;
}

const TABS: { id: Environment; label: string; Icon: typeof Braces }[] = [
  { id: "python", label: "Python IDE", Icon: Braces },
  { id: "scratch", label: "Scratch 3.0", Icon: Blocks },
];

const PANEL_BUTTON =
  "grid h-8 w-8 place-items-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-40";

/** Иконка повёрнута в сторону панели: закрытая «створка» = панель скрыта. */
function panelButtonClass(visible: boolean) {
  return `${PANEL_BUTTON} ${
    visible
      ? "text-ink-muted hover:bg-canvas hover:text-ink"
      : "bg-brand-soft text-brand hover:bg-brand-line/60"
  }`;
}

export function Header({
  active,
  onChange,
  connection,
  lessonVisible,
  workspaceVisible,
  onToggleLesson,
  onToggleWorkspace,
}: HeaderProps) {
  return (
    <header className="z-20 shrink-0 border-b border-line bg-surface">
      <div className="mx-auto grid h-14 w-full max-w-[1920px] grid-cols-[auto_1fr_auto] items-center gap-3 px-3 lg:px-4">
        {/* Логотип школы: кре[it]ивика + фирменный бейдж */}
        <div className="flex items-center gap-2.5">
          <span className="hidden rounded-full bg-lime px-2 py-[3px] text-[10px] font-semibold leading-none tracking-wide text-[#111827] sm:inline-flex">
            платформа
          </span>
        </div>

        {/* Переключатель сред: сегментированный контрол на светлой подложке */}
        <nav
          aria-label="Выбор среды программирования"
          className="mx-auto flex items-center gap-1 justify-self-center rounded-xl bg-seg p-1"
        >
          {TABS.map(({ id, label, Icon }) => {
            const isActive = id === active;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                aria-label={label}
                onClick={() => onChange(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold transition sm:px-3.5 ${
                  isActive
                    ? "bg-surface text-brand shadow-seg"
                    : "text-ink-muted hover:text-ink-soft"
                }`}
              >
                <Icon size={15} strokeWidth={2} aria-hidden />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center justify-end gap-2">
          {/* Скрытие панелей: задание слева, редактор/консоль/Scratch справа */}
          <div className="flex items-center gap-0.5" role="group" aria-label="Видимость панелей">
            <button
              type="button"
              onClick={onToggleLesson}
              aria-pressed={lessonVisible}
              aria-label="Показывать блок задания"
              title={lessonVisible ? "Скрыть задание" : "Показать задание"}
              className={panelButtonClass(lessonVisible)}
            >
              {lessonVisible ? (
                <PanelLeftClose size={16} strokeWidth={2} aria-hidden />
              ) : (
                <PanelLeftOpen size={16} strokeWidth={2} aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleWorkspace}
              aria-pressed={workspaceVisible}
              aria-label="Показывать рабочую область"
              title={workspaceVisible ? "Скрыть редактор" : "Показать редактор"}
              className={panelButtonClass(workspaceVisible)}
            >
              {workspaceVisible ? (
                <PanelRightClose size={16} strokeWidth={2} aria-hidden />
              ) : (
                <PanelRightOpen size={16} strokeWidth={2} aria-hidden />
              )}
            </button>
          </div>
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden />
          <ConnectionPill status={connection} />
        </div>
      </div>
    </header>
  );
}

