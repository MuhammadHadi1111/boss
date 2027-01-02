import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  BossError,
  formatBossError,
  ERROR_CODES,
  ERROR_CODE_LIST,
  errorCodeInfo,
} from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import { checkProgram } from "./checker.js";
import { compileFile, compileReplCell, runtimeFile } from "./compiler.js";
import {
  STDLIB_MODULES,
  STDLIB_CONSTANTS,
  GLOBAL_FUNCTIONS,
  STDLIB_MODULE_NAMES,
} from "./stdlib.js";
import { formatSource } from "./format.js";
import { lintSource } from "./lint.js";
import { fixSource } from "./fixes.js";
import { minifyCode } from "./minify.js";
import { docMarkdown, collectTools } from "./docgen.js";
import { TEMPLATES, projectFiles } from "./scaffold.js";
import { compileNativeFile, NATIVE_MODULES } from "./native.js";

const VERSION = "1.0.0";
const CACHE_VERSION = "boss-test-cache-1";

function helpText() {
  return `Boss ${VERSION}

Usage:
  boss run file.boss                 Run a Boss program on Node.js.
  boss run file.boss --native        Build and run a native program. Use -n too.
  boss check file.boss               Check syntax and types only.
  boss build file.boss               Write a JavaScript file next to the source.
  boss build file.boss --html        Write a ready HTML page.
  boss build file.boss --min         Write a smaller file with .min.js.
  boss build file.boss --native      Write a native program with a C compiler. Use -n too.
  boss build file.boss --out path    Write to a chosen path.
  boss test file.boss                Run the test blocks in a file.
  boss fmt file.boss                 Format a file. Add --check to test only.
  boss lint file.boss                Show helpful warnings.
  boss fix file.boss                 Fix small safe mistakes.
  boss explain CODE                  Explain an error code. Try boss explain E010.
  boss doc [file.boss]               Make a Markdown reference. Use --out path.
  boss new name                      Make a new project. Use --template cli|web|game.
  boss list-modules                  List the built-in modules. Use --json for JSON.
  boss repl                          Open the live prompt.
  boss tools file.boss               Print the tool list as JSON.
  boss call file.boss name json      Call one tool and print JSON.
  boss help                          Show this help.
  boss version                       Show the version.

Give example commands:
  boss run examples/hello.boss
  boss build examples/hello.boss --native
  boss build examples/todo.boss --html
  boss test my_tests.boss
  boss run examples/agent.boss
`;
}

function cliError(message, hint) {
  const text = `Boss error E070 in command line at line 1, column 1\n${message}\nWhat to do: ${hint}`;
  console.error(text);
  return 2;
}

function errorText(err) {
  if (err && typeof err.bossText === "string") return err.bossText;
  if (err && typeof err.format === "function") return err.format();
  if (err && err.isBossError) return err.bossText || `Boss error\n${err.message}`;
  const detail = err && err.stack ? err.stack : String(err);
  return `Boss error\n${detail}`;
}

function dataUrl(code) {
  return `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
}

async function importBundle(code) {
  return await import(dataUrl(code));
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function htmlPage(code, title) {
  const safeCode = code.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.5; margin: 1rem; }
  button, input, select, textarea { font: inherit; }
  button { cursor: pointer; }
</style>
</head>
<body>
<script type="module">
${safeCode}
</script>
</body>
</html>
`;
}

function readBossSource(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (_err) {
    throw new BossError(
      `I cannot read the file '${file}'.`,
      "Check that the file exists and the path is correct.",
      { file, line: 1, column: 1 },
      null,
      "E060",
    );
  }
}

async function runFile(file) {
  let mod = null;
  try {
    const result = compileFile(file, { mode: "run" });
    mod = await importBundle(result.code);
    await mod.bossInit();
    return 0;
  } catch (err) {
    console.error(errorText(err));
    return 1;
  } finally {
    if (mod && typeof mod.bossFinish === "function") {
      try {
        mod.bossFinish();
      } catch (_err) {
        // Nothing to close.
      }
    }
  }
}

function parseBuildArgs(args) {
  let file = null;
  let html = false;
  let min = false;
  let native = false;
  let out = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--html") html = true;
    else if (arg === "--min") min = true;
    else if (arg === "--native" || arg === "-n") native = true;
    else if (arg === "--out" || arg === "-o") {
      if (i + 1 >= args.length) return { error: "Use --out with a path." };
      out = args[i + 1];
      i += 1;
    } else if (arg.startsWith("--")) {
      return { error: `I do not know the option '${arg}'.` };
    } else if (file === null) {
      file = arg;
    } else {
      return { error: "boss build takes one .boss file." };
    }
  }
  if (file === null) return { error: "boss build needs a .boss file." };
  if (native && (html || min)) {
    return {
      error: "boss build --native cannot be used with --html or --min.",
      hint: "Use boss build file.boss --native, or use --html or --min without --native.",
    };
  }
  return { file, html, out, min, native };
}

function cCompilerCandidates() {
  const list = [];
  const env = process.env.CC;
  if (typeof env === "string" && env.trim().length > 0) {
    const parts = env.trim().split(/\s+/);
    list.push({ command: parts[0], extra: parts.slice(1) });
  }
  for (const name of ["gcc", "cc", "clang"]) list.push({ command: name, extra: [] });
  return list;
}

function findCCompiler() {
  for (const candidate of cCompilerCandidates()) {
    const probe = spawnSync(candidate.command, ["--version"], {
      encoding: "utf8",
      timeout: 5000,
    });
    if (!probe.error && probe.status === 0) return candidate;
  }
  return null;
}

function nativeRuntimeFiles() {
  return {
    header: fs.readFileSync(new URL("./native/boss_runtime.h", import.meta.url), "utf8"),
    runtime: fs.readFileSync(new URL("./native/boss_runtime.c", import.meta.url), "utf8"),
    modules: fs.readFileSync(new URL("./native/boss_modules.c", import.meta.url), "utf8"),
  };
}

function buildNativeProgram(file, outPath) {
  let compiled;
  try {
    compiled = compileNativeFile(file);
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
  const compiler = findCCompiler();
  if (compiler === null) {
    return {
      ok: false,
      error: `Boss error E090 in ${file} at line 1, column 1\nI cannot find a C compiler to make a native program.\nWhat to do: Install gcc (or clang), or set the CC variable to a C compiler. Then try again.`,
    };
  }
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "boss-native-"));
  try {
    const files = nativeRuntimeFiles();
    fs.writeFileSync(path.join(tempDir, "boss_runtime.h"), files.header, "utf8");
    fs.writeFileSync(path.join(tempDir, "boss_runtime.c"), files.runtime, "utf8");
    fs.writeFileSync(path.join(tempDir, "boss_modules.c"), files.modules, "utf8");
    const programC = path.join(tempDir, "program.c");
    fs.writeFileSync(programC, compiled.code, "utf8");
    const absoluteOut = path.resolve(outPath);
    fs.mkdirSync(path.dirname(absoluteOut), { recursive: true });
    const args = [
      ...compiler.extra,
      "-O2",
      "-std=c11",
      "-I",
      tempDir,
      "-o",
      absoluteOut,
      programC,
      path.join(tempDir, "boss_runtime.c"),
      path.join(tempDir, "boss_modules.c"),
      "-lm",
    ];
    const result = spawnSync(compiler.command, args, {
      encoding: "utf8",
      timeout: 120000,
    });
    if (result.error || result.status !== 0) {
      const detail = result.error
        ? result.error.message
        : `${result.stderr || ""}${result.stdout || ""}`.trim().slice(0, 1200);
      return {
        ok: false,
        error: `Boss error E090 in ${file} at line 1, column 1\nThe C compiler could not build this program.\nWhat to do: Check that the C compiler works, then try again.\n${detail}`,
      };
    }
    return { ok: true };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function runNative(file) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "boss-native-run-"));
  const binary = path.join(runDir, process.platform === "win32" ? "program.exe" : "program");
  try {
    const built = buildNativeProgram(file, binary);
    if (!built.ok) {
      console.error(built.error);
      return 1;
    }
    const result = spawnSync(binary, [], { stdio: "inherit" });
    if (result.error) {
      console.error(`Boss error E090 in ${file} at line 1, column 1\nI cannot start the native program.\nWhat to do: Check that the C compiler works, then try again.\n${result.error.message}`);
      return 1;
    }
    return result.status === null ? 1 : result.status;
  } finally {
    fs.rmSync(runDir, { recursive: true, force: true });
  }
}

async function buildFile(args) {
  const parsed = parseBuildArgs(args);
  if (parsed.error) {
    return cliError(
      parsed.error,
      parsed.hint || "Use boss build file.boss [--html] [--min] [--native] [--out path].",
    );
  }
  const { file, html, out, min, native } = parsed;
  if (native) {
    const ext = path.extname(file);
    const base = ext ? file.slice(0, -ext.length) : file;
    const outPath = out || base;
    const result = buildNativeProgram(file, outPath);
    if (!result.ok) {
      console.error(result.error);
      return 1;
    }
    console.log(`Wrote ${outPath}`);
    return 0;
  }
  let compiled;
  try {
    compiled = compileFile(file, { mode: "build" });
  } catch (err) {
    console.error(errorText(err));
    return 1;
  }
  const ext = path.extname(file);
  const base = ext ? file.slice(0, -ext.length) : file;
  const suffix = min ? ".min" : "";
  const outPath = out || `${base}${suffix}${html ? ".html" : ".js"}`;
  const absoluteOut = path.resolve(outPath);
  const title = path.basename(base);
  let content = html ? htmlPage(compiled.code, title) : compiled.code;
  if (min) content = minifyCode(content);
  fs.mkdirSync(path.dirname(absoluteOut), { recursive: true });
  fs.writeFileSync(absoluteOut, content, "utf8");
  console.log(`Wrote ${outPath}`);
  return 0;
}

async function checkFiles(args) {
  if (args.length === 0) {
    return cliError("boss check needs a .boss file.", "Write boss check file.boss.");
  }
  let status = 0;
  for (const arg of args) {
    if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss check file.boss.");
    }
    try {
      compileFile(arg, { mode: "run" });
      console.log(`${arg} is OK.`);
    } catch (err) {
      console.error(errorText(err));
      status = 1;
    }
  }
  return status;
}

function parseFilesAndFlags(args, allowedFlags) {
  const files = [];
  const flags = new Set();
  for (const arg of args) {
    if (arg.startsWith("--")) {
      if (!allowedFlags.includes(arg)) return { error: `I do not know the option '${arg}'.` };
      flags.add(arg);
    } else {
      files.push(arg);
    }
  }
  return { files, flags };
}

function formatCommand(args) {
  const parsed = parseFilesAndFlags(args, ["--check"]);
  if (parsed.error) {
    return cliError(parsed.error, "Write boss fmt file.boss, or boss fmt file.boss --check.");
  }
  if (parsed.files.length === 0) {
    return cliError("boss fmt needs a .boss file.", "Write boss fmt file.boss.");
  }
  const checkOnly = parsed.flags.has("--check");
  let status = 0;
  for (const file of parsed.files) {
    try {
      const source = readBossSource(file);
      const formatted = formatSource(source, file);
      if (checkOnly) {
        if (formatted === source) {
          console.log(`${file} is formatted.`);
        } else {
          console.log(`${file} needs formatting. Run boss fmt ${file}.`);
          status = 1;
        }
      } else if (formatted === source) {
        console.log(`${file} is already formatted.`);
      } else {
        fs.writeFileSync(file, formatted, "utf8");
        console.log(`Formatted ${file}.`);
      }
    } catch (err) {
      console.error(errorText(err));
      status = 1;
    }
  }
  return status;
}

function lintCommand(args) {
  if (args.length === 0) {
    return cliError("boss lint needs a .boss file.", "Write boss lint file.boss.");
  }
  let status = 0;
  for (const arg of args) {
    if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss lint file.boss.");
    }
    try {
      const source = readBossSource(arg);
      const warnings = lintSource(source, arg);
      if (warnings.length === 0) {
        console.log(`${arg}: no warnings.`);
      } else {
        console.log(`Lint warnings in ${arg}:`);
        for (const warning of warnings) {
          console.log(
            `  ${arg}:${warning.line}:${warning.column}: ${warning.code} ${warning.message}`,
          );
        }
      }
    } catch (err) {
      console.error(errorText(err));
      status = 1;
    }
  }
  return status;
}

function fixCommand(args) {
  if (args.length === 0) {
    return cliError("boss fix needs a .boss file.", "Write boss fix file.boss.");
  }
  let status = 0;
  for (const arg of args) {
    if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss fix file.boss.");
    }
    try {
      const source = readBossSource(arg);
      const result = fixSource(source);
      if (result.changes.length === 0) {
        console.log(`${arg} has nothing to fix.`);
      } else {
        fs.writeFileSync(arg, result.text, "utf8");
        const word = result.changes.length === 1 ? "change" : "changes";
        console.log(`Fixed ${arg} (${result.changes.length} ${word}):`);
        for (const change of result.changes) {
          console.log(`  line ${change.line}: ${change.text}`);
        }
      }
    } catch (err) {
      console.error(errorText(err));
      status = 1;
    }
  }
  return status;
}

function explainCommand(args) {
  if (args.length > 1) {
    return cliError("boss explain takes one error code.", "Write boss explain E010.");
  }
  if (args.length === 0) {
    console.log("Boss error codes:");
    for (const code of ERROR_CODE_LIST) {
      console.log(`  ${code}  ${ERROR_CODES[code].title}`);
    }
    console.log("Run boss explain CODE to learn more about one code.");
    return 0;
  }
  const info = errorCodeInfo(args[0]);
  if (!info) {
    return cliError(
      `Boss does not know the error code '${args[0]}'.`,
      "Run boss explain to see all error codes.",
    );
  }
  console.log(`${args[0].toUpperCase()}: ${info.title}`);
  console.log("");
  console.log(info.text);
  console.log("");
  console.log("Common causes:");
  for (const cause of info.causes) console.log(`- ${cause}`);
  console.log("");
  console.log(`What to do: ${info.fix}`);
  return 0;
}

function signatureText(name, info) {
  const parts = info.params.map((param, index) => {
    const type = info.types[index] || "any";
    const optional = index >= info.required ? "?" : "";
    return `${param}${optional}: ${type}`;
  });
  return `${name}(${parts.join(", ")})`;
}

function listModulesCommand(args) {
  for (const arg of args) {
    if (arg !== "--json") {
      return cliError(
        arg.startsWith("--") ? `I do not know the option '${arg}'.` : "boss list-modules takes no names.",
        "Write boss list-modules, or boss list-modules --json.",
      );
    }
  }
  if (args.includes("--json")) {
    const modules = Object.entries(STDLIB_MODULES).map(([name, functions]) => ({
      name,
      functions: Object.entries(functions).map(([fnName, info]) => ({
        name: fnName,
        params: info.params,
        required: info.required,
        types: info.types,
        returns: info.returns,
      })),
      constants: STDLIB_CONSTANTS[name] || {},
      native: NATIVE_MODULES.has(name),
    }));
    const globals = Object.entries(GLOBAL_FUNCTIONS).map(([name, info]) => ({
      name,
      params: info.params,
      required: info.required,
      returns: info.returns,
    }));
    console.log(JSON.stringify({ modules, globals }, null, 2));
    return 0;
  }
  const names = Object.keys(STDLIB_MODULES);
  console.log(`Boss modules (${names.length}):`);
  for (const name of names) {
    console.log(name);
    console.log(`  native build: ${NATIVE_MODULES.has(name) ? "yes" : "no"}`);
    for (const [fnName, info] of Object.entries(STDLIB_MODULES[name])) {
      console.log(`  ${signatureText(`${name}.${fnName}`, info)} -> ${info.returns}`);
    }
    for (const [constName, type] of Object.entries(STDLIB_CONSTANTS[name] || {})) {
      console.log(`  ${name}.${constName}: ${type}`);
    }
  }
  console.log("");
  console.log("Global functions:");
  for (const [name, info] of Object.entries(GLOBAL_FUNCTIONS)) {
    console.log(`  ${signatureText(name, info)} -> ${info.returns}`);
  }
  console.log("");
  console.log("All global functions work in native builds. The env map is a global in native builds too.");
  return 0;
}

async function docCommand(args) {
  let out = null;
  const files = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--out" || arg === "-o") {
      if (i + 1 >= args.length) {
        return cliError("Use --out with a path.", "Write boss doc file.boss --out docs/reference.md.");
      }
      out = args[i + 1];
      i += 1;
    } else if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss doc [file.boss] [--out path].");
    } else {
      files.push(arg);
    }
  }
  const toolGroups = [];
  try {
    for (const file of files) {
      toolGroups.push({ file, tools: collectTools(file) });
    }
  } catch (err) {
    console.error(errorText(err));
    return 1;
  }
  const markdown = docMarkdown({ toolGroups });
  if (out) {
    const absoluteOut = path.resolve(out);
    fs.mkdirSync(path.dirname(absoluteOut), { recursive: true });
    fs.writeFileSync(absoluteOut, markdown, "utf8");
    console.log(`Wrote ${out}`);
  } else {
    process.stdout.write(markdown);
  }
  return 0;
}

function newCommand(args) {
  let name = null;
  let template = "cli";
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--template" || arg === "-t") {
      if (i + 1 >= args.length) {
        return cliError("Use --template with cli, web, or game.", "Write boss new myapp --template web.");
      }
      template = args[i + 1];
      i += 1;
    } else if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss new name --template cli|web|game.");
    } else if (name === null) {
      name = arg;
    } else {
      return cliError("boss new takes one folder name.", "Write boss new myapp.");
    }
  }
  if (name === null) {
    return cliError("boss new needs a folder name.", "Write boss new myapp, or boss new myapp --template web.");
  }
  if (!TEMPLATES.includes(template)) {
    return cliError(
      `I do not know the template '${template}'.`,
      "Use cli, web, or game.",
    );
  }
  const target = path.resolve(process.cwd(), name);
  if (fs.existsSync(target)) {
    return cliError(
      `'${name}' already exists.`,
      "Choose a new name, or remove the old folder first.",
    );
  }
  const files = projectFiles(template);
  fs.mkdirSync(target, { recursive: true });
  for (const [fileName, content] of Object.entries(files)) {
    if (fileName === "mode") continue;
    fs.writeFileSync(path.join(target, fileName), content, "utf8");
  }
  const rel = path.join(name, "main.boss").split(path.sep).join("/");
  console.log(`Made ${rel}`);
  if (files.mode === "page" || files.mode === "game") {
    console.log(`Next: boss build ${name}/main.boss --html`);
  } else {
    console.log(`Next: boss run ${name}/main.boss`);
  }
  return 0;
}

function completeSource(source) {
  const tokens = read(source, "live");
  let depth = 0;
  let brackets = 0;
  let prev = null;
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === "EOF" || tok.kind === "NEWLINE") continue;
    if (tok.kind === "IDENT" && tok.value === "test" && tokens[i + 1] && tokens[i + 1].kind === "STRING") {
      depth += 1;
    } else if (tok.kind === "FUNCTION") {
      const isType =
        prev &&
        (prev.kind === "COLON" ||
          (prev.kind === "IDENT" && prev.value === "returns"));
      if (!isType) depth += 1;
    } else if (tok.kind === "TOOL" || tok.kind === "WHILE" || tok.kind === "FOR" || tok.kind === "TRY") {
      depth += 1;
    } else if (tok.kind === "IF") {
      if (!(prev && prev.kind === "ELSE")) depth += 1;
    } else if (tok.kind === "END") {
      depth -= 1;
    }
    if (tok.kind === "LPAREN" || tok.kind === "LBRACKET" || tok.kind === "LBRACE") brackets += 1;
    if (tok.kind === "RPAREN" || tok.kind === "RBRACKET" || tok.kind === "RBRACE") brackets -= 1;
    prev = tok;
  }
  return depth <= 0 && brackets <= 0;
}

async function createReplRuntime() {
  const source = `${runtimeFile()}\nexport const __bossReplRuntime = __bossCreateRuntime([]);\n`;
  const mod = await importBundle(source);
  return mod.__bossReplRuntime;
}

async function runRepl() {
  const runtime = await createReplRuntime();
  const readline = await import("node:readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
  });
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const replState = Object.create(null);
  let savedBindings = new Map();
  let buffer = "";

  const writeError = (err) => {
    if (err && err.isBossError && err.bossText) console.log(err.bossText);
    else if (err && typeof err.format === "function") console.log(err.format());
    else console.log(`Boss error\n${err && err.message ? err.message : String(err)}`);
  };

  const runCell = async (source) => {
    let program;
    try {
      const tokens = read(source, "live");
      program = new Parser(tokens, { file: "live", source }).parseProgram();
    } catch (err) {
      writeError(err);
      return;
    }

    const imports = new Map();
    for (const stmt of program.body) {
      if (stmt.type === "ImportStmt") {
        if (!STDLIB_MODULE_NAMES.has(stmt.path)) {
          writeError(
            new BossError(
              "The live prompt can import built-in modules only.",
              "Import a built-in module like text, or use boss run file.boss for file imports.",
              { file: "live", line: stmt.pathLoc.line, column: stmt.pathLoc.column },
              source,
            ),
          );
          return;
        }
        imports.set(stmt.alias, { kind: "builtin", name: stmt.path });
      } else if (stmt.type === "ExportStmt") {
        writeError(
          new BossError(
            "The live prompt does not support export.",
            "Put exports in a .boss file and run it with boss run.",
            { file: "live", line: stmt.loc.line, column: stmt.loc.column },
            source,
          ),
        );
        return;
      } else if (stmt.type === "ToolStmt") {
        writeError(
          new BossError(
            "The live prompt does not support tools.",
            "Put the tool in a .boss file and use boss tools or boss call.",
            { file: "live", line: stmt.loc.line, column: stmt.loc.column },
            source,
          ),
        );
        return;
      } else if (stmt.type === "TestStmt") {
        writeError(
          new BossError(
            "The live prompt does not run test blocks.",
            "Put the test in a .boss file and run boss test file.boss.",
            { file: "live", line: stmt.loc.line, column: stmt.loc.column },
            source,
          ),
        );
        return;
      }
    }

    let checker;
    try {
      checker = checkProgram(program, {
        file: "live",
        source,
        imports,
        initialBindings: savedBindings,
        allowRedeclareRoot: true,
      });
    } catch (err) {
      writeError(err);
      return;
    }

    const fileId = runtime.add_source("live", source.split(/\r?\n/));
    let compiled;
    try {
      compiled = compileReplCell(program, fileId);
    } catch (err) {
      writeError(err);
      return;
    }

    const backup = new Map(Object.entries(replState));
    const holder = {
      has: false,
      value: null,
      set(value) {
        this.has = true;
        this.value = value;
      },
    };
    try {
      const fn = new AsyncFunction("__b", "__repl", "__bossResult", compiled.code);
      await fn(runtime, replState, holder);
    } catch (err) {
      for (const key of Object.keys(replState)) delete replState[key];
      for (const [key, value] of backup) replState[key] = value;
      writeError(err);
      return;
    }
    savedBindings = checker.exportRootBindings();
    if (holder.has && holder.value !== null) {
      console.log(runtime.repr(holder.value));
    }
  };

  console.log(`Boss ${VERSION} live prompt. Type exit to quit.`);
  process.stdout.write("boss> ");
  for await (const line of rl) {
    const trimmed = line.trim();
    if (buffer === "" && (trimmed === "exit" || trimmed === ".exit")) break;
    if (buffer === "" && trimmed === "help") {
      console.log("Type Boss code and press Enter. Type exit to quit.");
      console.log("Use let, const, function, if, while, for, try, and import \"text\" as text.");
      process.stdout.write("boss> ");
      continue;
    }
    if (buffer === "" && trimmed === "") {
      process.stdout.write("boss> ");
      continue;
    }
    buffer += buffer === "" ? line : `\n${line}`;
    let complete = false;
    try {
      complete = completeSource(buffer);
    } catch (err) {
      writeError(err);
      buffer = "";
      process.stdout.write("boss> ");
      continue;
    }
    if (!complete) {
      process.stdout.write("... ");
      continue;
    }
    const source = buffer;
    buffer = "";
    await runCell(source);
    process.stdout.write("boss> ");
  }
  if (buffer.trim().length > 0) {
    console.log("");
    console.log("Boss error E011 in live at line 1, column 1");
    console.log("The input ended before the block or brackets were closed.");
    console.log("What to do: Add end or the closing bracket before you quit.");
  }
  process.stdout.write("\n");
  rl.close();
  runtime.finish();
  return 0;
}

async function withoutOutput(fn) {
  const originalWrite = process.stdout.write;
  process.stdout.write = () => true;
  try {
    return await fn();
  } finally {
    process.stdout.write = originalWrite;
  }
}

function errorForJson(err) {
  if (err && err.isBossError) {
    return {
      code: err.code || "E050",
      message: err.message,
      hint: err.hint,
      line: err.loc ? err.loc.l : null,
      column: err.loc ? err.loc.c : null,
      text: err.bossText,
    };
  }
  if (err && typeof err.format === "function") {
    return {
      code: err.code || "E010",
      message: err.message,
      hint: err.hint,
      file: err.file,
      line: err.line,
      column: err.column,
      text: err.format(),
    };
  }
  return {
    code: "E050",
    message: err && err.message ? err.message : String(err),
    hint: "Check the program and try again.",
  };
}

async function toolsCommand(file) {
  let mod = null;
  try {
    const compiled = compileFile(file, { mode: "run" });
    mod = await importBundle(compiled.code);
    await withoutOutput(async () => {
      await mod.bossInit();
    });
    const tools = mod.bossTools();
    console.log(JSON.stringify({ tools }, null, 2));
    return 0;
  } catch (err) {
    console.error(errorText(err));
    return 1;
  } finally {
    if (mod && typeof mod.bossFinish === "function") {
      try {
        mod.bossFinish();
      } catch (_err) {
        // Nothing to close.
      }
    }
  }
}

async function callCommand(args) {
  if (args.length !== 3) {
    return cliError(
      "boss call needs a file, a tool name, and a JSON input.",
      `Write boss call examples/agent.boss add_numbers '{"a": 2, "b": 3}'.`,
    );
  }
  const [file, toolName, jsonText] = args;
  let input;
  try {
    input = JSON.parse(jsonText);
  } catch (_err) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          error: {
            code: "E040",
            message: "The tool input is not valid JSON.",
            hint: 'Send JSON like {"a": 2, "b": 3}. Use double quotes for keys and text.',
          },
        },
        null,
        2,
      ),
    );
    return 1;
  }
  let mod = null;
  try {
    const compiled = compileFile(file, { mode: "run" });
    mod = await importBundle(compiled.code);
    const result = await withoutOutput(async () => {
      await mod.bossInit();
      return await mod.bossCallTool(toolName, input);
    });
    console.log(JSON.stringify({ ok: true, result }, null, 2));
    return 0;
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: errorForJson(err) }, null, 2));
    return 1;
  } finally {
    if (mod && typeof mod.bossFinish === "function") {
      try {
        mod.bossFinish();
      } catch (_err) {
        // Nothing to close.
      }
    }
  }
}

function testCacheHash(compiled) {
  const hash = crypto.createHash("sha256");
  hash.update(`${CACHE_VERSION}\n${VERSION}\n`);
  hash.update(runtimeFile());
  for (const module of compiled.modules) {
    hash.update(`\n---${module.name}---\n`);
    hash.update(module.source);
  }
  return hash.digest("hex");
}

async function testCommand(args) {
  let noCache = false;
  const files = [];
  for (const arg of args) {
    if (arg === "--no-cache") noCache = true;
    else if (arg.startsWith("--")) {
      return cliError(`I do not know the option '${arg}'.`, "Write boss test file.boss.");
    } else files.push(arg);
  }
  if (files.length === 0) {
    return cliError("boss test needs a .boss file.", "Write boss test file.boss.");
  }
  let status = 0;
  for (const file of files) {
    let compiled;
    try {
      compiled = compileFile(file, { mode: "test" });
    } catch (err) {
      console.error(errorText(err));
      status = 1;
      continue;
    }
    if (compiled.tests.length === 0) {
      console.error(
        formatBossError(
          file,
          1,
          1,
          "No test blocks were found in this file.",
          'Add a test block, like test "name" and close it with end.',
          null,
          "E080",
        ),
      );
      status = 1;
      continue;
    }
    const hash = testCacheHash(compiled);
    const cacheDir = path.join(process.cwd(), ".boss-cache", "tests");
    const cacheFile = path.join(cacheDir, `${hash}.json`);
    if (!noCache && fs.existsSync(cacheFile)) {
      try {
        const saved = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (saved && saved.hash === hash && saved.failed === 0) {
          console.log(`SKIP ${file} (unchanged since last pass)`);
          continue;
        }
      } catch (_err) {
        // A broken cache file is ignored.
      }
    }
    let mod;
    try {
      mod = await importBundle(compiled.code);
    } catch (err) {
      console.error(errorText(err));
      status = 1;
      continue;
    }
    console.log(`Boss test ${file}`);
    let passed = 0;
    let failed = 0;
    for (let i = 0; i < compiled.tests.length; i += 1) {
      const test = compiled.tests[i];
      try {
        await withoutOutput(async () => {
          await mod.bossRunTest(i);
        });
        passed += 1;
        console.log(`PASS ${test.name}`);
      } catch (err) {
        failed += 1;
        console.log(`FAIL ${test.name}`);
        console.log(errorText(err));
      }
    }
    const word = compiled.tests.length === 1 ? "test" : "tests";
    console.log(`${compiled.tests.length} ${word}: ${passed} passed, ${failed} failed`);
    if (failed > 0) {
      status = 1;
    } else if (!noCache) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(
          cacheFile,
          JSON.stringify(
            {
              file,
              hash,
              passed,
              failed,
              tests: compiled.tests.map((item) => item.name),
              time: new Date().toISOString(),
            },
            null,
            2,
          ),
          "utf8",
        );
      } catch (_err) {
        // A cache that cannot be written does not stop the tests.
      }
    }
  }
  return status;
}

export async function main(argv) {
  if (argv.length === 0 || argv[0] === "help" || argv[0] === "--help" || argv[0] === "-h") {
    process.stdout.write(helpText());
    return 0;
  }
  const command = argv[0];
  const rest = argv.slice(1);

  if (command === "version" || command === "--version") {
    console.log(`Boss ${VERSION}`);
    return 0;
  }
  if (command === "run") {
    let native = false;
    const files = [];
    for (const arg of rest) {
      if (arg === "--native" || arg === "-n") native = true;
      else if (arg.startsWith("--")) {
        return cliError(`I do not know the option '${arg}'.`, "Write boss run file.boss, or boss run file.boss --native.");
      } else {
        files.push(arg);
      }
    }
    if (files.length !== 1) {
      return cliError("boss run needs one .boss file.", "Write boss run file.boss.");
    }
    if (native) return await runNative(files[0]);
    return await runFile(files[0]);
  }
  if (command === "check") {
    return await checkFiles(rest);
  }
  if (command === "build") {
    return await buildFile(rest);
  }
  if (command === "test") {
    return await testCommand(rest);
  }
  if (command === "fmt") {
    return formatCommand(rest);
  }
  if (command === "lint") {
    return lintCommand(rest);
  }
  if (command === "fix") {
    return fixCommand(rest);
  }
  if (command === "explain") {
    return explainCommand(rest);
  }
  if (command === "doc") {
    return await docCommand(rest);
  }
  if (command === "new") {
    return newCommand(rest);
  }
  if (command === "list-modules") {
    return listModulesCommand(rest);
  }
  if (command === "repl") {
    if (rest.length > 0) {
      return cliError("boss repl takes no arguments.", "Write boss repl.");
    }
    return await runRepl();
  }
  if (command === "tools") {
    if (rest.length !== 1) {
      return cliError("boss tools needs one .boss file.", "Write boss tools file.boss.");
    }
    return await toolsCommand(rest[0]);
  }
  if (command === "call") {
    return await callCommand(rest);
  }
  return cliError(
    `I do not know the command '${command}'.`,
    "Use boss run, boss build, boss test, boss repl, boss tools, or boss call. Run boss help for examples.",
  );
}

const code = await main(process.argv.slice(2));
process.exitCode = code;
