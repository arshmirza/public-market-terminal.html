import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.mjs";

test("health and system status expose paper-only state without claiming live data", async () => {
  const server = createApp({ marketDataMode: "exchange-only" });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).liveOrderExecution, false);

    const status = await fetch(`http://127.0.0.1:${port}/api/v1/system/status`);
    const body = await status.json();
    assert.equal(body.tradingMode, "paper-only");
    assert.equal(body.liveOrderExecution, false);
    assert.equal(body.marketData.status, "not-connected");
    assert.equal(body.marketData.stale, true);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("no order execution route exists", async () => {
  const server = createApp({ marketDataMode: "exchange-only" });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/orders`, { method: "POST" });
    assert.equal(response.status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
