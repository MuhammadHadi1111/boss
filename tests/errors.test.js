import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeProject, runBoss, runSource } from "./helpers.js";

test("every error kind has a clear code", () => {
  const sourceCases = [
    ["E010", "let x = 1;\n", [/Boss does not use ';'\./]],
    ["E011", "if true\n  print(1)\n", [/This if is missing end\./]],
    ["E020", "print(missing)\n", [/I cannot find the name 'missing'\./]],
    ["E030", 'let x: number = "a"\n', [/has the type hint number, but this value is text/]],
    ["E040", "print(len(1, 2))\n", [/takes 1 argument, but it got 2/]],
    ["E050", "print(1 / 0)\n", [/You cannot divide by zero\./]],
  ];
  for (const [code, source, patterns] of sourceCases) {
    const result = runSource(source);
    assert.equal(result.status, 1, `for ${code}`);
    assert.match(result.stderr, new RegExp(`^Boss error ${code} in `));
    assert.match(result.stderr, /What to do: /);
    for (const pattern of patterns) assert.match(result.stderr, pattern);
  }

  const project = makeProject({ "notes.txt": "hi" });
  try {
    const wrong = runBoss(["run", project.file("notes.txt")]);
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /^Boss error E060 in /);
    const missing = runBoss(["run", project.file("missing.boss")]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^Boss error E060 in /);
  } finally {
    project.cleanup();
  }

  const cli = runBoss(["nope"]);
  assert.equal(cli.status, 2);
  assert.match(cli.stderr, /^Boss error E070 in command line /);

  const testProject = makeProject({
    "bad_test.boss": 'test "fails"\n  check_equal(1, 2)\nend\n',
    "dup_test.boss": 'test "same"\n  check(true)\nend\ntest "same"\n  check(true)\nend\n',
  });
  try {
    const failed = runBoss(["test", "bad_test.boss"], { cwd: testProject.dir });
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /Boss error E080 in bad_test\.boss/);
    const duplicate = runBoss(["test", "dup_test.boss"], { cwd: testProject.dir });
    assert.equal(duplicate.status, 1);
    assert.match(duplicate.stderr, /^Boss error E080 in /);
    assert.match(duplicate.stderr, /test name 'same' is used twice/);
  } finally {
    testProject.cleanup();
  }
});

test("boss explain lists every code and explains one code", () => {
  const list = runBoss(["explain"]);
  assert.equal(list.status, 0, list.stderr);
  for (const code of ["E010", "E011", "E020", "E030", "E040", "E050", "E060", "E070", "E080"]) {
    assert.match(list.stdout, new RegExp(code));
  }

  for (const code of ["E010", "E011", "E020", "E030", "E040", "E050", "E060", "E070", "E080"]) {
    const one = runBoss(["explain", code]);
    assert.equal(one.status, 0, one.stderr);
    assert.match(one.stdout, new RegExp(`^${code}: `));
    assert.match(one.stdout, /Common causes:/);
    assert.match(one.stdout, /What to do: /);
  }

  const lower = runBoss(["explain", "e030"]);
  assert.equal(lower.status, 0, lower.stderr);
  assert.match(lower.stdout, /^E030: Type error/);

  const bad = runBoss(["explain", "E999"]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^Boss error E070 in command line /);
  assert.match(bad.stderr, /does not know the error code 'E999'/);
  assert.match(bad.stderr, /What to do: /);

  const tooMany = runBoss(["explain", "E010", "E020"]);
  assert.equal(tooMany.status, 2);
});

test("boss fix repairs safe mistakes, keeps text, and is idempotent", () => {
  const project = makeProject({
    "slips.boss":
      "// add one\n" +
      "let total = 1; print(total + 1)\n" +
      "if !false && (true || false)\n" +
      '  print("yes")\n' +
      "end\n" +
      'print("keep; ! // text")\n',
    "empty.boss": 'print("fine")\n',
  });
  try {
    const fix = runBoss(["fix", "slips.boss"], { cwd: project.dir });
    assert.equal(fix.status, 0, fix.stderr);
    assert.match(fix.stdout, /^Fixed slips\.boss \(\d+ changes\):/);
    assert.match(fix.stdout, /changed \/\/ comment to #/);
    assert.match(fix.stdout, /changed ';' to a line break/);
    assert.match(fix.stdout, /changed '!' to 'not'/);
    assert.match(fix.stdout, /changed '&' to 'and'/);
    assert.match(fix.stdout, /changed '\|' to 'or'/);

    const text = fs.readFileSync(project.file("slips.boss"), "utf8");
    assert.equal(
      text,
      "# add one\n" +
        "let total = 1\n" +
        "print(total + 1)\n" +
        "if not false and (true or false)\n" +
        '  print("yes")\n' +
        "end\n" +
        'print("keep; ! // text")\n',
    );
    const run = runBoss(["run", "slips.boss"], { cwd: project.dir });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, "2\nyes\nkeep; ! // text\n");

    const again = runBoss(["fix", "slips.boss"], { cwd: project.dir });
    assert.equal(again.status, 0, again.stderr);
    assert.equal(again.stdout, "slips.boss has nothing to fix.\n");

    const empty = runBoss(["fix", "empty.boss"], { cwd: project.dir });
    assert.equal(empty.status, 0, empty.stderr);
    assert.equal(empty.stdout, "empty.boss has nothing to fix.\n");

    const trailing = runBoss(["fix", "slips.boss", "empty.boss"], { cwd: project.dir });
    assert.equal(trailing.status, 0);

    const missing = runBoss(["fix", "nope.boss"], { cwd: project.dir });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^Boss error E060 in /);
  } finally {
    project.cleanup();
  }
});
