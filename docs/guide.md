# The Boss guide

Boss is a small language for people who are new to code. You write files that end in `.boss`. You close a block with `end`. You do not write semicolons. Boss turns your program into JavaScript, or into a native program with a C compiler.

Read the lessons in order. Each lesson has one short program. Save each program in a file with the name shown, then run it with the command shown.

## Before you start

- Install Node.js 22 or newer.
- Open a terminal in the Boss project folder.
- In this folder, run commands as `./boss run hello.boss`. To type `boss` instead, run `npm link` one time. This guide writes `boss`.
- If Boss finds a problem, it stops and shows `Boss error E0xx in ...` with the line and a `What to do:` line. The code (like `E030`) names the kind of problem. Read that line and fix the program.

## Lesson 1: Your first program

Save this program as `hello.boss`:

```boss
print("Hello from Boss!")
```

Run it:

```bash
boss run hello.boss
```

Output:

```text
Hello from Boss!
```

`print` shows a value on the screen. Text goes inside double quotes. A line that starts with `#` is a comment, and Boss skips it.

## Lesson 2: Values

Save this program as `values.boss`:

```boss
let name = "Mina"
let age = 12
let happy = true
let note = null
let next_age = age + 1

print("{name} is {age} years old.")
print("Next year: {next_age}")
print("Happy: {happy}")
print("Note: {note}")
```

Run it:

```bash
boss run values.boss
```

Output:

```text
Mina is 12 years old.
Next year: 13
Happy: true
Note: null
```

`let` makes a named value. You can change it later. `const` makes a value that never changes.

Boss has these simple values:

- A number, like `12` or `3.5`.
- Text, like `"Mina"`.
- A boolean: `true` or `false`.
- `null`, which means "no value".

Text between `{` and `}` puts a value inside the text. To show literal braces, write `{{` and `}}`.

You can add a type hint after a name. For example, `let age: number = 12`. The hint is optional. Boss checks it and gives a clear error when the value has the wrong type.

## Lesson 3: Choices

Save this program as `choices.boss`:

```boss
let score = 7

if score >= 10
  print("Great!")
else if score >= 5
  print("Good job.")
else
  print("Keep trying.")
end
```

Run it:

```bash
boss run choices.boss
```

Output:

```text
Good job.
```

`if` runs the lines below it only when the condition is `true`. `else if` checks another condition. `else` runs when nothing else matched. Every `if` block ends with `end`.

You can compare values with `==`, `!=`, `<`, `<=`, `>`, and `>=`. Join two conditions with `and` or `or`, and flip one with `not`. A condition must be `true` or `false`.

Try changing `score` to `12` and run the program again.

## Lesson 4: Loops

Save this program as `loops.boss`:

```boss
for step in 1 to 3
  print("Count: {step}")
end

let countdown = 2
while countdown > 0
  print("Left: {countdown}")
  countdown = countdown - 1
end
```

Run it:

```bash
boss run loops.boss
```

Output:

```text
Count: 1
Count: 2
Count: 3
Left: 2
Left: 1
```

A `for ... in ... to ...` loop counts from the first number to the last number. `4 to 1` counts down. You can also loop over a list, text, or map with `for item in items`.

A `while` loop runs again and again while its condition is `true`. Use `break` to leave a loop early, and `continue` to jump to the next round.

## Lesson 5: Functions

Save this program as `functions.boss`:

```boss
function greet(name: text, greeting: text = "Hello") returns text
  return "{greeting}, {name}!"
end

print(greet("Mina"))
print(greet(name = "Omar", greeting = "Welcome"))

function make_counter()
  let count = 0
  return function()
    count = count + 1
    return count
  end
end

let next = make_counter()
print(next())
print(next())
```

Run it:

```bash
boss run functions.boss
```

Output:

```text
Hello, Mina!
Welcome, Omar!
1
2
```

A `function` groups lines and gives them a name. `return` sends a value back. `greeting: text = "Hello"` is an optional input with a default value.

You can give inputs by position, like `greet("Mina")`, or by name, like `greet(name = "Omar", greeting = "Welcome")`. Named inputs are easier to read.

The function inside `make_counter` remembers `count` after `make_counter` returns. This is called a closure. Each call to `next` adds one to the same `count`.

## Lesson 6: Lists and maps

Save this program as `collections.boss`:

```boss
import "list" as list
import "map" as map

let fruits = ["apple", "banana"]
list.push(fruits, "cherry")

for fruit in fruits
  print(fruit)
end

print(list.sorted(fruits))

let stock = {apple: 2, banana: 0}
map.set(stock, "cherry", 5)
print(map.get(stock, "banana", 0))
print(map.has(stock, "apple"), len(stock))
```

Run it:

```bash
boss run collections.boss
```

Output:

```text
apple
banana
cherry
["apple", "banana", "cherry"]
0
true 3
```

A list holds values in order: `["apple", "banana"]`. The first item is at index `0`. You can read an item with `fruits[0]` and change it with `fruits[0] = "pear"`.

A map holds values under keys: `{apple: 2, banana: 0}`. Read a key with `stock["apple"]` or `stock.apple`. `map.get(stock, "banana", 0)` uses `0` when the key is missing.

`len` gives the number of items in a list, map, or text. The `list` and `map` modules have more helpers, such as `list.push`, `list.pop`, `list.sorted`, `map.keys`, and `map.remove`.

## Lesson 7: A small page

Save this program as `page.boss`:

```boss
import "page" as page

page.set_title("My first page")
let body = page.body()

let title = page.create("h1")
page.set_text(title, "Hello from Boss")
page.append(body, title)

let line = page.create("p")
page.set_text(line, "Click the button to change this text.")
page.append(body, line)

let button = page.create("button")
page.set_text(button, "Click me")
page.append(body, button)

let clicks = 0
page.on_click(button, function()
  clicks = clicks + 1
  page.set_text(line, "You clicked {clicks} time.")
end)
```

Build the page:

```bash
boss build page.boss --html
```

Open `page.html` in a browser. Click the button. The text changes to "You clicked 1 time.", then "You clicked 2 time.", and so on.

`page.body()` is the page itself. `page.create` makes a new page element, such as a heading, paragraph, or button. `page.append` places one element inside another. `page.on_click` runs your function each time the button is clicked.

Boss waits for each page call to finish by itself. You do not need extra words for that.

## Lesson 8: A small game

Save this program as `game.boss`:

```boss
import "game" as game

let screen = game.open(480, 320)
let x = 240
let y = 160

function update(frame)
  if game.key_down(screen, "left")
    x = x - 180 * frame.dt
  end
  if game.key_down(screen, "right")
    x = x + 180 * frame.dt
  end
  if game.key_down(screen, "up")
    y = y - 180 * frame.dt
  end
  if game.key_down(screen, "down")
    y = y + 180 * frame.dt
  end
  if game.touch_active(screen)
    x = game.touch_x(screen)
    y = game.touch_y(screen)
  end

  if x < 18
    x = 18
  end
  if x > 462
    x = 462
  end
  if y < 18
    y = 18
  end
  if y > 302
    y = 302
  end

  game.clear(screen, "#111827")
  game.circle(screen, x, y, 18, "#f59e0b")
  game.text(screen, "Move with arrows or touch.", 16, 16, "#ffffff", 16)
end

game.on_frame(screen, update)
```

Build the game:

```bash
boss build game.boss --html
```

Open `game.html` in a browser. Move the orange circle with the arrow keys, or touch and drag on the screen.

`game.open(480, 320)` makes a canvas that is 480 pixels wide and 320 pixels high. `game.on_frame` calls `update` for each frame of the game. `frame.dt` is the time since the last frame in seconds, so `180 * frame.dt` moves the circle 180 pixels in one second.

`game.clear` clears the screen. Then the program draws one circle and one line of text. The four `if` blocks keep the circle inside the screen.

## Lesson 9: An agent tool

Save this program as `agent.boss`:

```boss
import "text" as text

tool "count_words" with "Count the words in a sentence."
  input sentence: text, "The sentence to count."
  returns number

  let clean = text.trim(sentence)
  if len(clean) == 0
    return 0
  end
  return len(text.split(clean, " "))
end
```

List the tool:

```bash
boss tools agent.boss
```

Call it with JSON input:

```bash
boss call agent.boss count_words '{"sentence": "Boss is easy to read"}'
```

The result is:

```json
{
  "ok": true,
  "result": 5
}
```

A `tool` block describes one action for an agent. The first line gives the tool name and a short description. Each `input` line gives a name, a type, and a description. `returns` says what type the tool sends back.

`boss tools` prints the tool list as JSON. `boss call` runs one tool with JSON input and prints JSON. If the input is wrong, the answer has `"ok": false` and a clear message.

## Lesson 10: Test your code

Save this program as `tests.boss`:

```boss
function add(a: number, b: number) returns number
  return a + b
end

test "adds two numbers"
  check_equal(add(2, 3), 5)
end

test "adds zero"
  check_equal(add(7, 0), 7, "seven plus zero should be seven")
end
```

Run the tests:

```bash
boss test tests.boss
```

Output:

```text
Boss test tests.boss
PASS adds two numbers
PASS adds zero
2 tests: 2 passed, 0 failed
```

A `test` block runs only with `boss test`. `check_equal(actual, expected)` fails when the two values are not equal. `check(true or false, "message")` fails when the condition is `false`. A failed test prints the line and a `What to do:` line.

Run `boss test tests.boss` again. The answer is `SKIP tests.boss (unchanged since last pass)` because Boss saved the passing result in the `.boss-cache/` folder. Change the file and run again to run the tests for real. To skip the cache on purpose, write `boss test tests.boss --no-cache`. `boss run tests.boss` ignores test blocks.

## Lesson 11: Dates and regex

Save this program as `dates.boss`:

```boss
import "date" as date
import "regex" as regex

let day = date.parse("2027-01-02")
print(date.format(day, "YYYY/MM/DD"))
print(date.format(date.add_days(day, 30), "YYYY-MM-DD"))
print(date.compare(day, date.parse("2027-01-03")))
print(regex.test("Boss 2", "\\d+"))
print(regex.find_all("a1 b22", "\\d+"))
print(regex.replace("a-b-c", "-", ":"))
```

Run it:

```bash
boss run dates.boss
```

Output:

```text
2027/01/02
2027-02-01
-1
true
["1", "22"]
a:b:c
```

A date is a map with `year`, `month`, `day`, `hour`, `minute`, `second`, and `millisecond`, in UTC. `date.now()` gives the current date. `date.make(2027, 1, 2)` makes one. `date.add_days(day, 30)` returns a new date 30 days later. `date.compare(first, second)` gives `-1`, `0`, or `1`. `date.days_between(first, second)` counts whole days between two dates.

A regex is a pattern for finding parts of text. `\\d` means one digit and `+` means one or more. `regex.test` says true or false. `regex.find` gives the first match or `null`. `regex.find_all` gives a list. `regex.groups` gives the parts inside round brackets. `regex.replace` and `regex.split` work with a pattern. `regex.escape(text)` makes normal text safe to use as a pattern. Add `"i"` as the last input to ignore upper and lower case.

## Lesson 12: More text, list, and map helpers

Save this program as `helpers.boss`:

```boss
import "text" as text
import "list" as list
import "map" as map

print(text.capitalize("boss"), text.words("Boss is fun"))
print(text.pad_start("7", 3, "0"), text.reverse("abc"))
print(text.count("banana", "a"), text.last_index_of("banana", "a"))
print(list.sum([1, 2, 3]), list.unique([1, 2, 1]))
print(list.first([5, 6]), list.last([5, 6]))
let entries = [{key: "name", value: "Mina"}]
print(map.from_entries(entries))
```

Run it:

```bash
boss run helpers.boss
```

Output:

```text
Boss ["Boss", "is", "fun"]
007 cba
3 5
6 [1, 2]
5 6
{"name": "Mina"}
```

The `text` module adds `capitalize`, `pad_start`, `pad_end`, `lines`, `words`, `last_index_of`, `reverse`, and `count`. The `list` module adds `first`, `last`, `sum`, `unique`, `clear`, and `flatten`. The `map` module adds `copy`, `clear`, and `from_entries`. Run `boss list-modules` to see every function.

## Lesson 13: Format, lint, fix, explain, and check

Save this program as `clean.boss`:

```boss
let name = "Mina"
print("Hi, {name}!")
```

Try these commands:

```bash
boss fmt clean.boss
boss fmt clean.boss --check
boss lint clean.boss
boss check clean.boss
boss explain E030
```

- `boss fmt` fixes indentation, blank lines, and the last line of a file. With `--check` it only tells you if the file needs a change.
- `boss lint` prints warnings without stopping. `W001` is a name that is never used, `W002` is a name that hides another name, `W003` is an empty block, and `W004` is a catch block that does nothing.
- `boss check` reads the file and checks syntax and types, but does not run the program. It prints `clean.boss is OK.` when the file is good.
- `boss explain E030` tells you what a type error means and how to fix it. Run `boss explain` with no code to see all error codes.
- `boss fix` repairs small safe mistakes. It removes `;` (or turns it into a line break), changes `!` to `not`, changes `&&` and `&` to `and`, changes `||` and `|` to `or`, and changes `//` comments to `#`. It only changes signs outside text and comments. Run it on a file like `boss fix myslip.boss`.

## Lesson 14: New projects, docs, and modules

Make a new project folder with one command:

```bash
boss new my_app
boss new my_page --template web
boss new my_game --template game
```

`boss new my_app` makes `my_app/main.boss`, a small command line program. Run it with `boss run my_app/main.boss`. The `web` template makes a page. The `game` template makes a small game. Build those with `boss build my_page/main.boss --html` and open the HTML file in a browser.

List the built-in modules:

```bash
boss list-modules
boss list-modules --json
```

Make a Markdown reference for the modules and the tools in a file:

```bash
boss doc
boss doc examples/agent.boss --out reference.md
```

`boss doc` without a file writes a complete reference for the global functions and all modules. With a file it adds every `tool` block in that file, with each input and its description.

## Lesson 15: Smaller builds, sharing, and the playground

Build a smaller JavaScript file:

```bash
boss build examples/hello.boss --min
```

This writes `examples/hello.min.js`. The `--min` option removes comments, blank lines, and leading spaces from the generated file. It runs the same as the normal build. With `--html`, it writes a smaller `.min.html` page. [docs/benchmarks.md](benchmarks.md) has the measured sizes and times.

Open the playground at https://muhammadhadi1111.github.io/boss/. Pick an example from the list and press **Run**. Plain programs show their output under the code. Programs that use `page` or `game` run inside a small sandboxed frame on the page, so you can click and play right there. Press **Share** to copy a link with your code inside it. Open the link on any device to see the same code.

The guide you are reading is on the website too: https://muhammadhadi1111.github.io/boss/guide.html

For AI agents, read `skills/boss/SKILL.md` or `AGENTS.md` in the project. They list the files, syntax, commands, the full standard library, how to run tests, and how to call tools with `boss tools` and `boss call`.

## Lesson 16: Native programs

A native build makes a real program file for your computer. It runs fast and needs no Node.js after the build.

Save this program as `native_demo.boss`:

```boss
function double(n: number) returns number
  return n * 2
end

for n in 1 to 3
  print(double(n))
end
```

Build and run it as a native program:

```bash
boss build native_demo.boss --native
./native_demo
boss run native_demo.boss --native
```

Output:

```text
2
4
6
```

`boss build native_demo.boss --native` writes a file called `native_demo` with no extension. Add `--out path` to choose the path. `-n` is a short form for `--native`. `boss run native_demo.boss --native` builds the program in a temp folder and runs it right away.

Native builds need a C compiler: `gcc`, or `cc` or `clang` when `gcc` is missing. Boss writes C files in a temp folder, calls the compiler, and deletes the temp files. Nothing extra stays in your folder.

These work in a native build: `let`, `const`, functions with returns and type hints, `if`/`else`, `while`, `for`, `break`, `continue`, lists, maps, text with `{}`, `try`/`catch`/`throw`, `print`, `input`, `len`, `number`, `error`, `type_name`, `is_null`, `env`, `.boss` imports from the same folder, and the `text`, `list`, `map`, `math`, `random`, `time`, `date`, `regex`, `json`, and `files` modules. A `tool` block is allowed but ignored when the native program runs. Use `boss tools` and `boss call` to call tools.

These stay on the JavaScript path: `page`, `game`, and `web`, and also anonymous functions (`function() ... end`) and closures. For a page or a game, use `boss build file.boss --html` or the playground. For a program with those parts, use plain `boss run file.boss`. If a native build finds something it cannot make, it stops with `Boss error E200`, `E201`, or `E202`, shows the line, and tells you in `What to do:` to use plain `boss run`. It does not write a broken file.

Run `boss list-modules` to see `native build: yes` or `native build: no` for each module. [docs/benchmarks.md](benchmarks.md) compares native programs with the JavaScript build.

## What to learn next

- Read the six files in `examples/`. They are complete programs for the command line, a to-do page, a website, a game, and agent tools.
- Try the live prompt: run `boss repl`, type Boss code, and press Enter. Names stay between lines, and blocks can take more than one line. Type `exit` to quit.
- Use a type hint when a value must have one type. The type names are `number`, `text`, `boolean`, `list`, `map`, `function`, `nothing`, and `any`.
- Use `try` and `catch` to handle an error on purpose:

```boss
try
  print(1 / 0)
catch problem
  print("Oops: {problem.message}")
end
```

- The built-in modules are `text`, `list`, `map`, `math`, `random`, `time`, `date`, `regex`, `json`, `page`, `game`, `files`, and `web`. Run `boss help` for the command list, or `boss list-modules` for the functions.
