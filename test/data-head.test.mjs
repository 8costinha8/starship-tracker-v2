// The app reads data at the data branch's newest commit, so a push is never followed by a 5-minute-old screen (21 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { latestSha } from "../src/app/head.mjs";

const SHA = "c7af2ea27b02123f504f764b8bd1693cb27d6958";
const res = (status, body = "", etag = null) => ({ status, ok: status >= 200 && status < 300, text: async () => body, headers: { get: (k) => (k === "ETag" ? etag : null) } });

test("app data: newest commit is read, then a 304 keeps it without a new read", async () => {
  const h = { etag: null, sha: null }, sent = [];
  const answers = [res(200, SHA + "\n", '"e1"'), res(304)];
  const f = async (url, o) => { sent.push(o.headers["If-None-Match"] || null); return answers.shift(); };
  assert.equal(await latestSha("u", f, h), SHA);
  assert.equal(await latestSha("u", f, h), SHA);
  assert.deepEqual(sent, [null, '"e1"']);
});

test("app data: a failed or odd answer gives null, so the app falls back to the branch files", async () => {
  const h = { etag: null, sha: null };
  assert.equal(await latestSha("u", async () => res(403, "rate limited"), h), null);
  assert.equal(await latestSha("u", async () => res(200, "<html>"), h), null);
  assert.equal(await latestSha("u", async () => { throw new Error("offline"); }, h), null);
});
