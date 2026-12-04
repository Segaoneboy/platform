import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { config } from "./config";
import type { SandboxRunner } from "./docker/sandboxRunner";
import { createLogger } from "./logger";
import { parseClientMessage, type ServerMessage } from "./protocol";
import { LabSession } from "./session";

const logger = createLogger("ws");

const HEARTBEAT_INTERVAL_MS = 30_000;
/**
 * Если клиент перестал читать (медленный интернет/зависшая вкладка),
 * не копим мегабайты в сокете: пропускаем кадры, стрим важнее полноты.
 */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

interface TrackedSocket extends WebSocket {
  isAlive?: boolean;
}

export interface WebSocketHandle {
  readonly clientCount: number;
  close(): Promise<void>;
}

function isOriginAllowed(origin: string | undefined): boolean {
  if (config.corsOrigins.includes("*")) return true;
  if (!origin) return false;
  return config.corsOrigins.includes(origin);
}

function sendJson(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) return;
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    logger.debug(`send failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * WebSocket-сервер живёт на том же HTTP-сервере и порту (по умолчанию /ws).
 */
export function attachWebSocketServer(server: HttpServer, runner: SandboxRunner): WebSocketHandle {
  const wss = new WebSocketServer({
    server,
    path: config.wsPath,
    perMessageDeflate: false,
    maxPayload: config.sandbox.maxCodeBytes * 2 + 8 * 1024,
  });

  const sockets = new Set<TrackedSocket>();

  wss.on("connection", (socket: TrackedSocket, request: IncomingMessage) => {
    const origin = request.headers.origin;
    if (!isOriginAllowed(typeof origin === "string" ? origin : undefined)) {
      logger.warn(`отклонено подключение с origin ${origin ?? "unknown"}`);
      socket.close(1008, "Origin not allowed");
      return;
    }

    sockets.add(socket);
    socket.isAlive = true;

    const session = new LabSession(runner, { send: (message) => sendJson(socket, message) });
    logger.info(`session ${session.id.slice(0, 8)} opened (${sockets.size} online)`);
    session.hello();

    const dispose = () => {
      void session.dispose();
    };

    socket.on("pong", () => {
      socket.isAlive = true;
    });

    socket.on("message", (raw: RawData) => {
      const text = typeof raw === "string" ? raw : raw.toString("utf8");
      const parsed = parseClientMessage(text);

      if ("error" in parsed) {
        sendJson(socket, { type: "error", code: "bad-message", message: parsed.error });
        return;
      }

      switch (parsed.type) {
        case "run":
          void session.run(parsed.code);
          break;
        case "stop":
          void session.stop();
          break;
        case "ping":
          sendJson(socket, { type: "pong", at: Date.now() });
          break;
      }
    });

    socket.on("close", (code, reason) => {
      sockets.delete(socket);
      logger.info(`session ${session.id.slice(0, 8)} closed (${code} ${reason.toString()}) — ${sockets.size} online`);
      dispose();
    });

    socket.on("error", (error) => {
      logger.warn(`session ${session.id.slice(0, 8)} socket error: ${error.message}`);
      sockets.delete(socket);
      dispose();
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets) {
      if (socket.isAlive === false) {
        logger.warn("heartbeat: клиент не ответил на ping — закрываю сокет");
        socket.terminate();
        sockets.delete(socket);
        continue;
      }
      socket.isAlive = false;
      try {
        socket.ping();
      } catch {
        socket.terminate();
        sockets.delete(socket);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  return {
    get clientCount() {
      return sockets.size;
    },
    async close() {
      clearInterval(heartbeat);
      for (const socket of sockets) {
        try {
          socket.close(1001, "Server shutting down");
        } catch {
          socket.terminate();
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
