// Build the browser playground files in docs/.
// Run with: node scripts/build-playground.js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(ROOT, "docs");

function readSrc(name) {
  return fs.readFileSync(path.join(ROOT, "src", name), "utf8");
}

function stripModuleSyntax(code) {
  let out = code.replace(/^import\s[\s\S]*?;\s*$/gm, "");
  out = out.replace(/^export\s*\{[^}]*\};?\s*$/gm, "");
  out = out.replace(/^export\s+/gm, "");
  return out;
}

function buildEngine() {
  const files = [
    "errors.js",
    "reader.js",
    "parser.js",
    "stdlib.js",
    "checker.js",
    "emitter.js",
    "browser-compiler.js",
    "runtime.js",
  ];
  const parts = [];
  for (const name of files) {
    parts.push(`// ---- ${name} ----`);
    if (name === "runtime.js") {
      parts.push(`const __BOSS_RUNTIME_SOURCE = ${JSON.stringify(readSrc(name))};`);
    } else {
      parts.push(stripModuleSyntax(readSrc(name)).trim());
    }
  }
  const engine = `// Built by scripts/build-playground.js. Do not edit by hand.
(function () {
  "use strict";
${parts.join("\n\n")}

  function compileBoss(source, options) {
    return compileSource(
      String(source),
      Object.assign({ runtimeSource: __BOSS_RUNTIME_SOURCE }, options || {}),
    );
  }

  globalThis.BossPlayground = {
    compile: compileBoss,
    version: "1.0.0",
  };
})();
`;
  fs.writeFileSync(path.join(docsDir, "playground-engine.js"), engine, "utf8");
  return engine.length;
}

function buildExamples() {
  const list = [
    ["hello.boss", "Hello world"],
    ["website.boss", "Small website"],
    ["todo.boss", "To-do page"],
    ["game.boss", "Catch the dot (game)"],
    ["agent.boss", "Agent tools"],
    ["calculator.boss", "Calculator (asks for input)"],
  ];
  const examples = [];
  for (const [file, label] of list) {
    const full = path.join(ROOT, "examples", file);
    if (!fs.existsSync(full)) continue;
    examples.push({
      id: file.replace(/\.boss$/, ""),
      label,
      source: fs.readFileSync(full, "utf8"),
    });
  }
  const content = `// Built by scripts/build-playground.js. Do not edit by hand.\nglobalThis.BOSS_EXAMPLES = ${JSON.stringify(examples, null, 2)};\n`;
  fs.writeFileSync(path.join(docsDir, "playground-examples.js"), content, "utf8");
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineMarkdown(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return out;
}

export function markdownToHtml(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  const html = [];
  let i = 0;
  let paragraph = [];
  let listKind = null;
  const flushParagraph = () => {
    if (paragraph.length > 0) {
      html.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listKind) {
      html.push(listKind === "ul" ? "</ul>" : "</ol>");
      listKind = null;
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      flushParagraph();
      closeList();
      const lang = line.slice(3).trim();
      i += 1;
      const code = [];
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      html.push(
        `<pre><code${lang ? ` class="lang-${escapeHtml(lang)}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    const bullet = /^-\s+(.*)$/.exec(line);
    if (bullet) {
      flushParagraph();
      if (listKind !== "ul") {
        closeList();
        listKind = "ul";
        html.push("<ul>");
      }
      html.push(`<li>${inlineMarkdown(bullet[1])}</li>`);
      i += 1;
      continue;
    }
    const numbered = /^\d+\.\s+(.*)$/.exec(line);
    if (numbered) {
      flushParagraph();
      if (listKind !== "ol") {
        closeList();
        listKind = "ol";
        html.push("<ol>");
      }
      html.push(`<li>${inlineMarkdown(numbered[1])}</li>`);
      i += 1;
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      closeList();
      i += 1;
      continue;
    }
    paragraph.push(line.trim());
    i += 1;
  }
  flushParagraph();
  closeList();
  return html.join("\n");
}

function buildGuide() {
  const markdown = fs.readFileSync(path.join(docsDir, "guide.md"), "utf8");
  const body = markdownToHtml(markdown);
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boss guide</title>
<link rel="stylesheet" href="playground.css">
</head>
<body class="guide-page">
<header class="top">
  <a class="brand" href="index.html">Boss</a>
  <nav>
    <a href="index.html">Playground</a>
    <a href="guide.html">Guide</a>
  </nav>
</header>
<main class="guide">
${body}
</main>
</body>
</html>
`;
  fs.writeFileSync(path.join(docsDir, "guide.html"), page, "utf8");
}

const size = buildEngine();
buildExamples();
buildGuide();
console.log(`Built docs/playground-engine.js (${size} bytes), examples, and guide.html`);
