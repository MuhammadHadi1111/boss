import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, runNode } from "./helpers.js";

test("the browser playground engine compiles and runs Boss with no Node.js", () => {
  const build = runNode(["scripts/build-playground.js"], { cwd: ROOT });
  assert.equal(build.status, 0, build.stderr);

  const engine = path.join(ROOT, "docs/playground-engine.js");
  assert.ok(fs.existsSync(engine));
  const script = `
import fs from "node:fs";
import vm from "node:vm";
vm.runInThisContext(fs.readFileSync(${JSON.stringify(engine)}, "utf8"), { filename: "playground-engine.js" });
const sources = {
  hello: 'print("browser hello", 2 + 2)\\n',
  page: 'import "page" as page\\npage.set_title("hi")\\n',
  game: 'import "game" as game\\nlet s = game.open(10, 10)\\n',
  bad: 'let x = 1\\nprint(y)\\n',
  relative: 'import "./other.boss" as other\\n',
  unknown: 'import "nope" as nope\\n',
  date: 'import "date" as date\\nprint(date.format(date.parse("2027-01-02"), "YY"))\\n',
};
const results = {};
for (const [key, source] of Object.entries(sources)) {
  const r = BossPlayground.compile(source);
  results[key] = {
    ok: r.ok,
    usesPage: r.usesPage || false,
    usesGame: r.usesGame || false,
    error: r.error || "",
    errorCode: r.ok ? null : r.code,
    hasRuntime: r.ok ? r.code.includes("__bossCreateRuntime") : false,
    hasStart: r.ok ? r.code.includes("__bossStart") : false,
  };
  if ((key === "hello" || key === "date") && r.ok) {
    await import("data:text/javascript;base64," + Buffer.from(r.code).toString("base64"));
    await globalThis.__bossStart();
  }
}
results.engine = typeof BossPlayground.compile === "function";
console.log(JSON.stringify(results));
`;
  const run = runNode(["--input-type=module", "-e", script], { cwd: ROOT });
  assert.equal(run.status, 0, run.stderr);
  const lines = run.stdout.trim().split("\n");
  assert.equal(lines[0], "browser hello 4");
  assert.equal(lines[1], "27");
  const info = JSON.parse(lines[lines.length - 1]);

  assert.equal(info.engine, true);
  assert.equal(info.hello.ok, true);
  assert.equal(info.hello.usesPage, false);
  assert.equal(info.hello.usesGame, false);
  assert.equal(info.hello.hasRuntime, true);
  assert.equal(info.hello.hasStart, true);

  assert.equal(info.page.ok, true);
  assert.equal(info.page.usesPage, true);
  assert.equal(info.game.ok, true);
  assert.equal(info.game.usesGame, true);
  assert.equal(info.date.ok, true);

  assert.equal(info.bad.ok, false);
  assert.equal(info.bad.errorCode, "E020");
  assert.match(info.bad.error, /^Boss error E020 in playground\.boss at line 2/);
  assert.match(info.bad.error, /What to do: /);

  assert.equal(info.relative.ok, false);
  assert.equal(info.relative.errorCode, "E060");
  assert.match(info.relative.error, /playground can run one file only/);

  assert.equal(info.unknown.ok, false);
  assert.equal(info.unknown.errorCode, "E060");
  assert.match(info.unknown.error, /I do not know the module 'nope'\./);
});

test("the playground site has the editor, examples, share link, guide, and sandbox", () => {
  const docs = path.join(ROOT, "docs");
  const html = fs.readFileSync(path.join(docs, "index.html"), "utf8");
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Boss playground<\/title>/);
  assert.match(html, /id="editor"/);
  assert.match(html, /id="run"/);
  assert.match(html, /id="share"/);
  assert.match(html, /id="examples"/);
  assert.match(html, /id="output"/);
  assert.match(html, /playground-engine\.js/);
  assert.match(html, /playground-examples\.js/);
  assert.match(html, /playground\.js/);
  assert.match(html, /<span>|>Run</);
  assert.match(html, />Share</);
  assert.match(html, /href="guide\.html"/);

  const script = fs.readFileSync(path.join(docs, "playground.js"), "utf8");
  assert.match(script, /sandbox/);
  assert.match(script, /allow-scripts/);
  assert.match(script, /BossPlayground\.compile/);
  assert.match(script, /parent\.postMessage/);
  assert.match(script, /#code=/);
  assert.match(script, /navigator\.clipboard/);
  assert.match(script, /usesPage/);
  assert.match(script, /usesGame/);

  const examples = fs.readFileSync(path.join(docs, "playground-examples.js"), "utf8");
  for (const name of ["Hello world", "Small website", "To-do page", "Catch the dot (game)", "Agent tools"]) {
    assert.match(examples, new RegExp(name.replace(/[()]/g, "\\$&")));
  }
  assert.match(examples, /Hello, world!/);
  assert.match(examples, /import \\"game\\" as game/);

  const guide = fs.readFileSync(path.join(docs, "guide.html"), "utf8");
  assert.match(guide, /<title>Boss guide<\/title>/);
  assert.match(guide, /href="playground\.css"/);
  assert.match(guide, /href="index\.html"/);
  assert.match(guide, /Lesson 15: Smaller builds/);
  assert.match(guide, /Lesson 10: Test your code/);
  assert.match(guide, /boss test tests\.boss/);
  assert.match(guide, /<pre><code class="lang-boss">/);

  const engine = fs.readFileSync(path.join(docs, "playground-engine.js"), "utf8");
  assert.match(engine, /globalThis\.BossPlayground =/);
  assert.match(engine, /compileBoss/);
  assert.doesNotMatch(engine, /node:fs["']\)/);
});
