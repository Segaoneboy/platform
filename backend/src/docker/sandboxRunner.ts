import type Dockerode from "dockerode";
import type { SandboxConfig } from "../config";
import { createLogger } from "../logger";
import type { ExitReason } from "../protocol";
import { pingDocker, type DockerPing } from "./client";
import { dockerErrorText, isDockerUnavailable, isNotFound } from "./errors";
import { ensureSandboxNetwork, type NetworkState } from "./network";
import { SANDBOX_LABEL_KEY, SandboxRun, type SandboxRunEvents } from "./sandboxRun";

const logger = createLogger("sandbox:runner");

const DOCKER_HINT =
  "Docker-демон недоступен. Проверьте, что Docker запущен (`docker info`) и что у бэкенда есть доступ к /var/run/docker.sock.";

export type SandboxErrorCode = "docker-unavailable" | "image-missing" | "capacity" | "internal";

/** Ошибки, которые нужно показать ученику как есть (без стектрейса). */
export class SandboxError extends Error {
  readonly code: SandboxErrorCode;

  constructor(code: SandboxErrorCode, message: string) {
    super(message);
    this.name = "SandboxError";
    this.code = code;
  }
}

export interface SandboxLimits {
  memoryBytes: number;
  nanoCpus: number;
  pidsLimit: number;
  ttlMs: number;
  maxOutputBytes: number;
  maxConcurrent: number;
  maxCodeBytes: number;
}

export interface SandboxStatus {
  docker: DockerPing;
  network: NetworkState & { name: string };
  image: { name: string; available: boolean; hint?: string };
  limits: SandboxLimits;
  activeRuns: number;
}

/**
 * Управляет песочницами: проверяет образ, готовит сеть, следит за лимитом
 * одновременных запусков и подчищает «осиротевшие» контейнеры.
 */
export class SandboxRunner {
  private readonly docker: Dockerode;
  private readonly config: SandboxConfig;
  private readonly active = new Set<SandboxRun>();
  private networkState: NetworkState | null = null;
  private networkPromise: Promise<NetworkState> | null = null;

  constructor(docker: Dockerode, config: SandboxConfig) {
    this.docker = docker;
    this.config = config;
  }

  get activeRuns(): number {
    return this.active.size;
  }

  get limits(): SandboxLimits {
    return {
      memoryBytes: this.config.memoryBytes,
      nanoCpus: this.config.nanoCpus,
      pidsLimit: this.config.pidsLimit,
      ttlMs: this.config.ttlMs,
      maxOutputBytes: this.config.maxOutputBytes,
      maxConcurrent: this.config.maxConcurrent,
      maxCodeBytes: this.config.maxCodeBytes,
    };
  }

  /** Готовит объект запуска; сам контейнер создаётся в startRun(). */
  createRun(code: string, events: SandboxRunEvents): SandboxRun {
    return new SandboxRun(this.docker, this.config, code, events);
  }

  async startRun(run: SandboxRun): Promise<SandboxRun> {
    if (this.active.size >= this.config.maxConcurrent) {
      throw new SandboxError(
        "capacity",
        `Достигнут лимит одновременных запусков (${this.config.maxConcurrent}). Остановите другой запуск и попробуйте снова.`,
      );
    }

    await this.ensureImage();
    await this.ensureNetwork();
    try {
      await run.start();
    } catch (error) {
      run.discard(error instanceof Error ? error.message : String(error));
      throw error;
    }

    this.active.add(run);
    void run.finished.then(
      () => this.active.delete(run),
      () => this.active.delete(run),
    );
    return run;
  }

  /** Проверка состояния для /api/health: Docker, сеть, образ, лимиты. */
  async status(): Promise<SandboxStatus> {
    const docker = await pingDocker();
    let network: NetworkState & { name: string } = {
      name: this.config.network,
      ready: false,
      lanBlocked: false,
      subnet: this.config.subnet,
      warning: docker.connected ? undefined : DOCKER_HINT,
    };
    const image = {
      name: this.config.image,
      available: false,
      hint: `Соберите образ: docker build -t ${this.config.image} ./sandbox`,
    };

    if (docker.connected) {
      try {
        network = { name: this.config.network, ...(await this.ensureNetwork()) };
      } catch (error) {
        network.warning = error instanceof Error ? error.message : dockerErrorText(error);
      }
      try {
        await this.docker.getImage(this.config.image).inspect();
        image.available = true;
        image.hint = "";
      } catch (error) {
        if (!isNotFound(error)) image.hint = dockerErrorText(error);
      }
    }

    return {
      docker,
      network,
      image,
      limits: this.limits,
      activeRuns: this.active.size,
    };
  }

  async stopAll(reason: ExitReason): Promise<void> {
    const runs = [...this.active];
    if (!runs.length) return;
    await Promise.allSettled(runs.map((run) => run.stop(reason)));
  }

  /**
   * Убивает контейнеры с нашей меткой, которые старше maxAgeMs и которыми
   * не управляет текущий процесс (например, после падения/перезапуска бэкенда).
   */
  async reapOrphans(maxAgeMs: number = this.config.ttlMs + 60_000): Promise<number> {
    try {
      const containers = await this.docker.listContainers({
        all: true,
        filters: { label: [`${SANDBOX_LABEL_KEY}=true`] },
      });
      const activeIds = new Set([...this.active].map((run) => run.containerId).filter(Boolean));
      const cutoff = (Date.now() - maxAgeMs) / 1000;
      const stale = containers.filter(
        (container) => !activeIds.has(container.Id) && container.Created < cutoff,
      );
      if (!stale.length) return 0;

      const results = await Promise.allSettled(
        stale.map((container) => this.docker.getContainer(container.Id).remove({ force: true, v: true })),
      );
      const removed = results.filter((result) => result.status === "fulfilled").length;
      logger.info(`reaper removed ${removed} stale sandbox container(s)`);
      return removed;
    } catch (error) {
      logger.debug(`reaper: ${dockerErrorText(error)}`);
      return 0;
    }
  }

  private async ensureImage(): Promise<void> {
    try {
      await this.docker.getImage(this.config.image).inspect();
    } catch (error) {
      if (isNotFound(error)) {
        throw new SandboxError(
          "image-missing",
          `Образ песочницы «${this.config.image}» не найден. Соберите его командой: npm run sandbox:build`,
        );
      }
      if (isDockerUnavailable(error)) throw new SandboxError("docker-unavailable", DOCKER_HINT);
      throw new SandboxError("internal", `Не удалось проверить образ: ${dockerErrorText(error)}`);
    }
  }

  private async ensureNetwork(): Promise<NetworkState> {
    if (this.networkState) return this.networkState;
    if (!this.networkPromise) {
      this.networkPromise = ensureSandboxNetwork(this.docker, {
        name: this.config.network,
        subnet: this.config.subnet,
        blockLan: this.config.blockLan,
      })
        .then((state) => {
          this.networkState = state;
          if (state.warning) logger.warn(state.warning);
          return state;
        })
        .catch((error: unknown) => {
          this.networkPromise = null;
          if (isDockerUnavailable(error)) throw new SandboxError("docker-unavailable", DOCKER_HINT);
          throw new SandboxError(
            "internal",
            `Не удалось подготовить сеть песочницы: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
    }
    return this.networkPromise;
  }
}
