# Market Terminal — Repository Audit & Delivery Plan

**Audit date:** 2027-01-01  
**Audited branch:** `main`  
**Working branch:** `market-terminal/phase-1-audit`  
**Scope:** Complete repository tree and the two tracked files currently present.

## 1. Verified repository baseline

- Public repository: `arshmirza/public-market-terminal.html`
- Default branch: `main`
- Repository tree: only `Index` (62,493 bytes) and `README.md` (57 bytes); no backend, package manifest, test suite, database schema, worker, deployment workflow, or environment template is present.
- `Index` is a single Persian RTL HTML page using Tailwind via CDN, custom CSS, and inline JavaScript. It contains the responsive dashboard, a custom Canvas candlestick renderer, a hard-coded ten-asset list, and indicator calculations.
- No persistent storage is used by the current page. No WebSocket client exists. No order execution or paper-account persistence exists.

## 2. Existing functionality

- Ten fixed symbols: BTC, ETH, SOL, BNB, XRP, ADA, DOGE, AVAX, LINK, TON.
- Timeframes: 1m, 5m, 15m, 1h, 4h, 1d.
- REST candle retrieval attempts for Binance, Bybit, Coinbase, and Kraken, with sequential fallback in automatic mode.
- Current indicator calculations: EMA(9/21), RSI(14), VWAP, ATR(14), MACD histogram, and a simple rolling support/resistance range.
- Responsive Canvas candlestick chart with EMA/VWAP overlays and pointer tooltip.
- Heuristic directional percentages and ATR-derived target prices.

## 3. Confirmed gaps and correctness risks

1. **Simulation is presented too much like live data.** On startup, simulated candles are rendered before the first exchange response. On failed exchange requests, simulation is generated and the UI status is set to a simulation label, but the one-second refresh loop can continue showing evolving simulated prices. This must never be represented as exchange data.
2. **The refresh loop is polling, not streaming.** It fetches historical candles every second; no WebSocket market stream, bid/ask, order book, trades, OI, funding, liquidations, or derivatives endpoints exist.
3. **Static and incomplete market coverage.** Ten assets are hard-coded; there is no exchange instrument discovery or watchlist persistence. Bybit is queried with `category=spot` only. The current code does not implement futures/perpetual market data.
4. **Indicator/forecast limitations.** Only a small indicator subset exists. Direction percentages are a hand-weighted heuristic, not statistically calibrated probabilities. ATR targets are illustrative formulas, not backtested targets. No signal snapshots or outcomes are persisted.
5. **No application backend or database.** Consequently there is no server-side execution gate, durable paper ledger, account recovery, audit trail, authentication, scheduled jobs, or backup strategy.
6. **No automated quality controls.** No package/test configuration, linting, CI workflow, or documented deployment/runtime configuration exists.
7. **Exchange normalization needs validation.** Exchange candle APIs have different interval limits, ordering, and response semantics. The current adapter path does not expose source timestamps, staleness, or field-level validation to the UI.

## 4. Architecture decision

Preserve the existing `Index` page and its visual language. Do not replace it with a new frontend or introduce a parallel product. Add a small backend and modular services alongside it, then connect the existing UI incrementally.

Proposed baseline (to be confirmed against runtime/deployment constraints during Phase 2):
- Frontend: keep the existing HTML/CSS/JS entry point; progressively extract reusable modules without changing the established design.
- Backend: Node.js LTS with a small HTTP/WebSocket service and exchange adapters.
- Persistence: SQLite for the first durable single-instance deployment, behind a repository layer that can later support PostgreSQL if multi-instance cloud operation is required.
- Market data: REST for historical/bootstrap and WebSocket for live public market streams; source timestamps, health, staleness and provenance travel with every market snapshot.
- Trading: paper-only domain service and database ledger. Enforce `LIVE_ORDER_EXECUTION=false` on the server and make live execution unavailable in code, not merely hidden in the UI.
- Tests: Node built-in test runner (or another minimal runner selected once package/runtime baseline is established), adapter fixtures, deterministic simulation only in explicitly labelled test/demo mode.

## 5. Phased implementation plan

| Phase | Deliverable | Acceptance gate |
|---|---|---|
| 1. Repository audit | This audit, verified inventory, risks, architecture plan | No unverified feature claims |
| 2. Core infrastructure | Package/runtime, backend skeleton, config validation, persistence, health/logging | Starts locally; secrets excluded; live-order gate hard-false |
| 3. Market data | Normalized REST adapters, WebSocket streams, reconnect/fallback, stale-data flags | Real exchange data only; deterministic adapter tests |
| 4. Analysis engine | Tested indicator families, multi-timeframe snapshots, family-level scoring | Values reproducible from candle fixtures |
| 5. Trading signals | Separate short-term and position engines, invalidation/risk checks | No calibrated probability label without outcome dataset |
| 6. Paper trading | Spot and futures ledgers, fees/slippage/funding/margin/liquidation | Restart-safe accounting tests; no live order path |
| 7. Performance tracking | Immutable signals and outcome evaluation | Historical signals cannot be rewritten |
| 8. Dashboard | Extend current UI with live health, watchlist, charts and paper accounts | Responsive regression checks; clear source/stale labels |
| 9. Security & QA | Unit/integration/API/security tests and threat checks | All safety-critical tests pass |
| 10. Cloud readiness | Deployment docs, worker lifecycle, backups, monitoring | Verified deploy target and recovery drill |

## 6. Configuration and external prerequisites

No exchange API keys are required for public spot market data. Public market feeds should be used without secrets wherever possible. If a later provider feature genuinely requires credentials, use server-only environment variables and document the exact names before enabling it. Never put credentials in frontend code or commit a `.env` file.

## 7. Immediate next engineering tasks

1. Add a reproducible Node project and backend health/config foundation without altering the existing page.
2. Add explicit source/provenance/staleness handling and remove any possibility that simulated values are labelled as live.
3. Add normalized market-data contracts and tested REST adapters before adding WebSocket or derivatives streams.
4. Keep all trading operations paper-only; do not add exchange order credentials or live execution endpoints.
