/* 本機測試用的「假牽線伺服器」（跟 PeerJS 公用伺服器說一樣的話），只在自己電腦測試時用。
   用法：node tools/sigserver.js   （聽 9001 port） */
const http = require("http"), crypto = require("crypto");
const peers = new Map();
const frame = s => { const b = Buffer.from(s); const n = b.length;
  const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })();
  return Buffer.concat([h, b]); };
const srv = http.createServer((q, r) => { r.writeHead(404); r.end(); });
srv.on("upgrade", (req, sock) => {
  const u = new URL(req.url, "http://x"), id = u.searchParams.get("id");
  const acc = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
  const send = o => { try{ sock.write(frame(JSON.stringify(o))); }catch(e){} };
  if(peers.has(id)){ send({ type: "ID-TAKEN" }); sock.end(); return; }
  peers.set(id, send); send({ type: "OPEN" });
  let buf = Buffer.alloc(0);
  sock.on("data", d => { buf = Buffer.concat([buf, d]);
    for(;;){ if(buf.length < 2) return; const op = buf[0] & 15; let n = buf[1] & 127, o = 2;
      if(n === 126){ n = buf.readUInt16BE(2); o = 4; } else if(n === 127){ n = Number(buf.readBigUInt64BE(2)); o = 10; }
      const m = buf.slice(o, o + 4); o += 4; if(buf.length < o + n) return;
      const p = Buffer.from(buf.slice(o, o + n)); for(let i = 0; i < n; i++) p[i] ^= m[i % 4]; buf = buf.slice(o + n);
      if(op === 8){ sock.end(); return; }
      if(op !== 1) continue;
      let msg; try{ msg = JSON.parse(p.toString()); }catch(e){ continue; }
      if(msg.type === "HEARTBEAT") continue;
      const dst = peers.get(msg.dst);
      if(dst) dst({ type: msg.type, src: id, payload: msg.payload });
      else if(msg.type === "OFFER") setTimeout(() => send({ type: "EXPIRE", src: msg.dst }), 1500);
    } });
  const bye = () => { if(peers.get(id) === send) peers.delete(id); };
  sock.on("close", bye); sock.on("error", bye);
});
srv.listen(9001, () => console.log("sig on 9001"));
