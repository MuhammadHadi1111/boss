import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { makeProject, runBoss } from "./helpers.js";

function detectCompiler() {
  const names = [];
  const fromEnv = process.env.CC;
  if (typeof fromEnv === "string" && fromEnv.trim().length > 0) {
    names.push(fromEnv.trim().split(/\s+/)[0]);
  }
  for (const name of ["gcc", "cc", "clang"]) names.push(name);
  for (const name of names) {
    const probe = spawnSync(name, ["--version"], { encoding: "utf8", timeout: 5000 });
    if (!probe.error && probe.status === 0) return name;
  }
  return null;
}

const COMPILER = detectCompiler();
const SKIP = COMPILER
  ? false
  : "No C compiler found (tried gcc, cc, clang). Native tests need a C compiler. Install gcc and run node --test again.";

function runBinary(binary, options = {}) {
  return spawnSync(binary, [], {
    cwd: options.cwd || path.dirname(binary),
    input: options.input || "",
    encoding: "utf8",
    timeout: options.timeout || 20000,
    env: options.env || process.env,
  });
}

function buildNative(project, file, out) {
  return runBoss(["build", file, "--native", "--out", out], { cwd: project.dir });
}

test("native build makes a standalone program and run --native works", { skip: SKIP }, () => {
  const project = makeProject({
    "main.boss": 'print("Hello from Boss!")\n',
  });
  try {
    const build = buildNative(project, "main.boss", "hello_bin");
    assert.equal(build.status, 0, build.stderr);
    assert.equal(build.stdout, "Wrote hello_bin\n");
    const binary = project.file("hello_bin");
    assert.ok(fs.existsSync(binary));
    const stat = fs.statSync(binary);
    assert.ok((stat.mode & 0o111) !== 0, "the native program should be executable");

    // Run with an empty PATH to show the program needs no Node.js or other tools.
    const direct = runBinary(binary, { env: { PATH: "" } });
    assert.equal(direct.status, 0, direct.stderr);
    assert.equal(direct.stdout, "Hello from Boss!\n");

    const runNative = runBoss(["run", "main.boss", "--native"], { cwd: project.dir });
    assert.equal(runNative.status, 0, runNative.stderr);
    assert.equal(runNative.stdout, "Hello from Boss!\n");

    const shortFlag = runBoss(["run", "-n", "main.boss"], { cwd: project.dir });
    assert.equal(shortFlag.status, 0, shortFlag.stderr);
    assert.equal(shortFlag.stdout, "Hello from Boss!\n");

    const shortBuild = runBoss(["build", "main.boss", "-n"], { cwd: project.dir });
    assert.equal(shortBuild.status, 0, shortBuild.stderr);
    assert.equal(shortBuild.stdout, "Wrote main\n");
    const defaultBinary = project.file("main");
    assert.ok(fs.existsSync(defaultBinary));
    assert.equal(runBinary(defaultBinary).stdout, "Hello from Boss!\n");

    const files = fs.readdirSync(project.dir).sort();
    assert.deepEqual(files, ["hello_bin", "main", "main.boss"]);

    const bad = runBoss(["build", "main.boss", "--native", "--html"], { cwd: project.dir });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^Boss error E070 /);
    assert.match(bad.stderr, /cannot be used with --html or --min/);

    const badMin = runBoss(["build", "main.boss", "-n", "--min"], { cwd: project.dir });
    assert.equal(badMin.status, 2);
    assert.match(badMin.stderr, /E070/);
  } finally {
    project.cleanup();
  }
});

test("native language core matches the JavaScript build", { skip: SKIP }, () => {
  const source = `import "text" as text
import "list" as list
import "map" as map

const title = "Boss"

function add(a: number, b: number = 1) returns number
  return a + b
end

function fib(n: number) returns number
  if n < 2
    return n
  end
  return fib(n - 1) + fib(n - 2)
end

function keep_small(n: number) returns boolean
  return n < 4
end

function join_pair(a, b)
  return a + b
end

function with_default(a, b = a + 1) returns number
  return b
end

function label(flag: boolean) returns text
  if flag and not false
    return "yes"
  else if flag or false
    return "maybe"
  else
    return "no"
  end
end

print("{title} starts")
print(add(2), add(b = 5, a = 1), fib(10), with_default(5))
print(label(true), label(false))
print(join_pair("a", "b"), type_name(null), type_name([1]), is_null(null), is_null(0))
print(number("42") + 1, len("hello"), len([1, 2, 3]), len({a: 1}))

let total = 0
for i in 1 to 10
  if i == 3
    continue
  end
  if i == 9
    break
  end
  total = total + i
end
print("total", total)

for n in 3 to 1
  print("down", n)
end

let countdown = 2
while countdown > 0
  print("left", countdown)
  countdown = countdown - 1
end

let fruits = ["apple", "banana"]
list.push(fruits, "cherry")
for fruit in fruits
  print(fruit)
end
print(list.filter([1, 2, 3, 4, 5], keep_small), list.reduce([1, 2, 3], 10, join_pair))
print(list.map([1, 2, 3], fib))

let stock = {apple: 2, banana: 0}
map.set(stock, "cherry", 5)
stock["apple"] = 9
print(map.get(stock, "banana", 0), map.get(stock, "nope", 7), map.has(stock, "apple"), len(stock))
print(stock["apple"], " join ", text.join(["a", 1, true], "-"))
for key in stock
  print("key", key)
end

try
  throw "oops"
catch problem
  print("caught", problem.message, problem.kind, problem.code)
end
try
  let e = error("bad thing")
  throw e
catch problem
  print("caught2", problem.message, problem.kind, problem.code)
end
try
  print(1 / 0)
catch problem
  print("caught3", problem.code, problem.message)
end

function early(x: number) returns text
  try
    if x > 0
      return "positive"
    end
    return "zero"
  catch e
    return "caught"
  end
end
print(early(2), early(0))

tool "double_it" with "Double a number."
  input n: number, "The number."
  returns number
  return n * 2
end
`;
  const project = makeProject({ "main.boss": source });
  try {
    const build = buildNative(project, "main.boss", "app");
    assert.equal(build.status, 0, build.stderr);
    const native = runBinary(project.file("app"));
    assert.equal(native.status, 0, native.stderr);
    const js = runBoss(["run", "main.boss"], { cwd: project.dir });
    assert.equal(js.status, 0, js.stderr);
    assert.equal(native.stdout, js.stdout);
    assert.match(native.stdout, /^Boss starts\n/);
    assert.match(native.stdout, /^total 33$/m);
    assert.match(native.stdout, /^caught oops user E050$/m);
    assert.match(native.stdout, /^caught2 bad thing user E050$/m);
    assert.match(native.stdout, /^caught3 E050 You cannot divide by zero\.$/m);
    assert.match(native.stdout, /^positive zero$/m);
    assert.doesNotMatch(native.stdout, /double_it/);
  } finally {
    project.cleanup();
  }
});

test("native input works", { skip: SKIP }, () => {
  const project = makeProject({
    "main.boss": 'let name = input("Name: ")\nlet age = number(input("Age: "))\nprint("Hi {name}, next year {age + 1}")\n',
  });
  try {
    const build = buildNative(project, "main.boss", "app");
    assert.equal(build.status, 0, build.stderr);
    const native = runBinary(project.file("app"), { input: "Mina\n12\n" });
    assert.equal(native.status, 0, native.stderr);
    assert.equal(native.stdout, "Name: Age: Hi Mina, next year 13\n");

    const viaRun = runBoss(["run", "main.boss", "--native"], {
      cwd: project.dir,
      input: "Omar\n7\n",
    });
    assert.equal(viaRun.status, 0, viaRun.stderr);
    assert.equal(viaRun.stdout, "Name: Age: Hi Omar, next year 8\n");

    const js = runBoss(["run", "main.boss"], { cwd: project.dir, input: "Mina\n12\n" });
    assert.equal(js.status, 0, js.stderr);
    assert.equal(js.stdout, native.stdout);
  } finally {
    project.cleanup();
  }
});

test("native modules work and match the JavaScript build", { skip: SKIP }, () => {
  const source = `import "text" as text
import "list" as list
import "map" as map
import "math" as math
import "random" as random
import "time" as time
import "date" as date
import "regex" as regex
import "json" as json
import "files" as files

function is_big(n: number) returns boolean
  return n > 2
end

function subtotal(a, b) returns number
  return a + b
end

print(text.upper("boss"), text.lower("BOSS"), text.trim("  hi  "))
print(text.split("a,b,c", ","), text.join(["x", 2, false], "|"))
print(text.replace("a-b-c", "-", ":"), text.slice("abcdef", 1, 4))
print(text.index_of("banana", "na"), text.last_index_of("banana", "na"))
print(text.contains("hello", "ell"), text.starts_with("hello", "he"), text.ends_with("hello", "lo"))
print(text.repeat("ab", 3), text.capitalize("boss"), text.pad_start("7", 3, "0"), text.pad_end("7", 3))
print(text.lines("a\\r\\nb"), text.words("  Boss is fun  "), text.reverse("abc"), text.count("banana", "a"))
print(text.of(12), text.of([1, 2]))

let nums = [3, 1, 2]
print(list.push(nums, 4), list.pop(nums), list.insert(nums, 0, 9), list.remove_at(nums, 0))
print(list.set(nums, 0, 7), list.slice(nums, 0, 2), list.concat([1], [2, 3]))
print(list.index_of([1, 2, 3], 2), list.contains([1, 2, 3], 9))
print(list.sorted([3, 1, 2]), list.sorted(["b", "a"]), list.reversed([1, 2, 3]))
print(list.map([1, 2, 3], is_big), list.filter([1, 2, 3], is_big), list.reduce([1, 2, 3], 0, subtotal))
print(list.first([5, 6]), list.last([5, 6]), list.first([]), list.last([]))
print(list.sum([1, 2, 3]), list.unique([1, 2, 1]), list.flatten([[1, 2], [3]]))
print(list.clear([1, 2, 3]))

let scores = {a: 1, b: 2}
map.set(scores, "c", 3)
print(map.keys(scores), map.values(scores))
print(map.entries(scores)[0], map.get(scores, "b", 9), map.has(scores, "z"))
print(map.remove(scores, "b"), len(scores), map.merged({x: 1}, {x: 2, y: 3}), map.copy({p: 1}))
print(map.from_entries([{key: "name", value: "Mina"}]), map.clear({q: 1}))

print(math.abs(-3), math.floor(2.9), math.ceil(2.1), math.round(2.5), math.round(-1.5))
print(math.min(3, 5), math.max(3, 5), math.sqrt(16), math.power(2, 10))
print(math.sin(0), math.cos(0), math.tan(0), math.pi)

random.seed(42)
print(random.integer(1, 6), random.integer(1, 6), random.number())
print(random.pick(["only"]), random.shuffle([1, 2, 3, 4]))

print(time.iso(0), time.iso(86400000))

let day = date.parse("2027-01-02")
print(date.format(day, "YYYY/MM/DD"), date.format(day))
print(date.format(date.add_days(day, 30), "YYYY-MM-DD"), date.days_between(day, date.parse("2027-01-12")))
print(date.compare(day, date.parse("2027-01-03")), date.compare(day, day))
print(date.format(date.make(2027, 2, 3, 4, 5, 6), "YYYY-MM-DD HH:mm:ss SSS"))
let now = date.now()
print(type_name(now), type_name(now.year), now.month)

print(regex.test("Boss 2", "\\\\d+"), regex.test("boss", "BOSS", "i"))
print(regex.find("a1 b22", "\\\\d+"), regex.find_all("a22 b333", "\\\\d+"))
print(regex.groups("abc123", "([a-z]+)(\\\\d+)"))
print(regex.replace("a1b2", "\\\\d", "#"), regex.split("a1b2c", "\\\\d"))
print(regex.escape("a.b*c"))

let data = json.parse("{{\\"name\\": \\"Mina\\", \\"nums\\": [1, 2.5, true, null]}}")
print(data.name, data.nums[2], data.nums[3])
print(json.stringify(data))
print(json.stringify({a: 1, b: [true, "x"]}, true))

files.make_folder("sub")
print(files.exists("sub"))
files.write_text("sub/note.txt", "hello ")
files.append_text("sub/note.txt", "boss")
print(files.exists("sub/note.txt"), files.read_text("sub/note.txt"))
print(files.list("sub"))
files.remove("sub/note.txt")
print(files.exists("sub/note.txt"))

print(env.is_browser, env.is_server)
`;
  const project = makeProject({ "main.boss": source });
  try {
    const build = buildNative(project, "main.boss", "app");
    assert.equal(build.status, 0, build.stderr);
    const native = runBinary(project.file("app"));
    assert.equal(native.status, 0, native.stderr);
    const js = runBoss(["run", "main.boss"], { cwd: project.dir });
    assert.equal(js.status, 0, js.stderr);
    assert.equal(native.stdout, js.stdout);
    assert.match(native.stdout, /^4 3 0\.8524657934904099$/m);
    assert.match(native.stdout, /^Mina true null$/m);
    assert.match(native.stdout, /^false true$/m);
    assert.ok(fs.existsSync(project.file("sub")));
    assert.ok(!fs.existsSync(project.file("sub/note.txt")));
  } finally {
    project.cleanup();
  }
});

test("native imports of boss files work", { skip: SKIP }, () => {
  const project = makeProject({
    "leaf.boss": 'export function triple(n: number) returns number\n  return n * 3\nend\nexport const base = 10\n',
    "mid.boss":
      'import "./leaf.boss" as leaf\n' +
      'export function big(n: number) returns number\n  return leaf.triple(n) + leaf.base\nend\n' +
      'export let name = "mid"\n',
    "main.boss":
      'import "./mid.boss" as mid\n' +
      'import "./leaf.boss" as leaf\n' +
      'print(mid.big(4), leaf.triple(2), mid.name, leaf.base)\n',
  });
  try {
    const build = buildNative(project, "main.boss", "app");
    assert.equal(build.status, 0, build.stderr);
    const native = runBinary(project.file("app"));
    assert.equal(native.status, 0, native.stderr);
    assert.equal(native.stdout, "22 6 mid 10\n");
    const js = runBoss(["run", "main.boss"], { cwd: project.dir });
    assert.equal(js.status, 0, js.stderr);
    assert.equal(js.stdout, native.stdout);
  } finally {
    project.cleanup();
  }
});

test("native unsupported features give clear E2xx errors and write nothing", { skip: SKIP }, () => {
  const cases = [
    {
      name: "page import",
      source: 'import "page" as page\nprint("hi")\n',
      code: "E201",
      line: 1,
      pattern: /The module 'page' needs a browser or Node\.js/,
    },
    {
      name: "game import",
      source: 'import "game" as game\nprint("hi")\n',
      code: "E201",
      line: 1,
      pattern: /The module 'game' needs a browser or Node\.js/,
    },
    {
      name: "web import",
      source: 'import "web" as web\nprint("hi")\n',
      code: "E201",
      line: 1,
      pattern: /The module 'web' needs a browser or Node\.js/,
    },
    {
      name: "anonymous function",
      source: 'let f = function(x)\n  return x\nend\nprint(f(1))\n',
      code: "E202",
      line: 1,
      pattern: /cannot make anonymous functions or closures/,
    },
    {
      name: "function inside a block",
      source: 'if true\n  function inner() returns number\n    return 1\n  end\n  print(inner())\nend\n',
      code: "E202",
      line: 2,
      pattern: /function inside a block/,
    },
    {
      name: "module function as a value",
      source: 'import "text" as text\nlet f = text.upper\nprint(f("hi"))\n',
      code: "E202",
      line: 2,
      pattern: /cannot be used as a value/,
    },
  ];
  const project = makeProject({});
  try {
    for (const item of cases) {
      fs.writeFileSync(project.file("case.boss"), item.source, "utf8");
      const out = project.file("out_bin");
      assert.ok(!fs.existsSync(out));
      const result = runBoss(["build", "case.boss", "--native", "--out", "out_bin"], {
        cwd: project.dir,
      });
      assert.equal(result.status, 1, `${item.name}: ${result.stdout}${result.stderr}`);
      assert.match(
        result.stderr,
        new RegExp(`^Boss error ${item.code} in case\\.boss at line ${item.line}, column \\d+`),
        `${item.name}: ${result.stderr}`,
      );
      assert.match(result.stderr, item.pattern, item.name);
      assert.match(result.stderr, /What to do: Run this program with plain boss run file\.boss instead/, item.name);
      assert.ok(!fs.existsSync(out), `${item.name} should not write a binary`);
      assert.deepEqual(
        fs.readdirSync(project.dir).sort(),
        ["case.boss"],
        `${item.name} should not leave extra files`,
      );

      const run = runBoss(["run", "case.boss", "--native"], { cwd: project.dir });
      assert.equal(run.status, 1, item.name);
      assert.match(run.stderr, new RegExp(`Boss error ${item.code} in case\\.boss at line ${item.line}`));
    }

    // The JS path still runs the same file that native refuses.
    fs.writeFileSync(project.file("page_case.boss"), 'import "env" as x\nprint("not used")\n', "utf8");
    const unsupported = runBoss(["build", "page_case.boss", "--native", "--out", "unused"], {
      cwd: project.dir,
    });
    assert.equal(unsupported.status, 1);
    assert.match(unsupported.stderr, /E060/);
  } finally {
    project.cleanup();
  }
});

test("native runtime errors report the file, line, and code", { skip: SKIP }, () => {
  const project = makeProject({
    "main.boss": 'print("before")\nlet items = [1, 2]\nprint(items[5])\nprint("after")\n',
    "throw.boss": 'print("start")\nthrow "boom"\n',
    "param.boss":
      "function needs_number(x: number) returns number\n  return x\nend\nlet v: any = \"no\"\nprint(needs_number(v))\n",
    "ret.boss":
      "function wrong() returns number\n  let v: any = \"text\"\n  return v\nend\nprint(wrong())\n",
    "libmod.boss": "export function crash() returns number\n  return [1][9]\nend\n",
    "uselib.boss": 'import "./libmod.boss" as lib\nprint(lib.crash())\n',
  });
  try {
    const build = buildNative(project, "main.boss", "app");
    assert.equal(build.status, 0, build.stderr);
    const bad = runBinary(project.file("app"));
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, "before\n");
    assert.match(bad.stderr, /^Boss error E050 in main\.boss at line 3, column \d+/);
    assert.match(bad.stderr, /   3 \| print\(items\[5\]\)/);
    assert.match(bad.stderr, /List index 5 is outside this list of 2 items\./);
    assert.match(bad.stderr, /What to do: Use an index from 0 to 1\./);

    const thrown = runBoss(["run", "throw.boss", "--native"], { cwd: project.dir });
    assert.equal(thrown.status, 1);
    assert.equal(thrown.stdout, "start\n");
    assert.match(thrown.stderr, /^Boss error E050 in throw\.boss at line 2, column \d+/);
    assert.match(thrown.stderr, /boom/);

    const param = runBoss(["run", "param.boss", "--native"], { cwd: project.dir });
    assert.equal(param.status, 1);
    assert.match(param.stderr, /^Boss error E030 in param\.boss at line 1/);
    assert.match(param.stderr, /The parameter 'x' of function 'needs_number' needs a number, but it got text\./);

    const ret = runBoss(["run", "ret.boss", "--native"], { cwd: project.dir });
    assert.equal(ret.status, 1);
    assert.match(ret.stderr, /^Boss error E030 in ret\.boss at line 3/);
    assert.match(ret.stderr, /The function 'wrong' must return a number, but it returned text\./);

    const lib = runBoss(["run", "uselib.boss", "--native"], { cwd: project.dir });
    assert.equal(lib.status, 1);
    assert.match(lib.stderr, /^Boss error E050 in libmod\.boss at line 2, column \d+/);
    assert.match(lib.stderr, /List index 9 is outside this list of 1 item\./);
  } finally {
    project.cleanup();
  }
});

test("boss list-modules and boss explain note native support", () => {
  const plain = runBoss(["list-modules"]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /^text\n  native build: yes$/m);
  assert.match(plain.stdout, /^page\n  native build: no$/m);
  assert.match(plain.stdout, /^  date\.parse\(text: text\) -> map/m);

  const json = runBoss(["list-modules", "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const parsed = JSON.parse(json.stdout);
  const byName = Object.fromEntries(parsed.modules.map((m) => [m.name, m]));
  assert.equal(byName.text.native, true);
  assert.equal(byName.date.native, true);
  assert.equal(byName.files.native, true);
  assert.equal(byName.page.native, false);
  assert.equal(byName.game.native, false);
  assert.equal(byName.web.native, false);

  const explain = runBoss(["explain", "E201"]);
  assert.equal(explain.status, 0, explain.stderr);
  assert.match(explain.stdout, /^E201: Browser or web code in a native build/);
  assert.match(explain.stdout, /What to do: .*boss run/);
});
