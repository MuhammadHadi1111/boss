// Built by scripts/build-playground.js. Do not edit by hand.
(function () {
  "use strict";
// ---- errors.js ----

const ERROR_CODES = {
  E010: {
    title: "Syntax error",
    text: "Boss could not read this part of the program. A word, sign, or line is not in the right place.",
    causes: [
      "A quote, bracket, or brace is missing or closed in the wrong place.",
      "Text has a value inside { } that is not a name or value.",
      "A line has two statements without a line break between them.",
      "A semicolon or a sign like & or | was used where Boss wants plain words.",
    ],
    fix: "Read the line that the caret points to. Fix the sign or word there, then run the program again.",
  },
  E011: {
    title: "Missing end",
    text: "A block of code was opened, but it was not closed with end.",
    causes: [
      "A function, if, while, for, try, tool, or test block has no end.",
      "An end is missing after an else or catch part.",
      "An end is inside text or a comment, so Boss cannot see it.",
    ],
    fix: "Add end on its own line after the block. Each block needs one end.",
  },
  E020: {
    title: "Name error",
    text: "A name is missing, used twice, or cannot be changed.",
    causes: [
      "A let, const, function, or import has a name that was not declared.",
      "A name is declared two times in the same place.",
      "A const value, loop name, or function name is changed with =.",
      "A module name or export name is spelled wrong.",
    ],
    fix: "Check the spelling. Declare a new name with let or const before you use it.",
  },
  E030: {
    title: "Type error",
    text: "A value has the wrong kind for what the code asks it to do.",
    causes: [
      "A type hint says number, but the value is text.",
      "Math or logic is used on the wrong kind of value.",
      "A map field or list index is used on the wrong kind of value.",
      "A function returns a different type than its returns hint.",
    ],
    fix: "Use a value of the right type, or change the type hint to match the value.",
  },
  E040: {
    title: "Call error",
    text: "A function or tool was called in a way that does not match what it needs.",
    causes: [
      "A required argument is missing.",
      "Too many arguments were passed.",
      "An argument name is spelled wrong.",
      "A value that is not a function was called with ( ).",
    ],
    fix: "Check the function name and the arguments. Use the names that the function lists.",
  },
  E050: {
    title: "Runtime error",
    text: "The program was valid, but something went wrong while it was running.",
    causes: [
      "A number was divided by zero.",
      "A list index or map key is outside the value.",
      "A file, web address, or value was not found.",
      "The program threw an error on purpose with throw or error().",
    ],
    fix: "Read the message and the line number. Check the values near that line, or use try and catch.",
  },
  E060: {
    title: "File or module error",
    text: "Boss could not load a file or a module.",
    causes: [
      "The file path is wrong or the file does not exist.",
      "The file name does not end with .boss.",
      "Two files import each other in a loop.",
      "The module name is not a built-in module.",
    ],
    fix: "Check the path and the file ending. Run boss list-modules to see the built-in modules.",
  },
  E070: {
    title: "Command line error",
    text: "The boss command was typed with a missing or wrong part.",
    causes: [
      "A command name or option is spelled wrong.",
      "A command needs a file, and no file was given.",
      "An option needs a value after it.",
    ],
    fix: "Run boss help to see the commands and examples. Fix the command and try again.",
  },
  E080: {
    title: "Test error",
    text: "A test block failed, or a test block is not set up right.",
    causes: [
      "check_equal or check found a value that is not what the test expected.",
      "A test name is used twice.",
      "A test file has no test blocks.",
    ],
    fix: "Read the line in the test that failed. Fix the code or the expected value, then run boss test again.",
  },
  E090: {
    title: "C compiler problem",
    text: "Boss could not use the C compiler to make a native program.",
    causes: [
      "The computer has no C compiler (gcc, cc, or clang).",
      "The C compiler stopped with an error.",
    ],
    fix: "Install gcc, or set the CC variable to a C compiler. Then run the command again.",
  },
  E200: {
    title: "Not supported in a native build",
    text: "This part of Boss works with the JavaScript build, but the native build cannot make it yet.",
    causes: [
      "The program uses a feature that the native build does not have yet.",
      "The program uses a module that only works in a browser or with Node.js.",
    ],
    fix: "Run this program with plain boss run instead, or remove the part that the native build cannot use.",
  },
  E201: {
    title: "Browser or web code in a native build",
    text: "The page, game, and web modules need a browser or Node.js. A native program is a plain command line program.",
    causes: [
      "The file imports page, game, or web.",
      "A helper from one of those modules is used in a native build.",
    ],
    fix: "Run this program with plain boss run instead, or build a page or game with boss build file.boss --html.",
  },
  E202: {
    title: "Function value in a native build",
    text: "Native builds cannot make anonymous functions or closures yet. They can call named top-level functions, and they can pass a named function to list.map, list.filter, or list.reduce.",
    causes: [
      "The file uses a function expression like function(x) ... end.",
      "A function or module function is used as a value, or a function is declared inside a block.",
      "A named argument is used on a function value.",
    ],
    fix: "Run this program with plain boss run instead, or use a named top-level function and a plain loop.",
  },
};

const ERROR_CODE_LIST = Object.keys(ERROR_CODES);

function errorCodeInfo(code) {
  const key = String(code || "").toUpperCase();
  return ERROR_CODES[key] || null;
}

class BossError extends Error {
  constructor(message, hint, loc = {}, source = null, code = "E010") {
    super(message);
    this.name = "BossError";
    this.message = message;
    this.hint = hint || "Read the message and fix this line.";
    this.file = loc.file || "<program>";
    this.line = loc.line || 1;
    this.column = loc.column || 1;
    this.source = source;
    this.code = code;
  }

  format() {
    return formatBossError(
      this.file,
      this.line,
      this.column,
      this.message,
      this.hint,
      this.source,
      this.code,
    );
  }
}

function formatBossError(file, line, column, message, hint, source, code = "E010") {
  const lines = [`Boss error ${code} in ${file} at line ${line}, column ${column}`];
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

function errorAt(tok, message, hint, file, source, code = "E010") {
  return new BossError(message, hint, { file, line: tok.line, column: tok.column }, source, code);
}

// ---- reader.js ----

const KEYWORDS = new Map([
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

class Reader {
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

function read(source, file) {
  return new Reader(source, file).read();
}

// ---- parser.js ----

const TYPE_NAMES = new Set([
  "number",
  "text",
  "boolean",
  "list",
  "map",
  "function",
  "nothing",
  "any",
]);

const TYPE_HINT =
  "Use number, text, boolean, list, map, function, nothing, or any.";

function locOf(tok) {
  return { line: tok.line, column: tok.column };
}

class Parser {
  constructor(tokens, options = {}) {
    this.tokens = tokens;
    this.pos = 0;
    this.file = options.file || "<program>";
    this.source = options.source || null;
  }

  current() {
    return this.tokens[this.pos];
  }

  peek(offset = 1) {
    const index = this.pos + offset;
    if (index >= this.tokens.length) return this.tokens[this.tokens.length - 1];
    return this.tokens[index];
  }

  check(kind, value = null) {
    const tok = this.current();
    if (tok.kind !== kind) return false;
    if (value !== null && tok.value !== value) return false;
    return true;
  }

  checkWord(value) {
    const tok = this.current();
    return tok.kind === "IDENT" && tok.value === value;
  }

  match(kind, value = null) {
    if (this.check(kind, value)) {
      return this.advance();
    }
    return null;
  }

  advance() {
    const tok = this.current();
    if (tok.kind !== "EOF") this.pos += 1;
    return tok;
  }

  error(tok, message, hint, code = null) {
    const id = code || (/missing end/i.test(message) ? "E011" : "E010");
    return new BossError(
      message,
      hint,
      { file: this.file, line: tok.line, column: tok.column },
      this.source,
      id,
    );
  }

  describe(tok) {
    if (tok.kind === "EOF") return "the end of the file";
    if (tok.kind === "NEWLINE") return "the end of the line";
    if (tok.kind === "STRING") return "text";
    if (tok.kind === "NUMBER") return `the number ${tok.value}`;
    if (tok.kind === "IDENT") return `'${tok.value}'`;
    return `'${tok.value}'`;
  }

  expect(kind, message, hint) {
    if (this.check(kind)) return this.advance();
    const tok = this.current();
    throw this.error(tok, `${message}, but found ${this.describe(tok)}.`, hint);
  }

  expectName(message, hint) {
    if (this.check("IDENT")) return this.advance();
    const tok = this.current();
    throw this.error(tok, `${message}, but found ${this.describe(tok)}.`, hint);
  }

  expectWord(value, message, hint) {
    if (this.checkWord(value)) return this.advance();
    const tok = this.current();
    throw this.error(tok, `${message}, but found ${this.describe(tok)}.`, hint);
  }

  skipNewlines() {
    while (this.check("NEWLINE")) this.advance();
  }

  consumeLineEnd() {
    if (this.check("NEWLINE")) {
      this.skipNewlines();
      return;
    }
    if (this.check("EOF")) return;
    const tok = this.current();
    if (tok.kind === "END" || tok.kind === "ELSE" || tok.kind === "CATCH") {
      throw this.error(
        tok,
        `Put '${tok.value}' on its own line.`,
        `Add a line break before '${tok.value}'.`,
      );
    }
    throw this.error(
      tok,
      `Put each statement on its own line, but found ${this.describe(tok)}.`,
      "Add a line break after the statement.",
    );
  }

  requireHeaderEnd(what) {
    if (this.check("NEWLINE")) {
      this.skipNewlines();
      return;
    }
    const tok = this.current();
    if (tok.kind === "EOF") {
      throw this.error(
        tok,
        `The ${what} has no body.`,
        `Put the body on the next line, then close it with end.`,
      );
    }
    throw this.error(
      tok,
      `Put the body of the ${what} on the next line, but found ${this.describe(tok)}.`,
      "Add a line break after the header.",
    );
  }

  parseTypeHint(context) {
    let tok;
    if (this.check("FUNCTION")) {
      tok = this.advance();
    } else {
      tok = this.expectName(`I expected a type after ${context}`, TYPE_HINT);
    }
    if (!TYPE_NAMES.has(tok.value)) {
      throw this.error(
        tok,
        `I do not know the type '${tok.value}'.`,
        TYPE_HINT,
      );
    }
    return tok.value;
  }

  parseStringPlain(what) {
    const tok = this.expect(
      "STRING",
      `I expected ${what}`,
      `Put the ${what} in quotes.`,
    );
    return { text: this.plainString(tok, what), tok };
  }

  plainString(tok, what) {
    if (tok.value.some((part) => part.type === "expr")) {
      throw this.error(
        tok,
        `A ${what} cannot use {} values.`,
        `Use plain text in quotes for the ${what}.`,
      );
    }
    return tok.value.map((part) => part.value).join("");
  }

  expectClose(kind, openTok, closeChar, what) {
    if (this.check(kind)) return this.advance();
    if (this.check("EOF")) {
      throw this.error(
        openTok,
        `This ${openTok.value} has no closing ${closeChar}.`,
        `Add ${closeChar} to close ${what}.`,
      );
    }
    const tok = this.current();
    throw this.error(
      tok,
      `I expected '${closeChar}' here, but found ${this.describe(tok)}.`,
      `Add '${closeChar}' to close ${what}, or add a comma between values.`,
    );
  }

  parseProgram() {
    const body = [];
    this.skipNewlines();
    while (!this.check("EOF")) {
      body.push(this.parseStatement(true));
      this.skipNewlines();
    }
    return { type: "Program", body, loc: { line: 1, column: 1 } };
  }

  parseExpressionOnly() {
    this.skipNewlines();
    if (this.check("EOF")) {
      throw this.error(
        this.current(),
        "Put a value inside {} in this text.",
        'Write a name or value inside the braces, like "{name}".',
      );
    }
    const expr = this.parseExpression();
    this.skipNewlines();
    if (!this.check("EOF")) {
      const tok = this.current();
      throw this.error(
        tok,
        `This value inside {} has extra text after it, starting at ${this.describe(tok)}.`,
        "Use one value inside each pair of braces.",
      );
    }
    return expr;
  }

  parseStatement(topLevel) {
    const tok = this.current();
    if (tok.kind === "LET") return this.parseLet(false);
    if (tok.kind === "CONST") return this.parseLet(true);
    if (tok.kind === "FUNCTION") return this.parseFunctionDecl();
    if (tok.kind === "IF") return this.parseIf();
    if (tok.kind === "WHILE") return this.parseWhile();
    if (tok.kind === "FOR") return this.parseFor();
    if (tok.kind === "RETURN") return this.parseReturn();
    if (tok.kind === "BREAK") return this.parseBreakContinue("Break");
    if (tok.kind === "CONTINUE") return this.parseBreakContinue("Continue");
    if (tok.kind === "TRY") return this.parseTry();
    if (tok.kind === "THROW") return this.parseThrow();
    if (tok.kind === "IMPORT") {
      if (!topLevel) {
        throw this.error(
          tok,
          "Imports must be at the top of the file.",
          "Move this import to the top of the file, outside all blocks.",
        );
      }
      return this.parseImport();
    }
    if (tok.kind === "EXPORT") {
      if (!topLevel) {
        throw this.error(
          tok,
          "Exports must be at the top of the file.",
          "Move this export to the top of the file, outside all blocks.",
        );
      }
      return this.parseExport();
    }
    if (tok.kind === "TOOL") {
      if (!topLevel) {
        throw this.error(
          tok,
          "Tools must be at the top of the file.",
          "Move this tool to the top of the file, outside all blocks.",
        );
      }
      return this.parseTool();
    }
    if (
      tok.kind === "IDENT" &&
      tok.value === "test" &&
      this.peek(1).kind === "STRING"
    ) {
      if (!topLevel) {
        throw this.error(
          tok,
          "Test blocks must be at the top of the file.",
          "Move this test to the top of the file, outside all blocks.",
        );
      }
      return this.parseTest();
    }
    return this.parseSimpleStatement();
  }

  parseTest() {
    const tok = this.advance();
    const nameInfo = this.parseStringPlain("test name");
    if (nameInfo.text.trim().length === 0) {
      throw this.error(
        nameInfo.tok,
        "The test name cannot be empty.",
        'Write a short name in quotes, like test "adds two numbers".',
      );
    }
    this.requireHeaderEnd("test");
    const body = this.parseBlockUntil(["END"], tok, "test");
    this.expect(
      "END",
      "This test is missing end",
      "Add end on its own line to close the test.",
    );
    this.consumeLineEnd();
    return {
      type: "TestStmt",
      name: nameInfo.text,
      nameLoc: locOf(nameInfo.tok),
      body,
      loc: locOf(tok),
    };
  }

  parseSimpleStatement() {
    const startTok = this.current();
    const expr = this.parseExpression();
    if (this.match("EQ")) {
      const eqTok = this.tokens[this.pos - 1];
      if (
        expr.type !== "Variable" &&
        expr.type !== "Property" &&
        expr.type !== "Index"
      ) {
        throw this.error(
          eqTok,
          "Only a name, a list item, or a map field can be changed with '='.",
          "Put a name, like 'count = 1', on the left of '='.",
        );
      }
      const value = this.parseExpression();
      this.consumeLineEnd();
      return {
        type: "AssignStmt",
        target: expr,
        value,
        loc: startTok,
      };
    }
    this.consumeLineEnd();
    return { type: "ExprStmt", expr, loc: startTok };
  }

  parseLet(isConst) {
    const keyword = this.advance();
    const nameTok = this.expectName(
      `I expected a name after '${keyword.value}'`,
      `Write '${keyword.value} name = value'.`,
    );
    let typeHint = null;
    if (this.match("COLON")) {
      typeHint = this.parseTypeHint(`the name '${nameTok.value}'`);
    }
    this.expect(
      "EQ",
      `I expected '=' after the name '${nameTok.value}'`,
      `Write '${keyword.value} ${nameTok.value} = value'.`,
    );
    if (this.check("NEWLINE") || this.check("EOF")) {
      throw this.error(
        this.current(),
        "Put a value after '='.",
        "Write a value after '=', like 0 or \"text\".",
      );
    }
    const value = this.parseExpression();
    this.consumeLineEnd();
    return {
      type: "LetStmt",
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      typeHint,
      value,
      isConst,
      loc: locOf(keyword),
    };
  }

  parseParams() {
    const open = this.expect(
      "LPAREN",
      "I expected '(' after the function name",
      "Write the parameters in round brackets, like function add(a, b).",
    );
    const params = [];
    let sawDefault = false;
    this.skipNewlines();
    while (!this.check("RPAREN")) {
      if (this.check("EOF")) {
        throw this.error(
          open,
          "This ( has no closing ).",
          "Add ) after the function parameters.",
        );
      }
      const nameTok = this.expectName(
        "I expected a parameter name",
        "Write a name, like function greet(name).",
      );
      if (params.some((p) => p.name === nameTok.value)) {
        throw this.error(
          nameTok,
          `The parameter '${nameTok.value}' is used twice.`,
          "Choose another parameter name.",
        );
      }
      let typeHint = null;
      if (this.match("COLON")) {
        typeHint = this.parseTypeHint(`the parameter '${nameTok.value}'`);
      }
      let defaultExpr = null;
      if (this.match("EQ")) {
        defaultExpr = this.parseExpression();
        sawDefault = true;
      } else if (sawDefault) {
        throw this.error(
          nameTok,
          `The parameter '${nameTok.value}' has no default, but a default came before it.`,
          "Put required parameters before optional parameters.",
        );
      }
      params.push({
        name: nameTok.value,
        typeHint,
        defaultExpr,
        loc: locOf(nameTok),
      });
      this.skipNewlines();
      if (this.match("COMMA")) {
        this.skipNewlines();
        continue;
      }
      break;
    }
    this.skipNewlines();
    this.expectClose("RPAREN", open, ")", "the parameter list");
    return params;
  }

  isTypeStart(tok) {
    return tok.kind === "IDENT" || tok.kind === "FUNCTION";
  }

  maybeParseReturnHint() {
    if (this.checkWord("returns") && this.isTypeStart(this.peek(1))) {
      this.advance();
      return this.parseTypeHint("'returns'");
    }
    return null;
  }

  parseFunctionDecl() {
    const fnTok = this.advance();
    const nameTok = this.expectName(
      "I expected a function name after 'function'",
      "Write 'function name(parameters)'.",
    );
    const params = this.parseParams();
    const returnType = this.maybeParseReturnHint();
    this.requireHeaderEnd("function");
    const body = this.parseBlockUntil(["END"], fnTok, "function");
    const endTok = this.expect(
      "END",
      "This function is missing end",
      "Add end on its own line to close the function.",
    );
    this.consumeLineEnd();
    return {
      type: "FunctionDecl",
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      params,
      returnType,
      body,
      loc: locOf(fnTok),
      endLoc: locOf(endTok),
    };
  }

  parseIf() {
    const firstTok = this.advance();
    const clauses = [];
    let elseBody = null;

    const readClause = (ifTok) => {
      if (this.check("NEWLINE") || this.check("EOF")) {
        throw this.error(
          this.current(),
          "Put a condition after 'if'.",
          "Write 'if score > 10' and put the body on the next line.",
        );
      }
      const condition = this.parseExpression();
      this.requireHeaderEnd("if");
      const body = this.parseBlockUntil(["ELSE", "END"], ifTok, "if");
      clauses.push({ condition, body, loc: locOf(ifTok) });
    };

    readClause(firstTok);
    while (this.check("ELSE")) {
      const elseTok = this.advance();
      if (this.match("IF")) {
        const ifTok = this.tokens[this.pos - 1];
        readClause(ifTok);
      } else {
        this.requireHeaderEnd("else");
        elseBody = this.parseBlockUntil(["END"], elseTok, "else");
        break;
      }
    }
    const endTok = this.current();
    if (!this.check("END")) {
      if (this.check("EOF")) {
        throw this.error(
          firstTok,
          "This if is missing end.",
          "Add end on its own line to close the if.",
        );
      }
      throw this.error(
        endTok,
        "This if is missing end.",
        "Add end on its own line to close the if.",
      );
    }
    this.advance();
    this.consumeLineEnd();

    let node = null;
    let elseBranch = elseBody;
    for (let i = clauses.length - 1; i >= 0; i -= 1) {
      const clause = clauses[i];
      node = {
        type: "IfStmt",
        condition: clause.condition,
        thenBody: clause.body,
        elseBody: i === clauses.length - 1 ? elseBranch : [node],
        loc: clause.loc,
      };
      if (i === clauses.length - 1) elseBranch = [node];
    }
    if (clauses.length > 1) {
      // Rebuild a clean chain without the temporary wrapper created above.
      node = null;
      elseBranch = elseBody;
      for (let i = clauses.length - 1; i >= 0; i -= 1) {
        const clause = clauses[i];
        node = {
          type: "IfStmt",
          condition: clause.condition,
          thenBody: clause.body,
          elseBody: i === clauses.length - 1 ? elseBranch : [node],
          loc: clause.loc,
        };
        elseBranch = [node];
      }
    }
    return node;
  }

  parseWhile() {
    const tok = this.advance();
    if (this.check("NEWLINE") || this.check("EOF")) {
      throw this.error(
        this.current(),
        "Put a condition after 'while'.",
        "Write 'while count < 10' and put the body on the next line.",
      );
    }
    const condition = this.parseExpression();
    this.requireHeaderEnd("while");
    const body = this.parseBlockUntil(["END"], tok, "while");
    this.expect(
      "END",
      "This while is missing end",
      "Add end on its own line to close the while.",
    );
    this.consumeLineEnd();
    return {
      type: "WhileStmt",
      condition,
      body,
      loc: locOf(tok),
    };
  }

  parseFor() {
    const tok = this.advance();
    const nameTok = this.expectName(
      "I expected a name after 'for'",
      "Write 'for item in items' and put the body on the next line.",
    );
    this.expect(
      "IN",
      `I expected 'in' after '${nameTok.value}'`,
      "Write 'for item in items'.",
    );
    const iterable = this.parseExpression();
    let rangeEnd = null;
    if (this.match("TO")) {
      rangeEnd = this.parseExpression();
    }
    this.requireHeaderEnd("for");
    const body = this.parseBlockUntil(["END"], tok, "for");
    this.expect(
      "END",
      "This for is missing end",
      "Add end on its own line to close the for.",
    );
    this.consumeLineEnd();
    return {
      type: "ForStmt",
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      iterable,
      rangeEnd,
      body,
      loc: locOf(tok),
    };
  }

  parseReturn() {
    const tok = this.advance();
    let value = null;
    if (!this.check("NEWLINE") && !this.check("EOF")) {
      value = this.parseExpression();
    }
    this.consumeLineEnd();
    return { type: "ReturnStmt", value, loc: locOf(tok) };
  }

  parseBreakContinue(word) {
    const tok = this.advance();
    this.consumeLineEnd();
    return { type: `${word}Stmt`, loc: locOf(tok) };
  }

  parseTry() {
    const tok = this.advance();
    this.requireHeaderEnd("try");
    const tryBody = this.parseBlockUntil(["CATCH", "END"], tok, "try");
    if (!this.check("CATCH")) {
      if (this.check("END")) {
        throw this.error(
          tok,
          "This try needs a catch block.",
          "Add 'catch problem' and a block before end.",
        );
      }
      throw this.error(
        tok,
        "This try is missing end.",
        "Add catch and end on their own lines to close the try.",
      );
    }
    this.advance();
    const nameTok = this.expectName(
      "I expected a name after 'catch'",
      "Write 'catch problem' to name the error.",
    );
    this.requireHeaderEnd("catch");
    const catchBody = this.parseBlockUntil(["END"], tok, "try");
    this.expect(
      "END",
      "This try is missing end",
      "Add end on its own line to close the try.",
    );
    this.consumeLineEnd();
    return {
      type: "TryStmt",
      tryBody,
      catchName: nameTok.value,
      catchLoc: locOf(nameTok),
      catchBody,
      loc: locOf(tok),
    };
  }

  parseThrow() {
    const tok = this.advance();
    if (this.check("NEWLINE") || this.check("EOF")) {
      throw this.error(
        tok,
        "Put a value after 'throw'.",
        'Write throw "Something went wrong." or throw error("message").',
      );
    }
    const value = this.parseExpression();
    this.consumeLineEnd();
    return { type: "ThrowStmt", value, loc: locOf(tok) };
  }

  parseImport() {
    const tok = this.advance();
    const pathTok = this.expect(
      "STRING",
      "I expected a module name in quotes after 'import'",
      'Write import "text" as text, or import "./other.boss" as other.',
    );
    const path = this.plainString(pathTok, "module name");
    if (path.length === 0) {
      throw this.error(
        pathTok,
        "The module name cannot be empty.",
        'Write a module name like "text" or "./other.boss".',
      );
    }
    this.expect(
      "AS",
      `I expected 'as' after '${path}'`,
      `Write import "${path}" as a_short_name.`,
    );
    const aliasTok = this.expectName(
      "I expected a name after 'as'",
      'Write import "text" as text.',
    );
    this.consumeLineEnd();
    return {
      type: "ImportStmt",
      path,
      pathLoc: locOf(pathTok),
      alias: aliasTok.value,
      aliasLoc: locOf(aliasTok),
      loc: locOf(tok),
    };
  }

  parseExport() {
    const tok = this.advance();
    const next = this.current();
    if (next.kind === "LET") {
      const declaration = this.parseLet(false);
      return { type: "ExportStmt", declaration, loc: locOf(tok) };
    }
    if (next.kind === "CONST") {
      const declaration = this.parseLet(true);
      return { type: "ExportStmt", declaration, loc: locOf(tok) };
    }
    if (next.kind === "FUNCTION") {
      const declaration = this.parseFunctionDecl();
      return { type: "ExportStmt", declaration, loc: locOf(tok) };
    }
    throw this.error(
      next,
      "Export works on let, const, or function.",
      "Write export let name = value, export const name = value, or export function name().",
    );
  }

  parseTool() {
    const tok = this.advance();
    const nameInfo = this.parseStringPlain("tool name");
    const name = nameInfo.text;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw this.error(
        nameInfo.tok,
        `The tool name '${name}' is not valid.`,
        "Use letters, digits, and _, and start with a letter. For example: add_numbers.",
      );
    }
    this.expectWord(
      "with",
      `I expected 'with' after the tool name '${name}'`,
      'Write tool "add_numbers" with "Add two numbers.".',
    );
    const descriptionInfo = this.parseStringPlain("tool description");
    if (descriptionInfo.text.trim().length === 0) {
      throw this.error(
        descriptionInfo.tok,
        "The tool description cannot be empty.",
        "Write one short sentence that says what the tool does.",
      );
    }
    this.requireHeaderEnd("tool");

    const inputs = [];
    let returnType = null;
    let bodyStarted = false;
    const body = [];

    const looksLikeInput = () =>
      this.checkWord("input") &&
      this.peek(1).kind === "IDENT" &&
      this.peek(2).kind === "COLON";
    const looksLikeReturns = () =>
      this.checkWord("returns") && this.isTypeStart(this.peek(1));

    while (!this.check("END") && !this.check("EOF")) {
      if (looksLikeInput()) {
        const inputTok = this.current();
        if (bodyStarted) {
          throw this.error(
            inputTok,
            "Tool input lines must come before the tool body.",
            "Move this input line up, right after the tool header.",
          );
        }
        this.advance();
        const fieldTok = this.expectName(
          "I expected an input name after 'input'",
          'Write input a: number, "The first number.".',
        );
        if (inputs.some((item) => item.name === fieldTok.value)) {
          throw this.error(
            fieldTok,
            `The tool input '${fieldTok.value}' is used twice.`,
            "Choose another input name.",
          );
        }
        this.expect(
          "COLON",
          `I expected ':' after the input name '${fieldTok.value}'`,
          'Write input a: number, "The first number.".',
        );
        const typeHint = this.parseTypeHint(`the tool input '${fieldTok.value}'`);
        this.expect(
          "COMMA",
          "I expected ',' before the input description",
          'Write input a: number, "The first number.".',
        );
        const descInfo = this.parseStringPlain("input description");
        if (descInfo.text.trim().length === 0) {
          throw this.error(
            descInfo.tok,
            "The input description cannot be empty.",
            "Write a short sentence that says what this input is.",
          );
        }
        this.consumeLineEnd();
        inputs.push({
          name: fieldTok.value,
          typeHint,
          description: descInfo.text,
          loc: locOf(fieldTok),
        });
        continue;
      }
      if (looksLikeReturns()) {
        const returnsTok = this.current();
        if (bodyStarted) {
          throw this.error(
            returnsTok,
            "The returns line must come before the tool body.",
            "Move this returns line up, right after the input lines.",
          );
        }
        if (returnType !== null) {
          throw this.error(
            returnsTok,
            "This tool already has a returns line.",
            "Remove the extra returns line.",
          );
        }
        this.advance();
        returnType = this.parseTypeHint("'returns'");
        this.consumeLineEnd();
        continue;
      }
      bodyStarted = true;
      body.push(this.parseStatement(false));
    }
    if (!this.check("END")) {
      throw this.error(
        tok,
        "This tool is missing end.",
        "Add end on its own line to close the tool.",
      );
    }
    this.advance();
    this.consumeLineEnd();
    return {
      type: "ToolStmt",
      name,
      nameLoc: locOf(nameInfo.tok),
      description: descriptionInfo.text,
      inputs,
      returnType,
      body,
      loc: locOf(tok),
    };
  }

  parseBlockUntil(stops, opener, what) {
    const statements = [];
    this.skipNewlines();
    while (!stops.some((kind) => this.check(kind))) {
      if (this.check("EOF")) {
        throw this.error(
          opener,
          `This ${what} is missing end.`,
          `Add end on its own line to close the ${what}.`,
        );
      }
      statements.push(this.parseStatement(false));
      this.skipNewlines();
    }
    return statements;
  }

  parseExpression() {
    return this.parseOr();
  }

  parseOr() {
    let left = this.parseAnd();
    while (this.check("OR")) {
      const op = this.advance();
      const right = this.parseAnd();
      left = { type: "Logical", op: "or", left, right, loc: locOf(op) };
    }
    return left;
  }

  parseAnd() {
    let left = this.parseNot();
    while (this.check("AND")) {
      const op = this.advance();
      const right = this.parseNot();
      left = { type: "Logical", op: "and", left, right, loc: locOf(op) };
    }
    return left;
  }

  parseNot() {
    if (this.check("NOT")) {
      const op = this.advance();
      const operand = this.parseNot();
      return { type: "Unary", op: "not", operand, loc: locOf(op) };
    }
    return this.parseEquality();
  }

  parseEquality() {
    let left = this.parseComparison();
    while (this.check("EQEQ") || this.check("NEQ")) {
      const op = this.advance();
      const right = this.parseComparison();
      left = { type: "Binary", op: op.value, left, right, loc: locOf(op) };
    }
    return left;
  }

  parseComparison() {
    let left = this.parseTerm();
    while (
      this.check("LT") ||
      this.check("LTE") ||
      this.check("GT") ||
      this.check("GTE")
    ) {
      const op = this.advance();
      const right = this.parseTerm();
      left = { type: "Binary", op: op.value, left, right, loc: locOf(op) };
    }
    return left;
  }

  parseTerm() {
    let left = this.parseFactor();
    while (this.check("PLUS") || this.check("MINUS")) {
      const op = this.advance();
      const right = this.parseFactor();
      left = { type: "Binary", op: op.value, left, right, loc: locOf(op) };
    }
    return left;
  }

  parseFactor() {
    let left = this.parseUnary();
    while (this.check("STAR") || this.check("SLASH") || this.check("PERCENT")) {
      const op = this.advance();
      const right = this.parseUnary();
      left = { type: "Binary", op: op.value, left, right, loc: locOf(op) };
    }
    return left;
  }

  parseUnary() {
    if (this.check("MINUS")) {
      const op = this.advance();
      const operand = this.parseUnary();
      return { type: "Unary", op: "-", operand, loc: locOf(op) };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.check("LPAREN")) {
        expr = this.parseCall(expr);
        continue;
      }
      if (this.check("LBRACKET")) {
        const open = this.advance();
        this.skipNewlines();
        if (this.check("RBRACKET")) {
          throw this.error(
            this.current(),
            "Put an index inside the square brackets.",
            "Write items[0] to get the first item.",
          );
        }
        const index = this.parseExpression();
        this.skipNewlines();
        this.expectClose("RBRACKET", open, "]", "the index");
        expr = { type: "Index", object: expr, index, loc: locOf(open) };
        continue;
      }
      if (this.check("DOT")) {
        const dot = this.advance();
        if (!this.check("IDENT")) {
          const tok = this.current();
          throw this.error(
            tok,
            `I expected a field name after '.', but found ${this.describe(tok)}.`,
            'Write the field name after the dot, like user.name. For a keyword field, use user["name"].',
          );
        }
        const nameTok = this.advance();
        expr = {
          type: "Property",
          object: expr,
          name: nameTok.value,
          loc: locOf(dot),
        };
        continue;
      }
      break;
    }
    return expr;
  }

  parseCall(callee) {
    const open = this.advance();
    const positional = [];
    const named = [];
    const namedSeen = new Set();
    let sawNamed = false;
    this.skipNewlines();
    if (this.match("RPAREN")) {
      return { type: "Call", callee, positional, named, loc: locOf(open) };
    }
    while (true) {
      this.skipNewlines();
      if (this.check("EOF")) {
        throw this.error(
          open,
          "This ( has no closing ).",
          "Add ) to close the call.",
        );
      }
      if (this.check("IDENT") && this.peek(1).kind === "EQ") {
        const nameTok = this.advance();
        this.advance();
        if (namedSeen.has(nameTok.value)) {
          throw this.error(
            nameTok,
            `The named argument '${nameTok.value}' is used twice.`,
            "Use each argument name one time.",
          );
        }
        namedSeen.add(nameTok.value);
        sawNamed = true;
        const value = this.parseExpression();
        named.push({ name: nameTok.value, value, loc: locOf(nameTok) });
      } else {
        if (sawNamed) {
          const tok = this.current();
          throw this.error(
            tok,
            "Put positional arguments before named arguments.",
            "Move this value before the first 'name = value' argument, or give it a name.",
          );
        }
        positional.push(this.parseExpression());
      }
      this.skipNewlines();
      if (this.match("COMMA")) {
        this.skipNewlines();
        if (this.match("RPAREN")) break;
        continue;
      }
      this.expectClose("RPAREN", open, ")", "the call");
      break;
    }
    return { type: "Call", callee, positional, named, loc: locOf(open) };
  }

  parsePrimary() {
    const tok = this.current();
    if (tok.kind === "NUMBER") {
      this.advance();
      return { type: "NumberLiteral", value: tok.value, loc: locOf(tok) };
    }
    if (tok.kind === "STRING") {
      this.advance();
      return this.makeTextNode(tok);
    }
    if (tok.kind === "TRUE" || tok.kind === "FALSE") {
      this.advance();
      return { type: "BooleanLiteral", value: tok.kind === "TRUE", loc: locOf(tok) };
    }
    if (tok.kind === "NULL") {
      this.advance();
      return { type: "NullLiteral", value: null, loc: locOf(tok) };
    }
    if (tok.kind === "IDENT") {
      this.advance();
      return { type: "Variable", name: tok.value, loc: locOf(tok) };
    }
    if (tok.kind === "LPAREN") {
      const open = this.advance();
      this.skipNewlines();
      if (this.check("RPAREN")) {
        throw this.error(
          this.current(),
          "Put a value inside the round brackets.",
          "Remove the empty brackets, or put a value between them.",
        );
      }
      const expr = this.parseExpression();
      this.skipNewlines();
      this.expectClose("RPAREN", open, ")", "the value");
      return expr;
    }
    if (tok.kind === "LBRACKET") {
      return this.parseListLiteral();
    }
    if (tok.kind === "LBRACE") {
      return this.parseMapLiteral();
    }
    if (tok.kind === "FUNCTION") {
      return this.parseFunctionExpression();
    }
    throw this.error(
      tok,
      `I expected a value here, but found ${this.describe(tok)}.`,
      "Add a number, text, name, or value in brackets.",
    );
  }

  makeTextNode(tok) {
    const pieces = [];
    for (const part of tok.value) {
      if (part.type === "text") {
        if (part.value.length > 0) pieces.push({ text: part.value });
      } else {
        const subTokens = new Reader(
          part.source,
          this.file,
          part.line,
          part.column,
          this.source,
        ).read();
        const subParser = new Parser(subTokens, {
          file: this.file,
          source: this.source,
        });
        const expr = subParser.parseExpressionOnly();
        pieces.push({ expr });
      }
    }
    if (pieces.every((piece) => piece.text !== undefined)) {
      return {
        type: "TextLiteral",
        value: pieces.map((piece) => piece.text).join(""),
        loc: locOf(tok),
      };
    }
    if (pieces.length === 0) {
      return { type: "TextLiteral", value: "", loc: locOf(tok) };
    }
    return { type: "Template", parts: pieces, loc: locOf(tok) };
  }

  parseListLiteral() {
    const open = this.advance();
    const items = [];
    this.skipNewlines();
    if (this.match("RBRACKET")) {
      return { type: "ListLiteral", items, loc: locOf(open) };
    }
    while (true) {
      this.skipNewlines();
      if (this.check("EOF")) {
        throw this.error(
          open,
          "This [ has no closing ].",
          "Add ] to close the list.",
        );
      }
      items.push(this.parseExpression());
      this.skipNewlines();
      if (this.match("COMMA")) {
        this.skipNewlines();
        if (this.match("RBRACKET")) break;
        continue;
      }
      this.expectClose("RBRACKET", open, "]", "the list");
      break;
    }
    return { type: "ListLiteral", items, loc: locOf(open) };
  }

  parseMapLiteral() {
    const open = this.advance();
    const entries = [];
    const seen = new Set();
    this.skipNewlines();
    if (this.match("RBRACE")) {
      return { type: "MapLiteral", entries, loc: locOf(open) };
    }
    while (true) {
      this.skipNewlines();
      if (this.check("EOF")) {
        throw this.error(
          open,
          "This { has no closing }.",
          "Add } to close the map.",
        );
      }
      const keyTok = this.current();
      let key;
      if (keyTok.kind === "IDENT") {
        this.advance();
        key = keyTok.value;
      } else if (keyTok.kind === "STRING") {
        this.advance();
        key = this.plainString(keyTok, "map key");
      } else {
        throw this.error(
          keyTok,
          `A map key must be a name or text, but found ${this.describe(keyTok)}.`,
          'Write a key like {name: "Mina"} or {"first name": "Mina"}.',
        );
      }
      if (seen.has(key)) {
        throw this.error(
          keyTok,
          `The map key '${key}' is used twice.`,
          "Use each map key one time, or remove the extra entry.",
        );
      }
      seen.add(key);
      this.expect(
        "COLON",
        `I expected ':' after the map key '${key}'`,
        'Write a map entry like {name: "Mina"}.',
      );
      const value = this.parseExpression();
      entries.push({ key, value, loc: locOf(keyTok) });
      this.skipNewlines();
      if (this.match("COMMA")) {
        this.skipNewlines();
        if (this.match("RBRACE")) break;
        continue;
      }
      this.expectClose("RBRACE", open, "}", "the map");
      break;
    }
    return { type: "MapLiteral", entries, loc: locOf(open) };
  }

  parseFunctionExpression() {
    const fnTok = this.advance();
    const params = this.parseParams();
    const returnType = this.maybeParseReturnHint();
    this.requireHeaderEnd("function");
    const body = this.parseBlockUntil(["END"], fnTok, "function");
    this.expect(
      "END",
      "This function is missing end",
      "Add end on its own line to close the function.",
    );
    return {
      type: "FunctionExpr",
      params,
      returnType,
      body,
      loc: locOf(fnTok),
    };
  }
}

// ---- stdlib.js ----

function sig(params, required, types, returns) {
  return { params, required, types, returns };
}

const STDLIB_MODULES = {
  text: {
    of: sig(["value"], 1, [null], "text"),
    upper: sig(["text"], 1, ["text"], "text"),
    lower: sig(["text"], 1, ["text"], "text"),
    trim: sig(["text"], 1, ["text"], "text"),
    split: sig(["text", "separator"], 2, ["text", "text"], "list"),
    join: sig(["parts", "separator"], 1, ["list", "text"], "text"),
    replace: sig(["text", "old", "new"], 3, ["text", "text", "text"], "text"),
    slice: sig(["text", "start", "end"], 2, ["text", "number", "number"], "text"),
    index_of: sig(["text", "part"], 2, ["text", "text"], "number"),
    contains: sig(["text", "part"], 2, ["text", "text"], "boolean"),
    starts_with: sig(["text", "part"], 2, ["text", "text"], "boolean"),
    ends_with: sig(["text", "part"], 2, ["text", "text"], "boolean"),
    repeat: sig(["text", "count"], 2, ["text", "number"], "text"),
    capitalize: sig(["text"], 1, ["text"], "text"),
    pad_start: sig(["text", "width", "fill"], 2, ["text", "number", "text"], "text"),
    pad_end: sig(["text", "width", "fill"], 2, ["text", "number", "text"], "text"),
    lines: sig(["text"], 1, ["text"], "list"),
    words: sig(["text"], 1, ["text"], "list"),
    last_index_of: sig(["text", "part"], 2, ["text", "text"], "number"),
    reverse: sig(["text"], 1, ["text"], "text"),
    count: sig(["text", "part"], 2, ["text", "text"], "number"),
  },
  list: {
    push: sig(["list", "value"], 2, ["list", null], "list"),
    pop: sig(["list"], 1, ["list"], null),
    insert: sig(["list", "index", "value"], 3, ["list", "number", null], "list"),
    remove_at: sig(["list", "index"], 2, ["list", "number"], null),
    set: sig(["list", "index", "value"], 3, ["list", "number", null], "list"),
    slice: sig(["list", "start", "end"], 2, ["list", "number", "number"], "list"),
    concat: sig(["first", "second"], 2, ["list", "list"], "list"),
    index_of: sig(["list", "value"], 2, ["list", null], "number"),
    contains: sig(["list", "value"], 2, ["list", null], "boolean"),
    sorted: sig(["list"], 1, ["list"], "list"),
    reversed: sig(["list"], 1, ["list"], "list"),
    map: sig(["list", "function"], 2, ["list", "function"], "list"),
    filter: sig(["list", "function"], 2, ["list", "function"], "list"),
    reduce: sig(["list", "initial", "function"], 3, ["list", null, "function"], null),
    first: sig(["list"], 1, ["list"], null),
    last: sig(["list"], 1, ["list"], null),
    sum: sig(["list"], 1, ["list"], "number"),
    unique: sig(["list"], 1, ["list"], "list"),
    clear: sig(["list"], 1, ["list"], "list"),
    flatten: sig(["list"], 1, ["list"], "list"),
  },
  map: {
    keys: sig(["map"], 1, ["map"], "list"),
    values: sig(["map"], 1, ["map"], "list"),
    entries: sig(["map"], 1, ["map"], "list"),
    get: sig(["map", "key", "default"], 2, ["map", "text", null], null),
    has: sig(["map", "key"], 2, ["map", "text"], "boolean"),
    set: sig(["map", "key", "value"], 3, ["map", "text", null], "map"),
    remove: sig(["map", "key"], 2, ["map", "text"], "map"),
    merged: sig(["first", "second"], 2, ["map", "map"], "map"),
    copy: sig(["map"], 1, ["map"], "map"),
    clear: sig(["map"], 1, ["map"], "map"),
    from_entries: sig(["entries"], 1, ["list"], "map"),
  },
  math: {
    abs: sig(["value"], 1, ["number"], "number"),
    floor: sig(["value"], 1, ["number"], "number"),
    ceil: sig(["value"], 1, ["number"], "number"),
    round: sig(["value"], 1, ["number"], "number"),
    min: sig(["first", "second"], 2, ["number", "number"], "number"),
    max: sig(["first", "second"], 2, ["number", "number"], "number"),
    sqrt: sig(["value"], 1, ["number"], "number"),
    power: sig(["base", "exponent"], 2, ["number", "number"], "number"),
    sin: sig(["value"], 1, ["number"], "number"),
    cos: sig(["value"], 1, ["number"], "number"),
    tan: sig(["value"], 1, ["number"], "number"),
  },
  random: {
    seed: sig(["value"], 1, ["number"], "nothing"),
    number: sig([], 0, [], "number"),
    integer: sig(["minimum", "maximum"], 2, ["number", "number"], "number"),
    pick: sig(["list"], 1, ["list"], null),
    shuffle: sig(["list"], 1, ["list"], "list"),
  },
  time: {
    now_ms: sig([], 0, [], "number"),
    sleep: sig(["milliseconds"], 1, ["number"], "nothing"),
    iso: sig(["milliseconds"], 1, ["number"], "text"),
  },
  date: {
    now: sig([], 0, [], "map"),
    make: sig(["year", "month", "day", "hour", "minute", "second"], 3, ["number", "number", "number", "number", "number", "number"], "map"),
    parse: sig(["text"], 1, ["text"], "map"),
    format: sig(["when", "pattern"], 1, ["map", "text"], "text"),
    add_days: sig(["when", "days"], 2, ["map", "number"], "map"),
    days_between: sig(["first", "second"], 2, ["map", "map"], "number"),
    compare: sig(["first", "second"], 2, ["map", "map"], "number"),
  },
  regex: {
    test: sig(["text", "pattern", "flags"], 2, ["text", "text", "text"], "boolean"),
    find: sig(["text", "pattern", "flags"], 2, ["text", "text", "text"], "text"),
    find_all: sig(["text", "pattern", "flags"], 2, ["text", "text", "text"], "list"),
    groups: sig(["text", "pattern", "flags"], 2, ["text", "text", "text"], "list"),
    replace: sig(["text", "pattern", "replacement", "flags"], 3, ["text", "text", "text", "text"], "text"),
    split: sig(["text", "pattern", "flags"], 2, ["text", "text", "text"], "list"),
    escape: sig(["text"], 1, ["text"], "text"),
  },
  json: {
    parse: sig(["text"], 1, ["text"], null),
    stringify: sig(["value", "pretty"], 1, [null, "boolean"], "text"),
  },
  page: {
    body: sig([], 0, [], null),
    by_id: sig(["id"], 1, ["text"], null),
    query: sig(["selector"], 1, ["text"], null),
    query_all: sig(["selector"], 1, ["text"], "list"),
    create: sig(["tag"], 1, ["text"], null),
    clear: sig(["element"], 1, [null], null),
    append: sig(["parent", "child"], 2, [null, null], null),
    remove: sig(["element"], 1, [null], null),
    set_text: sig(["element", "text"], 2, [null, "text"], null),
    value: sig(["element"], 1, [null], "text"),
    set_value: sig(["element", "text"], 2, [null, "text"], null),
    set_style: sig(["element", "property", "value"], 3, [null, "text", "text"], null),
    add_class: sig(["element", "name"], 2, [null, "text"], null),
    remove_class: sig(["element", "name"], 2, [null, "text"], null),
    on_click: sig(["element", "handler"], 2, [null, "function"], null),
    on_input: sig(["element", "handler"], 2, [null, "function"], null),
    on_submit: sig(["element", "handler"], 2, [null, "function"], null),
    set_title: sig(["text"], 1, ["text"], null),
    focus: sig(["element"], 1, [null], null),
  },
  game: {
    open: sig(["width", "height"], 2, ["number", "number"], null),
    clear: sig(["screen", "color"], 2, [null, "text"], null),
    rect: sig(
      ["screen", "x", "y", "width", "height", "color"],
      6,
      [null, "number", "number", "number", "number", "text"],
      null,
    ),
    circle: sig(
      ["screen", "x", "y", "radius", "color"],
      5,
      [null, "number", "number", "number", "text"],
      null,
    ),
    line: sig(
      ["screen", "x1", "y1", "x2", "y2", "color"],
      6,
      [null, "number", "number", "number", "number", "text"],
      null,
    ),
    text: sig(
      ["screen", "text", "x", "y", "color", "size"],
      5,
      [null, "text", "number", "number", "text", "number"],
      null,
    ),
    on_frame: sig(["screen", "handler"], 2, [null, "function"], null),
    key_down: sig(["screen", "key"], 2, [null, "text"], "boolean"),
    touch_active: sig(["screen"], 1, [null], "boolean"),
    touch_x: sig(["screen"], 1, [null], "number"),
    touch_y: sig(["screen"], 1, [null], "number"),
    stop: sig(["screen"], 1, [null], null),
  },
  files: {
    read_text: sig(["path"], 1, ["text"], "text"),
    write_text: sig(["path", "text"], 2, ["text", "text"], "nothing"),
    append_text: sig(["path", "text"], 2, ["text", "text"], "nothing"),
    exists: sig(["path"], 1, ["text"], "boolean"),
    list: sig(["path"], 1, ["text"], "list"),
    remove: sig(["path"], 1, ["text"], "nothing"),
    make_folder: sig(["path"], 1, ["text"], "nothing"),
  },
  web: {
    fetch_text: sig(["url"], 1, ["text"], "text"),
    fetch_json: sig(["url"], 1, ["text"], null),
    post_json: sig(["url", "data"], 2, ["text", null], null),
  },
};

const STDLIB_CONSTANTS = {
  math: { pi: "number" },
};

const GLOBAL_FUNCTIONS = {
  print: sig(["value"], 0, [], "nothing"),
  input: sig(["prompt"], 0, ["text"], "text"),
  len: sig(["value"], 1, [null], "number"),
  number: sig(["value"], 1, [null], "number"),
  error: sig(["message"], 1, ["text"], "map"),
  type_name: sig(["value"], 1, [null], "text"),
  is_null: sig(["value"], 1, [null], "boolean"),
  check: sig(["condition", "message"], 1, ["boolean", "text"], "nothing"),
  check_equal: sig(["actual", "expected", "message"], 2, [null, null, "text"], "nothing"),
};

const STDLIB_MODULE_NAMES = new Set(Object.keys(STDLIB_MODULES));

// ---- checker.js ----

const TYPE_WORDS =
  "number, text, boolean, list, map, function, nothing, or any";

const JS_RESERVED = new Set([
  "await",
  "case",
  "class",
  "debugger",
  "default",
  "delete",
  "do",
  "enum",
  "extends",
  "finally",
  "implements",
  "instanceof",
  "interface",
  "new",
  "package",
  "private",
  "protected",
  "public",
  "static",
  "super",
  "switch",
  "this",
  "typeof",
  "var",
  "void",
  "with",
  "yield",
]);

const GLOBAL_SIGS = {
  print: {
    name: "print",
    params: [],
    required: 0,
    types: [],
    returns: "nothing",
    variadic: true,
  },
  input: {
    name: "input",
    params: ["prompt"],
    required: 0,
    types: ["text"],
    returns: "text",
  },
  len: {
    name: "len",
    params: ["value"],
    required: 1,
    types: [null],
    returns: "number",
  },
  number: {
    name: "number",
    params: ["value"],
    required: 1,
    types: [null],
    returns: "number",
  },
  error: {
    name: "error",
    params: ["message"],
    required: 1,
    types: ["text"],
    returns: "map",
  },
  type_name: {
    name: "type_name",
    params: ["value"],
    required: 1,
    types: [null],
    returns: "text",
  },
  is_null: {
    name: "is_null",
    params: ["value"],
    required: 1,
    types: [null],
    returns: "boolean",
  },
  check: {
    name: "check",
    params: ["condition", "message"],
    required: 1,
    types: ["boolean", "text"],
    returns: "nothing",
  },
  check_equal: {
    name: "check_equal",
    params: ["actual", "expected", "message"],
    required: 2,
    types: [null, null, "text"],
    returns: "nothing",
  },
};

function makeFunctionSig(name, params, returnType) {
  return {
    name,
    params: params.map((param) => param.name),
    required: params.filter((param) => param.defaultExpr === null).length,
    types: params.map((param) => param.typeHint || null),
    returns: returnType && returnType !== "any" ? returnType : null,
    variadic: false,
  };
}

function article(type) {
  if (type === "number" || type === "boolean" || type === "list" || type === "map" || type === "function") {
    return `a ${type}`;
  }
  if (type === "module") return "a module";
  return type;
}

function compatible(expected, actual) {
  if (!expected || expected === "any" || !actual) return true;
  return expected === actual;
}

class Scope {
  constructor(parent = null, label = "") {
    this.parent = parent;
    this.label = label;
    this.isRoot = false;
    this.bindings = new Map();
  }

  get(name) {
    let scope = this;
    while (scope !== null) {
      if (scope.bindings.has(name)) return scope.bindings.get(name);
      scope = scope.parent;
    }
    return null;
  }

  hasOwn(name) {
    return this.bindings.has(name);
  }

  define(name, binding) {
    this.bindings.set(name, binding);
  }
}

class Checker {
  constructor(options = {}) {
    this.file = options.file || "<program>";
    this.source = options.source || null;
    this.imports = options.imports || new Map();
    this.toolNames = new Set();
    this.initialBindings = options.initialBindings || null;
    this.allowRedeclareRoot = options.allowRedeclareRoot === true;
    this.cellDeclared = new Set();
    this.rootScope = null;
  }

  fail(loc, message, hint, code = null) {
    const id = code || classifyCheckError(message);
    throw new BossError(
      message,
      hint,
      { file: this.file, line: loc.line, column: loc.column },
      this.source,
      id,
    );
  }

  validateName(name, loc) {
    if (name.startsWith("__")) {
      this.fail(
        loc,
        `The name '${name}' cannot start with two underscores.`,
        "Names cannot use __ at the start. Choose a name like my_value.",
      );
    }
    if (JS_RESERVED.has(name)) {
      this.fail(
        loc,
        `The name '${name}' cannot be used in Boss.`,
        "This word is reserved by JavaScript. Choose another name.",
      );
    }
  }

  canReplaceRoot(scope, name) {
    return (
      scope.isRoot &&
      this.allowRedeclareRoot &&
      !this.cellDeclared.has(name)
    );
  }

  declare(scope, name, binding, loc) {
    if (scope.hasOwn(name)) {
      const old = scope.bindings.get(name);
      if (old.kind === "builtin") {
        this.fail(
          loc,
          `The name '${name}' is a built-in name.`,
          "Choose another name. Built-in names already have a value.",
        );
      }
      if (!this.canReplaceRoot(scope, name)) {
        this.fail(
          loc,
          `The name '${name}' is already used.`,
          "Choose another name, or remove the extra declaration.",
        );
      }
    }
    scope.define(name, binding);
    if (scope.isRoot) {
      binding.atRoot = true;
      this.cellDeclared.add(name);
    }
  }

  checkProgram(program) {
    const root = new Scope(null, "module");
    root.isRoot = true;
    this.rootScope = root;
    for (const name of Object.keys(GLOBAL_SIGS)) {
      root.define(name, {
        kind: "builtin",
        mutable: false,
        type: "function",
        fnSig: GLOBAL_SIGS[name],
        loc: null,
      });
    }
    root.define("env", {
      kind: "builtin",
      mutable: false,
      type: "map",
      loc: null,
    });
    if (this.initialBindings) {
      for (const [name, binding] of this.initialBindings) {
        if (!root.hasOwn(name)) root.define(name, binding);
      }
    }

    let sawOther = false;
    for (const stmt of program.body) {
      if (stmt.type === "ImportStmt") {
        if (sawOther) {
          this.fail(
            stmt.loc,
            "Put every import at the top of the file.",
            "Move this import above the first statement.",
          );
        }
        this.validateName(stmt.alias, stmt.aliasLoc);
        const record = this.imports.get(stmt.alias);
        if (!record) {
          this.fail(
            stmt.loc,
            `I cannot load the module '${stmt.path}'.`,
            "Check the module name and the file path.",
          );
        }
        this.declare(
          root,
          stmt.alias,
          {
            kind: "import",
            mutable: false,
            type: "module",
            importRecord: record,
            loc: stmt.aliasLoc,
          },
          stmt.aliasLoc,
        );
      } else {
        sawOther = true;
      }
    }

    this.checkStatements(
      program.body,
      root,
      { functionDepth: 0, loopDepth: 0, returnType: null, functionName: null },
      { isTop: true },
    );
  }

  checkStatements(stmts, scope, ctx) {
    const pendingFunctions = [];
    const pendingTools = [];
    const pendingTests = [];

    for (const stmt of stmts) {
      const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
      if (decl.type === "FunctionDecl") {
        this.validateName(decl.name, decl.nameLoc);
        const sig = makeFunctionSig(decl.name, decl.params, decl.returnType);
        this.declare(
          scope,
          decl.name,
          {
            kind: "function",
            mutable: false,
            type: "function",
            fnSig: sig,
            loc: decl.nameLoc,
          },
          decl.nameLoc,
        );
        pendingFunctions.push(decl);
      }
    }

    for (const stmt of stmts) {
      if (stmt.type === "ImportStmt") continue;
      if (stmt.type === "ToolStmt") {
        pendingTools.push(stmt);
        continue;
      }
      if (stmt.type === "TestStmt") {
        pendingTests.push(stmt);
        continue;
      }
      const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
      if (decl.type === "FunctionDecl") continue;
      if (stmt.type === "ExportStmt") {
        this.checkLet(decl, scope, ctx);
      } else {
        this.checkStatement(stmt, scope, ctx);
      }
    }

    for (const fn of pendingFunctions) {
      this.checkFunction(fn, scope);
    }
    for (const tool of pendingTools) {
      this.checkTool(tool, scope);
    }
    for (const test of pendingTests) {
      this.checkTest(test, scope);
    }
  }

  checkTest(test, outerScope) {
    const testScope = new Scope(outerScope, `test ${test.name}`);
    const childCtx = {
      functionDepth: 1,
      loopDepth: 0,
      returnType: null,
      functionName: `test ${test.name}`,
    };
    this.checkStatements(test.body, testScope, childCtx);
  }

  checkFunction(decl, outerScope) {
    const fnScope = new Scope(outerScope, `function ${decl.name}`);
    const childCtx = {
      functionDepth: 1,
      loopDepth: 0,
      returnType: decl.returnType || null,
      functionName: decl.name,
    };
    this.checkParams(decl.params, fnScope, childCtx, "param");
    this.checkStatements(decl.body, fnScope, childCtx);
  }

  checkFunctionExpr(node, outerScope) {
    const fnScope = new Scope(outerScope, "function");
    const childCtx = {
      functionDepth: 1,
      loopDepth: 0,
      returnType: node.returnType || null,
      functionName: "this function",
    };
    this.checkParams(node.params, fnScope, childCtx, "param");
    this.checkStatements(node.body, fnScope, childCtx);
    node.inferredSig = makeFunctionSig("this function", node.params, node.returnType);
  }

  checkParams(params, fnScope, childCtx, kind) {
    for (const param of params) {
      this.validateName(param.name, param.loc);
      if (param.defaultExpr) {
        const defaultType = this.checkExpr(param.defaultExpr, fnScope, {
          ...childCtx,
          returnType: null,
        });
        if (
          param.typeHint &&
          !compatible(param.typeHint, defaultType)
        ) {
          this.fail(
            param.defaultExpr.loc,
            `The default value for '${param.name}' has the type hint ${param.typeHint}, but this value is ${defaultType}.`,
            `Use ${article(param.typeHint)} default value, or change the hint.`,
          );
        }
      }
      this.declare(
        fnScope,
        param.name,
        {
          kind,
          mutable: kind === "param",
          type: param.typeHint || null,
          loc: param.loc,
        },
        param.loc,
      );
    }
  }

  checkTool(tool, outerScope) {
    if (this.toolNames.has(tool.name)) {
      this.fail(
        tool.nameLoc,
        `The tool name '${tool.name}' is used twice.`,
        "Give each tool a different name.",
      );
    }
    this.toolNames.add(tool.name);
    if (tool.returnType === "function") {
      this.fail(
        tool.nameLoc,
        `The tool '${tool.name}' cannot return a function.`,
        "Use number, text, boolean, list, map, nothing, or any as the returns type.",
      );
    }
    const toolScope = new Scope(outerScope, `tool ${tool.name}`);
    const ctx = {
      functionDepth: 1,
      loopDepth: 0,
      returnType: tool.returnType || null,
      functionName: tool.name,
    };
    for (const input of tool.inputs) {
      this.validateName(input.name, input.loc);
      if (input.typeHint === "function") {
        this.fail(
          input.loc,
          `The tool input '${input.name}' cannot be a function.`,
          "Use number, text, boolean, list, map, nothing, or any for tool inputs.",
        );
      }
      this.declare(
        toolScope,
        input.name,
        {
          kind: "input",
          mutable: false,
          type: input.typeHint || null,
          loc: input.loc,
        },
        input.loc,
      );
    }
    this.checkStatements(tool.body, toolScope, ctx);
  }

  checkBlock(stmts, parentScope, ctx) {
    const blockScope = new Scope(parentScope);
    this.checkStatements(stmts, blockScope, ctx);
  }

  checkLet(decl, scope, ctx) {
    this.validateName(decl.name, decl.nameLoc);
    if (scope.hasOwn(decl.name)) {
      const old = scope.bindings.get(decl.name);
      if (old.kind === "builtin") {
        this.fail(
          decl.nameLoc,
          `The name '${decl.name}' is a built-in name.`,
          "Choose another name. Built-in names already have a value.",
        );
      }
      if (!this.canReplaceRoot(scope, decl.name)) {
        this.fail(
          decl.nameLoc,
          `The name '${decl.name}' is already used.`,
          "Choose another name, or remove the extra declaration.",
        );
      }
    }
    const actual = this.checkExpr(decl.value, scope, ctx);
    if (decl.typeHint && !compatible(decl.typeHint, actual)) {
      this.fail(
        decl.value.loc,
        `The name '${decl.name}' has the type hint ${decl.typeHint}, but this value is ${actual}.`,
        `Use ${article(decl.typeHint)} value, or change the hint to ${actual}.`,
      );
    }
    const binding = {
      kind: decl.isConst ? "const" : "let",
      mutable: !decl.isConst,
      type: decl.typeHint || null,
      loc: decl.nameLoc,
    };
    if (decl.isConst && decl.value.type === "FunctionExpr") {
      binding.fnSig = makeFunctionSig(decl.name, decl.value.params, decl.value.returnType);
    }
    scope.define(decl.name, binding);
    if (scope.isRoot) {
      binding.atRoot = true;
      this.cellDeclared.add(decl.name);
    }
  }

  checkStatement(stmt, scope, ctx) {
    switch (stmt.type) {
      case "LetStmt":
        this.checkLet(stmt, scope, ctx);
        return;
      case "AssignStmt":
        this.checkAssign(stmt, scope, ctx);
        return;
      case "ExprStmt":
        this.checkExpr(stmt.expr, scope, ctx);
        return;
      case "IfStmt": {
        const conditionType = this.checkExpr(stmt.condition, scope, ctx);
        if (conditionType && conditionType !== "boolean") {
          this.fail(
            stmt.condition.loc,
            `An if condition must be true or false, but this value is ${conditionType}.`,
            "Use a comparison, like len(name) > 0, or a boolean name.",
          );
        }
        this.checkBlock(stmt.thenBody, scope, ctx);
        if (stmt.elseBody) this.checkBlock(stmt.elseBody, scope, ctx);
        return;
      }
      case "WhileStmt": {
        const conditionType = this.checkExpr(stmt.condition, scope, ctx);
        if (conditionType && conditionType !== "boolean") {
          this.fail(
            stmt.condition.loc,
            `A while condition must be true or false, but this value is ${conditionType}.`,
            "Use a comparison, like count < 10, or a boolean name.",
          );
        }
        this.checkBlock(stmt.body, scope, { ...ctx, loopDepth: ctx.loopDepth + 1 });
        return;
      }
      case "ForStmt":
        this.checkFor(stmt, scope, ctx);
        return;
      case "ReturnStmt": {
        if (ctx.functionDepth === 0) {
          this.fail(
            stmt.loc,
            "'return' can only be used inside a function.",
            "Move the return into a function, or remove it.",
          );
        }
        const actual = stmt.value ? this.checkExpr(stmt.value, scope, ctx) : "nothing";
        if (ctx.returnType && !compatible(ctx.returnType, actual)) {
          const where = stmt.value || stmt;
          this.fail(
            where.loc,
            `This function has the returns hint ${ctx.returnType}, but this value is ${actual}.`,
            `Return ${article(ctx.returnType)} value, or change the returns hint.`,
          );
        }
        return;
      }
      case "BreakStmt":
        if (ctx.loopDepth === 0) {
          this.fail(
            stmt.loc,
            "'break' can only be used inside a loop.",
            "Put break inside a while or for loop.",
          );
        }
        return;
      case "ContinueStmt":
        if (ctx.loopDepth === 0) {
          this.fail(
            stmt.loc,
            "'continue' can only be used inside a loop.",
            "Put continue inside a while or for loop.",
          );
        }
        return;
      case "TryStmt": {
        this.checkBlock(stmt.tryBody, scope, ctx);
        const catchScope = new Scope(scope);
        this.validateName(stmt.catchName, stmt.catchLoc);
        this.declare(
          catchScope,
          stmt.catchName,
          {
            kind: "catch",
            mutable: true,
            type: "map",
            loc: stmt.catchLoc,
          },
          stmt.catchLoc,
        );
        this.checkStatements(stmt.catchBody, catchScope, ctx);
        return;
      }
      case "ThrowStmt": {
        const type = this.checkExpr(stmt.value, scope, ctx);
        if (type && type !== "text" && type !== "map") {
          this.fail(
            stmt.value.loc,
            `throw needs text or an error, but this value is ${type}.`,
            'Write throw "Something went wrong." or throw error("message").',
          );
        }
        return;
      }
      case "ToolStmt":
        this.checkTool(stmt, scope);
        return;
      case "TestStmt":
        return;
      case "ImportStmt":
      case "ExportStmt":
      case "FunctionDecl":
        return;
      default:
        this.fail(stmt.loc, `I do not know how to check ${stmt.type}.`, "This is a problem inside Boss.");
    }
  }

  checkFor(stmt, scope, ctx) {
    this.validateName(stmt.name, stmt.nameLoc);
    const iterableType = this.checkExpr(stmt.iterable, scope, ctx);
    const loopCtx = { ...ctx, loopDepth: ctx.loopDepth + 1 };
    const loopScope = new Scope(scope);
    let loopType = null;

    if (stmt.rangeEnd) {
      if (iterableType && iterableType !== "number") {
        this.fail(
          stmt.iterable.loc,
          `A for range needs numbers, like 1 to 5, but this value is ${iterableType}.`,
          "Use a number before 'to', or remove 'to' to loop over a list.",
        );
      }
      const endType = this.checkExpr(stmt.rangeEnd, scope, ctx);
      if (endType && endType !== "number") {
        this.fail(
          stmt.rangeEnd.loc,
          `A for range needs a number after 'to', but this value is ${endType}.`,
          "Use a number after 'to', like 1 to 5.",
        );
      }
      loopType = "number";
    } else {
      if (iterableType) {
        if (iterableType === "list") loopType = null;
        else if (iterableType === "text") loopType = "text";
        else if (iterableType === "map") loopType = "text";
        else {
          this.fail(
            stmt.iterable.loc,
            `A for loop needs a list, text, map, or a number range, but this value is ${iterableType}.`,
            "Use 'for item in items' with a list, text, or map. For numbers, use 'for number in 1 to 10'.",
          );
        }
      }
    }

    this.declare(
      loopScope,
      stmt.name,
      {
        kind: "loop",
        mutable: false,
        type: loopType,
        loc: stmt.nameLoc,
      },
      stmt.nameLoc,
    );
    this.checkStatements(stmt.body, loopScope, loopCtx);
  }

  checkAssign(stmt, scope, ctx) {
    const target = stmt.target;
    if (target.type === "Variable") {
      this.validateName(target.name, target.loc);
      const binding = scope.get(target.name);
      if (!binding) {
        this.fail(
          target.loc,
          `I cannot find the name '${target.name}'.`,
          "Declare it with let before you change it.",
        );
      }
      if (binding.kind === "builtin") {
        this.fail(
          target.loc,
          `You cannot change the built-in name '${target.name}'.`,
          "Use a new name with let instead.",
        );
      }
      if (binding.kind === "const") {
        this.fail(
          target.loc,
          `You cannot change '${target.name}' because it is const.`,
          "Use let if the value must change.",
        );
      }
      if (binding.kind === "function") {
        this.fail(
          target.loc,
          `You cannot change the function name '${target.name}'.`,
          "Use another name with let for a function value.",
        );
      }
      if (binding.kind === "import") {
        this.fail(
          target.loc,
          `You cannot change '${target.name}' because it is an import.`,
          "Make a local copy with let if you need to change the value.",
        );
      }
      if (binding.kind === "loop") {
        this.fail(
          target.loc,
          `The loop name '${target.name}' cannot be changed.`,
          "Use another name with let inside the loop.",
        );
      }
      if (binding.kind === "input") {
        this.fail(
          target.loc,
          `The tool input '${target.name}' cannot be changed.`,
          "Use a local name with let inside the tool.",
        );
      }
      target.bindingType = binding.type || null;
      target.atRoot = binding.atRoot === true && binding.kind !== "builtin";
      const valueType = this.checkExpr(stmt.value, scope, ctx);
      if (
        binding.type &&
        binding.type !== "any" &&
        !compatible(binding.type, valueType)
      ) {
        this.fail(
          stmt.value.loc,
          `'${target.name}' has the type hint ${binding.type}, but this value is ${valueType}.`,
          `Assign ${article(binding.type)} value, or remove the type hint.`,
        );
      }
      return;
    }

    if (target.type === "Property") {
      const objectType = this.checkExpr(target.object, scope, ctx);
      if (target.object.type === "Variable") {
        const binding = scope.get(target.object.name);
        if (binding && binding.kind === "import") {
          this.fail(
            target.loc,
            `You cannot change a field of '${target.object.name}' because it is a module.`,
            "Modules are read only. Make a local map with let if you need to change values.",
          );
        }
      }
      if (objectType && objectType !== "map") {
        if (objectType === "module") {
          this.fail(
            target.loc,
            "You cannot change a module value.",
            "Modules are read only. Make a local map with let instead.",
          );
        }
        this.fail(
          target.loc,
          `Only maps can have named fields, but this value is ${objectType}.`,
          "Use a map, or change a list item with items[0] = value.",
        );
      }
      this.checkExpr(stmt.value, scope, ctx);
      return;
    }

    if (target.type === "Index") {
      const objectType = this.checkExpr(target.object, scope, ctx);
      const indexType = this.checkExpr(target.index, scope, ctx);
      if (objectType === "text") {
        this.fail(
          target.loc,
          "Text cannot be changed.",
          "Make new text with text.replace or text.slice, or use a list of letters.",
        );
      }
      if (objectType === "module") {
        this.fail(
          target.loc,
          "You cannot change a module with [ ].",
          "Modules are read only.",
        );
      }
      if (objectType === "list") {
        if (indexType && indexType !== "number") {
          this.fail(
            target.index.loc,
            `A list index must be a number, but this value is ${indexType}.`,
            "Use a whole number index, like items[0].",
          );
        }
      } else if (objectType === "map") {
        if (indexType && indexType !== "text") {
          this.fail(
            target.index.loc,
            `A map key must be text, but this value is ${indexType}.`,
            'Use a text key, like user["name"].',
          );
        }
      } else if (objectType) {
        this.fail(
          target.loc,
          `You can only set an item in a list or a map, but this value is ${objectType}.`,
          'Use items[0] = value for a list, or user["name"] = value for a map.',
        );
      }
      this.checkExpr(stmt.value, scope, ctx);
      return;
    }

    this.fail(
      target.loc,
      "Only a name, a list item, or a map field can be changed with '='.",
      "Put a name, list item, or map field on the left of '='.",
    );
  }

  checkExpr(node, scope, ctx) {
    switch (node.type) {
      case "NumberLiteral":
        node.inferredType = "number";
        return "number";
      case "TextLiteral":
        node.inferredType = "text";
        return "text";
      case "BooleanLiteral":
        node.inferredType = "boolean";
        return "boolean";
      case "NullLiteral":
        node.inferredType = "nothing";
        return "nothing";
      case "Template":
        for (const part of node.parts) {
          if (part.expr) this.checkExpr(part.expr, scope, ctx);
        }
        node.inferredType = "text";
        return "text";
      case "Variable": {
        if (node.name.startsWith("__")) {
          this.fail(
            node.loc,
            `The name '${node.name}' cannot start with two underscores.`,
            "Names cannot use __ at the start. Choose another name.",
          );
        }
        if (JS_RESERVED.has(node.name)) {
          this.fail(
            node.loc,
            `The word '${node.name}' cannot be used as a name in Boss.`,
            "This word is reserved by JavaScript. Choose another name.",
          );
        }
        const binding = scope.get(node.name);
        if (!binding) {
          this.fail(
            node.loc,
            `I cannot find the name '${node.name}'.`,
            "Check the spelling. If it is a new name, declare it with let or const before this line.",
          );
        }
        node.bindingKind = binding.kind;
        node.atRoot = binding.atRoot === true && binding.kind !== "builtin";
        let type = null;
        if (binding.kind === "import") type = "module";
        else if (binding.kind === "function" || (binding.kind === "builtin" && binding.fnSig)) {
          type = "function";
        } else if (binding.type && binding.type !== "any") type = binding.type;
        node.inferredType = type;
        return type;
      }
      case "ListLiteral": {
        for (const item of node.items) this.checkExpr(item, scope, ctx);
        node.inferredType = "list";
        return "list";
      }
      case "MapLiteral": {
        for (const entry of node.entries) this.checkExpr(entry.value, scope, ctx);
        node.inferredType = "map";
        return "map";
      }
      case "FunctionExpr":
        this.checkFunctionExpr(node, scope);
        node.inferredType = "function";
        return "function";
      case "Property":
        return this.checkProperty(node, scope, ctx);
      case "Index":
        return this.checkIndex(node, scope, ctx);
      case "Call":
        return this.checkCall(node, scope, ctx);
      case "Unary": {
        const operandType = this.checkExpr(node.operand, scope, ctx);
        if (node.op === "-") {
          if (operandType && operandType !== "number") {
            this.fail(
              node.operand.loc,
              `'-' needs a number, but this value is ${operandType}.`,
              "Use '-' only with a number.",
            );
          }
          node.inferredType = "number";
          return "number";
        }
        if (operandType && operandType !== "boolean") {
          this.fail(
            node.operand.loc,
            `'not' needs true or false, but this value is ${operandType}.`,
            "Use 'not' with a boolean or a comparison.",
          );
        }
        node.inferredType = "boolean";
        return "boolean";
      }
      case "Logical": {
        const leftType = this.checkExpr(node.left, scope, ctx);
        const rightType = this.checkExpr(node.right, scope, ctx);
        if (leftType && leftType !== "boolean") {
          this.fail(
            node.left.loc,
            `'${node.op}' needs true or false on each side, but this value is ${leftType}.`,
            "Use a comparison, like count > 0, on each side.",
          );
        }
        if (rightType && rightType !== "boolean") {
          this.fail(
            node.right.loc,
            `'${node.op}' needs true or false on each side, but this value is ${rightType}.`,
            "Use a comparison, like count > 0, on each side.",
          );
        }
        node.inferredType = "boolean";
        return "boolean";
      }
      case "Binary":
        return this.checkBinary(node, scope, ctx);
      default:
        this.fail(node.loc, `I do not know the expression ${node.type}.`, "This is a problem inside Boss.");
    }
  }

  checkProperty(node, scope, ctx) {
    const objectType = this.checkExpr(node.object, scope, ctx);
    if (node.object.type === "Variable") {
      const binding = scope.get(node.object.name);
      if (binding && binding.kind === "import") {
        const record = binding.importRecord;
        if (record.kind === "builtin") {
          const moduleName = record.name;
          const constants = STDLIB_CONSTANTS[moduleName] || {};
          const functions = STDLIB_MODULES[moduleName] || {};
          if (Object.prototype.hasOwnProperty.call(constants, node.name)) {
            node.memberSig = null;
            node.inferredType = constants[node.name];
            return constants[node.name];
          }
          if (Object.prototype.hasOwnProperty.call(functions, node.name)) {
            const base = functions[node.name];
            node.memberSig = { ...base, name: node.name };
            node.inferredType = "function";
            return "function";
          }
          const names = [...Object.keys(constants), ...Object.keys(functions)];
          this.fail(
            node.loc,
            `The module '${moduleName}' has no part named '${node.name}'.`,
            names.length > 0
              ? `Use one of these names: ${names.join(", ")}.`
              : "This module has no named parts.",
          );
        }
        if (record.kind === "user") {
          if (!record.exports.has(node.name)) {
            const names = [...record.exports.keys()];
            this.fail(
              node.loc,
              `The module '${record.path}' does not export '${node.name}'.`,
              names.length > 0
                ? `Use one of these exports: ${names.join(", ")}.`
                : "Add an export in that file, or check the spelling.",
            );
          }
          const info = record.exports.get(node.name);
          if (info.kind === "function") {
            node.memberSig = { ...info.sig, name: node.name };
            node.inferredType = "function";
            return "function";
          }
          const type = info.typeHint && info.typeHint !== "any" ? info.typeHint : null;
          node.memberSig = null;
          node.inferredType = type;
          return type;
        }
      }
    }
    if (objectType && objectType !== "map" && objectType !== "module") {
      this.fail(
        node.loc,
        `Only maps have named fields, but this value is ${objectType}.`,
        "Use a map, or use square brackets for a list or text.",
      );
    }
    node.memberSig = null;
    node.inferredType = null;
    return null;
  }

  checkIndex(node, scope, ctx) {
    const objectType = this.checkExpr(node.object, scope, ctx);
    const indexType = this.checkExpr(node.index, scope, ctx);
    let result = null;
    if (objectType === "text") {
      if (indexType && indexType !== "number") {
        this.fail(
          node.index.loc,
          `A text index must be a number, but this value is ${indexType}.`,
          "Use a whole number index, like name[0].",
        );
      }
      result = "text";
    } else if (objectType === "list") {
      if (indexType && indexType !== "number") {
        this.fail(
          node.index.loc,
          `A list index must be a number, but this value is ${indexType}.`,
          "Use a whole number index, like items[0].",
        );
      }
    } else if (objectType === "map") {
      if (indexType && indexType !== "text") {
        this.fail(
          node.index.loc,
          `A map key must be text, but this value is ${indexType}.`,
          'Use a text key, like user["name"].',
        );
      }
    } else if (objectType === "module") {
      this.fail(
        node.loc,
        "You cannot use [ ] on a module.",
        "Use a dot and the part name, like text.upper.",
      );
    } else if (objectType) {
      this.fail(
        node.loc,
        `You can only use [ ] on a list, text, or map, but this value is ${objectType}.`,
        'Use items[0] for a list, name[0] for text, or user["name"] for a map.',
      );
    }
    node.inferredType = result;
    return result;
  }

  getCallSig(callee, scope) {
    if (callee.type === "Variable") {
      const binding = scope.get(callee.name);
      if (!binding) return null;
      if (binding.fnSig) return binding.fnSig;
      return null;
    }
    if (callee.type === "Property") {
      return callee.memberSig || null;
    }
    if (callee.type === "FunctionExpr") {
      return callee.inferredSig || null;
    }
    return null;
  }

  calleeLabel(node) {
    if (node.type === "Variable") return node.name;
    if (node.type === "Property") {
      if (node.object.type === "Variable") return `${node.object.name}.${node.name}`;
      return node.name;
    }
    return "this function";
  }

  checkCall(node, scope, ctx) {
    const calleeType = this.checkExpr(node.callee, scope, ctx);
    if (calleeType && calleeType !== "function") {
      if (calleeType === "module") {
        this.fail(
          node.callee.loc,
          "A module is not a function. Use a name from the module, like text.upper.",
          "Write the part name after a dot, then the arguments.",
        );
      }
      this.fail(
        node.callee.loc,
        `You can only call a function, but this value is ${calleeType}.`,
        "Check the name, or remove the ( ) after it.",
      );
    }
    const posTypes = node.positional.map((arg) => this.checkExpr(arg, scope, ctx));
    const namedTypes = node.named.map((arg) => this.checkExpr(arg.value, scope, ctx));
    const sig = this.getCallSig(node.callee, scope);
    if (sig) {
      this.validateCall(sig, node, posTypes, namedTypes);
    }
    const type = sig && sig.returns ? sig.returns : null;
    node.inferredType = type;
    return type;
  }

  validateCall(sig, node, posTypes, namedTypes) {
    const label = this.calleeLabel(node.callee);
    if (sig.variadic) {
      if (node.named.length > 0) {
        this.fail(
          node.named[0].loc,
          `The function '${label}' does not take named arguments.`,
          `Pass the values by position, like ${label}("Hello").`,
        );
      }
      return;
    }
    if (node.positional.length > sig.params.length) {
      this.fail(
        node.loc,
        `The function '${label}' takes ${sig.params.length === 0 ? "no arguments" : `${sig.params.length} argument${sig.params.length === 1 ? "" : "s"}`}, but it got ${node.positional.length}.`,
        "Remove the extra value, or check the function.",
      );
    }
    const provided = new Array(sig.params.length).fill(false);
    const argTypes = new Array(sig.params.length).fill(null);
    const argLocs = new Array(sig.params.length).fill(null);
    for (let i = 0; i < node.positional.length; i += 1) {
      provided[i] = true;
      argTypes[i] = posTypes[i];
      argLocs[i] = node.positional[i].loc;
    }
    for (let i = 0; i < node.named.length; i += 1) {
      const arg = node.named[i];
      const index = sig.params.indexOf(arg.name);
      if (index === -1) {
        const hint =
          sig.params.length > 0
            ? `Use one of these names: ${sig.params.join(", ")}.`
            : "This function takes no named arguments.";
        this.fail(
          arg.loc,
          `The function '${label}' has no argument named '${arg.name}'.`,
          hint,
        );
      }
      if (index < node.positional.length) {
        this.fail(
          arg.loc,
          `The argument '${arg.name}' is given twice: once by position and once by name.`,
          "Use one form for each argument.",
        );
      }
      if (provided[index]) {
        this.fail(
          arg.loc,
          `The named argument '${arg.name}' is used twice.`,
          "Use each argument name one time.",
        );
      }
      provided[index] = true;
      argTypes[index] = namedTypes[i];
      argLocs[index] = arg.loc;
    }
    for (let i = 0; i < sig.required; i += 1) {
      if (!provided[i]) {
        this.fail(
          node.loc,
          `The function '${label}' needs an argument for '${sig.params[i]}'.`,
          `Pass it by position, or write ${sig.params[i]} = value.`,
        );
      }
    }
    for (let i = 0; i < sig.params.length; i += 1) {
      if (!provided[i]) continue;
      const expected = sig.types ? sig.types[i] : null;
      const actual = argTypes[i];
      if (expected && expected !== "any" && actual && !compatible(expected, actual)) {
        this.fail(
          argLocs[i],
          `The argument '${sig.params[i]}' of '${label}' needs ${article(expected)}, but this value is ${actual}.`,
          `Pass ${article(expected)} value, or check the value.`,
        );
      }
    }
  }

  checkBinary(node, scope, ctx) {
    const left = this.checkExpr(node.left, scope, ctx);
    const right = this.checkExpr(node.right, scope, ctx);
    const op = node.op;
    if (op === "==" || op === "!=") {
      node.inferredType = "boolean";
      return "boolean";
    }
    if (op === "+") {
      if (left && left !== "number" && left !== "text") {
        this.fail(
          node.loc,
          `'+' needs two numbers or two texts. It got ${left} and ${right || "a value"}.`,
          'Use number("5") to make a number, or text.of(10) + "5" to join text.',
        );
      }
      if (right && right !== "number" && right !== "text") {
        this.fail(
          node.loc,
          `'+' needs two numbers or two texts. It got ${left || "a value"} and ${right}.`,
          'Use number("5") to make a number, or text.of(10) + "5" to join text.',
        );
      }
      if (left && right && left !== right) {
        this.fail(
          node.loc,
          `'+' needs two numbers or two texts. It got ${left} and ${right}.`,
          'Use number("5") to make a number, or text.of(10) + "5" to join text.',
        );
      }
      const type = left || right || null;
      node.inferredType = type;
      return type;
    }
    if (op === "-" || op === "*" || op === "/" || op === "%") {
      if (left && left !== "number") {
        this.fail(
          node.loc,
          `'${op}' needs numbers. It got ${left}.`,
          `Use number values with '${op}'.`,
        );
      }
      if (right && right !== "number") {
        this.fail(
          node.loc,
          `'${op}' needs numbers. It got ${right}.`,
          `Use number values with '${op}'.`,
        );
      }
      node.inferredType = "number";
      return "number";
    }
    if (op === "<" || op === "<=" || op === ">" || op === ">=") {
      if (
        (left && left !== "number" && left !== "text") ||
        (right && right !== "number" && right !== "text")
      ) {
        this.fail(
          node.loc,
          `'${op}' needs two numbers or two texts. It got ${left || "a value"} and ${right || "a value"}.`,
          "Compare two values of the same type.",
        );
      }
      if (left && right && left !== right) {
        this.fail(
          node.loc,
          `'${op}' needs two numbers or two texts. It got ${left} and ${right}.`,
          "Compare two values of the same type.",
        );
      }
      node.inferredType = "boolean";
      return "boolean";
    }
    node.inferredType = null;
    return null;
  }

  exportRootBindings() {
    const map = new Map();
    if (!this.rootScope) return map;
    for (const [name, binding] of this.rootScope.bindings) {
      if (binding.kind !== "builtin") map.set(name, binding);
    }
    return map;
  }
}

function checkProgram(program, options) {
  const checker = new Checker(options);
  checker.checkProgram(program);
  return checker;
}

function classifyCheckError(message) {
  if (/cannot load the module|does not export|has no part named/.test(message)) return "E060";
  if (/argument|can only call|is not a function/i.test(message)) return "E040";
  if (
    /cannot find the name|is already used|is a built-in name|cannot be used|cannot start with two underscores|cannot change|is used twice|The loop name|The tool input|cannot be changed|is read only|Modules are read only/.test(
      message,
    )
  ) {
    return "E020";
  }
  return "E030";
}

// ---- emitter.js ----

const GLOBAL_NAMES = [
  "print",
  "input",
  "len",
  "number",
  "error",
  "type_name",
  "is_null",
  "check",
  "check_equal",
  "env",
];

function pad(indent) {
  return " ".repeat(indent);
}

class Compiler {
  constructor(options = {}) {
    this.repl = options.repl === true;
  }

  locExpr(loc, ctx) {
    const line = loc && loc.line ? loc.line : 1;
    const column = loc && loc.column ? loc.column : 1;
    return `{f:${ctx.fileId},l:${line},c:${column}}`;
  }

  compileFnValue(name, params, returnType, body, ctx, indent) {
    const paramNames = params.map((param) => param.name);
    const required = params.filter((param) => param.defaultExpr === null).length;
    const jsParams = [...paramNames, "__ctx"].join(", ");
    const lines = [];
    lines.push(
      `__b.fn(${JSON.stringify(name)}, ${JSON.stringify(paramNames)}, ${required}, async function (${jsParams}) {`,
    );
    for (const param of params) {
      if (param.defaultExpr) {
        const value = this.compileExpr(param.defaultExpr, ctx, indent + 2);
        lines.push(`${pad(indent + 2)}if (${param.name} === undefined) ${param.name} = ${value};`);
      }
    }
    for (const param of params) {
      if (param.typeHint && param.typeHint !== "any") {
        lines.push(
          `${pad(indent + 2)}__b.check_param(${param.name}, ${JSON.stringify(param.typeHint)}, ${JSON.stringify(param.name)}, ${JSON.stringify(name)}, __ctx.loc);`,
        );
      }
    }
    const bodyResult = this.compileStatements(body, indent + 2, ctx, false);
    lines.push(...bodyResult.lines);
    lines.push(
      `${pad(indent)}}, ${returnType ? JSON.stringify(returnType) : "null"})`,
    );
    return lines.join("\n");
  }

  compileFunctionDecl(decl, ctx, indent, replRoot) {
    const fnExpr = this.compileFnValue(
      decl.name,
      decl.params,
      decl.returnType,
      decl.body,
      ctx,
      indent,
    );
    if (replRoot) {
      return `${pad(indent)}__repl[${JSON.stringify(decl.name)}] = ${fnExpr};`;
    }
    return `${pad(indent)}const ${decl.name} = ${fnExpr};`;
  }

  compileTool(tool, ctx, indent) {
    const params = tool.inputs.map((input) => ({
      name: input.name,
      typeHint: input.typeHint,
      defaultExpr: null,
      loc: input.loc,
    }));
    const handler = this.compileFnValue(
      tool.name,
      params,
      tool.returnType,
      tool.body,
      { ...ctx, repl: false },
      indent,
    );
    const inputs = tool.inputs.map((input) => ({
      name: input.name,
      typeHint: input.typeHint,
      description: input.description,
    }));
    const returnType = tool.returnType ? JSON.stringify(tool.returnType) : "null";
    return `${pad(indent)}__b.register_tool(${JSON.stringify(tool.name)}, ${JSON.stringify(tool.description)}, ${JSON.stringify(inputs)}, ${returnType}, ${handler}, ${this.locExpr(tool.loc, ctx)});`;
  }

  compileLet(decl, ctx, indent, topLevel) {
    let value = this.compileExpr(decl.value, ctx, indent);
    const hint = decl.typeHint && decl.typeHint !== "any" ? decl.typeHint : null;
    if (hint) {
      const what = `The name '${decl.name}' has the type hint ${hint}, but this value is`;
      value = `__b.check_hint(${value}, ${JSON.stringify(hint)}, ${this.locExpr(decl.loc, ctx)}, ${JSON.stringify(what)}, "Change the value, or change the type hint.")`;
    }
    if (ctx.repl && topLevel) {
      return `${pad(indent)}__repl[${JSON.stringify(decl.name)}] = ${value};`;
    }
    const keyword = decl.isConst ? "const" : "let";
    return `${pad(indent)}${keyword} ${decl.name} = ${value};`;
  }

  compileStatements(stmts, indent, ctx, topLevel) {
    const lines = [];
    let hasResult = false;

    for (const stmt of stmts) {
      const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
      if (decl.type === "FunctionDecl") {
        lines.push(this.compileFunctionDecl(decl, ctx, indent, ctx.repl && topLevel));
      }
    }

    for (const stmt of stmts) {
      if (stmt.type === "ImportStmt") {
        if (ctx.repl && topLevel) {
          lines.push(
            `${pad(indent)}__repl[${JSON.stringify(stmt.alias)}] = __b.modules[${JSON.stringify(stmt.path)}];`,
          );
        }
        continue;
      }
      if (stmt.type === "ToolStmt") {
        if (!ctx.repl) lines.push(this.compileTool(stmt, ctx, indent));
        continue;
      }
      if (stmt.type === "TestStmt") continue;
      const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
      if (decl.type === "FunctionDecl") continue;
      if (decl.type === "LetStmt") {
        lines.push(this.compileLet(decl, ctx, indent, topLevel));
        continue;
      }
      if (stmt.type === "ExprStmt" && ctx.repl && topLevel) {
        lines.push(
          `${pad(indent)}__bossResult.set(${this.compileExpr(stmt.expr, ctx, indent)});`,
        );
        hasResult = true;
        continue;
      }
      const one = this.compileStatement(stmt, ctx, indent);
      if (one !== null) lines.push(one);
    }
    return { lines, hasResult };
  }

  compileBlock(stmts, ctx, indent) {
    const result = this.compileStatements(stmts, indent, ctx, false);
    return result.lines;
  }

  compileTestArray(tests, ctx, indent) {
    const p = pad(indent);
    const lines = [`${p}const __bossTests = [];`];
    for (const test of tests) {
      lines.push(
        `${p}__bossTests.push({ name: ${JSON.stringify(test.name)}, run: async () => {`,
      );
      lines.push(...this.compileStatements(test.body, indent + 2, ctx, false).lines);
      lines.push(`${p}} });`);
    }
    return lines;
  }

  compileStatement(stmt, ctx, indent) {
    const p = pad(indent);
    switch (stmt.type) {
      case "LetStmt":
        return this.compileLet(stmt, ctx, indent, false);
      case "AssignStmt": {
        const target = stmt.target;
        if (target.type === "Variable") {
          let value = this.compileExpr(stmt.value, ctx, indent);
          if (target.bindingType && target.bindingType !== "any") {
            const what = `'${target.name}' has the type hint ${target.bindingType}, but this value is`;
            value = `__b.check_hint(${value}, ${JSON.stringify(target.bindingType)}, ${this.locExpr(stmt.loc, ctx)}, ${JSON.stringify(what)}, "Assign the right value, or remove the type hint.")`;
          }
          const name =
            ctx.repl && target.atRoot
              ? `__repl[${JSON.stringify(target.name)}]`
              : target.name;
          return `${p}${name} = ${value};`;
        }
        if (target.type === "Property") {
          const object = this.compileExpr(target.object, ctx, indent);
          const value = this.compileExpr(stmt.value, ctx, indent);
          return `${p}__b.set_prop(${object}, ${JSON.stringify(target.name)}, ${value}, ${this.locExpr(target.loc, ctx)});`;
        }
        if (target.type === "Index") {
          const object = this.compileExpr(target.object, ctx, indent);
          const index = this.compileExpr(target.index, ctx, indent);
          const value = this.compileExpr(stmt.value, ctx, indent);
          return `${p}__b.set_index(${object}, ${index}, ${value}, ${this.locExpr(target.loc, ctx)});`;
        }
        return null;
      }
      case "ExprStmt":
        return `${p}${this.compileExpr(stmt.expr, ctx, indent)};`;
      case "IfStmt": {
        const lines = [];
        const condition = this.compileExpr(stmt.condition, ctx, indent);
        lines.push(
          `${p}if (__b.need_bool(${condition}, ${this.locExpr(stmt.condition.loc, ctx)})) {`,
        );
        lines.push(...this.compileBlock(stmt.thenBody, ctx, indent + 2));
        lines.push(`${p}}`);
        if (stmt.elseBody) {
          lines[lines.length - 1] += " else {";
          lines.push(...this.compileBlock(stmt.elseBody, ctx, indent + 2));
          lines.push(`${p}}`);
        }
        return lines.join("\n");
      }
      case "WhileStmt": {
        const lines = [];
        const condition = this.compileExpr(stmt.condition, ctx, indent);
        lines.push(
          `${p}while (__b.need_bool(${condition}, ${this.locExpr(stmt.condition.loc, ctx)})) {`,
        );
        lines.push(...this.compileBlock(stmt.body, ctx, indent + 2));
        lines.push(`${p}}`);
        return lines.join("\n");
      }
      case "ForStmt": {
        const lines = [];
        if (stmt.rangeEnd) {
          const start = this.compileExpr(stmt.iterable, ctx, indent + 2);
          const end = this.compileExpr(stmt.rangeEnd, ctx, indent + 2);
          lines.push(
            `${p}for (const __boss_item of __b.range(${start}, ${end}, ${this.locExpr(stmt.loc, ctx)})) {`,
          );
        } else {
          const iterable = this.compileExpr(stmt.iterable, ctx, indent + 2);
          lines.push(
            `${p}for (const __boss_item of __b.items(${iterable}, ${this.locExpr(stmt.iterable.loc, ctx)})) {`,
          );
        }
        lines.push(`${p}  const ${stmt.name} = __boss_item;`);
        lines.push(...this.compileBlock(stmt.body, ctx, indent + 2));
        lines.push(`${p}}`);
        return lines.join("\n");
      }
      case "ReturnStmt": {
        const value = stmt.value
          ? this.compileExpr(stmt.value, ctx, indent)
          : "null";
        return `${p}return ${value};`;
      }
      case "BreakStmt":
        return `${p}break;`;
      case "ContinueStmt":
        return `${p}continue;`;
      case "TryStmt": {
        const lines = [];
        lines.push(`${p}try {`);
        lines.push(...this.compileBlock(stmt.tryBody, ctx, indent + 2));
        lines.push(`${p}} catch (__boss_error) {`);
        lines.push(
          `${p}  let ${stmt.catchName} = __b.caught(__boss_error, ${this.locExpr(stmt.catchLoc, ctx)});`,
        );
        lines.push(...this.compileStatements(stmt.catchBody, indent + 2, ctx, false).lines);
        lines.push(`${p}}`);
        return lines.join("\n");
      }
      case "ThrowStmt": {
        const value = this.compileExpr(stmt.value, ctx, indent);
        return `${p}__b.throw_value(${value}, ${this.locExpr(stmt.loc, ctx)});`;
      }
      default:
        return null;
    }
  }

  compileExpr(node, ctx, indent) {
    const loc = this.locExpr(node.loc, ctx);
    switch (node.type) {
      case "NumberLiteral":
        return JSON.stringify(node.value);
      case "TextLiteral":
        return JSON.stringify(node.value);
      case "BooleanLiteral":
        return node.value ? "true" : "false";
      case "NullLiteral":
        return "null";
      case "Template": {
        const pieces = [];
        for (const part of node.parts) {
          if (part.text !== undefined) pieces.push(JSON.stringify(part.text));
          else {
            pieces.push(
              `__b.to_text(${this.compileExpr(part.expr, ctx, indent)}, ${this.locExpr(part.expr.loc, ctx)})`,
            );
          }
        }
        if (pieces.length === 0) return '""';
        if (pieces.length === 1) return pieces[0];
        return `(${pieces.join(" + ")})`;
      }
      case "Variable": {
        if (ctx.repl && node.atRoot) {
          return `__repl[${JSON.stringify(node.name)}]`;
        }
        return node.name;
      }
      case "ListLiteral":
        return `[${node.items.map((item) => this.compileExpr(item, ctx, indent)).join(", ")}]`;
      case "MapLiteral": {
        const entries = node.entries
          .map(
            (entry) =>
              `[${JSON.stringify(entry.key)}, ${this.compileExpr(entry.value, ctx, indent)}]`,
          )
          .join(", ");
        return `__b.make_map_entries([${entries}], ${loc})`;
      }
      case "FunctionExpr":
        return this.compileFnValue(
          "this function",
          node.params,
          node.returnType,
          node.body,
          ctx,
          indent,
        );
      case "Property": {
        const object = this.compileExpr(node.object, ctx, indent);
        return `__b.prop(${object}, ${JSON.stringify(node.name)}, ${loc})`;
      }
      case "Index": {
        const object = this.compileExpr(node.object, ctx, indent);
        const index = this.compileExpr(node.index, ctx, indent);
        return `__b.index(${object}, ${index}, ${loc})`;
      }
      case "Call": {
        const callee = this.compileExpr(node.callee, ctx, indent + 2);
        const pos = node.positional
          .map((arg) => this.compileExpr(arg, ctx, indent + 2))
          .join(", ");
        let named = "null";
        if (node.named.length > 0) {
          named = `[${node.named
            .map(
              (arg) =>
                `[${JSON.stringify(arg.name)}, ${this.compileExpr(arg.value, ctx, indent + 2)}]`,
            )
            .join(", ")}]`;
        }
        return `await __b.call((${callee}), [${pos}], ${named}, ${loc}, __ctx.depth)`;
      }
      case "Unary": {
        const operand = this.compileExpr(node.operand, ctx, indent);
        if (node.op === "-") return `__b.neg(${operand}, ${loc})`;
        return `(!__b.need_bool(${operand}, ${loc}))`;
      }
      case "Logical": {
        const left = this.compileExpr(node.left, ctx, indent);
        const right = this.compileExpr(node.right, ctx, indent);
        if (node.op === "and") {
          return `(__b.need_bool(${left}, ${loc}) ? __b.need_bool(${right}, ${loc}) : false)`;
        }
        return `(__b.need_bool(${left}, ${loc}) ? true : __b.need_bool(${right}, ${loc}))`;
      }
      case "Binary": {
        const left = this.compileExpr(node.left, ctx, indent);
        const right = this.compileExpr(node.right, ctx, indent);
        return `__b.bin(${JSON.stringify(node.op)}, ${left}, ${right}, ${loc})`;
      }
      default:
        return "null";
    }
  }

  compileModule(module, indent, options = {}) {
    const ctx = { fileId: module.index, repl: false };
    const p = pad(indent);
    const inner = indent + 2;
    const ip = pad(inner);
    const lines = [];
    lines.push(`${p}const __mod_${module.index} = await (async () => {`);
    for (const [alias, record] of module.imports) {
      if (record.kind === "builtin") {
        lines.push(`${ip}const ${alias} = __b.modules[${JSON.stringify(record.name)}];`);
      } else {
        lines.push(`${ip}const ${alias} = __mod_${record.module.index};`);
      }
    }
    lines.push(
      `${ip}const { ${GLOBAL_NAMES.join(", ")} } = __b.globals;`,
    );
    lines.push(`${ip}const __ctx = __b.top_context(${module.index});`);
    lines.push(...this.compileStatements(module.program.body, inner, ctx, true).lines);
    const tests = module.program.body.filter((stmt) => stmt.type === "TestStmt");
    if (options.testMode && tests.length > 0) {
      lines.push(...this.compileTestArray(tests, ctx, inner));
    }
    const getters = [];
    for (const name of module.exports.keys()) {
      getters.push(`[${JSON.stringify(name)}]: () => ${name}`);
    }
    if (options.testMode && tests.length > 0) {
      getters.push(`["__bossTests"]: () => __bossTests`);
    }
    lines.push(`${ip}return __b.namespace({ ${getters.join(", ")} });`);
    lines.push(`${p}})();`);
    return lines.join("\n");
  }
}

// ---- browser-compiler.js ----

// Compile one Boss file with no file system, for the browser playground.
function compileSource(source, options = {}) {
  const fileName = options.fileName || "playground.boss";
  const runtimeSource = options.runtimeSource;
  try {
    const tokens = read(source, fileName);
    const program = new Parser(tokens, { file: fileName, source }).parseProgram();
    const imports = new Map();
    let usesPage = false;
    let usesGame = false;
    for (const stmt of program.body) {
      if (stmt.type !== "ImportStmt") continue;
      if (stmt.path.startsWith("./") || stmt.path.startsWith("../")) {
        throw new BossError(
          "The playground can run one file only.",
          "Remove the file import, or join the code into one file. Built-in modules work in the playground.",
          { file: fileName, line: stmt.pathLoc.line, column: stmt.pathLoc.column },
          source,
          "E060",
        );
      }
      if (!STDLIB_MODULE_NAMES.has(stmt.path)) {
        throw new BossError(
          `I do not know the module '${stmt.path}'.`,
          "Use a built-in module like text, page, game, date, or regex.",
          { file: fileName, line: stmt.pathLoc.line, column: stmt.pathLoc.column },
          source,
          "E060",
        );
      }
      if (stmt.path === "page") usesPage = true;
      if (stmt.path === "game") usesGame = true;
      imports.set(stmt.alias, { kind: "builtin", name: stmt.path });
    }
    checkProgram(program, { file: fileName, source, imports });

    const compiler = new Compiler();
    const ctx = { fileId: 0, repl: false };
    const sources = JSON.stringify([
      { name: fileName, lines: source.split(/\r?\n/) },
    ])
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
    const out = [];
    out.push(`const __bossSources = ${sources};`);
    out.push(runtimeSource);
    out.push("const __b = __bossCreateRuntime(__bossSources);");
    out.push(`const { ${GLOBAL_NAMES.join(", ")} } = __b.globals;`);
    out.push("const __ctx = __b.top_context(0);");
    out.push("async function __bossMain() {");
    for (const [alias, record] of imports) {
      out.push(`  const ${alias} = __b.modules[${JSON.stringify(record.name)}];`);
    }
    const result = compiler.compileStatements(program.body, 2, ctx, true);
    out.push(...result.lines);
    out.push("}");
    out.push("async function __bossStart() { await __bossMain(); }");
    out.push("globalThis.__bossStart = __bossStart;");
    return { ok: true, code: `${out.join("\n")}\n`, usesPage, usesGame };
  } catch (err) {
    if (err && typeof err.format === "function") {
      return { ok: false, error: err.format(), code: err.code || "E010" };
    }
    return {
      ok: false,
      error: `Boss error E050\n${err && err.message ? err.message : String(err)}`,
      code: "E050",
    };
  }
}

// ---- runtime.js ----

const __BOSS_RUNTIME_SOURCE = "function __bossCreateRuntime(__initialSources) {\n  const sources = Array.isArray(__initialSources) ? [...__initialSources] : [];\n  const MAX_DEPTH = 1000;\n  let rl = null;\n  let lineIterator = null;\n\n  function add_source(name, lines) {\n    sources.push({ name, lines: Array.isArray(lines) ? lines : String(lines).split(/\\r?\\n/) });\n    return sources.length - 1;\n  }\n\n  function source_name(loc) {\n    if (loc && Number.isInteger(loc.f) && sources[loc.f]) return sources[loc.f].name;\n    return \"live\";\n  }\n\n  function format_error(err) {\n    const loc = err && err.loc ? err.loc : { f: 0, l: 1, c: 1 };\n    const file = source_name(loc);\n    const line = Number.isInteger(loc.l) ? loc.l : 1;\n    const column = Number.isInteger(loc.c) ? loc.c : 1;\n    const code = (err && err.code) || \"E050\";\n    const out = [`Boss error ${code} in ${file} at line ${line}, column ${column}`];\n    const source = Number.isInteger(loc.f) ? sources[loc.f] : null;\n    if (source && Array.isArray(source.lines) && source.lines[line - 1] !== undefined) {\n      const text = String(source.lines[line - 1]).replace(/\\t/g, \"  \");\n      const prefix = `${String(line).padStart(4, \" \")} | `;\n      const before = String(source.lines[line - 1])\n        .slice(0, Math.max(0, column - 1))\n        .replace(/\\t/g, \"  \");\n      out.push(`${prefix}${text}`);\n      out.push(`${\" \".repeat(prefix.length + before.length)}^`);\n    }\n    out.push(err && err.message ? err.message : \"Something went wrong.\");\n    out.push(`What to do: ${(err && err.hint) || \"Read the message and check this line.\"}`);\n    return out.join(\"\\n\");\n  }\n\n  function code_for_kind(kind) {\n    if (kind === \"call\") return \"E040\";\n    if (kind === \"type\") return \"E030\";\n    if (kind === \"file\") return \"E060\";\n    if (kind === \"test\") return \"E080\";\n    return \"E050\";\n  }\n\n  class BossErr extends Error {\n    constructor(message, hint, loc, kind, code) {\n      super(message);\n      this.name = \"BossError\";\n      this.isBossError = true;\n      this.message = message;\n      this.hint = hint;\n      this.loc = loc || { f: 0, l: 1, c: 1 };\n      this.kind = kind || \"runtime\";\n      this.code = code || code_for_kind(this.kind);\n      this.bossText = format_error(this);\n    }\n  }\n\n  function fail(message, hint, loc, kind) {\n    throw new BossErr(message, hint, loc, kind || \"runtime\");\n  }\n\n  function is_node() {\n    return typeof process !== \"undefined\" && !!(process.versions && process.versions.node);\n  }\n\n  function is_browser() {\n    return typeof window !== \"undefined\" && typeof document !== \"undefined\";\n  }\n\n  function article(type) {\n    if (\n      type === \"number\" ||\n      type === \"boolean\" ||\n      type === \"list\" ||\n      type === \"map\" ||\n      type === \"function\" ||\n      type === \"module\"\n    ) {\n      return `a ${type}`;\n    }\n    return type;\n  }\n\n  function is_map(v) {\n    return (\n      v !== null &&\n      typeof v === \"object\" &&\n      !Array.isArray(v) &&\n      Object.getPrototypeOf(v) === null &&\n      v.__boss_namespace !== true\n    );\n  }\n\n  function is_namespace(v) {\n    return (\n      v !== null &&\n      typeof v === \"object\" &&\n      !Array.isArray(v) &&\n      v.__boss_namespace === true\n    );\n  }\n\n  function make_map() {\n    return Object.create(null);\n  }\n\n  function make_map_entries(entries, loc) {\n    const map = make_map();\n    for (const pair of entries) {\n      const key = pair[0];\n      if (Object.prototype.hasOwnProperty.call(map, key)) {\n        fail(`The map key '${key}' is used twice.`, \"Use each map key one time.\", loc);\n      }\n      map[key] = pair[1];\n    }\n    return map;\n  }\n\n  function namespace(getters) {\n    const obj = Object.create(null);\n    for (const key of Object.keys(getters)) {\n      Object.defineProperty(obj, key, {\n        enumerable: true,\n        get: getters[key],\n      });\n    }\n    Object.defineProperty(obj, \"__boss_namespace\", {\n      value: true,\n      enumerable: false,\n    });\n    return Object.freeze(obj);\n  }\n\n  class PageElement {\n    constructor(el) {\n      this.el = el;\n    }\n  }\n\n  class GameScreen {\n    constructor(width, height) {\n      this.width = width;\n      this.height = height;\n      this.running = false;\n      this.handler = null;\n      this.frameLoc = null;\n      this.lastTime = null;\n      this.seconds = 0;\n      this.frameCount = 0;\n      this.raf = 0;\n      this.keys = new Set();\n      this.pointerActive = false;\n      this.pointerX = 0;\n      this.pointerY = 0;\n      this.canvas = document.createElement(\"canvas\");\n      this.canvas.width = width;\n      this.canvas.height = height;\n      this.canvas.style.display = \"block\";\n      this.canvas.style.maxWidth = \"100vw\";\n      this.canvas.style.height = \"auto\";\n      this.canvas.style.touchAction = \"none\";\n      this.canvas.style.background = \"#111\";\n      document.body.style.margin = \"0\";\n      document.body.style.minHeight = \"100vh\";\n      document.body.style.display = \"flex\";\n      document.body.style.alignItems = \"center\";\n      document.body.style.justifyContent = \"center\";\n      document.body.style.background = \"#111\";\n      document.body.appendChild(this.canvas);\n      this.ctx = this.canvas.getContext(\"2d\");\n      if (!this.ctx) {\n        fail(\n          \"This browser cannot draw on a canvas.\",\n          \"Use a modern browser with canvas support.\",\n          { f: 0, l: 1, c: 1 },\n        );\n      }\n      this.loop = this.loop.bind(this);\n      this.on_key_down = (event) => {\n        const key = normalize_key(event.key);\n        this.keys.add(key);\n        if (key === \"left\" || key === \"right\" || key === \"up\" || key === \"down\" || key === \"space\") {\n          event.preventDefault();\n        }\n      };\n      this.on_key_up = (event) => {\n        this.keys.delete(normalize_key(event.key));\n      };\n      this.on_pointer_down = (event) => {\n        this.update_pointer(event);\n        this.pointerActive = true;\n        if (this.canvas.setPointerCapture) {\n          try {\n            this.canvas.setPointerCapture(event.pointerId);\n          } catch (_err) {\n            // Some browsers do not allow capture for every pointer type.\n          }\n        }\n        event.preventDefault();\n      };\n      this.on_pointer_move = (event) => {\n        if (this.pointerActive) {\n          this.update_pointer(event);\n          event.preventDefault();\n        }\n      };\n      this.on_pointer_up = () => {\n        this.pointerActive = false;\n      };\n      window.addEventListener(\"keydown\", this.on_key_down);\n      window.addEventListener(\"keyup\", this.on_key_up);\n      window.addEventListener(\"blur\", () => {\n        this.keys.clear();\n        this.pointerActive = false;\n      });\n      this.canvas.addEventListener(\"pointerdown\", this.on_pointer_down);\n      this.canvas.addEventListener(\"pointermove\", this.on_pointer_move);\n      this.canvas.addEventListener(\"pointerup\", this.on_pointer_up);\n      this.canvas.addEventListener(\"pointercancel\", this.on_pointer_up);\n      this.canvas.addEventListener(\"lostpointercapture\", this.on_pointer_up);\n    }\n\n    update_pointer(event) {\n      const rect = this.canvas.getBoundingClientRect();\n      if (!rect.width || !rect.height) return;\n      const x = ((event.clientX - rect.left) * this.width) / rect.width;\n      const y = ((event.clientY - rect.top) * this.height) / rect.height;\n      this.pointerX = Math.max(0, Math.min(this.width, x));\n      this.pointerY = Math.max(0, Math.min(this.height, y));\n    }\n\n    loop(now) {\n      if (!this.running || !this.handler) return;\n      if (this.lastTime === null) this.lastTime = now;\n      let dt = (now - this.lastTime) / 1000;\n      this.lastTime = now;\n      if (!Number.isFinite(dt) || dt < 0) dt = 0;\n      if (dt > 0.1) dt = 0.1;\n      this.seconds += dt;\n      this.frameCount += 1;\n      const frame = make_map();\n      frame.seconds = this.seconds;\n      frame.dt = dt;\n      frame.width = this.width;\n      frame.height = this.height;\n      frame.frame = this.frameCount;\n      const handler = this.handler;\n      const loc = this.frameLoc;\n      const args = handler.__params.length === 0 ? [] : [frame];\n      call(handler, args, null, loc, 0)\n        .catch((err) => {\n          this.running = false;\n          report_error(err);\n        })\n        .then(() => {\n          if (this.running) this.raf = requestAnimationFrame(this.loop);\n        });\n    }\n  }\n\n  function describe(v) {\n    if (v === null) return \"nothing\";\n    if (typeof v === \"string\") return \"text\";\n    if (typeof v === \"number\") return \"number\";\n    if (typeof v === \"boolean\") return \"boolean\";\n    if (Array.isArray(v)) return \"list\";\n    if (typeof v === \"function\") return \"function\";\n    if (is_namespace(v)) return \"module\";\n    if (v instanceof PageElement) return \"page element\";\n    if (v instanceof GameScreen) return \"screen\";\n    if (is_map(v)) return \"map\";\n    return \"value\";\n  }\n\n  function format_number(n) {\n    if (Object.is(n, -0)) return \"0\";\n    return String(n);\n  }\n\n  function check_finite(n, loc) {\n    if (!Number.isFinite(n)) {\n      fail(\"This number is too large to use.\", \"Use smaller numbers.\", loc);\n    }\n    return Object.is(n, -0) ? 0 : n;\n  }\n\n  function repr(v, seen) {\n    if (v === null) return \"null\";\n    if (typeof v === \"string\") return JSON.stringify(v);\n    if (typeof v === \"number\") return format_number(v);\n    if (typeof v === \"boolean\") return v ? \"true\" : \"false\";\n    if (typeof v === \"function\") return `<function ${v.__name || \"anonymous\"}>`;\n    if (Array.isArray(v)) {\n      if (seen.has(v)) return \"[loop]\";\n      seen.add(v);\n      const body = v.map((item) => repr(item, seen)).join(\", \");\n      seen.delete(v);\n      return `[${body}]`;\n    }\n    if (is_map(v)) {\n      if (seen.has(v)) return \"{loop}\";\n      seen.add(v);\n      const body = Object.keys(v)\n        .map((key) => `${JSON.stringify(key)}: ${repr(v[key], seen)}`)\n        .join(\", \");\n      seen.delete(v);\n      return `{${body}}`;\n    }\n    if (is_namespace(v)) return \"<module>\";\n    if (v instanceof PageElement) return \"<page element>\";\n    if (v instanceof GameScreen) return \"<screen>\";\n    return String(v);\n  }\n\n  function to_text(v, loc) {\n    if (typeof v === \"string\") return v;\n    if (typeof v === \"function\") {\n      fail(\n        \"A function cannot be turned into text.\",\n        \"Call the function first, or print it with print.\",\n        loc,\n        \"type\",\n      );\n    }\n    if (is_namespace(v)) {\n      fail(\n        \"A module cannot be turned into text.\",\n        \"Use a part from the module, like text.upper(\\\"hi\\\").\",\n        loc,\n        \"type\",\n      );\n    }\n    return repr(v, new Set());\n  }\n\n  function print_impl(...all) {\n    const ctx = all.pop();\n    const args = all;\n    const line = args.map((item) => (typeof item === \"string\" ? item : repr(item, new Set()))).join(\" \");\n    if (is_node()) {\n      process.stdout.write(`${line}\\n`);\n    } else if (typeof globalThis !== \"undefined\" && typeof globalThis.__bossWrite === \"function\") {\n      globalThis.__bossWrite(line);\n    } else if (typeof console !== \"undefined\") {\n      console.log(line);\n    }\n  }\n\n  function number_impl(value, ctx) {\n    if (typeof value === \"number\") return check_finite(value, ctx.loc);\n    if (typeof value === \"string\") {\n      const trimmed = value.trim();\n      if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/.test(trimmed)) {\n        fail(\n          `number could not read \"${value}\" as a number.`,\n          'Use digits like \"42\" or \"-3.5\".',\n          ctx.loc,\n          \"type\",\n        );\n      }\n      const parsed = Number(trimmed);\n      if (!Number.isFinite(parsed)) {\n        fail(`\"${value}\" is too large to use as a number.`, \"Use a smaller number.\", ctx.loc, \"type\");\n      }\n      return Object.is(parsed, -0) ? 0 : parsed;\n    }\n    fail(\n      `number needs text or a number, but it got ${describe(value)}.`,\n      'Write number(\"42\") or use a number value.',\n      ctx.loc,\n      \"type\",\n    );\n  }\n\n  async function input_impl(prompt, ctx) {\n    if (prompt === undefined) prompt = \"\";\n    if (typeof prompt !== \"string\") {\n      fail(\n        `input needs text for the prompt, but it got ${describe(prompt)}.`,\n        'Write input(\"Your name: \").',\n        ctx.loc,\n        \"type\",\n      );\n    }\n    if (!is_node()) {\n      if (typeof window !== \"undefined\" && typeof window.prompt === \"function\") {\n        const answer = window.prompt(prompt);\n        return answer === null ? \"\" : answer;\n      }\n      fail(\n        \"input only works on the server (Node.js).\",\n        \"Use page input fields in a browser page, or run this program with boss run.\",\n        ctx.loc,\n      );\n    }\n    if (rl === null) {\n      const readline = await import(\"node:readline\");\n      rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });\n      lineIterator = rl[Symbol.asyncIterator]();\n    }\n    if (prompt.length > 0) process.stdout.write(prompt);\n    const next = await lineIterator.next();\n    if (next.done) {\n      fail(\n        \"There is no more input to read.\",\n        \"Give the program another line of input, or stop asking for input.\",\n        ctx.loc,\n      );\n    }\n    return next.value;\n  }\n\n  function finish() {\n    if (rl !== null) {\n      try {\n        rl.close();\n      } catch (_err) {\n        // The reader may already be closed.\n      }\n      rl = null;\n      lineIterator = null;\n    }\n  }\n\n  function error_impl(message, ctx) {\n    if (typeof message !== \"string\") {\n      fail(\n        `error needs text, but it got ${describe(message)}.`,\n        'Write error(\"Something went wrong.\").',\n        ctx.loc,\n        \"type\",\n      );\n    }\n    const map = make_map();\n    map.message = message;\n    map.kind = \"user\";\n    map.file = null;\n    map.line = null;\n    map.column = null;\n    return map;\n  }\n\n  function check_impl(condition, message, ctx) {\n    need_bool(condition, ctx.loc);\n    if (message === undefined) message = \"The check failed.\";\n    need_text(message, \"check\", \"message\", ctx.loc);\n    if (!condition) {\n      fail(message, \"Look at the values near this line. The check expected true.\", ctx.loc, \"test\");\n    }\n    return null;\n  }\n\n  function check_equal_impl(actual, expected, message, ctx) {\n    if (message === undefined) message = null;\n    if (message !== null) need_text(message, \"check_equal\", \"message\", ctx.loc);\n    if (!deep_equal(actual, expected, new Map())) {\n      const detail = `expected ${repr(expected, new Set())}, but got ${repr(actual, new Set())}.`;\n      const text = message === null ? `Check failed: ${detail}` : `${message} (${detail})`;\n      fail(text, \"Check the code or the expected value in this test, then try again.\", ctx.loc, \"test\");\n    }\n    return null;\n  }\n\n  function caught(value, loc) {\n    const map = make_map();\n    if (value && value.isBossError) {\n      const at = value.loc || loc;\n      map.message = value.message;\n      map.kind = value.kind || \"runtime\";\n      map.code = value.code || code_for_kind(map.kind);\n      map.file = source_name(at);\n      map.line = at.l;\n      map.column = at.c;\n      return map;\n    }\n    map.message = value && value.message ? value.message : String(value);\n    map.kind = \"internal\";\n    map.code = \"E050\";\n    map.file = source_name(loc);\n    map.line = loc ? loc.l : 1;\n    map.column = loc ? loc.c : 1;\n    return map;\n  }\n\n  function throw_value(value, loc) {\n    if (typeof value === \"string\") {\n      throw new BossErr(\n        value,\n        \"Read the message and fix the problem that caused it.\",\n        loc,\n        \"user\",\n      );\n    }\n    if (is_map(value) && typeof value.message === \"string\") {\n      throw new BossErr(\n        value.message,\n        \"Read the message and fix the problem that caused it.\",\n        loc,\n        typeof value.kind === \"string\" ? value.kind : \"user\",\n      );\n    }\n    fail(\n      `throw needs text or an error, but this value is ${describe(value)}.`,\n      'Write throw \"Something went wrong.\" or throw error(\"message\").',\n      loc,\n      \"type\",\n    );\n  }\n\n  function rethrow_native(err, loc) {\n    if (err && err.isBossError) throw err;\n    if (err && err.name === \"ReferenceError\") {\n      const before = /Cannot access '([^']+)' before initialization/.exec(err.message || \"\");\n      if (before) {\n        fail(\n          `The name '${before[1]}' is used before it has a value.`,\n          `Move the let or const line for '${before[1]}' above this use.`,\n          loc,\n        );\n      }\n      const missing = /^([A-Za-z_$][\\w$]*) is not defined$/.exec(err.message || \"\");\n      if (missing) {\n        fail(\n          `I cannot find the name '${missing[1]}'.`,\n          \"Check the spelling, and declare the name before this line.\",\n          loc,\n        );\n      }\n    }\n    if (err && err.name === \"RangeError\" && /call stack/i.test(err.message || \"\")) {\n      fail(\n        \"This function is nested too deeply.\",\n        \"Check that the function stops calling itself. Add a base case with if.\",\n        loc,\n      );\n    }\n    fail(\n      `Something went wrong while Boss was running: ${err && err.message ? err.message : String(err)}`,\n      \"Check the values near this line.\",\n      loc,\n      \"internal\",\n    );\n  }\n\n  function fn(name, params, required, impl, returnType) {\n    impl.__boss = true;\n    impl.__name = name;\n    impl.__params = params;\n    impl.__required = required;\n    impl.__returnType = returnType || null;\n    return impl;\n  }\n\n  function call_from_args(target, args) {\n    return target(...args);\n  }\n\n  function make_module(moduleName, defs, constants) {\n    const mod = Object.create(null);\n    for (const [name, info] of Object.entries(defs)) {\n      mod[name] = fn(`${moduleName}.${name}`, info.params, info.required, info.impl);\n    }\n    if (constants) {\n      for (const [name, value] of Object.entries(constants)) mod[name] = value;\n    }\n    return Object.freeze(mod);\n  }\n\n  async function call(target, positional, namedPairs, loc, depth) {\n    if (typeof target !== \"function\" || !target.__boss) {\n      fail(\n        `You can only call a function, but this value is ${describe(target)}.`,\n        \"Check the name, or remove the ( ) after it.\",\n        loc,\n        \"type\",\n      );\n    }\n    if (depth >= MAX_DEPTH) {\n      fail(\n        `This function is nested too deeply (limit ${MAX_DEPTH} calls).`,\n        \"Check that the function stops calling itself. Add a base case with if.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    const pos = Array.isArray(positional) ? positional : [];\n    const named = Array.isArray(namedPairs) ? namedPairs : [];\n    let args;\n    if (target.__variadic) {\n      if (named.length > 0) {\n        fail(\n          `The function '${target.__name}' does not take named arguments.`,\n          `Pass the values by position, like ${target.__name}(\"Hello\").`,\n          loc,\n          \"call\",\n        );\n      }\n      args = pos.slice();\n    } else {\n      const params = target.__params || [];\n      if (pos.length > params.length) {\n        const takes =\n          params.length === 0\n            ? \"no arguments\"\n            : `${params.length} argument${params.length === 1 ? \"\" : \"s\"}`;\n        fail(\n          `The function '${target.__name}' takes ${takes}, but it got ${pos.length}.`,\n          \"Remove the extra value, or check the function.\",\n          loc,\n          \"call\",\n        );\n      }\n      args = new Array(params.length).fill(undefined);\n      const provided = new Array(params.length).fill(false);\n      for (let i = 0; i < pos.length; i += 1) {\n        args[i] = pos[i];\n        provided[i] = true;\n      }\n      for (const pair of named) {\n        const name = pair[0];\n        const value = pair[1];\n        const index = params.indexOf(name);\n        if (index === -1) {\n          const hint =\n            params.length > 0\n              ? `Use one of these names: ${params.join(\", \")}.`\n              : \"This function takes no named arguments.\";\n          fail(\n            `The function '${target.__name}' has no argument named '${name}'.`,\n            hint,\n            loc,\n            \"call\",\n          );\n        }\n        if (index < pos.length) {\n          fail(\n            `The argument '${name}' is given twice: once by position and once by name.`,\n            \"Use one form for each argument.\",\n            loc,\n            \"call\",\n          );\n        }\n        if (provided[index]) {\n          fail(\n            `The named argument '${name}' is used twice.`,\n            \"Use each argument name one time.\",\n            loc,\n            \"call\",\n          );\n        }\n        provided[index] = true;\n        args[index] = value;\n      }\n      const required = target.__required || 0;\n      for (let i = 0; i < required; i += 1) {\n        if (!provided[i]) {\n          fail(\n            `The function '${target.__name}' needs an argument for '${params[i]}'.`,\n            `Pass it by position, or write ${params[i]} = value.`,\n            loc,\n            \"call\",\n          );\n        }\n      }\n    }\n    const ctx = { loc: loc || { f: 0, l: 1, c: 1 }, depth: depth + 1 };\n    let result;\n    try {\n      result = await target(...args, ctx);\n    } catch (err) {\n      rethrow_native(err, ctx.loc);\n    }\n    if (target.__returnType && target.__returnType !== \"any\") {\n      const actual = describe(result);\n      if (actual !== target.__returnType) {\n        const who =\n          target.__name === \"this function\"\n            ? \"This function\"\n            : `The function '${target.__name}'`;\n        fail(\n          `${who} must return ${article(target.__returnType)}, but it returned ${actual}.`,\n          \"Return the right type, or change the returns hint.\",\n          loc || ctx.loc,\n          \"type\",\n        );\n      }\n    }\n    return result;\n  }\n\n  function check_hint(value, hint, loc, what, fix) {\n    if (!hint || hint === \"any\") return value;\n    const actual = describe(value);\n    if (actual !== hint) {\n      fail(`${what} ${actual}.`, fix, loc, \"type\");\n    }\n    return value;\n  }\n\n  function check_param(value, hint, name, fnName, loc) {\n    if (!hint || hint === \"any\") return;\n    const actual = describe(value);\n    if (actual !== hint) {\n      fail(\n        `The parameter '${name}' of function '${fnName}' needs ${article(hint)}, but it got ${actual}.`,\n        `Pass ${article(hint)} value to '${name}', or change the hint.`,\n        loc,\n        \"type\",\n      );\n    }\n  }\n\n  function need_bool(value, loc) {\n    if (typeof value !== \"boolean\") {\n      fail(\n        `This value must be true or false, but it is ${describe(value)}.`,\n        \"Use a comparison, like count > 0, or a boolean name.\",\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function neg(value, loc) {\n    if (typeof value !== \"number\") {\n      fail(\n        `'-' needs a number, but this value is ${describe(value)}.`,\n        \"Use '-' only with a number.\",\n        loc,\n        \"type\",\n      );\n    }\n    return check_finite(-value, loc);\n  }\n\n  function deep_equal(a, b, seen) {\n    if (a === b) return true;\n    if (a === null || b === null) return false;\n    if (typeof a !== typeof b) return false;\n    if (Array.isArray(a) || Array.isArray(b)) {\n      if (!Array.isArray(a) || !Array.isArray(b)) return false;\n      let rights = seen.get(a);\n      if (rights && rights.has(b)) return true;\n      if (!rights) {\n        rights = new Set();\n        seen.set(a, rights);\n      }\n      rights.add(b);\n      if (a.length !== b.length) return false;\n      for (let i = 0; i < a.length; i += 1) {\n        if (!deep_equal(a[i], b[i], seen)) return false;\n      }\n      return true;\n    }\n    if (is_map(a) || is_map(b)) {\n      if (!is_map(a) || !is_map(b)) return false;\n      let rights = seen.get(a);\n      if (rights && rights.has(b)) return true;\n      if (!rights) {\n        rights = new Set();\n        seen.set(a, rights);\n      }\n      rights.add(b);\n      const aKeys = Object.keys(a);\n      const bKeys = Object.keys(b);\n      if (aKeys.length !== bKeys.length) return false;\n      for (const key of aKeys) {\n        if (!Object.prototype.hasOwnProperty.call(b, key)) return false;\n        if (!deep_equal(a[key], b[key], seen)) return false;\n      }\n      return true;\n    }\n    return false;\n  }\n\n  function bin(op, left, right, loc) {\n    if (op === \"==\") return deep_equal(left, right, new Map());\n    if (op === \"!=\") return !deep_equal(left, right, new Map());\n    if (op === \"+\") {\n      if (typeof left === \"number\" && typeof right === \"number\") {\n        return check_finite(left + right, loc);\n      }\n      if (typeof left === \"string\" && typeof right === \"string\") {\n        return left + right;\n      }\n      fail(\n        `'+' needs two numbers or two texts. It got ${describe(left)} and ${describe(right)}.`,\n        'Use number(\"5\") to make a number, or text.of(10) + \"5\" to join text.',\n        loc,\n        \"type\",\n      );\n    }\n    if (op === \"-\" || op === \"*\" || op === \"/\" || op === \"%\") {\n      if (typeof left !== \"number\" || typeof right !== \"number\") {\n        fail(\n          `'${op}' needs numbers. It got ${describe(left)} and ${describe(right)}.`,\n          `Use number values with '${op}'.`,\n          loc,\n          \"type\",\n        );\n      }\n      if ((op === \"/\" || op === \"%\") && right === 0) {\n        fail(\n          op === \"/\" ? \"You cannot divide by zero.\" : \"You cannot take a remainder with zero.\",\n          \"Change the right side so it is not 0.\",\n          loc,\n          \"runtime\",\n        );\n      }\n      let result;\n      if (op === \"-\") result = left - right;\n      else if (op === \"*\") result = left * right;\n      else if (op === \"/\") result = left / right;\n      else result = left % right;\n      return check_finite(result, loc);\n    }\n    if (op === \"<\" || op === \"<=\" || op === \">\" || op === \">=\") {\n      const bothNumbers = typeof left === \"number\" && typeof right === \"number\";\n      const bothText = typeof left === \"string\" && typeof right === \"string\";\n      if (!bothNumbers && !bothText) {\n        fail(\n          `'${op}' needs two numbers or two texts. It got ${describe(left)} and ${describe(right)}.`,\n          \"Compare two values of the same type.\",\n          loc,\n          \"type\",\n        );\n      }\n      if (op === \"<\") return left < right;\n      if (op === \"<=\") return left <= right;\n      if (op === \">\") return left > right;\n      return left >= right;\n    }\n    fail(`I do not know the operator '${op}'.`, \"This is a problem inside Boss.\", loc, \"internal\");\n  }\n\n  function prop(obj, key, loc) {\n    if (is_namespace(obj)) {\n      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];\n      fail(\n        `The module has no part named '${key}'.`,\n        \"Check the name after the dot. Module values are read only.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    if (is_map(obj)) {\n      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];\n      const keys = Object.keys(obj);\n      fail(\n        `The map has no key '${key}'.`,\n        keys.length > 0\n          ? `Use map.get(map, \"${key}\", default) if the key may be missing. Keys: ${keys.slice(0, 12).join(\", \")}${keys.length > 12 ? \", ...\" : \"\"}.`\n          : `This map has no keys. Add '${key}' first, or use map.get(map, \"${key}\", default).`,\n        loc,\n        \"runtime\",\n      );\n    }\n    fail(\n      `Only maps have named fields, but this value is ${describe(obj)}.`,\n      \"Use a map, or use square brackets for a list or text.\",\n      loc,\n      \"type\",\n    );\n  }\n\n  function set_prop(obj, key, value, loc) {\n    if (is_namespace(obj)) {\n      fail(\n        \"You cannot change a module value.\",\n        \"Modules are read only. Make a local map with let instead.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    if (!is_map(obj)) {\n      fail(\n        `Only maps can have named fields, but this value is ${describe(obj)}.`,\n        \"Use a map, or change a list item with items[0] = value.\",\n        loc,\n        \"type\",\n      );\n    }\n    if (Object.isFrozen(obj)) {\n      fail(\n        \"This map cannot be changed.\",\n        \"Make a new map with let and copy the values you need.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    obj[key] = value;\n    return value;\n  }\n\n  function index(obj, key, loc) {\n    if (Array.isArray(obj)) {\n      if (typeof key !== \"number\" || !Number.isInteger(key)) {\n        fail(\n          `A list index must be a whole number, but it got ${describe(key)}.`,\n          \"Use a whole number, like items[0].\",\n          loc,\n          \"type\",\n        );\n      }\n      if (key < 0 || key >= obj.length) {\n        const hint =\n          obj.length === 0\n            ? \"This list is empty. Add an item before you read item 0.\"\n            : `Use an index from 0 to ${obj.length - 1}.`;\n        fail(\n          `List index ${key} is outside this list of ${obj.length} item${obj.length === 1 ? \"\" : \"s\"}.`,\n          hint,\n          loc,\n          \"runtime\",\n        );\n      }\n      return obj[key];\n    }\n    if (typeof obj === \"string\") {\n      if (typeof key !== \"number\" || !Number.isInteger(key)) {\n        fail(\n          `A text index must be a whole number, but it got ${describe(key)}.`,\n          \"Use a whole number, like name[0].\",\n          loc,\n          \"type\",\n        );\n      }\n      const chars = Array.from(obj);\n      if (key < 0 || key >= chars.length) {\n        const hint =\n          chars.length === 0\n            ? \"This text is empty.\"\n            : `Use an index from 0 to ${chars.length - 1}.`;\n        fail(\n          `Text index ${key} is outside this text of ${chars.length} character${chars.length === 1 ? \"\" : \"s\"}.`,\n          hint,\n          loc,\n          \"runtime\",\n        );\n      }\n      return chars[key];\n    }\n    if (is_map(obj)) {\n      if (typeof key !== \"string\") {\n        fail(\n          `A map key must be text, but it got ${describe(key)}.`,\n          'Use a text key, like user[\"name\"].',\n          loc,\n          \"type\",\n        );\n      }\n      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];\n      const keys = Object.keys(obj);\n      fail(\n        `The map has no key '${key}'.`,\n        keys.length > 0\n          ? `Use map.get(map, \"${key}\", default) if the key may be missing. Keys: ${keys.slice(0, 12).join(\", \")}${keys.length > 12 ? \", ...\" : \"\"}.`\n          : `This map has no keys. Add '${key}' first, or use map.get(map, \"${key}\", default).`,\n        loc,\n        \"runtime\",\n      );\n    }\n    if (is_namespace(obj)) {\n      fail(\n        \"You cannot use [ ] on a module.\",\n        \"Use a dot and the part name, like text.upper.\",\n        loc,\n        \"type\",\n      );\n    }\n    fail(\n      `You can only use [ ] on a list, text, or map, but this value is ${describe(obj)}.`,\n      'Use items[0] for a list, name[0] for text, or user[\"name\"] for a map.',\n      loc,\n      \"type\",\n    );\n  }\n\n  function set_index(obj, key, value, loc) {\n    if (Array.isArray(obj)) {\n      if (typeof key !== \"number\" || !Number.isInteger(key)) {\n        fail(\n          `A list index must be a whole number, but it got ${describe(key)}.`,\n          \"Use a whole number, like items[0].\",\n          loc,\n          \"type\",\n        );\n      }\n      if (key < 0 || key >= obj.length) {\n        const hint =\n          obj.length === 0\n            ? \"This list is empty. Add an item with list.push before you set item 0.\"\n            : `Use an index from 0 to ${obj.length - 1}.`;\n        fail(\n          `List index ${key} is outside this list of ${obj.length} item${obj.length === 1 ? \"\" : \"s\"}.`,\n          hint,\n          loc,\n          \"runtime\",\n        );\n      }\n      obj[key] = value;\n      return value;\n    }\n    if (typeof obj === \"string\") {\n      fail(\n        \"Text cannot be changed.\",\n        \"Make new text with text.replace or text.slice, or use a list of letters.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    if (is_map(obj)) {\n      if (typeof key !== \"string\") {\n        fail(\n          `A map key must be text, but it got ${describe(key)}.`,\n          'Use a text key, like user[\"name\"].',\n          loc,\n          \"type\",\n        );\n      }\n      if (Object.isFrozen(obj)) {\n        fail(\n          \"This map cannot be changed.\",\n          \"Make a new map with let and copy the values you need.\",\n          loc,\n          \"runtime\",\n        );\n      }\n      obj[key] = value;\n      return value;\n    }\n    if (is_namespace(obj)) {\n      fail(\n        \"You cannot change a module with [ ].\",\n        \"Modules are read only.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    fail(\n      `You can only set an item in a list or a map, but this value is ${describe(obj)}.`,\n      'Use items[0] = value for a list, or user[\"name\"] = value for a map.',\n      loc,\n      \"type\",\n    );\n  }\n\n  function items(value, loc) {\n    if (Array.isArray(value)) return value.slice();\n    if (typeof value === \"string\") return Array.from(value);\n    if (is_map(value)) return Object.keys(value);\n    fail(\n      `A for loop needs a list, text, or map, but this value is ${describe(value)}.`,\n      \"Use 'for item in items' with a list, text, or map. For numbers, use 'for number in 1 to 10'.\",\n      loc,\n      \"type\",\n    );\n  }\n\n  function range(start, end, loc) {\n    if (\n      typeof start !== \"number\" ||\n      typeof end !== \"number\" ||\n      !Number.isInteger(start) ||\n      !Number.isInteger(end)\n    ) {\n      fail(\n        \"A for range needs two whole numbers.\",\n        \"Use whole numbers, like 1 to 5.\",\n        loc,\n        \"type\",\n      );\n    }\n    return (function* generate() {\n      if (start <= end) {\n        for (let i = start; i <= end; i += 1) yield i;\n      } else {\n        for (let i = start; i >= end; i -= 1) yield i;\n      }\n    })();\n  }\n\n  function need_text(value, fnName, paramName, loc) {\n    if (typeof value !== \"string\") {\n      fail(\n        `${fnName} needs text for '${paramName}', but it got ${describe(value)}.`,\n        `Pass text in quotes for '${paramName}'.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_number(value, fnName, paramName, loc) {\n    if (typeof value !== \"number\" || !Number.isFinite(value)) {\n      fail(\n        `${fnName} needs a number for '${paramName}', but it got ${describe(value)}.`,\n        `Pass a number for '${paramName}'.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_whole(value, fnName, paramName, loc) {\n    need_number(value, fnName, paramName, loc);\n    if (!Number.isInteger(value)) {\n      fail(\n        `${fnName} needs a whole number for '${paramName}', but it got ${value}.`,\n        `Pass a whole number for '${paramName}'.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_list(value, fnName, paramName, loc) {\n    if (!Array.isArray(value)) {\n      fail(\n        `${fnName} needs a list for '${paramName}', but it got ${describe(value)}.`,\n        `Pass a list for '${paramName}', like [1, 2, 3].`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_map(value, fnName, paramName, loc) {\n    if (!is_map(value)) {\n      fail(\n        `${fnName} needs a map for '${paramName}', but it got ${describe(value)}.`,\n        `Pass a map for '${paramName}', like {name: \"Mina\"}.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_bool_value(value, fnName, paramName, loc) {\n    if (typeof value !== \"boolean\") {\n      fail(\n        `${fnName} needs true or false for '${paramName}', but it got ${describe(value)}.`,\n        `Pass true or false for '${paramName}'.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function need_function(value, fnName, paramName, loc) {\n    if (typeof value !== \"function\" || !value.__boss) {\n      fail(\n        `${fnName} needs a function for '${paramName}', but it got ${describe(value)}.`,\n        `Pass a function, like function(item) ... end.`,\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function check_range_bound(index, length, what, loc) {\n    if (index < 0 || index > length) {\n      fail(\n        `${what} index ${index} is outside 0 to ${length}.`,\n        `Use a number from 0 to ${length}.`,\n        loc,\n        \"runtime\",\n      );\n    }\n    return index;\n  }\n\n  // Text module -------------------------------------------------------------\n\n  const textDefs = {\n    of: {\n      params: [\"value\"],\n      required: 1,\n      impl: (value, ctx) => to_text(value, ctx.loc),\n    },\n    upper: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => need_text(text, \"text.upper\", \"text\", ctx.loc).toUpperCase(),\n    },\n    lower: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => need_text(text, \"text.lower\", \"text\", ctx.loc).toLowerCase(),\n    },\n    trim: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => need_text(text, \"text.trim\", \"text\", ctx.loc).trim(),\n    },\n    split: {\n      params: [\"text\", \"separator\"],\n      required: 2,\n      impl: (text, separator, ctx) => {\n        need_text(text, \"text.split\", \"text\", ctx.loc);\n        need_text(separator, \"text.split\", \"separator\", ctx.loc);\n        if (separator.length === 0) {\n          fail(\n            \"text.split needs a separator that is not empty.\",\n            'Use a separator like \",\" or \" \", or use len(text) and index to walk the letters.',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.split(separator);\n      },\n    },\n    join: {\n      params: [\"parts\", \"separator\"],\n      required: 1,\n      impl: (parts, separator, ctx) => {\n        need_list(parts, \"text.join\", \"parts\", ctx.loc);\n        if (separator === undefined) separator = \"\";\n        need_text(separator, \"text.join\", \"separator\", ctx.loc);\n        return parts.map((part) => to_text(part, ctx.loc)).join(separator);\n      },\n    },\n    replace: {\n      params: [\"text\", \"old\", \"new\"],\n      required: 3,\n      impl: (text, oldText, newText, ctx) => {\n        need_text(text, \"text.replace\", \"text\", ctx.loc);\n        need_text(oldText, \"text.replace\", \"old\", ctx.loc);\n        need_text(newText, \"text.replace\", \"new\", ctx.loc);\n        if (oldText.length === 0) {\n          fail(\n            \"text.replace needs an 'old' text that is not empty.\",\n            \"Write the text you want to replace, like text.replace(name, \\\"a\\\", \\\"b\\\").\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.split(oldText).join(newText);\n      },\n    },\n    slice: {\n      params: [\"text\", \"start\", \"end\"],\n      required: 2,\n      impl: (text, start, end, ctx) => {\n        need_text(text, \"text.slice\", \"text\", ctx.loc);\n        const chars = Array.from(text);\n        need_whole(start, \"text.slice\", \"start\", ctx.loc);\n        if (end === undefined) end = chars.length;\n        need_whole(end, \"text.slice\", \"end\", ctx.loc);\n        check_range_bound(start, chars.length, \"text.slice start\", ctx.loc);\n        check_range_bound(end, chars.length, \"text.slice end\", ctx.loc);\n        if (start > end) {\n          fail(\n            \"text.slice needs a start that is not after the end.\",\n            \"Use a start from 0 to the end value.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return chars.slice(start, end).join(\"\");\n      },\n    },\n    index_of: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.index_of\", \"text\", ctx.loc);\n        need_text(part, \"text.index_of\", \"part\", ctx.loc);\n        if (part.length === 0) return 0;\n        const index = text.indexOf(part);\n        if (index === -1) return -1;\n        return Array.from(text.slice(0, index)).length;\n      },\n    },\n    contains: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.contains\", \"text\", ctx.loc);\n        need_text(part, \"text.contains\", \"part\", ctx.loc);\n        return text.includes(part);\n      },\n    },\n    starts_with: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.starts_with\", \"text\", ctx.loc);\n        need_text(part, \"text.starts_with\", \"part\", ctx.loc);\n        return text.startsWith(part);\n      },\n    },\n    ends_with: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.ends_with\", \"text\", ctx.loc);\n        need_text(part, \"text.ends_with\", \"part\", ctx.loc);\n        return text.endsWith(part);\n      },\n    },\n    repeat: {\n      params: [\"text\", \"count\"],\n      required: 2,\n      impl: (text, count, ctx) => {\n        need_text(text, \"text.repeat\", \"text\", ctx.loc);\n        need_whole(count, \"text.repeat\", \"count\", ctx.loc);\n        if (count < 0) {\n          fail(\n            \"text.repeat needs a count of 0 or more.\",\n            \"Use a count like 3.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (text.length * count > 1000000) {\n          fail(\n            \"This text would be too long.\",\n            \"Use a smaller count.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.repeat(count);\n      },\n    },\n    capitalize: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"text.capitalize\", \"text\", ctx.loc);\n        const chars = Array.from(text);\n        if (chars.length === 0) return \"\";\n        return chars[0].toUpperCase() + chars.slice(1).join(\"\");\n      },\n    },\n    pad_start: {\n      params: [\"text\", \"width\", \"fill\"],\n      required: 2,\n      impl: (text, width, fill, ctx) => {\n        need_text(text, \"text.pad_start\", \"text\", ctx.loc);\n        need_whole(width, \"text.pad_start\", \"width\", ctx.loc);\n        if (width < 0 || width > 100000) {\n          fail(\n            \"text.pad_start needs a width from 0 to 100000.\",\n            \"Use a small width, like 8.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (fill === undefined) fill = \" \";\n        need_text(fill, \"text.pad_start\", \"fill\", ctx.loc);\n        if (fill.length === 0) {\n          fail(\n            \"text.pad_start needs a fill that is not empty.\",\n            'Use a fill like \"0\" or \" \", or leave it out.',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.padStart(width, fill);\n      },\n    },\n    pad_end: {\n      params: [\"text\", \"width\", \"fill\"],\n      required: 2,\n      impl: (text, width, fill, ctx) => {\n        need_text(text, \"text.pad_end\", \"text\", ctx.loc);\n        need_whole(width, \"text.pad_end\", \"width\", ctx.loc);\n        if (width < 0 || width > 100000) {\n          fail(\n            \"text.pad_end needs a width from 0 to 100000.\",\n            \"Use a small width, like 8.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (fill === undefined) fill = \" \";\n        need_text(fill, \"text.pad_end\", \"fill\", ctx.loc);\n        if (fill.length === 0) {\n          fail(\n            \"text.pad_end needs a fill that is not empty.\",\n            'Use a fill like \"0\" or \" \", or leave it out.',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.padEnd(width, fill);\n      },\n    },\n    lines: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"text.lines\", \"text\", ctx.loc);\n        return text.split(/\\r?\\n/);\n      },\n    },\n    words: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"text.words\", \"text\", ctx.loc);\n        const clean = text.trim();\n        if (clean.length === 0) return [];\n        return clean.split(/\\s+/);\n      },\n    },\n    last_index_of: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.last_index_of\", \"text\", ctx.loc);\n        need_text(part, \"text.last_index_of\", \"part\", ctx.loc);\n        const index = text.lastIndexOf(part);\n        if (index === -1) return -1;\n        return Array.from(text.slice(0, index)).length;\n      },\n    },\n    reverse: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"text.reverse\", \"text\", ctx.loc);\n        return Array.from(text).reverse().join(\"\");\n      },\n    },\n    count: {\n      params: [\"text\", \"part\"],\n      required: 2,\n      impl: (text, part, ctx) => {\n        need_text(text, \"text.count\", \"text\", ctx.loc);\n        need_text(part, \"text.count\", \"part\", ctx.loc);\n        if (part.length === 0) {\n          fail(\n            \"text.count needs a part that is not empty.\",\n            \"Write the text you want to count, like text.count(name, \\\"a\\\").\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return text.split(part).length - 1;\n      },\n    },\n  };\n\n  // List module -------------------------------------------------------------\n\n  const listDefs = {\n    push: {\n      params: [\"list\", \"value\"],\n      required: 2,\n      impl: (list, value, ctx) => {\n        need_list(list, \"list.push\", \"list\", ctx.loc);\n        list.push(value);\n        return list;\n      },\n    },\n    pop: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.pop\", \"list\", ctx.loc);\n        if (list.length === 0) {\n          fail(\n            \"list.pop cannot use an empty list.\",\n            \"Check that the list has an item before you pop.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return list.pop();\n      },\n    },\n    insert: {\n      params: [\"list\", \"index\", \"value\"],\n      required: 3,\n      impl: (list, index, value, ctx) => {\n        need_list(list, \"list.insert\", \"list\", ctx.loc);\n        need_whole(index, \"list.insert\", \"index\", ctx.loc);\n        check_range_bound(index, list.length, \"list.insert\", ctx.loc);\n        list.splice(index, 0, value);\n        return list;\n      },\n    },\n    remove_at: {\n      params: [\"list\", \"index\"],\n      required: 2,\n      impl: (list, index, ctx) => {\n        need_list(list, \"list.remove_at\", \"list\", ctx.loc);\n        need_whole(index, \"list.remove_at\", \"index\", ctx.loc);\n        if (index < 0 || index >= list.length) {\n          const hint =\n            list.length === 0\n              ? \"This list is empty.\"\n              : `Use an index from 0 to ${list.length - 1}.`;\n          fail(\n            `list.remove_at index ${index} is outside this list of ${list.length} item${list.length === 1 ? \"\" : \"s\"}.`,\n            hint,\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return list.splice(index, 1)[0];\n      },\n    },\n    set: {\n      params: [\"list\", \"index\", \"value\"],\n      required: 3,\n      impl: (list, index, value, ctx) => {\n        need_list(list, \"list.set\", \"list\", ctx.loc);\n        need_whole(index, \"list.set\", \"index\", ctx.loc);\n        if (index < 0 || index >= list.length) {\n          fail(\n            `list.set index ${index} is outside this list of ${list.length} item${list.length === 1 ? \"\" : \"s\"}.`,\n            list.length === 0 ? \"This list is empty.\" : `Use an index from 0 to ${list.length - 1}.`,\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        list[index] = value;\n        return list;\n      },\n    },\n    slice: {\n      params: [\"list\", \"start\", \"end\"],\n      required: 2,\n      impl: (list, start, end, ctx) => {\n        need_list(list, \"list.slice\", \"list\", ctx.loc);\n        need_whole(start, \"list.slice\", \"start\", ctx.loc);\n        if (end === undefined) end = list.length;\n        need_whole(end, \"list.slice\", \"end\", ctx.loc);\n        check_range_bound(start, list.length, \"list.slice start\", ctx.loc);\n        check_range_bound(end, list.length, \"list.slice end\", ctx.loc);\n        if (start > end) {\n          fail(\n            \"list.slice needs a start that is not after the end.\",\n            \"Use a start from 0 to the end value.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return list.slice(start, end);\n      },\n    },\n    concat: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (first, second, ctx) => {\n        need_list(first, \"list.concat\", \"first\", ctx.loc);\n        need_list(second, \"list.concat\", \"second\", ctx.loc);\n        return first.concat(second);\n      },\n    },\n    index_of: {\n      params: [\"list\", \"value\"],\n      required: 2,\n      impl: (list, value, ctx) => {\n        need_list(list, \"list.index_of\", \"list\", ctx.loc);\n        for (let i = 0; i < list.length; i += 1) {\n          if (deep_equal(list[i], value, new Map())) return i;\n        }\n        return -1;\n      },\n    },\n    contains: {\n      params: [\"list\", \"value\"],\n      required: 2,\n      impl: (list, value, ctx) => {\n        need_list(list, \"list.contains\", \"list\", ctx.loc);\n        return list.some((item) => deep_equal(item, value, new Map()));\n      },\n    },\n    sorted: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.sorted\", \"list\", ctx.loc);\n        const copy = list.slice();\n        if (copy.length < 2) return copy;\n        if (copy.every((item) => typeof item === \"number\")) {\n          return copy.sort((a, b) => a - b);\n        }\n        if (copy.every((item) => typeof item === \"string\")) {\n          return copy.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));\n        }\n        fail(\n          \"list.sorted needs a list of only numbers or only texts.\",\n          \"Use a list where all items have the same type, or write a loop to sort it.\",\n          ctx.loc,\n          \"type\",\n        );\n      },\n    },\n    reversed: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.reversed\", \"list\", ctx.loc);\n        return list.slice().reverse();\n      },\n    },\n    map: {\n      params: [\"list\", \"function\"],\n      required: 2,\n      impl: async (list, callback, ctx) => {\n        need_list(list, \"list.map\", \"list\", ctx.loc);\n        need_function(callback, \"list.map\", \"function\", ctx.loc);\n        const out = [];\n        for (const item of list) {\n          out.push(await call(callback, [item], null, ctx.loc, ctx.depth));\n        }\n        return out;\n      },\n    },\n    filter: {\n      params: [\"list\", \"function\"],\n      required: 2,\n      impl: async (list, callback, ctx) => {\n        need_list(list, \"list.filter\", \"list\", ctx.loc);\n        need_function(callback, \"list.filter\", \"function\", ctx.loc);\n        const out = [];\n        for (const item of list) {\n          const keep = await call(callback, [item], null, ctx.loc, ctx.depth);\n          if (typeof keep !== \"boolean\") {\n            fail(\n              `The filter function must return true or false, but it returned ${describe(keep)}.`,\n              \"End the filter function with a true or false value, like item > 3.\",\n              ctx.loc,\n              \"type\",\n            );\n          }\n          if (keep) out.push(item);\n        }\n        return out;\n      },\n    },\n    reduce: {\n      params: [\"list\", \"initial\", \"function\"],\n      required: 3,\n      impl: async (list, initial, callback, ctx) => {\n        need_list(list, \"list.reduce\", \"list\", ctx.loc);\n        need_function(callback, \"list.reduce\", \"function\", ctx.loc);\n        let carry = initial;\n        for (const item of list) {\n          carry = await call(callback, [carry, item], null, ctx.loc, ctx.depth);\n        }\n        return carry;\n      },\n    },\n    first: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.first\", \"list\", ctx.loc);\n        return list.length === 0 ? null : list[0];\n      },\n    },\n    last: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.last\", \"list\", ctx.loc);\n        return list.length === 0 ? null : list[list.length - 1];\n      },\n    },\n    sum: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.sum\", \"list\", ctx.loc);\n        let total = 0;\n        for (let i = 0; i < list.length; i += 1) {\n          const item = list[i];\n          if (typeof item !== \"number\" || !Number.isFinite(item)) {\n            fail(\n              `list.sum needs a list of numbers, but item ${i} is ${describe(item)}.`,\n              \"Use a list with numbers only, or convert the items with number().\",\n              ctx.loc,\n              \"type\",\n            );\n          }\n          total += item;\n        }\n        return check_finite(total, ctx.loc);\n      },\n    },\n    unique: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.unique\", \"list\", ctx.loc);\n        const out = [];\n        for (const item of list) {\n          if (!out.some((seen) => deep_equal(seen, item, new Map()))) out.push(item);\n        }\n        return out;\n      },\n    },\n    clear: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.clear\", \"list\", ctx.loc);\n        list.length = 0;\n        return list;\n      },\n    },\n    flatten: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"list.flatten\", \"list\", ctx.loc);\n        const out = [];\n        for (let i = 0; i < list.length; i += 1) {\n          const item = list[i];\n          if (!Array.isArray(item)) {\n            fail(\n              `list.flatten needs each item to be a list, but item ${i} is ${describe(item)}.`,\n              \"Use a list of lists, like [[1, 2], [3]].\",\n              ctx.loc,\n              \"type\",\n            );\n          }\n          for (const inner of item) out.push(inner);\n        }\n        return out;\n      },\n    },\n  };\n\n  // Map module --------------------------------------------------------------\n\n  const mapDefs = {\n    keys: {\n      params: [\"map\"],\n      required: 1,\n      impl: (map, ctx) => {\n        need_map(map, \"map.keys\", \"map\", ctx.loc);\n        return Object.keys(map);\n      },\n    },\n    values: {\n      params: [\"map\"],\n      required: 1,\n      impl: (map, ctx) => {\n        need_map(map, \"map.values\", \"map\", ctx.loc);\n        return Object.keys(map).map((key) => map[key]);\n      },\n    },\n    entries: {\n      params: [\"map\"],\n      required: 1,\n      impl: (map, ctx) => {\n        need_map(map, \"map.entries\", \"map\", ctx.loc);\n        return Object.keys(map).map((key) => {\n          const entry = make_map();\n          entry.key = key;\n          entry.value = map[key];\n          return entry;\n        });\n      },\n    },\n    get: {\n      params: [\"map\", \"key\", \"default\"],\n      required: 2,\n      impl: (map, key, fallback, ctx) => {\n        need_map(map, \"map.get\", \"map\", ctx.loc);\n        need_text(key, \"map.get\", \"key\", ctx.loc);\n        if (fallback === undefined) fallback = null;\n        return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;\n      },\n    },\n    has: {\n      params: [\"map\", \"key\"],\n      required: 2,\n      impl: (map, key, ctx) => {\n        need_map(map, \"map.has\", \"map\", ctx.loc);\n        need_text(key, \"map.has\", \"key\", ctx.loc);\n        return Object.prototype.hasOwnProperty.call(map, key);\n      },\n    },\n    set: {\n      params: [\"map\", \"key\", \"value\"],\n      required: 3,\n      impl: (map, key, value, ctx) => {\n        need_map(map, \"map.set\", \"map\", ctx.loc);\n        need_text(key, \"map.set\", \"key\", ctx.loc);\n        if (Object.isFrozen(map)) {\n          fail(\"This map cannot be changed.\", \"Make a new map with let instead.\", ctx.loc, \"runtime\");\n        }\n        map[key] = value;\n        return map;\n      },\n    },\n    remove: {\n      params: [\"map\", \"key\"],\n      required: 2,\n      impl: (map, key, ctx) => {\n        need_map(map, \"map.remove\", \"map\", ctx.loc);\n        need_text(key, \"map.remove\", \"key\", ctx.loc);\n        if (Object.isFrozen(map)) {\n          fail(\"This map cannot be changed.\", \"Make a new map with let instead.\", ctx.loc, \"runtime\");\n        }\n        delete map[key];\n        return map;\n      },\n    },\n    merged: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (first, second, ctx) => {\n        need_map(first, \"map.merged\", \"first\", ctx.loc);\n        need_map(second, \"map.merged\", \"second\", ctx.loc);\n        const out = make_map();\n        for (const key of Object.keys(first)) out[key] = first[key];\n        for (const key of Object.keys(second)) out[key] = second[key];\n        return out;\n      },\n    },\n    copy: {\n      params: [\"map\"],\n      required: 1,\n      impl: (map, ctx) => {\n        need_map(map, \"map.copy\", \"map\", ctx.loc);\n        const out = make_map();\n        for (const key of Object.keys(map)) out[key] = map[key];\n        return out;\n      },\n    },\n    clear: {\n      params: [\"map\"],\n      required: 1,\n      impl: (map, ctx) => {\n        need_map(map, \"map.clear\", \"map\", ctx.loc);\n        if (Object.isFrozen(map)) {\n          fail(\"This map cannot be changed.\", \"Make a new map with let instead.\", ctx.loc, \"runtime\");\n        }\n        for (const key of Object.keys(map)) delete map[key];\n        return map;\n      },\n    },\n    from_entries: {\n      params: [\"entries\"],\n      required: 1,\n      impl: (entries, ctx) => {\n        need_list(entries, \"map.from_entries\", \"entries\", ctx.loc);\n        const out = make_map();\n        for (let i = 0; i < entries.length; i += 1) {\n          const entry = entries[i];\n          if (!is_map(entry) || typeof entry.key !== \"string\") {\n            fail(\n              `map.from_entries needs each item to be a map with a text key, but item ${i} is not one.`,\n              'Use maps like {key: \"name\", value: \"Mina\"}, as map.entries returns.',\n              ctx.loc,\n              \"type\",\n            );\n          }\n          if (Object.prototype.hasOwnProperty.call(out, entry.key)) {\n            fail(\n              `map.from_entries found the key '${entry.key}' two times.`,\n              \"Use each key one time in the entries list.\",\n              ctx.loc,\n              \"runtime\",\n            );\n          }\n          out[entry.key] = entry.value === undefined ? null : entry.value;\n        }\n        return out;\n      },\n    },\n  };\n\n  // Math module -------------------------------------------------------------\n\n  function math_number(value, name, ctx) {\n    return need_number(value, `math.${name}`, \"value\", ctx.loc);\n  }\n\n  function math_result(value, name, ctx) {\n    if (!Number.isFinite(value)) {\n      fail(\n        `math.${name} does not give a real number for these values.`,\n        \"Check that the input is in the right range.\",\n        ctx.loc,\n        \"math\",\n      );\n    }\n    return Object.is(value, -0) ? 0 : value;\n  }\n\n  const mathDefs = {\n    abs: { params: [\"value\"], required: 1, impl: (v, ctx) => Math.abs(math_number(v, \"abs\", ctx)) },\n    floor: { params: [\"value\"], required: 1, impl: (v, ctx) => Math.floor(math_number(v, \"floor\", ctx)) },\n    ceil: { params: [\"value\"], required: 1, impl: (v, ctx) => Math.ceil(math_number(v, \"ceil\", ctx)) },\n    round: { params: [\"value\"], required: 1, impl: (v, ctx) => Math.round(math_number(v, \"round\", ctx)) },\n    min: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (a, b, ctx) => {\n        need_number(a, \"math.min\", \"first\", ctx.loc);\n        need_number(b, \"math.min\", \"second\", ctx.loc);\n        return Math.min(a, b);\n      },\n    },\n    max: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (a, b, ctx) => {\n        need_number(a, \"math.max\", \"first\", ctx.loc);\n        need_number(b, \"math.max\", \"second\", ctx.loc);\n        return Math.max(a, b);\n      },\n    },\n    sqrt: {\n      params: [\"value\"],\n      required: 1,\n      impl: (v, ctx) => {\n        const n = math_number(v, \"sqrt\", ctx);\n        if (n < 0) {\n          fail(\n            \"math.sqrt needs a number 0 or larger.\",\n            \"Use a number that is not negative.\",\n            ctx.loc,\n            \"math\",\n          );\n        }\n        return math_result(Math.sqrt(n), \"sqrt\", ctx);\n      },\n    },\n    power: {\n      params: [\"base\", \"exponent\"],\n      required: 2,\n      impl: (base, exponent, ctx) => {\n        need_number(base, \"math.power\", \"base\", ctx.loc);\n        need_number(exponent, \"math.power\", \"exponent\", ctx.loc);\n        return math_result(Math.pow(base, exponent), \"power\", ctx);\n      },\n    },\n    sin: { params: [\"value\"], required: 1, impl: (v, ctx) => math_result(Math.sin(math_number(v, \"sin\", ctx)), \"sin\", ctx) },\n    cos: { params: [\"value\"], required: 1, impl: (v, ctx) => math_result(Math.cos(math_number(v, \"cos\", ctx)), \"cos\", ctx) },\n    tan: { params: [\"value\"], required: 1, impl: (v, ctx) => math_result(Math.tan(math_number(v, \"tan\", ctx)), \"tan\", ctx) },\n  };\n\n  // Random module -----------------------------------------------------------\n\n  let randomState = null;\n  function next_random() {\n    if (randomState === null) return Math.random();\n    randomState = (randomState + 0x6d2b79f5) >>> 0;\n    let t = randomState;\n    t = Math.imul(t ^ (t >>> 15), t | 1);\n    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);\n    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;\n  }\n\n  const randomDefs = {\n    seed: {\n      params: [\"value\"],\n      required: 1,\n      impl: (value, ctx) => {\n        need_whole(value, \"random.seed\", \"value\", ctx.loc);\n        randomState = value >>> 0;\n        return null;\n      },\n    },\n    number: {\n      params: [],\n      required: 0,\n      impl: (_ctx) => next_random(),\n    },\n    integer: {\n      params: [\"minimum\", \"maximum\"],\n      required: 2,\n      impl: (minimum, maximum, ctx) => {\n        need_whole(minimum, \"random.integer\", \"minimum\", ctx.loc);\n        need_whole(maximum, \"random.integer\", \"maximum\", ctx.loc);\n        if (minimum > maximum) {\n          fail(\n            \"random.integer needs a minimum that is not larger than the maximum.\",\n            \"Put the smaller number first, like random.integer(1, 6).\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (maximum - minimum > 4294967295) {\n          fail(\n            \"That range is too large for random.integer.\",\n            \"Use a smaller range.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return Math.floor(next_random() * (maximum - minimum + 1)) + minimum;\n      },\n    },\n    pick: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"random.pick\", \"list\", ctx.loc);\n        if (list.length === 0) {\n          fail(\n            \"random.pick cannot use an empty list.\",\n            \"Add at least one item to the list before you pick.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return list[Math.floor(next_random() * list.length)];\n      },\n    },\n    shuffle: {\n      params: [\"list\"],\n      required: 1,\n      impl: (list, ctx) => {\n        need_list(list, \"random.shuffle\", \"list\", ctx.loc);\n        const copy = list.slice();\n        for (let i = copy.length - 1; i > 0; i -= 1) {\n          const j = Math.floor(next_random() * (i + 1));\n          const tmp = copy[i];\n          copy[i] = copy[j];\n          copy[j] = tmp;\n        }\n        return copy;\n      },\n    },\n  };\n\n  // Time module -------------------------------------------------------------\n\n  const timeDefs = {\n    now_ms: {\n      params: [],\n      required: 0,\n      impl: () => Date.now(),\n    },\n    sleep: {\n      params: [\"milliseconds\"],\n      required: 1,\n      impl: async (milliseconds, ctx) => {\n        need_number(milliseconds, \"time.sleep\", \"milliseconds\", ctx.loc);\n        if (milliseconds < 0) {\n          fail(\n            \"time.sleep needs a number of milliseconds that is 0 or more.\",\n            \"Use 0 or a larger number.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        await new Promise((resolve) => setTimeout(resolve, milliseconds));\n        return null;\n      },\n    },\n    iso: {\n      params: [\"milliseconds\"],\n      required: 1,\n      impl: (milliseconds, ctx) => {\n        need_number(milliseconds, \"time.iso\", \"milliseconds\", ctx.loc);\n        const date = new Date(milliseconds);\n        if (Number.isNaN(date.getTime())) {\n          fail(\n            \"time.iso cannot read that time value.\",\n            \"Pass a time from time.now_ms(), or a normal millisecond value.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return date.toISOString();\n      },\n    },\n  };\n\n  // Date module -------------------------------------------------------------\n\n  const DAY_MS = 86400000;\n\n  function date_map(ms) {\n    const d = new Date(ms);\n    const map = make_map();\n    map.year = d.getUTCFullYear();\n    map.month = d.getUTCMonth() + 1;\n    map.day = d.getUTCDate();\n    map.hour = d.getUTCHours();\n    map.minute = d.getUTCMinutes();\n    map.second = d.getUTCSeconds();\n    map.millisecond = d.getUTCMilliseconds();\n    return map;\n  }\n\n  function date_build(year, month, day, hour, minute, second, millisecond, ctx, fnName) {\n    const fields = [\n      [\"year\", year, 1000, 9999],\n      [\"month\", month, 1, 12],\n      [\"day\", day, 1, 31],\n      [\"hour\", hour, 0, 23],\n      [\"minute\", minute, 0, 59],\n      [\"second\", second, 0, 59],\n      [\"millisecond\", millisecond, 0, 999],\n    ];\n    for (const [name, value, low, high] of fields) {\n      need_whole(value, fnName, name, ctx.loc);\n      if (value < low || value > high) {\n        fail(\n          `${fnName} needs a ${name} from ${low} to ${high}, but it got ${value}.`,\n          `Use a ${name} from ${low} to ${high}.`,\n          ctx.loc,\n          \"runtime\",\n        );\n      }\n    }\n    const d = new Date(0);\n    d.setUTCFullYear(year, month - 1, day);\n    d.setUTCHours(hour, minute, second, millisecond);\n    if (\n      d.getUTCFullYear() !== year ||\n      d.getUTCMonth() + 1 !== month ||\n      d.getUTCDate() !== day\n    ) {\n      fail(\n        `${fnName} cannot make ${year}-${month}-${day}, because that day is not on the calendar.`,\n        \"Check the month and the day. For example, February has 28 or 29 days.\",\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    return d.getTime();\n  }\n\n  function date_ms(value, fnName, paramName, ctx) {\n    if (\n      !is_map(value) ||\n      typeof value.year !== \"number\" ||\n      typeof value.month !== \"number\" ||\n      typeof value.day !== \"number\"\n    ) {\n      fail(\n        `${fnName} needs a date for '${paramName}', but it got ${describe(value)}.`,\n        \"Make a date with date.now(), date.parse(text), or date.make(year, month, day).\",\n        ctx.loc,\n        \"type\",\n      );\n    }\n    return date_build(\n      value.year,\n      value.month,\n      value.day,\n      value.hour === undefined ? 0 : value.hour,\n      value.minute === undefined ? 0 : value.minute,\n      value.second === undefined ? 0 : value.second,\n      value.millisecond === undefined ? 0 : value.millisecond,\n      ctx,\n      fnName,\n    );\n  }\n\n  function date_result(ms, ctx, fnName) {\n    const d = new Date(ms);\n    if (!Number.isFinite(ms) || Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1000 || d.getUTCFullYear() > 9999) {\n      fail(\n        `${fnName} went outside the years 1000 to 9999.`,\n        \"Use a smaller change, or a date closer to today.\",\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    return date_map(ms);\n  }\n\n  const dateDefs = {\n    now: {\n      params: [],\n      required: 0,\n      impl: () => date_map(Date.now()),\n    },\n    make: {\n      params: [\"year\", \"month\", \"day\", \"hour\", \"minute\", \"second\"],\n      required: 3,\n      impl: (year, month, day, hour, minute, second, ctx) => {\n        if (hour === undefined) hour = 0;\n        if (minute === undefined) minute = 0;\n        if (second === undefined) second = 0;\n        return date_map(date_build(year, month, day, hour, minute, second, 0, ctx, \"date.make\"));\n      },\n    },\n    parse: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"date.parse\", \"text\", ctx.loc);\n        const trimmed = text.trim();\n        const match = /^(\\d{4})-(\\d{2})-(\\d{2})(?:[T ](\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,3}))?)?)?Z?$/i.exec(trimmed);\n        if (!match) {\n          fail(\n            `date.parse cannot read '${text}'.`,\n            'Use a date like \"2027-01-02\" or \"2027-01-02 15:30\".',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        const ms = match[7] ? Number(match[7].padEnd(3, \"0\")) : 0;\n        return date_map(\n          date_build(\n            Number(match[1]),\n            Number(match[2]),\n            Number(match[3]),\n            match[4] === undefined ? 0 : Number(match[4]),\n            match[5] === undefined ? 0 : Number(match[5]),\n            match[6] === undefined ? 0 : Number(match[6]),\n            ms,\n            ctx,\n            \"date.parse\",\n          ),\n        );\n      },\n    },\n    format: {\n      params: [\"when\", \"pattern\"],\n      required: 1,\n      impl: (when, pattern, ctx) => {\n        const ms = date_ms(when, \"date.format\", \"when\", ctx);\n        if (pattern === undefined) pattern = \"YYYY-MM-DD HH:mm:ss\";\n        need_text(pattern, \"date.format\", \"pattern\", ctx.loc);\n        const d = new Date(ms);\n        const pad2 = (n) => String(n).padStart(2, \"0\");\n        const pad3 = (n) => String(n).padStart(3, \"0\");\n        return pattern.replace(/YYYY|YY|MM|DD|HH|mm|ss|SSS/g, (token) => {\n          if (token === \"YYYY\") return String(d.getUTCFullYear()).padStart(4, \"0\");\n          if (token === \"YY\") return pad2(d.getUTCFullYear() % 100);\n          if (token === \"MM\") return pad2(d.getUTCMonth() + 1);\n          if (token === \"DD\") return pad2(d.getUTCDate());\n          if (token === \"HH\") return pad2(d.getUTCHours());\n          if (token === \"mm\") return pad2(d.getUTCMinutes());\n          if (token === \"ss\") return pad2(d.getUTCSeconds());\n          return pad3(d.getUTCMilliseconds());\n        });\n      },\n    },\n    add_days: {\n      params: [\"when\", \"days\"],\n      required: 2,\n      impl: (when, days, ctx) => {\n        const ms = date_ms(when, \"date.add_days\", \"when\", ctx);\n        need_number(days, \"date.add_days\", \"days\", ctx.loc);\n        return date_result(ms + days * DAY_MS, ctx, \"date.add_days\");\n      },\n    },\n    days_between: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (first, second, ctx) => {\n        const a = date_ms(first, \"date.days_between\", \"first\", ctx);\n        const b = date_ms(second, \"date.days_between\", \"second\", ctx);\n        return Math.trunc((b - a) / DAY_MS);\n      },\n    },\n    compare: {\n      params: [\"first\", \"second\"],\n      required: 2,\n      impl: (first, second, ctx) => {\n        const a = date_ms(first, \"date.compare\", \"first\", ctx);\n        const b = date_ms(second, \"date.compare\", \"second\", ctx);\n        return a < b ? -1 : a > b ? 1 : 0;\n      },\n    },\n  };\n\n  // Regex module ------------------------------------------------------------\n\n  function regex_flags(flags, ctx, fnName, wantGlobal) {\n    if (flags === undefined) flags = \"\";\n    need_text(flags, fnName, \"flags\", ctx.loc);\n    if (!/^[imsuy]*$/.test(flags) || new Set(flags).size !== flags.length) {\n      fail(\n        `${fnName} does not know the flags '${flags}'.`,\n        'Use flags like \"i\" for any case, \"m\" for line mode, or leave flags out.',\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    if (wantGlobal) {\n      if (!flags.includes(\"g\")) flags += \"g\";\n    } else {\n      flags = flags.replace(/g/g, \"\");\n    }\n    return flags;\n  }\n\n  function regex_make(pattern, flags, ctx, fnName) {\n    need_text(pattern, fnName, \"pattern\", ctx.loc);\n    try {\n      return new RegExp(pattern, flags);\n    } catch (_err) {\n      fail(\n        `${fnName} cannot use the pattern '${pattern}'.`,\n        \"Check the pattern. Use regex.escape(text) to put normal text in a pattern.\",\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n  }\n\n  const regexDefs = {\n    test: {\n      params: [\"text\", \"pattern\", \"flags\"],\n      required: 2,\n      impl: (text, pattern, flags, ctx) => {\n        need_text(text, \"regex.test\", \"text\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.test\", false), ctx, \"regex.test\");\n        return re.test(text);\n      },\n    },\n    find: {\n      params: [\"text\", \"pattern\", \"flags\"],\n      required: 2,\n      impl: (text, pattern, flags, ctx) => {\n        need_text(text, \"regex.find\", \"text\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.find\", false), ctx, \"regex.find\");\n        const match = re.exec(text);\n        return match ? match[0] : null;\n      },\n    },\n    find_all: {\n      params: [\"text\", \"pattern\", \"flags\"],\n      required: 2,\n      impl: (text, pattern, flags, ctx) => {\n        need_text(text, \"regex.find_all\", \"text\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.find_all\", true), ctx, \"regex.find_all\");\n        return Array.from(text.matchAll(re), (match) => match[0]);\n      },\n    },\n    groups: {\n      params: [\"text\", \"pattern\", \"flags\"],\n      required: 2,\n      impl: (text, pattern, flags, ctx) => {\n        need_text(text, \"regex.groups\", \"text\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.groups\", false), ctx, \"regex.groups\");\n        const match = re.exec(text);\n        if (!match) return null;\n        return match.slice(1).map((value) => (value === undefined ? null : value));\n      },\n    },\n    replace: {\n      params: [\"text\", \"pattern\", \"replacement\", \"flags\"],\n      required: 3,\n      impl: (text, pattern, replacement, flags, ctx) => {\n        need_text(text, \"regex.replace\", \"text\", ctx.loc);\n        need_text(replacement, \"regex.replace\", \"replacement\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.replace\", true), ctx, \"regex.replace\");\n        return text.replace(re, replacement);\n      },\n    },\n    split: {\n      params: [\"text\", \"pattern\", \"flags\"],\n      required: 2,\n      impl: (text, pattern, flags, ctx) => {\n        need_text(text, \"regex.split\", \"text\", ctx.loc);\n        const re = regex_make(pattern, regex_flags(flags, ctx, \"regex.split\", false), ctx, \"regex.split\");\n        return text.split(re);\n      },\n    },\n    escape: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"regex.escape\", \"text\", ctx.loc);\n        return text.replace(/[.*+?^${}()|[\\]\\\\]/g, \"\\\\$&\");\n      },\n    },\n  };\n\n  // JSON tools --------------------------------------------------------------\n\n  function from_plain(value, seen, loc, what) {\n    if (value === null || typeof value === \"string\" || typeof value === \"boolean\") {\n      return value;\n    }\n    if (typeof value === \"number\") {\n      if (!Number.isFinite(value)) {\n        fail(`${what} needs normal numbers.`, \"Use finite numbers only.\", loc, \"type\");\n      }\n      return value;\n    }\n    if (Array.isArray(value)) {\n      if (seen.has(value)) {\n        fail(`${what} cannot contain itself.`, \"Remove the loop from the value.\", loc, \"type\");\n      }\n      seen.add(value);\n      const out = value.map((item) => from_plain(item, seen, loc, what));\n      seen.delete(value);\n      return out;\n    }\n    if (typeof value === \"object\" && Object.getPrototypeOf(value) === Object.prototype) {\n      if (seen.has(value)) {\n        fail(`${what} cannot contain itself.`, \"Remove the loop from the value.\", loc, \"type\");\n      }\n      seen.add(value);\n      const out = make_map();\n      for (const key of Object.keys(value)) {\n        out[key] = from_plain(value[key], seen, loc, what);\n      }\n      seen.delete(value);\n      return out;\n    }\n    fail(\n      `${what} needs text, numbers, true or false, null, lists, or maps.`,\n      \"Remove values that cannot be stored as JSON, like functions.\",\n      loc,\n      \"type\",\n    );\n  }\n\n  function to_plain(value, loc, seen) {\n    if (value === null || typeof value === \"string\" || typeof value === \"boolean\") {\n      return value;\n    }\n    if (typeof value === \"number\") {\n      if (!Number.isFinite(value)) {\n        fail(\"This number cannot be written as JSON.\", \"Use finite numbers only.\", loc, \"type\");\n      }\n      return value;\n    }\n    if (Array.isArray(value)) {\n      if (seen.has(value)) {\n        fail(\n          \"This value contains itself, so it cannot be written as JSON.\",\n          \"Remove the loop from the value before you write it.\",\n          loc,\n          \"runtime\",\n        );\n      }\n      seen.add(value);\n      const out = value.map((item) => to_plain(item, loc, seen));\n      seen.delete(value);\n      return out;\n    }\n    if (is_map(value)) {\n      if (seen.has(value)) {\n        fail(\n          \"This value contains itself, so it cannot be written as JSON.\",\n          \"Remove the loop from the value before you write it.\",\n          loc,\n          \"runtime\",\n        );\n      }\n      seen.add(value);\n      const out = {};\n      for (const key of Object.keys(value)) {\n        out[key] = to_plain(value[key], loc, seen);\n      }\n      seen.delete(value);\n      return out;\n    }\n    fail(\n      `This ${describe(value)} value cannot be written as JSON.`,\n      \"Use text, numbers, true or false, null, lists, or maps.\",\n      loc,\n      \"type\",\n    );\n  }\n\n  function parse_json_text(text, loc, context) {\n    try {\n      return from_plain(JSON.parse(text), new Set(), loc, \"JSON\");\n    } catch (err) {\n      if (err && err.isBossError) throw err;\n      const where = context ? `The answer from '${context}' is not valid JSON.` : \"This text is not valid JSON.\";\n      fail(\n        where,\n        \"Check quotes, commas, and brackets. JSON text must use double quotes for keys and text.\",\n        loc,\n        \"runtime\",\n      );\n    }\n  }\n\n  const jsonDefs = {\n    parse: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_text(text, \"json.parse\", \"text\", ctx.loc);\n        return parse_json_text(text, ctx.loc, null);\n      },\n    },\n    stringify: {\n      params: [\"value\", \"pretty\"],\n      required: 1,\n      impl: (value, pretty, ctx) => {\n        if (pretty === undefined) pretty = false;\n        need_bool_value(pretty, \"json.stringify\", \"pretty\", ctx.loc);\n        const plain = to_plain(value, ctx.loc, new Set());\n        return JSON.stringify(plain, null, pretty ? 2 : 0);\n      },\n    },\n  };\n\n  // Page module -------------------------------------------------------------\n\n  function need_page(loc, what) {\n    if (!is_browser()) {\n      const name = what || \"page\";\n      fail(\n        `${name} only works in a browser.`,\n        `Build a ${name} with boss build file.boss --html, then open the HTML file in a browser.`,\n        loc,\n        \"runtime\",\n      );\n    }\n  }\n\n  function page_el(value, fnName, paramName, loc) {\n    if (!(value instanceof PageElement)) {\n      fail(\n        `${fnName} needs a page element for '${paramName}', but it got ${describe(value)}.`,\n        \"Use a value from page.body(), page.by_id(), page.create(), or page.query().\",\n        loc,\n        \"type\",\n      );\n    }\n    return value.el;\n  }\n\n  function page_handler(handler, fnName, loc) {\n    if (typeof handler !== \"function\" || !handler.__boss) {\n      fail(\n        `${fnName} needs a function for 'handler', but it got ${describe(handler)}.`,\n        \"Write function(event) ... end, or pass a function name.\",\n        loc,\n        \"type\",\n      );\n    }\n    if (handler.__params.length > 1) {\n      fail(\n        `The handler for ${fnName} can take zero or one parameter, but it takes ${handler.__params.length}.`,\n        \"Use function() ... end, or function(event) ... end.\",\n        loc,\n        \"call\",\n      );\n    }\n    return handler;\n  }\n\n  function page_event_map(event, el) {\n    const map = make_map();\n    map.target = new PageElement(el);\n    map.value = el && typeof el.value === \"string\" ? el.value : \"\";\n    map.key = event && typeof event.key === \"string\" ? event.key : \"\";\n    map.x = event && typeof event.clientX === \"number\" ? event.clientX : 0;\n    map.y = event && typeof event.clientY === \"number\" ? event.clientY : 0;\n    return map;\n  }\n\n  function page_listen(fnName, node, handler, eventName, prevent, ctx) {\n    need_page(ctx.loc);\n    const el = page_el(node, fnName, \"element\", ctx.loc);\n    const fnValue = page_handler(handler, fnName, ctx.loc);\n    el.addEventListener(eventName, (event) => {\n      if (prevent) event.preventDefault();\n      const args = fnValue.__params.length === 0 ? [] : [page_event_map(event, el)];\n      call(fnValue, args, null, ctx.loc, 0).catch((err) => report_error(err));\n    });\n    return null;\n  }\n\n  const pageDefs = {\n    body: {\n      params: [],\n      required: 0,\n      impl: (ctx) => {\n        need_page(ctx.loc);\n        return new PageElement(document.body);\n      },\n    },\n    by_id: {\n      params: [\"id\"],\n      required: 1,\n      impl: (id, ctx) => {\n        need_page(ctx.loc);\n        need_text(id, \"page.by_id\", \"id\", ctx.loc);\n        const el = document.getElementById(id);\n        if (!el) {\n          fail(\n            `No page element has the id '${id}'.`,\n            \"Check the id in the HTML. It must match exactly.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return new PageElement(el);\n      },\n    },\n    query: {\n      params: [\"selector\"],\n      required: 1,\n      impl: (selector, ctx) => {\n        need_page(ctx.loc);\n        need_text(selector, \"page.query\", \"selector\", ctx.loc);\n        let el;\n        try {\n          el = document.querySelector(selector);\n        } catch (_err) {\n          fail(\n            `'${selector}' is not a valid page selector.`,\n            'Use a simple selector like \"button\" or \"#app\".',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (!el) {\n          fail(\n            `No page element matches '${selector}'.`,\n            \"Check the selector and the HTML on the page.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return new PageElement(el);\n      },\n    },\n    query_all: {\n      params: [\"selector\"],\n      required: 1,\n      impl: (selector, ctx) => {\n        need_page(ctx.loc);\n        need_text(selector, \"page.query_all\", \"selector\", ctx.loc);\n        let list;\n        try {\n          list = document.querySelectorAll(selector);\n        } catch (_err) {\n          fail(\n            `'${selector}' is not a valid page selector.`,\n            'Use a simple selector like \"button\" or \"#app\".',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return Array.from(list).map((el) => new PageElement(el));\n      },\n    },\n    create: {\n      params: [\"tag\"],\n      required: 1,\n      impl: (tag, ctx) => {\n        need_page(ctx.loc);\n        need_text(tag, \"page.create\", \"tag\", ctx.loc);\n        if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(tag)) {\n          fail(\n            `page.create does not know the HTML tag '${tag}'.`,\n            'Use a tag name like \"div\", \"button\", \"p\", or \"li\".',\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return new PageElement(document.createElement(tag));\n      },\n    },\n    clear: {\n      params: [\"element\"],\n      required: 1,\n      impl: (node, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.clear\", \"element\", ctx.loc);\n        el.replaceChildren();\n        return node;\n      },\n    },\n    append: {\n      params: [\"parent\", \"child\"],\n      required: 2,\n      impl: (parent, child, ctx) => {\n        need_page(ctx.loc);\n        const parentEl = page_el(parent, \"page.append\", \"parent\", ctx.loc);\n        const childEl = page_el(child, \"page.append\", \"child\", ctx.loc);\n        parentEl.appendChild(childEl);\n        return parent;\n      },\n    },\n    remove: {\n      params: [\"element\"],\n      required: 1,\n      impl: (node, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.remove\", \"element\", ctx.loc);\n        if (el.parentNode) el.parentNode.removeChild(el);\n        return null;\n      },\n    },\n    set_text: {\n      params: [\"element\", \"text\"],\n      required: 2,\n      impl: (node, text, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.set_text\", \"element\", ctx.loc);\n        if (typeof text !== \"string\") {\n          fail(\n            `page.set_text needs text, but it got ${describe(text)}.`,\n            \"Make text with text.of(value) or a template, like \\\"Count: {count}\\\".\",\n            ctx.loc,\n            \"type\",\n          );\n        }\n        el.textContent = text;\n        return null;\n      },\n    },\n    value: {\n      params: [\"element\"],\n      required: 1,\n      impl: (node, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.value\", \"element\", ctx.loc);\n        if (typeof el.value !== \"string\") {\n          fail(\n            \"page.value only works on input, textarea, and select elements.\",\n            \"Pass an input box, text area, or select box.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return el.value;\n      },\n    },\n    set_value: {\n      params: [\"element\", \"text\"],\n      required: 2,\n      impl: (node, text, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.set_value\", \"element\", ctx.loc);\n        if (typeof text !== \"string\") {\n          fail(\n            `page.set_value needs text, but it got ${describe(text)}.`,\n            \"Make text with text.of(value) or a template.\",\n            ctx.loc,\n            \"type\",\n          );\n        }\n        if (typeof el.value !== \"string\") {\n          fail(\n            \"page.set_value only works on input, textarea, and select elements.\",\n            \"Pass an input box, text area, or select box.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        el.value = text;\n        return null;\n      },\n    },\n    set_style: {\n      params: [\"element\", \"property\", \"value\"],\n      required: 3,\n      impl: (node, property, value, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.set_style\", \"element\", ctx.loc);\n        need_text(property, \"page.set_style\", \"property\", ctx.loc);\n        need_text(value, \"page.set_style\", \"value\", ctx.loc);\n        el.style.setProperty(property, value);\n        return null;\n      },\n    },\n    add_class: {\n      params: [\"element\", \"name\"],\n      required: 2,\n      impl: (node, name, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.add_class\", \"element\", ctx.loc);\n        need_text(name, \"page.add_class\", \"name\", ctx.loc);\n        try {\n          el.classList.add(name);\n        } catch (_err) {\n          fail(\n            `'${name}' is not a valid class name.`,\n            \"Use a name without spaces, like \\\"done\\\".\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return null;\n      },\n    },\n    remove_class: {\n      params: [\"element\", \"name\"],\n      required: 2,\n      impl: (node, name, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.remove_class\", \"element\", ctx.loc);\n        need_text(name, \"page.remove_class\", \"name\", ctx.loc);\n        el.classList.remove(name);\n        return null;\n      },\n    },\n    on_click: {\n      params: [\"element\", \"handler\"],\n      required: 2,\n      impl: (node, handler, ctx) => page_listen(\"page.on_click\", node, handler, \"click\", false, ctx),\n    },\n    on_input: {\n      params: [\"element\", \"handler\"],\n      required: 2,\n      impl: (node, handler, ctx) => page_listen(\"page.on_input\", node, handler, \"input\", false, ctx),\n    },\n    on_submit: {\n      params: [\"element\", \"handler\"],\n      required: 2,\n      impl: (node, handler, ctx) => page_listen(\"page.on_submit\", node, handler, \"submit\", true, ctx),\n    },\n    set_title: {\n      params: [\"text\"],\n      required: 1,\n      impl: (text, ctx) => {\n        need_page(ctx.loc);\n        need_text(text, \"page.set_title\", \"text\", ctx.loc);\n        document.title = text;\n        return null;\n      },\n    },\n    focus: {\n      params: [\"element\"],\n      required: 1,\n      impl: (node, ctx) => {\n        need_page(ctx.loc);\n        const el = page_el(node, \"page.focus\", \"element\", ctx.loc);\n        el.focus();\n        return null;\n      },\n    },\n  };\n\n  // Game module -------------------------------------------------------------\n\n  function screen_arg(value, fnName, loc) {\n    if (!(value instanceof GameScreen)) {\n      fail(\n        `${fnName} needs a screen from game.open(), but it got ${describe(value)}.`,\n        \"Save the screen in a name, like let screen = game.open(800, 500).\",\n        loc,\n        \"type\",\n      );\n    }\n    return value;\n  }\n\n  function set_color(ctx2d, color, fnName, property, loc) {\n    if (typeof color !== \"string\") {\n      fail(\n        `${fnName} needs text for 'color', but it got ${describe(color)}.`,\n        'Use a CSS color like \"red\" or \"#224466\".',\n        loc,\n        \"type\",\n      );\n    }\n    if (typeof CSS !== \"undefined\" && CSS.supports && !CSS.supports(\"color\", color)) {\n      fail(\n        `${fnName} does not know the color '${color}'.`,\n        'Use a CSS color like \"black\", \"#224466\", or \"rgb(20, 40, 60)\".',\n        loc,\n        \"runtime\",\n      );\n    }\n    ctx2d[property] = color;\n  }\n\n  function game_number(value, fnName, name, loc) {\n    return need_number(value, fnName, name, loc);\n  }\n\n  const gameDefs = {\n    open: {\n      params: [\"width\", \"height\"],\n      required: 2,\n      impl: (width, height, ctx) => {\n        need_page(ctx.loc, \"game\");\n        need_whole(width, \"game.open\", \"width\", ctx.loc);\n        need_whole(height, \"game.open\", \"height\", ctx.loc);\n        if (width <= 0 || height <= 0) {\n          fail(\n            \"game.open needs a width and height larger than 0.\",\n            \"Use whole numbers like game.open(800, 500).\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (width > 10000 || height > 10000) {\n          fail(\n            \"That game size is too large.\",\n            \"Use a width and height up to 10000.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        return new GameScreen(width, height);\n      },\n    },\n    clear: {\n      params: [\"screen\", \"color\"],\n      required: 2,\n      impl: (screen, color, ctx) => {\n        const s = screen_arg(screen, \"game.clear\", ctx.loc);\n        set_color(s.ctx, color, \"game.clear\", \"fillStyle\", ctx.loc);\n        s.ctx.fillRect(0, 0, s.width, s.height);\n        return null;\n      },\n    },\n    rect: {\n      params: [\"screen\", \"x\", \"y\", \"width\", \"height\", \"color\"],\n      required: 6,\n      impl: (screen, x, y, width, height, color, ctx) => {\n        const s = screen_arg(screen, \"game.rect\", ctx.loc);\n        game_number(x, \"game.rect\", \"x\", ctx.loc);\n        game_number(y, \"game.rect\", \"y\", ctx.loc);\n        game_number(width, \"game.rect\", \"width\", ctx.loc);\n        game_number(height, \"game.rect\", \"height\", ctx.loc);\n        set_color(s.ctx, color, \"game.rect\", \"fillStyle\", ctx.loc);\n        s.ctx.fillRect(x, y, width, height);\n        return null;\n      },\n    },\n    circle: {\n      params: [\"screen\", \"x\", \"y\", \"radius\", \"color\"],\n      required: 5,\n      impl: (screen, x, y, radius, color, ctx) => {\n        const s = screen_arg(screen, \"game.circle\", ctx.loc);\n        game_number(x, \"game.circle\", \"x\", ctx.loc);\n        game_number(y, \"game.circle\", \"y\", ctx.loc);\n        game_number(radius, \"game.circle\", \"radius\", ctx.loc);\n        if (radius < 0) {\n          fail(\n            \"game.circle needs a radius that is 0 or more.\",\n            \"Use a positive radius.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        set_color(s.ctx, color, \"game.circle\", \"fillStyle\", ctx.loc);\n        s.ctx.beginPath();\n        s.ctx.arc(x, y, radius, 0, Math.PI * 2);\n        s.ctx.fill();\n        return null;\n      },\n    },\n    line: {\n      params: [\"screen\", \"x1\", \"y1\", \"x2\", \"y2\", \"color\"],\n      required: 6,\n      impl: (screen, x1, y1, x2, y2, color, ctx) => {\n        const s = screen_arg(screen, \"game.line\", ctx.loc);\n        game_number(x1, \"game.line\", \"x1\", ctx.loc);\n        game_number(y1, \"game.line\", \"y1\", ctx.loc);\n        game_number(x2, \"game.line\", \"x2\", ctx.loc);\n        game_number(y2, \"game.line\", \"y2\", ctx.loc);\n        set_color(s.ctx, color, \"game.line\", \"strokeStyle\", ctx.loc);\n        s.ctx.lineWidth = 3;\n        s.ctx.beginPath();\n        s.ctx.moveTo(x1, y1);\n        s.ctx.lineTo(x2, y2);\n        s.ctx.stroke();\n        return null;\n      },\n    },\n    text: {\n      params: [\"screen\", \"text\", \"x\", \"y\", \"color\", \"size\"],\n      required: 5,\n      impl: (screen, text, x, y, color, size, ctx) => {\n        const s = screen_arg(screen, \"game.text\", ctx.loc);\n        if (typeof text !== \"string\") {\n          fail(\n            `game.text needs text, but it got ${describe(text)}.`,\n            \"Make text with text.of(value) or a template.\",\n            ctx.loc,\n            \"type\",\n          );\n        }\n        game_number(x, \"game.text\", \"x\", ctx.loc);\n        game_number(y, \"game.text\", \"y\", ctx.loc);\n        set_color(s.ctx, color, \"game.text\", \"fillStyle\", ctx.loc);\n        if (size === undefined) size = 18;\n        game_number(size, \"game.text\", \"size\", ctx.loc);\n        if (size <= 0) {\n          fail(\"game.text needs a size larger than 0.\", \"Use a size like 20.\", ctx.loc, \"runtime\");\n        }\n        s.ctx.font = `${size}px system-ui, sans-serif`;\n        s.ctx.textBaseline = \"top\";\n        s.ctx.fillText(text, x, y);\n        return null;\n      },\n    },\n    on_frame: {\n      params: [\"screen\", \"handler\"],\n      required: 2,\n      impl: (screen, handler, ctx) => {\n        const s = screen_arg(screen, \"game.on_frame\", ctx.loc);\n        if (typeof handler !== \"function\" || !handler.__boss) {\n          fail(\n            `game.on_frame needs a function, but it got ${describe(handler)}.`,\n            \"Write function(frame) ... end, or pass a function name.\",\n            ctx.loc,\n            \"type\",\n          );\n        }\n        if (handler.__params.length > 1) {\n          fail(\n            `The handler for game.on_frame can take zero or one parameter, but it takes ${handler.__params.length}.`,\n            \"Use function(frame) ... end. The frame map has seconds, dt, width, height, and frame.\",\n            ctx.loc,\n            \"call\",\n          );\n        }\n        s.handler = handler;\n        s.frameLoc = ctx.loc;\n        if (!s.running) {\n          s.running = true;\n          s.lastTime = null;\n          s.raf = requestAnimationFrame(s.loop);\n        }\n        return null;\n      },\n    },\n    key_down: {\n      params: [\"screen\", \"key\"],\n      required: 2,\n      impl: (screen, key, ctx) => {\n        const s = screen_arg(screen, \"game.key_down\", ctx.loc);\n        need_text(key, \"game.key_down\", \"key\", ctx.loc);\n        return s.keys.has(normalize_key(key));\n      },\n    },\n    touch_active: {\n      params: [\"screen\"],\n      required: 1,\n      impl: (screen, ctx) => screen_arg(screen, \"game.touch_active\", ctx.loc).pointerActive,\n    },\n    touch_x: {\n      params: [\"screen\"],\n      required: 1,\n      impl: (screen, ctx) => screen_arg(screen, \"game.touch_x\", ctx.loc).pointerX,\n    },\n    touch_y: {\n      params: [\"screen\"],\n      required: 1,\n      impl: (screen, ctx) => screen_arg(screen, \"game.touch_y\", ctx.loc).pointerY,\n    },\n    stop: {\n      params: [\"screen\"],\n      required: 1,\n      impl: (screen, ctx) => {\n        const s = screen_arg(screen, \"game.stop\", ctx.loc);\n        s.running = false;\n        if (s.raf && typeof cancelAnimationFrame === \"function\") cancelAnimationFrame(s.raf);\n        return null;\n      },\n    },\n  };\n\n  function normalize_key(key) {\n    if (typeof key !== \"string\") return \"\";\n    const lower = key.toLowerCase();\n    if (lower === \" \" || lower === \"spacebar\" || lower === \"space\") return \"space\";\n    if (lower === \"arrowleft\" || lower === \"left\") return \"left\";\n    if (lower === \"arrowright\" || lower === \"right\") return \"right\";\n    if (lower === \"arrowup\" || lower === \"up\") return \"up\";\n    if (lower === \"arrowdown\" || lower === \"down\") return \"down\";\n    if (lower === \"escape\" || lower === \"esc\") return \"escape\";\n    return lower;\n  }\n\n  // Files module (Node.js only) ---------------------------------------------\n\n  function need_node(fnName, loc) {\n    if (!is_node()) {\n      fail(\n        `${fnName} only works on the server (Node.js).`,\n        \"Run this program with boss run on Node.js. It cannot use files in a browser.\",\n        loc,\n        \"runtime\",\n      );\n    }\n  }\n\n  function file_hint(err) {\n    if (err && err.code === \"ENOENT\") return \"Check the path and that the file or folder exists.\";\n    if (err && err.code === \"EACCES\") return \"Check that you can read or change this path.\";\n    if (err && err.code === \"EISDIR\") return \"That path is a folder. Use a file path.\";\n    if (err && err.code === \"ENOTDIR\") return \"Part of that path is a file, not a folder.\";\n    return \"Check the path and try again.\";\n  }\n\n  async function node_fs() {\n    return await import(\"node:fs/promises\");\n  }\n\n  const filesDefs = {\n    read_text: {\n      params: [\"path\"],\n      required: 1,\n      impl: async (path, ctx) => {\n        need_node(\"files.read_text\", ctx.loc);\n        need_text(path, \"files.read_text\", \"path\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          return await fs.readFile(path, \"utf8\");\n        } catch (err) {\n          fail(`I cannot read the file '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n      },\n    },\n    write_text: {\n      params: [\"path\", \"text\"],\n      required: 2,\n      impl: async (path, text, ctx) => {\n        need_node(\"files.write_text\", ctx.loc);\n        need_text(path, \"files.write_text\", \"path\", ctx.loc);\n        need_text(text, \"files.write_text\", \"text\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          await fs.writeFile(path, text, \"utf8\");\n        } catch (err) {\n          fail(`I cannot write the file '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n        return null;\n      },\n    },\n    append_text: {\n      params: [\"path\", \"text\"],\n      required: 2,\n      impl: async (path, text, ctx) => {\n        need_node(\"files.append_text\", ctx.loc);\n        need_text(path, \"files.append_text\", \"path\", ctx.loc);\n        need_text(text, \"files.append_text\", \"text\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          await fs.appendFile(path, text, \"utf8\");\n        } catch (err) {\n          fail(`I cannot add to the file '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n        return null;\n      },\n    },\n    exists: {\n      params: [\"path\"],\n      required: 1,\n      impl: async (path, ctx) => {\n        need_node(\"files.exists\", ctx.loc);\n        need_text(path, \"files.exists\", \"path\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          await fs.access(path);\n          return true;\n        } catch (_err) {\n          return false;\n        }\n      },\n    },\n    list: {\n      params: [\"path\"],\n      required: 1,\n      impl: async (path, ctx) => {\n        need_node(\"files.list\", ctx.loc);\n        need_text(path, \"files.list\", \"path\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          const names = await fs.readdir(path);\n          return names.slice().sort();\n        } catch (err) {\n          fail(`I cannot list the folder '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n      },\n    },\n    remove: {\n      params: [\"path\"],\n      required: 1,\n      impl: async (path, ctx) => {\n        need_node(\"files.remove\", ctx.loc);\n        need_text(path, \"files.remove\", \"path\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          await fs.unlink(path);\n        } catch (err) {\n          if (err && err.code === \"EISDIR\") {\n            fail(\n              `'${path}' is a folder.`,\n              \"files.remove removes files only. Remove the files in the folder first.\",\n              ctx.loc,\n              \"runtime\",\n            );\n          }\n          fail(`I cannot remove the file '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n        return null;\n      },\n    },\n    make_folder: {\n      params: [\"path\"],\n      required: 1,\n      impl: async (path, ctx) => {\n        need_node(\"files.make_folder\", ctx.loc);\n        need_text(path, \"files.make_folder\", \"path\", ctx.loc);\n        const fs = await node_fs();\n        try {\n          await fs.mkdir(path, { recursive: true });\n        } catch (err) {\n          fail(`I cannot make the folder '${path}'.`, file_hint(err), ctx.loc, \"runtime\");\n        }\n        return null;\n      },\n    },\n  };\n\n  // Web module --------------------------------------------------------------\n\n  async function fetch_text_impl(url, ctx, fnName) {\n    if (typeof fetch !== \"function\") {\n      fail(\n        `${fnName} needs a newer Node.js or a browser with fetch.`,\n        \"Update Node.js or run this program in a browser.\",\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    let response;\n    try {\n      response = await fetch(url);\n    } catch (err) {\n      fail(\n        `I cannot reach '${url}'.`,\n        `Check the address and the network connection. ${err && err.message ? err.message : \"\"}`.trim(),\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    if (!response.ok) {\n      fail(\n        `The server at '${url}' answered with status ${response.status}.`,\n        \"Check the address and the server. Then try again.\",\n        ctx.loc,\n        \"runtime\",\n      );\n    }\n    return await response.text();\n  }\n\n  const webDefs = {\n    fetch_text: {\n      params: [\"url\"],\n      required: 1,\n      impl: async (url, ctx) => {\n        need_text(url, \"web.fetch_text\", \"url\", ctx.loc);\n        return await fetch_text_impl(url, ctx, \"web.fetch_text\");\n      },\n    },\n    fetch_json: {\n      params: [\"url\"],\n      required: 1,\n      impl: async (url, ctx) => {\n        need_text(url, \"web.fetch_json\", \"url\", ctx.loc);\n        const text = await fetch_text_impl(url, ctx, \"web.fetch_json\");\n        return parse_json_text(text, ctx.loc, url);\n      },\n    },\n    post_json: {\n      params: [\"url\", \"data\"],\n      required: 2,\n      impl: async (url, data, ctx) => {\n        need_text(url, \"web.post_json\", \"url\", ctx.loc);\n        if (typeof fetch !== \"function\") {\n          fail(\n            \"web.post_json needs a newer Node.js or a browser with fetch.\",\n            \"Update Node.js or run this program in a browser.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        const body = JSON.stringify(to_plain(data, ctx.loc, new Set()));\n        let response;\n        try {\n          response = await fetch(url, {\n            method: \"POST\",\n            headers: { \"Content-Type\": \"application/json\" },\n            body,\n          });\n        } catch (err) {\n          fail(\n            `I cannot reach '${url}'.`,\n            `Check the address and the network connection. ${err && err.message ? err.message : \"\"}`.trim(),\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        if (!response.ok) {\n          fail(\n            `The server at '${url}' answered with status ${response.status}.`,\n            \"Check the address and the server. Then try again.\",\n            ctx.loc,\n            \"runtime\",\n          );\n        }\n        const text = await response.text();\n        if (text.trim().length === 0) return null;\n        try {\n          return from_plain(JSON.parse(text), new Set(), ctx.loc, \"JSON\");\n        } catch (_err) {\n          return text;\n        }\n      },\n    },\n  };\n\n  // Tools -------------------------------------------------------------------\n\n  const toolsRegistry = new Map();\n\n  function schema_type(hint) {\n    if (hint === \"number\") return \"number\";\n    if (hint === \"text\") return \"string\";\n    if (hint === \"boolean\") return \"boolean\";\n    if (hint === \"list\") return \"array\";\n    if (hint === \"map\") return \"object\";\n    if (hint === \"nothing\") return \"null\";\n    return null;\n  }\n\n  function register_tool(name, description, inputs, returnType, handler, loc) {\n    if (toolsRegistry.has(name)) {\n      fail(\n        `The tool name '${name}' is used twice.`,\n        \"Give each tool a different name.\",\n        loc,\n        \"runtime\",\n      );\n    }\n    toolsRegistry.set(name, {\n      name,\n      description,\n      inputs,\n      returnType: returnType || null,\n      handler,\n      loc,\n    });\n  }\n\n  function tool_schema(tool) {\n    const properties = {};\n    const required = [];\n    for (const input of tool.inputs) {\n      const prop = { description: input.description };\n      const type = schema_type(input.typeHint);\n      if (type) prop.type = type;\n      properties[input.name] = prop;\n      required.push(input.name);\n    }\n    const out = {\n      name: tool.name,\n      description: tool.description,\n      inputSchema: {\n        type: \"object\",\n        properties,\n        required,\n        additionalProperties: false,\n      },\n    };\n    if (tool.returnType && tool.returnType !== \"any\") {\n      const type = schema_type(tool.returnType);\n      if (type) out.outputSchema = { type };\n    }\n    return out;\n  }\n\n  function list_tools() {\n    return Array.from(toolsRegistry.values()).map(tool_schema);\n  }\n\n  async function call_tool(name, input) {\n    const tool = toolsRegistry.get(name);\n    if (!tool) {\n      const names = Array.from(toolsRegistry.keys());\n      fail(\n        `I cannot find the tool '${name}'.`,\n        names.length > 0\n          ? `Use one of these tools: ${names.join(\", \")}.`\n          : \"This program has no tools. Add a tool block at the top level.\",\n        { f: 0, l: 1, c: 1 },\n        \"runtime\",\n      );\n    }\n    if (input === null || typeof input !== \"object\" || Array.isArray(input)) {\n      fail(\n        `The input for tool '${name}' must be a JSON object with named values.`,\n        'Send input like {\"a\": 2, \"b\": 3}.',\n        tool.loc,\n        \"type\",\n      );\n    }\n    const keys = Object.keys(input);\n    for (const key of keys) {\n      if (!tool.inputs.some((item) => item.name === key)) {\n        const names = tool.inputs.map((item) => item.name);\n        fail(\n          `The tool '${name}' has no input named '${key}'.`,\n          names.length > 0\n            ? `Use these input names: ${names.join(\", \")}.`\n            : \"This tool takes no inputs. Send {}.\",\n          tool.loc,\n          \"type\",\n        );\n      }\n    }\n    const args = [];\n    for (const def of tool.inputs) {\n      if (!Object.prototype.hasOwnProperty.call(input, def.name)) {\n        fail(\n          `The tool '${name}' needs an input named '${def.name}'.`,\n          `Add \"${def.name}\" to the JSON input. ${def.description}`,\n          tool.loc,\n          \"type\",\n        );\n      }\n      const value = from_plain(input[def.name], new Set(), tool.loc, `Input '${def.name}'`);\n      if (def.typeHint && def.typeHint !== \"any\") {\n        const actual = describe(value);\n        if (actual !== def.typeHint) {\n          fail(\n            `Input '${def.name}' for tool '${name}' needs ${article(def.typeHint)}, but it got ${actual}.`,\n            `Send ${article(def.typeHint)} value for \"${def.name}\". ${def.description}`,\n            tool.loc,\n            \"type\",\n          );\n        }\n      }\n      args.push(value);\n    }\n    const result = await call(tool.handler, args, null, tool.loc, 0);\n    try {\n      return to_plain(result, tool.loc, new Set());\n    } catch (err) {\n      if (err && err.isBossError) {\n        fail(\n          `The tool '${name}' returned a value that cannot be sent as JSON: ${err.message}`,\n          \"Return text, numbers, true or false, null, lists, or maps from the tool.\",\n          tool.loc,\n          \"type\",\n        );\n      }\n      throw err;\n    }\n  }\n\n  // Global functions and modules -------------------------------------------\n\n  const printFn = fn(\"print\", [], 0, print_impl);\n  printFn.__variadic = true;\n  const inputFn = fn(\"input\", [\"prompt\"], 0, input_impl);\n  const lenFn = fn(\"len\", [\"value\"], 1, (value, ctx) => {\n    if (typeof value === \"string\") return Array.from(value).length;\n    if (Array.isArray(value)) return value.length;\n    if (is_map(value)) return Object.keys(value).length;\n    fail(\n      `len works on text, lists, and maps, but it got ${describe(value)}.`,\n      \"Pass text, a list, or a map to len.\",\n      ctx.loc,\n      \"type\",\n    );\n  });\n  const numberFn = fn(\"number\", [\"value\"], 1, number_impl);\n  const errorFn = fn(\"error\", [\"message\"], 1, error_impl);\n  const typeNameFn = fn(\"type_name\", [\"value\"], 1, (value) => describe(value));\n  const isNullFn = fn(\"is_null\", [\"value\"], 1, (value) => value === null);\n  const checkFn = fn(\"check\", [\"condition\", \"message\"], 1, check_impl);\n  const checkEqualFn = fn(\"check_equal\", [\"actual\", \"expected\", \"message\"], 2, check_equal_impl);\n\n  const env = make_map();\n  env.is_browser = is_browser();\n  env.is_server = is_node();\n  Object.freeze(env);\n\n  const globals = {\n    print: printFn,\n    input: inputFn,\n    len: lenFn,\n    number: numberFn,\n    error: errorFn,\n    type_name: typeNameFn,\n    is_null: isNullFn,\n    check: checkFn,\n    check_equal: checkEqualFn,\n    env,\n  };\n\n  const modules = {\n    text: make_module(\"text\", textDefs),\n    list: make_module(\"list\", listDefs),\n    map: make_module(\"map\", mapDefs),\n    math: make_module(\"math\", mathDefs, { pi: Math.PI }),\n    random: make_module(\"random\", randomDefs),\n    time: make_module(\"time\", timeDefs),\n    date: make_module(\"date\", dateDefs),\n    regex: make_module(\"regex\", regexDefs),\n    json: make_module(\"json\", jsonDefs),\n    page: make_module(\"page\", pageDefs),\n    game: make_module(\"game\", gameDefs),\n    files: make_module(\"files\", filesDefs),\n    web: make_module(\"web\", webDefs),\n  };\n\n  function top_context(fileId) {\n    return { depth: 0, loc: { f: fileId, l: 1, c: 1 } };\n  }\n\n  function report_error(err) {\n    const text = err && err.bossText ? err.bossText : format_error(err);\n    if (is_node()) {\n      process.stderr.write(`${text}\\n`);\n      return;\n    }\n    if (typeof console !== \"undefined\") console.error(text);\n    if (typeof document !== \"undefined\") {\n      let box = document.getElementById(\"boss-error-box\");\n      if (!box) {\n        box = document.createElement(\"pre\");\n        box.id = \"boss-error-box\";\n        box.style.position = \"fixed\";\n        box.style.left = \"0\";\n        box.style.right = \"0\";\n        box.style.bottom = \"0\";\n        box.style.margin = \"0\";\n        box.style.padding = \"12px\";\n        box.style.maxHeight = \"50vh\";\n        box.style.overflow = \"auto\";\n        box.style.background = \"#7f1d1d\";\n        box.style.color = \"#fff\";\n        box.style.font = \"14px/1.45 ui-monospace, monospace\";\n        box.style.whiteSpace = \"pre-wrap\";\n        box.style.zIndex = \"99999\";\n        document.body.appendChild(box);\n      }\n      box.textContent = text;\n      box.style.display = \"block\";\n    }\n  }\n\n  return {\n    add_source,\n    top_context,\n    namespace,\n    make_map_entries,\n    globals,\n    modules,\n    fn,\n    call,\n    bin,\n    neg,\n    need_bool,\n    prop,\n    set_prop,\n    index,\n    set_index,\n    items,\n    range,\n    to_text,\n    repr: (value) => repr(value, new Set()),\n    check_hint,\n    check_param,\n    caught,\n    throw_value,\n    register_tool,\n    list_tools,\n    call_tool,\n    report_error,\n    finish,\n  };\n}\n";

  function compileBoss(source, options) {
    return compileSource(
      String(source),
      Object.assign({ runtimeSource: __BOSS_RUNTIME_SOURCE }, options || {}),
    );
  }

  globalThis.BossPlayground = {
    compile: compileBoss,
    version: "1.0.0",
  };
})();
