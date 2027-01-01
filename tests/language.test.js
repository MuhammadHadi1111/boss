import test from "node:test";
import assert from "node:assert/strict";
import {
  expectBossError,
  makeProject,
  runBoss,
  runSource,
} from "./helpers.js";

test("empty and comment-only programs succeed", () => {
  for (const source of ["", "# just a comment\n", "\n\n# one\n# two\n"]) {
    const result = runSource(source);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  }
});

test("print formats values", () => {
  const result = runSource(
    'print("hi", 2, true, null)\n' +
      'print([1, "a"])\n' +
      'print({name: "Mina"})\n' +
      "print()\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'hi 2 true null\n[1, "a"]\n{"name": "Mina"}\n\n');
});

test("values, templates, escapes and numbers work", () => {
  const result = runSource(
    'let name = "Mina"\n' +
      "let x = 2 + 3 * 4\n" +
      'print("{name} has {x} points.")\n' +
      'print("{{literal}} and }}")\n' +
      'print(-5 + 2, 7 / 2, 7 % 3)\n' +
      'print("line1\\nline2")\n',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "Mina has 14 points.\n{literal} and }\n-3 3.5 1\nline1\nline2\n",
  );
});

test("let, const and block scopes work", () => {
  const result = runSource(
    "let x = 1\n" +
      "const y = 2\n" +
      "if true\n" +
      "  let x = 10\n" +
      "  print(x, y)\n" +
      "end\n" +
      "print(x, y)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "10 2\n1 2\n");
});

test("if, else if, else, logic and not work", () => {
  const result = runSource(
    "let n = 5\n" +
      "if n > 10\n" +
      '  print("big")\n' +
      "else if n > 3\n" +
      '  print("mid")\n' +
      "else\n" +
      '  print("small")\n' +
      "end\n" +
      "if n > 3 and n < 10\n" +
      '  print("between")\n' +
      "end\n" +
      "if not (n == 4)\n" +
      '  print("not four")\n' +
      "end\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "mid\nbetween\nnot four\n");
});

test("while, for ranges, text, map keys, break and continue work", () => {
  const result = runSource(
    "for i in 1 to 3\n" +
      "  print(i)\n" +
      "end\n" +
    "for i in 3 to 1\n" +
      "  print(i)\n" +
      "end\n" +
    'for ch in "ab"\n' +
      "  print(ch)\n" +
      "end\n" +
    "let scores = {a: 1, b: 2}\n" +
      "for key in scores\n" +
      '  print("{key}={scores[key]}")\n' +
      "end\n" +
    "let total = 0\n" +
      "for n in [1, 2, 3, 4]\n" +
      "  if n == 2\n" +
      "    continue\n" +
      "  end\n" +
      "  if n == 4\n" +
      "    break\n" +
      "  end\n" +
      "  total = total + n\n" +
      "end\n" +
      "print(total)\n" +
    "let count = 0\n" +
      "while count < 3\n" +
      "  count = count + 1\n" +
      "end\n" +
      "print(count)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "1\n2\n3\n3\n2\n1\na\nb\na=1\nb=2\n4\n3\n");
});

test("functions hoist, accept defaults and named arguments, and recurse", () => {
  const result = runSource(
    "print(add(2, 3))\n" +
      "function add(a: number, b: number = 1) returns number\n" +
      "  return a + b\n" +
      "end\n" +
      "print(add(2))\n" +
      "print(add(b = 5, a = 4))\n" +
      "function is_even(n: number) returns boolean\n" +
      "  if n == 0\n" +
      "    return true\n" +
      "  end\n" +
      "  return is_odd(n - 1)\n" +
      "end\n" +
      "function is_odd(n: number) returns boolean\n" +
      "  if n == 0\n" +
      "    return false\n" +
      "  end\n" +
      "  return is_even(n - 1)\n" +
      "end\n" +
      "print(is_even(6), is_odd(7))\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "5\n3\n9\ntrue true\n");
});

test("closures and loop captures work", () => {
  const result = runSource(
    'import "list" as list\n' +
      "function make_counter(start: number = 0)\n" +
      "  let count: number = start\n" +
      "  return function(step: number = 1) returns number\n" +
      "    count = count + step\n" +
      "    return count\n" +
      "  end\n" +
      "end\n" +
      "let next = make_counter(10)\n" +
      "print(next())\n" +
      "print(next(step = 5))\n" +
      "let fns = []\n" +
      "for i in 1 to 3\n" +
      "  list.push(fns, function() returns number\n" +
      "    return i\n" +
      "  end)\n" +
      "end\n" +
      "print(fns[0](), fns[1](), fns[2]())\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "11\n16\n1 2 3\n");
});

test("lists, maps, mutation, len and deep equality work", () => {
  const result = runSource(
    'import "list" as list\n' +
      'import "map" as map\n' +
      "let items = [1, 2, 3]\n" +
      "items[1] = 20\n" +
      "print(items, len(items), items[0])\n" +
      'let user = {name: "Mina", age: 20}\n' +
      "user.age = 21\n" +
      'user["city"] = "Oslo"\n' +
      'print(user.name, user["age"], map.get(user, "missing", "none"))\n' +
      "print([1, {a: 2}] == [1, {a: 2}], {a: 1} != {a: 2})\n" +
      "let copy = items\n" +
      "list.push(copy, 4)\n" +
      "print(items)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "[1, 20, 3] 3 1\nMina 21 none\ntrue true\n[1, 20, 3, 4]\n",
  );
});

test("try, catch, throw and native runtime errors work", () => {
  const result = runSource(
    "function risky(n: number) returns text\n" +
      "  try\n" +
      "    if n == 1\n" +
      '      throw "plain text"\n' +
      "    else if n == 2\n" +
      '      throw error("made with error")\n' +
      "    else if n == 3\n" +
      "      let bad = 1 / 0\n" +
      '      return "{bad}"\n' +
      "    end\n" +
      '    return "fine"\n' +
      "  catch problem\n" +
      '    return "{problem.kind}: {problem.message}"\n' +
      "  end\n" +
      "end\n" +
      "print(risky(0))\n" +
      "print(risky(1))\n" +
      "print(risky(2))\n" +
      "print(risky(3))\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "fine\nuser: plain text\nuser: made with error\nruntime: You cannot divide by zero.\n",
  );
});

test("uncaught runtime error stops at once and exits 1", () => {
  const result = runSource('print("before")\nprint(1 / 0)\nprint("after")\n');
  expectBossError(assert, result, [
    /line 2, column 9/,
    /You cannot divide by zero\./,
  ]);
  assert.equal(result.stdout, "before\n");
});

test("reader errors give line, column and a fix", () => {
  const cases = [
    ["let x = 1;\n", [/Boss does not use ';'\./]],
    ['print("oops)\n', [/missing its closing quote/]],
    ["let x = 12abc\n", [/A number cannot be followed by 'a'\./]],
    ["let x = 1.\n", [/Put at least one digit after the decimal point\./]],
    ['print("a\\q")\n', [/I do not know the escape '\\q'\./]],
    ['print("a {b\n', [/This \{ in text has no closing \}\./]],
    ['print("a } b")\n', [/This \} in text has no match\./]],
    ['print("{}")\n', [/Put a value inside \{\} in this text\./]],
    ["@\n", [/I do not know the character '@'\./]],
    ["print(&)\n", [/Boss does not use '&' for logic\./]],
  ];
  for (const [source, patterns] of cases) {
    expectBossError(assert, runSource(source), patterns);
  }
});

test("parser errors catch unclosed brackets, missing end and bad lines", () => {
  const cases = [
    ["print(1\n", [/This \( has no closing \)\./]],
    ["let x = [1, 2\n", [/This \[ has no closing \]\./]],
    ["let x = {a: 1\n", [/This \{ has no closing \}\./]],
    ['if true\n  print("hi")\n', [/This if is missing end\./]],
    ["function f()\n  return 1\n", [/This function is missing end\./]],
    ["let x = 1 let y = 2\n", [/Put each statement on its own line/]],
    ["throw\n", [/Put a value after 'throw'\./]],
    ["let a = [1 2]\n", [/I expected '\]' here/]],
    ["function f(a, b = 1, c)\n  return a\nend\n", [/has no default, but a default came before it/]],
    ["function f(a, a)\n  return a\nend\n", [/parameter 'a' is used twice/]],
    ["let m = {a: 1, a: 2}\n", [/map key 'a' is used twice/]],
    ["print(len(1, x = 2, 3))\n", [/Put positional arguments before named arguments\./]],
  ];
  for (const [source, patterns] of cases) {
    expectBossError(assert, runSource(source), patterns);
  }
});

test("checker errors catch missing names, const changes and wrong types", () => {
  const cases = [
    ["print(missing)\n", [/I cannot find the name 'missing'\./]],
    ["const x = 1\nx = 2\n", [/cannot change 'x' because it is const/]],
    ["let x = 1\nlet x = 2\n", [/The name 'x' is already used\./]],
    ["let x: words = 1\n", [/I do not know the type 'words'\./]],
    ['let x: number = "a"\n', [/has the type hint number, but this value is text/]],
    ['let x: number = 1\nx = "a"\n', [/'x' has the type hint number, but this value is text/]],
    [
      'function add(a: number) returns number\n  return a\nend\nprint(add("x"))\n',
      [/The argument 'a' of 'add' needs a number, but this value is text\./],
    ],
    ["len()\n", [/needs an argument for 'value'/]],
    ["len(1, 2)\n", [/takes 1 argument, but it got 2/]],
    ["len(value = [1, 2])\n", []],
    [
      "function f(a, b = 2)\n  return a\nend\nprint(f(xx = 1))\n",
      [/has no argument named 'xx'/],
    ],
    ["function f(a, b = 2)\n  return a\nend\nprint(f())\n", [/needs an argument for 'a'/]],
    ["break\n", [/'break' can only be used inside a loop\./]],
    ["continue\n", [/'continue' can only be used inside a loop\./]],
    ["return 1\n", [/'return' can only be used inside a function\./]],
    ['if 1\n  print("x")\nend\n', [/An if condition must be true or false, but this value is number\./]],
    ['while "x"\n  print("x")\nend\n', [/A while condition must be true or false, but this value is text\./]],
    ["let x = 1\nx()\n", [/You can only call a function, but this value is number\./]],
    ['let name = "x"\nname[0] = "y"\n', [/Text cannot be changed\./]],
    ["let print = 1\n", [/The name 'print' is a built-in name\./]],
    ["let class = 1\n", [/The name 'class' cannot be used in Boss\./]],
    ["let __x = 1\n", [/cannot start with two underscores/]],
    ['try\n  print("x")\nend\n', [/This try needs a catch block\./]],
    ["for x in 5\n  print(x)\nend\n", [/A for loop needs a list, text, map, or a number range/]],
    ['for x in "a" to 3\n  print(x)\nend\n', [/A for range needs numbers/]],
    ['for i in 1 to "a"\n  print(i)\nend\n', [/A for range needs a number after 'to'/]],
    ["for i in 1 to 2\n  i = 3\nend\n", [/The loop name 'i' cannot be changed\./]],
    ["throw 5\n", [/throw needs text or an error, but this value is number\./]],
    ['print(1 + "x")\n', [/'\+' needs two numbers or two texts\. It got number and text\./]],
    ['print("a" < 1)\n', [/'<' needs two numbers or two texts\./]],
    ["print([1] - 2)\n", [/' - ' needs numbers|'-' needs numbers/]],
    ["print(not 1)\n", [/'not' needs true or false, but this value is number\./]],
    ["print(true and 1)\n", [/'and' needs true or false on each side, but this value is number\./]],
    ['let a = [1]\nprint(a["x"])\n', [/A list index must be a whole number, but it got text\./]],
    ["let m = {a: 1}\nprint(m[1])\n", [/A map key must be text, but it got number\./]],
    ['let s = "x"\ns.a = 1\n', [/Only maps can have named fields, but this value is text\./]],
    ['let x = 1\nimport "text" as text\n', [/Put every import at the top of the file\./]],
    ['import "nope" as nope\n', [/I do not know the module 'nope'\./]],
    ['export tool "x" with "x."\nend\n', [/Export works on let, const, or function\./]],
    ["function f()\n  tool \"x\" with \"y.\"\n  end\nend\n", [/Tools must be at the top of the file\./]],
  ];
  for (const [source, patterns] of cases) {
    const result = runSource(source);
    if (patterns.length === 0) {
      assert.equal(result.status, 0, result.stderr);
    } else {
      expectBossError(assert, result, patterns);
    }
  }
});

test("runtime type checks work through any values", () => {
  const cases = [
    [
      'let v: any = "text"\nlet a: number = v\nprint(a)\n',
      [/has the type hint number, but this value is text/],
    ],
    [
      'function twice(n: number) returns number\n  return n * 2\nend\nlet v: any = "x"\nprint(twice(v))\n',
      [/parameter 'n' of function 'twice' needs a number, but it got text/],
    ],
    [
      'function bad() returns number\n  let v: any = "x"\n  return v\nend\nprint(bad())\n',
      [/must return a number, but it returned text/],
    ],
    [
      'let flag: any = 1\nif flag\n  print("yes")\nend\n',
      [/This value must be true or false, but it is number\./],
    ],
    [
      "let f: any = function(a: number) returns number\n  return a\nend\nprint(f())\n",
      [/needs an argument for 'a'/],
    ],
    [
      'let x: any = "abc"\nprint(x - 1)\n',
      [/' - ' needs numbers|'-' needs numbers/],
    ],
  ];
  for (const [source, patterns] of cases) {
    expectBossError(assert, runSource(source), patterns);
  }
});

test("runtime list, map and text access errors are friendly", () => {
  const cases = [
    ["let a = [1]\nprint(a[2])\n", [/List index 2 is outside this list of 1 item\./]],
    ["let a = []\nprint(a[-1])\n", [/List index -1 is outside this list of 0 items\./]],
    ["let m = {a: 1}\nprint(m.b)\n", [/The map has no key 'b'\./]],
    ['let t = "ab"\nprint(t[5])\n', [/Text index 5 is outside this text of 2 characters\./]],
    ["let x: any = 3\nprint(x[0])\n", [/You can only use \[ \] on a list, text, or map, but this value is number\./]],
    ["print(5 % 0)\n", [/cannot take a remainder with zero/]],
  ];
  for (const [source, patterns] of cases) {
    expectBossError(assert, runSource(source), patterns);
  }
});

test("normal recursion works and deep recursion stops with an error", () => {
  const good = runSource(
    "function fact(n: number) returns number\n" +
      "  if n <= 1\n    return 1\n  end\n" +
      "  return n * fact(n - 1)\n" +
      "end\nprint(fact(6))\n",
  );
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout, "720\n");

  const deep = runSource(
    "function down(n: number) returns number\n" +
      "  if n == 0\n    return 0\n  end\n" +
      "  return down(n - 1)\n" +
      "end\nprint(down(1500))\n",
  );
  expectBossError(assert, deep, [/nested too deeply \(limit 1000 calls\)/]);
});

test("calls wait for async work without extra words", () => {
  const result = runSource(
    'import "time" as time\n' +
      'import "list" as list\n' +
      'print("a")\n' +
      "time.sleep(15)\n" +
      'print("b")\n' +
      "let doubled = list.map([1, 2], function(x)\n" +
      "  time.sleep(5)\n" +
      "  return x * 2\n" +
      "end)\n" +
      "print(doubled)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "a\nb\n[2, 4]\n");
});

test("local modules export values and functions, with live let exports", () => {
  const project = makeProject({
    "lib.boss":
      "export const answer: number = 42\n" +
      "export let counter = 1\n" +
      "export function add(a: number, b: number = 2) returns number\n" +
      "  return a + b\n" +
      "end\n" +
      "export function bump() returns number\n" +
      "  counter = counter + 1\n" +
      "  return counter\n" +
      "end\n",
    "main.boss":
      'import "./lib.boss" as lib\n' +
      "print(lib.answer)\n" +
      "print(lib.add(5))\n" +
      "print(lib.bump())\n" +
      "print(lib.counter)\n",
  });
  try {
    const result = runBoss(["run", project.file("main.boss")]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "42\n7\n2\n2\n");
  } finally {
    project.cleanup();
  }
});

test("module import errors are clear", () => {
  const missing = makeProject({
    "lib.boss": 'export const x = 1\n',
    "main.boss": 'import "./lib.boss" as lib\nprint(lib.y)\n',
  });
  try {
    const result = runBoss(["run", missing.file("main.boss")]);
    expectBossError(assert, result, [/does not export 'y'/, /Use one of these exports: x\./]);
  } finally {
    missing.cleanup();
  }

  const cycle = makeProject({
    "a.boss": 'import "./b.boss" as b\nexport const a = 1\n',
    "b.boss": 'import "./a.boss" as a\nexport const b = 2\n',
  });
  try {
    const result = runBoss(["run", cycle.file("a.boss")]);
    expectBossError(assert, result, [/Import loop:/, /Remove one import/]);
  } finally {
    cycle.cleanup();
  }
});

test("use before a let value is ready gives a friendly error", () => {
  const result = runSource(
    "function show()\n  print(later)\nend\nshow()\nlet later = 5\n",
  );
  expectBossError(assert, result, [/The name 'later' is used before it has a value\./]);
});

test("a missing closing end on the last line is caught", () => {
  const result = runSource("function f()\n  return 1\n");
  expectBossError(assert, result, [/at line 1, column 1/, /This function is missing end\./]);
});

test("only the first error is printed", () => {
  const result = runSource("let a = \nlet b = \n");
  expectBossError(assert, result, []);
});
