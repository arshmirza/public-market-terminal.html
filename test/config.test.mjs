import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.mjs";

test("defaults to paper-only and exchange-only mode", () => {
  const config = loadConfig({});
  assert.equal(config.liveOrderExecution, false);
  assert.equal(config.marketDataMode, "exchange-only");
  assert.equal(config.port, 8787);
});

test("rejects any attempt to enable live order execution", () => {
  for (const value of ["true", "1", "yes", "on"]) {
    assert.throws(
      () => loadConfig({ LIVE_ORDER_EXECUTION: value }),
      /must remain false/
    );
  }
});

test("rejects invalid port and market data mode", () => {
  assert.throws(() => loadConfig({ PORT: "70000" }), /PORT/);
  assert.throws(() => loadConfig({ MARKET_DATA_MODE: "fake-live" }), /MARKET_DATA_MODE/);
});
