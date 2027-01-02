import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BOSS = path.join(ROOT, "boss");

export function runBoss(args, options = {}) {
  return spawnSync(process.execPath, [BOSS, ...args], {
    cwd: options.cwd || ROOT,
    input: options.input || "",
    encoding: "utf8",
    timeout: options.timeout || 20000,
    env: { ...process.env, NO_COLOR: "1" },
  });
}

export function runNode(args, options = {}) {
  return spawnSync(process.execPath, args, {
    cwd: options.cwd || ROOT,
    input: options.input || "",
    encoding: "utf8",
    timeout: options.timeout || 20000,
  });
}

export function runBossAsync(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BOSS, ...args], {
      cwd: options.cwd || ROOT,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Boss command timed out."));
    }, options.timeout || 20000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
    if (options.input) child.stdin.write(options.input);
    child.stdin.end();
  });
}

export function makeProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boss-test-"));
  for (const [name, source] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }
  return {
    dir,
    file(name) {
      return path.join(dir, name);
    },
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function runSource(source, options = {}) {
  const project = makeProject({ [options.name || "test.boss"]: source });
  try {
    const result = runBoss(["run", project.file(options.name || "test.boss")], {
      cwd: options.cwd || ROOT,
      input: options.input || "",
    });
    return result;
  } finally {
    project.cleanup();
  }
}

export function expectBossError(assert, result, patterns) {
  assert.equal(result.status, 1, `expected exit 1, got ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  assert.match(result.stderr, /^Boss error E\d{3} in /);
  assert.match(result.stderr, /What to do: /);
  assert.equal(
    (result.stderr.match(/Boss error E\d{3} in /g) || []).length,
    1,
    `expected exactly one error\n${result.stderr}`,
  );
  for (const pattern of patterns) {
    assert.match(result.stderr, pattern);
  }
}
