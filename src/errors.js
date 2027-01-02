export const ERROR_CODES = {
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

export const ERROR_CODE_LIST = Object.keys(ERROR_CODES);

export function errorCodeInfo(code) {
  const key = String(code || "").toUpperCase();
  return ERROR_CODES[key] || null;
}

export class BossError extends Error {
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

export function formatBossError(file, line, column, message, hint, source, code = "E010") {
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

export function errorAt(tok, message, hint, file, source, code = "E010") {
  return new BossError(message, hint, { file, line: tok.line, column: tok.column }, source, code);
}
