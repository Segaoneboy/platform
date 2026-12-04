"use client";

import { loader } from "@monaco-editor/react";

/**
 * Отдаём Monaco с нашего домена (/monaco/vs), а не с CDN jsdelivr:
 * так IDE работает в офлайновой школьной сети.
 */
let configured = false;

export function configureMonacoLoader(): void {
  if (configured) return;
  configured = true;
  loader.config({ paths: { vs: "/monaco/vs" } });
}
