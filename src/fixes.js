// Safe, simple repairs for common slips in Boss files.
export function fixSource(source) {
  const lines = String(source).split(/\r?\n/);
  const changes = [];
  const outLines = [];

  lines.forEach((line, index) => {
    const lineNo = index + 1;
    let result = "";
    let inString = false;
    let i = 0;
    let changed = false;
    const indentMatch = /^[ \t]*/.exec(line);
    const indent = indentMatch ? indentMatch[0] : "";
    while (i < line.length) {
      const ch = line[i];
      if (inString) {
        result += ch;
        if (ch === "\\" && i + 1 < line.length) {
          result += line[i + 1];
          i += 2;
          continue;
        }
        if (ch === '"') inString = false;
        i += 1;
        continue;
      }
      if (ch === '"') {
        inString = true;
        result += ch;
        i += 1;
        continue;
      }
      if (ch === "#") {
        result += line.slice(i);
        break;
      }
      if (ch === "/" && line[i + 1] === "/") {
        result += `#${line.slice(i + 2)}`;
        changes.push({ line: lineNo, kind: "comment", text: "changed // comment to #" });
        changed = true;
        break;
      }
      if (ch === ";") {
        let j = i + 1;
        while (line[j] === " " || line[j] === "\t") j += 1;
        const restIsEmpty =
          j >= line.length ||
          line[j] === "#" ||
          (line[j] === "/" && line[j + 1] === "/");
        if (restIsEmpty) {
          changes.push({ line: lineNo, kind: "semicolon", text: "removed ';'" });
          i += 1;
        } else {
          result = `${result.replace(/[ \t]+$/, "")}\n${indent}`;
          changes.push({
            line: lineNo,
            kind: "semicolon",
            text: "changed ';' to a line break",
          });
          i = j;
        }
        changed = true;
        continue;
      }
      if (ch === "!") {
        if (line[i + 1] === "=") {
          result += "!=";
          i += 2;
          continue;
        }
        result += "not";
        const next = line[i + 1];
        if (next !== undefined && next !== " " && next !== "\t" && next !== "(" && next !== "[") {
          result += " ";
        }
        changes.push({ line: lineNo, kind: "not", text: "changed '!' to 'not'" });
        changed = true;
        i += 1;
        continue;
      }
      if (ch === "&" || ch === "|") {
        const word = ch === "&" ? "and" : "or";
        if (line[i + 1] === ch) i += 2;
        else i += 1;
        result = `${result.replace(/[ \t]+$/, "")} ${word} `;
        while (line[i] === " " || line[i] === "\t") i += 1;
        changes.push({
          line: lineNo,
          kind: "logic",
          text: `changed '${ch}' to '${word}'`,
        });
        changed = true;
        continue;
      }
      result += ch;
      i += 1;
    }
    outLines.push(changed ? result.replace(/[ \t]+$/, "") : line);
  });

  return { text: outLines.join("\n"), changes };
}
