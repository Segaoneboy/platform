"use client";

import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { useCallback, useRef } from "react";
import { configureMonacoLoader } from "@/lib/monaco";

// Monaco грузится с нашего /monaco/vs (см. scripts/copy-monaco.mjs)
configureMonacoLoader();

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  readOnly?: boolean;
}

const THEME = "creitivika-dark";

/** Своя тема в тон консоли (#0F172A); defineTheme вызывается один раз перед монтированием. */
const beforeMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme(THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "7c8aa5", fontStyle: "italic" },
      { token: "string", foreground: "a5d6a7" },
      { token: "keyword", foreground: "93a7f7" },
      { token: "number", foreground: "f0a35e" },
      { token: "type", foreground: "6fd3c7" },
      { token: "function", foreground: "c9b6f7" },
    ],
    colors: {
      "editor.background": "#0F172A",
      "editor.foreground": "#E2E8F0",
      "editor.lineHighlightBackground": "#16213A",
      "editorLineNumber.foreground": "#3A4863",
      "editorLineNumber.activeForeground": "#94A3B8",
      "editorIndentGuide.background1": "#1E293B",
      "editorIndentGuide.activeBackground1": "#3A4863",
      "editorGutter.background": "#0F172A",
      "editor.selectionBackground": "#3B5BDB55",
      "editorCursor.foreground": "#94EB3B",
      "editorWidget.background": "#1E293B",
      "editorSuggestWidget.background": "#1E293B",
      "scrollbarSlider.background": "#33415566",
    },
  });
};

export function CodeEditor({ value, onChange, onRun, readOnly = false }: CodeEditorProps) {
  // ref, чтобы не пере-регистрировать команду при каждом изменении колбэка
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;

  const handleMount: OnMount = useCallback((editor, monaco) => {
    // Ctrl/Cmd + Enter — запуск, как в привычных IDE
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current();
    });
    editor.focus();
  }, []);

  return (
    <Editor
      language="python"
      theme={THEME}
      value={value}
      beforeMount={beforeMount}
      onMount={handleMount}
      onChange={(next) => onChange(next ?? "")}
      loading={<div className="grid h-full place-items-center bg-console text-xs text-slate-400">Загружаю редактор…</div>}
      options={{
        readOnly,
        automaticLayout: true,
        fontFamily: "'JetBrains Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace",
        fontSize: 13,
        lineHeight: 21,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        padding: { top: 12, bottom: 12 },
        renderLineHighlight: "line",
        smoothScrolling: true,
        cursorBlinking: "smooth",
        tabSize: 4,
        insertSpaces: true,
        wordWrap: "on",
        guides: { indentation: true, bracketPairs: false },
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        quickSuggestions: { other: true, comments: false, strings: false },
        // В учебных примерах кириллица — норма, а не «подозрительные» символы:
        // убираем рамки вокруг похожих букв (Monaco рисует их поверх строк).
        unicodeHighlight: { ambiguousCharacters: false },
      }}
    />
  );
}
