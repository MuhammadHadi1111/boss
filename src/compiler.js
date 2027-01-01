import fs from "node:fs";
import path from "node:path";
import { BossError } from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import { checkProgram, makeFunctionSig } from "./checker.js";
import { STDLIB_MODULE_NAMES } from "./stdlib.js";

const GLOBAL_NAMES = [
  "print",
  "input",
  "len",
  "number",
  "error",
  "type_name",
  "is_null",
  "env",
];

function pad(indent) {
  return " ".repeat(indent);
}

function displayName(absPath) {
  const rel = path.relative(process.cwd(), absPath);
  const shown = rel.length > 0 ? rel : path.basename(absPath);
  return shown.split(path.sep).join("/");
}

function runtimeFile() {
  return fs.readFileSync(new URL("./runtime.js", import.meta.url), "utf8");
}

function collectExports(program) {
  const exports = new Map();
  for (const stmt of program.body) {
    if (stmt.type !== "ExportStmt") continue;
    const decl = stmt.declaration;
    if (decl.type === "FunctionDecl") {
      exports.set(decl.name, {
        kind: "function",
        sig: makeFunctionSig(decl.name, decl.params, decl.returnType),
      });
    } else if (decl.type === "LetStmt") {
      exports.set(decl.name, { kind: "value", typeHint: decl.typeHint || null });
    }
  }
  return exports;
}

function loadProgram(entryPath) {
  const absEntry = path.resolve(entryPath);
  const entryDisplay = displayName(absEntry);
  if (!absEntry.endsWith(".boss")) {
    throw new BossError(
      "Boss files end with .boss.",
      "Rename the file so it ends with .boss, like hello.boss.",
      { file: entryDisplay, line: 1, column: 1 },
      null,
    );
  }

  const modules = [];
  const cache = new Map();
  const stack = [];

  function loadFile(absPath, fromModule, fromLoc) {
    if (cache.has(absPath)) return cache.get(absPath);
    const display = displayName(absPath);
    const stackIndex = stack.indexOf(absPath);
    if (stackIndex !== -1) {
      const chain = stack
        .slice(stackIndex)
        .map((item) => displayName(item))
        .concat([display])
        .join(" -> ");
      throw new BossError(
        `Import loop: ${chain}.`,
        "Remove one import so the modules do not loop back to each other.",
        {
          file: fromModule ? fromModule.display : display,
          line: fromLoc ? fromLoc.line : 1,
          column: fromLoc ? fromLoc.column : 1,
        },
        fromModule ? fromModule.source : null,
      );
    }

    let source;
    try {
      source = fs.readFileSync(absPath, "utf8");
    } catch (_err) {
      if (fromModule) {
        throw new BossError(
          `I cannot read the file '${display}'.`,
          "Check that the file exists and the path is correct.",
          { file: fromModule.display, line: fromLoc.line, column: fromLoc.column },
          fromModule.source,
        );
      }
      throw new BossError(
        `I cannot read the file '${display}'.`,
        "Check that the file exists and the path is correct.",
        { file: display, line: 1, column: 1 },
        null,
      );
    }

    const tokens = read(source, display);
    const program = new Parser(tokens, { file: display, source }).parseProgram();
    const exports = collectExports(program);
    const module = {
      absPath,
      display,
      source,
      program,
      exports,
      imports: new Map(),
      index: -1,
    };

    stack.push(absPath);
    for (const stmt of program.body) {
      if (stmt.type !== "ImportStmt") continue;
      let record;
      if (stmt.path.startsWith("./") || stmt.path.startsWith("../")) {
        if (!stmt.path.endsWith(".boss")) {
          throw new BossError(
            `Boss files end with .boss, but '${stmt.path}' does not.`,
            "Add .boss to the import path, like \"./helper.boss\".",
            { file: display, line: stmt.pathLoc.line, column: stmt.pathLoc.column },
            source,
          );
        }
        const target = path.resolve(path.dirname(absPath), stmt.path);
        const dep = loadFile(target, module, stmt.pathLoc);
        record = {
          kind: "user",
          path: dep.display,
          module: dep,
          exports: dep.exports,
        };
      } else if (STDLIB_MODULE_NAMES.has(stmt.path)) {
        record = { kind: "builtin", name: stmt.path };
      } else {
        const names = [...STDLIB_MODULE_NAMES].join(", ");
        throw new BossError(
          `I do not know the module '${stmt.path}'.`,
          `Use a built-in module (${names}), or a file path that starts with ./ or ../ and ends with .boss.`,
          { file: display, line: stmt.pathLoc.line, column: stmt.pathLoc.column },
          source,
        );
      }
      module.imports.set(stmt.alias, record);
    }
    stack.pop();

    module.index = modules.length;
    modules.push(module);
    cache.set(absPath, module);
    return module;
  }

  loadFile(absEntry, null, null);
  return modules;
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

  compileModule(module, indent) {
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
    const getters = [];
    for (const name of module.exports.keys()) {
      getters.push(`[${JSON.stringify(name)}]: () => ${name}`);
    }
    lines.push(`${ip}return __b.namespace({ ${getters.join(", ")} });`);
    lines.push(`${p}})();`);
    return lines.join("\n");
  }
}

export function compileFile(entryPath, options = {}) {
  const mode = options.mode === "build" ? "build" : "run";
  const modules = loadProgram(entryPath);

  const seenTools = new Map();
  for (const module of modules) {
    for (const stmt of module.program.body) {
      if (stmt.type !== "ToolStmt") continue;
      if (seenTools.has(stmt.name)) {
        const first = seenTools.get(stmt.name);
        throw new BossError(
          `The tool name '${stmt.name}' is used twice.`,
          `The first tool with this name is in '${first}'. Give each tool a different name.`,
          { file: module.display, line: stmt.nameLoc.line, column: stmt.nameLoc.column },
          module.source,
        );
      }
      seenTools.set(stmt.name, module.display);
    }
  }

  for (const module of modules) {
    checkProgram(module.program, {
      file: module.display,
      source: module.source,
      imports: module.imports,
    });
  }

  const compiler = new Compiler();
  const runtime = runtimeFile();
  const sources = modules.map((module) => ({
    name: module.display,
    lines: module.source.split(/\r?\n/),
  }));
  const sourcesJson = JSON.stringify(sources)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  const out = [];
  out.push("// Generated from Boss source. Edit the .boss file, not this file.");
  out.push(`const __bossSources = ${sourcesJson};`);
  out.push(runtime);
  out.push("const __b = __bossCreateRuntime(__bossSources);");
  out.push("let __bossModules = null;");
  out.push("async function __bossInit() {");
  out.push("  if (__bossModules !== null) return __bossModules;");
  for (const module of modules) {
    out.push(compiler.compileModule(module, 2));
  }
  out.push(`  __bossModules = [${modules.map((module) => `__mod_${module.index}`).join(", ")}];`);
  out.push("  return __bossModules;");
  out.push("}");
  out.push("export async function bossInit() { return await __bossInit(); }");
  out.push("export function bossTools() { return __b.list_tools(); }");
  out.push("export async function bossCallTool(name, input) { return await __b.call_tool(name, input); }");
  out.push("export function bossFinish() { return __b.finish(); }");

  if (mode === "build") {
    out.push("if (typeof process !== \"undefined\" && process.versions && process.versions.node) {");
    out.push("  try { await __bossInit(); } catch (err) { __b.report_error(err); process.exitCode = 1; } finally { __b.finish(); }");
    out.push("} else {");
    out.push("  try { await __bossInit(); } catch (err) { __b.report_error(err); } finally { __b.finish(); }");
    out.push("}");
  }

  return {
    code: `${out.join("\n")}\n`,
    modules: modules.map((module) => ({
      index: module.index,
      name: module.display,
      path: module.absPath,
    })),
    entry: modules[modules.length - 1],
  };
}

export function compileReplCell(program, fileId) {
  const compiler = new Compiler({ repl: true });
  const result = compiler.compileStatements(program.body, 0, { fileId, repl: true }, true);
  const lines = [`const __ctx = __b.top_context(${fileId});`, ...result.lines];
  return { code: `${lines.join("\n")}\n`, hasResult: result.hasResult };
}

export { runtimeFile };
