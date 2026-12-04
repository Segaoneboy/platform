/**
 * Убираем ANSI-последовательности (colorama, tqdm, pip и т.п.):
 * терминал у нас текстовый, «цветные» байты только мусорят вывод.
 */
// eslint-disable-next-line no-control-regex
const ANSI_PATTERN =
  /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g;

export function stripAnsi(input: string): string {
  return input.replace(ANSI_PATTERN, "");
}

/** Нормализуем переводы строк: \r\n -> \n, одиночный \r (прогресс-бары) выкидываем. */
export function normalizeNewlines(input: string): string {
  return input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}
