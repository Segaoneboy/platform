import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { config, packageInfo } from "./config";
import type { SandboxRunner } from "./docker/sandboxRunner";
import { logger } from "./logger";

/**
 * HTTP-часть API. WebSocket живёт на этом же сервере (см. ws.ts),
 * поэтому фронтенду достаточно одного адреса.
 */
export function createApp(runner: SandboxRunner): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(
    cors({
      origin: config.corsOrigins.includes("*") ? true : config.corsOrigins,
      methods: ["GET", "OPTIONS"],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: "64kb" }));

  app.get("/", (_req: Request, res: Response) => {
    res.json({
      service: packageInfo.name,
      version: packageInfo.version,
      ws: config.wsPath,
      endpoints: ["/health", "/api/health", "/api/config"],
    });
  });

  /** Liveness: не трогает Docker, чтобы не пугать kubernetes/uptime-мониторинг. */
  app.get("/health", (_req: Request, res: Response) => {
    res.json({ ok: true, uptimeSeconds: Math.round(process.uptime()), now: new Date().toISOString() });
  });

  /** Readiness: Docker-демон, сеть песочницы, образ. */
  app.get("/api/health", async (_req: Request, res: Response) => {
    try {
      const status = await runner.status();
      const ok = status.docker.connected && status.image.available;
      res.status(ok ? 200 : 503).json({ ok, ...status });
    } catch (error) {
      logger.error("health check failed", error);
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.get("/api/config", (_req: Request, res: Response) => {
    res.json({
      wsPath: config.wsPath,
      sandbox: runner.limits,
    });
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error("http error", error);
    if (res.headersSent) return;
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
