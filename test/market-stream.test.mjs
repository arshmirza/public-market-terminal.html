import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createMarketStream } from "../src/market-data/stream.mjs";

class FakeUpstream extends EventEmitter {
  static instances = [];
  constructor(url) {
    super();
    this.url=url;
    this.readyState=0;
    FakeUpstream.instances.push(this);
    queueMicrotask(()=>{this.readyState=1;this.emit("open");});
  }
  close() { if(this.readyState===3)return;this.readyState=3;this.emit("close"); }
  message(value) { this.emit("message",Buffer.from(JSON.stringify(value))); }
}
class FakeClient extends EventEmitter {
  constructor(){super();this.readyState=1;this.messages=[];}
  send(value){this.messages.push(JSON.parse(value));}
  close(){this.readyState=3;this.emit("close");}
}

test("subscribes to Binance kline and bookTicker streams and forwards normalized events", async () => {
  FakeUpstream.instances=[];
  const stream=createMarketStream({WebSocketImpl:FakeUpstream,logger:{warn(){}}});
  const wss=new EventEmitter();
  stream.attach(wss);
  const client=new FakeClient();
  wss.emit("connection",client);
  client.emit("message",Buffer.from(JSON.stringify({type:"subscribe",symbol:"BTCUSDT",interval:"1m"})));
  await new Promise(resolve=>setImmediate(resolve));
  const upstream=FakeUpstream.instances[0];
  assert.match(upstream.url,/btcusdt@kline_1m/);
  assert.match(upstream.url,/btcusdt@bookTicker/);
  upstream.message({stream:"btcusdt@kline_1m",data:{e:"kline",s:"BTCUSDT",k:{i:"1m",t:1_700_000_000_000,o:"10",h:"12",l:"9",c:"11",v:"50",x:false}}});
  upstream.message({stream:"btcusdt@bookTicker",data:{e:"bookTicker",s:"BTCUSDT",b:"10.9",B:"3",a:"11",A:"4"}});
  const candles=client.messages.filter(x=>x.type==="candle");
  const tickers=client.messages.filter(x=>x.type==="ticker");
  assert.equal(candles.length,1);
  assert.equal(candles[0].candle.close,11);
  assert.equal(tickers.length,1);
  assert.equal(tickers[0].spread,0.09999999999999964);
  stream.close();
});

test("rejects invalid WebSocket subscription without opening an upstream socket", async () => {
  FakeUpstream.instances=[];
  const stream=createMarketStream({WebSocketImpl:FakeUpstream,logger:{warn(){}}});
  const wss=new EventEmitter();
  stream.attach(wss);
  const client=new FakeClient();
  wss.emit("connection",client);
  client.emit("message",Buffer.from(JSON.stringify({type:"subscribe",symbol:"BTC/USDT",interval:"1m"})));
  assert.equal(FakeUpstream.instances.length,0);
  assert.ok(client.messages.some(x=>x.type==="error" && x.error==="invalid_subscription"));
  stream.close();
});
