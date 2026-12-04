import { createServer } from "node:http";
import { config, packageInfo } from "./config";
import { docker } from "./docker/client";
import { SandboxRunner } from "./docker/sandboxRunner";
import { createApp } from "./http";
import { logger } from "./logger";
import { attachWebSocketServer } from "./ws";

/** Как часто подчищаем контейнеры, оставшиеся от упавших инстансов бэкенда. */
const REAPER_INTERVAL_MS = 60_000;

async function main(): Promise<void> {
  const runner = new SandboxRunner(docker, config.sandbox);
  const app = createApp(runner);
  const server = createServer(app);
  const ws = attachWebSocketServer(server, runner);

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen(config.port, config.host, () => {
      server.off("error", onError);
      resolve();
    });
  });

  logger.info(`${packageInfo.name} v${packageInfo.version} → http://${config.host}:${config.port} (ws path: ${config.wsPath})`);

  // Диагностика при старте: не падаем, если Docker недоступен — фронтенд
  // должен открываться и показывать понятную ошибку.
  const status = await runner.status();
  if (!status.docker.connected) {
    logger.warn(`Docker недоступен: ${status.docker.error ?? "нет соединения"}`);
    logger.warn("Проверьте `docker info` и доступ к /var/run/docker.sock. Запуск кода будет недоступен.");
  } else {
    logger.info(`Docker ${status.docker.version ?? ""} подключён, активных запусков: ${status.activeRuns}`);
    if (!status.image.available) {
      logger.warn(`Образ песочницы «${status.image.name}» не найден. Соберите: npm run sandbox:build`);
    }
    if (status.network.warning) logger.warn(status.network.warning);

    // Подчищаем то, что осталось от предыдущего запуска бэкенда.
    const removed = await runner.reapOrphans(10 * 60_000);
    if (removed > 0) logger.info(`на старте удалено ${removed} старых контейнер(ов)`);
  }

  const reaper = setInterval(() => {
    void runner.reapOrphans();
  }, REAPER_INTERVAL_MS);
  reaper.unref();

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal}: останавливаю контейнеры и закрываю сервер...`);

    const forceExit = setTimeout(() => {
      logger.error("graceful shutdown не уложился в таймаут — выхожу принудительно");
      process.exit(1);
    }, config.shutdownTimeoutMs);
    forceExit.unref();

    try {
      clearInterval(reaper);
      await runner.stopAll("disconnect");
      await ws.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      logger.info("остановлено чисто");
    } catch (error) {
      logger.error("ошибка при остановке", error);
    } finally {
      clearTimeout(forceExit);
      process.exit(0);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => logger.error("unhandledRejection", reason));
  process.on("uncaughtException", (error) => {
    logger.error("uncaughtException", error);
    // лучше умереть и быть перезапущенным супервизором, чем работать в неопределённом состоянии
    void shutdown("uncaughtException");
  });
}

main().catch((error) => {
  logger.error("не удалось запустить сервер", error);
  process.exit(1);
});
