export class BossError extends Error {
  constructor(message, hint, loc = {}, source = null) {
    super(message);
    this.name = "BossError";
    this.message = message;
    this.hint = hint || "Read the message and fix this line.";
    this.file = loc.file || "<program>";
    this.line = loc.line || 1;
    this.column = loc.column || 1;
    this.source = source;
  }

  format() {
    return formatBossError(this.file, this.line, this.column, this.message, this.hint, this.source);
  }
}

export function formatBossError(file, line, column, message, hint, source) {
  const lines = [`Boss error in ${file} at line ${line}, column ${column}`];
  if (typeof source === "string") {
    const sourceLines = source.split(/\r?\n/);
    const text = sourceLines[line - 1];
    if (text !== undefined) {
      const shown = text.replace(/\t/g, "  ");
      const prefix = `${String(line).padStart(4, " ")} | `;
      const before = text.slice(0, Math.max(0, column - 1)).replace(/\t/g, "  ");
      lines.push(`${prefix}${shown}`);
      lines.push(`${" ".repeat(prefix.length + before.length)}^`);
    }
  }
  lines.push(message);
  lines.push(`What to do: ${hint}`);
  return lines.join("\n");
}

export function errorAt(tok, message, hint, file, source) {
  return new BossError(message, hint, { file, line: tok.line, column: tok.column }, source);
}
