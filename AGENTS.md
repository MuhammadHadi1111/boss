# Boss agent notes

Boss is a small language that compiles to JavaScript for pages, games, servers, and agent tools. Boss files end in `.boss`. Blocks close with `end`. Do not use semicolons. All errors start with `Boss error E0xx in file at line L, column C` and end with a `What to do:` line.

For the full guide for AI agents, read [skills/boss/SKILL.md](skills/boss/SKILL.md).

## Files and syntax

- `.boss` files only. Blocks: `function`, `if`/`else if`/`else`, `while`, `for`, `try`/`catch`, `tool`, `test` all close with `end`.
- Values: numbers, text in double quotes, `true`, `false`, `null`, lists `[...]`, maps `{key: value}`.
- `let` changes, `const` does not. Optional type hints: `number`, `text`, `boolean`, `list`, `map`, `function`, `nothing`, `any`.
- Logic words: `and`, `or`, `not`. Compare with `==`, `!=`, `<`, `<=`, `>`, `>=`.
- Text values: `"Hello, {name}"`; literal braces: `{{` and `}}`. Comments start with `#`.
- Functions: `function name(a: number, b: number = 1) returns number` ... `end`. Named arguments work: `name(a = 2, b = 3)`.
- Imports: `import "text" as text` or `import "./helper.boss" as helper`. Exports: `export function`, `export let`, `export const`.
- Tools: `tool "name" with "What it does."` then `input field: type, "Description."`, optional `returns type`, then the body, then `end`.
- Tests: `test "name"` at top level with `check(condition, message?)` and `check_equal(actual, expected, message?)`, then `end`.
- All calls wait for their work by themselves. You do not write `await`.

## Commands

```bash
boss run file.boss                 # run
boss check file.boss               # syntax and types only
boss build file.boss               # write file.js
boss build file.boss --html        # write file.html
boss build file.boss --min         # write smaller file.min.js
boss build file.boss --out path    # choose output path
boss test file.boss                # run test blocks; cache in .boss-cache/
boss fmt file.boss                 # format; --check to only check
boss lint file.boss                # show warnings
boss fix file.boss                 # fix ; ! && || // mistakes
boss explain E010                  # explain an error code
boss doc file.boss --out ref.md    # Markdown reference for modules and tools
boss new name --template cli|web|game
boss list-modules                  # add --json for JSON
boss repl
boss tools file.boss
boss call file.boss name '{"a": 2}'
```

Error codes: E010 syntax, E011 missing end, E020 name, E030 type, E040 call, E050 runtime, E060 file or module, E070 command line, E080 test.

## Standard library

Globals: `print`, `input`, `len`, `number`, `error`, `type_name`, `is_null`, `check`, `check_equal`, `env` (`env.is_browser`, `env.is_server`).

- `text`: of, upper, lower, trim, split, join, replace, slice, index_of, contains, starts_with, ends_with, repeat, capitalize, pad_start, pad_end, lines, words, last_index_of, reverse, count
- `list`: push, pop, insert, remove_at, set, slice, concat, index_of, contains, sorted, reversed, map, filter, reduce, first, last, sum, unique, clear, flatten
- `map`: keys, values, entries, get, has, set, remove, merged, copy, clear, from_entries
- `math`: abs, floor, ceil, round, min, max, sqrt, power, sin, cos, tan, `math.pi`
- `random`: seed, number, integer, pick, shuffle
- `time`: now_ms, sleep, iso
- `date`: now, make, parse, format, add_days, days_between, compare
- `regex`: test, find, find_all, groups, replace, split, escape
- `json`: parse, stringify
- `page`: body, by_id, query, query_all, create, clear, append, remove, set_text, value, set_value, set_style, add_class, remove_class, on_click, on_input, on_submit, set_title, focus
- `game`: open, clear, rect, circle, line, text, on_frame, key_down, touch_active, touch_x, touch_y, stop
- `files`: read_text, write_text, append_text, exists, list, remove, make_folder (Node.js only)
- `web`: fetch_text, fetch_json, post_json

## Tests

Write `test "name"` blocks with `check_equal` and `check`. Run `boss test file.boss`. `PASS` and `FAIL` lines show each result; exit code is 0 only when all pass. Passing runs are cached in `.boss-cache/` and skipped with `SKIP file.boss (unchanged since last pass)` until the file or its imports change. Use `boss test file.boss --no-cache` to force a run. Run the project test suite for Boss itself with `node --test`.

## Tools for agents

`boss tools file.boss` prints JSON schemas. `boss call file.boss tool_name '{"input": "value"}'` prints `{"ok": true, "result": ...}` or `{"ok": false, "error": {...}}`. Run tool output is JSON only; program `print` output is held back during the tool call.

## Browser playground

https://muhammadhadi1111.github.io/boss/ compiles and runs one `.boss` file in the browser with no install. `page` and `game` programs run in a sandboxed frame. The guide is at https://muhammadhadi1111.github.io/boss/guide.html.
