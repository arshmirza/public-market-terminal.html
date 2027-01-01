import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadConfig } from "./config.mjs";
import { fetchCandles, fetchTicker } from "./market-data/exchanges.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(ROOT, "..");

const json = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Content-Type"
  });
  res.end(JSON.stringify(body));
};

const html = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff"
  });
  res.end(body);
};

export function createApp(config = loadConfig(), dependencies = {}) {
  const getCandles = dependencies.fetchCandles ?? fetchCandles;
  const getTicker = dependencies.fetchTicker ?? fetchTicker;
  const marketHealth = {
    status: "awaiting-request",
    source: null,
    lastUpdate: null,
    stale: true,
    lastError: null
  };

  return createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "Content-Type"
      });
      return res.end();
    }

    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/Index")) {
      try {
        const page = await readFile(join(PROJECT_ROOT, "Index"), "utf8");
        return html(res, 200, page);
      } catch {
        return json(res, 404, { error: "frontend_not_found" });
      }
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return json(res, 200, {
        ok: true,
        service: "market-terminal",
        liveOrderExecution: false
      });
    }

    if (req.method === "GET" && url.pathname === "/api/v1/system/status") {
      return json(res, 200, {
        service: "market-terminal",
        mode: config.marketDataMode,
        tradingMode: "paper-only",
        liveOrderExecution: false,
        marketData: { ...marketHealth }
      });
    }

    if (req.method === "GET" && url.pathname === "/api/v1/market/klines") {
      try {
        const result = await getCandles({
          symbol: url.searchParams.get("symbol") ?? "",
          interval: url.searchParams.get("interval") ?? "15m",
          limit: Number(url.searchParams.get("limit") ?? 90)
        });
        marketHealth.status = result.stale ? "stale" : "connected";
        marketHealth.source = result.source ?? null;
        marketHealth.lastUpdate = result.receivedAt ?? new Date().toISOString();
        marketHealth.stale = Boolean(result.stale);
        marketHealth.lastError = null;
        return json(res, 200, { ok:true, ...result });
      } catch (error) {
        marketHealth.status = "unavailable";
        marketHealth.stale = true;
        marketHealth.lastError = "provider_unavailable";
        return json(res, 503, {
          ok:false,
          error:"market_data_unavailable",
          message:"No valid market data provider is currently available.",
          providers:error?.providers ?? []
        });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/v1/market/ticker") {
      try {
        const result = await getTicker({ symbol:url.searchParams.get("symbol") ?? "" });
        return json(res, 200, { ok:true, ...result });
      } catch (error) {
        return json(res, 503, {
          ok:false,
          error:"ticker_unavailable",
          message:"No valid ticker provider is currently available.",
          providers:error?.providers ?? []
        });
      }
    }

    // There is intentionally no order-placement endpoint in this service.
    return json(res, 404, { error: "not_found" });
  });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const config = loadConfig();
  const server = createApp(config);
  server.listen(config.port, "0.0.0.0", () => {
    process.stdout.write(`Market Terminal API listening on :${config.port} (paper-only)\\n`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
