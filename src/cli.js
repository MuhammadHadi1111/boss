import fs from "node:fs";
import path from "node:path";
import { BossError } from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import { checkProgram } from "./checker.js";
import { compileFile, compileReplCell, runtimeFile } from "./compiler.js";
import { STDLIB_MODULE_NAMES } from "./stdlib.js";

const VERSION = "1.0.0";

function helpText() {
  return `Boss ${VERSION}

Usage:
  boss run file.boss                 Run a Boss program on Node.js.
  boss build file.boss               Write a JavaScript file next to the source.
  boss build file.boss --html        Write a ready HTML page.
  boss build file.boss --out path    Write to a chosen path.
  boss repl                          Open the live prompt.
  boss tools file.boss               Print the tool list as JSON.
  boss call file.boss name json      Call one tool and print JSON.
  boss help                          Show this help.
  boss version                       Show the version.

Give example commands:
  boss run examples/hello.boss
  boss build examples/todo.boss --html
  boss run examples/agent.boss
`;
}

function cliError(message, hint) {
  const text = `Boss error in command line at line 1, column 1\n${message}\nWhat to do: ${hint}`;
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
  let out = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--html") html = true;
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
  return { file, html, out };
}

async function buildFile(args) {
  const parsed = parseBuildArgs(args);
  if (parsed.error) {
    return cliError(parsed.error, "Use boss build file.boss [--html] [--out path].");
  }
  const { file, html, out } = parsed;
  let compiled;
  try {
    compiled = compileFile(file, { mode: "build" });
  } catch (err) {
    console.error(errorText(err));
    return 1;
  }
  const ext = path.extname(file);
  const base = ext ? file.slice(0, -ext.length) : file;
  const outPath = out || `${base}${html ? ".html" : ".js"}`;
  const absoluteOut = path.resolve(outPath);
  const title = path.basename(base);
  const content = html ? htmlPage(compiled.code, title) : compiled.code;
  fs.mkdirSync(path.dirname(absoluteOut), { recursive: true });
  fs.writeFileSync(absoluteOut, content, "utf8");
  console.log(`Wrote ${outPath}`);
  return 0;
}

function completeSource(source) {
  const tokens = read(source, "live");
  let depth = 0;
  let brackets = 0;
  let prev = null;
  for (const tok of tokens) {
    if (tok.kind === "EOF" || tok.kind === "NEWLINE") continue;
    if (tok.kind === "FUNCTION") {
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
    console.log("Boss error in live at line 1, column 1");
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
      message: err.message,
      hint: err.hint,
      line: err.loc ? err.loc.l : null,
      column: err.loc ? err.loc.c : null,
      text: err.bossText,
    };
  }
  if (err && typeof err.format === "function") {
    return {
      message: err.message,
      hint: err.hint,
      file: err.file,
      line: err.line,
      column: err.column,
      text: err.format(),
    };
  }
  return {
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
    if (rest.length !== 1) {
      return cliError("boss run needs one .boss file.", "Write boss run file.boss.");
    }
    return await runFile(rest[0]);
  }
  if (command === "build") {
    return await buildFile(rest);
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
    "Use boss run, boss build, boss repl, boss tools, or boss call. Run boss help for examples.",
  );
}

const code = await main(process.argv.slice(2));
process.exitCode = code;
