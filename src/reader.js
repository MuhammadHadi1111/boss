import { BossError } from "./errors.js";

export const KEYWORDS = new Map([
  ["let", "LET"],
  ["const", "CONST"],
  ["function", "FUNCTION"],
  ["return", "RETURN"],
  ["if", "IF"],
  ["else", "ELSE"],
  ["end", "END"],
  ["while", "WHILE"],
  ["for", "FOR"],
  ["in", "IN"],
  ["to", "TO"],
  ["break", "BREAK"],
  ["continue", "CONTINUE"],
  ["try", "TRY"],
  ["catch", "CATCH"],
  ["throw", "THROW"],
  ["import", "IMPORT"],
  ["export", "EXPORT"],
  ["as", "AS"],
  ["tool", "TOOL"],
  ["true", "TRUE"],
  ["false", "FALSE"],
  ["null", "NULL"],
  ["and", "AND"],
  ["or", "OR"],
  ["not", "NOT"],
]);

const SINGLE = new Map([
  ["+", "PLUS"],
  ["-", "MINUS"],
  ["*", "STAR"],
  ["/", "SLASH"],
  ["%", "PERCENT"],
  ["(", "LPAREN"],
  [")", "RPAREN"],
  ["[", "LBRACKET"],
  ["]", "RBRACKET"],
  ["{", "LBRACE"],
  ["}", "RBRACE"],
  [",", "COMMA"],
  [":", "COLON"],
  [".", "DOT"],
  ["=", "EQ"],
  ["<", "LT"],
  [">", "GT"],
]);

const DOUBLE = new Map([
  ["==", "EQEQ"],
  ["!=", "NEQ"],
  ["<=", "LTE"],
  [">=", "GTE"],
]);

const ESCAPES = new Map([
  ["n", "\n"],
  ["t", "\t"],
  ["r", "\r"],
  ["\\", "\\"],
  ['"', '"'],
  ["{", "{"],
  ["}", "}"],
]);

export class Reader {
  constructor(source, file = "<program>", startLine = 1, startColumn = 1, errorSource = source) {
    this.source = source;
    this.file = file;
    this.pos = 0;
    this.line = startLine;
    this.column = startColumn;
    this.errorSource = errorSource;
    this.tokens = [];
  }

  error(message, hint, line = this.line, column = this.column) {
    return new BossError(message, hint, { file: this.file, line, column }, this.errorSource);
  }

  atEnd() {
    return this.pos >= this.source.length;
  }

  peek(offset = 0) {
    const index = this.pos + offset;
    if (index >= this.source.length) return "";
    return this.source[index];
  }

  advance() {
    const ch = this.source[this.pos];
    this.pos += 1;
    if (ch === "\n") {
      this.line += 1;
      this.column = 1;
    } else {
      this.column += 1;
    }
    return ch;
  }

  push(kind, value, line = this.line, column = this.column) {
    this.tokens.push({ kind, value, line, column });
  }

  read() {
    while (!this.atEnd()) {
      const ch = this.peek();
      if (ch === " " || ch === "\t" || ch === "\r") {
        this.advance();
        continue;
      }
      if (ch === "\n") {
        const line = this.line;
        const column = this.column;
        this.advance();
        this.push("NEWLINE", "\n", line, column);
        continue;
      }
      if (ch === "#") {
        while (!this.atEnd() && this.peek() !== "\n") this.advance();
        continue;
      }
      const line = this.line;
      const column = this.column;
      if (ch >= "0" && ch <= "9") {
        this.readNumber(line, column);
        continue;
      }
      if (ch === '"') {
        this.readText(line, column);
        continue;
      }
      if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
        this.readWord(line, column);
        continue;
      }
      const two = ch + this.peek(1);
      if (DOUBLE.has(two)) {
        this.advance();
        this.advance();
        this.push(DOUBLE.get(two), two, line, column);
        continue;
      }
      if (SINGLE.has(ch)) {
        this.advance();
        this.push(SINGLE.get(ch), ch, line, column);
        continue;
      }
      if (ch === ";") {
        throw this.error(
          "Boss does not use ';'.",
          "End the statement with a line break. Remove the ';'.",
          line,
          column,
        );
      }
      if (ch === "&" || ch === "|") {
        throw this.error(
          `Boss does not use '${ch}' for logic.`,
          "Use the words 'and' and 'or'.",
          line,
          column,
        );
      }
      if (ch === "!") {
        throw this.error(
          "Boss does not use '!' by itself.",
          "Use 'not' for logic, and '!=' for 'is not equal to'.",
          line,
          column,
        );
      }
      throw this.error(
        `I do not know the character '${ch}'.`,
        "Remove it, or put text in quotes.",
        line,
        column,
      );
    }
    this.push("EOF", null, this.line, this.column);
    return this.tokens;
  }

  readNumber(line, column) {
    let text = "";
    while (this.peek() >= "0" && this.peek() <= "9") text += this.advance();
    if (this.peek() === ".") {
      const dotLine = this.line;
      const dotColumn = this.column;
      if (!(this.peek(1) >= "0" && this.peek(1) <= "9")) {
        throw this.error(
          "Put at least one digit after the decimal point.",
          "Write a digit after the point, like 1.0, or remove the point.",
          dotLine,
          dotColumn,
        );
      }
      text += this.advance();
      while (this.peek() >= "0" && this.peek() <= "9") text += this.advance();
    }
    const next = this.peek();
    if ((next >= "a" && next <= "z") || (next >= "A" && next <= "Z") || next === "_") {
      throw this.error(
        `A number cannot be followed by '${next}'.`,
        "Add a space or an operator after the number. Names cannot start with a digit.",
      );
    }
    const value = Number(text);
    if (!Number.isFinite(value)) {
      throw this.error(
        "This number is too large to use.",
        "Use a smaller number.",
        line,
        column,
      );
    }
    this.push("NUMBER", value, line, column);
  }

  readWord(line, column) {
    let text = "";
    while (true) {
      const ch = this.peek();
      if (
        (ch >= "a" && ch <= "z") ||
        (ch >= "A" && ch <= "Z") ||
        (ch >= "0" && ch <= "9") ||
        ch === "_"
      ) {
        text += this.advance();
      } else {
        break;
      }
    }
    if (KEYWORDS.has(text)) {
      this.push(KEYWORDS.get(text), text, line, column);
    } else {
      this.push("IDENT", text, line, column);
    }
  }

  readText(startLine, startColumn) {
    this.advance();
    const parts = [];
    let text = "";
    const flush = () => {
      if (text.length > 0) {
        parts.push({ type: "text", value: text });
        text = "";
      }
    };
    while (true) {
      if (this.atEnd() || this.peek() === "\n") {
        throw this.error(
          "This text is missing its closing quote.",
          'Add a " at the end of the text. Keep the text on one line.',
          startLine,
          startColumn,
        );
      }
      const ch = this.advance();
      if (ch === '"') {
        flush();
        if (parts.length === 0) parts.push({ type: "text", value: "" });
        this.push("STRING", parts, startLine, startColumn);
        return;
      }
      if (ch === "\\") {
        if (this.atEnd() || this.peek() === "\n") {
          throw this.error(
            "This text ends with a backslash and has no closing quote.",
            'Add the letter after the backslash, or remove the backslash. Then add the closing ".',
            this.line,
            this.column,
          );
        }
        const escLine = this.line;
        const escColumn = this.column;
        const esc = this.advance();
        if (!ESCAPES.has(esc)) {
          throw this.error(
            `I do not know the escape '\\${esc}'.`,
            "Use \\n, \\t, \\r, \\\\, \\\", \\{, or \\}.",
            escLine,
            escColumn,
          );
        }
        text += ESCAPES.get(esc);
        continue;
      }
      if (ch === "{") {
        if (this.peek() === "{") {
          this.advance();
          text += "{";
          continue;
        }
        flush();
        const openLine = this.line;
        const openColumn = this.column - 1;
        const exprLine = this.line;
        const exprColumn = this.column;
        let exprSource = "";
        let depth = 0;
        let closed = false;
        while (true) {
          if (this.atEnd() || this.peek() === "\n") {
            throw this.error(
              "This { in text has no closing }.",
              "Close the value with '}', or write '{{' for a literal '{'. Keep the text on one line.",
              openLine,
              openColumn,
            );
          }
          const c = this.advance();
          if (c === '"') {
            exprSource += c;
            let innerClosed = false;
            while (!this.atEnd() && this.peek() !== "\n") {
              const d = this.advance();
              exprSource += d;
              if (d === "\\") {
                if (!this.atEnd() && this.peek() !== "\n") exprSource += this.advance();
              } else if (d === '"') {
                innerClosed = true;
                break;
              }
            }
            if (!innerClosed) {
              throw this.error(
                "This text inside {} is missing its closing quote.",
                'Add the closing " before the }. Keep the text on one line.',
                openLine,
                openColumn,
              );
            }
            continue;
          }
          if (c === "{") {
            depth += 1;
            exprSource += c;
            continue;
          }
          if (c === "}") {
            if (depth === 0) {
              closed = true;
              break;
            }
            depth -= 1;
            exprSource += c;
            continue;
          }
          exprSource += c;
        }
        if (!closed) {
          throw this.error(
            "This { in text has no closing }.",
            "Close the value with '}', or write '{{' for a literal '{'.",
            openLine,
            openColumn,
          );
        }
        if (exprSource.trim() === "") {
          throw this.error(
            "Put a value inside {} in this text.",
            'Write a name or value inside the braces, like "{name}".',
            openLine,
            openColumn,
          );
        }
        parts.push({
          type: "expr",
          source: exprSource,
          line: exprLine,
          column: exprColumn,
        });
        continue;
      }
      if (ch === "}") {
        if (this.peek() === "}") {
          this.advance();
          text += "}";
          continue;
        }
        throw this.error(
          "This } in text has no match.",
          "Write '}}' to put a '}' in text, or remove this '}'.",
          this.line,
          this.column - 1,
        );
      }
      text += ch;
    }
  }
}

export function read(source, file) {
  return new Reader(source, file).read();
}
