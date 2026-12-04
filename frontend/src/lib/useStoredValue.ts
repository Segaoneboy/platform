"use client";

import { useEffect, useState } from "react";

type StoredPrimitive = string | number | boolean;

/**
 * useState, который переживает перезагрузку страницы.
 *
 * Первый рендер совпадает с серверным (initialValue), а сохранённое значение
 * подставляется уже после монтирования — без hydration mismatch.
 * Подходит для простых настроек интерфейса: видимость панелей, ширина сплиттера.
 */
export function useStoredValue<T extends StoredPrimitive>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(initialValue);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        const sameType = typeof parsed === typeof initialValue;
        const finiteNumber = typeof parsed !== "number" || Number.isFinite(parsed);
        if (sameType && finiteNumber) setValue(parsed as T);
      }
    } catch {
      /* приватный режим или повреждённое значение — остаёмся на initialValue */
    }
    setHydrated(true);
  }, [initialValue, key]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* исчерпана квота / хранилище отключено */
    }
  }, [hydrated, key, value]);

  return [value, setValue] as const;
}
