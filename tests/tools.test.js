import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeProject, runBoss, runNode } from "./helpers.js";

test("test blocks pass, fail clearly, and use the skip-when-unchanged cache", () => {
  const project = makeProject({
    "lib.boss": "export function double(n: number) returns number\n  return n * 2\nend\n",
    "pass.boss":
      'import "./lib.boss" as lib\n' +
      'print("top level print")\n' +
      'test "double works"\n' +
      "  check_equal(lib.double(2), 4)\n" +
      "end\n" +
      'test "check works"\n' +
      '  check(lib.double(3) == 6, "double three is six")\n' +
      "end\n",
    "fail.boss":
      'test "good one"\n' +
      "  check_equal(2 + 2, 4)\n" +
      "end\n" +
      'test "bad one"\n' +
      '  check_equal(2 + 2, 5, "two plus two")\n' +
      "end\n",
    "check_fail.boss": 'test "check false"\n  check(false, "this is false")\nend\n',
    "notests.boss": 'print("hi")\n',
  });
  try {
    const first = runBoss(["test", "pass.boss"], { cwd: project.dir });
    assert.equal(first.status, 0, first.stderr);
    assert.equal(
      first.stdout,
      "Boss test pass.boss\nPASS double works\nPASS check works\n2 tests: 2 passed, 0 failed\n",
    );
    assert.doesNotMatch(first.stdout, /top level print/);
    assert.ok(fs.existsSync(path.join(project.dir, ".boss-cache", "tests")));

    const cached = runBoss(["test", "pass.boss"], { cwd: project.dir });
    assert.equal(cached.status, 0, cached.stderr);
    assert.equal(cached.stdout, "SKIP pass.boss (unchanged since last pass)\n");

    fs.appendFileSync(project.file("lib.boss"), "# changed helper\n");
    const changed = runBoss(["test", "pass.boss"], { cwd: project.dir });
    assert.equal(changed.status, 0, changed.stderr);
    assert.match(changed.stdout, /^Boss test pass\.boss\nPASS double works/);
    assert.doesNotMatch(changed.stdout, /SKIP/);

    const noCache = runBoss(["test", "pass.boss", "--no-cache"], { cwd: project.dir });
    assert.equal(noCache.status, 0, noCache.stderr);
    assert.doesNotMatch(noCache.stdout, /SKIP/);
    assert.match(noCache.stdout, /PASS double works/);

    const run = runBoss(["run", "pass.boss"], { cwd: project.dir });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "top level print\n");

    for (let round = 0; round < 2; round += 1) {
      const failed = runBoss(["test", "fail.boss"], { cwd: project.dir });
      assert.equal(failed.status, 1);
      assert.match(failed.stdout, /^Boss test fail\.boss\nPASS good one\nFAIL bad one\n/);
      assert.match(failed.stdout, /Boss error E080 in fail\.boss/);
      assert.match(failed.stdout, /two plus two \(expected 5, but got 4\.\)/);
      assert.match(failed.stdout, /What to do: /);
      assert.match(failed.stdout, /2 tests: 1 passed, 1 failed/);
      assert.doesNotMatch(failed.stdout, /SKIP/);
    }

    const checkFailed = runBoss(["test", "check_fail.boss"], { cwd: project.dir });
    assert.equal(checkFailed.status, 1);
    assert.match(checkFailed.stdout, /FAIL check false/);
    assert.match(checkFailed.stdout, /this is false/);
    assert.match(checkFailed.stdout, /E080/);

    const none = runBoss(["test", "notests.boss"], { cwd: project.dir });
    assert.equal(none.status, 1);
    assert.match(none.stderr, /^Boss error E080 in /);
    assert.match(none.stderr, /No test blocks were found/);
    assert.match(none.stderr, /What to do: /);

    const missing = runBoss(["test", "nope.boss"], { cwd: project.dir });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^Boss error E060 in /);

    const badArgs = runBoss(["test"], { cwd: project.dir });
    assert.equal(badArgs.status, 2);
    assert.match(badArgs.stderr, /^Boss error E070 in command line/);
  } finally {
    project.cleanup();
  }
});

test("boss fmt formats files, checks without writing, and reports syntax errors", () => {
  const project = makeProject({
    "messy.boss":
      "function add(a, b)\n" +
      "return a + b\n" +
      "end\n" +
      "\n\n" +
      "# pick\n" +
      "if true\n" +
      'print("yes")\n' +
      "else if false\n" +
      'print("no")\n' +
      "else\n" +
      'print("other")\n' +
      "end\n" +
      "let items = [\n" +
      "1,\n" +
      "2\n" +
      "]\n" +
      "print(add(1, 2), items)\n",
    "bad.boss": "if true\n",
  });
  try {
    const before = runBoss(["fmt", "messy.boss", "--check"], { cwd: project.dir });
    assert.equal(before.status, 1);
    assert.match(before.stdout, /needs formatting/);
    assert.equal(fs.readFileSync(project.file("messy.boss"), "utf8").includes("function add(a, b)\nreturn"), true);

    const formatted = runBoss(["fmt", "messy.boss"], { cwd: project.dir });
    assert.equal(formatted.status, 0, formatted.stderr);
    assert.equal(formatted.stdout, "Formatted messy.boss.\n");
    assert.equal(
      fs.readFileSync(project.file("messy.boss"), "utf8"),
      "function add(a, b)\n" +
        "  return a + b\n" +
        "end\n" +
        "\n" +
        "# pick\n" +
        "if true\n" +
        '  print("yes")\n' +
        "else if false\n" +
        '  print("no")\n' +
        "else\n" +
        '  print("other")\n' +
        "end\n" +
        "let items = [\n" +
        "  1,\n" +
        "  2\n" +
        "]\n" +
        "print(add(1, 2), items)\n",
    );

    const check = runBoss(["fmt", "messy.boss", "--check"], { cwd: project.dir });
    assert.equal(check.status, 0, check.stderr);
    assert.equal(check.stdout, "messy.boss is formatted.\n");

    const again = runBoss(["fmt", "messy.boss"], { cwd: project.dir });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(again.stdout, "messy.boss is already formatted.\n");

    const run = runBoss(["run", "messy.boss"], { cwd: project.dir });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "yes\n3 [1, 2]\n");

    const bad = runBoss(["fmt", "bad.boss"], { cwd: project.dir });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /^Boss error E011 in bad\.boss/);
    assert.match(bad.stderr, /missing end/);

    const badArgs = runBoss(["fmt"], { cwd: project.dir });
    assert.equal(badArgs.status, 2);
  } finally {
    project.cleanup();
  }
});

test("boss lint shows W001 to W004 warnings without failing", () => {
  const project = makeProject({
    "lintme.boss":
      "function unused_fn()\n" +
      "end\n" +
      "let count = 1\n" +
      "if true\n" +
      "  let count = 2\n" +
      "  print(count)\n" +
      "end\n" +
      "try\n" +
      "  print(1)\n" +
      "catch problem\n" +
      "end\n",
    "clean.boss": 'let name = "Mina"\nprint(name)\n',
    "broken.boss": "let x = 1;\n",
  });
  try {
    const result = runBoss(["lint", "lintme.boss"], { cwd: project.dir });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^Lint warnings in lintme\.boss:/);
    assert.match(result.stdout, /lintme\.boss:1:10: W001 The name 'unused_fn' is never used/);
    assert.match(result.stdout, /W001 The name 'count' is never used/);
    assert.match(result.stdout, /lintme\.boss:5:7: W002 The name 'count' hides another name/);
    assert.match(result.stdout, /W003 This function block is empty/);
    assert.match(result.stdout, /lintme\.boss:10:7: W004 This catch block does nothing/);

    const clean = runBoss(["lint", "clean.boss"], { cwd: project.dir });
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(clean.stdout, "clean.boss: no warnings.\n");

    const broken = runBoss(["lint", "broken.boss"], { cwd: project.dir });
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /^Boss error E010 in broken\.boss/);

    const badArgs = runBoss(["lint"], { cwd: project.dir });
    assert.equal(badArgs.status, 2);
  } finally {
    project.cleanup();
  }
});

test("boss check checks types and syntax but does not run the program", () => {
  const project = makeProject({
    "ok.boss": 'print("should not run")\n',
    "bad.boss": 'let x: number = "a"\n',
    "syntax.boss": "let x = \n",
  });
  try {
    const ok = runBoss(["check", "ok.boss"], { cwd: project.dir });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.stdout, "ok.boss is OK.\n");
    assert.doesNotMatch(ok.stdout, /should not run/);

    const bad = runBoss(["check", "bad.boss"], { cwd: project.dir });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /^Boss error E030 in bad\.boss/);

    const syntax = runBoss(["check", "syntax.boss"], { cwd: project.dir });
    assert.equal(syntax.status, 1);
    assert.match(syntax.stderr, /^Boss error E010 in syntax\.boss/);

    const none = runBoss(["check"], { cwd: project.dir });
    assert.equal(none.status, 2);
    assert.match(none.stderr, /^Boss error E070 in command line/);
  } finally {
    project.cleanup();
  }
});

test("boss doc writes Markdown for modules and tools", () => {
  const modules = runBoss(["doc"]);
  assert.equal(modules.status, 0, modules.stderr);
  assert.match(modules.stdout, /^# Boss reference/);
  assert.match(modules.stdout, /## Global functions/);
  assert.match(modules.stdout, /### text/);
  assert.match(modules.stdout, /### date/);
  assert.match(modules.stdout, /### regex/);
  assert.match(modules.stdout, /`date\.parse\(text: text\)` \| map/);
  assert.match(modules.stdout, /`regex\.test\(text: text, pattern: text, flags\?: text\)`/);
  assert.match(modules.stdout, /`check_equal\(actual: any, expected: any, message\?: text\)`/);

  const withTools = runBoss(["doc", "examples/agent.boss"]);
  assert.equal(withTools.status, 0, withTools.stderr);
  assert.match(withTools.stdout, /## Tools in examples\/agent\.boss/);
  assert.match(withTools.stdout, /### add_numbers/);
  assert.match(withTools.stdout, /Add two numbers\./);
  assert.match(withTools.stdout, /\| `a` \| number \| The first number\. \|/);

  const project = makeProject({
    "tools.boss":
      'tool "shout" with "Shout text."\n' +
      '  input message: text, "The text."\n' +
      "  returns text\n" +
      "  return message\n" +
      "end\n",
  });
  try {
    const out = runBoss(["doc", "tools.boss", "--out", "ref.md"], { cwd: project.dir });
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, "Wrote ref.md\n");
    const markdown = fs.readFileSync(project.file("ref.md"), "utf8");
    assert.match(markdown, /### shout/);
    assert.match(markdown, /Shout text\./);
    assert.match(markdown, /Returns: text/);

    const missing = runBoss(["doc", "nope.boss"], { cwd: project.dir });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^Boss error E060 in /);
  } finally {
    project.cleanup();
  }
});

test("boss new makes cli, web, and game projects that work", () => {
  const project = makeProject({});
  try {
    const cli = runBoss(["new", "demo"], { cwd: project.dir });
    assert.equal(cli.status, 0, cli.stderr);
    assert.equal(cli.stdout, "Made demo/main.boss\nNext: boss run demo/main.boss\n");
    assert.ok(fs.existsSync(project.file("demo/main.boss")));

    const run = runBoss(["run", "demo/main.boss"], { cwd: project.dir, input: "Mina\n" });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(
      run.stdout,
      "Hello from Boss!\nYour name: Hi, Mina! This is a small Boss program.\n",
    );

    const web = runBoss(["new", "page", "--template", "web"], { cwd: project.dir });
    assert.equal(web.status, 0, web.stderr);
    assert.equal(web.stdout, "Made page/main.boss\nNext: boss build page/main.boss --html\n");
    const webBuild = runBoss(["build", "page/main.boss", "--html"], { cwd: project.dir });
    assert.equal(webBuild.status, 0, webBuild.stderr);
    assert.ok(fs.existsSync(project.file("page/main.html")));

    const game = runBoss(["new", "play", "--template", "game"], { cwd: project.dir });
    assert.equal(game.status, 0, game.stderr);
    const gameBuild = runBoss(["build", "play/main.boss", "--html"], { cwd: project.dir });
    assert.equal(gameBuild.status, 0, gameBuild.stderr);
    assert.ok(fs.existsSync(project.file("play/main.html")));

    const exists = runBoss(["new", "demo"], { cwd: project.dir });
    assert.equal(exists.status, 2);
    assert.match(exists.stderr, /^Boss error E070 in command line/);
    assert.match(exists.stderr, /'demo' already exists\./);

    const badTemplate = runBoss(["new", "x", "--template", "nope"], { cwd: project.dir });
    assert.equal(badTemplate.status, 2);
    assert.match(badTemplate.stderr, /do not know the template 'nope'/);

    const noName = runBoss(["new"], { cwd: project.dir });
    assert.equal(noName.status, 2);
    assert.match(noName.stderr, /needs a folder name/);

    const badOption = runBoss(["new", "x", "--wat"], { cwd: project.dir });
    assert.equal(badOption.status, 2);
    assert.match(badOption.stderr, /do not know the option '--wat'/);
  } finally {
    project.cleanup();
  }
});

test("boss list-modules prints modules and JSON", () => {
  const plain = runBoss(["list-modules"]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /^Boss modules \(13\):/);
  assert.match(plain.stdout, /date\.parse\(text: text\) -> map/);
  assert.match(plain.stdout, /regex\.escape\(text: text\) -> text/);
  assert.match(plain.stdout, /text\.pad_start\(text: text, width: number, fill\?: text\) -> text/);
  assert.match(plain.stdout, /Global functions:/);
  assert.match(plain.stdout, /check_equal\(actual: any, expected: any, message\?: text\) -> nothing/);

  const json = runBoss(["list-modules", "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.modules.length, 13);
  assert.deepEqual(
    parsed.modules.map((m) => m.name),
    ["text", "list", "map", "math", "random", "time", "date", "regex", "json", "page", "game", "files", "web"],
  );
  const dateModule = parsed.modules.find((m) => m.name === "date");
  assert.equal(dateModule.functions.length, 7);
  const regexModule = parsed.modules.find((m) => m.name === "regex");
  assert.equal(regexModule.functions.length, 7);
  assert.equal(parsed.globals.find((g) => g.name === "check_equal").required, 2);

  const bad = runBoss(["list-modules", "--watch"]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /do not know the option '--watch'/);
});

test("boss build --min writes smaller files that run the same", () => {
  const project = makeProject({
    "main.boss":
      "let total = 0\n" +
      "for n in 1 to 1000\n" +
      "  total = total + n\n" +
      "end\n" +
      'print("sum", total)\n',
  });
  try {
    const normal = runBoss(["build", "main.boss"], { cwd: project.dir });
    assert.equal(normal.status, 0, normal.stderr);
    assert.equal(normal.stdout, "Wrote main.js\n");
    const min = runBoss(["build", "main.boss", "--min"], { cwd: project.dir });
    assert.equal(min.status, 0, min.stderr);
    assert.equal(min.stdout, "Wrote main.min.js\n");

    const largeSize = fs.statSync(project.file("main.js")).size;
    const smallSize = fs.statSync(project.file("main.min.js")).size;
    assert.ok(smallSize < largeSize, `expected ${smallSize} < ${largeSize}`);
    const minCode = fs.readFileSync(project.file("main.min.js"), "utf8");
    assert.doesNotMatch(minCode, /^\s+const /m);
    assert.match(minCode, /__bossCreateRuntime/);

    for (const file of ["main.js", "main.min.js"]) {
      const run = runNode([file], { cwd: project.dir });
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout, "sum 500500\n");
    }

    const html = runBoss(["build", "main.boss", "--html", "--min", "--out", "out/page.min.html"], {
      cwd: project.dir,
    });
    assert.equal(html.status, 0, html.stderr);
    assert.equal(html.stdout, "Wrote out/page.min.html\n");
    const page = fs.readFileSync(project.file("out/page.min.html"), "utf8");
    assert.match(page, /^<!doctype html>/);
    assert.match(page, /<script type="module">/);
    assert.match(page, /__bossCreateRuntime/);
  } finally {
    project.cleanup();
  }
});

test("boss repl keeps names, runs multi-line blocks, and loads new modules", () => {
  const result = runBoss(["repl"], {
    input:
      'import "regex" as regex\n' +
      'import "date" as date\n' +
      'let day = date.parse("2027-01-02")\n' +
      "if day.month == 1\n" +
      '  print(regex.test("abc", "b"))\n' +
      "end\n" +
      "let total = 0\n" +
      "for n in 1 to 3\n" +
      "  total = total + n\n" +
      "end\n" +
      "total\n" +
      'date.format(day, "YYYY")\n' +
      'test "x"\n' +
      "  check(true)\n" +
      "end\n" +
      "exit\n",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Boss 1\.0\.0 live prompt\. Type exit to quit\./);
  assert.match(result.stdout, / true\n/);
  assert.match(result.stdout, /boss> 6\n/);
  assert.match(result.stdout, /boss> "2027"\n/);
  assert.match(result.stdout, /The live prompt does not run test blocks\./);
  assert.match(result.stdout, /\.\.\. /);
  assert.equal(result.stderr, "");
});
