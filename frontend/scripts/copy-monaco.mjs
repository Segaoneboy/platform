import { cp, mkdir, rm, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Копирует собранный Monaco в public/monaco/vs, чтобы редактор работал без CDN
 * (школьные сети часто без доступа в интернет). Запускается через predev/prebuild.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "node_modules/monaco-editor/min/vs");
const target = resolve(root, "public/monaco/vs");

try {
  await stat(source);
} catch {
  console.error("[monaco] не найден node_modules/monaco-editor — выполните npm install");
  process.exit(1);
}

await rm(target, { recursive: true, force: true });
await mkdir(dirname(target), { recursive: true });
await cp(source, target, { recursive: true });
console.log(`[monaco] ассеты скопированы в ${target}`);
