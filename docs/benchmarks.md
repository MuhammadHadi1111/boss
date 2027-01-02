# Boss benchmarks

This page has real numbers measured on one machine. Run the same commands on your computer to compare.

It has two parts:

1. Native builds (`boss build file.boss --native`) compared with the JavaScript build (`boss build file.boss`).
2. JavaScript build sizes and times from the earlier build, the default build, and `--min`.

## Native build compared with the JavaScript build

### Programs

Four Boss files were used. Every run printed the same output with the JavaScript build, the `--min` build, and the native binary.

- `hello.boss`: prints `Hello, world!`.
- `sum.boss`: adds the numbers 1 to 1,000,000 in a `for` loop and prints `500000500000`.
- `collections.boss`: makes a list of 50,000 numbers with `list.push` and `list.sum`, then sets 2,001 keys in a map with `map.set` and walks the map keys with `for`. It prints `2398875 500 500`.
- `fib.boss`: computes `fib(30)` with a recursive `function fib(n: number) returns number` and prints `832040`.

### Machine, compiler, and method

- Date: January 2, 2027.
- Machine: Linux 4.19.0-gvisor, x86_64, 2 CPU cores, 4096 MB memory (a cloud container; the CPU model name is hidden by the container).
- Node.js: v24.22.1.
- C compiler: gcc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0.
- Native build command: `boss build file.boss --native --out file.native`. Boss writes C into a temp folder and runs `gcc -O2 -std=c11 -o file.native program.c boss_runtime.c boss_modules.c -lm`.
- JavaScript build command: `boss build file.boss`.
- Run time: the whole process wall time, from starting `node file.js` (JavaScript build) or `./file.native` (native build) to exit. The parent Node script measured each run with `hrtime.bigint()` around the child process. Each value is the median of 15 runs for `hello`, `sum`, and `collections`, and 7 runs for `fib`. Every run printed the same output in all three builds.
- Build time: the whole `boss build ...` command wall time, including Node startup and, for native builds, the `gcc` call. Each value is the median of 7 runs with a fresh Node process.
- Sizes are exact byte counts of the written file on this machine. The native size includes the Boss C runtime and the normal startup and C library linkage that gcc adds. The native program does not need Node.js or the Boss source after the build.

### Output size

| Program | JavaScript build | JavaScript `--min` | Native binary |
| --- | ---: | ---: | ---: |
| `hello.boss` | 112,465 bytes | 88,266 bytes | 120,648 bytes |
| `sum.boss` | 112,687 bytes | 88,464 bytes | 120,728 bytes |
| `collections.boss` | 113,834 bytes | 89,551 bytes | 120,928 bytes |
| `fib.boss` | 113,104 bytes | 88,865 bytes | 120,760 bytes |

The native binary is a little larger than the default JavaScript build on this machine (about 7 KB) and larger than the `--min` build. The JavaScript `--min` file is the smallest output. Use `--min` when file size matters for a page, and use `--native` when you want a standalone program that starts fast.

### Run time (median)

| Program | JavaScript build (`node file.js`) | Native binary (`./file.native`) | Native is faster by |
| --- | ---: | ---: | ---: |
| `hello.boss` | 80.9 ms | 9.4 ms | 8.6x |
| `sum.boss` (1,000,000 sums) | 138.2 ms | 22.6 ms | 6.1x |
| `collections.boss` (list and map) | 159.7 ms | 17.7 ms | 9.1x |
| `fib.boss` (`fib(30)`) | 1837.5 ms | 120.5 ms | 15.3x |

Most of the JavaScript run time is Node.js startup and running the generated JavaScript functions. The native program starts directly and its `fib` calls do not wait on promises, so the recursive `fib(30)` case shows the largest difference. The native runtime uses a simple arena for lists, maps, and text and frees all of it at exit.

### Build time (median)

| Program | JavaScript build | JavaScript `--min` | Native build |
| --- | ---: | ---: | ---: |
| `hello.boss` | 104.6 ms | 117.2 ms | 2251.2 ms |
| `sum.boss` | 105.4 ms | 116.2 ms | 2313.5 ms |
| `collections.boss` | 111.0 ms | 118.7 ms | 2320.0 ms |
| `fib.boss` | 113.8 ms | 119.0 ms | 2345.0 ms |

A native build takes about 2.2 to 2.3 seconds on this machine, almost all of it in `gcc`. The JavaScript build takes about 0.1 seconds. `boss run file.boss --native` does a native build first and then runs the program, so it takes about 2.3 seconds plus the run time for each start. Use `boss build --native` when you want to keep the program, or plain `boss run` when you want quick starts while you edit.

### What this means

- Use `boss build file.boss --native` for command line programs that should be real binary files, start fast, and run without Node.js.
- Use `boss build file.boss` or `--min` for pages, games, and the browser playground. `page`, `game`, and `web` work only on the JavaScript path. Anonymous functions and closures are also JavaScript-only for now.
- The numbers above are for this machine only. Your numbers will be different.

## JavaScript builds: earlier build vs default vs `--min`

### What was measured

- The earlier build from commit `595f5d1`, before the new modules and tools.
- The new default build: `boss build file.boss`.
- The new small build: `boss build file.boss --min`.

Three Boss files were used:

- `hello.boss` (from `examples/`): prints one line.
- `sum.boss`: adds the numbers 1 to 100000 in a `for` loop and prints the total.
- `game.boss` (from `examples/`): a browser game. The JavaScript build is the same size plus the game code.

### Machine and method

- Date: January 2, 2027.
- Machine: Linux 4.19.0-gvisor, x64, 2 CPU cores, 4.3 GB memory (a cloud container; the CPU model name is hidden by the container).
- Node.js: v24.22.1.
- Earlier build: made from `git archive 595f5d1`, then built with its own `boss build`.
- Build time: each build was run 9 times with a fresh Node process. The table shows the median wall time, from starting `node boss build ...` to the file being written. Times include Node startup.
- Start time: the built `.js` file was run 15 times with `node file.js`. The table shows the median wall time for the whole process, including Node startup and printing the result. Every run printed the same output (`Hello, world!` and `5000050000`).
- Sizes are exact byte counts of the written file.

### Output size

| File | Earlier build `595f5d1` | New default build | New `--min` build | `--min` vs new default |
| --- | ---: | ---: | ---: | ---: |
| `hello.boss` | 92,932 bytes | 112,489 bytes | 88,290 bytes | 21.5% smaller |
| `sum.boss` | 93,128 bytes | 112,685 bytes | 88,462 bytes | 21.5% smaller |
| `game.boss` | 103,272 bytes | 122,829 bytes | 98,088 bytes | 20.1% smaller |

The new default build is larger than the old build because Boss now includes the `date` and `regex` modules, new helpers, `check`, and `check_equal` in the runtime that goes into each built file. The `--min` build removes comment lines, blank lines, and leading indentation from the generated JavaScript. It does not rename or rewrite code, so it is safe. It makes the new build smaller than the earlier build: 5.0% smaller for `hello.boss`, 5.0% smaller for `sum.boss`, and 5.0% smaller for `game.boss`.

### Build time (median of 9 runs)

| File | Earlier build `595f5d1` | New default build | New `--min` build |
| --- | ---: | ---: | ---: |
| `hello.boss` | 115.4 ms | 132.0 ms | 124.3 ms |
| `sum.boss` | 115.5 ms | 144.9 ms | 140.1 ms |
| `game.boss` | 124.1 ms | 146.0 ms | 152.2 ms |

Most of this time is Node starting and reading the compiler files. Building one file takes about a tenth of a second on this machine.

### Start time of the built file (median of 15 runs)

| Built file | Earlier build `595f5d1` | New default build | New `--min` build |
| --- | ---: | ---: | ---: |
| `hello.js` | 103.9 ms | 104.1 ms | 112.1 ms |
| `sum.js` | 122.7 ms | 120.0 ms | 115.3 ms |

Start time is almost all Node startup. The new build starts as fast as the earlier build in these runs. The small differences are within the normal noise of a shared cloud container, so this page does not claim a speed win for `--min`.

### What this means

- The compiled JavaScript has no outside runtime to install or load. It starts directly in Node.js or in a browser.
- Use `boss build file.boss --min` when you want the smallest file, for example for a page you put on the web.
- The numbers above are for this machine only. Your numbers will be different.
