import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../server.mjs";

test("serveur de publication : santé locale, méthodes bornées et absence de traversée", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "0.0.0.0", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).simulation, "client-local");
    const head = await fetch(`${base}/api/health`, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal(
      (await fetch(`${base}/api/health`, { method: "POST" })).status,
      405,
    );
    for (const url of [
      "/%2e%2e%2fpackage.json",
      "/%00",
      "/unknown-file",
      "/../package.json",
    ]) {
      const response = await fetch(base + url);
      assert.ok([403, 404].includes(response.status));
      assert.ok(!(await response.text()).includes("ai-civilization-reborn"));
    }
  } finally {
    await new Promise((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
  }
});
