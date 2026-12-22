// Starts the checker the way GitHub Actions does (node src/checker/run.mjs). 22 Dec: a const below main() crashed every run for
// 20 minutes while the other tests, which only import runChecker, passed. No keys, so it stops before any network call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("run script: starts, reports the missing key and saves its health, with no crash", () => {
  const root = mkdtempSync(join(tmpdir(), "checker-")), data = join(root, "data-branch");
  const git = (...a) => execFileSync("git", a, { stdio: "pipe" });
  try {
    git("init", "-q", "--bare", "-b", "data", join(root, "origin.git"));
    git("clone", "-q", join(root, "origin.git"), data);
    git("-C", data, "checkout", "-q", "-B", "data");
    const env = { PATH: process.env.PATH, HOME: root, DATA_DIR: data, CACHE_DIR: join(root, "cache"), MODE: "run", FORCE: "true",
      GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("../src/checker/run.mjs", import.meta.url))], { env, encoding: "utf8", timeout: 30000 });
    assert.doesNotMatch(r.stderr, /ReferenceError|TypeError|SyntaxError/);
    assert.ok(existsSync(join(data, "data/state.json")), "state saved: " + r.stderr.slice(0, 400));
    assert.match(JSON.parse(readFileSync(join(data, "data/state.json"), "utf8")).health.lastError, /XAI_API_KEY/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
