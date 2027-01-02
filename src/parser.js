import { BossError } from "./errors.js";
import { Reader } from "./reader.js";

export const TYPE_NAMES = new Set([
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

export class Parser {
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
