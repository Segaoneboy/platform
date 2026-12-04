"use client";

import { Lightbulb } from "lucide-react";
import { lessons, type Environment } from "@/lib/lessons";

export function LessonPanel({ environment }: { environment: Environment }) {
  const lesson = lessons[environment];

  return (
    <aside className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        {/* Тег курса — фирменная лаймовая плашка */}
        <span className="inline-flex items-center rounded-full bg-lime px-2.5 py-1 text-[11px] font-bold leading-none text-[#111827]">
          {lesson.course}
        </span>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-faint">{lesson.badge}</p>
        <h1 className="mt-1.5 text-[21px] font-bold leading-[1.25] tracking-tight text-ink">{lesson.title}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{lesson.lead}</p>

        <section className="mt-6">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">Теория</h2>
          <ol className="mt-2.5 space-y-2">
            {lesson.theory.map((block) => (
              <li key={block.title} className="rounded-xl border border-line bg-canvas/70 p-3">
                <p className="text-[12.5px] font-semibold text-ink">{block.title}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{block.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-6">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">Задание</h2>
          <ol className="mt-2.5 space-y-2">
            {lesson.task.map((item, index) => (
              <li key={item} className="flex gap-2.5 rounded-xl border border-line p-3">
                <span
                  aria-hidden
                  className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold text-white"
                >
                  {index + 1}
                </span>
                <span className="text-[12.5px] leading-relaxed text-ink-soft">{item}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Подсказка: мягкий кремово-жёлтый блок, как «стикер» в учебнике */}
        <section className="mt-6 rounded-xl border border-hint-line bg-hint-bg p-3.5">
          <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-hint-ink">
            <Lightbulb size={14} strokeWidth={2.2} aria-hidden />
            Подсказка
          </h2>
          <ul className="mt-2 space-y-1.5">
            {lesson.hints.map((hint) => (
              <li key={hint} className="flex gap-2 text-[12px] leading-relaxed text-hint-ink">
                <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-hint-ink/60" />
                <span>{hint}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="shrink-0 border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-ink-faint">
        Код выполняется в изолированном контейнере: без доступа к школьной сети, с лимитом памяти 128 МБ и
        автоудалением через 5 минут.
      </p>
    </aside>
  );
}
