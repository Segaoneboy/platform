/**
 * Копия протокола бэкенда (backend/src/protocol.ts).
 * Держим файл отдельным, чтобы фронтенд не тянул серверные зависимости.
 */

export type SessionPhase = "idle" | "starting" | "running" | "stopping";

export type ExitReason = "exited" | "stopped" | "timeout" | "output-limit" | "disconnect" | "error";

export type OutputStream = "stdout" | "stderr";

export type ErrorCode =
  | "bad-message"
  | "bad-code"
  | "code-too-large"
  | "empty-code"
  | "docker-unavailable"
  | "image-missing"
  | "capacity"
  | "internal";

export interface SandboxInfo {
  image: string;
  ttlMs: number;
  maxCodeBytes: number;
  memoryBytes: number;
  nanoCpus: number;
}

export type ClientMessage =
  | { type: "run"; code: string }
  | { type: "stop" }
  | { type: "ping" };

export type ServerMessage =
  | { type: "hello"; sessionId: string; sandbox: SandboxInfo }
  | { type: "status"; status: SessionPhase }
  | { type: "started"; containerId: string; name: string; ttlMs: number; startedAt: number }
  | { type: "output"; data: string; stream: OutputStream }
  | { type: "exit"; code: number | null; reason: ExitReason; message?: string }
  | { type: "error"; code: ErrorCode; message: string }
  | { type: "pong"; at: number };

/** Безопасный парсинг: любое неожиданное сообщение просто игнорируется. */
export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const type = (parsed as { type?: unknown }).type;
    if (typeof type !== "string") return null;
    return parsed as ServerMessage;
  } catch {
    return null;
  }
}
