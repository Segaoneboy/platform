type Level = "debug" | "info" | "warn" | "error";

const LEVEL_WEIGHT: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const minLevel: Level = (() => {
  const raw = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return (["debug", "info", "warn", "error"] as Level[]).includes(raw as Level) ? (raw as Level) : "info";
})();

function timestamp(): string {
  return new Date().toISOString().replace("T", " ").replace("Z", "");
}

function write(level: Level, scope: string, message: string, extra?: unknown): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minLevel]) return;
  const line = `[${timestamp()}] ${level.toUpperCase().padEnd(5)} ${scope} — ${message}`;
  const sink = level === "error" || level === "warn" ? console.error : console.log;
  if (extra === undefined) sink(line);
  else sink(line, extra);
}

export interface Logger {
  debug(message: string, extra?: unknown): void;
  info(message: string, extra?: unknown): void;
  warn(message: string, extra?: unknown): void;
  error(message: string, extra?: unknown): void;
  child(scope: string): Logger;
}

export function createLogger(scope: string): Logger {
  return {
    debug: (message, extra) => write("debug", scope, message, extra),
    info: (message, extra) => write("info", scope, message, extra),
    warn: (message, extra) => write("warn", scope, message, extra),
    error: (message, extra) => write("error", scope, message, extra),
    child: (childScope) => createLogger(`${scope}:${childScope}`),
  };
}

export const logger = createLogger("app");
