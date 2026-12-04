import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import type Dockerode from "dockerode";
import type { SandboxConfig } from "../config";
import { createLogger } from "../logger";
import type { ExitReason, OutputStream } from "../protocol";
import { dockerErrorText, dockerStatus, isAlreadyStopped, isNotFound } from "./errors";

const logger = createLogger("sandbox:run");

/** Метка, по которой reaper находит «осиротевшие» контейнеры. */
export const SANDBOX_LABEL_KEY = "creitivika.sandbox";

export interface SandboxStartInfo {
  containerId: string;
  name: string;
  startedAt: number;
}

export interface SandboxExit {
  code: number | null;
  reason: ExitReason;
  message: string;
}

export interface SandboxRunEvents {
  onStart?(info: SandboxStartInfo): void;
  onOutput(chunk: string, stream: OutputStream): void;
  onExit(exit: SandboxExit): void;
}

/**
 * Оборачиваем код ученика в base64 и исполняем через `python -u -c`.
 * Это полностью убирает проблемы с кавычками, отступами и переносами строк:
 * shell вообще не участвует в запуске (Cmd передаётся массивом в Docker API),
 * а `-u` отключает буферизацию stdout/stderr.
 */
export function buildBootstrap(code: string): string {
  const payload = Buffer.from(code, "utf8").toString("base64");
  return [
    "import base64, sys, traceback",
    `__payload = base64.b64decode(${JSON.stringify(payload)})`,
    // Имя файла видно в трейсбеке — ученику понятнее, чем <student_code>.
    "__scope = {'__name__': '__main__', '__file__': 'main.py'}",
    "try:",
    "    exec(compile(__payload, 'main.py', 'exec'), __scope)",
    "except SystemExit:",
    "    raise",
    "except BaseException:",
    // tb_next отрезает служебный кадр exec, чтобы в трейсбеке остался
    // только код ученика — детям так понятнее.
    "    __type, __exc, __tb = sys.exc_info()",
    "    traceback.print_exception(__type, __exc, __tb.tb_next if __tb else None)",
    "    sys.exit(1)",
  ].join("\n");
}

function defaultExitMessage(reason: ExitReason, code: number | null): string {
  switch (reason) {
    case "exited":
      return code === 0
        ? "Программа завершилась успешно (код 0)."
        : `Программа завершилась с кодом ${code ?? "?"}.`;
    case "stopped":
      return "Выполнение остановлено вручную.";
    case "timeout":
      return "Истёк лимит времени работы контейнера — он удалён автоматически.";
    case "output-limit":
      return "Превышен лимит объёма вывода — контейнер остановлен.";
    case "disconnect":
      return "Соединение с браузером закрыто — контейнер удалён.";
    case "error":
      return "Контейнер завершился из-за внутренней ошибки.";
  }
}

function containerName(): string {
  return `creitivika-run-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

/**
 * Один запуск = один контейнер.
 *
 * Жизненный цикл:
 *   new SandboxRun(...) -> await start() -> stop()/TTL/естественное завершение -> finish()
 *
 * Удаление гарантируется: finish() всегда вызывает remove({ force: true }),
 * а stop() дополнительно страхует себя таймаутом на случай зависшего wait().
 */
export class SandboxRun {
  readonly name: string;
  readonly startedAt = Date.now();
  readonly finished: Promise<SandboxExit>;

  private readonly docker: Dockerode;
  private readonly config: SandboxConfig;
  private readonly code: string;
  private readonly events: SandboxRunEvents;

  private container: Dockerode.Container | null = null;
  private attachStream: NodeJS.ReadableStream | null = null;
  private sinks: Array<{ write(chunk: Buffer): void; close(): void }> = [];
  private ttlTimer: NodeJS.Timeout | null = null;
  private outputBytes = 0;
  private stopReason: ExitReason | null = null;
  private stopMessage: string | undefined;
  private done = false;
  private starting = false;
  private resolveFinished!: (exit: SandboxExit) => void;

  constructor(docker: Dockerode, config: SandboxConfig, code: string, events: SandboxRunEvents) {
    this.docker = docker;
    this.config = config;
    this.code = code;
    this.events = events;
    this.name = containerName();
    this.finished = new Promise<SandboxExit>((resolve) => {
      this.resolveFinished = resolve;
    });
  }

  get containerId(): string {
    return this.container?.id ?? "";
  }

  get isFinished(): boolean {
    return this.done;
  }

  /**
   * Помечает запуск как несостоявшийся (контейнер так и не был создан),
   * чтобы промис finished не «висел» вечно.
   */
  discard(message: string): void {
    if (this.done) return;
    this.done = true;
    this.resolveFinished({ code: null, reason: "error", message });
  }

  /** Создаёт и запускает контейнер. Бросает исключение, если Docker не смог этого сделать. */
  async start(): Promise<void> {
    if (this.starting || this.done) throw new Error("Контейнер уже запущен или завершён");
    this.starting = true;

    try {
      const container = await this.docker.createContainer({
        name: this.name,
        Image: this.config.image,
        Cmd: ["python", "-u", "-c", buildBootstrap(this.code)],
        WorkingDir: "/sandbox",
        User: "1000:1000",
        Tty: false,
        OpenStdin: false,
        AttachStdout: true,
        AttachStderr: true,
        NetworkDisabled: false,
        Env: [
          "PYTHONUNBUFFERED=1",
          "PYTHONDONTWRITEBYTECODE=1",
          "PYTHONIOENCODING=utf-8",
          "PYTHONPATH=/sandbox",
          "HOME=/tmp",
          "TERM=dumb",
        ],
        Labels: {
          [SANDBOX_LABEL_KEY]: "true",
          "creitivika.created-at": new Date(this.startedAt).toISOString(),
        },
        HostConfig: {
          NetworkMode: this.config.network,
          // Явное удаление в finish() надёжнее AutoRemove: с ним docker может
          // удалить контейнер раньше, чем мы прочитаем код выхода. Гарантию
          // удаления дают stop()/TTL/закрытие WS + reaper.
          AutoRemove: false,
          Memory: this.config.memoryBytes,
          MemorySwap: this.config.memoryBytes, // swap запрещён
          NanoCpus: this.config.nanoCpus,
          PidsLimit: this.config.pidsLimit,
          CapDrop: ["ALL"],
          SecurityOpt: ["no-new-privileges:true"],
          ReadonlyRootfs: true,
          Tmpfs: {
            "/tmp": "rw,nosuid,nodev,size=16m",
            "/sandbox": "rw,nosuid,nodev,size=16m",
          },
          Ulimits: [{ Name: "nofile", Soft: 256, Hard: 512 }],
          // Не даём логам контейнера копиться на хосте
          LogConfig: { Type: "json-file", Config: { "max-size": "1m", "max-file": "1" } },
        },
      });

      this.container = container;

      const stream = await container.attach({ stream: true, stdout: true, stderr: true });
      this.attachStream = stream;
      this.bindStreams(stream);

      await container.start();

      this.ttlTimer = setTimeout(() => {
        void this.stop(
          "timeout",
          `Истёк лимит времени (${Math.round(this.config.ttlMs / 60_000)} мин) — контейнер остановлен автоматически.`,
        );
      }, this.config.ttlMs);
      this.ttlTimer.unref();

      this.events.onStart?.({ containerId: container.id, name: this.name, startedAt: this.startedAt });
      logger.info(`container ${this.name} started (${container.id.slice(0, 12)})`);

      void this.watchExit();
    } catch (error) {
      logger.warn(`не удалось запустить контейнер ${this.name}: ${dockerErrorText(error)}`);
      await this.forceRemove();
      this.done = true;
      this.resolveFinished({ code: null, reason: "error", message: dockerErrorText(error) });
      throw error;
    } finally {
      this.starting = false;
    }
  }

  /**
   * Останавливает контейнер и ждёт его удаления.
   * Безопасно вызывать многократно и после завершения программы.
   */
  async stop(reason: ExitReason = "stopped", message?: string): Promise<void> {
    if (this.done) {
      await this.finished;
      return;
    }

    // Причину фиксируем до kill, чтобы гонка с wait() не превратила
    // ручную остановку в "exited".
    if (!this.stopReason) {
      this.stopReason = reason;
      this.stopMessage = message;
    }

    try {
      await this.container?.kill({ signal: "SIGKILL" });
    } catch (error) {
      if (isAlreadyStopped(error)) {
        logger.debug(`контейнер ${this.name} уже не работает`);
        if (!this.done) {
          // контейнер завершился сам — пусть finish() сообщит настоящую причину
          this.stopReason = null;
          this.stopMessage = undefined;
        }
      } else {
        logger.warn(`kill ${this.name} не удался: ${dockerErrorText(error)}`);
      }
    }

    const failsafe = new Promise<void>((resolve) => {
      setTimeout(resolve, 10_000).unref();
    });
    await Promise.race([this.finished.then(() => undefined), failsafe]);

    if (!this.done) {
      logger.warn(`контейнер ${this.name} не завершился за 10с — удаляю принудительно`);
      await this.finish("stopped", null, this.stopMessage ?? "Контейнер остановлен принудительно.");
    }

    await this.finished;
  }

  // ---------------------------------------------------------------------------
  // Внутреннее
  // ---------------------------------------------------------------------------

  private bindStreams(stream: NodeJS.ReadableStream): void {
    const stdoutSink = this.createSink("stdout");
    const stderrSink = this.createSink("stderr");
    this.sinks = [stdoutSink, stderrSink];

    const toWritable = (sink: { write(chunk: Buffer): void }) =>
      new Writable({
        write(chunk: Buffer | string, _encoding, callback) {
          const buffer = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
          sink.write(buffer);
          callback();
        },
      });

    // docker мультиплексирует stdout/stderr заголовками — demuxStream
    // разбирает их и отдаёт два независимых потока.
    this.docker.modem.demuxStream(stream, toWritable(stdoutSink), toWritable(stderrSink));

    stream.on("error", (error: Error) => {
      logger.debug(`stream ${this.name}: ${error.message}`);
    });
  }

  /**
   * Буферизуем чанки ~25 мс / 8 КБ: меньше WebSocket-фреймов, но всё ещё «живой» стрим.
   * StringDecoder склеивает многобайтовые UTF-8 символы на границах чанков.
   */
  private createSink(kind: OutputStream): { write(chunk: Buffer): void; close(): void } {
    const decoder = new StringDecoder("utf8");
    let pending = "";
    let timer: NodeJS.Timeout | null = null;
    let closed = false;
    let limitHit = false;

    const flush = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (!pending) return;
      const chunk = pending;
      pending = "";
      try {
        this.events.onOutput(chunk, kind);
      } catch (error) {
        logger.warn(`не удалось отдать вывод клиенту: ${dockerErrorText(error)}`);
      }
    };

    return {
      write: (chunk: Buffer) => {
        if (closed || limitHit || this.done) return;
        const text = decoder.write(chunk);
        if (!text) return;

        pending += text;
        this.outputBytes += Buffer.byteLength(text, "utf8");
        if (this.outputBytes > this.config.maxOutputBytes) {
          limitHit = true;
          void this.stop(
            "output-limit",
            `Превышен лимит вывода (${Math.round(this.config.maxOutputBytes / 1024)} КБ) — контейнер остановлен.`,
          );
          return;
        }

        if (pending.length >= 8 * 1024) flush();
        else if (!timer) timer = setTimeout(flush, 25).unref();
      },
      close: () => {
        closed = true;
        const tail = decoder.end();
        if (tail) pending += tail;
        flush();
      },
    };
  }

  private async watchExit(): Promise<void> {
    let code: number | null = null;
    try {
      const result = await this.container?.wait();
      code = typeof result?.StatusCode === "number" ? result.StatusCode : null;
    } catch (error) {
      const status = dockerStatus(error);
      if (status && status !== 404) {
        logger.debug(`wait ${this.name}: ${dockerErrorText(error)}`);
      }
    }

    await this.finish(this.stopReason ?? "exited", code, this.stopMessage);
  }

  private async finish(reason: ExitReason, code: number | null, message?: string): Promise<void> {
    if (this.done) return;
    this.done = true;

    if (this.ttlTimer) {
      clearTimeout(this.ttlTimer);
      this.ttlTimer = null;
    }

    for (const sink of this.sinks) sink.close();
    this.sinks = [];

    if (this.attachStream) {
      this.attachStream.removeAllListeners();
      const destroyable = this.attachStream as { destroy?: () => void };
      if (typeof destroyable.destroy === "function") destroyable.destroy();
      this.attachStream = null;
    }

    // контейнер удаляется ДО уведомления клиента: сразу после "exit"
    // можно спокойно запускать следующий
    await this.forceRemove();

    const exit: SandboxExit = {
      code,
      reason,
      message: message ?? defaultExitMessage(reason, code),
    };
    logger.info(`container ${this.name} finished`, { code, reason });
    this.resolveFinished(exit);
    this.events.onExit(exit);
  }

  private async forceRemove(): Promise<void> {
    const container = this.container;
    if (!container) return;
    try {
      await container.remove({ force: true, v: true });
      logger.debug(`container ${this.name} removed`);
    } catch (error) {
      if (!isNotFound(error)) {
        logger.warn(`не удалось удалить ${this.name}: ${dockerErrorText(error)}`);
      }
    }
  }
}

