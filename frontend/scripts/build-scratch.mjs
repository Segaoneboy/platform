#!/usr/bin/env node
/**
 * Собирает официальный scratch-gui в frontend/public/scratch, чтобы вкладка
 * Scratch 3.0 работала без интернета (TurboWarp и scratch.mit.edu запрещают
 * встраивание в iframe, поэтому онлайн-редактор показать в рамке нельзя).
 *
 *   npm run scratch:build              клонировать (если нужно) и собрать
 *   npm run scratch:build -- --force   переклонировать исходники
 *   npm run scratch:build -- --help
 *
 * Требуется: git, node >= 18, ~2 ГБ диска, 10–20 минут. Интернет нужен только
 * на время сборки — готовый редактор дальше работает офлайн.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const REPO = "https://github.com/scratchfoundation/scratch-gui.git";
const SRC_DIR = join(ROOT, ".cache", "scratch-gui");
const BUILD_DIR = join(SRC_DIR, "build");
const TARGET_DIR = join(ROOT, "public", "scratch");

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(`Сборка Scratch 3.0 в public/scratch

  npm run scratch:build              клонировать scratch-gui и собрать
  npm run scratch:build -- --force   удалить кэш исходников и собрать заново

Исходники кэшируются в .cache/scratch-gui (в git не попадают).
Нужны git, node >= 18, ~2 ГБ диска и 10–20 минут.`);
  process.exit(0);
}

function run(command, commandArgs, cwd) {
  console.log(`\n$ ${command} ${commandArgs.join(" ")}`);
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) {
    console.error(`Не удалось запустить ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`Команда завершилась с кодом ${result.status ?? "?"}.`);
    process.exit(result.status ?? 1);
  }
}

run("git", ["--version"], ROOT);

if (args.includes("--force") && existsSync(SRC_DIR)) {
  console.log(`\nУдаляю кэш исходников: ${SRC_DIR}`);
  rmSync(SRC_DIR, { recursive: true, force: true });
}

if (!existsSync(join(SRC_DIR, "package.json"))) {
  mkdirSync(dirname(SRC_DIR), { recursive: true });
  run("git", ["clone", "--depth", "1", REPO, SRC_DIR], ROOT);
}

run("npm", ["install", "--no-audit", "--no-fund"], SRC_DIR);
run("npm", ["run", "build"], SRC_DIR);

if (!existsSync(join(BUILD_DIR, "index.html"))) {
  console.error(`Сборка не создала ${join(BUILD_DIR, "index.html")} — смотрите вывод webpack выше.`);
  process.exit(1);
}

console.log(`\nКопирую ${BUILD_DIR} -> ${TARGET_DIR}`);
mkdirSync(TARGET_DIR, { recursive: true });
// чистим прошлую сборку, но оставляем README.md (он в git)
for (const entry of readdirSync(TARGET_DIR)) {
  if (entry === "README.md") continue;
  rmSync(join(TARGET_DIR, entry), { recursive: true, force: true });
}
// publicPath в scratch-gui равен "auto", поэтому сборка работает из /scratch/
cpSync(BUILD_DIR, TARGET_DIR, { recursive: true });

console.log(`
Готово: редактор доступен по /scratch/index.html.
Запускайте этот скрипт до "docker compose build", если образ фронтенда
должен содержать Scratch.
`);
