"use client";

import { GripHorizontal, GripVertical } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

export type SplitOrientation = "vertical" | "horizontal";

interface SplitterProps {
  /** vertical — линия между колонками, horizontal — между строками. */
  orientation: SplitOrientation;
  /** Текущее положение в процентах (для aria и подсказки). */
  value: number;
  /** Координата указателя по нужной оси во время перетаскивания. */
  onDrag: (clientPosition: number) => void;
  /** Сдвиг стрелками клавиатуры: -1 — к первой панели, +1 — ко второй. */
  onStep: (direction: -1 | 1) => void;
  /** Двойной клик или Home возвращает размер по умолчанию. */
  onReset: () => void;
  label: string;
}

/**
 * Тонкая перетаскиваемая перегородка между панелями.
 *
 * Работает с мышью, пальцем и клавиатурой (стрелки + Home), а во время
 * перетаскивания фиксирует курсор и запрещает выделение текста на странице.
 */
export function Splitter({ orientation, value, onDrag, onStep, onReset, label }: SplitterProps) {
  const isVertical = orientation === "vertical";
  const activeRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  // Пока тянем — курсор одинаковый над всей страницей, даже над Monaco и iframe.
  useEffect(() => {
    if (!dragging) return;
    const resizingClass = isVertical ? "is-resizing-x" : "is-resizing-y";
    document.body.classList.add(resizingClass);
    return () => document.body.classList.remove(resizingClass);
  }, [dragging, isVertical]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    activeRef.current = true;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!activeRef.current) return;
      onDrag(isVertical ? event.clientX : event.clientY);
    },
    [isVertical, onDrag],
  );

  const stopDragging = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeRef.current) return;
    activeRef.current = false;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const back = isVertical ? "ArrowLeft" : "ArrowUp";
      const forward = isVertical ? "ArrowRight" : "ArrowDown";
      if (event.key === back) {
        event.preventDefault();
        onStep(-1);
      } else if (event.key === forward) {
        event.preventDefault();
        onStep(1);
      } else if (event.key === "Home") {
        event.preventDefault();
        onReset();
      }
    },
    [isVertical, onReset, onStep],
  );

  const handleDoubleClick = useCallback(() => onReset(), [onReset]);

  const lineClass = dragging
    ? "bg-brand"
    : "bg-transparent group-hover:bg-brand-line group-focus-visible:bg-brand-line";
  const gripClass = dragging
    ? "border-brand-line text-brand opacity-100"
    : "border-line text-ink-faint opacity-70 group-hover:opacity-100 group-focus-visible:opacity-100";

  return (
    <div
      role="separator"
      aria-orientation={isVertical ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
      title={`${label}: потяните мышью, стрелками или двойным кликом сбросьте`}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onLostPointerCapture={() => {
        activeRef.current = false;
        setDragging(false);
      }}
      onDoubleClick={handleDoubleClick}
      onKeyDown={handleKeyDown}
      className={`group relative z-10 touch-none select-none ${
        isVertical
          ? "hidden w-2.5 shrink-0 cursor-col-resize lg:block"
          : "flex h-2.5 shrink-0 cursor-row-resize items-center justify-center"
      }`}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute rounded-full transition-colors ${
          isVertical
            ? "inset-y-2 left-1/2 w-[3px] -translate-x-1/2"
            : "inset-x-3 top-1/2 h-[3px] -translate-y-1/2"
        } ${lineClass}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute grid place-items-center rounded-md border bg-surface shadow-card transition group-hover:opacity-100 ${
          isVertical ? "h-7 w-4" : "h-4 w-7"
        } ${gripClass}`}
      >
        {isVertical ? (
          <GripVertical size={11} strokeWidth={2.2} />
        ) : (
          <GripHorizontal size={11} strokeWidth={2.2} />
        )}
      </span>
    </div>
  );
}
