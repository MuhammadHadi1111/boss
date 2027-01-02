import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ROOT,
  expectBossError,
  makeProject,
  runBoss,
  runNode,
} from "./helpers.js";

test("help, version and command-line errors behave well", () => {
  const help = runBoss(["help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Boss 1\.0\.0/);
  assert.match(help.stdout, /boss run file\.boss/);
  assert.match(help.stdout, /boss build file\.boss --html/);
  assert.match(help.stdout, /boss repl/);
  assert.equal(runBoss([]).stdout, help.stdout);
  assert.equal(runBoss(["--help"]).stdout, help.stdout);
  assert.equal(runBoss(["-h"]).stdout, help.stdout);

  const version = runBoss(["version"]);
  assert.equal(version.status, 0);
  assert.equal(version.stdout, "Boss 1.0.0\n");
  assert.equal(runBoss(["--version"]).stdout, "Boss 1.0.0\n");

  const cases = [
    [["nope"], /I do not know the command 'nope'\./],
    [["run"], /boss run needs one \.boss file\./],
    [["run", "a.boss", "b.boss"], /boss run needs one \.boss file\./],
    [["build"], /boss build needs a \.boss file\./],
    [["build", "a.boss", "--nope"], /I do not know the option '--nope'\./],
    [["build", "a.boss", "--out"], /Use --out with a path\./],
    [["build", "a.boss", "b.boss"], /boss build takes one \.boss file\./],
    [["repl", "extra"], /boss repl takes no arguments\./],
    [["tools"], /boss tools needs one \.boss file\./],
    [["call", "a.boss"], /boss call needs a file, a tool name, and a JSON input\./],
  ];
  for (const [args, pattern] of cases) {
    const result = runBoss(args);
    assert.equal(result.status, 2, `for ${args.join(" ")}`);
    assert.match(result.stderr, /^Boss error E070 in command line at line 1, column 1/);
    assert.match(result.stderr, pattern);
    assert.match(result.stderr, /What to do: /);
    assert.equal(result.stdout, "");
  }
});

test("boss run reports missing files and wrong file endings", () => {
  const project = makeProject({ "notes.txt": "hello" });
  try {
    const missing = runBoss(["run", project.file("missing.boss")]);
    expectBossError(assert, missing, [/I cannot read the file/, /Check that the file exists and the path is correct\./]);
    assert.equal(missing.stdout, "");
    assert.doesNotMatch(missing.stderr, /\n\s+at /);

    const wrong = runBoss(["run", project.file("notes.txt")]);
    expectBossError(assert, wrong, [/Boss files end with \.boss\./, /Rename the file/]);
  } finally {
    project.cleanup();
  }
});

test("boss build writes JavaScript that Node can run", () => {
  const project = makeProject({
    "main.boss": 'print("built hi")\nfunction add(a, b)\n  return a + b\nend\nprint(add(2, 3))\n',
  });
  try {
    const build = runBoss(["build", "main.boss"], { cwd: project.dir });
    assert.equal(build.status, 0, build.stderr);
    assert.equal(build.stdout, "Wrote main.js\n");
    const jsPath = project.file("main.js");
    assert.ok(fs.existsSync(jsPath));
    const code = fs.readFileSync(jsPath, "utf8");
    assert.match(code, /__bossCreateRuntime/);
    const run = runNode(["main.js"], { cwd: project.dir });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "built hi\n5\n");
  } finally {
    project.cleanup();
  }
});

test("boss build --html writes a safe ready page and --out makes folders", () => {
  const project = makeProject({
    "main.boss":
      'import "page" as page\n' +
      'page.set_title("My page")\n' +
      'let title = page.create("h1")\n' +
      'page.set_text(title, "</script><b>Hello</b>")\n' +
      'page.append(page.body(), title)\n',
  });
  try {
    const build = runBoss(["build", "main.boss", "--html"], { cwd: project.dir });
    assert.equal(build.status, 0, build.stderr);
    assert.equal(build.stdout, "Wrote main.html\n");
    const html = fs.readFileSync(project.file("main.html"), "utf8");
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /<script type="module">/);
    assert.match(html, /<title>main<\/title>/);
    assert.equal((html.match(/<\/script>/g) || []).length, 1);
    assert.match(html, /<\\\/script>/);

    const custom = runBoss(
      ["build", "main.boss", "--html", "--out", "nested/deep/page.html"],
      { cwd: project.dir },
    );
    assert.equal(custom.status, 0, custom.stderr);
    assert.equal(custom.stdout, "Wrote nested/deep/page.html\n");
    assert.ok(fs.existsSync(project.file("nested/deep/page.html")));

    const short = runBoss(["build", "main.boss", "-o", "short.js"], { cwd: project.dir });
    assert.equal(short.status, 0, short.stderr);
    assert.ok(fs.existsSync(project.file("short.js")));
  } finally {
    project.cleanup();
  }
});

test("a failed build prints a Boss error and keeps the old output file", () => {
  const project = makeProject({
    "bad.boss": 'print("before")\nlet x = \n',
    "out.js": "keep me\n",
  });
  try {
    const result = runBoss(["build", "bad.boss", "--out", "out.js"], { cwd: project.dir });
    expectBossError(assert, result, [/at line 2/, /What to do: /]);
    assert.equal(fs.readFileSync(project.file("out.js"), "utf8"), "keep me\n");
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  } finally {
    project.cleanup();
  }
});

test("boss build works for a program with tool blocks and modules", () => {
  const project = makeProject({
    "lib.boss": 'export function greet(name: text) returns text\n  return "Hi, {name}!"\nend\n',
    "main.boss":
      'import "./lib.boss" as lib\n' +
      'print(lib.greet("Mina"))\n' +
      'tool "shout" with "Shout text."\n' +
      '  input message: text, "The text."\n' +
      '  returns text\n' +
      '  return lib.greet(message)\n' +
      "end\n",
  });
  try {
    const build = runBoss(["build", "main.boss", "--out", "out/app.js"], { cwd: project.dir });
    assert.equal(build.status, 0, build.stderr);
    const script =
      "const m = await import('./out/app.js');" +
      "await m.bossInit();" +
      "console.log(JSON.stringify(m.bossTools().map(t => t.name)));" +
      "console.log(await m.bossCallTool('shout', {message: 'Ola'}));";
    const run = runNode(["--input-type=module", "-e", script], { cwd: project.dir });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'Hi, Mina!\n["shout"]\nHi, Ola!\n');
  } finally {
    project.cleanup();
  }
});

test("boss repl keeps values, prints values and handles blocks", () => {
  const result = runBoss(["repl"], {
    input:
      "1 + 2\n" +
      'let name = "Mina"\n' +
      'let greeting = "Hi, {name}!"\n' +
      "greeting\n" +
      "function twice(n)\n" +
      "  return n * 2\n" +
      "end\n" +
      "twice(21)\n" +
      "let count = 1\n" +
      "count = count + 1\n" +
      "count\n" +
      "let count = 10\n" +
      "count\n" +
      "exit\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Boss 1\.0\.0 live prompt\. Type exit to quit\./);
  assert.match(result.stdout, /boss> 3\n/);
  assert.match(result.stdout, /boss> "Hi, Mina!"\n/);
  assert.match(result.stdout, /boss> 42\n/);
  assert.match(result.stdout, /boss> 2\n/);
  assert.match(result.stdout, /boss> 10\n/);
  assert.match(result.stdout, /\.\.\. /);
  assert.doesNotMatch(result.stdout, /Boss error/);
  assert.equal(result.stderr, "");
});

test("boss repl continues after errors and rolls back a failed cell", () => {
  const result = runBoss(["repl"], {
    input:
      "const limit = 5\n" +
      "limit = 6\n" +
      "missing_name\n" +
      "let x = 1\n" +
      "let y = 1 / 0\n" +
      "y\n" +
      "x + 1\n" +
      "if 1\n" +
      '  print("no")\n' +
      "end\n" +
      "x\n" +
      "exit\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /cannot change 'limit' because it is const/);
  assert.match(result.stdout, /I cannot find the name 'missing_name'\./);
  assert.match(result.stdout, /You cannot divide by zero\./);
  assert.match(result.stdout, /I cannot find the name 'y'\./);
  assert.match(result.stdout, /An if condition must be true or false, but this value is number\./);
  assert.match(result.stdout, /boss> 2\n/);
  assert.match(result.stdout, /boss> 1\n/);
  assert.match(result.stdout, /Boss error E\d{3} in live at line 1, column 1/);
  assert.equal(result.stderr, "");
});

test("boss repl handles loops, built-in imports and refused features", () => {
  const result = runBoss(["repl"], {
    input:
      "let total = 0\n" +
      "for i in 1 to 4\n" +
      "  if i % 2 == 0\n" +
      "    total = total + i\n" +
      "  end\n" +
      "end\n" +
      "total\n" +
      'import "text" as text\n' +
      'text.upper("hi")\n' +
      'import "./lib.boss" as lib\n' +
      "export const n = 1\n" +
      'tool "x" with "x."\n' +
      "end\n" +
      "total\n" +
      "exit\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /boss> 6\n/);
  assert.match(result.stdout, /boss> "HI"\n/);
  assert.match(result.stdout, /The live prompt can import built-in modules only\./);
  assert.match(result.stdout, /The live prompt does not support export\./);
  assert.match(result.stdout, /The live prompt does not support tools\./);
  assert.equal((result.stdout.match(/boss> 6\n/g) || []).length, 2);
  assert.equal(result.stderr, "");
});

test("boss repl reports input that ends before a block is closed", () => {
  const result = runBoss(["repl"], {
    input: "if true\n  print(1)\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /The input ended before the block or brackets were closed\./);
  assert.match(result.stdout, /What to do: Add end or the closing bracket before you quit\./);
});

test("boss tools prints JSON schemas for the agent example", () => {
  const result = runBoss(["tools", "examples/agent.boss"]);
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.deepEqual(
    parsed.tools.map((tool) => tool.name),
    ["add_numbers", "shout", "sum_numbers"],
  );
  const [add, shout, sum] = parsed.tools;
  assert.equal(add.description, "Add two numbers.");
  assert.deepEqual(add.inputSchema.required, ["a", "b"]);
  assert.deepEqual(add.inputSchema.properties.a, {
    description: "The first number.",
    type: "number",
  });
  assert.equal(add.inputSchema.additionalProperties, false);
  assert.deepEqual(add.outputSchema, { type: "number" });
  assert.deepEqual(shout.outputSchema, { type: "string" });
  assert.deepEqual(sum.inputSchema.properties.numbers, {
    description: "The numbers to add.",
    type: "array",
  });

  const empty = runBoss(["tools", "examples/hello.boss"]);
  assert.equal(empty.status, 0, empty.stderr);
  assert.deepEqual(JSON.parse(empty.stdout), { tools: [] });
});

test("boss call runs tools and returns JSON results", () => {
  const add = runBoss(["call", "examples/agent.boss", "add_numbers", '{"a": 2, "b": 3}']);
  assert.equal(add.status, 0, add.stderr);
  assert.deepEqual(JSON.parse(add.stdout), { ok: true, result: 5 });

  const shout = runBoss(["call", "examples/agent.boss", "shout", '{"message": "hello"}']);
  assert.equal(shout.status, 0, shout.stderr);
  assert.deepEqual(JSON.parse(shout.stdout), { ok: true, result: "HELLO!" });

  const sum = runBoss(["call", "examples/agent.boss", "sum_numbers", '{"numbers": [1, 2, 3.5]}']);
  assert.equal(sum.status, 0, sum.stderr);
  assert.deepEqual(JSON.parse(sum.stdout), { ok: true, result: 6.5 });
});

test("boss call returns clear JSON errors and exits 1", () => {
  const cases = [
    [
      ["examples/agent.boss", "add_numbers", '{"a": "x", "b": 3}'],
      /Input 'a' for tool 'add_numbers' needs a number, but it got text\./,
      /Send a number value/,
    ],
    [
      ["examples/agent.boss", "nope", "{}"],
      /I cannot find the tool 'nope'\./,
      /Use one of these tools: add_numbers, shout, sum_numbers\./,
    ],
    [
      ["examples/agent.boss", "add_numbers", "{bad"],
      /The tool input is not valid JSON\./,
      /Send JSON like/,
    ],
    [
      ["examples/agent.boss", "add_numbers", '{"a": 2}'],
      /The tool 'add_numbers' needs an input named 'b'\./,
      /Add "b" to the JSON input\./,
    ],
    [
      ["examples/agent.boss", "add_numbers", '{"a": 2, "b": 3, "c": 1}'],
      /The tool 'add_numbers' has no input named 'c'\./,
      /Use these input names: a, b\./,
    ],
    [
      ["examples/agent.boss", "add_numbers", "[]"],
      /The input for tool 'add_numbers' must be a JSON object with named values\./,
      /Send input like/,
    ],
  ];
  for (const [args, message, hint] of cases) {
    const result = runBoss(["call", ...args]);
    assert.equal(result.status, 1, `for ${args.join(" ")}`);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.ok, false);
    assert.match(parsed.error.message, message);
    assert.match(parsed.error.hint, hint);
    assert.equal(result.stderr, "");
  }
});

test("tools return lists and maps, validate nested input and report duplicate names", () => {
  const project = makeProject({
    "stats.boss":
      'print("loading tools")\n' +
      'tool "stats" with "Make stats."\n' +
      '  input numbers: list, "The numbers."\n' +
      "  returns map\n" +
      "  let total = 0\n" +
      "  for n in numbers\n" +
      "    total = total + n\n" +
      "  end\n" +
      "  return {count: len(numbers), total: total}\n" +
      "end\n" +
      'tool "pair" with "Make a pair."\n' +
      '  input first: text, "First."\n' +
      '  input second: number, "Second."\n' +
      "  return [first, second]\n" +
      "end\n",
    "dup.boss":
      'tool "same" with "One."\n  return 1\nend\n' +
      'tool "same" with "Two."\n  return 2\nend\n',
    "lib1.boss": 'tool "shared" with "One."\n  return 1\nend\n',
    "lib2.boss": 'tool "shared" with "Two."\n  return 2\nend\n',
    "both.boss":
      'import "./lib1.boss" as one\n' +
      'import "./lib2.boss" as two\n' +
      'print("loaded")\n',
  });
  try {
    const ok = runBoss(["call", project.file("stats.boss"), "stats", '{"numbers": [1, 2, 3, 4]}']);
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout), {
      ok: true,
      result: { count: 4, total: 10 },
    });

    const pair = runBoss(["call", project.file("stats.boss"), "pair", '{"first": "a", "second": 2}']);
    assert.equal(pair.status, 0, pair.stderr);
    assert.deepEqual(JSON.parse(pair.stdout), { ok: true, result: ["a", 2] });

    const tools = runBoss(["tools", project.file("stats.boss")]);
    assert.equal(tools.status, 0, tools.stderr);
    const toolList = JSON.parse(tools.stdout).tools;
    assert.equal(toolList.find((t) => t.name === "pair").outputSchema, undefined);

    const wrongNested = runBoss(["call", project.file("stats.boss"), "stats", '{"numbers": {"a": 1}}']);
    assert.equal(wrongNested.status, 1);
    const wrongParsed = JSON.parse(wrongNested.stdout);
    assert.match(wrongParsed.error.message, /needs a list, but it got map/);

    const dup = runBoss(["run", project.file("dup.boss")]);
    expectBossError(assert, dup, [/The tool name 'same' is used twice\./]);

    const cross = runBoss(["run", project.file("both.boss")]);
    expectBossError(assert, cross, [/The tool name 'shared' is used twice\./]);

    const compileError = runBoss(["call", project.file("bad.boss"), "x", "{}"]);
    assert.equal(compileError.status, 1);
    const compileParsed = JSON.parse(compileError.stdout);
    assert.equal(compileParsed.ok, false);
    assert.match(compileParsed.error.message, /I cannot read the file/);
  } finally {
    project.cleanup();
  }
});

test("hello example runs and prints the expected line", () => {
  const result = runBoss(["run", "examples/hello.boss"], { cwd: ROOT });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Hello, world!\n");
  assert.equal(result.stderr, "");
});

test("calculator example works with piped input and catches mistakes", () => {
  const result = runBoss(["run", "examples/calculator.boss"], {
    input: "7 * 6\n10 / 0\nbad\nnope + 2\n2 + 2\nquit\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Boss calculator\. Type a sum like 7 \* 6, or type quit\./);
  assert.match(result.stdout, /> 7 \* 6 = 42/);
  assert.match(result.stdout, /Oops: You cannot divide by zero\./);
  assert.match(result.stdout, /Oops: Write a sum with spaces, like 7 \* 6\./);
  assert.match(result.stdout, /Oops: number could not read "nope" as a number\./);
  assert.match(result.stdout, /> 2 \+ 2 = 4/);
  assert.match(result.stdout, /Bye!\n$/);
  assert.equal(result.stderr, "");
});

test("calculator example reports missing input as a friendly error", () => {
  const result = runBoss(["run", "examples/calculator.boss"], { input: "" });
  expectBossError(assert, result, [
    /There is no more input to read\./,
    /Give the program another line of input/,
  ]);
});

test("all browser examples build to HTML", () => {
  for (const name of ["website", "todo", "game"]) {
    const project = makeProject({});
    try {
      const out = project.file(`${name}.html`);
      const build = runBoss(["build", `examples/${name}.boss`, "--html", "--out", out]);
      assert.equal(build.status, 0, build.stderr);
      assert.match(build.stdout, new RegExp(`^Wrote `));
      const html = fs.readFileSync(out, "utf8");
      assert.match(html, /^<!doctype html>/);
      assert.match(html, /<script type="module">/);
      assert.match(html, /__bossCreateRuntime/);
      assert.doesNotMatch(html, /^\s*import\s+[^\n]*\.boss/m);
      assert.equal((html.match(/<\/script>/g) || []).length, 1);
    } finally {
      project.cleanup();
    }
  }
});

test("every example file has the .boss ending and the examples folder has six of them", () => {
  const names = fs
    .readdirSync(path.join(ROOT, "examples"))
    .filter((name) => name.endsWith(".boss"))
    .sort();
  assert.deepEqual(names, [
    "agent.boss",
    "calculator.boss",
    "game.boss",
    "hello.boss",
    "todo.boss",
    "website.boss",
  ]);
});
