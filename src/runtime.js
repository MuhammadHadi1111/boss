function __bossCreateRuntime(__initialSources) {
  const sources = Array.isArray(__initialSources) ? [...__initialSources] : [];
  const MAX_DEPTH = 1000;
  let rl = null;
  let lineIterator = null;

  function add_source(name, lines) {
    sources.push({ name, lines: Array.isArray(lines) ? lines : String(lines).split(/\r?\n/) });
    return sources.length - 1;
  }

  function source_name(loc) {
    if (loc && Number.isInteger(loc.f) && sources[loc.f]) return sources[loc.f].name;
    return "live";
  }

  function format_error(err) {
    const loc = err && err.loc ? err.loc : { f: 0, l: 1, c: 1 };
    const file = source_name(loc);
    const line = Number.isInteger(loc.l) ? loc.l : 1;
    const column = Number.isInteger(loc.c) ? loc.c : 1;
    const code = (err && err.code) || "E050";
    const out = [`Boss error ${code} in ${file} at line ${line}, column ${column}`];
    const source = Number.isInteger(loc.f) ? sources[loc.f] : null;
    if (source && Array.isArray(source.lines) && source.lines[line - 1] !== undefined) {
      const text = String(source.lines[line - 1]).replace(/\t/g, "  ");
      const prefix = `${String(line).padStart(4, " ")} | `;
      const before = String(source.lines[line - 1])
        .slice(0, Math.max(0, column - 1))
        .replace(/\t/g, "  ");
      out.push(`${prefix}${text}`);
      out.push(`${" ".repeat(prefix.length + before.length)}^`);
    }
    out.push(err && err.message ? err.message : "Something went wrong.");
    out.push(`What to do: ${(err && err.hint) || "Read the message and check this line."}`);
    return out.join("\n");
  }

  function code_for_kind(kind) {
    if (kind === "call") return "E040";
    if (kind === "type") return "E030";
    if (kind === "file") return "E060";
    if (kind === "test") return "E080";
    return "E050";
  }

  class BossErr extends Error {
    constructor(message, hint, loc, kind, code) {
      super(message);
      this.name = "BossError";
      this.isBossError = true;
      this.message = message;
      this.hint = hint;
      this.loc = loc || { f: 0, l: 1, c: 1 };
      this.kind = kind || "runtime";
      this.code = code || code_for_kind(this.kind);
      this.bossText = format_error(this);
    }
  }

  function fail(message, hint, loc, kind) {
    throw new BossErr(message, hint, loc, kind || "runtime");
  }

  function is_node() {
    return typeof process !== "undefined" && !!(process.versions && process.versions.node);
  }

  function is_browser() {
    return typeof window !== "undefined" && typeof document !== "undefined";
  }

  function article(type) {
    if (
      type === "number" ||
      type === "boolean" ||
      type === "list" ||
      type === "map" ||
      type === "function" ||
      type === "module"
    ) {
      return `a ${type}`;
    }
    return type;
  }

  function is_map(v) {
    return (
      v !== null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.getPrototypeOf(v) === null &&
      v.__boss_namespace !== true
    );
  }

  function is_namespace(v) {
    return (
      v !== null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      v.__boss_namespace === true
    );
  }

  function make_map() {
    return Object.create(null);
  }

  function make_map_entries(entries, loc) {
    const map = make_map();
    for (const pair of entries) {
      const key = pair[0];
      if (Object.prototype.hasOwnProperty.call(map, key)) {
        fail(`The map key '${key}' is used twice.`, "Use each map key one time.", loc);
      }
      map[key] = pair[1];
    }
    return map;
  }

  function namespace(getters) {
    const obj = Object.create(null);
    for (const key of Object.keys(getters)) {
      Object.defineProperty(obj, key, {
        enumerable: true,
        get: getters[key],
      });
    }
    Object.defineProperty(obj, "__boss_namespace", {
      value: true,
      enumerable: false,
    });
    return Object.freeze(obj);
  }

  class PageElement {
    constructor(el) {
      this.el = el;
    }
  }

  class GameScreen {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.running = false;
      this.handler = null;
      this.frameLoc = null;
      this.lastTime = null;
      this.seconds = 0;
      this.frameCount = 0;
      this.raf = 0;
      this.keys = new Set();
      this.pointerActive = false;
      this.pointerX = 0;
      this.pointerY = 0;
      this.canvas = document.createElement("canvas");
      this.canvas.width = width;
      this.canvas.height = height;
      this.canvas.style.display = "block";
      this.canvas.style.maxWidth = "100vw";
      this.canvas.style.height = "auto";
      this.canvas.style.touchAction = "none";
      this.canvas.style.background = "#111";
      document.body.style.margin = "0";
      document.body.style.minHeight = "100vh";
      document.body.style.display = "flex";
      document.body.style.alignItems = "center";
      document.body.style.justifyContent = "center";
      document.body.style.background = "#111";
      document.body.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");
      if (!this.ctx) {
        fail(
          "This browser cannot draw on a canvas.",
          "Use a modern browser with canvas support.",
          { f: 0, l: 1, c: 1 },
        );
      }
      this.loop = this.loop.bind(this);
      this.on_key_down = (event) => {
        const key = normalize_key(event.key);
        this.keys.add(key);
        if (key === "left" || key === "right" || key === "up" || key === "down" || key === "space") {
          event.preventDefault();
        }
      };
      this.on_key_up = (event) => {
        this.keys.delete(normalize_key(event.key));
      };
      this.on_pointer_down = (event) => {
        this.update_pointer(event);
        this.pointerActive = true;
        if (this.canvas.setPointerCapture) {
          try {
            this.canvas.setPointerCapture(event.pointerId);
          } catch (_err) {
            // Some browsers do not allow capture for every pointer type.
          }
        }
        event.preventDefault();
      };
      this.on_pointer_move = (event) => {
        if (this.pointerActive) {
          this.update_pointer(event);
          event.preventDefault();
        }
      };
      this.on_pointer_up = () => {
        this.pointerActive = false;
      };
      window.addEventListener("keydown", this.on_key_down);
      window.addEventListener("keyup", this.on_key_up);
      window.addEventListener("blur", () => {
        this.keys.clear();
        this.pointerActive = false;
      });
      this.canvas.addEventListener("pointerdown", this.on_pointer_down);
      this.canvas.addEventListener("pointermove", this.on_pointer_move);
      this.canvas.addEventListener("pointerup", this.on_pointer_up);
      this.canvas.addEventListener("pointercancel", this.on_pointer_up);
      this.canvas.addEventListener("lostpointercapture", this.on_pointer_up);
    }

    update_pointer(event) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = ((event.clientX - rect.left) * this.width) / rect.width;
      const y = ((event.clientY - rect.top) * this.height) / rect.height;
      this.pointerX = Math.max(0, Math.min(this.width, x));
      this.pointerY = Math.max(0, Math.min(this.height, y));
    }

    loop(now) {
      if (!this.running || !this.handler) return;
      if (this.lastTime === null) this.lastTime = now;
      let dt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.1) dt = 0.1;
      this.seconds += dt;
      this.frameCount += 1;
      const frame = make_map();
      frame.seconds = this.seconds;
      frame.dt = dt;
      frame.width = this.width;
      frame.height = this.height;
      frame.frame = this.frameCount;
      const handler = this.handler;
      const loc = this.frameLoc;
      const args = handler.__params.length === 0 ? [] : [frame];
      call(handler, args, null, loc, 0)
        .catch((err) => {
          this.running = false;
          report_error(err);
        })
        .then(() => {
          if (this.running) this.raf = requestAnimationFrame(this.loop);
        });
    }
  }

  function describe(v) {
    if (v === null) return "nothing";
    if (typeof v === "string") return "text";
    if (typeof v === "number") return "number";
    if (typeof v === "boolean") return "boolean";
    if (Array.isArray(v)) return "list";
    if (typeof v === "function") return "function";
    if (is_namespace(v)) return "module";
    if (v instanceof PageElement) return "page element";
    if (v instanceof GameScreen) return "screen";
    if (is_map(v)) return "map";
    return "value";
  }

  function format_number(n) {
    if (Object.is(n, -0)) return "0";
    return String(n);
  }

  function check_finite(n, loc) {
    if (!Number.isFinite(n)) {
      fail("This number is too large to use.", "Use smaller numbers.", loc);
    }
    return Object.is(n, -0) ? 0 : n;
  }

  function repr(v, seen) {
    if (v === null) return "null";
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number") return format_number(v);
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "function") return `<function ${v.__name || "anonymous"}>`;
    if (Array.isArray(v)) {
      if (seen.has(v)) return "[loop]";
      seen.add(v);
      const body = v.map((item) => repr(item, seen)).join(", ");
      seen.delete(v);
      return `[${body}]`;
    }
    if (is_map(v)) {
      if (seen.has(v)) return "{loop}";
      seen.add(v);
      const body = Object.keys(v)
        .map((key) => `${JSON.stringify(key)}: ${repr(v[key], seen)}`)
        .join(", ");
      seen.delete(v);
      return `{${body}}`;
    }
    if (is_namespace(v)) return "<module>";
    if (v instanceof PageElement) return "<page element>";
    if (v instanceof GameScreen) return "<screen>";
    return String(v);
  }

  function to_text(v, loc) {
    if (typeof v === "string") return v;
    if (typeof v === "function") {
      fail(
        "A function cannot be turned into text.",
        "Call the function first, or print it with print.",
        loc,
        "type",
      );
    }
    if (is_namespace(v)) {
      fail(
        "A module cannot be turned into text.",
        "Use a part from the module, like text.upper(\"hi\").",
        loc,
        "type",
      );
    }
    return repr(v, new Set());
  }

  function print_impl(...all) {
    const ctx = all.pop();
    const args = all;
    const line = args.map((item) => (typeof item === "string" ? item : repr(item, new Set()))).join(" ");
    if (is_node()) {
      process.stdout.write(`${line}\n`);
    } else if (typeof globalThis !== "undefined" && typeof globalThis.__bossWrite === "function") {
      globalThis.__bossWrite(line);
    } else if (typeof console !== "undefined") {
      console.log(line);
    }
  }

  function number_impl(value, ctx) {
    if (typeof value === "number") return check_finite(value, ctx.loc);
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
        fail(
          `number could not read "${value}" as a number.`,
          'Use digits like "42" or "-3.5".',
          ctx.loc,
          "type",
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        fail(`"${value}" is too large to use as a number.`, "Use a smaller number.", ctx.loc, "type");
      }
      return Object.is(parsed, -0) ? 0 : parsed;
    }
    fail(
      `number needs text or a number, but it got ${describe(value)}.`,
      'Write number("42") or use a number value.',
      ctx.loc,
      "type",
    );
  }

  async function input_impl(prompt, ctx) {
    if (prompt === undefined) prompt = "";
    if (typeof prompt !== "string") {
      fail(
        `input needs text for the prompt, but it got ${describe(prompt)}.`,
        'Write input("Your name: ").',
        ctx.loc,
        "type",
      );
    }
    if (!is_node()) {
      if (typeof window !== "undefined" && typeof window.prompt === "function") {
        const answer = window.prompt(prompt);
        return answer === null ? "" : answer;
      }
      fail(
        "input only works on the server (Node.js).",
        "Use page input fields in a browser page, or run this program with boss run.",
        ctx.loc,
      );
    }
    if (rl === null) {
      const readline = await import("node:readline");
      rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
      lineIterator = rl[Symbol.asyncIterator]();
    }
    if (prompt.length > 0) process.stdout.write(prompt);
    const next = await lineIterator.next();
    if (next.done) {
      fail(
        "There is no more input to read.",
        "Give the program another line of input, or stop asking for input.",
        ctx.loc,
      );
    }
    return next.value;
  }

  function finish() {
    if (rl !== null) {
      try {
        rl.close();
      } catch (_err) {
        // The reader may already be closed.
      }
      rl = null;
      lineIterator = null;
    }
  }

  function error_impl(message, ctx) {
    if (typeof message !== "string") {
      fail(
        `error needs text, but it got ${describe(message)}.`,
        'Write error("Something went wrong.").',
        ctx.loc,
        "type",
      );
    }
    const map = make_map();
    map.message = message;
    map.kind = "user";
    map.file = null;
    map.line = null;
    map.column = null;
    return map;
  }

  function check_impl(condition, message, ctx) {
    need_bool(condition, ctx.loc);
    if (message === undefined) message = "The check failed.";
    need_text(message, "check", "message", ctx.loc);
    if (!condition) {
      fail(message, "Look at the values near this line. The check expected true.", ctx.loc, "test");
    }
    return null;
  }

  function check_equal_impl(actual, expected, message, ctx) {
    if (message === undefined) message = null;
    if (message !== null) need_text(message, "check_equal", "message", ctx.loc);
    if (!deep_equal(actual, expected, new Map())) {
      const detail = `expected ${repr(expected, new Set())}, but got ${repr(actual, new Set())}.`;
      const text = message === null ? `Check failed: ${detail}` : `${message} (${detail})`;
      fail(text, "Check the code or the expected value in this test, then try again.", ctx.loc, "test");
    }
    return null;
  }

  function caught(value, loc) {
    const map = make_map();
    if (value && value.isBossError) {
      const at = value.loc || loc;
      map.message = value.message;
      map.kind = value.kind || "runtime";
      map.code = value.code || code_for_kind(map.kind);
      map.file = source_name(at);
      map.line = at.l;
      map.column = at.c;
      return map;
    }
    map.message = value && value.message ? value.message : String(value);
    map.kind = "internal";
    map.code = "E050";
    map.file = source_name(loc);
    map.line = loc ? loc.l : 1;
    map.column = loc ? loc.c : 1;
    return map;
  }

  function throw_value(value, loc) {
    if (typeof value === "string") {
      throw new BossErr(
        value,
        "Read the message and fix the problem that caused it.",
        loc,
        "user",
      );
    }
    if (is_map(value) && typeof value.message === "string") {
      throw new BossErr(
        value.message,
        "Read the message and fix the problem that caused it.",
        loc,
        typeof value.kind === "string" ? value.kind : "user",
      );
    }
    fail(
      `throw needs text or an error, but this value is ${describe(value)}.`,
      'Write throw "Something went wrong." or throw error("message").',
      loc,
      "type",
    );
  }

  function rethrow_native(err, loc) {
    if (err && err.isBossError) throw err;
    if (err && err.name === "ReferenceError") {
      const before = /Cannot access '([^']+)' before initialization/.exec(err.message || "");
      if (before) {
        fail(
          `The name '${before[1]}' is used before it has a value.`,
          `Move the let or const line for '${before[1]}' above this use.`,
          loc,
        );
      }
      const missing = /^([A-Za-z_$][\w$]*) is not defined$/.exec(err.message || "");
      if (missing) {
        fail(
          `I cannot find the name '${missing[1]}'.`,
          "Check the spelling, and declare the name before this line.",
          loc,
        );
      }
    }
    if (err && err.name === "RangeError" && /call stack/i.test(err.message || "")) {
      fail(
        "This function is nested too deeply.",
        "Check that the function stops calling itself. Add a base case with if.",
        loc,
      );
    }
    fail(
      `Something went wrong while Boss was running: ${err && err.message ? err.message : String(err)}`,
      "Check the values near this line.",
      loc,
      "internal",
    );
  }

  function fn(name, params, required, impl, returnType) {
    impl.__boss = true;
    impl.__name = name;
    impl.__params = params;
    impl.__required = required;
    impl.__returnType = returnType || null;
    return impl;
  }

  function call_from_args(target, args) {
    return target(...args);
  }

  function make_module(moduleName, defs, constants) {
    const mod = Object.create(null);
    for (const [name, info] of Object.entries(defs)) {
      mod[name] = fn(`${moduleName}.${name}`, info.params, info.required, info.impl);
    }
    if (constants) {
      for (const [name, value] of Object.entries(constants)) mod[name] = value;
    }
    return Object.freeze(mod);
  }

  async function call(target, positional, namedPairs, loc, depth) {
    if (typeof target !== "function" || !target.__boss) {
      fail(
        `You can only call a function, but this value is ${describe(target)}.`,
        "Check the name, or remove the ( ) after it.",
        loc,
        "type",
      );
    }
    if (depth >= MAX_DEPTH) {
      fail(
        `This function is nested too deeply (limit ${MAX_DEPTH} calls).`,
        "Check that the function stops calling itself. Add a base case with if.",
        loc,
        "runtime",
      );
    }
    const pos = Array.isArray(positional) ? positional : [];
    const named = Array.isArray(namedPairs) ? namedPairs : [];
    let args;
    if (target.__variadic) {
      if (named.length > 0) {
        fail(
          `The function '${target.__name}' does not take named arguments.`,
          `Pass the values by position, like ${target.__name}("Hello").`,
          loc,
          "call",
        );
      }
      args = pos.slice();
    } else {
      const params = target.__params || [];
      if (pos.length > params.length) {
        const takes =
          params.length === 0
            ? "no arguments"
            : `${params.length} argument${params.length === 1 ? "" : "s"}`;
        fail(
          `The function '${target.__name}' takes ${takes}, but it got ${pos.length}.`,
          "Remove the extra value, or check the function.",
          loc,
          "call",
        );
      }
      args = new Array(params.length).fill(undefined);
      const provided = new Array(params.length).fill(false);
      for (let i = 0; i < pos.length; i += 1) {
        args[i] = pos[i];
        provided[i] = true;
      }
      for (const pair of named) {
        const name = pair[0];
        const value = pair[1];
        const index = params.indexOf(name);
        if (index === -1) {
          const hint =
            params.length > 0
              ? `Use one of these names: ${params.join(", ")}.`
              : "This function takes no named arguments.";
          fail(
            `The function '${target.__name}' has no argument named '${name}'.`,
            hint,
            loc,
            "call",
          );
        }
        if (index < pos.length) {
          fail(
            `The argument '${name}' is given twice: once by position and once by name.`,
            "Use one form for each argument.",
            loc,
            "call",
          );
        }
        if (provided[index]) {
          fail(
            `The named argument '${name}' is used twice.`,
            "Use each argument name one time.",
            loc,
            "call",
          );
        }
        provided[index] = true;
        args[index] = value;
      }
      const required = target.__required || 0;
      for (let i = 0; i < required; i += 1) {
        if (!provided[i]) {
          fail(
            `The function '${target.__name}' needs an argument for '${params[i]}'.`,
            `Pass it by position, or write ${params[i]} = value.`,
            loc,
            "call",
          );
        }
      }
    }
    const ctx = { loc: loc || { f: 0, l: 1, c: 1 }, depth: depth + 1 };
    let result;
    try {
      result = await target(...args, ctx);
    } catch (err) {
      rethrow_native(err, ctx.loc);
    }
    if (target.__returnType && target.__returnType !== "any") {
      const actual = describe(result);
      if (actual !== target.__returnType) {
        const who =
          target.__name === "this function"
            ? "This function"
            : `The function '${target.__name}'`;
        fail(
          `${who} must return ${article(target.__returnType)}, but it returned ${actual}.`,
          "Return the right type, or change the returns hint.",
          loc || ctx.loc,
          "type",
        );
      }
    }
    return result;
  }

  function check_hint(value, hint, loc, what, fix) {
    if (!hint || hint === "any") return value;
    const actual = describe(value);
    if (actual !== hint) {
      fail(`${what} ${actual}.`, fix, loc, "type");
    }
    return value;
  }

  function check_param(value, hint, name, fnName, loc) {
    if (!hint || hint === "any") return;
    const actual = describe(value);
    if (actual !== hint) {
      fail(
        `The parameter '${name}' of function '${fnName}' needs ${article(hint)}, but it got ${actual}.`,
        `Pass ${article(hint)} value to '${name}', or change the hint.`,
        loc,
        "type",
      );
    }
  }

  function need_bool(value, loc) {
    if (typeof value !== "boolean") {
      fail(
        `This value must be true or false, but it is ${describe(value)}.`,
        "Use a comparison, like count > 0, or a boolean name.",
        loc,
        "type",
      );
    }
    return value;
  }

  function neg(value, loc) {
    if (typeof value !== "number") {
      fail(
        `'-' needs a number, but this value is ${describe(value)}.`,
        "Use '-' only with a number.",
        loc,
        "type",
      );
    }
    return check_finite(-value, loc);
  }

  function deep_equal(a, b, seen) {
    if (a === b) return true;
    if (a === null || b === null) return false;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b)) return false;
      let rights = seen.get(a);
      if (rights && rights.has(b)) return true;
      if (!rights) {
        rights = new Set();
        seen.set(a, rights);
      }
      rights.add(b);
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) {
        if (!deep_equal(a[i], b[i], seen)) return false;
      }
      return true;
    }
    if (is_map(a) || is_map(b)) {
      if (!is_map(a) || !is_map(b)) return false;
      let rights = seen.get(a);
      if (rights && rights.has(b)) return true;
      if (!rights) {
        rights = new Set();
        seen.set(a, rights);
      }
      rights.add(b);
      const aKeys = Object.keys(a);
      const bKeys = Object.keys(b);
      if (aKeys.length !== bKeys.length) return false;
      for (const key of aKeys) {
        if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
        if (!deep_equal(a[key], b[key], seen)) return false;
      }
      return true;
    }
    return false;
  }

  function bin(op, left, right, loc) {
    if (op === "==") return deep_equal(left, right, new Map());
    if (op === "!=") return !deep_equal(left, right, new Map());
    if (op === "+") {
      if (typeof left === "number" && typeof right === "number") {
        return check_finite(left + right, loc);
      }
      if (typeof left === "string" && typeof right === "string") {
        return left + right;
      }
      fail(
        `'+' needs two numbers or two texts. It got ${describe(left)} and ${describe(right)}.`,
        'Use number("5") to make a number, or text.of(10) + "5" to join text.',
        loc,
        "type",
      );
    }
    if (op === "-" || op === "*" || op === "/" || op === "%") {
      if (typeof left !== "number" || typeof right !== "number") {
        fail(
          `'${op}' needs numbers. It got ${describe(left)} and ${describe(right)}.`,
          `Use number values with '${op}'.`,
          loc,
          "type",
        );
      }
      if ((op === "/" || op === "%") && right === 0) {
        fail(
          op === "/" ? "You cannot divide by zero." : "You cannot take a remainder with zero.",
          "Change the right side so it is not 0.",
          loc,
          "runtime",
        );
      }
      let result;
      if (op === "-") result = left - right;
      else if (op === "*") result = left * right;
      else if (op === "/") result = left / right;
      else result = left % right;
      return check_finite(result, loc);
    }
    if (op === "<" || op === "<=" || op === ">" || op === ">=") {
      const bothNumbers = typeof left === "number" && typeof right === "number";
      const bothText = typeof left === "string" && typeof right === "string";
      if (!bothNumbers && !bothText) {
        fail(
          `'${op}' needs two numbers or two texts. It got ${describe(left)} and ${describe(right)}.`,
          "Compare two values of the same type.",
          loc,
          "type",
        );
      }
      if (op === "<") return left < right;
      if (op === "<=") return left <= right;
      if (op === ">") return left > right;
      return left >= right;
    }
    fail(`I do not know the operator '${op}'.`, "This is a problem inside Boss.", loc, "internal");
  }

  function prop(obj, key, loc) {
    if (is_namespace(obj)) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
      fail(
        `The module has no part named '${key}'.`,
        "Check the name after the dot. Module values are read only.",
        loc,
        "runtime",
      );
    }
    if (is_map(obj)) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
      const keys = Object.keys(obj);
      fail(
        `The map has no key '${key}'.`,
        keys.length > 0
          ? `Use map.get(map, "${key}", default) if the key may be missing. Keys: ${keys.slice(0, 12).join(", ")}${keys.length > 12 ? ", ..." : ""}.`
          : `This map has no keys. Add '${key}' first, or use map.get(map, "${key}", default).`,
        loc,
        "runtime",
      );
    }
    fail(
      `Only maps have named fields, but this value is ${describe(obj)}.`,
      "Use a map, or use square brackets for a list or text.",
      loc,
      "type",
    );
  }

  function set_prop(obj, key, value, loc) {
    if (is_namespace(obj)) {
      fail(
        "You cannot change a module value.",
        "Modules are read only. Make a local map with let instead.",
        loc,
        "runtime",
      );
    }
    if (!is_map(obj)) {
      fail(
        `Only maps can have named fields, but this value is ${describe(obj)}.`,
        "Use a map, or change a list item with items[0] = value.",
        loc,
        "type",
      );
    }
    if (Object.isFrozen(obj)) {
      fail(
        "This map cannot be changed.",
        "Make a new map with let and copy the values you need.",
        loc,
        "runtime",
      );
    }
    obj[key] = value;
    return value;
  }

  function index(obj, key, loc) {
    if (Array.isArray(obj)) {
      if (typeof key !== "number" || !Number.isInteger(key)) {
        fail(
          `A list index must be a whole number, but it got ${describe(key)}.`,
          "Use a whole number, like items[0].",
          loc,
          "type",
        );
      }
      if (key < 0 || key >= obj.length) {
        const hint =
          obj.length === 0
            ? "This list is empty. Add an item before you read item 0."
            : `Use an index from 0 to ${obj.length - 1}.`;
        fail(
          `List index ${key} is outside this list of ${obj.length} item${obj.length === 1 ? "" : "s"}.`,
          hint,
          loc,
          "runtime",
        );
      }
      return obj[key];
    }
    if (typeof obj === "string") {
      if (typeof key !== "number" || !Number.isInteger(key)) {
        fail(
          `A text index must be a whole number, but it got ${describe(key)}.`,
          "Use a whole number, like name[0].",
          loc,
          "type",
        );
      }
      const chars = Array.from(obj);
      if (key < 0 || key >= chars.length) {
        const hint =
          chars.length === 0
            ? "This text is empty."
            : `Use an index from 0 to ${chars.length - 1}.`;
        fail(
          `Text index ${key} is outside this text of ${chars.length} character${chars.length === 1 ? "" : "s"}.`,
          hint,
          loc,
          "runtime",
        );
      }
      return chars[key];
    }
    if (is_map(obj)) {
      if (typeof key !== "string") {
        fail(
          `A map key must be text, but it got ${describe(key)}.`,
          'Use a text key, like user["name"].',
          loc,
          "type",
        );
      }
      if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
      const keys = Object.keys(obj);
      fail(
        `The map has no key '${key}'.`,
        keys.length > 0
          ? `Use map.get(map, "${key}", default) if the key may be missing. Keys: ${keys.slice(0, 12).join(", ")}${keys.length > 12 ? ", ..." : ""}.`
          : `This map has no keys. Add '${key}' first, or use map.get(map, "${key}", default).`,
        loc,
        "runtime",
      );
    }
    if (is_namespace(obj)) {
      fail(
        "You cannot use [ ] on a module.",
        "Use a dot and the part name, like text.upper.",
        loc,
        "type",
      );
    }
    fail(
      `You can only use [ ] on a list, text, or map, but this value is ${describe(obj)}.`,
      'Use items[0] for a list, name[0] for text, or user["name"] for a map.',
      loc,
      "type",
    );
  }

  function set_index(obj, key, value, loc) {
    if (Array.isArray(obj)) {
      if (typeof key !== "number" || !Number.isInteger(key)) {
        fail(
          `A list index must be a whole number, but it got ${describe(key)}.`,
          "Use a whole number, like items[0].",
          loc,
          "type",
        );
      }
      if (key < 0 || key >= obj.length) {
        const hint =
          obj.length === 0
            ? "This list is empty. Add an item with list.push before you set item 0."
            : `Use an index from 0 to ${obj.length - 1}.`;
        fail(
          `List index ${key} is outside this list of ${obj.length} item${obj.length === 1 ? "" : "s"}.`,
          hint,
          loc,
          "runtime",
        );
      }
      obj[key] = value;
      return value;
    }
    if (typeof obj === "string") {
      fail(
        "Text cannot be changed.",
        "Make new text with text.replace or text.slice, or use a list of letters.",
        loc,
        "runtime",
      );
    }
    if (is_map(obj)) {
      if (typeof key !== "string") {
        fail(
          `A map key must be text, but it got ${describe(key)}.`,
          'Use a text key, like user["name"].',
          loc,
          "type",
        );
      }
      if (Object.isFrozen(obj)) {
        fail(
          "This map cannot be changed.",
          "Make a new map with let and copy the values you need.",
          loc,
          "runtime",
        );
      }
      obj[key] = value;
      return value;
    }
    if (is_namespace(obj)) {
      fail(
        "You cannot change a module with [ ].",
        "Modules are read only.",
        loc,
        "runtime",
      );
    }
    fail(
      `You can only set an item in a list or a map, but this value is ${describe(obj)}.`,
      'Use items[0] = value for a list, or user["name"] = value for a map.',
      loc,
      "type",
    );
  }

  function items(value, loc) {
    if (Array.isArray(value)) return value.slice();
    if (typeof value === "string") return Array.from(value);
    if (is_map(value)) return Object.keys(value);
    fail(
      `A for loop needs a list, text, or map, but this value is ${describe(value)}.`,
      "Use 'for item in items' with a list, text, or map. For numbers, use 'for number in 1 to 10'.",
      loc,
      "type",
    );
  }

  function range(start, end, loc) {
    if (
      typeof start !== "number" ||
      typeof end !== "number" ||
      !Number.isInteger(start) ||
      !Number.isInteger(end)
    ) {
      fail(
        "A for range needs two whole numbers.",
        "Use whole numbers, like 1 to 5.",
        loc,
        "type",
      );
    }
    return (function* generate() {
      if (start <= end) {
        for (let i = start; i <= end; i += 1) yield i;
      } else {
        for (let i = start; i >= end; i -= 1) yield i;
      }
    })();
  }

  function need_text(value, fnName, paramName, loc) {
    if (typeof value !== "string") {
      fail(
        `${fnName} needs text for '${paramName}', but it got ${describe(value)}.`,
        `Pass text in quotes for '${paramName}'.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_number(value, fnName, paramName, loc) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      fail(
        `${fnName} needs a number for '${paramName}', but it got ${describe(value)}.`,
        `Pass a number for '${paramName}'.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_whole(value, fnName, paramName, loc) {
    need_number(value, fnName, paramName, loc);
    if (!Number.isInteger(value)) {
      fail(
        `${fnName} needs a whole number for '${paramName}', but it got ${value}.`,
        `Pass a whole number for '${paramName}'.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_list(value, fnName, paramName, loc) {
    if (!Array.isArray(value)) {
      fail(
        `${fnName} needs a list for '${paramName}', but it got ${describe(value)}.`,
        `Pass a list for '${paramName}', like [1, 2, 3].`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_map(value, fnName, paramName, loc) {
    if (!is_map(value)) {
      fail(
        `${fnName} needs a map for '${paramName}', but it got ${describe(value)}.`,
        `Pass a map for '${paramName}', like {name: "Mina"}.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_bool_value(value, fnName, paramName, loc) {
    if (typeof value !== "boolean") {
      fail(
        `${fnName} needs true or false for '${paramName}', but it got ${describe(value)}.`,
        `Pass true or false for '${paramName}'.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function need_function(value, fnName, paramName, loc) {
    if (typeof value !== "function" || !value.__boss) {
      fail(
        `${fnName} needs a function for '${paramName}', but it got ${describe(value)}.`,
        `Pass a function, like function(item) ... end.`,
        loc,
        "type",
      );
    }
    return value;
  }

  function check_range_bound(index, length, what, loc) {
    if (index < 0 || index > length) {
      fail(
        `${what} index ${index} is outside 0 to ${length}.`,
        `Use a number from 0 to ${length}.`,
        loc,
        "runtime",
      );
    }
    return index;
  }

  // Text module -------------------------------------------------------------

  const textDefs = {
    of: {
      params: ["value"],
      required: 1,
      impl: (value, ctx) => to_text(value, ctx.loc),
    },
    upper: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => need_text(text, "text.upper", "text", ctx.loc).toUpperCase(),
    },
    lower: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => need_text(text, "text.lower", "text", ctx.loc).toLowerCase(),
    },
    trim: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => need_text(text, "text.trim", "text", ctx.loc).trim(),
    },
    split: {
      params: ["text", "separator"],
      required: 2,
      impl: (text, separator, ctx) => {
        need_text(text, "text.split", "text", ctx.loc);
        need_text(separator, "text.split", "separator", ctx.loc);
        if (separator.length === 0) {
          fail(
            "text.split needs a separator that is not empty.",
            'Use a separator like "," or " ", or use len(text) and index to walk the letters.',
            ctx.loc,
            "runtime",
          );
        }
        return text.split(separator);
      },
    },
    join: {
      params: ["parts", "separator"],
      required: 1,
      impl: (parts, separator, ctx) => {
        need_list(parts, "text.join", "parts", ctx.loc);
        if (separator === undefined) separator = "";
        need_text(separator, "text.join", "separator", ctx.loc);
        return parts.map((part) => to_text(part, ctx.loc)).join(separator);
      },
    },
    replace: {
      params: ["text", "old", "new"],
      required: 3,
      impl: (text, oldText, newText, ctx) => {
        need_text(text, "text.replace", "text", ctx.loc);
        need_text(oldText, "text.replace", "old", ctx.loc);
        need_text(newText, "text.replace", "new", ctx.loc);
        if (oldText.length === 0) {
          fail(
            "text.replace needs an 'old' text that is not empty.",
            "Write the text you want to replace, like text.replace(name, \"a\", \"b\").",
            ctx.loc,
            "runtime",
          );
        }
        return text.split(oldText).join(newText);
      },
    },
    slice: {
      params: ["text", "start", "end"],
      required: 2,
      impl: (text, start, end, ctx) => {
        need_text(text, "text.slice", "text", ctx.loc);
        const chars = Array.from(text);
        need_whole(start, "text.slice", "start", ctx.loc);
        if (end === undefined) end = chars.length;
        need_whole(end, "text.slice", "end", ctx.loc);
        check_range_bound(start, chars.length, "text.slice start", ctx.loc);
        check_range_bound(end, chars.length, "text.slice end", ctx.loc);
        if (start > end) {
          fail(
            "text.slice needs a start that is not after the end.",
            "Use a start from 0 to the end value.",
            ctx.loc,
            "runtime",
          );
        }
        return chars.slice(start, end).join("");
      },
    },
    index_of: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.index_of", "text", ctx.loc);
        need_text(part, "text.index_of", "part", ctx.loc);
        if (part.length === 0) return 0;
        const index = text.indexOf(part);
        if (index === -1) return -1;
        return Array.from(text.slice(0, index)).length;
      },
    },
    contains: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.contains", "text", ctx.loc);
        need_text(part, "text.contains", "part", ctx.loc);
        return text.includes(part);
      },
    },
    starts_with: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.starts_with", "text", ctx.loc);
        need_text(part, "text.starts_with", "part", ctx.loc);
        return text.startsWith(part);
      },
    },
    ends_with: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.ends_with", "text", ctx.loc);
        need_text(part, "text.ends_with", "part", ctx.loc);
        return text.endsWith(part);
      },
    },
    repeat: {
      params: ["text", "count"],
      required: 2,
      impl: (text, count, ctx) => {
        need_text(text, "text.repeat", "text", ctx.loc);
        need_whole(count, "text.repeat", "count", ctx.loc);
        if (count < 0) {
          fail(
            "text.repeat needs a count of 0 or more.",
            "Use a count like 3.",
            ctx.loc,
            "runtime",
          );
        }
        if (text.length * count > 1000000) {
          fail(
            "This text would be too long.",
            "Use a smaller count.",
            ctx.loc,
            "runtime",
          );
        }
        return text.repeat(count);
      },
    },
    capitalize: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "text.capitalize", "text", ctx.loc);
        const chars = Array.from(text);
        if (chars.length === 0) return "";
        return chars[0].toUpperCase() + chars.slice(1).join("");
      },
    },
    pad_start: {
      params: ["text", "width", "fill"],
      required: 2,
      impl: (text, width, fill, ctx) => {
        need_text(text, "text.pad_start", "text", ctx.loc);
        need_whole(width, "text.pad_start", "width", ctx.loc);
        if (width < 0 || width > 100000) {
          fail(
            "text.pad_start needs a width from 0 to 100000.",
            "Use a small width, like 8.",
            ctx.loc,
            "runtime",
          );
        }
        if (fill === undefined) fill = " ";
        need_text(fill, "text.pad_start", "fill", ctx.loc);
        if (fill.length === 0) {
          fail(
            "text.pad_start needs a fill that is not empty.",
            'Use a fill like "0" or " ", or leave it out.',
            ctx.loc,
            "runtime",
          );
        }
        return text.padStart(width, fill);
      },
    },
    pad_end: {
      params: ["text", "width", "fill"],
      required: 2,
      impl: (text, width, fill, ctx) => {
        need_text(text, "text.pad_end", "text", ctx.loc);
        need_whole(width, "text.pad_end", "width", ctx.loc);
        if (width < 0 || width > 100000) {
          fail(
            "text.pad_end needs a width from 0 to 100000.",
            "Use a small width, like 8.",
            ctx.loc,
            "runtime",
          );
        }
        if (fill === undefined) fill = " ";
        need_text(fill, "text.pad_end", "fill", ctx.loc);
        if (fill.length === 0) {
          fail(
            "text.pad_end needs a fill that is not empty.",
            'Use a fill like "0" or " ", or leave it out.',
            ctx.loc,
            "runtime",
          );
        }
        return text.padEnd(width, fill);
      },
    },
    lines: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "text.lines", "text", ctx.loc);
        return text.split(/\r?\n/);
      },
    },
    words: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "text.words", "text", ctx.loc);
        const clean = text.trim();
        if (clean.length === 0) return [];
        return clean.split(/\s+/);
      },
    },
    last_index_of: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.last_index_of", "text", ctx.loc);
        need_text(part, "text.last_index_of", "part", ctx.loc);
        const index = text.lastIndexOf(part);
        if (index === -1) return -1;
        return Array.from(text.slice(0, index)).length;
      },
    },
    reverse: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "text.reverse", "text", ctx.loc);
        return Array.from(text).reverse().join("");
      },
    },
    count: {
      params: ["text", "part"],
      required: 2,
      impl: (text, part, ctx) => {
        need_text(text, "text.count", "text", ctx.loc);
        need_text(part, "text.count", "part", ctx.loc);
        if (part.length === 0) {
          fail(
            "text.count needs a part that is not empty.",
            "Write the text you want to count, like text.count(name, \"a\").",
            ctx.loc,
            "runtime",
          );
        }
        return text.split(part).length - 1;
      },
    },
  };

  // List module -------------------------------------------------------------

  const listDefs = {
    push: {
      params: ["list", "value"],
      required: 2,
      impl: (list, value, ctx) => {
        need_list(list, "list.push", "list", ctx.loc);
        list.push(value);
        return list;
      },
    },
    pop: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.pop", "list", ctx.loc);
        if (list.length === 0) {
          fail(
            "list.pop cannot use an empty list.",
            "Check that the list has an item before you pop.",
            ctx.loc,
            "runtime",
          );
        }
        return list.pop();
      },
    },
    insert: {
      params: ["list", "index", "value"],
      required: 3,
      impl: (list, index, value, ctx) => {
        need_list(list, "list.insert", "list", ctx.loc);
        need_whole(index, "list.insert", "index", ctx.loc);
        check_range_bound(index, list.length, "list.insert", ctx.loc);
        list.splice(index, 0, value);
        return list;
      },
    },
    remove_at: {
      params: ["list", "index"],
      required: 2,
      impl: (list, index, ctx) => {
        need_list(list, "list.remove_at", "list", ctx.loc);
        need_whole(index, "list.remove_at", "index", ctx.loc);
        if (index < 0 || index >= list.length) {
          const hint =
            list.length === 0
              ? "This list is empty."
              : `Use an index from 0 to ${list.length - 1}.`;
          fail(
            `list.remove_at index ${index} is outside this list of ${list.length} item${list.length === 1 ? "" : "s"}.`,
            hint,
            ctx.loc,
            "runtime",
          );
        }
        return list.splice(index, 1)[0];
      },
    },
    set: {
      params: ["list", "index", "value"],
      required: 3,
      impl: (list, index, value, ctx) => {
        need_list(list, "list.set", "list", ctx.loc);
        need_whole(index, "list.set", "index", ctx.loc);
        if (index < 0 || index >= list.length) {
          fail(
            `list.set index ${index} is outside this list of ${list.length} item${list.length === 1 ? "" : "s"}.`,
            list.length === 0 ? "This list is empty." : `Use an index from 0 to ${list.length - 1}.`,
            ctx.loc,
            "runtime",
          );
        }
        list[index] = value;
        return list;
      },
    },
    slice: {
      params: ["list", "start", "end"],
      required: 2,
      impl: (list, start, end, ctx) => {
        need_list(list, "list.slice", "list", ctx.loc);
        need_whole(start, "list.slice", "start", ctx.loc);
        if (end === undefined) end = list.length;
        need_whole(end, "list.slice", "end", ctx.loc);
        check_range_bound(start, list.length, "list.slice start", ctx.loc);
        check_range_bound(end, list.length, "list.slice end", ctx.loc);
        if (start > end) {
          fail(
            "list.slice needs a start that is not after the end.",
            "Use a start from 0 to the end value.",
            ctx.loc,
            "runtime",
          );
        }
        return list.slice(start, end);
      },
    },
    concat: {
      params: ["first", "second"],
      required: 2,
      impl: (first, second, ctx) => {
        need_list(first, "list.concat", "first", ctx.loc);
        need_list(second, "list.concat", "second", ctx.loc);
        return first.concat(second);
      },
    },
    index_of: {
      params: ["list", "value"],
      required: 2,
      impl: (list, value, ctx) => {
        need_list(list, "list.index_of", "list", ctx.loc);
        for (let i = 0; i < list.length; i += 1) {
          if (deep_equal(list[i], value, new Map())) return i;
        }
        return -1;
      },
    },
    contains: {
      params: ["list", "value"],
      required: 2,
      impl: (list, value, ctx) => {
        need_list(list, "list.contains", "list", ctx.loc);
        return list.some((item) => deep_equal(item, value, new Map()));
      },
    },
    sorted: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.sorted", "list", ctx.loc);
        const copy = list.slice();
        if (copy.length < 2) return copy;
        if (copy.every((item) => typeof item === "number")) {
          return copy.sort((a, b) => a - b);
        }
        if (copy.every((item) => typeof item === "string")) {
          return copy.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        }
        fail(
          "list.sorted needs a list of only numbers or only texts.",
          "Use a list where all items have the same type, or write a loop to sort it.",
          ctx.loc,
          "type",
        );
      },
    },
    reversed: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.reversed", "list", ctx.loc);
        return list.slice().reverse();
      },
    },
    map: {
      params: ["list", "function"],
      required: 2,
      impl: async (list, callback, ctx) => {
        need_list(list, "list.map", "list", ctx.loc);
        need_function(callback, "list.map", "function", ctx.loc);
        const out = [];
        for (const item of list) {
          out.push(await call(callback, [item], null, ctx.loc, ctx.depth));
        }
        return out;
      },
    },
    filter: {
      params: ["list", "function"],
      required: 2,
      impl: async (list, callback, ctx) => {
        need_list(list, "list.filter", "list", ctx.loc);
        need_function(callback, "list.filter", "function", ctx.loc);
        const out = [];
        for (const item of list) {
          const keep = await call(callback, [item], null, ctx.loc, ctx.depth);
          if (typeof keep !== "boolean") {
            fail(
              `The filter function must return true or false, but it returned ${describe(keep)}.`,
              "End the filter function with a true or false value, like item > 3.",
              ctx.loc,
              "type",
            );
          }
          if (keep) out.push(item);
        }
        return out;
      },
    },
    reduce: {
      params: ["list", "initial", "function"],
      required: 3,
      impl: async (list, initial, callback, ctx) => {
        need_list(list, "list.reduce", "list", ctx.loc);
        need_function(callback, "list.reduce", "function", ctx.loc);
        let carry = initial;
        for (const item of list) {
          carry = await call(callback, [carry, item], null, ctx.loc, ctx.depth);
        }
        return carry;
      },
    },
    first: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.first", "list", ctx.loc);
        return list.length === 0 ? null : list[0];
      },
    },
    last: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.last", "list", ctx.loc);
        return list.length === 0 ? null : list[list.length - 1];
      },
    },
    sum: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.sum", "list", ctx.loc);
        let total = 0;
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i];
          if (typeof item !== "number" || !Number.isFinite(item)) {
            fail(
              `list.sum needs a list of numbers, but item ${i} is ${describe(item)}.`,
              "Use a list with numbers only, or convert the items with number().",
              ctx.loc,
              "type",
            );
          }
          total += item;
        }
        return check_finite(total, ctx.loc);
      },
    },
    unique: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.unique", "list", ctx.loc);
        const out = [];
        for (const item of list) {
          if (!out.some((seen) => deep_equal(seen, item, new Map()))) out.push(item);
        }
        return out;
      },
    },
    clear: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.clear", "list", ctx.loc);
        list.length = 0;
        return list;
      },
    },
    flatten: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "list.flatten", "list", ctx.loc);
        const out = [];
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i];
          if (!Array.isArray(item)) {
            fail(
              `list.flatten needs each item to be a list, but item ${i} is ${describe(item)}.`,
              "Use a list of lists, like [[1, 2], [3]].",
              ctx.loc,
              "type",
            );
          }
          for (const inner of item) out.push(inner);
        }
        return out;
      },
    },
  };

  // Map module --------------------------------------------------------------

  const mapDefs = {
    keys: {
      params: ["map"],
      required: 1,
      impl: (map, ctx) => {
        need_map(map, "map.keys", "map", ctx.loc);
        return Object.keys(map);
      },
    },
    values: {
      params: ["map"],
      required: 1,
      impl: (map, ctx) => {
        need_map(map, "map.values", "map", ctx.loc);
        return Object.keys(map).map((key) => map[key]);
      },
    },
    entries: {
      params: ["map"],
      required: 1,
      impl: (map, ctx) => {
        need_map(map, "map.entries", "map", ctx.loc);
        return Object.keys(map).map((key) => {
          const entry = make_map();
          entry.key = key;
          entry.value = map[key];
          return entry;
        });
      },
    },
    get: {
      params: ["map", "key", "default"],
      required: 2,
      impl: (map, key, fallback, ctx) => {
        need_map(map, "map.get", "map", ctx.loc);
        need_text(key, "map.get", "key", ctx.loc);
        if (fallback === undefined) fallback = null;
        return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
      },
    },
    has: {
      params: ["map", "key"],
      required: 2,
      impl: (map, key, ctx) => {
        need_map(map, "map.has", "map", ctx.loc);
        need_text(key, "map.has", "key", ctx.loc);
        return Object.prototype.hasOwnProperty.call(map, key);
      },
    },
    set: {
      params: ["map", "key", "value"],
      required: 3,
      impl: (map, key, value, ctx) => {
        need_map(map, "map.set", "map", ctx.loc);
        need_text(key, "map.set", "key", ctx.loc);
        if (Object.isFrozen(map)) {
          fail("This map cannot be changed.", "Make a new map with let instead.", ctx.loc, "runtime");
        }
        map[key] = value;
        return map;
      },
    },
    remove: {
      params: ["map", "key"],
      required: 2,
      impl: (map, key, ctx) => {
        need_map(map, "map.remove", "map", ctx.loc);
        need_text(key, "map.remove", "key", ctx.loc);
        if (Object.isFrozen(map)) {
          fail("This map cannot be changed.", "Make a new map with let instead.", ctx.loc, "runtime");
        }
        delete map[key];
        return map;
      },
    },
    merged: {
      params: ["first", "second"],
      required: 2,
      impl: (first, second, ctx) => {
        need_map(first, "map.merged", "first", ctx.loc);
        need_map(second, "map.merged", "second", ctx.loc);
        const out = make_map();
        for (const key of Object.keys(first)) out[key] = first[key];
        for (const key of Object.keys(second)) out[key] = second[key];
        return out;
      },
    },
    copy: {
      params: ["map"],
      required: 1,
      impl: (map, ctx) => {
        need_map(map, "map.copy", "map", ctx.loc);
        const out = make_map();
        for (const key of Object.keys(map)) out[key] = map[key];
        return out;
      },
    },
    clear: {
      params: ["map"],
      required: 1,
      impl: (map, ctx) => {
        need_map(map, "map.clear", "map", ctx.loc);
        if (Object.isFrozen(map)) {
          fail("This map cannot be changed.", "Make a new map with let instead.", ctx.loc, "runtime");
        }
        for (const key of Object.keys(map)) delete map[key];
        return map;
      },
    },
    from_entries: {
      params: ["entries"],
      required: 1,
      impl: (entries, ctx) => {
        need_list(entries, "map.from_entries", "entries", ctx.loc);
        const out = make_map();
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          if (!is_map(entry) || typeof entry.key !== "string") {
            fail(
              `map.from_entries needs each item to be a map with a text key, but item ${i} is not one.`,
              'Use maps like {key: "name", value: "Mina"}, as map.entries returns.',
              ctx.loc,
              "type",
            );
          }
          if (Object.prototype.hasOwnProperty.call(out, entry.key)) {
            fail(
              `map.from_entries found the key '${entry.key}' two times.`,
              "Use each key one time in the entries list.",
              ctx.loc,
              "runtime",
            );
          }
          out[entry.key] = entry.value === undefined ? null : entry.value;
        }
        return out;
      },
    },
  };

  // Math module -------------------------------------------------------------

  function math_number(value, name, ctx) {
    return need_number(value, `math.${name}`, "value", ctx.loc);
  }

  function math_result(value, name, ctx) {
    if (!Number.isFinite(value)) {
      fail(
        `math.${name} does not give a real number for these values.`,
        "Check that the input is in the right range.",
        ctx.loc,
        "math",
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }

  const mathDefs = {
    abs: { params: ["value"], required: 1, impl: (v, ctx) => Math.abs(math_number(v, "abs", ctx)) },
    floor: { params: ["value"], required: 1, impl: (v, ctx) => Math.floor(math_number(v, "floor", ctx)) },
    ceil: { params: ["value"], required: 1, impl: (v, ctx) => Math.ceil(math_number(v, "ceil", ctx)) },
    round: { params: ["value"], required: 1, impl: (v, ctx) => Math.round(math_number(v, "round", ctx)) },
    min: {
      params: ["first", "second"],
      required: 2,
      impl: (a, b, ctx) => {
        need_number(a, "math.min", "first", ctx.loc);
        need_number(b, "math.min", "second", ctx.loc);
        return Math.min(a, b);
      },
    },
    max: {
      params: ["first", "second"],
      required: 2,
      impl: (a, b, ctx) => {
        need_number(a, "math.max", "first", ctx.loc);
        need_number(b, "math.max", "second", ctx.loc);
        return Math.max(a, b);
      },
    },
    sqrt: {
      params: ["value"],
      required: 1,
      impl: (v, ctx) => {
        const n = math_number(v, "sqrt", ctx);
        if (n < 0) {
          fail(
            "math.sqrt needs a number 0 or larger.",
            "Use a number that is not negative.",
            ctx.loc,
            "math",
          );
        }
        return math_result(Math.sqrt(n), "sqrt", ctx);
      },
    },
    power: {
      params: ["base", "exponent"],
      required: 2,
      impl: (base, exponent, ctx) => {
        need_number(base, "math.power", "base", ctx.loc);
        need_number(exponent, "math.power", "exponent", ctx.loc);
        return math_result(Math.pow(base, exponent), "power", ctx);
      },
    },
    sin: { params: ["value"], required: 1, impl: (v, ctx) => math_result(Math.sin(math_number(v, "sin", ctx)), "sin", ctx) },
    cos: { params: ["value"], required: 1, impl: (v, ctx) => math_result(Math.cos(math_number(v, "cos", ctx)), "cos", ctx) },
    tan: { params: ["value"], required: 1, impl: (v, ctx) => math_result(Math.tan(math_number(v, "tan", ctx)), "tan", ctx) },
  };

  // Random module -----------------------------------------------------------

  let randomState = null;
  function next_random() {
    if (randomState === null) return Math.random();
    randomState = (randomState + 0x6d2b79f5) >>> 0;
    let t = randomState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const randomDefs = {
    seed: {
      params: ["value"],
      required: 1,
      impl: (value, ctx) => {
        need_whole(value, "random.seed", "value", ctx.loc);
        randomState = value >>> 0;
        return null;
      },
    },
    number: {
      params: [],
      required: 0,
      impl: (_ctx) => next_random(),
    },
    integer: {
      params: ["minimum", "maximum"],
      required: 2,
      impl: (minimum, maximum, ctx) => {
        need_whole(minimum, "random.integer", "minimum", ctx.loc);
        need_whole(maximum, "random.integer", "maximum", ctx.loc);
        if (minimum > maximum) {
          fail(
            "random.integer needs a minimum that is not larger than the maximum.",
            "Put the smaller number first, like random.integer(1, 6).",
            ctx.loc,
            "runtime",
          );
        }
        if (maximum - minimum > 4294967295) {
          fail(
            "That range is too large for random.integer.",
            "Use a smaller range.",
            ctx.loc,
            "runtime",
          );
        }
        return Math.floor(next_random() * (maximum - minimum + 1)) + minimum;
      },
    },
    pick: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "random.pick", "list", ctx.loc);
        if (list.length === 0) {
          fail(
            "random.pick cannot use an empty list.",
            "Add at least one item to the list before you pick.",
            ctx.loc,
            "runtime",
          );
        }
        return list[Math.floor(next_random() * list.length)];
      },
    },
    shuffle: {
      params: ["list"],
      required: 1,
      impl: (list, ctx) => {
        need_list(list, "random.shuffle", "list", ctx.loc);
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i -= 1) {
          const j = Math.floor(next_random() * (i + 1));
          const tmp = copy[i];
          copy[i] = copy[j];
          copy[j] = tmp;
        }
        return copy;
      },
    },
  };

  // Time module -------------------------------------------------------------

  const timeDefs = {
    now_ms: {
      params: [],
      required: 0,
      impl: () => Date.now(),
    },
    sleep: {
      params: ["milliseconds"],
      required: 1,
      impl: async (milliseconds, ctx) => {
        need_number(milliseconds, "time.sleep", "milliseconds", ctx.loc);
        if (milliseconds < 0) {
          fail(
            "time.sleep needs a number of milliseconds that is 0 or more.",
            "Use 0 or a larger number.",
            ctx.loc,
            "runtime",
          );
        }
        await new Promise((resolve) => setTimeout(resolve, milliseconds));
        return null;
      },
    },
    iso: {
      params: ["milliseconds"],
      required: 1,
      impl: (milliseconds, ctx) => {
        need_number(milliseconds, "time.iso", "milliseconds", ctx.loc);
        const date = new Date(milliseconds);
        if (Number.isNaN(date.getTime())) {
          fail(
            "time.iso cannot read that time value.",
            "Pass a time from time.now_ms(), or a normal millisecond value.",
            ctx.loc,
            "runtime",
          );
        }
        return date.toISOString();
      },
    },
  };

  // Date module -------------------------------------------------------------

  const DAY_MS = 86400000;

  function date_map(ms) {
    const d = new Date(ms);
    const map = make_map();
    map.year = d.getUTCFullYear();
    map.month = d.getUTCMonth() + 1;
    map.day = d.getUTCDate();
    map.hour = d.getUTCHours();
    map.minute = d.getUTCMinutes();
    map.second = d.getUTCSeconds();
    map.millisecond = d.getUTCMilliseconds();
    return map;
  }

  function date_build(year, month, day, hour, minute, second, millisecond, ctx, fnName) {
    const fields = [
      ["year", year, 1000, 9999],
      ["month", month, 1, 12],
      ["day", day, 1, 31],
      ["hour", hour, 0, 23],
      ["minute", minute, 0, 59],
      ["second", second, 0, 59],
      ["millisecond", millisecond, 0, 999],
    ];
    for (const [name, value, low, high] of fields) {
      need_whole(value, fnName, name, ctx.loc);
      if (value < low || value > high) {
        fail(
          `${fnName} needs a ${name} from ${low} to ${high}, but it got ${value}.`,
          `Use a ${name} from ${low} to ${high}.`,
          ctx.loc,
          "runtime",
        );
      }
    }
    const d = new Date(0);
    d.setUTCFullYear(year, month - 1, day);
    d.setUTCHours(hour, minute, second, millisecond);
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() + 1 !== month ||
      d.getUTCDate() !== day
    ) {
      fail(
        `${fnName} cannot make ${year}-${month}-${day}, because that day is not on the calendar.`,
        "Check the month and the day. For example, February has 28 or 29 days.",
        ctx.loc,
        "runtime",
      );
    }
    return d.getTime();
  }

  function date_ms(value, fnName, paramName, ctx) {
    if (
      !is_map(value) ||
      typeof value.year !== "number" ||
      typeof value.month !== "number" ||
      typeof value.day !== "number"
    ) {
      fail(
        `${fnName} needs a date for '${paramName}', but it got ${describe(value)}.`,
        "Make a date with date.now(), date.parse(text), or date.make(year, month, day).",
        ctx.loc,
        "type",
      );
    }
    return date_build(
      value.year,
      value.month,
      value.day,
      value.hour === undefined ? 0 : value.hour,
      value.minute === undefined ? 0 : value.minute,
      value.second === undefined ? 0 : value.second,
      value.millisecond === undefined ? 0 : value.millisecond,
      ctx,
      fnName,
    );
  }

  function date_result(ms, ctx, fnName) {
    const d = new Date(ms);
    if (!Number.isFinite(ms) || Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1000 || d.getUTCFullYear() > 9999) {
      fail(
        `${fnName} went outside the years 1000 to 9999.`,
        "Use a smaller change, or a date closer to today.",
        ctx.loc,
        "runtime",
      );
    }
    return date_map(ms);
  }

  const dateDefs = {
    now: {
      params: [],
      required: 0,
      impl: () => date_map(Date.now()),
    },
    make: {
      params: ["year", "month", "day", "hour", "minute", "second"],
      required: 3,
      impl: (year, month, day, hour, minute, second, ctx) => {
        if (hour === undefined) hour = 0;
        if (minute === undefined) minute = 0;
        if (second === undefined) second = 0;
        return date_map(date_build(year, month, day, hour, minute, second, 0, ctx, "date.make"));
      },
    },
    parse: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "date.parse", "text", ctx.loc);
        const trimmed = text.trim();
        const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?Z?$/i.exec(trimmed);
        if (!match) {
          fail(
            `date.parse cannot read '${text}'.`,
            'Use a date like "2027-01-02" or "2027-01-02 15:30".',
            ctx.loc,
            "runtime",
          );
        }
        const ms = match[7] ? Number(match[7].padEnd(3, "0")) : 0;
        return date_map(
          date_build(
            Number(match[1]),
            Number(match[2]),
            Number(match[3]),
            match[4] === undefined ? 0 : Number(match[4]),
            match[5] === undefined ? 0 : Number(match[5]),
            match[6] === undefined ? 0 : Number(match[6]),
            ms,
            ctx,
            "date.parse",
          ),
        );
      },
    },
    format: {
      params: ["when", "pattern"],
      required: 1,
      impl: (when, pattern, ctx) => {
        const ms = date_ms(when, "date.format", "when", ctx);
        if (pattern === undefined) pattern = "YYYY-MM-DD HH:mm:ss";
        need_text(pattern, "date.format", "pattern", ctx.loc);
        const d = new Date(ms);
        const pad2 = (n) => String(n).padStart(2, "0");
        const pad3 = (n) => String(n).padStart(3, "0");
        return pattern.replace(/YYYY|YY|MM|DD|HH|mm|ss|SSS/g, (token) => {
          if (token === "YYYY") return String(d.getUTCFullYear()).padStart(4, "0");
          if (token === "YY") return pad2(d.getUTCFullYear() % 100);
          if (token === "MM") return pad2(d.getUTCMonth() + 1);
          if (token === "DD") return pad2(d.getUTCDate());
          if (token === "HH") return pad2(d.getUTCHours());
          if (token === "mm") return pad2(d.getUTCMinutes());
          if (token === "ss") return pad2(d.getUTCSeconds());
          return pad3(d.getUTCMilliseconds());
        });
      },
    },
    add_days: {
      params: ["when", "days"],
      required: 2,
      impl: (when, days, ctx) => {
        const ms = date_ms(when, "date.add_days", "when", ctx);
        need_number(days, "date.add_days", "days", ctx.loc);
        return date_result(ms + days * DAY_MS, ctx, "date.add_days");
      },
    },
    days_between: {
      params: ["first", "second"],
      required: 2,
      impl: (first, second, ctx) => {
        const a = date_ms(first, "date.days_between", "first", ctx);
        const b = date_ms(second, "date.days_between", "second", ctx);
        return Math.trunc((b - a) / DAY_MS);
      },
    },
    compare: {
      params: ["first", "second"],
      required: 2,
      impl: (first, second, ctx) => {
        const a = date_ms(first, "date.compare", "first", ctx);
        const b = date_ms(second, "date.compare", "second", ctx);
        return a < b ? -1 : a > b ? 1 : 0;
      },
    },
  };

  // Regex module ------------------------------------------------------------

  function regex_flags(flags, ctx, fnName, wantGlobal) {
    if (flags === undefined) flags = "";
    need_text(flags, fnName, "flags", ctx.loc);
    if (!/^[imsuy]*$/.test(flags) || new Set(flags).size !== flags.length) {
      fail(
        `${fnName} does not know the flags '${flags}'.`,
        'Use flags like "i" for any case, "m" for line mode, or leave flags out.',
        ctx.loc,
        "runtime",
      );
    }
    if (wantGlobal) {
      if (!flags.includes("g")) flags += "g";
    } else {
      flags = flags.replace(/g/g, "");
    }
    return flags;
  }

  function regex_make(pattern, flags, ctx, fnName) {
    need_text(pattern, fnName, "pattern", ctx.loc);
    try {
      return new RegExp(pattern, flags);
    } catch (_err) {
      fail(
        `${fnName} cannot use the pattern '${pattern}'.`,
        "Check the pattern. Use regex.escape(text) to put normal text in a pattern.",
        ctx.loc,
        "runtime",
      );
    }
  }

  const regexDefs = {
    test: {
      params: ["text", "pattern", "flags"],
      required: 2,
      impl: (text, pattern, flags, ctx) => {
        need_text(text, "regex.test", "text", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.test", false), ctx, "regex.test");
        return re.test(text);
      },
    },
    find: {
      params: ["text", "pattern", "flags"],
      required: 2,
      impl: (text, pattern, flags, ctx) => {
        need_text(text, "regex.find", "text", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.find", false), ctx, "regex.find");
        const match = re.exec(text);
        return match ? match[0] : null;
      },
    },
    find_all: {
      params: ["text", "pattern", "flags"],
      required: 2,
      impl: (text, pattern, flags, ctx) => {
        need_text(text, "regex.find_all", "text", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.find_all", true), ctx, "regex.find_all");
        return Array.from(text.matchAll(re), (match) => match[0]);
      },
    },
    groups: {
      params: ["text", "pattern", "flags"],
      required: 2,
      impl: (text, pattern, flags, ctx) => {
        need_text(text, "regex.groups", "text", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.groups", false), ctx, "regex.groups");
        const match = re.exec(text);
        if (!match) return null;
        return match.slice(1).map((value) => (value === undefined ? null : value));
      },
    },
    replace: {
      params: ["text", "pattern", "replacement", "flags"],
      required: 3,
      impl: (text, pattern, replacement, flags, ctx) => {
        need_text(text, "regex.replace", "text", ctx.loc);
        need_text(replacement, "regex.replace", "replacement", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.replace", true), ctx, "regex.replace");
        return text.replace(re, replacement);
      },
    },
    split: {
      params: ["text", "pattern", "flags"],
      required: 2,
      impl: (text, pattern, flags, ctx) => {
        need_text(text, "regex.split", "text", ctx.loc);
        const re = regex_make(pattern, regex_flags(flags, ctx, "regex.split", false), ctx, "regex.split");
        return text.split(re);
      },
    },
    escape: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "regex.escape", "text", ctx.loc);
        return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      },
    },
  };

  // JSON tools --------------------------------------------------------------

  function from_plain(value, seen, loc, what) {
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        fail(`${what} needs normal numbers.`, "Use finite numbers only.", loc, "type");
      }
      return value;
    }
    if (Array.isArray(value)) {
      if (seen.has(value)) {
        fail(`${what} cannot contain itself.`, "Remove the loop from the value.", loc, "type");
      }
      seen.add(value);
      const out = value.map((item) => from_plain(item, seen, loc, what));
      seen.delete(value);
      return out;
    }
    if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      if (seen.has(value)) {
        fail(`${what} cannot contain itself.`, "Remove the loop from the value.", loc, "type");
      }
      seen.add(value);
      const out = make_map();
      for (const key of Object.keys(value)) {
        out[key] = from_plain(value[key], seen, loc, what);
      }
      seen.delete(value);
      return out;
    }
    fail(
      `${what} needs text, numbers, true or false, null, lists, or maps.`,
      "Remove values that cannot be stored as JSON, like functions.",
      loc,
      "type",
    );
  }

  function to_plain(value, loc, seen) {
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        fail("This number cannot be written as JSON.", "Use finite numbers only.", loc, "type");
      }
      return value;
    }
    if (Array.isArray(value)) {
      if (seen.has(value)) {
        fail(
          "This value contains itself, so it cannot be written as JSON.",
          "Remove the loop from the value before you write it.",
          loc,
          "runtime",
        );
      }
      seen.add(value);
      const out = value.map((item) => to_plain(item, loc, seen));
      seen.delete(value);
      return out;
    }
    if (is_map(value)) {
      if (seen.has(value)) {
        fail(
          "This value contains itself, so it cannot be written as JSON.",
          "Remove the loop from the value before you write it.",
          loc,
          "runtime",
        );
      }
      seen.add(value);
      const out = {};
      for (const key of Object.keys(value)) {
        out[key] = to_plain(value[key], loc, seen);
      }
      seen.delete(value);
      return out;
    }
    fail(
      `This ${describe(value)} value cannot be written as JSON.`,
      "Use text, numbers, true or false, null, lists, or maps.",
      loc,
      "type",
    );
  }

  function parse_json_text(text, loc, context) {
    try {
      return from_plain(JSON.parse(text), new Set(), loc, "JSON");
    } catch (err) {
      if (err && err.isBossError) throw err;
      const where = context ? `The answer from '${context}' is not valid JSON.` : "This text is not valid JSON.";
      fail(
        where,
        "Check quotes, commas, and brackets. JSON text must use double quotes for keys and text.",
        loc,
        "runtime",
      );
    }
  }

  const jsonDefs = {
    parse: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_text(text, "json.parse", "text", ctx.loc);
        return parse_json_text(text, ctx.loc, null);
      },
    },
    stringify: {
      params: ["value", "pretty"],
      required: 1,
      impl: (value, pretty, ctx) => {
        if (pretty === undefined) pretty = false;
        need_bool_value(pretty, "json.stringify", "pretty", ctx.loc);
        const plain = to_plain(value, ctx.loc, new Set());
        return JSON.stringify(plain, null, pretty ? 2 : 0);
      },
    },
  };

  // Page module -------------------------------------------------------------

  function need_page(loc, what) {
    if (!is_browser()) {
      const name = what || "page";
      fail(
        `${name} only works in a browser.`,
        `Build a ${name} with boss build file.boss --html, then open the HTML file in a browser.`,
        loc,
        "runtime",
      );
    }
  }

  function page_el(value, fnName, paramName, loc) {
    if (!(value instanceof PageElement)) {
      fail(
        `${fnName} needs a page element for '${paramName}', but it got ${describe(value)}.`,
        "Use a value from page.body(), page.by_id(), page.create(), or page.query().",
        loc,
        "type",
      );
    }
    return value.el;
  }

  function page_handler(handler, fnName, loc) {
    if (typeof handler !== "function" || !handler.__boss) {
      fail(
        `${fnName} needs a function for 'handler', but it got ${describe(handler)}.`,
        "Write function(event) ... end, or pass a function name.",
        loc,
        "type",
      );
    }
    if (handler.__params.length > 1) {
      fail(
        `The handler for ${fnName} can take zero or one parameter, but it takes ${handler.__params.length}.`,
        "Use function() ... end, or function(event) ... end.",
        loc,
        "call",
      );
    }
    return handler;
  }

  function page_event_map(event, el) {
    const map = make_map();
    map.target = new PageElement(el);
    map.value = el && typeof el.value === "string" ? el.value : "";
    map.key = event && typeof event.key === "string" ? event.key : "";
    map.x = event && typeof event.clientX === "number" ? event.clientX : 0;
    map.y = event && typeof event.clientY === "number" ? event.clientY : 0;
    return map;
  }

  function page_listen(fnName, node, handler, eventName, prevent, ctx) {
    need_page(ctx.loc);
    const el = page_el(node, fnName, "element", ctx.loc);
    const fnValue = page_handler(handler, fnName, ctx.loc);
    el.addEventListener(eventName, (event) => {
      if (prevent) event.preventDefault();
      const args = fnValue.__params.length === 0 ? [] : [page_event_map(event, el)];
      call(fnValue, args, null, ctx.loc, 0).catch((err) => report_error(err));
    });
    return null;
  }

  const pageDefs = {
    body: {
      params: [],
      required: 0,
      impl: (ctx) => {
        need_page(ctx.loc);
        return new PageElement(document.body);
      },
    },
    by_id: {
      params: ["id"],
      required: 1,
      impl: (id, ctx) => {
        need_page(ctx.loc);
        need_text(id, "page.by_id", "id", ctx.loc);
        const el = document.getElementById(id);
        if (!el) {
          fail(
            `No page element has the id '${id}'.`,
            "Check the id in the HTML. It must match exactly.",
            ctx.loc,
            "runtime",
          );
        }
        return new PageElement(el);
      },
    },
    query: {
      params: ["selector"],
      required: 1,
      impl: (selector, ctx) => {
        need_page(ctx.loc);
        need_text(selector, "page.query", "selector", ctx.loc);
        let el;
        try {
          el = document.querySelector(selector);
        } catch (_err) {
          fail(
            `'${selector}' is not a valid page selector.`,
            'Use a simple selector like "button" or "#app".',
            ctx.loc,
            "runtime",
          );
        }
        if (!el) {
          fail(
            `No page element matches '${selector}'.`,
            "Check the selector and the HTML on the page.",
            ctx.loc,
            "runtime",
          );
        }
        return new PageElement(el);
      },
    },
    query_all: {
      params: ["selector"],
      required: 1,
      impl: (selector, ctx) => {
        need_page(ctx.loc);
        need_text(selector, "page.query_all", "selector", ctx.loc);
        let list;
        try {
          list = document.querySelectorAll(selector);
        } catch (_err) {
          fail(
            `'${selector}' is not a valid page selector.`,
            'Use a simple selector like "button" or "#app".',
            ctx.loc,
            "runtime",
          );
        }
        return Array.from(list).map((el) => new PageElement(el));
      },
    },
    create: {
      params: ["tag"],
      required: 1,
      impl: (tag, ctx) => {
        need_page(ctx.loc);
        need_text(tag, "page.create", "tag", ctx.loc);
        if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(tag)) {
          fail(
            `page.create does not know the HTML tag '${tag}'.`,
            'Use a tag name like "div", "button", "p", or "li".',
            ctx.loc,
            "runtime",
          );
        }
        return new PageElement(document.createElement(tag));
      },
    },
    clear: {
      params: ["element"],
      required: 1,
      impl: (node, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.clear", "element", ctx.loc);
        el.replaceChildren();
        return node;
      },
    },
    append: {
      params: ["parent", "child"],
      required: 2,
      impl: (parent, child, ctx) => {
        need_page(ctx.loc);
        const parentEl = page_el(parent, "page.append", "parent", ctx.loc);
        const childEl = page_el(child, "page.append", "child", ctx.loc);
        parentEl.appendChild(childEl);
        return parent;
      },
    },
    remove: {
      params: ["element"],
      required: 1,
      impl: (node, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.remove", "element", ctx.loc);
        if (el.parentNode) el.parentNode.removeChild(el);
        return null;
      },
    },
    set_text: {
      params: ["element", "text"],
      required: 2,
      impl: (node, text, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.set_text", "element", ctx.loc);
        if (typeof text !== "string") {
          fail(
            `page.set_text needs text, but it got ${describe(text)}.`,
            "Make text with text.of(value) or a template, like \"Count: {count}\".",
            ctx.loc,
            "type",
          );
        }
        el.textContent = text;
        return null;
      },
    },
    value: {
      params: ["element"],
      required: 1,
      impl: (node, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.value", "element", ctx.loc);
        if (typeof el.value !== "string") {
          fail(
            "page.value only works on input, textarea, and select elements.",
            "Pass an input box, text area, or select box.",
            ctx.loc,
            "runtime",
          );
        }
        return el.value;
      },
    },
    set_value: {
      params: ["element", "text"],
      required: 2,
      impl: (node, text, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.set_value", "element", ctx.loc);
        if (typeof text !== "string") {
          fail(
            `page.set_value needs text, but it got ${describe(text)}.`,
            "Make text with text.of(value) or a template.",
            ctx.loc,
            "type",
          );
        }
        if (typeof el.value !== "string") {
          fail(
            "page.set_value only works on input, textarea, and select elements.",
            "Pass an input box, text area, or select box.",
            ctx.loc,
            "runtime",
          );
        }
        el.value = text;
        return null;
      },
    },
    set_style: {
      params: ["element", "property", "value"],
      required: 3,
      impl: (node, property, value, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.set_style", "element", ctx.loc);
        need_text(property, "page.set_style", "property", ctx.loc);
        need_text(value, "page.set_style", "value", ctx.loc);
        el.style.setProperty(property, value);
        return null;
      },
    },
    add_class: {
      params: ["element", "name"],
      required: 2,
      impl: (node, name, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.add_class", "element", ctx.loc);
        need_text(name, "page.add_class", "name", ctx.loc);
        try {
          el.classList.add(name);
        } catch (_err) {
          fail(
            `'${name}' is not a valid class name.`,
            "Use a name without spaces, like \"done\".",
            ctx.loc,
            "runtime",
          );
        }
        return null;
      },
    },
    remove_class: {
      params: ["element", "name"],
      required: 2,
      impl: (node, name, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.remove_class", "element", ctx.loc);
        need_text(name, "page.remove_class", "name", ctx.loc);
        el.classList.remove(name);
        return null;
      },
    },
    on_click: {
      params: ["element", "handler"],
      required: 2,
      impl: (node, handler, ctx) => page_listen("page.on_click", node, handler, "click", false, ctx),
    },
    on_input: {
      params: ["element", "handler"],
      required: 2,
      impl: (node, handler, ctx) => page_listen("page.on_input", node, handler, "input", false, ctx),
    },
    on_submit: {
      params: ["element", "handler"],
      required: 2,
      impl: (node, handler, ctx) => page_listen("page.on_submit", node, handler, "submit", true, ctx),
    },
    set_title: {
      params: ["text"],
      required: 1,
      impl: (text, ctx) => {
        need_page(ctx.loc);
        need_text(text, "page.set_title", "text", ctx.loc);
        document.title = text;
        return null;
      },
    },
    focus: {
      params: ["element"],
      required: 1,
      impl: (node, ctx) => {
        need_page(ctx.loc);
        const el = page_el(node, "page.focus", "element", ctx.loc);
        el.focus();
        return null;
      },
    },
  };

  // Game module -------------------------------------------------------------

  function screen_arg(value, fnName, loc) {
    if (!(value instanceof GameScreen)) {
      fail(
        `${fnName} needs a screen from game.open(), but it got ${describe(value)}.`,
        "Save the screen in a name, like let screen = game.open(800, 500).",
        loc,
        "type",
      );
    }
    return value;
  }

  function set_color(ctx2d, color, fnName, property, loc) {
    if (typeof color !== "string") {
      fail(
        `${fnName} needs text for 'color', but it got ${describe(color)}.`,
        'Use a CSS color like "red" or "#224466".',
        loc,
        "type",
      );
    }
    if (typeof CSS !== "undefined" && CSS.supports && !CSS.supports("color", color)) {
      fail(
        `${fnName} does not know the color '${color}'.`,
        'Use a CSS color like "black", "#224466", or "rgb(20, 40, 60)".',
        loc,
        "runtime",
      );
    }
    ctx2d[property] = color;
  }

  function game_number(value, fnName, name, loc) {
    return need_number(value, fnName, name, loc);
  }

  const gameDefs = {
    open: {
      params: ["width", "height"],
      required: 2,
      impl: (width, height, ctx) => {
        need_page(ctx.loc, "game");
        need_whole(width, "game.open", "width", ctx.loc);
        need_whole(height, "game.open", "height", ctx.loc);
        if (width <= 0 || height <= 0) {
          fail(
            "game.open needs a width and height larger than 0.",
            "Use whole numbers like game.open(800, 500).",
            ctx.loc,
            "runtime",
          );
        }
        if (width > 10000 || height > 10000) {
          fail(
            "That game size is too large.",
            "Use a width and height up to 10000.",
            ctx.loc,
            "runtime",
          );
        }
        return new GameScreen(width, height);
      },
    },
    clear: {
      params: ["screen", "color"],
      required: 2,
      impl: (screen, color, ctx) => {
        const s = screen_arg(screen, "game.clear", ctx.loc);
        set_color(s.ctx, color, "game.clear", "fillStyle", ctx.loc);
        s.ctx.fillRect(0, 0, s.width, s.height);
        return null;
      },
    },
    rect: {
      params: ["screen", "x", "y", "width", "height", "color"],
      required: 6,
      impl: (screen, x, y, width, height, color, ctx) => {
        const s = screen_arg(screen, "game.rect", ctx.loc);
        game_number(x, "game.rect", "x", ctx.loc);
        game_number(y, "game.rect", "y", ctx.loc);
        game_number(width, "game.rect", "width", ctx.loc);
        game_number(height, "game.rect", "height", ctx.loc);
        set_color(s.ctx, color, "game.rect", "fillStyle", ctx.loc);
        s.ctx.fillRect(x, y, width, height);
        return null;
      },
    },
    circle: {
      params: ["screen", "x", "y", "radius", "color"],
      required: 5,
      impl: (screen, x, y, radius, color, ctx) => {
        const s = screen_arg(screen, "game.circle", ctx.loc);
        game_number(x, "game.circle", "x", ctx.loc);
        game_number(y, "game.circle", "y", ctx.loc);
        game_number(radius, "game.circle", "radius", ctx.loc);
        if (radius < 0) {
          fail(
            "game.circle needs a radius that is 0 or more.",
            "Use a positive radius.",
            ctx.loc,
            "runtime",
          );
        }
        set_color(s.ctx, color, "game.circle", "fillStyle", ctx.loc);
        s.ctx.beginPath();
        s.ctx.arc(x, y, radius, 0, Math.PI * 2);
        s.ctx.fill();
        return null;
      },
    },
    line: {
      params: ["screen", "x1", "y1", "x2", "y2", "color"],
      required: 6,
      impl: (screen, x1, y1, x2, y2, color, ctx) => {
        const s = screen_arg(screen, "game.line", ctx.loc);
        game_number(x1, "game.line", "x1", ctx.loc);
        game_number(y1, "game.line", "y1", ctx.loc);
        game_number(x2, "game.line", "x2", ctx.loc);
        game_number(y2, "game.line", "y2", ctx.loc);
        set_color(s.ctx, color, "game.line", "strokeStyle", ctx.loc);
        s.ctx.lineWidth = 3;
        s.ctx.beginPath();
        s.ctx.moveTo(x1, y1);
        s.ctx.lineTo(x2, y2);
        s.ctx.stroke();
        return null;
      },
    },
    text: {
      params: ["screen", "text", "x", "y", "color", "size"],
      required: 5,
      impl: (screen, text, x, y, color, size, ctx) => {
        const s = screen_arg(screen, "game.text", ctx.loc);
        if (typeof text !== "string") {
          fail(
            `game.text needs text, but it got ${describe(text)}.`,
            "Make text with text.of(value) or a template.",
            ctx.loc,
            "type",
          );
        }
        game_number(x, "game.text", "x", ctx.loc);
        game_number(y, "game.text", "y", ctx.loc);
        set_color(s.ctx, color, "game.text", "fillStyle", ctx.loc);
        if (size === undefined) size = 18;
        game_number(size, "game.text", "size", ctx.loc);
        if (size <= 0) {
          fail("game.text needs a size larger than 0.", "Use a size like 20.", ctx.loc, "runtime");
        }
        s.ctx.font = `${size}px system-ui, sans-serif`;
        s.ctx.textBaseline = "top";
        s.ctx.fillText(text, x, y);
        return null;
      },
    },
    on_frame: {
      params: ["screen", "handler"],
      required: 2,
      impl: (screen, handler, ctx) => {
        const s = screen_arg(screen, "game.on_frame", ctx.loc);
        if (typeof handler !== "function" || !handler.__boss) {
          fail(
            `game.on_frame needs a function, but it got ${describe(handler)}.`,
            "Write function(frame) ... end, or pass a function name.",
            ctx.loc,
            "type",
          );
        }
        if (handler.__params.length > 1) {
          fail(
            `The handler for game.on_frame can take zero or one parameter, but it takes ${handler.__params.length}.`,
            "Use function(frame) ... end. The frame map has seconds, dt, width, height, and frame.",
            ctx.loc,
            "call",
          );
        }
        s.handler = handler;
        s.frameLoc = ctx.loc;
        if (!s.running) {
          s.running = true;
          s.lastTime = null;
          s.raf = requestAnimationFrame(s.loop);
        }
        return null;
      },
    },
    key_down: {
      params: ["screen", "key"],
      required: 2,
      impl: (screen, key, ctx) => {
        const s = screen_arg(screen, "game.key_down", ctx.loc);
        need_text(key, "game.key_down", "key", ctx.loc);
        return s.keys.has(normalize_key(key));
      },
    },
    touch_active: {
      params: ["screen"],
      required: 1,
      impl: (screen, ctx) => screen_arg(screen, "game.touch_active", ctx.loc).pointerActive,
    },
    touch_x: {
      params: ["screen"],
      required: 1,
      impl: (screen, ctx) => screen_arg(screen, "game.touch_x", ctx.loc).pointerX,
    },
    touch_y: {
      params: ["screen"],
      required: 1,
      impl: (screen, ctx) => screen_arg(screen, "game.touch_y", ctx.loc).pointerY,
    },
    stop: {
      params: ["screen"],
      required: 1,
      impl: (screen, ctx) => {
        const s = screen_arg(screen, "game.stop", ctx.loc);
        s.running = false;
        if (s.raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(s.raf);
        return null;
      },
    },
  };

  function normalize_key(key) {
    if (typeof key !== "string") return "";
    const lower = key.toLowerCase();
    if (lower === " " || lower === "spacebar" || lower === "space") return "space";
    if (lower === "arrowleft" || lower === "left") return "left";
    if (lower === "arrowright" || lower === "right") return "right";
    if (lower === "arrowup" || lower === "up") return "up";
    if (lower === "arrowdown" || lower === "down") return "down";
    if (lower === "escape" || lower === "esc") return "escape";
    return lower;
  }

  // Files module (Node.js only) ---------------------------------------------

  function need_node(fnName, loc) {
    if (!is_node()) {
      fail(
        `${fnName} only works on the server (Node.js).`,
        "Run this program with boss run on Node.js. It cannot use files in a browser.",
        loc,
        "runtime",
      );
    }
  }

  function file_hint(err) {
    if (err && err.code === "ENOENT") return "Check the path and that the file or folder exists.";
    if (err && err.code === "EACCES") return "Check that you can read or change this path.";
    if (err && err.code === "EISDIR") return "That path is a folder. Use a file path.";
    if (err && err.code === "ENOTDIR") return "Part of that path is a file, not a folder.";
    return "Check the path and try again.";
  }

  async function node_fs() {
    return await import("node:fs/promises");
  }

  const filesDefs = {
    read_text: {
      params: ["path"],
      required: 1,
      impl: async (path, ctx) => {
        need_node("files.read_text", ctx.loc);
        need_text(path, "files.read_text", "path", ctx.loc);
        const fs = await node_fs();
        try {
          return await fs.readFile(path, "utf8");
        } catch (err) {
          fail(`I cannot read the file '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
      },
    },
    write_text: {
      params: ["path", "text"],
      required: 2,
      impl: async (path, text, ctx) => {
        need_node("files.write_text", ctx.loc);
        need_text(path, "files.write_text", "path", ctx.loc);
        need_text(text, "files.write_text", "text", ctx.loc);
        const fs = await node_fs();
        try {
          await fs.writeFile(path, text, "utf8");
        } catch (err) {
          fail(`I cannot write the file '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
        return null;
      },
    },
    append_text: {
      params: ["path", "text"],
      required: 2,
      impl: async (path, text, ctx) => {
        need_node("files.append_text", ctx.loc);
        need_text(path, "files.append_text", "path", ctx.loc);
        need_text(text, "files.append_text", "text", ctx.loc);
        const fs = await node_fs();
        try {
          await fs.appendFile(path, text, "utf8");
        } catch (err) {
          fail(`I cannot add to the file '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
        return null;
      },
    },
    exists: {
      params: ["path"],
      required: 1,
      impl: async (path, ctx) => {
        need_node("files.exists", ctx.loc);
        need_text(path, "files.exists", "path", ctx.loc);
        const fs = await node_fs();
        try {
          await fs.access(path);
          return true;
        } catch (_err) {
          return false;
        }
      },
    },
    list: {
      params: ["path"],
      required: 1,
      impl: async (path, ctx) => {
        need_node("files.list", ctx.loc);
        need_text(path, "files.list", "path", ctx.loc);
        const fs = await node_fs();
        try {
          const names = await fs.readdir(path);
          return names.slice().sort();
        } catch (err) {
          fail(`I cannot list the folder '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
      },
    },
    remove: {
      params: ["path"],
      required: 1,
      impl: async (path, ctx) => {
        need_node("files.remove", ctx.loc);
        need_text(path, "files.remove", "path", ctx.loc);
        const fs = await node_fs();
        try {
          await fs.unlink(path);
        } catch (err) {
          if (err && err.code === "EISDIR") {
            fail(
              `'${path}' is a folder.`,
              "files.remove removes files only. Remove the files in the folder first.",
              ctx.loc,
              "runtime",
            );
          }
          fail(`I cannot remove the file '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
        return null;
      },
    },
    make_folder: {
      params: ["path"],
      required: 1,
      impl: async (path, ctx) => {
        need_node("files.make_folder", ctx.loc);
        need_text(path, "files.make_folder", "path", ctx.loc);
        const fs = await node_fs();
        try {
          await fs.mkdir(path, { recursive: true });
        } catch (err) {
          fail(`I cannot make the folder '${path}'.`, file_hint(err), ctx.loc, "runtime");
        }
        return null;
      },
    },
  };

  // Web module --------------------------------------------------------------

  async function fetch_text_impl(url, ctx, fnName) {
    if (typeof fetch !== "function") {
      fail(
        `${fnName} needs a newer Node.js or a browser with fetch.`,
        "Update Node.js or run this program in a browser.",
        ctx.loc,
        "runtime",
      );
    }
    let response;
    try {
      response = await fetch(url);
    } catch (err) {
      fail(
        `I cannot reach '${url}'.`,
        `Check the address and the network connection. ${err && err.message ? err.message : ""}`.trim(),
        ctx.loc,
        "runtime",
      );
    }
    if (!response.ok) {
      fail(
        `The server at '${url}' answered with status ${response.status}.`,
        "Check the address and the server. Then try again.",
        ctx.loc,
        "runtime",
      );
    }
    return await response.text();
  }

  const webDefs = {
    fetch_text: {
      params: ["url"],
      required: 1,
      impl: async (url, ctx) => {
        need_text(url, "web.fetch_text", "url", ctx.loc);
        return await fetch_text_impl(url, ctx, "web.fetch_text");
      },
    },
    fetch_json: {
      params: ["url"],
      required: 1,
      impl: async (url, ctx) => {
        need_text(url, "web.fetch_json", "url", ctx.loc);
        const text = await fetch_text_impl(url, ctx, "web.fetch_json");
        return parse_json_text(text, ctx.loc, url);
      },
    },
    post_json: {
      params: ["url", "data"],
      required: 2,
      impl: async (url, data, ctx) => {
        need_text(url, "web.post_json", "url", ctx.loc);
        if (typeof fetch !== "function") {
          fail(
            "web.post_json needs a newer Node.js or a browser with fetch.",
            "Update Node.js or run this program in a browser.",
            ctx.loc,
            "runtime",
          );
        }
        const body = JSON.stringify(to_plain(data, ctx.loc, new Set()));
        let response;
        try {
          response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
          });
        } catch (err) {
          fail(
            `I cannot reach '${url}'.`,
            `Check the address and the network connection. ${err && err.message ? err.message : ""}`.trim(),
            ctx.loc,
            "runtime",
          );
        }
        if (!response.ok) {
          fail(
            `The server at '${url}' answered with status ${response.status}.`,
            "Check the address and the server. Then try again.",
            ctx.loc,
            "runtime",
          );
        }
        const text = await response.text();
        if (text.trim().length === 0) return null;
        try {
          return from_plain(JSON.parse(text), new Set(), ctx.loc, "JSON");
        } catch (_err) {
          return text;
        }
      },
    },
  };

  // Tools -------------------------------------------------------------------

  const toolsRegistry = new Map();

  function schema_type(hint) {
    if (hint === "number") return "number";
    if (hint === "text") return "string";
    if (hint === "boolean") return "boolean";
    if (hint === "list") return "array";
    if (hint === "map") return "object";
    if (hint === "nothing") return "null";
    return null;
  }

  function register_tool(name, description, inputs, returnType, handler, loc) {
    if (toolsRegistry.has(name)) {
      fail(
        `The tool name '${name}' is used twice.`,
        "Give each tool a different name.",
        loc,
        "runtime",
      );
    }
    toolsRegistry.set(name, {
      name,
      description,
      inputs,
      returnType: returnType || null,
      handler,
      loc,
    });
  }

  function tool_schema(tool) {
    const properties = {};
    const required = [];
    for (const input of tool.inputs) {
      const prop = { description: input.description };
      const type = schema_type(input.typeHint);
      if (type) prop.type = type;
      properties[input.name] = prop;
      required.push(input.name);
    }
    const out = {
      name: tool.name,
      description: tool.description,
      inputSchema: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    };
    if (tool.returnType && tool.returnType !== "any") {
      const type = schema_type(tool.returnType);
      if (type) out.outputSchema = { type };
    }
    return out;
  }

  function list_tools() {
    return Array.from(toolsRegistry.values()).map(tool_schema);
  }

  async function call_tool(name, input) {
    const tool = toolsRegistry.get(name);
    if (!tool) {
      const names = Array.from(toolsRegistry.keys());
      fail(
        `I cannot find the tool '${name}'.`,
        names.length > 0
          ? `Use one of these tools: ${names.join(", ")}.`
          : "This program has no tools. Add a tool block at the top level.",
        { f: 0, l: 1, c: 1 },
        "runtime",
      );
    }
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      fail(
        `The input for tool '${name}' must be a JSON object with named values.`,
        'Send input like {"a": 2, "b": 3}.',
        tool.loc,
        "type",
      );
    }
    const keys = Object.keys(input);
    for (const key of keys) {
      if (!tool.inputs.some((item) => item.name === key)) {
        const names = tool.inputs.map((item) => item.name);
        fail(
          `The tool '${name}' has no input named '${key}'.`,
          names.length > 0
            ? `Use these input names: ${names.join(", ")}.`
            : "This tool takes no inputs. Send {}.",
          tool.loc,
          "type",
        );
      }
    }
    const args = [];
    for (const def of tool.inputs) {
      if (!Object.prototype.hasOwnProperty.call(input, def.name)) {
        fail(
          `The tool '${name}' needs an input named '${def.name}'.`,
          `Add "${def.name}" to the JSON input. ${def.description}`,
          tool.loc,
          "type",
        );
      }
      const value = from_plain(input[def.name], new Set(), tool.loc, `Input '${def.name}'`);
      if (def.typeHint && def.typeHint !== "any") {
        const actual = describe(value);
        if (actual !== def.typeHint) {
          fail(
            `Input '${def.name}' for tool '${name}' needs ${article(def.typeHint)}, but it got ${actual}.`,
            `Send ${article(def.typeHint)} value for "${def.name}". ${def.description}`,
            tool.loc,
            "type",
          );
        }
      }
      args.push(value);
    }
    const result = await call(tool.handler, args, null, tool.loc, 0);
    try {
      return to_plain(result, tool.loc, new Set());
    } catch (err) {
      if (err && err.isBossError) {
        fail(
          `The tool '${name}' returned a value that cannot be sent as JSON: ${err.message}`,
          "Return text, numbers, true or false, null, lists, or maps from the tool.",
          tool.loc,
          "type",
        );
      }
      throw err;
    }
  }

  // Global functions and modules -------------------------------------------

  const printFn = fn("print", [], 0, print_impl);
  printFn.__variadic = true;
  const inputFn = fn("input", ["prompt"], 0, input_impl);
  const lenFn = fn("len", ["value"], 1, (value, ctx) => {
    if (typeof value === "string") return Array.from(value).length;
    if (Array.isArray(value)) return value.length;
    if (is_map(value)) return Object.keys(value).length;
    fail(
      `len works on text, lists, and maps, but it got ${describe(value)}.`,
      "Pass text, a list, or a map to len.",
      ctx.loc,
      "type",
    );
  });
  const numberFn = fn("number", ["value"], 1, number_impl);
  const errorFn = fn("error", ["message"], 1, error_impl);
  const typeNameFn = fn("type_name", ["value"], 1, (value) => describe(value));
  const isNullFn = fn("is_null", ["value"], 1, (value) => value === null);
  const checkFn = fn("check", ["condition", "message"], 1, check_impl);
  const checkEqualFn = fn("check_equal", ["actual", "expected", "message"], 2, check_equal_impl);

  const env = make_map();
  env.is_browser = is_browser();
  env.is_server = is_node();
  Object.freeze(env);

  const globals = {
    print: printFn,
    input: inputFn,
    len: lenFn,
    number: numberFn,
    error: errorFn,
    type_name: typeNameFn,
    is_null: isNullFn,
    check: checkFn,
    check_equal: checkEqualFn,
    env,
  };

  const modules = {
    text: make_module("text", textDefs),
    list: make_module("list", listDefs),
    map: make_module("map", mapDefs),
    math: make_module("math", mathDefs, { pi: Math.PI }),
    random: make_module("random", randomDefs),
    time: make_module("time", timeDefs),
    date: make_module("date", dateDefs),
    regex: make_module("regex", regexDefs),
    json: make_module("json", jsonDefs),
    page: make_module("page", pageDefs),
    game: make_module("game", gameDefs),
    files: make_module("files", filesDefs),
    web: make_module("web", webDefs),
  };

  function top_context(fileId) {
    return { depth: 0, loc: { f: fileId, l: 1, c: 1 } };
  }

  function report_error(err) {
    const text = err && err.bossText ? err.bossText : format_error(err);
    if (is_node()) {
      process.stderr.write(`${text}\n`);
      return;
    }
    if (typeof console !== "undefined") console.error(text);
    if (typeof document !== "undefined") {
      let box = document.getElementById("boss-error-box");
      if (!box) {
        box = document.createElement("pre");
        box.id = "boss-error-box";
        box.style.position = "fixed";
        box.style.left = "0";
        box.style.right = "0";
        box.style.bottom = "0";
        box.style.margin = "0";
        box.style.padding = "12px";
        box.style.maxHeight = "50vh";
        box.style.overflow = "auto";
        box.style.background = "#7f1d1d";
        box.style.color = "#fff";
        box.style.font = "14px/1.45 ui-monospace, monospace";
        box.style.whiteSpace = "pre-wrap";
        box.style.zIndex = "99999";
        document.body.appendChild(box);
      }
      box.textContent = text;
      box.style.display = "block";
    }
  }

  return {
    add_source,
    top_context,
    namespace,
    make_map_entries,
    globals,
    modules,
    fn,
    call,
    bin,
    neg,
    need_bool,
    prop,
    set_prop,
    index,
    set_index,
    items,
    range,
    to_text,
    repr: (value) => repr(value, new Set()),
    check_hint,
    check_param,
    caught,
    throw_value,
    register_tool,
    list_tools,
    call_tool,
    report_error,
    finish,
  };
}
