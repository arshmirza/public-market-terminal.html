import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.mjs";

async function withServer(app, run) {
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  const { port } = app.address();
  try { await run(`http://127.0.0.1:${port}`); }
  finally {
    await new Promise((resolve, reject) => app.close(error => error ? reject(error) : resolve()));
  }
}

test("health and system status expose paper-only state without claiming live data", async () => {
  const server = createApp({ marketDataMode: "exchange-only" });
  await withServer(server, async base => {
    const health = await fetch(base + "/health");
    assert.equal(health.status, 200);
    assert.equal((await health.json()).liveOrderExecution, false);

    const status = await fetch(base + "/api/v1/system/status");
    const body = await status.json();
    assert.equal(body.tradingMode, "paper-only");
    assert.equal(body.liveOrderExecution, false);
    assert.equal(body.marketData.status, "awaiting-request");
    assert.equal(body.marketData.stale, true);
  });
});

test("market endpoints return normalized provider data and quote data", async () => {
  const candlePayload = {
    symbol:"BTCUSDT", interval:"1m", source:"Binance",
    receivedAt:"2027-01-01T00:00:00.000Z", stale:false,
    candles:Array.from({length:20}, (_, i) => ({
      time:1_700_000_000+i*60, open:100, high:102, low:99, close:101, volume:10
    }))
  };
  const tickerPayload = {
    symbol:"BTCUSDT", bid:100, bidQty:2, ask:101, askQty:3,
    spread:1, source:"Binance", receivedAt:"2027-01-01T00:00:00.000Z"
  };
  const server = createApp(
    { marketDataMode:"exchange-only" },
    {
      fetchCandles: async args => ({...candlePayload, symbol:args.symbol, interval:args.interval}),
      fetchTicker: async args => ({...tickerPayload, symbol:args.symbol})
    }
  );
  await withServer(server, async base => {
    const candles = await fetch(base + "/api/v1/market/klines?symbol=BTCUSDT&interval=1m&limit=20");
    assert.equal(candles.status,200);
    const candleBody = await candles.json();
    assert.equal(candleBody.source,"Binance");
    assert.equal(candleBody.candles.length,20);

    const ticker = await fetch(base + "/api/v1/market/ticker?symbol=BTCUSDT");
    const tickerBody = await ticker.json();
    assert.equal(tickerBody.bid,100);
    assert.equal(tickerBody.ask,101);
  });
});

test("provider failure is explicit and never replaced with generated prices", async () => {
  const server = createApp(
    { marketDataMode:"exchange-only" },
    { fetchCandles: async () => { throw new Error("provider offline"); } }
  );
  await withServer(server, async base => {
    const response = await fetch(base + "/api/v1/market/klines?symbol=BTCUSDT&interval=1m");
    assert.equal(response.status,503);
    const body = await response.json();
    assert.equal(body.ok,false);
    assert.equal(body.error,"market_data_unavailable");
    assert.equal("candles" in body,false);
  });
});

test("no order execution route exists", async () => {
  const server = createApp({ marketDataMode: "exchange-only" });
  await withServer(server, async base => {
    const response = await fetch(base + "/api/v1/orders", { method:"POST" });
    assert.equal(response.status,404);
  });
});
