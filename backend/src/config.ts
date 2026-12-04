/**
 * Единая точка конфигурации бэкенда.
 * Все значения читаются из переменных окружения, но имеют рабочие дефолты,
 * чтобы `npm run dev` запускался "из коробки".
 */

function readInt(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Переменная окружения ${name} должна быть числом >= ${min}, получено: "${raw}"`);
  }
  return Math.trunc(value);
}

/** "128m" | "1g" | "268435456" -> байты */
function readBytes(name: string, fallbackBytes: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallbackBytes;
  const match = /^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/i.exec(raw.trim());
  if (!match) {
    throw new Error(`Переменная окружения ${name} должна быть вида 128m / 1g / 268435456, получено: "${raw}"`);
  }
  const amount = Number(match[1]);
  const unit = (match[2] ?? "").toLowerCase();
  const multiplier = unit === "g" ? 1024 ** 3 : unit === "m" ? 1024 ** 2 : unit === "k" ? 1024 : 1;
  return Math.trunc(amount * multiplier);
}

function readList(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw || raw.trim() === "") return fallback;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export interface SandboxConfig {
  /** Образ песочницы, собранный из ./sandbox */
  image: string;
  /** Отдельная bridge-сеть: интернет есть, доступа к LAN хоста нет */
  network: string;
  subnet: string;
  /** Блокировать RFC1918 через DOCKER-USER (нужен root/iptables на хосте) */
  blockLan: boolean;
  memoryBytes: number;
  nanoCpus: number;
  pidsLimit: number;
  /** Время жизни контейнера (мс), после которого он убивается */
  ttlMs: number;
  /** Максимум байт лога на один запуск */
  maxOutputBytes: number;
  /** Максимум одновременно живых контейнеров на весь бэкенд */
  maxConcurrent: number;
  /** Лимит размера кода ученика, байт */
  maxCodeBytes: number;
}

export interface AppConfig {
  port: number;
  host: string;
  wsPath: string;
  dockerSocket: string;
  corsOrigins: string[];
  shutdownTimeoutMs: number;
  sandbox: SandboxConfig;
}

export const config: AppConfig = {
  port: readInt("PORT", 4000, 1),
  host: process.env.HOST?.trim() || "0.0.0.0",
  wsPath: process.env.WS_PATH?.trim() || "/ws",
  dockerSocket: process.env.DOCKER_SOCKET?.trim() || "/var/run/docker.sock",
  corsOrigins: readList("CORS_ORIGINS", ["*"]),
  shutdownTimeoutMs: readInt("SHUTDOWN_TIMEOUT_MS", 10_000, 1_000),
  sandbox: {
    image: process.env.SANDBOX_IMAGE?.trim() || "creitivika/python-sandbox:3.11",
    network: process.env.SANDBOX_NETWORK?.trim() || "creitivika-sandbox",
    subnet: process.env.SANDBOX_SUBNET?.trim() || "172.31.240.0/24",
    blockLan: process.env.SANDBOX_BLOCK_LAN !== "false",
    memoryBytes: readBytes("SANDBOX_MEMORY", 128 * 1024 * 1024),
    nanoCpus: Math.round(Number(process.env.SANDBOX_CPUS ?? "0.5") * 1_000_000_000),
    pidsLimit: readInt("SANDBOX_PIDS_LIMIT", 128, 16),
    ttlMs: readInt("SANDBOX_TTL_MS", 5 * 60 * 1000, 5_000),
    maxOutputBytes: readBytes("SANDBOX_MAX_OUTPUT", 1024 * 1024),
    maxConcurrent: readInt("SANDBOX_MAX_CONCURRENT", 8, 1),
    maxCodeBytes: readBytes("MAX_CODE_BYTES", 256 * 1024),
  },
};

export const packageInfo = {
  name: "creitivika-backend",
  version: "0.1.0",
};
