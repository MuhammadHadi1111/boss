import { BossError } from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import { checkProgram } from "./checker.js";
import { STDLIB_MODULE_NAMES } from "./stdlib.js";
import { Compiler, GLOBAL_NAMES } from "./emitter.js";

// Compile one Boss file with no file system, for the browser playground.
export function compileSource(source, options = {}) {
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
