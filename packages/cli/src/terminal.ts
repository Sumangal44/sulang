/**
 * Small terminal helpers used by the SuLang REPL.
 */

export function clearScreen(): void {
  process.stdout.write("\x1Bc");
}

export function isTTY(): boolean {
  return process.stdout.isTTY === true;
}

export function cursorUp(lines: number): void {
  process.stdout.write(`\x1B[${lines}A`);
}

export function cursorDown(lines: number): void {
  process.stdout.write(`\x1B[${lines}B`);
}
