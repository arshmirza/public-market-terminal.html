const truthy = new Set(["1", "true", "yes", "on"]);

export function loadConfig(env = process.env) {
  // Live execution is deliberately not configurable on. Fail closed if an
  // operator accidentally sets a truthy value in the environment.
  if (truthy.has(String(env.LIVE_ORDER_EXECUTION ?? "false").trim().toLowerCase())) {
    throw new Error("LIVE_ORDER_EXECUTION must remain false; live orders are not supported.");
  }

  const port = Number.parseInt(env.PORT ?? "8787", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const marketDataMode = env.MARKET_DATA_MODE ?? "exchange-only";
  if (!["exchange-only", "demo"].includes(marketDataMode)) {
    throw new Error("MARKET_DATA_MODE must be exchange-only or demo.");
  }

  return Object.freeze({
    port,
    liveOrderExecution: false,
    marketDataMode
  });
}
