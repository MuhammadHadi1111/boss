import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  expectBossError,
  makeProject,
  runBoss,
  runBossAsync,
  runSource,
} from "./helpers.js";

test("text module works with normal values and Unicode", () => {
  const result = runSource(
    'import "text" as text\n' +
      "print(text.of(42), text.of(true), text.of([1, \"a\"]), text.of({x: 1}))\n" +
      'print(text.upper("Boss"), text.lower("Hi"), text.trim("  hi  "))\n' +
      'print(text.split("a,b,c", ","), text.join(["a", "b"], "-"), text.join(["a", "b"]))\n' +
      'print(text.replace("a-b-a", "a", "x"))\n' +
      'print(text.slice("Bossy", 1, 4), text.slice("Bossy", 2), text.slice("héllo", 1, 3))\n' +
      'print(text.index_of("héllo", "l"), text.index_of("abc", "z"), text.index_of("abc", ""))\n' +
      'print(text.contains("Boss", "os"), text.starts_with("Boss", "Bo"), text.ends_with("Boss", "ss"))\n' +
      'print(text.repeat("ab", 3), text.repeat("x", 0))\n',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    '42 true [1, "a"] {"x": 1}\n' +
      "BOSS hi hi\n" +
      '["a", "b", "c"] a-b ab\n' +
      "x-b-x\n" +
      "oss ssy él\n" +
      "2 -1 0\n" +
      "true true true\n" +
      "ababab \n",
  );
});

test("text module errors are clear", () => {
  const cases = [
    ['text.split("a", "")\n', [/text\.split needs a separator that is not empty\./]],
    ['text.replace("a", "", "b")\n', [/text\.replace needs an 'old' text that is not empty\./]],
    ['text.slice("abc", 2, 1)\n', [/text\.slice needs a start that is not after the end\./]],
    ['text.slice("abc", 5)\n', [/text\.slice start index 5 is outside 0 to 3\./]],
    ['text.repeat("a", -1)\n', [/text\.repeat needs a count of 0 or more\./]],
    ['text.repeat("a", 2000000)\n', [/This text would be too long\./]],
    ['let v: any = 5\ntext.upper(v)\n', [/text\.upper needs text for 'text', but it got number\./]],
    ['text.join([function()\nend], ",")\n', [/A function cannot be turned into text\./]],
  ];
  for (const [body, patterns] of cases) {
    const source = 'import "text" as text\n' + body;
    expectBossError(assert, runSource(source), patterns);
  }
});

test("list module works and does not change the input when it should not", () => {
  const result = runSource(
    'import "list" as list\n' +
      "print(list.push([1, 2], 3), list.pop([1, 2, 3]))\n" +
      "print(list.insert([1, 3], 1, 2), list.remove_at([1, 2, 3], 1), list.set([1, 2], 0, 9))\n" +
      "print(list.slice([10, 20, 30, 40], 1, 3), list.slice([1, 2, 3], 1))\n" +
      "print(list.concat([1, 2], [3]), list.contains([1, 2], 2), list.index_of([1, 2], 5))\n" +
      'print(list.index_of([1, {a: 2}], {a: 2}), list.sorted([3, 1, 2]), list.sorted(["b", "a"]))\n' +
      "print(list.reversed([1, 2, 3]))\n" +
      "print(list.map([1, 2, 3], function(n) returns number\n" +
      "  return n * 2\n" +
      "end))\n" +
      "print(list.filter([1, 2, 3, 4], function(n) returns boolean\n" +
      "  return n % 2 == 0\n" +
      "end))\n" +
      "print(list.reduce([1, 2, 3], 10, function(total, n)\n" +
      "  return total + n\n" +
      "end))\n" +
      "let original = [1, 2]\n" +
      "let sorted = list.sorted(original)\n" +
      "list.push(sorted, 99)\n" +
      "print(original, sorted)\n" +
      "print(list.concat([1], []) == list.concat([1], []))\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "[1, 2, 3] 3\n" +
      "[1, 2, 3] 2 [9, 2]\n" +
      "[20, 30] [2, 3]\n" +
      "[1, 2, 3] true -1\n" +
      '1 [1, 2, 3] ["a", "b"]\n' +
      "[3, 2, 1]\n" +
      "[2, 4, 6]\n" +
      "[2, 4]\n" +
      "16\n" +
      "[1, 2] [1, 2, 99]\n" +
      "true\n",
  );
});

test("list module errors are clear", () => {
  const cases = [
    ["list.pop([])\n", [/list\.pop cannot use an empty list\./]],
    ['list.sorted([1, "a"])\n', [/list\.sorted needs a list of only numbers or only texts\./]],
    ["list.insert([1, 2], 5, 9)\n", [/list\.insert index 5 is outside 0 to 2\./]],
    ["list.remove_at([1, 2], 5)\n", [/list\.remove_at index 5 is outside this list of 2 items\./]],
    ["list.set([], 0, 1)\n", [/list\.set index 0 is outside this list of 0 items\./]],
    ["list.slice([1, 2], 2, 1)\n", [/list\.slice needs a start that is not after the end\./]],
    [
      "list.filter([1], function(n)\n  return n\nend)\n",
      [/The filter function must return true or false, but it returned number\./],
    ],
    ['list.map("abc", function(n)\n  return n\nend)\n', [/The argument 'list' of 'list\.map' needs a list, but this value is text\./]],
    ['let v: any = "abc"\nlist.push(v, 1)\n', [/list\.push needs a list for 'list', but it got text\./]],
    ['list.map([1], "nope")\n', [/The argument 'function' of 'list\.map' needs a function, but this value is text\./]],
  ];
  for (const [body, patterns] of cases) {
    const source = 'import "list" as list\n' + body;
    expectBossError(assert, runSource(source), patterns);
  }
});

test("map module works and returns fresh merged maps", () => {
  const result = runSource(
    'import "map" as map\n' +
      'let m = {name: "Mina", age: 20}\n' +
      "print(map.keys(m), map.values(m))\n" +
      "print(map.entries(m))\n" +
      'print(map.get(m, "name"), map.get(m, "missing"), map.get(m, "missing", 0))\n' +
      'print(map.has(m, "age"), map.has(m, "x"))\n' +
      'print(map.set(m, "city", "Oslo"))\n' +
      'print(map.remove(m, "age"))\n' +
      "print(map.merged({a: 1, b: 2}, {b: 3, c: 4}))\n" +
      "let original = {a: 1}\n" +
      "let copy = map.merged(original, {b: 2})\n" +
      'map.set(copy, "c", 3)\n' +
      "print(original, copy)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    '["name", "age"] ["Mina", 20]\n' +
      '[{"key": "name", "value": "Mina"}, {"key": "age", "value": 20}]\n' +
      "Mina null 0\n" +
      "true false\n" +
      '{"name": "Mina", "age": 20, "city": "Oslo"}\n' +
      '{"name": "Mina", "city": "Oslo"}\n' +
      '{"a": 1, "b": 3, "c": 4}\n' +
      '{"a": 1} {"a": 1, "b": 2, "c": 3}\n',
  );
});

test("map module errors are clear", () => {
  const cases = [
    ['let k: any = 5\nmap.get({a: 1}, k)\n', [/map\.get needs text for 'key', but it got number\./]],
    ['let v: any = [1]\nmap.set(v, "a", 1)\n', [/map\.set needs a map for 'map', but it got list\./]],
    ['map.merged({a: 1}, [])\n', [/The argument 'second' of 'map\.merged' needs a map, but this value is list\./]],
    ['map.keys("x")\n', [/The argument 'map' of 'map\.keys' needs a map, but this value is text\./]],
  ];
  for (const [body, patterns] of cases) {
    const source = 'import "map" as map\n' + body;
    expectBossError(assert, runSource(source), patterns);
  }
});

test("math, random and time modules work", () => {
  const result = runSource(
    'import "math" as math\n' +
      'import "random" as random\n' +
      'import "time" as time\n' +
      "print(math.abs(-3), math.floor(2.9), math.ceil(2.1), math.round(2.5))\n" +
      "print(math.min(2, 5), math.max(2, 5), math.sqrt(9), math.power(2, 10))\n" +
      "print(math.round(math.pi * 100) / 100)\n" +
      "print(math.round(math.sin(0) * 100) / 100, math.round(math.cos(0) * 100) / 100, math.round(math.tan(0) * 100) / 100)\n" +
      "random.seed(42)\n" +
      "let a = random.number()\n" +
      "let b = random.number()\n" +
      "print(a >= 0 and a < 1, b >= 0 and b < 1, a == b)\n" +
      "random.seed(42)\n" +
      "print(random.number() == a)\n" +
      "random.seed(7)\n" +
      "let r1 = random.integer(1, 6)\n" +
      "let r2 = random.integer(1, 6)\n" +
      "print(r1 >= 1 and r1 <= 6, r2 >= 1 and r2 <= 6)\n" +
      "let picked = random.pick([1, 2, 3])\n" +
      "print(picked >= 1 and picked <= 3)\n" +
      "let shuffled = random.shuffle([1, 2, 3, 4])\n" +
      "print(len(shuffled), random.shuffle([]))\n" +
      "let t = time.now_ms()\n" +
      "print(t > 0, time.iso(0), time.sleep(5) == null)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "3 2 3 3\n" +
      "2 5 3 1024\n" +
      "3.14\n" +
      "0 1 0\n" +
      "true true false\n" +
      "true\n" +
      "true true\n" +
      "true\n" +
      "4 []\n" +
      "true 1970-01-01T00:00:00.000Z true\n",
  );
});

test("math, random and time errors are clear", () => {
  const cases = [
    ["math.sqrt(-1)\n", [/math\.sqrt needs a number 0 or larger\./]],
    ["math.power(10, 400)\n", [/math\.power does not give a real number for these values\./]],
    ["math.round(10, 20)\n", [/takes 1 argument, but it got 2/]],
    ['let v: any = "x"\nmath.abs(v)\n', [/math\.abs needs a number for 'value', but it got text\./]],
    ["random.integer(5, 1)\n", [/random\.integer needs a minimum that is not larger than the maximum\./]],
    ["random.pick([])\n", [/random\.pick cannot use an empty list\./]],
    ["random.seed(1.5)\n", [/random\.seed needs a whole number for 'value', but it got 1\.5\./]],
    ["time.sleep(-1)\n", [/time\.sleep needs a number of milliseconds that is 0 or more\./]],
  ];
  const imports =
    'import "math" as math\n' +
    'import "random" as random\n' +
    'import "time" as time\n';
  for (const [body, patterns] of cases) {
    expectBossError(assert, runSource(imports + body), patterns);
  }
});

test("json module parses, writes and pretty prints values", () => {
  const result = runSource(
    'import "json" as json\n' +
      'import "list" as list\n' +
      `let value = json.parse("{{\\"a\\": [1, true, null, \\"x\\"], \\"b\\": {{\\"c\\": 2.5}}}}")\n` +
      "print(value.a[1], value.a[2], value.b.c)\n" +
      'let text = json.stringify({name: "Mina", nums: [1, 2]})\n' +
      "print(text)\n" +
      "print(json.stringify([1, 2], true))\n" +
      'print(json.stringify("hi"), json.stringify(null), json.stringify(1.5))\n' +
      'let special = json.parse("{{\\"__proto__\\": 1, \\"constructor\\": 2}}")\n' +
      'print(special["__proto__"], special["constructor"], len(special))\n',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "true null 2.5\n" +
      '{"name":"Mina","nums":[1,2]}\n' +
      "[\n  1,\n  2\n]\n" +
      '"hi" null 1.5\n' +
      "1 2 2\n",
  );
});

test("json module errors are clear", () => {
  const cases = [
    ['json.parse("{{bad}}")\n', [/This text is not valid JSON\./]],
    ["json.stringify({f: function()\nend})\n", [/This function value cannot be written as JSON\./]],
    [
      "let a = []\nlist.push(a, a)\njson.stringify(a)\n",
      [/This value contains itself, so it cannot be written as JSON\./],
    ],
    [
      "let a = {}\na.self = a\njson.stringify(a)\n",
      [/This value contains itself, so it cannot be written as JSON\./],
    ],
    [
      'let flag: any = 1\njson.stringify([1], flag)\n',
      [/json\.stringify needs true or false for 'pretty', but it got number\./],
    ],
  ];
  for (const [body, patterns] of cases) {
    const source = 'import "json" as json\nimport "list" as list\n' + body;
    expectBossError(assert, runSource(source), patterns);
  }
});

test("files module reads, writes, lists and removes files on Node.js", () => {
  const project = makeProject({
    "main.boss":
      'import "files" as files\n' +
      'files.make_folder("sub/deep")\n' +
      'files.write_text("sub/deep/a.txt", "one")\n' +
      'files.append_text("sub/deep/a.txt", " two")\n' +
      'print(files.read_text("sub/deep/a.txt"))\n' +
      'print(files.exists("sub/deep/a.txt"), files.exists("sub/deep/no.txt"))\n' +
      'print(files.list("sub/deep"))\n' +
      'files.remove("sub/deep/a.txt")\n' +
      'print(files.exists("sub/deep/a.txt"))\n',
  });
  try {
    const result = runBoss(["run", project.file("main.boss")], { cwd: project.dir });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, 'one two\ntrue false\n["a.txt"]\nfalse\n');
  } finally {
    project.cleanup();
  }
});

test("files module errors are clear", () => {
  const cases = [
    ['files.read_text("missing.txt")\n', [/I cannot read the file 'missing\.txt'\./, /Check the path/]],
    ['files.list("missing")\n', [/I cannot list the folder 'missing'\./]],
    ['files.write_text("no/such/file.txt", "x")\n', [/I cannot write the file 'no\/such\/file\.txt'\./]],
    ['files.remove("missing.txt")\n', [/I cannot remove the file 'missing\.txt'\./]],
    ['let v: any = 5\nfiles.read_text(v)\n', [/files\.read_text needs text for 'path', but it got number\./]],
  ];
  const project = makeProject({});
  try {
    for (const [body, patterns] of cases) {
      const file = "main.boss";
      const projectCase = makeProject({ [file]: 'import "files" as files\n' + body });
      try {
        const result = runBoss(["run", projectCase.file(file)], { cwd: projectCase.dir });
        expectBossError(assert, result, patterns);
      } finally {
        projectCase.cleanup();
      }
    }
  } finally {
    project.cleanup();
  }
});

test("page and game give clear errors outside a browser", () => {
  const pageResult = runSource('import "page" as page\npage.set_title("x")\n');
  expectBossError(assert, pageResult, [/page only works in a browser\./]);

  const gameResult = runSource('import "game" as game\ngame.open(100, 100)\n');
  expectBossError(assert, gameResult, [/game only works in a browser\./]);
});

test("web module fetches text, JSON, posts JSON and reports errors", async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push({
        method: req.method,
        url: req.url,
        body,
        type: req.headers["content-type"],
      });
      if (req.url === "/text") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("hello web");
      } else if (req.url === "/json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ name: "Mina", nums: [1, 2], ok: true }));
      } else if (req.url === "/echo" && req.method === "POST") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ got: JSON.parse(body), method: "POST" }));
      } else if (req.url === "/empty") {
        res.writeHead(204);
        res.end();
      } else if (req.url === "/badjson") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{not json");
      } else {
        res.writeHead(404);
        res.end("no");
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const project = makeProject({
    "main.boss":
      'import "web" as web\n' +
      `print(web.fetch_text("${base}/text"))\n` +
      `let data = web.fetch_json("${base}/json")\n` +
      "print(data.name, data.nums[1], data.ok)\n" +
      `let answer = web.post_json("${base}/echo", {name: "Ola", count: 2})\n` +
      "print(answer.method, answer.got.name, answer.got.count)\n" +
      `print(web.post_json("${base}/empty", {}))\n` +
      "try\n" +
      `  web.fetch_text("${base}/missing")\n` +
      "catch problem\n" +
      "  print(problem.kind, problem.message)\n" +
      "end\n" +
      "try\n" +
      `  web.fetch_json("${base}/badjson")\n` +
      "catch problem\n" +
      "  print(problem.kind, problem.message)\n" +
      "end\n" +
      "try\n" +
      '  web.fetch_text("http://127.0.0.1:1/nope")\n' +
      "catch problem\n" +
      "  print(problem.kind, problem.message)\n" +
      "end\n",
  });
  try {
    const result = await runBossAsync(["run", project.file("main.boss")]);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trimEnd().split("\n");
    assert.equal(lines[0], "hello web");
    assert.equal(lines[1], "Mina 2 true");
    assert.equal(lines[2], "POST Ola 2");
    assert.equal(lines[3], "null");
    assert.equal(
      lines[4],
      `runtime The server at '${base}/missing' answered with status 404.`,
    );
    assert.equal(
      lines[5],
      `runtime The answer from '${base}/badjson' is not valid JSON.`,
    );
    assert.match(lines[6], /^runtime I cannot reach 'http:\/\/127\.0\.0\.1:1\/nope'\./);

    const post = requests.find((r) => r.url === "/echo");
    assert.ok(post, "expected a POST request");
    assert.equal(post.method, "POST");
    assert.equal(post.type, "application/json");
    assert.deepEqual(JSON.parse(post.body), { name: "Ola", count: 2 });
    assert.ok(requests.some((r) => r.method === "POST" && r.url === "/empty"));
  } finally {
    project.cleanup();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("web POST with an empty answer returns null and a text answer returns text", async () => {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      if (req.url === "/empty") {
        res.writeHead(200);
        res.end("   ");
      } else if (req.url === "/text-answer") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("plain reply " + JSON.parse(body).name);
      } else {
        res.writeHead(500);
        res.end("bad");
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const project = makeProject({
    "main.boss":
      'import "web" as web\n' +
      `print(web.post_json("${base}/empty", {ok: true}) == null)\n` +
      `print(web.post_json("${base}/text-answer", {name: "Ola"}))\n` +
      "try\n" +
      `  web.post_json("${base}/fail", {})\n` +
      "catch problem\n" +
      "  print(problem.message)\n" +
      "end\n",
  });
  try {
    const result = await runBossAsync(["run", project.file("main.boss")]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      `true\nplain reply Ola\nThe server at '${base}/fail' answered with status 500.\n`,
    );
  } finally {
    project.cleanup();
    await new Promise((resolve) => server.close(resolve));
  }
});
