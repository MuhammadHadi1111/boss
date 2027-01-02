import test from "node:test";
import assert from "node:assert/strict";
import { expectBossError, runSource } from "./helpers.js";

test("regex module finds, replaces, splits, tests and escapes", () => {
  const result = runSource(
    'import "regex" as regex\n' +
      'print(regex.test("Hello 42", "\\\\d+"), regex.test("Hello", "^\\\\d+$"))\n' +
      'print(regex.test("Hello", "hello", "i"))\n' +
      'print(regex.find("abc 123 def", "\\\\d+"), regex.find("abc", "\\\\d+"))\n' +
      'print(regex.find_all("a1 b22 c333", "\\\\d+"))\n' +
      'print(regex.find_all("aA", "a", "i"))\n' +
      'print(regex.groups("2027-01-02", "(\\\\d+)-(\\\\d+)-(\\\\d+)"))\n' +
      'print(regex.groups("abc", "\\\\d+"))\n' +
      'print(regex.groups("a1", "(a)(x)?(1)"))\n' +
      'print(regex.replace("a-b-c", "-", ":"))\n' +
      'print(regex.replace("Mina and Ola", "(\\\\w+) and (\\\\w+)", "$2 and $1"))\n' +
      'print(regex.split("a1b22c", "\\\\d+"))\n' +
      'print(regex.escape("a.b*c"), regex.test("axb", regex.escape("a.b")))\n',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    'true false\n' +
      "true\n" +
      "123 null\n" +
      '["1", "22", "333"]\n' +
      '["a", "A"]\n' +
      '["2027", "01", "02"]\n' +
      "null\n" +
      '["a", null, "1"]\n' +
      "a:b:c\n" +
      "Ola and Mina\n" +
      '["a", "b", "c"]\n' +
      "a\\.b\\*c false\n",
  );
});

test("regex module errors are clear", () => {
  const cases = [
    ['regex.test("a", "[", "z")\n', [/regex\.test does not know the flags 'z'\./, /Use flags like/]],
    ['regex.test("a", "[", "ii")\n', [/regex\.test does not know the flags 'ii'\./]],
    ['regex.test("a", "[")\n', [/regex\.test cannot use the pattern '\['\./, /regex\.escape/]],
    ['regex.find("a", "(?<")\n', [/regex\.find cannot use the pattern/]],
    ['let p: any = 5\nregex.find_all("a", p)\n', [/regex\.find_all needs text for 'pattern', but it got number\./]],
    ['let f: any = 5\nregex.replace("a", "a", "b", f)\n', [/regex\.replace needs text for 'flags', but it got number\./]],
  ];
  for (const [body, patterns] of cases) {
    expectBossError(assert, runSource(`import "regex" as regex\n${body}`), patterns);
  }
});

test("date module parses, formats, adds days and compares", () => {
  const result = runSource(
    'import "date" as date\n' +
      'let day = date.parse("2027-01-02")\n' +
      "print(day.year, day.month, day.day, day.hour, day.minute, day.second)\n" +
      'let at = date.parse("2027-01-02 15:30:45")\n' +
      "print(at.hour, at.minute, at.second)\n" +
      'print(date.format(day), date.format(at, "YYYY/MM/DD HH:mm:ss"))\n' +
      'print(date.format(date.parse("2027-01-02T03:04:05Z"), "YY-MM-DD HH:mm"))\n' +
      'print(date.format(date.add_days(day, 30), "YYYY-MM-DD"))\n' +
      'print(date.format(date.add_days(day, -2), "YYYY-MM-DD"))\n' +
      'print(date.days_between(date.parse("2027-01-01"), date.parse("2027-01-11")))\n' +
      'print(date.days_between(date.parse("2027-01-11"), date.parse("2027-01-01")))\n' +
      'print(date.compare(day, day), date.compare(day, date.parse("2027-01-03")), date.compare(day, date.parse("2027-01-01")))\n' +
      "let made = date.make(2027, 2, 28, 12, 0, 0)\n" +
      'print(date.format(made, "YYYY-MM-DD HH:mm"))\n' +
      'print(date.format(date.add_days(made, 1), "YYYY-MM-DD"))\n' +
      "let now = date.now()\n" +
      "print(now.year > 2000, now.month >= 1, now.month <= 12)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "2027 1 2 0 0 0\n" +
      "15 30 45\n" +
      "2027-01-02 00:00:00 2027/01/02 15:30:45\n" +
      "27-01-02 03:04\n" +
      "2027-02-01\n" +
      "2026-12-31\n" +
      "10\n" +
      "-10\n" +
      "0 -1 1\n" +
      "2027-02-28 12:00\n" +
      "2027-03-01\n" +
      "true true true\n",
  );
});

test("date module errors are clear", () => {
  const cases = [
    ['date.parse("tomorrow")\n', [/date\.parse cannot read 'tomorrow'\./, /Use a date like/]],
    ['date.parse("2027-02-30")\n', [/date\.parse cannot make 2027-2-30, because that day is not on the calendar\./]],
    ["date.make(2027, 13, 1)\n", [/date\.make needs a month from 1 to 12, but it got 13\./]],
    ["date.make(2027, 1, 1.5)\n", [/date\.make needs a whole number for 'day'/]],
    ['let v: any = "x"\ndate.format(v)\n', [/date\.format needs a date for 'when', but it got text\./]],
    ['date.add_days(date.parse("2027-01-01"), 9999999)\n', [/date\.add_days went outside the years 1000 to 9999\./]],
    ["let a: any = 1\nlet b: any = 2\ndate.compare(a, b)\n", [/date\.compare needs a date for 'first', but it got number\./]],
    ['let p: any = 5\ndate.format(date.parse("2027-01-01"), p)\n', [/date\.format needs text for 'pattern', but it got number\./]],
  ];
  for (const [body, patterns] of cases) {
    expectBossError(assert, runSource(`import "date" as date\n${body}`), patterns);
  }
});

test("new text, list and map helpers work", () => {
  const result = runSource(
    'import "text" as text\n' +
      'import "list" as list\n' +
      'import "map" as map\n' +
      'print(text.capitalize("boss"), text.capitalize(""), text.capitalize("héllo"))\n' +
      'print(text.pad_start("7", 3, "0"), text.pad_end("ab", 5, "."), text.pad_start("x", 3))\n' +
      'print(text.lines("a\\nb\\nc"), text.words("  one  two\\nthree "), text.words("   "))\n' +
      'print(text.last_index_of("banana", "a"), text.last_index_of("abc", "z"), text.last_index_of("abc", ""))\n' +
      'print(text.reverse("abc"), text.reverse("héllo"), text.count("banana", "a"), text.count("aaa", "aa"))\n' +
      "print(list.first([5, 6]), list.last([5, 6]), list.first([]), list.last([]))\n" +
      "print(list.sum([1, 2, 3]), list.sum([]), list.unique([1, 2, 1, {a: 1}, {a: 1}]))\n" +
      "print(list.flatten([[1, 2], [], [3]]))\n" +
      "let items = [1, 2]\n" +
      "print(list.clear(items), items)\n" +
      "let stock = {a: 1, b: 2}\n" +
      "let copy = map.copy(stock)\n" +
      'map.set(copy, "c", 3)\n' +
      "print(stock, copy)\n" +
      "print(map.from_entries(map.entries(stock)))\n" +
      "print(map.clear(copy), copy)\n",
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "Boss  Héllo\n" +
      "007 ab...   x\n" +
      '["a", "b", "c"] ["one", "two", "three"] []\n' +
      "5 -1 3\n" +
      "cba olléh 3 1\n" +
      "5 6 null null\n" +
      "6 0 [1, 2, {\"a\": 1}]\n" +
      "[1, 2, 3]\n" +
      "[] []\n" +
      '{"a": 1, "b": 2} {"a": 1, "b": 2, "c": 3}\n' +
      '{"a": 1, "b": 2}\n' +
      "{} {}\n",
  );
});

test("new helper errors are clear", () => {
  const cases = [
    ['text.pad_start("a", -1)\n', [/text\.pad_start needs a width from 0 to 100000\./]],
    ['text.pad_end("a", 3, "")\n', [/text\.pad_end needs a fill that is not empty\./]],
    ['text.count("abc", "")\n', [/text\.count needs a part that is not empty\./]],
    ['let v: any = 1\ntext.pad_start(v, 3)\n', [/text\.pad_start needs text for 'text', but it got number\./]],
    ["list.sum([1, \"x\"])\n", [/list\.sum needs a list of numbers, but item 1 is text\./]],
    ["list.flatten([[1], 2])\n", [/list\.flatten needs each item to be a list, but item 1 is number\./]],
    ['let v: any = "abc"\nlist.unique(v)\n', [/list\.unique needs a list for 'list', but it got text\./]],
    ['map.from_entries([{key: "a", value: 1}, {key: "a", value: 2}])\n', [/map\.from_entries found the key 'a' two times\./]],
    ['map.from_entries([1])\n', [/map\.from_entries needs each item to be a map with a text key/]],
    ['let v: any = "x"\nmap.copy(v)\n', [/map\.copy needs a map for 'map', but it got text\./]],
  ];
  const imports = 'import "text" as text\nimport "list" as list\nimport "map" as map\n';
  for (const [body, patterns] of cases) {
    expectBossError(assert, runSource(imports + body), patterns);
  }
});
