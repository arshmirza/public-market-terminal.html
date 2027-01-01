import { WebSocket, WebSocketServer } from "ws";

const BINANCE_WS = "wss://stream.binance.com:9443/stream";
const VALID_SYMBOL = /^[A-Z0-9]{5,20}$/;
const VALID_INTERVALS = new Set(["1m","5m","15m","30m","1h","2h","4h","6h","12h","1d","1w","1M"]);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createMarketStream({ WebSocketImpl = WebSocket, now = Date.now, logger = console } = {}) {
  let upstream = null;
  let reconnectTimer = null;
  let stopped = false;
  let generation = 0;
  let retry = 0;
  let subscription = null;
  let lastMessageAt = null;
  const clients = new Set();

  const send = (client, payload) => {
    if (client.readyState === 1) client.send(JSON.stringify(payload));
  };
  const broadcast = payload => {
    for (const client of clients) send(client, payload);
  };
  const streamNames = ({symbol, interval}) => [
    `${symbol.toLowerCase()}@kline_${interval}`,
    `${symbol.toLowerCase()}@bookTicker`
  ];
  const closeUpstream = () => {
    if (upstream) {
      const old = upstream;
      upstream = null;
      try { old.removeAllListeners(); old.close(); } catch {}
    }
  };
  const scheduleReconnect = current => {
    if (stopped || current !== generation || reconnectTimer) return;
    const delay = Math.min(30_000, 1000 * (2 ** Math.min(retry++, 5)));
    broadcast({type:"stream-status",status:"reconnecting",retryInMs:delay,source:"Binance Spot WebSocket"});
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
    reconnectTimer.unref?.();
  };
  const connect = () => {
    if (stopped || !subscription || clients.size === 0) return;
    generation += 1;
    const current = generation;
    closeUpstream();
    const streams = streamNames(subscription).join("/");
    const socket = new WebSocketImpl(`${BINANCE_WS}?streams=${streams}`);
    upstream = socket;
    socket.on("open", () => {
      if (current !== generation) return socket.close();
      retry = 0;
      broadcast({type:"stream-status",status:"connected",source:"Binance Spot WebSocket",symbol:subscription.symbol,interval:subscription.interval});
    });
    socket.on("message", raw => {
      if (current !== generation) return;
      try {
        const packet = JSON.parse(raw.toString());
        const data = packet.data ?? packet;
        lastMessageAt = now();
        if (data.e === "kline" && data.k) {
          const k = data.k;
          broadcast({type:"candle",symbol:data.s,interval:k.i,candle:{
            time:Math.floor(k.t/1000),open:Number(k.o),high:Number(k.h),low:Number(k.l),close:Number(k.c),volume:Number(k.v),closed:Boolean(k.x)
          },source:"Binance"});
        } else if (data.e === "bookTicker") {
          const bid=Number(data.b), ask=Number(data.a);
          if (bid>0 && ask>=bid) broadcast({type:"ticker",symbol:data.s,bid,ask,bidQty:Number(data.B),askQty:Number(data.A),spread:ask-bid,receivedAt:new Date(now()).toISOString(),source:"Binance"});
        }
      } catch (error) {
        logger.warn?.("Market stream message rejected:", error?.message || error);
      }
    });
    socket.on("close", () => {
      if (current !== generation) return;
      broadcast({type:"stream-status",status:"disconnected",source:"Binance Spot WebSocket"});
      scheduleReconnect(current);
    });
    socket.on("error", error => {
      logger.warn?.("Market upstream WebSocket error:", error?.message || error);
      try { socket.close(); } catch {}
    });
  };
  const setSubscription = next => {
    if (!VALID_SYMBOL.test(next?.symbol ?? "") || !VALID_INTERVALS.has(next?.interval ?? "")) return false;
    const changed = !subscription || subscription.symbol !== next.symbol || subscription.interval !== next.interval;
    subscription = {symbol:next.symbol,interval:next.interval};
    if (changed) {
      retry = 0;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      connect();
    }
    return true;
  };
  const attach = wss => {
    wss.on("connection", client => {
      clients.add(client);
      send(client,{type:"stream-status",status:upstream?.readyState===1?"connected":"connecting",source:"Binance Spot WebSocket",lastMessageAt});
      client.on("message", raw => {
        try {
          const msg=JSON.parse(raw.toString());
          if(msg.type==="subscribe" && setSubscription({symbol:String(msg.symbol??"").toUpperCase(),interval:msg.interval})) {
            send(client,{type:"subscribed",symbol:subscription.symbol,interval:subscription.interval});
          } else send(client,{type:"error",error:"invalid_subscription"});
        } catch { send(client,{type:"error",error:"invalid_message"}); }
      });
      client.on("close", () => {
        clients.delete(client);
        if(clients.size===0) {
          if(reconnectTimer) {clearTimeout(reconnectTimer);reconnectTimer=null;}
          generation += 1;
          closeUpstream();
        }
      });
    });
  };
  const close = () => {
    stopped=true;
    if(reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer=null;
    generation+=1;
    closeUpstream();
    for(const client of clients) try {client.close(1001,"server shutdown");} catch {}
    clients.clear();
  };
  return {attach,close,getStatus:()=>({connected:upstream?.readyState===1,clients:clients.size,lastMessageAt,subscription})};
}
