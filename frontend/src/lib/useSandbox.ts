"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeNewlines, stripAnsi } from "./ansi";
import {
  parseServerMessage,
  type ClientMessage,
  type ExitReason,
  type OutputStream,
  type SandboxInfo,
  type ServerMessage,
  type SessionPhase,
} from "./protocol";

export type ConnectionStatus = "connecting" | "online" | "offline";

export type LogKind = "stdout" | "stderr" | "system" | "error" | "success";

export interface LogLine {
  id: number;
  kind: LogKind;
  text: string;
}

export interface ExitInfo {
  code: number | null;
  reason: ExitReason;
  message?: string;
}

/** Держим не больше 2000 строк: терминал не должен съедать память вкладки. */
const MAX_LINES = 2000;
const PING_INTERVAL_MS = 25_000;
const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 8_000;

/**
 * Адрес WebSocket.
 * 1. NEXT_PUBLIC_WS_URL, если задан (прод/удалённый сервер).
 * 2. Иначе тот же хост, что и страница, но порт 4000 (или NEXT_PUBLIC_WS_PORT).
 */
export function resolveWebSocketUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (explicit) return explicit;
  if (typeof window === "undefined") return "";
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const port = process.env.NEXT_PUBLIC_WS_PORT?.trim() || "4000";
  return `${protocol}//${window.location.hostname}:${port}/ws`;
}

export interface SandboxController {
  connection: ConnectionStatus;
  phase: SessionPhase;
  info: SandboxInfo | null;
  lines: LogLine[];
  lastExit: ExitInfo | null;
  error: string | null;
  isBusy: boolean;
  wsUrl: string;
  run: (code: string) => void;
  stop: () => void;
  clear: () => void;
}

export function useSandbox(): SandboxController {
  const [connection, setConnection] = useState<ConnectionStatus>("connecting");
  const [phase, setPhase] = useState<SessionPhase>("idle");
  const [info, setInfo] = useState<SandboxInfo | null>(null);
  const [lines, setLines] = useState<LogLine[]>([]);
  const [lastExit, setLastExit] = useState<ExitInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState("");

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);
  const nextIdRef = useRef(0);
  /** Недописанные строки по потокам: чанк может закончиться посередине строки. */
  const pendingRef = useRef<Record<OutputStream, string>>({ stdout: "", stderr: "" });

  const append = useCallback((kind: LogKind, text: string) => {
    if (!text) return;
    setLines((prev) => {
      const next = prev.length >= MAX_LINES ? prev.slice(prev.length - MAX_LINES + 1) : prev.slice();
      next.push({ id: (nextIdRef.current += 1), kind, text });
      return next;
    });
  }, []);

  const appendOutput = useCallback((data: string, stream: OutputStream) => {
    const clean = normalizeNewlines(stripAnsi(data));
    if (!clean) return;

    const buffer = pendingRef.current[stream] + clean;
    const parts = buffer.split("\n");
    pendingRef.current[stream] = parts.pop() ?? "";
    if (!parts.length) return;

    setLines((prev) => {
      const next = prev.slice();
      for (const text of parts) {
        next.push({ id: (nextIdRef.current += 1), kind: stream, text });
      }
      return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
    });
  }, []);

  const flushPending = useCallback(() => {
    (["stdout", "stderr"] as const).forEach((stream) => {
      const rest = pendingRef.current[stream];
      if (!rest) return;
      pendingRef.current[stream] = "";
      append(stream, rest);
    });
  }, [append]);

  const send = useCallback((message: ClientMessage): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleMessage = useCallback(
    (message: ServerMessage) => {
      switch (message.type) {
        case "hello":
          setInfo(message.sandbox);
          append(
            "system",
            `Песочница готова · образ ${message.sandbox.image} · лимит запуска ${Math.round(
              message.sandbox.ttlMs / 60_000,
            )} мин`,
          );
          break;
        case "status":
          setPhase(message.status);
          break;
        case "started":
          append("success", `▶ Контейнер ${message.name} запущен`);
          break;
        case "output":
          appendOutput(message.data, message.stream);
          break;
        case "exit": {
          flushPending();
          setPhase("idle");
          setLastExit({ code: message.code, reason: message.reason, message: message.message });
          const kind: LogKind =
            message.reason === "exited" && message.code === 0
              ? "success"
              : message.reason === "stopped" || message.reason === "disconnect"
                ? "system"
                : "error";
          // Для обычного завершения текст уже содержит код — не дублируем его.
          const codeSuffix = message.reason === "exited" ? "" : ` (код: ${message.code ?? "—"})`;
          append(kind, `■ ${message.message ?? "Программа завершена"}${codeSuffix}`);
          break;
        }
        case "error":
          setError(message.message);
          append("error", `✖ ${message.message}`);
          break;
        case "pong":
          break;
        default:
          break;
      }
    },
    [append, appendOutput, flushPending],
  );

  useEffect(() => {
    mountedRef.current = true;

    const connect = () => {
      const url = resolveWebSocketUrl();
      setWsUrl(url);
      if (!url) {
        setConnection("offline");
        append("error", "Не удалось определить адрес WebSocket-сервера.");
        return;
      }

      setConnection("connecting");
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        setConnection("offline");
        append("error", `Не удалось открыть соединение с ${url}.`);
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        if (!mountedRef.current || socketRef.current !== socket) return;
        attemptRef.current = 0;
        setConnection("online");
        setError(null);
        append("system", "Соединение с сервером песочницы установлено");
        if (pingRef.current) clearInterval(pingRef.current);
        pingRef.current = setInterval(() => {
          send({ type: "ping" });
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event: MessageEvent) => {
        if (typeof event.data !== "string") return;
        const message = parseServerMessage(event.data);
        if (message) handleMessage(message);
      };

      socket.onerror = () => {
        // Браузер не отдаёт детали; сработает onclose, там и переподключимся.
      };

      socket.onclose = (event: CloseEvent) => {
        const isCurrent = socketRef.current === socket;
        if (isCurrent) socketRef.current = null;
        if (pingRef.current) {
          clearInterval(pingRef.current);
          pingRef.current = null;
        }
        // Сокет, закрытый при размонтировании/пересоздании, игнорируем.
        if (!mountedRef.current || !isCurrent) return;

        setConnection("offline");
        setPhase("idle");

        const delay = Math.min(RECONNECT_BASE_MS * 2 ** attemptRef.current, RECONNECT_MAX_MS);
        attemptRef.current += 1;
        append(
          "system",
          `Соединение потеряно (код ${event.code}). Переподключаюсь через ${(delay / 1000).toFixed(1)} с…`,
        );
        reconnectRef.current = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectRef.current) {
        clearTimeout(reconnectRef.current);
        reconnectRef.current = null;
      }
      if (pingRef.current) {
        clearInterval(pingRef.current);
        pingRef.current = null;
      }
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close(1000, "component unmounted");
      }
    };
  }, [append, handleMessage, send]);

  // Закрытая вкладка = контейнер должен умереть: сервер делает dispose сессии
  // по close-событию, а "stop" перед закрытием — подстраховка.
  useEffect(() => {
    const onBeforeUnload = () => {
      const socket = socketRef.current;
      if (!socket) return;
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: "stop" } satisfies ClientMessage));
        } catch {
          /* сокет уже мог умереть — не мешаем закрытию вкладки */
        }
      }
      socket.close(1000, "page unload");
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const run = useCallback(
    (code: string) => {
      setError(null);
      setLastExit(null);
      if (!send({ type: "run", code })) {
        append("error", "Нет соединения с сервером песочницы — запуск невозможен.");
        return;
      }
      setPhase("starting");
    },
    [append, send],
  );

  const stop = useCallback(() => {
    if (!send({ type: "stop" })) {
      append("error", "Нет соединения с сервером песочницы.");
      return;
    }
    setPhase("stopping");
  }, [append, send]);

  const clear = useCallback(() => {
    pendingRef.current = { stdout: "", stderr: "" };
    setLines([]);
    setError(null);
  }, []);

  return {
    connection,
    phase,
    info,
    lines,
    lastExit,
    error,
    isBusy: phase !== "idle",
    wsUrl,
    run,
    stop,
    clear,
  };
}
