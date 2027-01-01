# Boss

Boss is a small language for people who are new to code. Boss files end in `.boss`. You close a block with `end`. You do not write semicolons. Errors use plain English and end with a `What to do:` line.

Boss compiles to JavaScript. It has a command line tool, a standard library, a live prompt, browser pages, games, a web request tool, and agent tools. It uses only Node.js and has no third-party packages.

## Requirements

- Node.js 22 or newer.

## Install

From the project folder, link the command one time:

```bash
npm link
```

Then use `boss` in any folder. You can also run `./boss` directly from the project folder without linking.

## Commands

```bash
boss run file.boss                  # Run a program on Node.js.
boss build file.boss                # Write file.js next to the source.
boss build file.boss --html         # Write a ready HTML page.
boss build file.boss --out path     # Write to a chosen path.
boss repl                           # Open the live prompt. Type exit to quit.
boss tools file.boss                # Print the tool list as JSON.
boss call file.boss name json       # Call one tool with JSON input.
boss help                           # Show the command list.
boss version                        # Show the version.
```

Errors in a program stop at the first problem and exit with code `1`. Command line usage errors exit with code `2`. The live prompt keeps going after an error.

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

## Learn Boss

Read [docs/guide.md](docs/guide.md). It has nine short lessons that start from zero:

1. First program
2. Values
3. Choices
4. Loops
5. Functions
6. Lists and maps
7. A small page
8. A small game
9. An agent tool

## Test

```bash
node --test
```

or:

```bash
npm test
```

## License

MIT. See [LICENSE](LICENSE).
