import Dockerode from "dockerode";
import { config } from "../config";
import { dockerErrorText } from "./errors";

/**
 * Клиент Docker. Умеет работать через unix-сокет (по умолчанию) и через
 * DOCKER_HOST=tcp://... / npipe://... (полезно на macOS/Windows при локальной разработке).
 */
function createDockerClient(): Dockerode {
  const dockerHost = process.env.DOCKER_HOST?.trim();

  if (dockerHost) {
    if (dockerHost.startsWith("unix://")) {
      return new Dockerode({ socketPath: dockerHost.slice("unix://".length) });
    }
    if (dockerHost.startsWith("npipe://")) {
      return new Dockerode({ socketPath: dockerHost.slice("npipe://".length) });
    }
    if (/^(tcp|http|https):\/\//.test(dockerHost)) {
      const url = new URL(dockerHost.replace(/^tcp:\/\//, "http://"));
      const isTls = url.protocol === "https:";
      return new Dockerode({
        host: url.hostname,
        port: Number(url.port || (isTls ? 2376 : 2375)),
        protocol: isTls ? "https" : "http",
      });
    }
  }

  return new Dockerode({ socketPath: config.dockerSocket, timeout: 30_000 });
}

export const docker = createDockerClient();

export interface DockerPing {
  connected: boolean;
  version?: string;
  apiVersion?: string;
  error?: string;
}

/** Проверка живости демона. Никогда не бросает исключение. */
export async function pingDocker(): Promise<DockerPing> {
  try {
    await docker.ping();
    const version = await docker.version();
    return {
      connected: true,
      version: typeof version.Version === "string" ? version.Version : undefined,
      apiVersion: typeof version.ApiVersion === "string" ? version.ApiVersion : undefined,
    };
  } catch (error) {
    return { connected: false, error: dockerErrorText(error) };
  }
}
