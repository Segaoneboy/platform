"use client";

import { PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Header } from "@/components/Header";
import { LessonPanel } from "@/components/LessonPanel";
import { PythonWorkspace } from "@/components/PythonWorkspace";
import { ScratchWorkspace } from "@/components/ScratchWorkspace";
import { Splitter } from "@/components/Splitter";
import type { Environment } from "@/lib/lessons";
import { useSandbox } from "@/lib/useSandbox";
import { useStoredValue } from "@/lib/useStoredValue";

/** Доля ширины экрана под задание по умолчанию и границы перетаскивания. */
const LESSON_RATIO_DEFAULT = 0.3;
const LESSON_RATIO_MIN = 0.18;
const LESSON_RATIO_MAX = 0.55;
const LESSON_RATIO_STEP = 0.02;
/** Минимумы в пикселях: задание не уже 260px, редактор не уже 420px. */
const LESSON_MIN_PX = 260;
const WORKSPACE_MIN_PX = 420;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundRatio(value: number) {
  return Math.round(value * 1000) / 1000;
}

export default function HomePage() {
  const [active, setActive] = useState<Environment>("python");
  // Сессия живёт на уровне страницы: переключение вкладок не рвёт WebSocket
  // и не убивает запущенного бота.
  const sandbox = useSandbox();

  // Видимость панелей и ширину задания запоминаем между перезагрузками.
  const [lessonVisible, setLessonVisible] = useStoredValue<boolean>("creitivika:layout:lesson-visible", true);
  const [workspaceVisible, setWorkspaceVisible] = useStoredValue<boolean>(
    "creitivika:layout:workspace-visible",
    true,
  );
  const [lessonRatioRaw, setLessonRatio] = useStoredValue<number>(
    "creitivika:layout:lesson-ratio",
    LESSON_RATIO_DEFAULT,
  );

  const mainRef = useRef<HTMLElement | null>(null);
  const lessonRatio = clamp(lessonRatioRaw, LESSON_RATIO_MIN, LESSON_RATIO_MAX);
  const bothVisible = lessonVisible && workspaceVisible;

  // Тянем вертикальную перегородку: ширина задания считается от ширины main.
  const handleLessonDrag = useCallback(
    (clientX: number) => {
      const rect = mainRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const minRatio = Math.max(LESSON_RATIO_MIN, LESSON_MIN_PX / rect.width);
      const maxRatio = Math.min(LESSON_RATIO_MAX, 1 - WORKSPACE_MIN_PX / rect.width);
      const next = clamp((clientX - rect.left) / rect.width, minRatio, Math.max(minRatio, maxRatio));
      setLessonRatio(roundRatio(next));
    },
    [setLessonRatio],
  );

  const handleLessonStep = useCallback(
    (direction: -1 | 1) => {
      setLessonRatio((previous) =>
        roundRatio(clamp(previous + direction * LESSON_RATIO_STEP, LESSON_RATIO_MIN, LESSON_RATIO_MAX)),
      );
    },
    [setLessonRatio],
  );

  const resetLessonRatio = useCallback(
    () => setLessonRatio(LESSON_RATIO_DEFAULT),
    [setLessonRatio],
  );

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-canvas">
      <Header
        active={active}
        onChange={setActive}
        connection={sandbox.connection}
        lessonVisible={lessonVisible}
        workspaceVisible={workspaceVisible}
        onToggleLesson={() => setLessonVisible((visible) => !visible)}
        onToggleWorkspace={() => setWorkspaceVisible((visible) => !visible)}
      />

      {/* На ноутбуках (≥1024px) вся рабочая область помещается в экран:
          скроллятся только текст урока и консоль. На мобильных — обычный поток.
          Отступы минимальные, чтобы панелям оставалось больше места. */}
      <main
        ref={mainRef}
        className="mx-auto flex w-full max-w-[1920px] min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-2.5 lg:flex-row lg:gap-0 lg:overflow-hidden lg:p-3"
      >
        {lessonVisible ? (
          <>
            <div
              className={`flex min-h-0 flex-col ${
                bothVisible
                  ? "shrink-0 lg:w-[var(--lesson-width)]"
                  : "min-h-[70vh] flex-1 lg:mx-auto lg:min-h-0 lg:w-full lg:max-w-[920px]"
              }`}
              style={
                bothVisible
                  ? ({ "--lesson-width": `${lessonRatio * 100}%` } as CSSProperties)
                  : undefined
              }
            >
              <LessonPanel environment={active} />
            </div>

            {bothVisible ? (
              <Splitter
                orientation="vertical"
                value={lessonRatio * 100}
                label="Ширина блока с заданием"
                onDrag={handleLessonDrag}
                onStep={handleLessonStep}
                onReset={resetLessonRatio}
              />
            ) : null}
          </>
        ) : null}

        <div
          className={`min-h-[70vh] min-w-0 flex-1 flex-col lg:min-h-0 ${
            workspaceVisible ? "flex" : "hidden"
          }`}
        >
          {/* Обе среды остаются смонтированными: Scratch не теряет проект,
              Python не теряет соединение при переключении вкладок. */}
          <div className={active === "python" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <PythonWorkspace sandbox={sandbox} />
          </div>
          <div className={active === "scratch" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <ScratchWorkspace />
          </div>
        </div>

        {!lessonVisible && !workspaceVisible ? (
          <div className="grid min-h-[50vh] flex-1 place-items-center px-4">
            <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
              <p className="text-[15px] font-bold text-ink">Все панели скрыты</p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">
                Верните задание или рабочую область — те же кнопки есть в шапке.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setLessonVisible(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-[12.5px] font-semibold text-white transition hover:bg-brand-hover"
                >
                  <PanelLeftOpen size={14} strokeWidth={2.2} aria-hidden />
                  Показать задание
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceVisible(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-[12.5px] font-semibold text-ink-soft transition hover:border-brand-line hover:text-brand"
                >
                  <PanelRightOpen size={14} strokeWidth={2.2} aria-hidden />
                  Показать редактор
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
