# Boss benchmarks

This page has real numbers measured on one machine. Run the same commands on your computer to compare.

## What was measured

- The earlier build from commit `595f5d1`, before the new modules and tools.
- The new default build: `boss build file.boss`.
- The new small build: `boss build file.boss --min`.

Three Boss files were used:

- `hello.boss` (from `examples/`): prints one line.
- `sum.boss`: adds the numbers 1 to 100000 in a `for` loop and prints the total.
- `game.boss` (from `examples/`): a browser game. The JavaScript build is the same size plus the game code.

## Machine and method

- Date: January 2, 2027.
- Machine: Linux 4.19.0-gvisor, x64, 2 CPU cores, 4.3 GB memory (a cloud container; the CPU model name is hidden by the container).
- Node.js: v24.22.1.
- Earlier build: made from `git archive 595f5d1`, then built with its own `boss build`.
- Build time: each build was run 9 times with a fresh Node process. The table shows the median wall time, from starting `node boss build ...` to the file being written. Times include Node startup.
- Start time: the built `.js` file was run 15 times with `node file.js`. The table shows the median wall time for the whole process, including Node startup and printing the result. Every run printed the same output (`Hello, world!` and `5000050000`).
- Sizes are exact byte counts of the written file.

## Output size

| File | Earlier build `595f5d1` | New default build | New `--min` build | `--min` vs new default |
| --- | ---: | ---: | ---: | ---: |
| `hello.boss` | 92,932 bytes | 112,489 bytes | 88,290 bytes | 21.5% smaller |
| `sum.boss` | 93,128 bytes | 112,685 bytes | 88,462 bytes | 21.5% smaller |
| `game.boss` | 103,272 bytes | 122,829 bytes | 98,088 bytes | 20.1% smaller |

The new default build is larger than the old build because Boss now includes the `date` and `regex` modules, new helpers, `check`, and `check_equal` in the runtime that goes into each built file. The `--min` build removes comment lines, blank lines, and leading indentation from the generated JavaScript. It does not rename or rewrite code, so it is safe. It makes the new build smaller than the earlier build: 5.0% smaller for `hello.boss`, 5.0% smaller for `sum.boss`, and 5.0% smaller for `game.boss`.

## Build time (median of 9 runs)

| File | Earlier build `595f5d1` | New default build | New `--min` build |
| --- | ---: | ---: | ---: |
| `hello.boss` | 115.4 ms | 132.0 ms | 124.3 ms |
| `sum.boss` | 115.5 ms | 144.9 ms | 140.1 ms |
| `game.boss` | 124.1 ms | 146.0 ms | 152.2 ms |

Most of this time is Node starting and reading the compiler files. Building one file takes about a tenth of a second on this machine.

## Start time of the built file (median of 15 runs)

| Built file | Earlier build `595f5d1` | New default build | New `--min` build |
| --- | ---: | ---: | ---: |
| `hello.js` | 103.9 ms | 104.1 ms | 112.1 ms |
| `sum.js` | 122.7 ms | 120.0 ms | 115.3 ms |

Start time is almost all Node startup. The new build starts as fast as the earlier build in these runs. The small differences are within the normal noise of a shared cloud container, so this page does not claim a speed win for `--min`.

## What this means

- The compiled JavaScript has no outside runtime to install or load. It starts directly in Node.js or in a browser.
- Use `boss build file.boss --min` when you want the smallest file, for example for a page you put on the web.
- The numbers above are for this machine only. Your numbers will be different.
