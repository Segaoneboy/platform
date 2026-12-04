import { randomUUID } from "node:crypto";
import { config } from "./config";
import { SandboxError, type SandboxRunner } from "./docker/sandboxRunner";
import type { SandboxRun } from "./docker/sandboxRun";
import { createLogger, type Logger } from "./logger";
import type { ErrorCode, ExitReason, ServerMessage, SessionPhase } from "./protocol";

export interface SessionTransport {
  /** Отправить сообщение клиенту. Может быть no-op, если сокет уже закрыт. */
  send(message: ServerMessage): void;
}

/**
 * Состояние одного WebSocket-подключения: максимум один живой контейнер,
 * сериализация команд run/stop и гарантированная остановка при disconnect.
 */
export class LabSession {
  readonly id = randomUUID();

  private readonly runner: SandboxRunner;
  private readonly transport: SessionTransport;
  private readonly log: Logger;

  private activeRun: SandboxRun | null = null;
  private generation = 0;
  private phase: SessionPhase = "idle";
  private closed = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(runner: SandboxRunner, transport: SessionTransport) {
    this.runner = runner;
    this.transport = transport;
    this.log = createLogger(`session:${this.id.slice(0, 8)}`);
  }

  get currentPhase(): SessionPhase {
    return this.phase;
  }

  /** Приветственное сообщение с параметрами песочницы. */
  hello(): void {
    this.send({
      type: "hello",
      sessionId: this.id,
      sandbox: {
        image: config.sandbox.image,
        ttlMs: config.sandbox.ttlMs,
        maxCodeBytes: config.sandbox.maxCodeBytes,
        memoryBytes: config.sandbox.memoryBytes,
        nanoCpus: config.sandbox.nanoCpus,
      },
    });
  }

  run(code: string): Promise<void> {
    return this.enqueue(() => this.startRun(code));
  }

  stop(): Promise<void> {
    return this.enqueue(() => this.stopRun("stopped"));
  }

  /** Вызывается при закрытии сокета: контейнер обязательно умирает. */
  async dispose(): Promise<void> {
    this.closed = true;
    await this.enqueue(() => this.stopRun("disconnect"));
  }

  // ---------------------------------------------------------------------------

  private enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async startRun(code: string): Promise<void> {
    if (this.closed) return;

    if (!code.trim()) {
      this.sendError("empty-code", "Код пустой — нечего запускать.");
      return;
    }
    const size = Buffer.byteLength(code, "utf8");
    if (size > config.sandbox.maxCodeBytes) {
      this.sendError(
        "code-too-large",
        `Код слишком большой: ${(size / 1024).toFixed(1)} КБ, максимум ${Math.round(config.sandbox.maxCodeBytes / 1024)} КБ.`,
      );
      return;
    }

    // одно соединение = один контейнер
    await this.stopRun("stopped");
    if (this.closed) return;

    const generation = ++this.generation;
    const run = this.runner.createRun(code, {
      onStart: (info) => {
        if (generation !== this.generation) return;
        this.phase = "running";
        this.send({
          type: "started",
          containerId: info.containerId,
          name: info.name,
          ttlMs: config.sandbox.ttlMs,
          startedAt: info.startedAt,
        });
      },
      onOutput: (data, stream) => {
        if (generation !== this.generation) return;
        this.send({ type: "output", data, stream });
      },
      onExit: (exit) => {
        if (generation !== this.generation) return;
        if (this.activeRun === run) this.activeRun = null;
        this.phase = "idle";
        this.send({ type: "exit", code: exit.code, reason: exit.reason, message: exit.message });
      },
    });

    this.activeRun = run;
    this.phase = "starting";
    this.send({ type: "status", status: "starting" });

    try {
      await this.runner.startRun(run);
      this.log.info(`run ${run.name} started`);
    } catch (error) {
      if (this.activeRun === run) this.activeRun = null;
      if (generation === this.generation) {
        this.phase = "idle";
        this.send({ type: "status", status: "idle" });
      }
      this.sendSandboxError(error);
    }
  }

  private async stopRun(reason: ExitReason): Promise<void> {
    const run = this.activeRun;
    if (!run) {
      if (this.phase !== "idle") {
        this.phase = "idle";
        this.send({ type: "status", status: "idle" });
      }
      return;
    }

    this.phase = "stopping";
    this.send({ type: "status", status: "stopping" });

    try {
      await run.stop(reason);
    } catch (error) {
      this.log.warn("ошибка остановки контейнера", error);
    } finally {
      if (this.activeRun === run) this.activeRun = null;
      // onExit уже мог отправить idle и сообщение exit — не дублируем статус.
      // currentPhase читаем через геттер: TS иначе сузит тип до "stopping".
      if (this.currentPhase !== "idle") {
        this.phase = "idle";
        this.send({ type: "status", status: "idle" });
      }
    }
  }

  private sendSandboxError(error: unknown): void {
    if (error instanceof SandboxError) {
      this.log.warn(`запуск отклонён: ${error.code} — ${error.message}`);
      this.sendError(error.code, error.message);
      return;
    }
    this.log.error("не удалось запустить песочницу", error);
    this.sendError("internal", error instanceof Error ? error.message : "Внутренняя ошибка запуска.");
  }

  private sendError(code: ErrorCode, message: string): void {
    this.send({ type: "error", code, message });
  }

  private send(message: ServerMessage): void {
    if (this.closed) return;
    try {
      this.transport.send(message);
    } catch (error) {
      this.log.debug("не удалось отправить сообщение клиенту", error);
    }
  }
}