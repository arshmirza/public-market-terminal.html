# Market Terminal — Version 2

This branch contains the Cloudflare Workers version of the market terminal.

## Worker 1
Deploy using the default configuration:

```bash
npx wrangler deploy
```

Configuration: `wrangler.jsonc`
Worker name: `dotone-market-terminal`

## Worker 2
Deploy the same application with the second configuration:

```bash
npx wrangler deploy --config wrangler.public.jsonc
```

Configuration: `wrangler.public.jsonc`
Worker name: `public-market-terminal-html`

Both Workers serve the same frontend from `public/index.html` and use the same Worker API implementation in `src/worker.mjs`. They are separate deployments, so deploying one does not overwrite the other.

## Verify after deployment

Open each deployed Worker URL with `/health`. A healthy response should contain:

- `ok: true`
- `service: market-terminal-cloudflare`
- `tradingMode: paper-only`
- `liveOrderExecution: false`

Then open each root URL and check that the new dashboard is displayed.

Trading remains paper-only; no real orders are executed.
