# Boss skill

Boss is a small language that compiles to JavaScript. It is made for people who are new to code. Boss files end in `.boss`. Blocks close with `end`. Do not use semicolons.

Use this file when you write, run, test, or call Boss code.

## Files

- Save Boss code in files that end with `.boss`, for example `main.boss` or `tests.boss`.
- A Boss file can `import "text" as text` for a built-in module, or `import "./other.boss" as other` for a local file.
- `export function name(...)` and `export let name = value` let other files use a name.
- `boss new name` makes a new project folder with a `main.boss` file.

## Syntax

```boss
# A comment starts with #.
import "text" as text

let name = "Mina"          # can change later
const limit = 10           # never changes
let age: number = 12       # optional type hint

function greet(who: text, greeting: text = "Hello") returns text
  return "{greeting}, {who}!"
end

if age >= 13
  print("Teen")
else if age >= 10
  print("Almost a teen")
else
  print("Child")
end

for n in 1 to 3
  print(n)
end

while age > 0
  age = age - 1
end

let fruits = ["apple", "banana"]
let stock = {apple: 2, banana: 0}
print(fruits[0], stock["apple"], stock.apple, len(fruits))

try
  print(1 / 0)
catch problem
  print(problem.message)
end

tool "add_numbers" with "Add two numbers."
  input a: number, "The first number."
  input b: number, "The second number."
  returns number
  return a + b
end

test "one plus one is two"
  check_equal(1 + 1, 2)
end
```

Rules:

- Close `if`, `else`, `while`, `for`, `function`, `try`, `tool`, and `test` blocks with `end`.
- Use `and`, `or`, `not` for logic. Do not use `&&`, `||`, or `!`.
- `=` changes a value. `==` compares two values.
- Text uses double quotes. Put a value inside text with `{name}`. Write `{{` for a real `{`.
- A condition must be `true` or `false`.
- Types: `number`, `text`, `boolean`, `list`, `map`, `function`, `nothing`, `any`.
- `null` means no value.
- Every error starts with `Boss error E0xx in file at line L, column C` and ends with a `What to do:` line.
- Error codes: E010 syntax, E011 missing end, E020 name, E030 type, E040 call, E050 runtime, E060 file or module, E070 command line, E080 test, E090 C compiler problem, E200 feature not supported in a native build, E201 browser or web module in a native build, E202 function value in a native build. Run `boss explain CODE`.

## Native builds

`boss build file.boss --native` (or `-n`) makes a real standalone program with gcc, cc, or clang. `boss run file.boss --native` builds and runs it. The output needs no Node.js. Native builds support one file or `.boss` imports from the same folder, `let`/`const`, functions with returns and type hints, `if`/`else`, `while`, `for`, `break`/`continue`, lists, maps, text with `{}`, `try`/`catch`/`throw`, `print`, `input`, `len`, `number`, `error`, `type_name`, `is_null`, `env`, the modules `text`, `list`, `map`, `math`, `random`, `time`, `date`, `regex`, `json`, and `files`, named top-level functions passed to `list.map`/`list.filter`/`list.reduce`, and `tool` blocks (ignored when the program runs; use `boss tools` and `boss call` on the JavaScript path). Native builds do not support `page`, `game`, `web`, anonymous functions, closures, functions inside blocks, or function values. Those stop with E200, E201, or E202 and a `What to do:` line that says to use plain `boss run`. `boss test` stays on the JavaScript path. Use the JavaScript build for pages, games, and the browser playground. `boss list-modules` shows `native build: yes/no` for each module.

## Commands

```bash
boss run file.boss                 # run on Node.js
boss check file.boss               # check syntax and types only
boss build file.boss               # write file.js
boss build file.boss --html        # write a ready HTML page
boss build file.boss --min         # write a smaller file.min.js
boss build file.boss --native      # write a native binary with gcc; -n is short
boss run file.boss --native        # build and run a native program; -n is short
boss build file.boss --out path    # write to a chosen path
boss test file.boss                # run test blocks, with a cache in .boss-cache/
boss test file.boss --no-cache     # run all tests and skip the cache
boss fmt file.boss                 # format a file; add --check to only check
boss lint file.boss                # show warnings
boss fix file.boss                 # fix small safe mistakes (; ! && || //)
boss explain E030                  # explain an error code
boss doc file.boss --out ref.md    # make a Markdown reference for modules and tools
boss new myapp --template web      # templates: cli, web, game
boss list-modules                  # list built-in modules; add --json for JSON
boss repl                          # live prompt; names stay between lines
boss tools file.boss               # print tool list as JSON
boss call file.boss name json      # call one tool with JSON input
boss help
boss version
```

The playground at https://muhammadhadi1111.github.io/boss/ runs Boss in a browser with no install. Programs that import `page` or `game` run in a sandboxed frame.

## Global functions

- `print(value, ...)` — show values on one line.
- `input(prompt?)` — read one line of text (Node.js, or a browser prompt).
- `len(value)` — count items in a list, map, or text.
- `number(value)` — turn text or a number into a number.
- `error(message)` — make an error value with `message` and `kind`.
- `type_name(value)` — give the type name of a value.
- `is_null(value)` — true when the value is `null`.
- `check(condition, message?)` — fail a test when the condition is not true.
- `check_equal(actual, expected, message?)` — fail a test when the values are not equal.
- `env` — a map with `env.is_browser` and `env.is_server`.

## Modules

Import a module with `import "name" as name`. Run `boss list-modules` for signatures.

- `text`: of, upper, lower, trim, split, join, replace, slice, index_of, contains, starts_with, ends_with, repeat, capitalize, pad_start, pad_end, lines, words, last_index_of, reverse, count
- `list`: push, pop, insert, remove_at, set, slice, concat, index_of, contains, sorted, reversed, map, filter, reduce, first, last, sum, unique, clear, flatten
- `map`: keys, values, entries, get, has, set, remove, merged, copy, clear, from_entries
- `math`: abs, floor, ceil, round, min, max, sqrt, power, sin, cos, tan, and `math.pi`
- `random`: seed, number, integer, pick, shuffle
- `time`: now_ms, sleep, iso
- `date`: now, make, parse, format, add_days, days_between, compare (dates are maps with year, month, day, hour, minute, second, millisecond in UTC)
- `regex`: test, find, find_all, groups, replace, split, escape
- `json`: parse, stringify
- `page`: body, by_id, query, query_all, create, clear, append, remove, set_text, value, set_value, set_style, add_class, remove_class, on_click, on_input, on_submit, set_title, focus
- `game`: open, clear, rect, circle, line, text, on_frame, key_down, touch_active, touch_x, touch_y, stop
- `files`: read_text, write_text, append_text, exists, list, remove, make_folder (Node.js only)
- `web`: fetch_text, fetch_json, post_json

## Tests

Put test blocks at the top level of a `.boss` file:

```boss
test "adds numbers"
  check_equal(2 + 3, 5)
  check(2 + 3 < 10, "the sum is small")
end
```

Run `boss test file.boss`. Each test prints `PASS name` or `FAIL name`. A failed test prints the Boss error with the line and a `What to do:` line. The command exits 0 only when every test passes. When all tests pass, the result is saved under `.boss-cache/`. The next run with the same file and imports prints `SKIP file.boss (unchanged since last pass)` and exits 0. Use `--no-cache` to run every test again. `boss run` ignores test blocks.

## Tools

A `tool` block is an action for an agent. Put it at the top level of a `.boss` file.

```boss
tool "add_numbers" with "Add two numbers."
  input a: number, "The first number."
  input b: number, "The second number."
  returns number
  return a + b
end
```

- `boss tools file.boss` prints JSON schemas for all tools.
- `boss call file.boss add_numbers '{"a": 2, "b": 3}'` prints `{ "ok": true, "result": 5 }`.
- Bad input gives JSON with `"ok": false`, a clear message, and a `What to do:` hint. Bad tool input exits 1.

## More help

- `docs/guide.md` has short lessons from zero.
- `docs/benchmarks.md` has measured build sizes and times.
- `examples/` has complete programs: hello, calculator, todo, website, game, agent.
- Error details: `boss explain E010` and the other error codes.
