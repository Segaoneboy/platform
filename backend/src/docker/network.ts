import { execFileSync } from "node:child_process";
import type Dockerode from "dockerode";
import { createLogger } from "../logger";
import { dockerErrorText, isNotFound } from "./errors";

const logger = createLogger("sandbox:network");

/** Приватные диапазоны, до которых из песочницы доступа быть не должно. */
const LAN_CIDRS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16"];

const RULE_COMMENT = "creitivika-sandbox:no-host-lan";
/**
 * Блокировка RFC1918 ломает DNS, если в школе резолвер тоже в LAN
 * (типичный 192.168.x.x). Поэтому DNS разрешаем отдельно — он встаёт
 * в начало цепочки, выше DROP-правил.
 */
const DNS_RULE_COMMENT = "creitivika-sandbox:allow-dns";


export interface NetworkState {
  ready: boolean;
  /** true, если правила DOCKER-USER реально применены (нужен root на хосте) */
  lanBlocked: boolean;
  subnet: string;
  warning?: string;
}

interface NetworkOptions {
  name: string;
  subnet: string;
  blockLan: boolean;
}

function runIptables(args: string[]): { ok: boolean; stderr?: string } {
  try {
    execFileSync("iptables", args, {
      stdio: ["ignore", "ignore", "pipe"],
      timeout: 5_000,
    });
    return { ok: true };
  } catch (error) {
    const err = error as { stderr?: Buffer; message?: string };
    const stderr = err.stderr?.toString().trim();
    return { ok: false, stderr: stderr || err.message };
  }
}

/**
 * Разрешаем песочнице интернет, но рубим маршруты в LAN хоста и другие
 * приватные подсети (включая docker-сети с соседними контейнерами).
 * Делается один раз на хосте: правила живут в цепочке DOCKER-USER.
 */
function applyLanBlock(subnet: string): { lanBlocked: boolean; warning?: string } {
  const chainCheck = runIptables(["-S", "DOCKER-USER"]);
  if (!chainCheck.ok) {
    return {
      lanBlocked: false,
      warning:
        "Не удалось применить блокировку LAN через iptables (нужен root и включённый iptables в Docker). " +
        `Интернет в песочнице работает, но доступ к приватным сетям не ограничен: ${chainCheck.stderr ?? "неизвестная ошибка"}`,
    };
  }

  let failed: string | undefined;
  for (const cidr of LAN_CIDRS) {
    const spec = ["-s", subnet, "-d", cidr, "-m", "comment", "--comment", RULE_COMMENT, "-j", "DROP"];
    const exists = runIptables(["-C", "DOCKER-USER", ...spec]);
    if (exists.ok) continue;
    const created = runIptables(["-I", "DOCKER-USER", "1", ...spec]);
    if (!created.ok) failed = created.stderr ?? "неизвестная ошибка";
  }

  if (failed) {
    return {
      lanBlocked: false,
      warning: `Не удалось добавить правило блокировки LAN (${subnet} -> RFC1918): ${failed}`,
    };
  }

  // DNS пускаем до внешних резолверов, но только порт 53: правила встают
  // выше DROP'ов, потому что -I всегда кладёт правило в начало цепочки.
  for (const proto of ["udp", "tcp"]) {
    const spec = [
      "-s", subnet, "-p", proto, "--dport", "53",
      "-m", "comment", "--comment", DNS_RULE_COMMENT, "-j", "ACCEPT",
    ];
    if (runIptables(["-C", "DOCKER-USER", ...spec]).ok) continue;
    const created = runIptables(["-I", "DOCKER-USER", "1", ...spec]);
    if (!created.ok) {
      logger.warn(`не удалось разрешить DNS (${proto}/53) из песочницы: ${created.stderr ?? "неизвестная ошибка"}`);
    }
  }

  logger.info(`LAN access blocked for ${subnet} (${LAN_CIDRS.join(", ")}), DNS allowed`);
  return { lanBlocked: true };
}

function networkOptions(options: NetworkOptions): Dockerode.NetworkCreateOptions {
  return {
    Name: options.name,
    Driver: "bridge",
    CheckDuplicate: true,
    Labels: { "creitivika.sandbox.network": "true" },
    IPAM: {
      Driver: "default",
      Config: [{ Subnet: options.subnet }],
    },
    Options: {
      // контейнеры одной песочницы не должны видеть друг друга
      "com.docker.network.bridge.enable_icc": "false",
      // нужен NAT, чтобы работали requests и Telegram API
      "com.docker.network.bridge.enable_ip_masquerade": "true",
    },
  };
}

/**
 * Идемпотентно создаёт выделенную bridge-сеть для песочниц и применяет
 * блокировку LAN. Возвращает состояние, которое удобно отдавать в /api/health.
 */
export async function ensureSandboxNetwork(docker: Dockerode, options: NetworkOptions): Promise<NetworkState> {
  let subnet = options.subnet;

  try {
    const existing = await docker.getNetwork(options.name).inspect();
    subnet = existing.IPAM?.Config?.[0]?.Subnet ?? subnet;
    logger.debug(`network ${options.name} already exists (${subnet})`);
  } catch (error) {
    if (!isNotFound(error)) {
      throw new Error(`Не удалось проверить сеть ${options.name}: ${dockerErrorText(error)}`);
    }
    try {
      await docker.createNetwork(networkOptions(options));
      logger.info(`created sandbox network ${options.name} (${options.subnet})`);
    } catch (createError) {
      // гонка двух параллельных стартов: сеть могла появиться между inspect и create
      if (!/already exists/i.test(dockerErrorText(createError))) {
        throw new Error(`Не удалось создать сеть ${options.name}: ${dockerErrorText(createError)}`);
      }
    }
  }

  if (!options.blockLan) {
    return { ready: true, lanBlocked: false, subnet, warning: "Блокировка LAN отключена (SANDBOX_BLOCK_LAN=false)" };
  }

  const block = applyLanBlock(subnet);
  return { ready: true, lanBlocked: block.lanBlocked, subnet, warning: block.warning };
}
