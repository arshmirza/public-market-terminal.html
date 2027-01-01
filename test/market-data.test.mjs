import test from "node:test";
import assert from "node:assert/strict";
import { fetchCandles, fetchTicker, marketValidation } from "../src/market-data/exchanges.mjs";

const binanceRows = Array.from({length:24}, (_, i) => {
  const t = 1_700_000_000_000 + i * 60_000;
  return [t, "100", "105", "99", "102", "12"];
});

test("normalizes valid Binance candles in chronological order", () => {
  const rows = marketValidation.normalizeBinanceKlines(binanceRows);
  assert.equal(rows.length, 24);
  assert.equal(rows[0].open, 100);
  assert.ok(rows[23].time > rows[0].time);
});

test("rejects malformed or non-monotonic candle data", () => {
  assert.throws(() => marketValidation.normalizeBinanceKlines([[1,"x","2","1","2","3"]]));
  const bad = binanceRows.map(row => row.slice());
  bad[2][0] = bad[1][0];
  assert.throws(() => marketValidation.normalizeBinanceKlines(bad));
});

test("uses Bybit fallback after Binance fails and marks source", async () => {
  const fetchImpl = async url => {
    const u = new URL(url);
    if (u.hostname === "api.binance.com") return new Response("{}", {status:503});
    const rows = Array.from({length:24}, (_, i) => [
      String(1_700_000_000_000 + (23-i)*60_000), "100", "105", "99", "102", "12"
    ]);
    return Response.json({retCode:0,result:{list:rows}});
  };
  const result = await fetchCandles({symbol:"BTCUSDT",interval:"1m",limit:24,fetchImpl});
  assert.equal(result.source, "Bybit");
  assert.equal(result.candles.length, 24);
});

test("validates ticker spread and falls back to Bybit", async () => {
  const fetchImpl = async url => {
    if (new URL(url).hostname === "api.binance.com") return Response.json({bidPrice:"0",askPrice:"0",bidQty:"1",askQty:"1"});
    return Response.json({retCode:0,result:{list:[{bid1Price:"99",ask1Price:"101",bid1Size:"2",ask1Size:"3"}]}});
  };
  const result = await fetchTicker({symbol:"BTCUSDT",fetchImpl});
  assert.equal(result.source,"Bybit");
  assert.equal(result.spread,2);
});

test("rejects invalid market query inputs", async () => {
  await assert.rejects(fetchCandles({symbol:"BTC/USDT",interval:"1m"}), /Invalid symbol/);
  await assert.rejects(fetchCandles({symbol:"BTCUSDT",interval:"99m"}), /Unsupported interval/);
});
