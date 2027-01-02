// Make generated JavaScript smaller without changing how it runs.
// Generated code uses only single-line strings and templates, so removing
// blank lines, comment-only lines, and leading indentation is safe.
export function minifyCode(code) {
  const out = [];
  for (const line of String(code).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    if (trimmed.startsWith("//")) continue;
    out.push(trimmed);
  }
  return out.length === 0 ? "" : `${out.join("\n")}\n`;
}
