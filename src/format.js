import { read } from "./reader.js";
import { Parser } from "./parser.js";

const CLOSING_BRACKETS = new Set(["RPAREN", "RBRACKET", "RBRACE"]);
const OPENING_BRACKETS = new Set(["LPAREN", "LBRACKET", "LBRACE"]);

function lineStartsBlock(tokens) {
  return (
    tokens.length >= 2 &&
    tokens[0].kind === "IDENT" &&
    tokens[0].value === "test" &&
    tokens[1].kind === "STRING"
  );
}

export function formatSource(source, file = "<program>") {
  const tokens = read(source, file);
  new Parser(tokens, { file, source }).parseProgram();
  const byLine = new Map();
  for (const tok of tokens) {
    if (tok.kind === "NEWLINE" || tok.kind === "EOF") continue;
    if (!byLine.has(tok.line)) byLine.set(tok.line, []);
    byLine.get(tok.line).push(tok);
  }
  const rawLines = source.split(/\r?\n/);
  let blockDepth = 0;
  let bracketDepth = 0;
  let lastToken = null;
  const out = [];
  let blankPending = false;

  for (let lineNo = 1; lineNo <= rawLines.length; lineNo += 1) {
    const raw = rawLines[lineNo - 1];
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      if (out.length > 0) blankPending = true;
      continue;
    }
    const lineTokens = byLine.get(lineNo) || [];
    const first = lineTokens[0];
    const dedentBlock = first && (first.kind === "END" || first.kind === "ELSE" || first.kind === "CATCH") ? 1 : 0;
    const dedentBracket = first && CLOSING_BRACKETS.has(first.kind) ? 1 : 0;
    const level = Math.max(0, blockDepth - dedentBlock) + Math.max(0, bracketDepth - dedentBracket);
    const indented = `${" ".repeat(level * 2)}${trimmed}`;
    if (blankPending) {
      out.push("");
      blankPending = false;
    }
    out.push(indented);

    if (lineStartsBlock(lineTokens)) {
      blockDepth += 1;
    }
    const elseIfLine = first && first.kind === "ELSE";
    for (const tok of lineTokens) {
      if (tok.kind === "FUNCTION") {
        const isType =
          lastToken &&
          (lastToken.kind === "COLON" ||
            (lastToken.kind === "IDENT" && lastToken.value === "returns"));
        if (!isType) blockDepth += 1;
      } else if (tok.kind === "IF" && elseIfLine) {
        // 'else if' continues the same block, so it adds no new level.
      } else if (tok.kind === "TOOL" || tok.kind === "WHILE" || tok.kind === "FOR" || tok.kind === "TRY" || tok.kind === "IF") {
        blockDepth += 1;
      } else if (tok.kind === "END") {
        blockDepth = Math.max(0, blockDepth - 1);
      } else if (OPENING_BRACKETS.has(tok.kind)) {
        bracketDepth += 1;
      } else if (CLOSING_BRACKETS.has(tok.kind)) {
        bracketDepth = Math.max(0, bracketDepth - 1);
      }
      lastToken = tok;
    }
  }

  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.length === 0 ? "" : `${out.join("\n")}\n`;
}
