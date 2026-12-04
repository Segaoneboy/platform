/** Утилиты для аккуратной работы с ошибками Docker API. */

export interface DockerError extends Error {
  statusCode?: number;
  reason?: string;
  code?: string;
  json?: { message?: string };
}

export function asDockerError(error: unknown): DockerError {
  if (error instanceof Error) return error as DockerError;
  return new Error(String(error)) as DockerError;
}

export function dockerErrorText(error: unknown): string {
  const err = asDockerError(error);
  return err.json?.message || err.reason || err.message || "Неизвестная ошибка Docker";
}

export function dockerStatus(error: unknown): number | undefined {
  return asDockerError(error).statusCode;
}

export function isNotFound(error: unknown): boolean {
  return dockerStatus(error) === 404;
}

/** 304/409 — контейнер уже остановлен или остановка уже идёт. */
export function isAlreadyStopped(error: unknown): boolean {
  const status = dockerStatus(error);
  return status === 304 || status === 409 || status === 404;
}

/** Демон не запущен / нет доступа к сокету / неверный DOCKER_HOST. */
export function isDockerUnavailable(error: unknown): boolean {
  const err = asDockerError(error);
  const text = `${err.message} ${err.code ?? ""}`.toLowerCase();
  return (
    err.code === "ENOENT" ||
    err.code === "ECONNREFUSED" ||
    err.code === "EACCES" ||
    err.code === "EPERM" ||
    text.includes("connect enoent") ||
    text.includes("no such file or directory") ||
    text.includes("connect econnrefused") ||
    text.includes("permission denied")
  );
}
