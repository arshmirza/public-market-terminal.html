# Market Terminal

A responsive crypto market dashboard with a server-side public market-data gateway. The existing `Index` interface is preserved and served by the Node.js backend.

## Current implementation status

- Existing dashboard retained; generated prices are no longer used as a fallback in live mode.
- Node.js 20+ backend with `/health`, system status, market candles and best bid/ask endpoints.
- Public REST data adapters: Binance Spot with Bybit Spot fallback.
- Binance Spot WebSocket stream for live kline and best bid/ask updates, with automatic reconnect and REST bootstrap/fallback in the dashboard.
- Candle input validation, provider timeouts, source attribution and stale-data flag.
- Explicitly labelled offline simulator is available only when manually selected.
- Trading is paper-only. No live order endpoint exists; `LIVE_ORDER_EXECUTION` must remain false.
- WebSocket streaming is implemented for Binance Spot kline and bookTicker feeds; the dashboard retains REST bootstrap/recovery. A Bybit WebSocket streaming fallback, Coinbase/Kraken adapters, database persistence, analysis calibration and paper account ledger are not implemented yet.

## Run locally

Requirements: Node.js 22.9 or newer.

```bash
cp .env.example .env
npm test
npm start
```

Open `http://localhost:8787`.

The dashboard calls the same-origin API by default. If hosting the static frontend separately, set `window.MARKET_API_BASE` before the dashboard script to the public HTTPS URL of the backend. Do not place credentials in this variable.

## Deploy with Cloudflare Workers (preview branch)\n\nThe `market-terminal/cloudflare-workers-preview` branch includes a Cloudflare Worker API (`src/worker.mjs`), `wrangler.jsonc`, and a preserved dashboard copy at `public/index.html`. The Worker provides live Binance Spot REST data with Bybit REST fallback. The browser connects directly to Binance Spot WebSocket for live candles and best bid/ask; this avoids requiring a permanently running Node server or a WebSocket proxy.\n\nTo deploy, connect this GitHub repository in Cloudflare Workers & Pages, select branch `market-terminal/cloudflare-workers-preview`, and use the repository root with deploy command `npx wrangler deploy`. No exchange API keys or secrets are required. The deployed service must be checked at `/health` and the dashboard itself before it is considered live.\n\nThe existing Node backend and `Index` file are retained; the Cloudflare dashboard copy is additive. `main` is not changed.\n\n## Deploy with Render (prepared, not yet deployed)

The repository includes a Render Blueprint (`render.yaml`) for a Node web service. To publish it, sign in to Render, create a new Blueprint from this repository and select the `market-terminal/phase-1-audit` branch. Render will provision the service from the blueprint; no exchange API key is needed. The service is not deployed by this repository change alone, and `main` remains untouched.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8787` | HTTP listen port |
| `LIVE_ORDER_EXECUTION` | `false` | Startup fails if set to a truthy value |
| `MARKET_DATA_MODE` | `exchange-only` | `exchange-only` or explicitly labelled `demo` |

Public spot market data does not require exchange API keys. Do not add exchange secrets to the browser or commit a `.env` file.

## API

- `GET /health` — process health and paper-only flag.
- `GET /api/v1/system/status` — service mode and initial data-health state.
- `GET /api/v1/market/klines?symbol=BTCUSDT&interval=15m&limit=90` — normalized OHLCV candles, provider, received timestamp and staleness flag.
- `GET /api/v1/market/ticker?symbol=BTCUSDT` — best bid/ask and quantities.
- `WS /ws/market` — send `{"type":"subscribe","symbol":"BTCUSDT","interval":"1m"}` to receive `candle`, `ticker` and `stream-status` events.

The candles endpoint tries Binance Spot first and Bybit Spot second. If neither returns valid data, it responds with HTTP 503; it never substitutes generated prices.

## Important limitations

This is an incremental engineering branch, not a completed trading terminal. The dashboard consumes Binance Spot WebSocket kline and bookTicker events after a REST bootstrap. REST refresh remains a recovery path; this is not a guaranteed 24/7 feed and provider outages are surfaced rather than filled with generated values. Futures/perpetual data, funding, open interest, liquidations, persistent database storage, paper order matching, signal outcome tracking and cloud deployment remain future phases.

## Branch policy

Work is isolated on `market-terminal/phase-1-audit`. The `main` branch has not been modified.
