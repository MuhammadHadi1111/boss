# Boss

Boss is a small language for people who are new to code. Boss files end in `.boss`. You close a block with `end`. You do not write semicolons. Errors use plain English, carry an error code, and end with a `What to do:` line.

Boss compiles to JavaScript by default, for pages, games, servers, agents, and the browser playground. It can also compile plain programs to a real native binary with a C compiler. It has a command line tool, a standard library, a live prompt, browser pages, games, a web request tool, agent tools, a formatter, a linter, a test runner, and a browser playground. It uses only Node.js and has no third-party packages.

Try it in your browser with no install: https://muhammadhadi1111.github.io/boss/

## Requirements

- Node.js 22 or newer.
- A C compiler (gcc, cc, or clang) for native builds only. Set `CC` to choose a compiler.

## Install

From the project folder, link the command one time:

```bash
npm link
```

Then use `boss` in any folder. You can also run `./boss` directly from the project folder without linking.

## Commands

```bash
boss run file.boss                  # Run a program on Node.js.
boss check file.boss                # Check syntax and types only.
boss build file.boss                # Write file.js next to the source.
boss build file.boss --html         # Write a ready HTML page.
boss build file.boss --min          # Write a smaller file.min.js.
boss build file.boss --native       # Write a native program. Use -n too.
boss run file.boss --native         # Build and run a native program. Use -n too.
boss build file.boss --out path     # Write to a chosen path.
boss test file.boss                 # Run test blocks. Passing files are cached in .boss-cache/.
boss fmt file.boss                  # Format a file. Add --check to test only.
boss lint file.boss                 # Show helpful warnings.
boss fix file.boss                  # Fix small safe mistakes.
boss explain E010                   # Explain an error code. Use no code to list all codes.
boss doc [file.boss] --out ref.md   # Make a Markdown reference for modules and tools.
boss new name --template cli|web|game  # Make a new project folder.
boss list-modules                   # List the built-in modules. Add --json for JSON.
boss repl                           # Open the live prompt. Type exit to quit.
boss tools file.boss                # Print the tool list as JSON.
boss call file.boss name json       # Call one tool with JSON input.
boss help                           # Show the command list.
boss version                        # Show the version.
```

Errors in a program stop at the first problem and exit with code `1`. Command line usage errors exit with code `2`. The live prompt keeps going after an error. Every error has a code, from `E010` to `E080`; run `boss explain CODE` to learn what to do.

## Native programs

A native build makes a real standalone program. It needs no Node.js after the build.

```bash
boss build hello.boss --native          # Writes hello next to the source.
boss build hello.boss --native --out app/bin/hello
boss run hello.boss --native            # Builds in a temp folder, runs it, and deletes it.
```

`-n` is a short form for `--native`. Boss writes C, calls `gcc` (or `cc` / `clang` if `gcc` is missing), and deletes its temporary C files. The C runtime is in `src/native/`. It uses an arena for memory and frees it at exit.

Native builds work with:

- One file or several `.boss` files that import each other from the same folder.
- `let`, `const`, functions with returns and type hints, `if`/`else`, `while`, `for`, `break`, `continue`, lists, maps, text with `{}`, `try`/`catch`/`throw`, `print`, `input`, `len`, `number`, `error`, `type_name`, `is_null`, and `env`.
- The `text`, `list`, `map`, `math`, `random`, `time`, `date`, `regex`, `json`, and `files` modules.
- `tool` blocks: they are allowed in a native build and are ignored when it runs. Use `boss tools` and `boss call` (the JavaScript path) to call tools.
- Named top-level functions passed to `list.map`, `list.filter`, and `list.reduce`.

Native builds do not support these yet:

- `page`, `game`, and `web` stay on the JavaScript path. Use `--html` for pages and games, or use the browser playground.
- Anonymous functions (`function() ... end`), closures, functions inside a block, named arguments on a function value, and using a function or module function as a value.

When a file uses something the native build cannot make, Boss stops with an error (`E200`, `E201`, or `E202`), the line, and a `What to do:` line that says to use plain `boss run`. It never writes a broken C file or a half-made binary. Run `boss list-modules` to see which modules work in native builds.

Use the JavaScript build for pages, games, and the browser playground. Use `--native` for command line programs that should start fast and run without Node.js. [docs/benchmarks.md](docs/benchmarks.md) has measured numbers.

## Try it in the browser

Open https://muhammadhadi1111.github.io/boss/. Pick an example, press **Run**, and see the output. Programs that use `page` or `game` run in a sandboxed frame inside the page. Press **Share** to put your code in the link. The full guide is at https://muhammadhadi1111.github.io/boss/guide.html.

The playground compiler is in `docs/playground-engine.js`. It is made from `src/` with `node scripts/build-playground.js` and needs no Node.js in the browser.

## Examples

| File | What it shows | Command |
| --- | --- | --- |
| `examples/hello.boss` | First program | `boss run examples/hello.boss` |
| `examples/calculator.boss` | Input, loops, functions, errors | `boss run examples/calculator.boss` |
| `examples/todo.boss` | Browser page with a list and buttons | `boss build examples/todo.boss --html` |
| `examples/website.boss` | Browser page with a button | `boss build examples/website.boss --html` |
| `examples/game.boss` | Canvas game with keyboard and touch | `boss build examples/game.boss --html` |
| `examples/agent.boss` | Agent tools | `boss tools examples/agent.boss` |

Open a built `.html` file in a browser.

Call an agent tool:

```bash
boss call examples/agent.boss add_numbers '{"a": 2, "b": 3}'
```

## Standard library

The built-in modules are `text`, `list`, `map`, `math`, `random`, `time`, `date`, `regex`, `json`, `page`, `game`, `files`, and `web`. Run `boss list-modules` for every function and its inputs, and for a `native build: yes/no` line. Run `boss doc` for a Markdown reference.

- `date` has `now`, `make`, `parse`, `format`, `add_days`, `days_between`, and `compare`.
- `regex` has `test`, `find`, `find_all`, `groups`, `replace`, `split`, and `escape`.
- `text`, `list`, and `map` have extra helpers such as `text.words`, `text.pad_start`, `list.sum`, `list.unique`, `map.copy`, and `map.from_entries`.
- `check` and `check_equal` are global functions for test blocks.

## Learn Boss

Read [docs/guide.md](docs/guide.md). It has fifteen short lessons that start from zero, and every Boss program in it is tested. The guide is also on the website: https://muhammadhadi1111.github.io/boss/guide.html

1. First program
2. Values
3. Choices
4. Loops
5. Functions
6. Lists and maps
7. A small page
8. A small game
9. An agent tool
10. Test your code
11. Dates and regex
12. More text, list, and map helpers
13. Format, lint, fix, explain, and check
14. New projects, docs, and modules
15. Smaller builds, sharing, and the playground

## Built for agents

- Read [skills/boss/SKILL.md](skills/boss/SKILL.md) for a full agent guide to files, syntax, commands, the standard library, tests, and tools.
- Read [AGENTS.md](AGENTS.md) for the same facts in a short list.
- `boss tools file.boss` prints JSON schemas for tool blocks.
- `boss call file.boss name json` calls one tool and prints JSON only.
- `boss check file.boss` checks syntax and types without running the program.

## Test

```bash
node --test
```

or:

```bash
npm test
```

## Benchmarks

[docs/benchmarks.md](docs/benchmarks.md) has measured output sizes and build and start times for the earlier build, the default build, and `--min`, plus a native build comparison (binary size, build time, and run time against the JavaScript build) with the machine, compiler versions, and method written down.

## License

MIT. See [LICENSE](LICENSE).
