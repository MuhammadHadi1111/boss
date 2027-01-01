import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, makeProject, runBoss } from "./helpers.js";

test("every Boss program in the guide runs or builds", () => {
  const guide = fs.readFileSync(path.join(ROOT, "docs/guide.md"), "utf8");
  const blocks = Array.from(guide.matchAll(/```boss\n([\s\S]*?)```/g), (match) => match[1]);
  assert.ok(blocks.length >= 9, `expected at least 9 Boss programs, found ${blocks.length}`);

  for (const [index, source] of blocks.entries()) {
    const project = makeProject({ "lesson.boss": source });
    try {
      if (/import\s+"(page|game)"\s+as\s+/.test(source)) {
        const out = project.file("lesson.html");
        const build = runBoss(["build", project.file("lesson.boss"), "--html", "--out", out]);
        assert.equal(build.status, 0, `guide program ${index + 1} did not build:\n${build.stderr}`);
        const html = fs.readFileSync(out, "utf8");
        assert.match(html, /^<!doctype html>/);
        assert.match(html, /<script type="module">/);
      } else {
        const run = runBoss(["run", project.file("lesson.boss")]);
        assert.equal(run.status, 0, `guide program ${index + 1} did not run:\n${run.stderr}`);
        assert.equal(run.stderr, "", `guide program ${index + 1} wrote to stderr`);
        if (source.includes('tool "count_words"')) {
          const tools = runBoss(["tools", project.file("lesson.boss")]);
          assert.equal(tools.status, 0, tools.stderr);
          assert.deepEqual(
            JSON.parse(tools.stdout).tools.map((tool) => tool.name),
            ["count_words"],
          );
          const call = runBoss([
            "call",
            project.file("lesson.boss"),
            "count_words",
            '{"sentence": "Boss is easy to read"}',
          ]);
          assert.equal(call.status, 0, call.stderr);
          assert.deepEqual(JSON.parse(call.stdout), { ok: true, result: 5 });
        }
      }
    } finally {
      project.cleanup();
    }
  }
});
