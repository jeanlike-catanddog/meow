/* 喵喵小小窩：遊戲的外殼。
   小窩的遊戲是用 App.registerGame({ id, name, desc, mount(el, ctx), unmount() }) 註冊的，
   這裡做一個「假的小窩」給遊戲用：不用登入、不連任何伺服器，存檔全部放在這支手機（localStorage）。
   遊戲檔案幾乎不用改，直接放進 games/ 資料夾、在 index.html 加一行 <script> 就好。 */
const App = (function(){
  const $ = id => document.getElementById(id);
  const store = { get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}} };
  const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const clone = o => o==null ? o : JSON.parse(JSON.stringify(o));
  const { sprite, icon } = Pix;
  const SITE = "喵喵小小窩";

  /* ---------- 匿名訪客統計（GoatCounter，後台：meownest.goatcounter.com） ----------
     不用 cookie、不記名字，只算「有幾次打開、玩了哪個遊戲、開了幾個房間」。在自己電腦測試時不算。 */
  const STAT = "https://meownest.goatcounter.com/count";
  function stat(path, title, ev){
    if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    try{
      const q = new URLSearchParams({ p: path, t: title || path, rnd: Math.random().toString(36).slice(2, 8) });
      if(ev) q.set("e", "true");
      else { q.set("s", screen.width + "," + screen.height + "," + (window.devicePixelRatio || 1)); if(document.referrer && !document.referrer.startsWith(location.origin)) q.set("r", document.referrer); }
      const img = new Image(); img.src = STAT + "?" + q.toString();
    }catch(e){}
  }
  const games = [];
  let curGame = null;

  function toast(html, ms=2600){ const t=$("toast"); t.innerHTML=html; t.classList.remove("hidden"); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.add("hidden"),ms); }

  /* ---------- 音效（從小窩整段抄過來，用 Web Audio 合成，不用下載聲音檔） ---------- */
  const SFX=(function(){
    let ctx=null, master=null, on = store.get("mw_sfx")!=="0";
    function ensure(){ if(!on) return null; try{ if(!ctx){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return null; ctx=new AC(); master=ctx.createGain(); master.gain.value=.22; master.connect(ctx.destination);} if(ctx.state==="suspended") ctx.resume(); }catch(e){return null} return ctx; }
    function tone(f,dur,o={}){ const c=ensure(); if(!c) return; const t=c.currentTime+(o.delay||0); const osc=c.createOscillator(), g=c.createGain(); osc.type=o.type||"square"; osc.frequency.setValueAtTime(f,t); if(o.to) osc.frequency.exponentialRampToValueAtTime(o.to,t+dur); const v=o.vol??.5; g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(v,t+.008); g.gain.exponentialRampToValueAtTime(.0001,t+dur); let n=osc; if(o.lp){const lp=c.createBiquadFilter(); lp.type="lowpass"; lp.frequency.value=o.lp; osc.connect(lp); n=lp;} n.connect(g); g.connect(master); osc.start(t); osc.stop(t+dur+.02); }
    function meow(p=1,delay=0){ const c=ensure(); if(!c) return; const t=c.currentTime+delay, d=.42; const osc=c.createOscillator(), g=c.createGain(), bp=c.createBiquadFilter(), vib=c.createOscillator(), vg=c.createGain(); osc.type="sawtooth"; bp.type="bandpass"; bp.Q.value=2.2; osc.frequency.setValueAtTime(520*p,t); osc.frequency.linearRampToValueAtTime(820*p,t+.12); osc.frequency.linearRampToValueAtTime(600*p,t+d); bp.frequency.setValueAtTime(900,t); bp.frequency.linearRampToValueAtTime(2200,t+.12); bp.frequency.linearRampToValueAtTime(1000,t+d); vib.frequency.value=7; vg.gain.value=14*p; vib.connect(vg); vg.connect(osc.frequency); g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(.55,t+.05); g.gain.setValueAtTime(.5,t+.25); g.gain.exponentialRampToValueAtTime(.0001,t+d); osc.connect(bp); bp.connect(g); g.connect(master); osc.start(t); vib.start(t); osc.stop(t+d+.05); vib.stop(t+d+.05); }
    // ---------- 鍵盤按鍵聲音：每種風格先「錄」成幾段聲音（OfflineAudioContext），打字時直接播，手機比較不會卡 ----------
    function kOsc(c,out,t,o){ const g=c.createGain(), s=c.createOscillator(); s.type=o.type||"sine"; s.frequency.setValueAtTime(o.f,t); if(o.to) s.frequency.exponentialRampToValueAtTime(o.to,t+(o.tt||o.dur)); const v=o.vol??.5, a=o.att||.002; g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(v,t+a); g.gain.exponentialRampToValueAtTime(.0001,t+o.dur); let n=s; if(o.lp){ const f=c.createBiquadFilter(); f.type="lowpass"; f.frequency.value=o.lp; n.connect(f); n=f; } n.connect(g); g.connect(out); s.start(t); s.stop(t+o.dur+.02); }
    function kNoise(c,out,t,o){ const len=Math.max(1,Math.floor(c.sampleRate*o.dur)), buf=c.createBuffer(1,len,c.sampleRate), d=buf.getChannelData(0); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,o.decay||3); const s=c.createBufferSource(); s.buffer=buf; let n=s; for(const [ty,fq] of [["lowpass",o.lp],["highpass",o.hp],["bandpass",o.bp]]) if(fq){ const f=c.createBiquadFilter(); f.type=ty; f.frequency.value=fq; if(ty==="bandpass") f.Q.value=o.q||1.2; n.connect(f); n=f; } const g=c.createGain(); g.gain.value=o.vol??.5; n.connect(g); g.connect(out); s.start(t); }
    const PENTA=[1046,1175,1318,1568,1760];
    // 真的鍵盤系列：每顆鍵音高差一點點，空白／選字是大鍵比較低
    const KPM={k0:1,k1:1.05,k2:.96,k3:1.09,sp:.6,del:.9,ent:.78};
    const kG=(c,o,v)=>{ const g=c.createGain(); g.gain.value=v; g.connect(o); return g; };
    // k0~k3 一般按鍵（四種音高輪流，聽起來不會一直同一聲）、sp 空白、del 刪除、ent 選字／確定
    const KB_SOUNDS={
      pop:{ n:"泡泡", fn(c,o,t,k){ const f={k0:880,k1:990,k2:1100,k3:1240,sp:620,del:520,ent:1320}[k]; kOsc(c,o,t,{f:f*1.5,to:f*.8,dur:.07,vol:.55,tt:.05}); if(k==="ent") kOsc(c,o,t+.06,{f:f*1.9,to:f*1.2,dur:.08,vol:.4}); } },
      type:{ n:"打字機", fn(c,o,t,k){ if(k==="ent"){ kOsc(c,o,t,{f:2093,dur:.5,vol:.32,type:"triangle"}); kOsc(c,o,t,{f:4186,dur:.25,vol:.1}); return; } const hv=k==="sp"; kNoise(c,o,t,{dur:.025,bp:hv?1800:3200+(+k.slice(1)||0)*200,q:1.5,vol:.9}); kOsc(c,o,t,{f:hv?130:180,dur:.05,vol:.45,type:"triangle"}); if(k==="del") kNoise(c,o,t+.03,{dur:.03,bp:1500,vol:.5}); } },
      mech:{ n:"機械鍵盤", fn(c,o,t,k){ const lo=k==="sp"||k==="ent"; kNoise(c,o,t,{dur:.012,hp:4000,vol:.55}); kNoise(c,o,t+.004,{dur:lo?.06:.04,lp:lo?700:1100+(+k.slice(1)||0)*120,vol:1,decay:4}); kOsc(c,o,t+.004,{f:lo?95:150,dur:lo?.07:.045,vol:.5}); } },
      wood:{ n:"木琴", fn(c,o,t,k){ const f={k0:523,k1:587,k2:659,k3:784,sp:392,del:330,ent:880}[k]; kOsc(c,o,t,{f,dur:.28,vol:.6}); kOsc(c,o,t,{f:f*4,dur:.06,vol:.22}); if(k==="ent") kOsc(c,o,t+.08,{f:f*1.5,dur:.3,vol:.45}); } },
      piano:{ n:"鋼琴", fn(c,o,t,k){ const f={k0:523,k1:659,k2:784,k3:880,sp:392,del:349,ent:1047}[k]; for(const [m,v] of [[1,.45],[2,.16],[3,.08]]) kOsc(c,o,t,{f:f*m,dur:.5/m+.15,vol:v,type:m===1?"triangle":"sine",att:.004}); if(k==="ent"){ kOsc(c,o,t+.06,{f:f*1.26,dur:.45,vol:.3,type:"triangle"}); kOsc(c,o,t+.12,{f:f*1.5,dur:.45,vol:.3,type:"triangle"}); } } },
      bell:{ n:"小鈴鐺", fn(c,o,t,k){ const f={k0:2349,k1:2637,k2:2793,k3:3136,sp:1760,del:1568,ent:3520}[k]; kOsc(c,o,t,{f,dur:.32,vol:.32}); kOsc(c,o,t,{f:f*2.76,dur:.12,vol:.12}); if(k==="ent") kOsc(c,o,t+.09,{f:f*1.25,dur:.35,vol:.28}); } },
      drop:{ n:"水滴", fn(c,o,t,k){ const f={k0:500,k1:560,k2:630,k3:700,sp:380,del:300,ent:760}[k]; kOsc(c,o,t,{f,to:f*2.6,dur:.09,tt:.05,vol:.6}); if(k==="ent") kOsc(c,o,t+.08,{f:f*1.3,to:f*3,dur:.09,tt:.05,vol:.45}); } },
      meow:{ n:"小貓喵", sample:"sounds/meow.mp3?v=1", sGain:.4, fn(c,o,t,k){ const p={k0:1,k1:1.08,k2:1.16,k3:1.24,sp:.85,del:.75,ent:1.3}[k], d=k==="ent"?.2:.11; const s=c.createOscillator(), g=c.createGain(), bp=c.createBiquadFilter(); s.type="sawtooth"; bp.type="bandpass"; bp.Q.value=2.5; s.frequency.setValueAtTime(700*p,t); s.frequency.linearRampToValueAtTime(1050*p,t+d*.35); s.frequency.linearRampToValueAtTime(820*p,t+d); bp.frequency.setValueAtTime(1500,t); bp.frequency.linearRampToValueAtTime(2600,t+d*.35); bp.frequency.linearRampToValueAtTime(1600,t+d); g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(.7,t+.015); g.gain.exponentialRampToValueAtTime(.0001,t+d); s.connect(bp); bp.connect(g); g.connect(o); s.start(t); s.stop(t+d+.02); } },
      game:{ n:"電玩", fn(c,o,t,k){ const f={k0:PENTA[0],k1:PENTA[1],k2:PENTA[2],k3:PENTA[3],sp:784,del:520,ent:PENTA[4]}[k]; if(k==="del"){ kOsc(c,o,t,{f,to:300,dur:.05,vol:.5,type:"square",lp:2000}); return; } kOsc(c,o,t,{f,dur:.035,vol:.5,type:"square",lp:4000}); kOsc(c,o,t+.01,{f:f*2,dur:.02,vol:.2,type:"triangle"}); if(k==="ent") kOsc(c,o,t+.05,{f:f*1.5,dur:.06,vol:.4,type:"square",lp:4000}); } },
      soft:{ n:"輕輕的", fn(c,o,t,k){ kNoise(c,o,t,{dur:k==="sp"?.03:.018,lp:k==="sp"?900:1600,vol:.7,decay:5}); if(k==="ent") kOsc(c,o,t+.02,{f:1320,dur:.08,vol:.15}); } },
      // ↓ 11/22 加的「真的鍵盤」系列（按下＋放開兩聲都錄在一起；G 是讓大小跟上面那些差不多）
      paw:{ n:"軟Q肉球", nw:"2026-11-29", fn(c,o,t,k){ const f={k0:300,k1:330,k2:360,k3:390,sp:220,del:190,ent:420}[k]; kOsc(c,o,t,{f,to:f*.55,dur:.07,tt:.06,vol:.55,att:.006}); kNoise(c,o,t,{dur:.035,lp:700,vol:.35,decay:4}); if(k==="ent") kOsc(c,o,t+.08,{f:f*1.3,to:f*.7,dur:.07,vol:.4,att:.006}); } },
      jelly:{ n:"果凍", nw:"2026-11-29", fn(c,o,t,k){ const f={k0:330,k1:370,k2:415,k3:466,sp:262,del:220,ent:523}[k]; kOsc(c,o,t,{f,to:f*1.6,dur:.05,tt:.04,vol:.45}); kOsc(c,o,t+.045,{f:f*1.5,to:f*.95,dur:.06,tt:.05,vol:.35}); kOsc(c,o,t+.1,{f:f*1.05,to:f*1.25,dur:.06,tt:.05,vol:.18}); } },
      bird:{ n:"啾啾小鳥", nw:"2026-11-29", fn(c,o,t,k){ const f={k0:2600,k1:2800,k2:3000,k3:3200,sp:2200,del:3400,ent:2900}[k]; if(k==="del"){ kOsc(c,o,t,{f,to:f*.6,dur:.06,vol:.28}); return; } kOsc(c,o,t,{f,to:f*1.5,dur:.045,tt:.035,vol:.28}); if(k==="ent"||k==="sp"){ kOsc(c,o,t+.07,{f:f*1.1,to:f*1.7,dur:.05,tt:.04,vol:.24}); } if(k==="ent") kOsc(c,o,t+.14,{f:f*1.2,to:f*1.8,dur:.06,tt:.05,vol:.22}); } },
      fizz:{ n:"氣泡水", nw:"2026-11-29", fn(c,o,t,k){ kNoise(c,o,t,{dur:k==="sp"?.14:.08,hp:5200,vol:.22,decay:2}); const f={k0:1400,k1:1600,k2:1800,k3:2000,sp:1200,del:1000,ent:2200}[k]; kOsc(c,o,t+.01,{f,to:f*2.2,dur:.035,tt:.03,vol:.3}); kOsc(c,o,t+.045,{f:f*1.4,to:f*2.8,dur:.03,tt:.025,vol:.2}); if(k==="ent") kOsc(c,o,t+.08,{f:f*1.7,to:f*3,dur:.03,tt:.025,vol:.2}); } },
      rain:{ n:"雨滴", nw:"2026-11-29", fn(c,o,t,k){ const f={k0:1900,k1:2150,k2:2400,k3:2650,sp:1500,del:1300,ent:2900}[k]; kNoise(c,o,t,{dur:.012,hp:3000,vol:.3,decay:4}); kOsc(c,o,t,{f,to:f*1.35,dur:.04,tt:.03,vol:.14}); kNoise(c,o,t+.004,{dur:.06,bp:900,q:1,vol:.06,decay:3}); if(k==="ent") kOsc(c,o,t+.07,{f:f*1.2,to:f*1.6,dur:.05,tt:.04,vol:.12}); } },
      musicbox:{ n:"八音盒", nw:"2026-11-29", len:.75, fn(c,o,t,k){ const f={k0:1047,k1:1175,k2:1319,k3:1568,sp:784,del:698,ent:2093}[k]; kOsc(c,o,t,{f,dur:.6,vol:.28}); kOsc(c,o,t,{f:f*3,dur:.07,vol:.08}); kNoise(c,o,t,{dur:.006,hp:6000,vol:.15,decay:5}); if(k==="ent"){ kOsc(c,o,t+.09,{f:f*1.26,dur:.5,vol:.2}); kOsc(c,o,t+.18,{f:f*1.5,dur:.45,vol:.18}); } } },
      harp:{ n:"豎琴", nw:"2026-11-29", len:.75, fn(c,o,t,k){ const f={k0:523,k1:587,k2:659,k3:784,sp:392,del:349,ent:880}[k]; kOsc(c,o,t,{f,dur:.65,vol:.38,type:"triangle",att:.003}); kOsc(c,o,t,{f:f*2,dur:.35,vol:.1,att:.003}); if(k==="ent") for(const [i,m] of [[1,1.26],[2,1.5],[3,2]]) kOsc(c,o,t+i*.06,{f:f*m,dur:.45,vol:.24,type:"triangle",att:.003}); } },
      guitar:{ n:"吉他", nw:"2026-11-29", len:.75, fn(c,o,t,k){ const f={k0:196,k1:220,k2:247,k3:294,sp:165,del:147,ent:196}[k]; kNoise(c,o,t,{dur:.012,bp:f*8,q:2,vol:.25,decay:4}); kOsc(c,o,t,{f,dur:.5,vol:.36,type:"sawtooth",lp:1500,att:.003}); kOsc(c,o,t,{f:f*2,dur:.3,vol:.16,type:"triangle",att:.003}); if(k==="ent") for(const [i,m] of [[1,1.26],[2,1.5],[3,2]]) kOsc(c,o,t+i*.025,{f:f*m,dur:.5,vol:.24,type:"sawtooth",lp:1600,att:.003}); } },
      kalimba:{ n:"拇指琴", nw:"2026-11-29", len:.75, fn(c,o,t,k){ const f={k0:784,k1:880,k2:1047,k3:1175,sp:587,del:523,ent:1319}[k]; kOsc(c,o,t,{f,dur:.5,vol:.36}); kOsc(c,o,t,{f:f*5.9,dur:.04,vol:.06}); kNoise(c,o,t,{dur:.015,bp:f,q:8,vol:.2,decay:4}); if(k==="ent") kOsc(c,o,t+.1,{f:f*1.5,dur:.45,vol:.28}); } },
      coin:{ n:"金幣", nw:"2026-11-29", len:.5, fn(c,o,t,k){ const f={k0:988,k1:1047,k2:1109,k3:1175,sp:784,del:659,ent:988}[k]; if(k==="del"){ kOsc(c,o,t,{f,to:f*.5,dur:.07,vol:.30,type:"square",lp:3000}); return; } if(k==="ent"){ kOsc(c,o,t,{f,dur:.06,vol:.30,type:"square",lp:4000}); kOsc(c,o,t+.06,{f:f*1.335,dur:.3,vol:.30,type:"square",lp:4000}); return; } kOsc(c,o,t,{f:f*1.335,dur:.05,vol:.3,type:"square",lp:3500}); } },
      laser:{ n:"雷射", nw:"2026-11-29", fn(c,o,t,k){ const f={k0:1800,k1:2000,k2:2200,k3:2400,sp:1400,del:900,ent:2600}[k]; if(k==="del"){ kOsc(c,o,t,{f:300,to:1200,dur:.08,vol:.3,type:"square",lp:2500}); return; } kOsc(c,o,t,{f,to:f*.15,dur:.09,vol:.3,type:"square",lp:3000}); if(k==="ent") kOsc(c,o,t+.07,{f:f*1.2,to:f*.2,dur:.12,vol:.18,type:"square",lp:3000}); } },
      kBlue:{ n:"青軸", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.5);
        kNoise(c,o,t,{dur:.008,bp:5600*m,q:4,vol:.55,decay:5}); kNoise(c,o,t+.012,{dur:.008,bp:4300*m,q:5,vol:.35,decay:5});
        kNoise(c,o,t+.012,{dur:.015,bp:2100*m,q:2,vol:.12}); kNoise(c,o,t+.07,{dur:.006,bp:5000*m,q:4,vol:.16,decay:5}); } },
      kRed:{ n:"紅軸", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,4.2);
        kNoise(c,o,t,{dur:.03,bp:1150*m,q:5,vol:.55,decay:5}); kOsc(c,o,t,{f:620*m,to:420*m,dur:.03,vol:.1,att:.004});
        kNoise(c,o,t+.09,{dur:.015,bp:1400*m,q:4,vol:.1,decay:5}); } },
      kCream:{ n:"奶油軸", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3);
        kOsc(c,o,t,{f:330*m,to:230*m,dur:.05,vol:.15,att:.006}); kNoise(c,o,t,{dur:.03,lp:650*m,vol:.18,decay:5}); } },
      kLaptop:{ n:"筆電鍵盤", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,5.8);
        kNoise(c,o,t,{dur:.007,bp:2900*m,q:2,vol:.35,decay:5}); kNoise(c,o,t+.04,{dur:.005,bp:3300*m,q:2,vol:.1,decay:5}); } },
      kSpring:{ n:"彈簧鍵盤", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3);
        kNoise(c,o,t,{dur:.02,bp:2600*m,q:3,vol:.45,decay:4}); kOsc(c,o,t,{f:2400*m,dur:.28,vol:.05}); kOsc(c,o,t,{f:3720*m,dur:.18,vol:.03});
        kNoise(c,o,t+.09,{dur:.012,bp:2900*m,q:3,vol:.2,decay:4}); kOsc(c,o,t+.09,{f:2400*m,dur:.15,vol:.025}); } },
      kSilent:{ n:"靜音鍵盤", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.7);
        kNoise(c,o,t,{dur:.03,lp:420*m,vol:.35,decay:5}); } },
      kCeramic:{ n:"陶瓷鍵帽", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,2.4);
        kOsc(c,o,t,{f:3150*m,dur:.1,vol:.14}); kOsc(c,o,t,{f:3150*m*2.71,dur:.04,vol:.05}); kNoise(c,o,t,{dur:.02,bp:3150*m,q:10,vol:.25,decay:5}); kOsc(c,o,t+.08,{f:3600*m,dur:.06,vol:.05}); } },
      kWood:{ n:"木頭鍵帽", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.1);
        kNoise(c,o,t,{dur:.06,bp:760*m,q:9,vol:.6,decay:4}); kOsc(c,o,t,{f:760*m,to:700*m,dur:.05,vol:.12});
        kNoise(c,o,t,{dur:.015,bp:1650*m,q:6,vol:.18,decay:5}); kNoise(c,o,t+.09,{dur:.03,bp:900*m,q:8,vol:.15,decay:5}); } },
      kBrown:{ n:"茶軸", nw:"2026-11-29", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.8);
        kNoise(c,o,t,{dur:.008,bp:2600*m,q:3,vol:.28,decay:5}); kNoise(c,o,t+.006,{dur:.03,bp:1250*m,q:4,vol:.45,decay:5}); kOsc(c,o,t+.006,{f:560*m,to:400*m,dur:.03,vol:.08,att:.004});
        kNoise(c,o,t+.085,{dur:.014,bp:1500*m,q:4,vol:.1,decay:5}); } },
      kThock:{ n:"低音軸", nw:"2026-11-29", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,2.1);
        kNoise(c,o,t,{dur:.055,lp:420*m,vol:.6,decay:4}); kOsc(c,o,t,{f:150*m,to:105*m,dur:.07,vol:.28,att:.004}); kNoise(c,o,t,{dur:.012,bp:950*m,q:3,vol:.12,decay:5});
        kNoise(c,o,t+.09,{dur:.03,lp:500*m,vol:.18,decay:5}); } },
      kMetal:{ n:"金屬鍵帽", nw:"2026-11-29", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.6);
        kNoise(c,o,t,{dur:.014,bp:4200*m,q:6,vol:.4,decay:5}); kOsc(c,o,t,{f:4200*m,dur:.16,vol:.05}); kOsc(c,o,t,{f:6750*m,dur:.08,vol:.03}); kNoise(c,o,t+.004,{dur:.025,lp:900*m,vol:.2,decay:5});
        kNoise(c,o,t+.08,{dur:.008,bp:4800*m,q:6,vol:.12,decay:5}); } },
      kGlass:{ n:"玻璃鍵帽", nw:"2026-11-29", real:1, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,2.4);
        kOsc(c,o,t,{f:5200*m,dur:.07,vol:.1}); kOsc(c,o,t,{f:7900*m,dur:.035,vol:.04}); kNoise(c,o,t,{dur:.012,bp:5200*m,q:12,vol:.3,decay:5}); kNoise(c,o,t,{dur:.02,lp:1200*m,vol:.12,decay:5}); } },
      kOld:{ n:"古董打字機", nw:"2026-11-29", real:1, len:.75, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.2);
        if(k==="ent"){ kOsc(c,o,t,{f:2093,dur:.55,vol:.16}); kOsc(c,o,t,{f:5650,dur:.15,vol:.04}); for(let i=0;i<7;i++) kNoise(c,o,t+.12+i*.035,{dur:.01,bp:2600-i*120,q:3,vol:.22-i*.02,decay:5}); return; }
        kNoise(c,o,t,{dur:.012,bp:2300*m,q:2,vol:.6,decay:5}); kNoise(c,o,t+.004,{dur:.05,lp:520*m,vol:.45,decay:4}); kOsc(c,o,t,{f:3900*m,dur:.12,vol:.03});
        kNoise(c,o,t+.06,{dur:.008,bp:3100*m,q:3,vol:.18,decay:5}); } },
      kMahjong:{ n:"麻將牌", nw:"2026-11-29", real:1, len:.5, fn(c,o,t,k){ const m=KPM[k]; o=kG(c,o,3.8);
        const clack=(tt,v,mm)=>{ kNoise(c,o,tt,{dur:.006,bp:3400*mm,q:6,vol:.7*v,decay:5}); kNoise(c,o,tt+.002,{dur:.02,bp:2500*mm,q:5,vol:.35*v,decay:5}); kOsc(c,o,tt,{f:2900*mm,to:2650*mm,dur:.035,vol:.08*v}); };
        clack(t,1,m); if(k==="ent"){ clack(t+.07,.7,m*1.06); clack(t+.11,.55,m*.95); clack(t+.17,.45,m*1.03); } else if(k==="sp") clack(t+.05,.5,m*1.04); } },
    };
    let kbGain=null; const kbBufs={}, kbBusy={};
    const kbStyle=()=>{ const s=store.get("mw_kbsfx"); if(s) return s; return store.get("mw_kbsnd")==="0" ? "off" : "pop"; };
    const kbVolOf=()=>({s:.45,m:1,l:1.8})[store.get("mw_kbvol")||"m"]||1;
    function kbOut(c){ if(!kbGain){ kbGain=c.createGain(); kbGain.connect(master); } kbGain.gain.value=1.6*kbVolOf(); return kbGain; }
    // 真的錄音做的聲音（sample）：先下載解碼，一般鍵用開頭那一小段、選字用整聲，音高用播放速度變化
    const kbSamp={};
    function kbSample(url){ if(!kbSamp[url]) kbSamp[url]=fetch(url).then(r=>r.arrayBuffer()).then(a=>new Promise((ok,no)=>{ try{ const p=ctx.decodeAudioData(a,ok,no); if(p&&p.then) p.then(ok,no); }catch(e){ no(e); } })); return kbSamp[url]; }
    const SAMP_RATE={k0:1,k1:1.06,k2:.95,k3:1.12,sp:.86,del:.8,ent:1.1};
    function kbRender(st){ if(kbBufs[st]||kbBusy[st]) return; const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext; if(!OAC||!ctx) return; kbBusy[st]=1; const S=KB_SOUNDS[st], sr=ctx.sampleRate, res={};
      const one=(k,len,draw)=>new Promise(ok=>{ try{ const oc=new OAC(1,len,sr); draw(oc); const p=oc.startRendering(); if(p&&p.then) p.then(b=>{res[k]=b;ok();},()=>ok()); else oc.oncomplete=e=>{res[k]=e.renderedBuffer;ok();}; }catch(e){ ok(); } });
      const KS=["k0","k1","k2","k3","sp","del","ent"];
      const job = S.sample
        ? kbSample(S.sample).then(full=>Promise.all(KS.map(k=>{ const r=SAMP_RATE[k], whole=k==="ent", dur=whole?full.duration:Math.min(full.duration,.27);
            return one(k, Math.ceil(sr*(dur/r+.02)), oc=>{ const src=oc.createBufferSource(); src.buffer=full; src.playbackRate.value=r; const g=oc.createGain(); const T=dur/r, v=S.sGain||1;
              g.gain.setValueAtTime(v,0); g.gain.setValueAtTime(v,Math.max(0,T-(whole?.1:.06))); g.gain.linearRampToValueAtTime(0,T); src.connect(g); g.connect(oc.destination); src.start(0, 0, dur); }); })))
        : Promise.all(KS.map(k=>one(k, Math.ceil(sr*(S.len||(st==="type"&&k==="ent"||st==="piano"?.75:.4))), oc=>S.fn(oc,oc.destination,0,k))));
      job.catch(()=>{}).then(()=>{ kbBusy[st]=0; if(Object.keys(res).length===7) kbBufs[st]=res; else if(S.sample) kbBusy[st]=0; }); }
    let kbLast=0;
    function kb(kind, style){ const st=style||kbStyle(); if(st==="off") return; const S=KB_SOUNDS[st]||KB_SOUNDS.pop, c=ensure(); if(!c) return;
      const k = kind==="del"?"del" : kind==="space"?"sp" : (kind==="pick"||kind==="enter")?"ent" : "k"+(kbLast=(kbLast+1+((Math.random()*2)|0))%4);
      const out=kbOut(c), b=kbBufs[st] && kbBufs[st][k];
      if(b){ const s=c.createBufferSource(); s.buffer=b; s.connect(out); s.start(); return; }
      kbRender(st); try{ S.fn(c,out,c.currentTime,k); }catch(e){} }
    const N={C5:523,E5:659,G5:784,A5:880,C6:1047,E6:1319,G6:1568};
    return { tone, kb, kbStyle, KB_SOUNDS, get kbReady(){ return Object.keys(kbBufs); }, kbWarm(){ if(ensure()) kbRender(kbStyle()); }, get on(){return on}, toggle(){ on=!on; store.set("mw_sfx",on?"1":"0"); if(on) this.select(); return on; },
      tap(){ const f=900+Math.random()*300; tone(f,.06,{to:f*1.6,vol:.18,lp:3000}); },
      select(){ tone(N.E5,.07,{vol:.3}); tone(N.A5,.1,{vol:.3,delay:.07}); },
      match(){ [N.C5,N.E5,N.G5,N.C6].forEach((f,i)=>tone(f,.13,{vol:.32,delay:i*.09})); tone(N.E6,.25,{vol:.22,delay:.38,type:"triangle"}); tone(N.G6,.3,{vol:.18,delay:.46,type:"triangle"}); },
      miss(){ tone(392,.18,{to:330,vol:.3,type:"triangle"}); tone(330,.32,{to:220,vol:.3,type:"triangle",delay:.2}); },
      next(){ tone(440,.12,{to:1200,vol:.16,lp:2500}); },
      level(){ [N.G5,N.C6,N.E6,N.G6].forEach((f,i)=>tone(f,.16,{vol:.28,delay:i*.12})); meow(1.15,.6); },
      heart(){ tone(N.A5,.09,{vol:.28,type:"triangle"}); tone(N.E6,.16,{vol:.25,type:"triangle",delay:.09}); },
      // 貓爪拍拍：軟軟的「啪、啪、啪」再一聲喵（呼叫 ta 用）
      paw(n=3){ for(let i=0;i<n;i++){ tone(320-i*20,.07,{vol:.42,type:"sine",to:150,lp:900,delay:i*.38}); tone(1600,.03,{vol:.06,type:"triangle",delay:i*.38+.005}); } meow(1.15, n*.38+.05); },
      pawSend(){ tone(300,.07,{vol:.4,type:"sine",to:150,lp:900}); tone(N.A5,.08,{vol:.2,type:"triangle",delay:.08}); tone(N.E6,.12,{vol:.18,type:"triangle",delay:.15}); },
      msg(){ tone(N.E6,.08,{vol:.2,type:"triangle"}); tone(N.C6,.12,{vol:.2,type:"triangle",delay:.08}); },
      place(){ tone(220,.05,{vol:.35,type:"triangle"}); tone(160,.08,{vol:.25,type:"square",lp:800,delay:.02}); },
      key(p){ const base=[1046,1175,1318,1397,1568][(Math.random()*5)|0]*(p||1); tone(base,.035,{vol:.13,type:"square",lp:4000}); tone(base*2,.02,{vol:.05,type:"triangle",delay:.01}); },
      del(){ tone(520,.05,{to:300,vol:.12,type:"square",lp:2000}); },
      send(){ [N.G5,N.C6,N.E6].forEach((f,i)=>tone(f,.07,{vol:.2,delay:i*.05,type:"square",lp:3500})); tone(600,.25,{to:1800,vol:.08,type:"triangle",delay:.05}); },
      combo(){ [N.C6,N.E6,N.G6].forEach((f,i)=>tone(f,.08,{vol:.18,delay:i*.06,type:"triangle"})); },
      boom(big){ const c=ensure(); if(!c) return; const t=c.currentTime, d=big?.7:.45; const buf=c.createBuffer(1, c.sampleRate*d, c.sampleRate), ch=buf.getChannelData(0); for(let i=0;i<ch.length;i++) ch[i]=(Math.random()*2-1)*Math.pow(1-i/ch.length, 2.2); const src=c.createBufferSource(); src.buffer=buf; const lp=c.createBiquadFilter(); lp.type="lowpass"; lp.frequency.setValueAtTime(big?1800:1200,t); lp.frequency.exponentialRampToValueAtTime(120,t+d); const g=c.createGain(); g.gain.value=big?.9:.6; src.connect(lp); lp.connect(g); g.connect(master); src.start(t); tone(big?90:120,d*.8,{to:40,vol:.5,type:"sine"}); },
      shoot(){ tone(300,.18,{to:900,vol:.18,type:"sawtooth",lp:2000}); tone(180,.12,{to:80,vol:.3,type:"square",lp:600}); },
      hit(){ tone(160,.12,{to:70,vol:.4,type:"square",lp:900}); tone(900,.05,{vol:.15,type:"square",delay:.01}); },
      block(){ tone(1400,.06,{vol:.18,type:"square"}); tone(700,.1,{vol:.15,type:"triangle",delay:.03}); },
      charge(){ tone(300,.35,{to:1200,vol:.14,type:"triangle"}); },
      beep(hi){ tone(hi?1320:660,.09,{vol:.22,type:"square"}); },
      bang(){ this.boom(false); tone(1800,.04,{vol:.2,type:"square"}); },
      splash(){ const c=ensure(); if(!c) return; const t=c.currentTime; const buf=c.createBuffer(1,c.sampleRate*.4,c.sampleRate), ch=buf.getChannelData(0); for(let i=0;i<ch.length;i++) ch[i]=(Math.random()*2-1)*Math.pow(1-i/ch.length,1.5); const src=c.createBufferSource(); src.buffer=buf; const bp=c.createBiquadFilter(); bp.type="bandpass"; bp.frequency.value=1800; bp.Q.value=.8; const g=c.createGain(); g.gain.value=.35; src.connect(bp); bp.connect(g); g.connect(master); src.start(t); },
      jump(){ tone(420,.12,{to:900,vol:.16,type:"square",lp:2500}); },
      coin(){ tone(1568,.06,{vol:.16,type:"square"}); tone(2093,.12,{vol:.14,type:"square",delay:.06}); },
      meow(p){ meow(p||1); }, join(){ meow(1.05); tone(N.E6,.18,{vol:.15,type:"triangle",delay:.45}); } };
  })();

  function burst(){ for(let i=0;i<10;i++) setTimeout(()=>{ const d=document.createElement("div"); d.className="float"; d.innerHTML=icon(i%3===0?"fish":i%3===1?"heart":"star"); d.style.left=(8+Math.random()*80)+"vw"; d.style.top=(60+Math.random()*20)+"vh"; document.body.appendChild(d); setTimeout(()=>d.remove(),2300); }, i*80); }
  function floatSvg(svg, left){ const d=document.createElement("div"); d.className="float"; d.innerHTML=svg; d.style.left=(left??(20+Math.random()*60))+"vw"; d.style.top="70vh"; document.body.appendChild(d); setTimeout(()=>d.remove(),2300); }

  /* ---------- 這支手機的玩家（不用登入：第一次打開時產生一個本機 id） ---------- */
  let uid = store.get("mg_uid");
  if(!uid){ uid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); store.set("mg_uid", uid); }
  const me = { uid, name: store.get("mg_name") || "我", cat: store.get("mg_cat") || "orange" };

  /* ---------- 存檔：全部存在 localStorage「mg_st_遊戲id」 ---------- */
  const KEY = g => "mg_st_" + g;
  const subs = {};
  function readSt(g){ try{ const s = localStorage.getItem(KEY(g)); return s ? JSON.parse(s) : null; }catch(e){ return null; } }
  async function getLocal(g){ const s = readSt(g); return s ? { version: s.v, state: s.s } : null; }
  async function updLocal(g, fn){
    const cur = readSt(g);
    const ns = fn(clone(cur ? cur.s : null));
    if(ns === undefined) return null;
    const v = (cur ? cur.v : 0) + 1;
    try{ localStorage.setItem(KEY(g), JSON.stringify({ v, s: ns })); }
    catch(e){ toast("手機的存檔空間滿了，這次沒存到"); return null; }
    (subs[g] || []).forEach(h => { try{ h(clone(ns)); }catch(e){ console.error(e); } });
    return ns;
  }
  function onState(g, h){ (subs[g] = subs[g] || []).push(h); return () => { subs[g] = subs[g].filter(x => x !== h); }; }

  /* ---------- 兩個人一起玩：房間（兩支手機直接連，見 net.js） ----------
     雙人遊戲的共用存檔：開房間的人（房主）的手機為準。
     對方要改存檔時，先在自己手機算好新的樣子，連同「我是根據第幾版改的」一起傳給房主；
     版本對得上房主才收下（跟小窩伺服器的做法一樣），對不上就拿最新的再算一次。 */
  const SHARED = new Set(["gomoku","chess","banqi","battleship","bingo","draw","pool","typing"]);
  const isShared = k => SHARED.has(String(k).replace(/^rq_/, ""));
  let mate = null;                  /* 對方：{ user_id, name, cat } */
  let room = { st: {} };            /* 共用存檔 { key: { v, s } } */
  let pairKey = "";                 /* 房主存檔用：兩個人的 id */
  const presSubs = [], bcSubs = [], memSubs = [];
  const waits = {}; let rid = 0;
  const live = () => !!(mate && NET.open);
  const roomSave = () => { if(NET.role !== "host" || !pairKey) return; try{ localStorage.setItem("mg_room_" + pairKey, JSON.stringify(room.st)); }catch(e){} };
  const emit = k => { const c = room.st[k]; (subs[k] || []).forEach(h => { try{ h(c ? clone(c.s) : null); }catch(e){ console.error(e); } }); };
  const firePres = () => { presSubs.slice().forEach(h => { try{ h(); }catch(e){} }); memSubs.slice().forEach(h => { try{ h(); }catch(e){} }); };

  async function sGet(k){
    if(!isShared(k) || !live()) return getLocal(k);
    const c = room.st[k]; return c ? { version: c.v, state: clone(c.s) } : null;
  }
  async function sUpdate(k, fn){
    if(!isShared(k) || !live()) return updLocal(k, fn);
    for(let i = 0; i < 6; i++){
      const cur = room.st[k], ns = fn(clone(cur ? cur.s : null));
      if(ns === undefined) return null;
      if(NET.role === "host"){
        room.st[k] = { v: (cur ? cur.v : 0) + 1, s: clone(ns) }; roomSave(); emit(k);
        NET.send({ t: "st", k, v: room.st[k].v, s: ns }); return ns;
      }
      const id = ++rid, base = cur ? cur.v : 0;
      const r = await new Promise(res => { waits[id] = res; NET.send({ t: "cas", id, k, base, s: ns }); setTimeout(() => { if(waits[id]){ delete waits[id]; res(null); } }, 8000); });
      if(!r){ toast("連線不太穩，沒有送出去，再試一次"); return null; }
      if(r.ok){ room.st[k] = { v: r.v, s: clone(ns) }; emit(k); return ns; }
      room.st[k] = r.v ? { v: r.v, s: r.s } : undefined; if(!r.v) delete room.st[k]; emit(k);
    }
    toast("同步失敗，請再試一次"); return null;
  }
  function onMsg(m){
    if(!m || typeof m !== "object") return;
    if(m.t === "hi"){
      const was = mate && mate.user_id;
      mate = { user_id: String(m.uid || "").slice(0, 64), name: String(m.name || "朋友").slice(0, 12), cat: Pix.COLORS.includes(m.cat) ? m.cat : "white" };
      if(NET.role === "host"){
        pairKey = [me.uid, mate.user_id].sort().join("_").replace(/[^\w-]/g, "").slice(0, 80);
        let saved = null; try{ saved = JSON.parse(localStorage.getItem("mg_room_" + pairKey) || "null"); }catch(e){}
        if(was !== mate.user_id) room.st = saved && typeof saved === "object" ? saved : {};
        NET.send({ t: "all", st: room.st });
      }
      if(was !== mate.user_id){ if(NET.role === "host") stat("連線成功", "連線成功", true); SFX.join(); toast(`${sprite(mate.cat, "wave")}<span>跟 <b>${esc(mate.name)}</b> 連上了！</span>`, 3500); }
      firePres(); refreshRoomUi();
    } else if(m.t === "all" && NET.role === "guest"){
      room.st = m.st && typeof m.st === "object" ? m.st : {}; Object.keys(subs).forEach(k => { if(isShared(k)) emit(k); });
    } else if(m.t === "st"){
      room.st[m.k] = { v: m.v, s: m.s }; emit(m.k);
    } else if(m.t === "cas" && NET.role === "host"){
      const cur = room.st[m.k];
      if((cur ? cur.v : 0) === m.base){ room.st[m.k] = { v: m.base + 1, s: m.s }; roomSave(); emit(m.k); NET.send({ t: "casr", id: m.id, ok: true, v: m.base + 1 }); }
      else NET.send({ t: "casr", id: m.id, ok: false, v: cur ? cur.v : 0, s: cur ? cur.s : null });
    } else if(m.t === "casr"){
      const w = waits[m.id]; if(w){ delete waits[m.id]; w(m); }
    } else if(m.t === "bye"){
      byeFrom = true;
    } else if(m.t === "bc"){
      bcSubs.slice().forEach(h => { try{ h(m.p); }catch(e){ console.error(e); } });
    } else if(m.t === "nav"){
      const g = games.find(x => x.id === m.g); if(!g || !mate) return;
      if(curGame && curGame.id === g.id) return;
      invite(`${sprite(mate.cat, "wave")}<span><b>${esc(mate.name)}</b> 打開了「${esc(g.name)}」</span>`, () => go("game/" + g.id));
    }
  }
  /* 對方開了遊戲：跳一個小條，按「一起玩」就過去 */
  function invite(html, ok){
    let b = $("invBar"); if(b) b.remove();
    b = document.createElement("div"); b.id = "invBar"; b.className = "rqBar";
    b.innerHTML = `<div class="rqTxt">${html}</div><div class="rqBtns"><button class="yes" data-k="y">一起玩</button><button class="no" data-k="n">等等</button></div>`;
    document.body.appendChild(b); SFX.paw && SFX.paw(2);
    b.querySelector('[data-k="y"]').addEventListener("click", () => { SFX.tap(); b.remove(); ok(); });
    b.querySelector('[data-k="n"]').addEventListener("click", () => { SFX.tap(); b.remove(); });
    setTimeout(() => b.remove(), 12000);
  }

  /* 連線狀態 */
  let netUi = { st: "off", code: "", err: "" };   /* off / hosting / joining / on / lost */
  let rejoinT = 0, rejoinN = 0, byeFrom = false;
  function netEvent(type, data){
    if(type === "code"){ if(netUi.st === "opening" && !netUi.code) stat("開房間", "開房間", true); netUi = { st: "hosting", code: data, err: "" }; saveRoom(); refreshRoomUi(); }
    else if(type === "open"){ rejoinN = 0; byeFrom = false; netUi.st = "on"; NET.send({ t: "hi", uid: me.uid, name: me.name, cat: me.cat }); saveRoom(); refreshRoomUi(); }
    else if(type === "msg") onMsg(data);
    else if(type === "close"){
      const had = mate; Object.keys(waits).forEach(id => { waits[id](null); delete waits[id]; });
      firePres();
      if(NET.role === "host"){ netUi.st = "hosting"; if(had) toast(byeFrom ? `${esc(had.name)} 離開房間了` : `${esc(had.name)} 斷線了，等 ta 重新連回來…`, 4000); if(byeFrom) mate = null; byeFrom = false; }
      else if(byeFrom){ leaveRoom(); toast("朋友把房間關掉了", 3500); return; }
      else { netUi.st = "lost"; if(had) toast("斷線了，正在重新連線…", 3000); retry(); }
      refreshRoomUi();
    } else if(type === "error"){
      if(NET.role === "guest" && rejoinN > 0 && rejoinN < 12){ retry(); return; }
      if(NET.role === "guest" || netUi.st === "joining") stat("連線失敗", "連線失敗", true);
      netUi = { st: "off", code: netUi.code, err: data }; mate = null; firePres(); saveRoom(true); refreshRoomUi();
    }
  }
  function retry(){ clearTimeout(rejoinT); rejoinN++; rejoinT = setTimeout(() => { if(netUi.st === "lost" || netUi.st === "joining") NET.join(netUi.code, netEvent); }, Math.min(8000, 1500 * rejoinN)); }
  function saveRoom(clear){ try{ if(clear) sessionStorage.removeItem("mg_room"); else sessionStorage.setItem("mg_room", JSON.stringify({ r: NET.role, c: netUi.code })); }catch(e){} }
  function openRoom(){ mate = null; room.st = {}; netUi = { st: "opening", code: "", err: "" }; refreshRoomUi(); NET.host(netEvent); }
  function joinRoom(code){ mate = null; room.st = {}; rejoinN = 0; netUi = { st: "joining", code: String(code || "").toUpperCase(), err: "" }; refreshRoomUi(); NET.join(code, netEvent); }
  function leaveRoom(){ clearTimeout(rejoinT); NET.send({ t: "bye" }); NET.leave(); mate = null; room.st = {}; netUi = { st: "off", code: "", err: "" }; saveRoom(true); firePres(); refreshRoomUi(); }
  /* 重新整理頁面時自動回到房間 */
  function resumeRoom(){ let r = null; try{ r = JSON.parse(sessionStorage.getItem("mg_room") || "null"); }catch(e){}
    if(!r || !r.c) return;
    if(r.r === "host"){ netUi = { st: "opening", code: r.c, err: "" }; NET.host(netEvent, r.c); }
    else if(r.r === "guest") joinRoom(r.c); }
  let roomUiHook = () => {};
  function refreshRoomUi(){ roomUiHook(); netBadge(); }
  /* 右上角的小牌子：在遊戲裡也看得到有沒有連著 */
  function netBadge(){
    let b = $("netB"); const on = netUi.st !== "off";
    if(!on){ if(b) b.remove(); return; }
    if(!b){ b = document.createElement("button"); b.id = "netB"; b.className = "netB"; b.addEventListener("click", () => { SFX.tap(); go("home"); }); document.body.appendChild(b); }
    const ok = live();
    b.className = "netB" + (ok ? " on" : "");
    b.innerHTML = ok ? `<span class="nbC">${sprite(mate.cat, "happy")}</span><span>${esc(mate.name)}</span>` : `<i></i><span>${netUi.st === "hosting" ? "等朋友加入" : "連線中…"}</span>`;
  }

  /* ---------- 喵喵鍵盤（ime.js）：設定從小窩抄來，拿掉背景照片和游標 ---------- */
  const KB_THEMES = [["strawberry","草莓牛奶","#fff0f3","#f28ba3"],["milktea","奶茶","#f3e6d8","#b98560"],["mint","薄荷","#e6f5ee","#6cc49d"],["lavender","薰衣草","#f0ecfb","#a58be8"],["night","夜空","#2e3150","#ffc94d"],
    ["peach","蜜桃","#ffeee4","#ff9f7a"],["sky","天空藍","#e8f3fd","#7fb5ee"],["cream","奶油","#fbf6ec","#5a3b2e"],["tuxedo","黑白賓士貓","#ececec","#222222"],["matcha","抹茶","#eef2df","#93ad55"]];
  const KB_ANIMS = [["jelly","果凍彈跳"],["paw","貓掌蓋章"],["hearts","愛心爆炸"],["jump","跳跳落地"],["spin","旋轉星星"],["peek","貓咪探頭"],["ripple","波紋擴散"]];
  const KB_TOGS = [["mw_kbvib","按鍵震動"],["mw_kbpop","按鍵放大預覽"],["mw_kbsmart","智慧觸控（猜下一個注音）"],["mw_kbhint","微微提示下一個注音"],["mw_kbnum","長按第一排打數字"]];
  const kbPrefs = () => ({ preview: store.get("mw_kbpop")!=="0", altnum: store.get("mw_kbnum")!=="0", smart: store.get("mw_kbsmart")!=="0", hint: store.get("mw_kbhint")!=="0" });
  function applyKb(){ const b = document.body; b.dataset.kb = store.get("mw_kb") || "strawberry"; b.dataset.kbsize = store.get("mw_kbsize") || "m"; if(store.get("mw_kbline") === "0") b.dataset.kbline = "0"; else delete b.dataset.kbline; }
  /* 震動：Android 用 vibrate；iPhone 用「開關」的小技巧 */
  let hapLabel = null;
  function setupHaptic(){ try{ const inp=document.createElement("input"); inp.type="checkbox"; inp.setAttribute("switch",""); inp.id="hapSw"; const lab=document.createElement("label"); lab.htmlFor="hapSw"; const w=document.createElement("div"); w.setAttribute("aria-hidden","true"); w.style.cssText="position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none"; w.append(inp,lab); document.body.appendChild(w); hapLabel=lab; }catch(e){} }
  function haptic(){ try{ if(typeof navigator.vibrate==="function"){ navigator.vibrate(12); return; } if(hapLabel) hapLabel.click(); }catch(e){} }
  const kbSndHtml = () => { const cur = SFX.kbStyle(), E = Object.entries(SFX.KB_SOUNDS), btn = ([k,n]) => `<button data-snd="${k}" class="${cur===k?"on":""}">${k==="off"?"":`<i class="kbWave"><b></b><b></b><b></b></i>`}${n}</button>`;
    return `<div class="kbSnd">${[["off","關"]].concat(E.filter(([,v])=>!v.real).map(([k,v])=>[k,v.n])).map(btn).join("")}</div>
    <div class="kbSndSub">真的鍵盤</div><div class="kbSnd">${E.filter(([,v])=>v.real).map(([k,v])=>[k,v.n]).map(btn).join("")}</div>
    <div class="kbOpt"><span>音量</span><div class="seg" data-kbvol>${[["s","小"],["m","中"],["l","大"]].map(([v,n])=>`<button data-v="${v}" class="${(store.get("mw_kbvol")||"m")===v?"on":""}">${n}</button>`).join("")}</div></div>`; };
  function kbSndBind(root){
    root.querySelectorAll("[data-snd]").forEach(b=>b.addEventListener("click", ()=>{ const k = b.dataset.snd; store.set("mw_kbsfx", k); store.set("mw_kbsnd", k==="off"?"0":"1"); root.querySelectorAll("[data-snd]").forEach(x=>x.classList.toggle("on", x===b));
      if(k!=="off"){ SFX.kbWarm(); SFX.kb("key", k); setTimeout(()=>SFX.kb("key", k), 130); setTimeout(()=>SFX.kb("pick", k), 300); b.classList.remove("play"); void b.offsetWidth; b.classList.add("play"); } }));
    const vs = root.querySelector("[data-kbvol]"); if(vs) vs.querySelectorAll("[data-v]").forEach(b=>b.addEventListener("click", ()=>{ store.set("mw_kbvol", b.dataset.v); vs.querySelectorAll("button").forEach(x=>x.classList.toggle("on", x===b)); SFX.kb("key"); setTimeout(()=>SFX.kb("key"), 120); }));
  }
  function kbQuickSettings(host, close, redraw){
    host.innerHTML = `<h4>按鍵聲音</h4>${kbSndHtml()}
      <h4>手感</h4>
      <div class="kbOpt"><span>按鍵大小</span><div class="seg" data-kbsz>${[["s","小"],["m","中"],["l","大"]].map(([v,n])=>`<button data-v="${v}" class="${(store.get("mw_kbsize")||"m")===v?"on":""}">${n}</button>`).join("")}</div></div>
      ${KB_TOGS.map(([k,n])=>`<div class="kbOpt"><span>${n}</span><button class="tog ${store.get(k)!=="0"?"on":""}" data-tog="${k}"><i></i></button></div>`).join("")}
      <div class="kbOpt"><span>按鍵框線</span><button class="tog ${store.get("mw_kbline")!=="0"?"on":""}" data-tog="mw_kbline"><i></i></button></div>
      <h4>配色</h4><div class="isThm">${KB_THEMES.map(([id,n,bg,ac])=>`<button data-t="${id}" class="${(store.get("mw_kb")||"strawberry")===id?"on":""}"><span class="sw" style="background:${bg}"><i style="background:${ac}"></i></span>${n}</button>`).join("")}</div>
      <h4>打字動畫</h4><div class="isAnm">${KB_ANIMS.map(([id,n])=>`<button data-a="${id}" class="${(store.get("mw_anim")||"jelly")===id?"on":""}">${n}</button>`).join("")}</div>`;
    kbSndBind(host);
    host.querySelectorAll("[data-kbsz] [data-v]").forEach(b=>b.addEventListener("click", ()=>{ store.set("mw_kbsize", b.dataset.v); applyKb(); SFX.kb("key"); host.querySelectorAll("[data-kbsz] button").forEach(x=>x.classList.toggle("on", x===b)); redraw(); }));
    host.querySelectorAll("[data-tog]").forEach(b=>b.addEventListener("click", ()=>{ const k = b.dataset.tog, on = store.get(k)==="0"; store.set(k, on?"1":"0"); b.classList.toggle("on", on); SFX.kb("key"); if(k==="mw_kbvib" && on) haptic(); if(k==="mw_kbnum"||k==="mw_kbhint") redraw(); if(k==="mw_kbline") applyKb(); }));
    host.querySelectorAll(".isThm [data-t]").forEach(b=>b.addEventListener("click", ()=>{ store.set("mw_kb", b.dataset.t); applyKb(); host.querySelectorAll(".isThm button").forEach(x=>x.classList.toggle("on", x===b)); SFX.kb("pick"); }));
    host.querySelectorAll(".isAnm [data-a]").forEach(b=>b.addEventListener("click", ()=>{ store.set("mw_anim", b.dataset.a); host.querySelectorAll(".isAnm button").forEach(x=>x.classList.toggle("on", x===b)); SFX.kb("key"); }));
  }
  function kbArt(){ const p=Pix.palOf(me.cat||"orange"); return { paw: icon("bigpaw",{F:p.Y,O:p.O,P:'#f7a7b8'}), heart: icon("heart"), star: icon("star"), cat: sprite(me.cat||"orange","happy"), mic: icon("mic"), gear: icon("gear") }; }
  const keyboard = (host, o) => typeof IME !== "undefined" ? IME.mount(host, Object.assign({ dictUrl:"zhuyin.txt", prefs: kbPrefs, settings: kbQuickSettings, haptic: ()=>{ if(store.get("mw_kbvib")!=="0") haptic(); }, anim: ()=>store.get("mw_anim")||"jelly", art: kbArt(), phrases: [], kaomoji: null, mascot: sprite(me.cat||"orange","loaf"),
    fx: (k)=>SFX.kb(k) }, o)) : null;

  /* ---------- 給遊戲用的 ctx（跟小窩的一樣，連線的部分換成兩支手機直接連） ---------- */
  const noop = () => {};
  const partner = () => live() ? mate : null;
  const nameOf = u => u === me.uid ? (me.name || "我") : (mate && u === mate.user_id ? mate.name : "朋友");
  const catOf = u => u === me.uid ? (me.cat || "orange") : (mate && u === mate.user_id ? mate.cat : "white");
  const ctx = {
    get me(){ return me }, partner, isOnline: u => !!(live() && mate && u === mate.user_id), isBusy: () => false,
    nameOf, catOf, players: () => (live() ? [me.uid, mate.user_id] : [me.uid]).sort(),
    sprite, icon, SFX, burst, toast, floatSvg, esc, keyboard,
    getState: sGet, update: sUpdate, onState, rawGetState: sGet, rawOnState: onState,
    notifyPartner: async () => {}, say: async () => false,
    rpc: async () => null,                       /* 排行榜要伺服器，先不做 */
    broadcast: p => { if(live()) NET.send({ t: "bc", p: Object.assign({ from: me.uid }, p) }); },
    onBroadcast: h => { bcSubs.push(h); return () => { const i = bcSubs.indexOf(h); if(i >= 0) bcSubs.splice(i, 1); }; },
    onPresence: h => { presSubs.push(h); return () => { const i = presSubs.indexOf(h); if(i >= 0) presSubs.splice(i, 1); }; },
    onMembers: h => { memSubs.push(h); return () => { const i = memSubs.indexOf(h); if(i >= 0) memSubs.splice(i, 1); }; },
    lvPlay: noop,
    mode: () => "bestie", pw: () => "朋友", isAdmin: () => false, testAll: () => false,
    back: () => go("home")
  };

  /* ---- 重新開一局要兩個人都同意（從小窩抄來） ---- */
  const RS = {};
  ctx.restartable = (id, o) => {
    const r = RS[id] = Object.assign({ seen: "" }, o);
    r.un = onState("rq_" + id, st => rqPaint(id, st));
    sGet("rq_" + id).then(c => rqPaint(id, c ? c.state : null)).catch(()=>{});
    return () => { if(RS[id] === r){ r.un && r.un(); delete RS[id]; rqBar(null); } };
  };
  ctx.askRestart = async id => {
    const o = RS[id]; if(!o) return; const p = partner();
    if(o.done() || !p){ await o.run(); return; }
    const cur = await sGet("rq_" + id).catch(()=>null), rq = cur && cur.state;
    if(rq && rq.st === "ask" && Date.now() - rq.at < 864e5){
      if(rq.by === me.uid){ toast(`還在等 ${esc(p.name)} 同意喔～`); return; }
      return rqAnswer(id, true);
    }
    await sUpdate("rq_" + id, () => ({ st:"ask", by: me.uid, at: Date.now() }));
    toast(`已經問 ${esc(p.name)} 了，ta 同意就會重新開始`);
  };
  async function rqAnswer(id, yes){
    const o = RS[id]; if(!o) return;
    const ns = await sUpdate("rq_" + id, st => (!st || st.st !== "ask") ? undefined : { st: yes ? "ok" : "no", by: st.by, at: st.at, ans: me.uid, t: Date.now() });
    if(!ns) return;
    if(yes){ SFX.select(); await o.run(); toast("重新開始囉！"); } else toast("好，繼續玩這局～");
  }
  function rqPaint(id, rq){
    const o = RS[id]; if(!o) return;
    const key = rq ? rq.st + rq.at : "";
    if(!rq || Date.now() - rq.at > 864e5 || (rq.st === "ask" && o.done() && rq.by !== me.uid)){ rqBar(null); return; }
    if(rq.st === "ask"){
      if(rq.by === me.uid) rqBar(id, `等 ${esc(mate ? mate.name : "朋友")} 同意重新開始…`, [["取消", "cancel"]]);
      else rqBar(id, `${sprite(catOf(rq.by), "wave")}<span><b>${esc(nameOf(rq.by))}</b> 想重新開一局，同意嗎？</span>`, [["同意", "yes"], ["繼續玩", "no"]]);
    } else {
      rqBar(null);
      if(rq.by === me.uid && o.seen !== key && Date.now() - (rq.t||0) < 6e4){
        toast(rq.st === "ok" ? `${esc(nameOf(rq.ans))} 同意了，重新開始囉！` : `${esc(nameOf(rq.ans))} 想先把這局玩完喔～`);
      }
    }
    o.seen = key;
  }
  function rqBar(id, html, btns){
    let b = $("rqBar"); if(!id){ if(b) b.remove(); return; }
    if(!b){ b = document.createElement("div"); b.id = "rqBar"; b.className = "rqBar"; document.body.appendChild(b); }
    b.innerHTML = `<div class="rqTxt">${html}</div><div class="rqBtns">${btns.map(([t,k])=>`<button data-k="${k}" class="${k}">${t}</button>`).join("")}</div>`;
    b.querySelectorAll("button").forEach(x => x.addEventListener("click", async () => { SFX.tap(); const k = x.dataset.k;
      if(k === "cancel"){ await sUpdate("rq_" + id, st => st && st.st === "ask" && st.by === me.uid ? { st:"cancel", by: st.by, at: st.at, t: Date.now() } : undefined); rqBar(null); }
      else rqAnswer(id, k === "yes"); }));
  }

  /* ---- 打字框＋下面停靠的喵喵鍵盤（你畫我猜用，從小窩抄來） ---- */
  function caretField(input, max){
    if(input._cf) return input._cf;
    input.setAttribute("inputmode", "none"); input.setAttribute("autocomplete", "off"); input.setAttribute("autocorrect", "off"); input.setAttribute("spellcheck", "false");
    if(max) input.maxLength = max;
    const caret = () => { const n = input.value.length; let a = input.selectionStart, b = input.selectionEnd; if(a==null || (document.activeElement!==input && !input._touched)) a = b = n; return [Math.min(a,n), Math.min(b,n)]; };
    const keep = () => { if(document.activeElement!==input){ try{ input.focus({ preventScroll:true }); }catch(e){} } };
    const fire = () => input.dispatchEvent(new Event("input", { bubbles:true }));
    input.addEventListener("pointerdown", ()=>{ input._touched = true; });
    input.classList.add("nativeCaret");
    const fld = {
      el: input,
      get value(){ return input.value; },
      set value(v){ input.value = v; input._touched = false; },
      before(){ return input.value.slice(0, caret()[0]); },
      insert(t){ const [a,b] = caret(); if(max){ const room = max - (input.value.length - (b-a)); if(room <= 0) return; t = [...t].slice(0, room).join(""); } input.setRangeText(t, a, b, "end"); keep(); fire(); },
      del(){ const [a,b] = caret(); if(a!==b){ input.setRangeText("", a, b, "end"); keep(); fire(); return; } if(a===0) return;
        const last = [...input.value.slice(0, a)].pop() || ""; input.setRangeText("", a - last.length, a, "end"); keep(); fire(); },
      focus: keep,
    };
    input._cf = fld; return fld;
  }
  let dock = null;
  function dockKeyboard(fld, o){
    o = o || {};
    const wrap = fld.el.parentElement; if(wrap && getComputedStyle(wrap).position === "static") wrap.style.position = "relative";
    let swap = null;
    const sysMode = () => store.get("mw_sysKb") === "1";
    const showSwap = on => { if(on && !swap){ swap = document.createElement("button"); swap.type = "button"; swap.className = "kbSwap"; swap.title = "換回喵喵鍵盤"; swap.innerHTML = icon("keys");
        swap.addEventListener("click", e => { e.preventDefault(); store.set("mw_sysKb", "0"); fld.el.setAttribute("inputmode", "none"); fld.el.blur(); showSwap(false); open(); }); wrap.appendChild(swap); }
      if(!on && swap){ swap.remove(); swap = null; } };
    const applyMode = () => { if(sysMode()){ fld.el.removeAttribute("inputmode"); showSwap(true); } else { fld.el.setAttribute("inputmode", "none"); showSwap(false); } };
    function close(){ if(dock && dock.fld === fld){ dock.host.remove(); dock = null; document.body.classList.remove("dockKb"); document.body.style.removeProperty("--dockH"); if(o.onClose) o.onClose(); } }
    function open(){
      if(sysMode()){ applyMode(); return; }
      if(dock && dock.fld === fld) { fld.focus(); return; }
      if(dock) dock.close();
      const host = document.createElement("div"); host.className = "dockKbHost"; document.body.appendChild(host);
      const kb = IME.mount(host, { dictUrl:"zhuyin.txt", prefs: kbPrefs, settings: kbQuickSettings, haptic: ()=>{ if(store.get("mw_kbvib")!=="0") haptic(); }, textBefore: ()=>fld.before(), field: ()=>fld.el, mascot: sprite(me.cat||"orange","loaf"),
        anim: ()=>store.get("mw_anim")||"jelly", art: kbArt(), phrases: o.phrases || [], kaomoji: null, enterLabel: o.enterLabel || "完成", startMode: o.startMode, startCaps: o.startCaps,
        commit: t => fld.insert(t), backspace: () => fld.del(), send: () => { if(o.onEnter) o.onEnter(); else close(); },
        hide: () => close(), toSys: () => { store.set("mw_sysKb", "1"); close(); applyMode(); try{ fld.el.focus(); }catch(e){} toast("換成手機鍵盤了，想換回來按框框旁邊的鍵盤圖示"); },
        fx: (k) => SFX.kb(k) });
      dock = { host, kb, fld, close };
      const watch = setInterval(() => { if(!dock || dock.fld !== fld){ clearInterval(watch); return; } if(!fld.el.isConnected){ clearInterval(watch); close(); } }, 400);
      document.body.classList.add("dockKb");
      requestAnimationFrame(() => { document.body.style.setProperty("--dockH", host.offsetHeight + "px"); fld.focus();
        const room = window.innerHeight - host.offsetHeight - 16, par = fld.el.parentElement;
        const tgt = par && par !== document.body && par.querySelector("button") && par.getBoundingClientRect().height <= room ? par : fld.el;
        const r = tgt.getBoundingClientRect(), top = window.innerHeight - host.offsetHeight; if(r.bottom > top - 8) window.scrollBy({ top: Math.min(r.bottom - top + 16, Math.max(0, r.top - 8)), behavior: "smooth" }); });
    }
    applyMode();
    fld.el.addEventListener("click", () => { if(!sysMode()) open(); });
    fld.el.addEventListener("keydown", e => { if(sysMode() && e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && o.onEnter){ e.preventDefault(); o.onEnter(); } });
    return { open, close, composing: () => !!(dock && dock.fld === fld && dock.kb.composing()), flush: () => { if(dock && dock.fld === fld) dock.kb.flush(); }, isOpen: () => !!(dock && dock.fld === fld) };
  }
  ctx.caretField = caretField; ctx.dockKeyboard = dockKeyboard;

  function registerGame(g){ games.push(g); }

  /* ---------- 畫面 ---------- */
  function go(r){ if(location.hash !== "#" + r) location.hash = r; else render(); }
  function leaveGame(){ if(dock) dock.close(); const ib = $("invBar"); if(ib) ib.remove(); if(curGame && curGame.unmount){ try{ curGame.unmount(); }catch(e){ console.error(e); } } curGame = null; }

  function cardArt(g){
    if(typeof g.art === "function"){ try{ return g.art(); }catch(e){} }
    if(window.GameArt && GameArt[g.id]){ try{ return `<span class="ga">${GameArt[g.id]()}</span>`; }catch(e){} }
    if(typeof g.icon === "function"){ try{ return g.icon(); }catch(e){} }
    return sprite(me.cat, "happy");
  }

  const PAIR = new Set(["gomoku","chess","banqi","battleship","bingo","draw","pool"]);
  const card = g => { const pair = PAIR.has(g.id), lock = pair && !live();
    return `<button class="gcard${lock ? " lock" : ""}" data-g="${esc(g.id)}"><span class="gi">${cardArt(g)}</span><span class="gn">${esc(g.name)}</span><span class="gd">${esc(g.desc || "")}</span>${lock ? `<span class="gLock">${icon("lock")}先連線</span>` : ""}</button>`; };

  function roomHtml(){
    const st = netUi.st, codeBig = c => `<div class="rmCode">${[...c].map(x => `<b>${esc(x)}</b>`).join("")}</div>`;
    if(st === "on" && live()) return `<div class="rmOn"><div class="rmPair"><span>${sprite(me.cat, "happy")}<em>${esc(me.name)}</em></span><i>${icon("heart")}</i><span>${sprite(mate.cat, "happy")}<em>${esc(mate.name)}</em></span></div>
      <p class="rmMsg">連上了！選一個下面的雙人遊戲一起玩吧</p><button class="btn sub" id="rmLeave">離開房間</button></div>`;
    if(st === "hosting" || st === "opening") return `<div class="rmWait">${st === "opening" ? `<p class="rmMsg">正在開房間…</p>` : `<p class="rmMsg">把房間碼傳給朋友：</p>${codeBig(netUi.code)}
      <button class="btn mint" id="rmShare">${icon("mail")}<span>傳給朋友</span></button><p class="rmTip">朋友打開這個網站，按「加入房間」輸入房間碼就可以了</p>`}
      <div class="rmWaitCat">${sprite(me.cat, "sleep")}<span>等朋友加入中…</span></div><button class="btn sub" id="rmLeave">取消</button></div>`;
    if(st === "joining" || st === "lost") return `<div class="rmWait"><p class="rmMsg">${st === "lost" ? "斷線了，正在重新連線…" : "正在連到房間"}</p>${codeBig(netUi.code)}<div class="rmWaitCat">${sprite(me.cat, "normal")}<span>連線中…</span></div><button class="btn sub" id="rmLeave">取消</button></div>`;
    return `<div class="rmOff">
      <div class="rmMe"><span class="rmMeCat">${sprite(me.cat, "happy")}</span><label>我的名字<input id="rmName" maxlength="8" value="${esc(me.name)}" placeholder="我"></label></div>
      <div class="rmCats">${Pix.COLORS.map(c => `<button data-cat="${c}" class="${c === me.cat ? "on" : ""}" aria-label="${esc(Pix.CNAME && Pix.CNAME[c] || c)}">${sprite(c, "happy")}</button>`).join("")}</div>
      ${netUi.err ? `<p class="rmErr">${esc(netUi.err)}</p>` : ""}
      <div class="rmBtns"><button class="btn" id="rmHost">開房間</button><button class="btn mint" id="rmJoinB">加入房間</button></div>
      <div class="rmJoin hidden" id="rmJoinBox"><input id="rmCode" maxlength="5" placeholder="輸入 5 個字的房間碼" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" id="rmGo">加入</button></div>
      <p class="rmTip">兩支手機直接連，不用登入。一個人開房間，另一個人輸入房間碼。</p></div>`;
  }
  function bindRoom(box){
    const q = s => box.querySelector(s);
    if(q("#rmLeave")) q("#rmLeave").addEventListener("click", () => { SFX.tap(); leaveRoom(); });
    if(q("#rmShare")) q("#rmShare").addEventListener("click", async () => { SFX.tap();
      const url = location.origin + location.pathname, txt = `來喵喵小小窩一起玩！房間碼：${netUi.code}\n${url}`;
      try{ if(navigator.share){ await navigator.share({ text: txt }); return; } }catch(e){ return; }
      try{ await navigator.clipboard.writeText(txt); toast("複製好了，貼給朋友吧"); }catch(e){ toast("房間碼：" + esc(netUi.code)); } });
    const nm = q("#rmName");
    const saveName = () => { if(nm){ me.name = nm.value.trim().slice(0, 8) || "我"; store.set("mg_name", me.name); } };
    if(nm) nm.addEventListener("change", () => { me.name = nm.value.trim().slice(0, 8) || "我"; store.set("mg_name", me.name); });
    box.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { SFX.tap(); saveName(); me.cat = b.dataset.cat; store.set("mg_cat", me.cat);
      box.innerHTML = roomHtml(); bindRoom(box); const hc = document.querySelector(".hc.big"); if(hc) hc.innerHTML = sprite(me.cat, "wave"); }));
    if(q("#rmHost")) q("#rmHost").addEventListener("click", () => { SFX.select(); saveName(); openRoom(); });
    if(q("#rmJoinB")) q("#rmJoinB").addEventListener("click", () => { SFX.tap(); saveName(); q("#rmJoinBox").classList.remove("hidden"); q("#rmCode").focus(); });
    const go2 = () => { const c = q("#rmCode").value.toUpperCase().replace(/[^A-Z0-9]/g, ""); if(c.length !== 5){ toast("房間碼是 5 個字喔"); return; } SFX.select(); saveName(); joinRoom(c); };
    if(q("#rmGo")) q("#rmGo").addEventListener("click", go2);
    if(q("#rmCode")) q("#rmCode").addEventListener("keydown", e => { if(e.key === "Enter") go2(); });
  }

  function viewHome(v){
    const list = games.filter(g => !g.wip), solo = list.filter(g => !PAIR.has(g.id)), duo = list.filter(g => PAIR.has(g.id));
    v.innerHTML = `
      <section class="box hero">
        <div class="heroCats"><span class="hc bob">${sprite("calico","happy")}</span><span class="hc big bob2">${sprite(me.cat,"wave")}</span><span class="hc bob">${sprite("white","happy")}</span></div>
        <h1 class="heroT">${esc(SITE)}</h1>
        <p class="heroS">喵喵小窩人太多、暫時擠不進去嗎？<br>先來這裡玩小遊戲吧！不用登入喔</p>
      </section>
      <div class="secT">${icon("play")}<span>一個人玩</span></div>
      <div class="games">${solo.map(card).join("")}</div>
      <div class="secT">${icon("heart")}<span>兩個人一起玩</span></div>
      <section class="box room" id="roomBox">${roomHtml()}</section>
      <div class="games">${duo.map(card).join("")}</div>
      <div class="foot">
        <button class="btn sub" id="bSnd">${icon(SFX.on ? "note" : "pause")}<span>音效：${SFX.on ? "開" : "關"}</span></button>
        <a class="btn sub" href="about.html">${icon("memo")}<span>網站聲明</span></a>
      </div>`;
    v.querySelectorAll("[data-g]").forEach(b => b.addEventListener("click", () => {
      if(PAIR.has(b.dataset.g) && !live()){ SFX.tap(); toast("要先跟朋友連線才能玩喔"); $("roomBox").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
      SFX.tap(); go("game/" + b.dataset.g); }));
    $("bSnd").addEventListener("click", () => { SFX.toggle(); render(); });
    bindRoom($("roomBox"));
    /* 連線狀態變了：只換房間那一格和雙人遊戲卡片，不要整頁重畫（不然會跳回最上面，看不到房間碼） */
    let last = netUi.st + live() + netUi.err;
    roomUiHook = () => { const box = $("roomBox"); if(!box) return; const k = netUi.st + live() + netUi.err; if(k === last) return; last = k;
      box.innerHTML = roomHtml(); bindRoom(box);
      v.querySelectorAll("[data-g]").forEach(c => { if(!PAIR.has(c.dataset.g)) return; const lock = !live(); c.classList.toggle("lock", lock);
        const t = c.querySelector(".gLock"); if(lock && !t) c.insertAdjacentHTML("beforeend", `<span class="gLock">${icon("lock")}先連線</span>`); if(!lock && t) t.remove(); }); };
  }

  function viewGame(v, id){
    const g = games.find(x => x.id === id);
    if(!g){ go("home"); return; }
    v.innerHTML = `<div class="gtop"><button class="btn sub" id="bBack">◀ 回大廳</button><span class="gname">${esc(g.name)}</span></div><div id="gArea"></div>`;
    $("bBack").addEventListener("click", () => { SFX.tap(); go("home"); });
    curGame = g; roomUiHook = () => {};
    stat("/game/" + g.id, g.name + (PAIR.has(g.id) || (g.id === "typing" && live()) ? "（雙人）" : ""));
    if(PAIR.has(g.id) && live()) NET.send({ t: "nav", g: g.id });
    try{ g.mount($("gArea"), ctx); }catch(e){ console.error(e); $("gArea").innerHTML = `<div class="box pad">這個遊戲出了點問題，請回大廳再試一次</div>`; }
  }

  function render(){
    leaveGame();
    const r = (location.hash || "#home").slice(1), v = $("view");
    document.body.dataset.route = r.startsWith("game/") ? "game" : "home";
    window.scrollTo(0, 0);
    if(r.startsWith("game/")) viewGame(v, decodeURIComponent(r.slice(5)));
    else viewHome(v);
  }

  function start(){
    applyKb(); setupHaptic(); resumeRoom();
    stat("/", SITE);
    window.addEventListener("hashchange", render);
    render();
    if("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  return { start, registerGame, ctx };
})();
