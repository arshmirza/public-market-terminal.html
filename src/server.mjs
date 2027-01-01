import { createServer } from "node:http";
import { loadConfig } from "./config.mjs";

const json = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(body));
};

export function createApp(config = loadConfig()) {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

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
        marketData: {
          status: "not-connected",
          source: null,
          lastUpdate: null,
          stale: true
        }
      });
    }

    // There is intentionally no order-placement endpoint in this service.
    return json(res, 404, { error: "not_found" });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = loadConfig();
  const server = createApp(config);
  server.listen(config.port, "0.0.0.0", () => {
    process.stdout.write(`Market Terminal API listening on :${config.port} (paper-only)\\n`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
