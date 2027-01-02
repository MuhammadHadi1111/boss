import { BossError } from "./errors.js";
import {
  STDLIB_MODULES,
  STDLIB_CONSTANTS,
  STDLIB_MODULE_NAMES,
} from "./stdlib.js";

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

export function makeFunctionSig(name, params, returnType) {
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

export class Checker {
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

export function checkProgram(program, options) {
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

export { STDLIB_MODULE_NAMES };
