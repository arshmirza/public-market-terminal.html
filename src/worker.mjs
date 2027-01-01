const BINANCE = "https://api.binance.com";
const BYBIT = "https://api.bybit.com";
const intervals = new Set(["1m","5m","15m","30m","1h","2h","4h","6h","12h","1d","1w","1M"]);
const json = (body, status=200) => new Response(JSON.stringify(body), {status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":"*","x-content-type-options":"nosniff"}});
const validSymbol = value => typeof value === "string" && /^[A-Z0-9]{5,20}$/.test(value);
async function getJson(url, ms=7000) {
  const response = await fetch(url, {headers:{accept:"application/json"},signal:AbortSignal.timeout(ms)});
  if (!response.ok) throw new Error("Provider HTTP " + response.status);
  return response.json();
}
function n(v) { const x=Number(v); if(!Number.isFinite(x)||x<0) throw new Error("Invalid market value"); return x; }
function candle(row, timeIndex=0) {
  const c={time:Math.floor(n(row[timeIndex])/1000),open:n(row[1]),high:n(row[2]),low:n(row[3]),close:n(row[4]),volume:n(row[5])};
  if(c.time<=0||c.open<=0||c.close<=0||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||c.high<c.low) throw new Error("Invalid candle");
  return c;
}
async function candles(symbol, interval, limit) {
  const errors=[];
  try {
    const u=new URL("/api/v3/klines",BINANCE); u.search=new URLSearchParams({symbol,interval,limit:String(limit)});
    const rows=await getJson(u); if(!Array.isArray(rows)||rows.length<20) throw new Error("Insufficient candles");
    const data=rows.map(r=>candle(r)); const last=data.at(-1);
    const ms=({"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"6h":21600000,"12h":43200000,"1d":86400000,"1w":604800000,"1M":2592000000})[interval];
    return {symbol,interval,candles:data,source:"Binance",receivedAt:new Date().toISOString(),exchangeCandleTime:new Date(last.time*1000).toISOString(),stale:Date.now()-last.time*1000>Math.max(120000,ms*2)};
  } catch(e) { errors.push({source:"Binance",message:e.message}); }
  try {
    const map={"1m":"1","5m":"5","15m":"15","30m":"30","1h":"60","2h":"120","4h":"240","6h":"360","12h":"720","1d":"D","1w":"W","1M":"M"};
    const u=new URL("/v5/market/kline",BYBIT); u.search=new URLSearchParams({category:"spot",symbol,interval:map[interval],limit:String(limit)});
    const r=await getJson(u); if(r.retCode!==0||!Array.isArray(r.result?.list)) throw new Error(r.retMsg||"Bybit error");
    const data=r.result.list.slice().reverse().map(x=>candle(x)); if(data.length<20) throw new Error("Insufficient candles");
    const last=data.at(-1); return {symbol,interval,candles:data,source:"Bybit",receivedAt:new Date().toISOString(),exchangeCandleTime:new Date(last.time*1000).toISOString(),stale:Date.now()-last.time*1000>Math.max(120000,({"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"6h":21600000,"12h":43200000,"1d":86400000,"1w":604800000,"1M":2592000000})[interval]*2)};
  } catch(e) { errors.push({source:"Bybit",message:e.message}); }
  const error=new Error("Market providers unavailable"); error.providers=errors; throw error;
}
async function ticker(symbol) {
  const errors=[];
  try {
    const u=new URL("/api/v3/ticker/bookTicker",BINANCE); u.search=new URLSearchParams({symbol});
    const r=await getJson(u); const bid=n(r.bidPrice),ask=n(r.askPrice);
    if(!(bid>0&&ask>=bid)) throw new Error("Invalid bid/ask");
    return {symbol,bid,bidQty:n(r.bidQty),ask,askQty:n(r.askQty),source:"Binance",receivedAt:new Date().toISOString(),spread:ask-bid};
  } catch(e) { errors.push({source:"Binance",message:e.message}); }
  try {
    const u=new URL("/v5/market/tickers",BYBIT); u.search=new URLSearchParams({category:"spot",symbol});
    const r=await getJson(u); const row=r.result?.list?.[0]; if(r.retCode!==0||!row) throw new Error(r.retMsg||"Ticker unavailable");
    const bid=n(row.bid1Price),ask=n(row.ask1Price); if(!(bid>0&&ask>=bid)) throw new Error("Invalid bid/ask");
    return {symbol,bid,bidQty:n(row.bid1Size),ask,askQty:n(row.ask1Size),source:"Bybit",receivedAt:new Date().toISOString(),spread:ask-bid};
  } catch(e) { errors.push({source:"Bybit",message:e.message}); }
  const error=new Error("Ticker providers unavailable"); error.providers=errors; throw error;
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"Content-Type"}});
    if(request.method==="GET"&&url.pathname==="/health") return json({ok:true,service:"market-terminal-cloudflare",tradingMode:"paper-only",liveOrderExecution:false});
    if(request.method==="GET"&&url.pathname==="/api/v1/system/status") return json({service:"market-terminal-cloudflare",mode:"exchange-only",tradingMode:"paper-only",liveOrderExecution:false,marketData:{status:"request-driven",source:"Binance with Bybit REST fallback",stale:null},stream:{mode:"browser-to-binance-websocket",proxy:false}});
    if(request.method==="GET"&&url.pathname==="/api/v1/market/klines") {
      const symbol=url.searchParams.get("symbol")||"",interval=url.searchParams.get("interval")||"15m",limit=Number(url.searchParams.get("limit")||90);
      if(!validSymbol(symbol)||!intervals.has(interval)||!Number.isInteger(limit)||limit<20||limit>500) return json({ok:false,error:"invalid_market_request"},400);
      try { return json({ok:true,...await candles(symbol,interval,limit)}); }
      catch(e) { return json({ok:false,error:"market_data_unavailable",message:"No valid live market provider is available.",providers:e.providers||[]},503); }
    }
    if(request.method==="GET"&&url.pathname==="/api/v1/market/ticker") {
      const symbol=url.searchParams.get("symbol")||""; if(!validSymbol(symbol)) return json({ok:false,error:"invalid_symbol"},400);
      try { return json({ok:true,...await ticker(symbol)}); }
      catch(e) { return json({ok:false,error:"ticker_unavailable",message:"No valid live ticker provider is available.",providers:e.providers||[]},503); }
    }
    // Serve the bundled dashboard for any request not handled by the API.
    // The static asset binding is configured in wrangler.jsonc.
    if (env.ASSETS) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) {
        const headers = new Headers(asset.headers);
        headers.set("cache-control", "no-store, no-cache, must-revalidate, max-age=0");
        headers.set("pragma", "no-cache");
        return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
      }
    }
    return json({error:"not_found"},404);
  }
};