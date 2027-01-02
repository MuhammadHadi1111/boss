import fs from "node:fs";
import path from "node:path";
import { BossError } from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import { checkProgram, makeFunctionSig } from "./checker.js";
import { STDLIB_MODULE_NAMES } from "./stdlib.js";
import { Compiler, GLOBAL_NAMES } from "./emitter.js";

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

export function loadProgram(entryPath) {
  const absEntry = path.resolve(entryPath);
  const entryDisplay = displayName(absEntry);
  if (!absEntry.endsWith(".boss")) {
    throw new BossError(
      "Boss files end with .boss.",
      "Rename the file so it ends with .boss, like hello.boss.",
      { file: entryDisplay, line: 1, column: 1 },
      null,
      "E060",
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
        "E060",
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
          "E060",
        );
      }
      throw new BossError(
        `I cannot read the file '${display}'.`,
        "Check that the file exists and the path is correct.",
        { file: display, line: 1, column: 1 },
        null,
        "E060",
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
            'Add .boss to the import path, like "./helper.boss".',
            { file: display, line: stmt.pathLoc.line, column: stmt.pathLoc.column },
            source,
            "E060",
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
          "E060",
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

export function compileFile(entryPath, options = {}) {
  const mode =
    options.mode === "build" || options.mode === "test"
      ? options.mode
      : "run";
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
          "E020",
        );
      }
      seenTools.set(stmt.name, module.display);
    }
  }

  const tests = [];
  const seenTests = new Map();
  for (const module of modules) {
    for (const stmt of module.program.body) {
      if (stmt.type !== "TestStmt") continue;
      if (seenTests.has(stmt.name)) {
        const first = seenTests.get(stmt.name);
        throw new BossError(
          `The test name '${stmt.name}' is used twice.`,
          `The first test with this name is in '${first}'. Give each test a different name.`,
          { file: module.display, line: stmt.nameLoc.line, column: stmt.nameLoc.column },
          module.source,
          "E080",
        );
      }
      seenTests.set(stmt.name, module.display);
      tests.push({ name: stmt.name, file: module.display, line: stmt.loc.line });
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

  if (mode === "test") {
    out.push("async function __bossLoad() {");
    out.push("  const __b = __bossCreateRuntime(__bossSources);");
    for (const module of modules) {
      out.push(compiler.compileModule(module, 2, { testMode: true }));
    }
    out.push("  const __allTests = [];");
    for (const module of modules) {
      out.push(
        `  if (Object.prototype.hasOwnProperty.call(__mod_${module.index}, "__bossTests")) { for (const __test of __mod_${module.index}.__bossTests) __allTests.push(__test); }`,
      );
    }
    out.push("  return { b: __b, tests: __allTests };");
    out.push("}");
    out.push("export async function bossRunTest(index) {");
    out.push("  const __inst = await __bossLoad();");
    out.push("  try {");
    out.push("    const __test = __inst.tests[index];");
    out.push("    await __test.run();");
    out.push("  } finally {");
    out.push("    __inst.b.finish();");
    out.push("  }");
    out.push("}");
  } else {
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
  }

  return {
    code: `${out.join("\n")}\n`,
    modules: modules.map((module) => ({
      index: module.index,
      name: module.display,
      path: module.absPath,
      source: module.source,
    })),
    entry: modules[modules.length - 1],
    tests,
  };
}

export function compileReplCell(program, fileId) {
  const compiler = new Compiler({ repl: true });
  const result = compiler.compileStatements(program.body, 0, { fileId, repl: true }, true);
  const lines = [
    `const { ${GLOBAL_NAMES.join(", ")} } = __b.globals;`,
    `const __ctx = __b.top_context(${fileId});`,
    ...result.lines,
  ];
  return { code: `${lines.join("\n")}\n`, hasResult: result.hasResult };
}

export { runtimeFile };
