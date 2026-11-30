/* 喵喵小小窩・兩支手機直接連線（WebRTC）。
   遊戲資料直接在兩支手機之間傳，不經過伺服器。
   只有一開始「牽線」（交換連線資訊）會用 PeerJS 的免費公用牽線伺服器（0.peerjs.com），
   連不上時（少數網路擋住直連）會改走 PeerJS 提供的免費轉接伺服器（TURN）。
   用法：
     NET.host(onEvent)        開房間，回傳房間碼
     NET.join(code, onEvent)  輸入房間碼加入
     NET.send(obj)            傳東西給對方（JSON）
     NET.leave()              離開
   onEvent(type, data)：type = "code"（房間碼）、"open"（連上了）、"msg"（收到東西）、"close"（斷線）、"error"（錯誤，data 是中文說明） */
const NET = (function(){
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  /* 本機測試用自己的假牽線伺服器（tools/sigserver.js），上線後用 PeerJS 公用的 */
  const SIG = LOCAL ? "ws://" + location.hostname + ":9001/peerjs?key=peerjs" : "wss://0.peerjs.com:443/peerjs?key=peerjs";
  const ICE = { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" }
  ] };
  const PREFIX = "meownest-";
  const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   /* 不用 I、O、0、1，比較不會看錯 */
  const rnd = n => { let s = ""; const a = new Uint32Array(n); crypto.getRandomValues(a); for(const x of a) s += ABC[x % ABC.length]; return s; };

  let ws = null, hb = 0, pc = null, dc = null, role = null, code = "", peerId = "", cb = () => {}, closed = true, joinT = 0, remote = "", cid = "";
  /* 公用伺服器只轉送「PeerJS 格式」的訊息：一定要有 type: "data" 和 connectionId（開頭 dc_），提議還要有 label、reliable、serialization */
  const wrap = (o, offer) => Object.assign(o, { type: "data", connectionId: cid }, offer ? { label: cid, reliable: true, serialization: "json" } : {});
  const pend = [];   /* 對方的連線資訊比 sdp 先到時先存著 */

  function sig(id){
    return new Promise((res, rej) => {
      let done = false;
      try{ ws = new WebSocket(SIG + "&id=" + encodeURIComponent(id) + "&token=" + rnd(10) + "&version=1.5.5"); }catch(e){ rej(new Error("net")); return; }
      ws.onmessage = ev => { let m; try{ m = JSON.parse(ev.data); }catch(e){ return; }
        if(m.type === "OPEN"){ done = true; res(); return; }
        if(m.type === "ID-TAKEN"){ if(!done){ done = true; rej(new Error("taken")); } return; }
        if(m.type === "ERROR" || m.type === "INVALID-KEY"){ if(!done){ done = true; rej(new Error("net")); } return; }
        onSig(m); };
      ws.onerror = () => { if(!done){ done = true; rej(new Error("net")); } };
      ws.onclose = () => { clearInterval(hb); if(!done){ done = true; rej(new Error("net")); } };
      clearInterval(hb); hb = setInterval(() => { try{ ws && ws.readyState === 1 && ws.send('{"type":"HEARTBEAT"}'); }catch(e){} }, 5000);
      setTimeout(() => { if(!done){ done = true; rej(new Error("net")); } }, 12000);
    });
  }
  const sigSend = (type, dst, payload) => { try{ if(ws && ws.readyState === 1) ws.send(JSON.stringify({ type, dst, payload })); }catch(e){} };

  function newPc(){
    if(pc){ try{ pc.close(); }catch(e){} }
    pending.length = 0;
    const p = pc = new RTCPeerConnection(ICE);
    p.onicecandidate = e => { if(e.candidate && remote) sigSend("CANDIDATE", remote, wrap({ candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate })); };
    p.onconnectionstatechange = () => { if(p !== pc) return; if(p.connectionState === "failed") lost(); };
    return p;
  }
  const pending = pend;
  function useDc(d){
    dc = d;
    /* 房主這邊收到的通道有時候一拿到就已經開好了，不會再有 onopen：要自己補一次（不然會一直卡在「等朋友加入」） */
    let fired = false; const opened = () => { if(d !== dc || fired) return; fired = true; clearTimeout(joinT); cb("open"); };
    d.onopen = opened; if(d.readyState === "open") setTimeout(opened, 0);
    d.onmessage = e => { if(d !== dc) return; let m; try{ m = JSON.parse(e.data); }catch(x){ return; } cb("msg", m); };
    d.onclose = () => { if(d === dc) lost(); };
  }
  function lost(){ if(closed) return; const was = dc; dc = null; if(was){ try{ was.close(); }catch(e){} } cb("close"); }

  async function onSig(m){
    const p = m.payload || {};
    if(m.type === "OFFER" && role === "host"){
      /* 房間只給兩個人：已經連著別人時不理新的（同一個人重新連線可以） */
      if(dc && dc.readyState === "open" && m.src !== remote) return;
      remote = m.src; cid = p.connectionId || cid; const c = newPc();
      c.ondatachannel = e => useDc(e.channel);
      try{ await c.setRemoteDescription(p.sdp); const a = await c.createAnswer(); await c.setLocalDescription(a); sigSend("ANSWER", remote, wrap({ sdp: sdpOf(c.localDescription) })); flush(); }catch(e){}
    } else if(m.type === "ANSWER" && role === "guest" && pc){
      try{ await pc.setRemoteDescription(p.sdp); flush(); }catch(e){}
    } else if(m.type === "CANDIDATE" && pc && m.src === remote){
      if(pc.remoteDescription) try{ await pc.addIceCandidate(p.candidate); }catch(e){} else pending.push(p.candidate);
    } else if(m.type === "EXPIRE" && role === "guest"){
      fail("找不到這個房間，房間碼對嗎？");
    }
  }
  const sdpOf = d => ({ type: d.type, sdp: d.sdp });
  async function flush(){ while(pending.length){ const c = pending.shift(); try{ await pc.addIceCandidate(c); }catch(e){} } }
  function fail(t){ clearTimeout(joinT); cb("error", t); }

  async function host(onEvent, again){
    leave(); closed = false; cb = onEvent || cb; role = "host";
    /* 重新整理網頁時想用原本的房間碼：伺服器可能還記得舊的連線，多等幾次（最多約 30 秒），還是不行才換新的碼 */
    for(let i = 0; i < 14; i++){
      code = again && i < 10 ? again : rnd(5);
      try{ await sig(PREFIX + code); cb("code", code); return code; }
      catch(e){ if(e.message !== "taken"){ fail("連不上牽線的伺服器，檢查一下網路再試一次"); return null; }
        if(again && i < 10) await new Promise(r => setTimeout(r, 3000)); }
      if(closed) return null;
    }
    fail("開房間失敗，再試一次"); return null;
  }
  async function join(c, onEvent){
    leave(); closed = false; cb = onEvent || cb; role = "guest"; code = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if(code.length !== 5){ fail("房間碼是 5 個字喔"); return; }
    remote = PREFIX + code; peerId = PREFIX + "g" + rnd(8); cid = "dc_" + rnd(10).toLowerCase();
    try{ await sig(peerId); }catch(e){ fail("連不上牽線的伺服器，檢查一下網路再試一次"); return; }
    const p = newPc(); useDc(p.createDataChannel("g", { ordered: true }));
    try{ const o = await p.createOffer(); await p.setLocalDescription(o); sigSend("OFFER", remote, wrap({ sdp: sdpOf(p.localDescription) }, true)); }catch(e){ fail("這支手機的瀏覽器不支援連線"); return; }
    clearTimeout(joinT); joinT = setTimeout(() => { if(!dc || dc.readyState !== "open") fail("連不上對方。房間碼對嗎？對方還開著房間嗎？也可以換成行動網路試試"); }, 20000);
  }
  function send(o){ try{ if(dc && dc.readyState === "open"){ dc.send(JSON.stringify(o)); return true; } }catch(e){} return false; }
  function leave(){
    closed = true; clearTimeout(joinT); clearInterval(hb);
    const d = dc; dc = null; if(d) try{ d.close(); }catch(e){}
    if(pc){ try{ pc.close(); }catch(e){} pc = null; }
    if(ws){ try{ ws.onclose = null; ws.close(); }catch(e){} ws = null; }
    role = null; remote = "";
  }
  return { host, join, send, leave, get open(){ return !!(dc && dc.readyState === "open"); }, get role(){ return role; }, get code(){ return code; } };
})();
