(function () {
  "use strict";

  const editor = document.getElementById("editor");
  const runButton = document.getElementById("run");
  const shareButton = document.getElementById("share");
  const examplesSelect = document.getElementById("examples");
  const output = document.getElementById("output");
  const statusLine = document.getElementById("status");
  const frameWrap = document.getElementById("frame-wrap");
  const frameLabel = document.getElementById("frame-label");
  const examples = Array.isArray(globalThis.BOSS_EXAMPLES) ? globalThis.BOSS_EXAMPLES : [];

  let activeFrame = null;

  for (const example of examples) {
    const option = document.createElement("option");
    option.value = example.id;
    option.textContent = example.label;
    examplesSelect.appendChild(option);
  }

  function encodeCode(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodeCode(text) {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function setStatus(text, bad) {
    statusLine.textContent = text;
    statusLine.className = bad ? "bad" : "";
  }

  function clearOutput() {
    output.textContent = "";
  }

  function addOutput(text) {
    output.textContent += (output.textContent ? "\n" : "") + String(text);
    output.scrollTop = output.scrollHeight;
  }

  function readHashCode() {
    const hash = location.hash || "";
    if (!hash.startsWith("#code=")) return null;
    try {
      return decodeCode(hash.slice("#code=".length));
    } catch (_err) {
      return null;
    }
  }

  function loadExample(id) {
    const example = examples.find((item) => item.id === id);
    if (example) {
      editor.value = example.source;
      clearOutput();
      setStatus("", false);
    }
  }

  function escapeForScript(code) {
    return code.replace(/<\/script/gi, "<\\/script");
  }

  function buildIframeDoc(code, usesGame) {
    const bodyStyle = usesGame
      ? "<style>html,body{margin:0;padding:0}</style>"
      : "<style>html,body{margin:0}body{padding:12px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.5}</style>";
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${bodyStyle}
</head>
<body>
<script type="module">
const __send = (type, data) => {
  try {
    parent.postMessage(Object.assign({ source: "boss-play", type }, data || {}), "*");
  } catch (_err) {}
};
window.__bossWrite = (line) => __send("out", { text: String(line) });
window.addEventListener("error", (event) => {
  __send("error", { text: String((event && event.message) || "Something went wrong.") });
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event && event.reason;
  __send("error", {
    text: String((reason && (reason.bossText || reason.message)) || reason || "Something went wrong."),
  });
});
try {
${escapeForScript(code)}
await __bossStart();
__send("done", {});
} catch (err) {
  __send("error", {
    text: String((err && (err.bossText || err.message)) || err || "Something went wrong."),
  });
}
</script>
</body>
</html>`;
  }

  function runCode() {
    clearOutput();
    setStatus("Running...", false);
    const source = editor.value;
    const compiled = globalThis.BossPlayground.compile(source, { fileName: "playground.boss" });
    if (!compiled.ok) {
      addOutput(compiled.error);
      setStatus("Stopped with an error.", true);
      frameWrap.hidden = true;
      activeFrame = null;
      return;
    }
    const showFrame = compiled.usesPage || compiled.usesGame;
    const iframe = document.createElement("iframe");
    iframe.title = "Boss program output";
    iframe.setAttribute("sandbox", "allow-scripts allow-modals");
    activeFrame = iframe;
    iframe.srcdoc = buildIframeDoc(compiled.code, compiled.usesGame);
    frameWrap.replaceChildren();
    if (showFrame) {
      const label = document.createElement("div");
      label.className = "frame-label";
      label.textContent = compiled.usesGame ? "Your game" : "Your page";
      frameWrap.appendChild(label);
      frameWrap.appendChild(iframe);
      frameWrap.hidden = false;
      frameWrap.classList.remove("hidden-frame");
    } else {
      frameWrap.appendChild(iframe);
      frameWrap.hidden = false;
      frameWrap.classList.add("hidden-frame");
    }
    iframe.addEventListener("load", () => {
      if (compiled.usesGame) {
        setTimeout(() => {
          try {
            iframe.focus();
            iframe.contentWindow.focus();
          } catch (_err) {
            // Focus is a nice extra; the game still works after a click.
          }
        }, 60);
      }
    });
  }

  window.addEventListener("message", (event) => {
    if (!activeFrame || event.source !== activeFrame.contentWindow) return;
    const data = event.data;
    if (!data || data.source !== "boss-play") return;
    if (data.type === "out") {
      addOutput(data.text);
    } else if (data.type === "error") {
      addOutput(data.text);
      setStatus("Stopped with an error.", true);
    } else if (data.type === "done") {
      setStatus("Done.", false);
    }
  });

  runButton.addEventListener("click", runCode);

  shareButton.addEventListener("click", () => {
    const encoded = encodeCode(editor.value);
    const link = `${location.origin}${location.pathname}#code=${encoded}`;
    location.hash = `code=${encoded}`;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(link).then(
        () => setStatus("Link copied. Share it with a friend.", false),
        () => setStatus("The link is in the address bar.", false),
      );
    } else {
      setStatus("The link is in the address bar.", false);
    }
  });

  examplesSelect.addEventListener("change", () => {
    if (examplesSelect.value) loadExample(examplesSelect.value);
    examplesSelect.value = "";
  });

  editor.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runCode();
    }
  });

  const shared = readHashCode();
  if (shared !== null) {
    editor.value = shared;
  } else if (examples.length > 0) {
    editor.value = examples[0].source;
  }
})();
