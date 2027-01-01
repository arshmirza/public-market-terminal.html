# Market Terminal

A responsive crypto market dashboard with a server-side public market-data gateway. The existing `Index` interface is preserved and served by the Node.js backend.

## Current implementation status

- Existing dashboard retained; generated prices are no longer used as a fallback in live mode.
- Node.js 20+ backend with `/health`, system status, market candles and best bid/ask endpoints.
- Public REST data adapters: Binance Spot with Bybit Spot fallback.
- Candle input validation, provider timeouts, source attribution and stale-data flag.
- Explicitly labelled offline simulator is available only when manually selected.
- Trading is paper-only. No live order endpoint exists; `LIVE_ORDER_EXECUTION` must remain false.
- WebSocket streaming, Coinbase/Kraken adapters, database persistence, analysis calibration and paper account ledger are not implemented yet.

## Run locally

Requirements: Node.js 20 or newer.

```bash
cp .env.example .env
npm test
npm start
```

Open `http://localhost:8787`.

The dashboard calls the same-origin API by default. If hosting the static frontend separately, set `window.MARKET_API_BASE` before the dashboard script to the public HTTPS URL of the backend. Do not place credentials in this variable.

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

The candles endpoint tries Binance Spot first and Bybit Spot second. If neither returns valid data, it responds with HTTP 503; it never substitutes generated prices.

## Important limitations

This is an incremental engineering branch, not a completed trading terminal. REST polling is currently used by the dashboard; it is not a WebSocket feed and should not be described as 24/7 streaming. Futures/perpetual data, funding, open interest, liquidations, persistent database storage, paper order matching, signal outcome tracking and cloud deployment remain future phases.

## Branch policy

Work is isolated on `market-terminal/phase-1-audit`. The `main` branch has not been modified.
