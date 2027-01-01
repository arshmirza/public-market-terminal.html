const BINANCE = "https://api.binance.com";
const BYBIT = "https://api.bybit.com";

const INTERVALS = new Set(["1m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "1w", "1M"]);

function validSymbol(value) {
  return typeof value === "string" && /^[A-Z0-9]{5,20}$/.test(value);
}

function number(value, field) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Invalid market field: ${field}`);
  return parsed;
}

async function getJson(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { accept: "application/json" }
    });
    if (!response.ok) throw new Error(`Provider HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeBinanceKlines(rows) {
  if (!Array.isArray(rows) || rows.length < 2) throw new Error("Binance returned insufficient candles");
  return rows.map((row, index) => {
    if (!Array.isArray(row) || row.length < 6) throw new Error("Malformed Binance candle");
    const candle = {
      time: Math.floor(number(row[0], "openTime") / 1000),
      open: number(row[1], "open"),
      high: number(row[2], "high"),
      low: number(row[3], "low"),
      close: number(row[4], "close"),
      volume: number(row[5], "volume")
    };
    if (candle.time <= 0 || candle.open <= 0 || candle.close <= 0 ||
        candle.high < Math.max(candle.open, candle.close) ||
        candle.low > Math.min(candle.open, candle.close) ||
        candle.high < candle.low || (index && candle.time <= rows[index - 1][0] / 1000)) {
      throw new Error("Invalid or unordered Binance candle");
    }
    return candle;
  });
}

function normalizeBybitKlines(rows) {
  if (!Array.isArray(rows) || rows.length < 2) throw new Error("Bybit returned insufficient candles");
  return rows.slice().reverse().map((row, index, sorted) => {
    if (!Array.isArray(row) || row.length < 6) throw new Error("Malformed Bybit candle");
    const candle = {
      time: Math.floor(number(row[0], "startTime") / 1000),
      open: number(row[1], "open"),
      high: number(row[2], "high"),
      low: number(row[3], "low"),
      close: number(row[4], "close"),
      volume: number(row[5], "volume")
    };
    if (candle.time <= 0 || candle.open <= 0 || candle.close <= 0 ||
        candle.high < Math.max(candle.open, candle.close) ||
        candle.low > Math.min(candle.open, candle.close) ||
        candle.high < candle.low || (index && candle.time <= sorted[index - 1][0] / 1000)) {
      throw new Error("Invalid or unordered Bybit candle");
    }
    return candle;
  });
}

export async function fetchCandles({ symbol, interval, limit = 90, fetchImpl = fetch, timeoutMs = 7000 }) {
  if (!validSymbol(symbol)) throw new Error("Invalid symbol");
  if (!INTERVALS.has(interval)) throw new Error("Unsupported interval");
  if (!Number.isInteger(limit) || limit < 20 || limit > 500) throw new Error("Limit must be 20-500");

  const errors = [];
  const providers = [
    {
      name: "Binance",
      run: async () => {
        const url = new URL("/api/v3/klines", BINANCE);
        url.search = new URLSearchParams({ symbol, interval, limit: String(limit) });
        return normalizeBinanceKlines(await getJson(url, fetchImpl, timeoutMs));
      }
    },
    {
      name: "Bybit",
      run: async () => {
        const map = { "1m":"1", "3m":"3", "5m":"5", "15m":"15", "30m":"30", "1h":"60", "2h":"120", "4h":"240", "6h":"360", "12h":"720", "1d":"D", "1w":"W", "1M":"M" };
        const url = new URL("/v5/market/kline", BYBIT);
        url.search = new URLSearchParams({ category:"spot", symbol, interval:map[interval], limit:String(limit) });
        const json = await getJson(url, fetchImpl, timeoutMs);
        if (json?.retCode !== 0) throw new Error(json?.retMsg || "Bybit API error");
        return normalizeBybitKlines(json?.result?.list);
      }
    }
  ];

  for (const provider of providers) {
    try {
      const candles = await provider.run();
      const now = Date.now();
      const last = candles[candles.length - 1];
      const stale = now - last.time * 1000 > Math.max(120_000, intervalMs(interval) * 2);
      return {
        symbol, interval, candles, source: provider.name,
        receivedAt: new Date(now).toISOString(),
        exchangeCandleTime: new Date(last.time * 1000).toISOString(),
        stale
      };
    } catch (error) {
      errors.push({ source: provider.name, message: error?.message || "Provider failure" });
    }
  }
  const error = new Error("All configured market data providers failed");
  error.providers = errors;
  throw error;
}

export async function fetchTicker({ symbol, fetchImpl = fetch, timeoutMs = 5000 }) {
  if (!validSymbol(symbol)) throw new Error("Invalid symbol");
  const errors = [];
  const providers = [
    {
      name: "Binance",
      run: async () => {
        const url = new URL("/api/v3/ticker/bookTicker", BINANCE);
        url.search = new URLSearchParams({ symbol });
        const row = await getJson(url, fetchImpl, timeoutMs);
        return {
          symbol, bid: number(row.bidPrice, "bidPrice"), bidQty: number(row.bidQty, "bidQty"),
          ask: number(row.askPrice, "askPrice"), askQty: number(row.askQty, "askQty")
        };
      }
    },
    {
      name: "Bybit",
      run: async () => {
        const url = new URL("/v5/market/tickers", BYBIT);
        url.search = new URLSearchParams({ category:"spot", symbol });
        const json = await getJson(url, fetchImpl, timeoutMs);
        if (json?.retCode !== 0 || !json?.result?.list?.length) throw new Error(json?.retMsg || "Bybit ticker unavailable");
        const row = json.result.list[0];
        return {
          symbol, bid: number(row.bid1Price, "bid1Price"), bidQty: number(row.bid1Size, "bid1Size"),
          ask: number(row.ask1Price, "ask1Price"), askQty: number(row.ask1Size, "ask1Size")
        };
      }
    }
  ];
  for (const provider of providers) {
    try {
      const data = await provider.run();
      if (!(data.bid > 0 && data.ask > 0 && data.ask >= data.bid)) throw new Error("Invalid bid/ask spread");
      return { ...data, source:provider.name, receivedAt:new Date().toISOString(), spread:data.ask-data.bid };
    } catch (error) {
      errors.push({ source:provider.name, message:error?.message || "Provider failure" });
    }
  }
  const error = new Error("All configured ticker providers failed");
  error.providers = errors;
  throw error;
}

function intervalMs(interval) {
  const match = /^(\\d+)([mhdwM])$/.exec(interval);
  if (!match) return 60_000;
  const n = Number(match[1]);
  return n * ({ m:60_000, h:3_600_000, d:86_400_000, w:604_800_000, M:2_592_000_000 }[match[2]]);
}

export const marketValidation = Object.freeze({ validSymbol, normalizeBinanceKlines, normalizeBybitKlines });
