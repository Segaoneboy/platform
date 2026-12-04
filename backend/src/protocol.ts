/**
 * Протокол обмена между фронтендом и бэкендом по WebSocket.
 * Держим его максимально плоским: один JSON на сообщение.
 */

export type SessionPhase = "idle" | "starting" | "running" | "stopping";

export type ExitReason = "exited" | "stopped" | "timeout" | "output-limit" | "disconnect" | "error";

export type OutputStream = "stdout" | "stderr";

/** Клиент -> сервер */
export type ClientMessage =
  | { type: "run"; code: string }
  | { type: "stop" }
  | { type: "ping" };

/** Сервер -> клиент */
export type ServerMessage =
  | {
      type: "hello";
      sessionId: string;
      sandbox: {
        image: string;
        ttlMs: number;
        maxCodeBytes: number;
        memoryBytes: number;
        nanoCpus: number;
      };
    }
  | { type: "status"; status: SessionPhase }
  | { type: "started"; containerId: string; name: string; ttlMs: number; startedAt: number }
  | { type: "output"; data: string; stream: OutputStream }
  | { type: "exit"; code: number | null; reason: ExitReason; message?: string }
  | { type: "error"; code: ErrorCode; message: string }
  | { type: "pong"; at: number };

export type ErrorCode =
  | "bad-message"
  | "bad-code"
  | "code-too-large"
  | "empty-code"
  | "docker-unavailable"
  | "image-missing"
  | "capacity"
  | "internal";

/**
 * Парсер входящего сообщения. Никаких схем-библиотек: MVP должен оставаться
 * простым, а валидация здесь — это десяток строк.
 */
export function parseClientMessage(raw: string): ClientMessage | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "Сообщение должно быть валидным JSON" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { error: "Сообщение должно быть JSON-объектом" };
  }
  const message = parsed as Record<string, unknown>;
  switch (message.type) {
    case "run":
      if (typeof message.code !== "string") return { error: 'Поле "code" должно быть строкой' };
      return { type: "run", code: message.code };
    case "stop":
      return { type: "stop" };
    case "ping":
      return { type: "ping" };
    default:
      return { error: 'Неизвестный тип сообщения, ожидается "run" | "stop" | "ping"' };
  }
}
