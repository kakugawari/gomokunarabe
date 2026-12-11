/*!
 * app.js — 五目ならべの画面まわり (音・盤の描画・操作・設定)。
 * 盤の判定と CPU は core.js (window.Core)。
 */
{
const N=window.Core.N,HOSHI=[3,7,11],LV=['よわい','ふつう','つよい'];
const $=s=>document.querySelector(s);
const cv=$('#cv'),ctx=cv.getContext('2d'),stage=$('#stage');
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
let cfg={mode:'cpu',level:1,human:1,tap:2,sound:1},stats={};
try{const s=JSON.parse(localStorage.getItem('gomoku-v1')||'{}');if(s.cfg)Object.assign(cfg,s.cfg);if(s.stats)stats=s.stats}catch(e){}
const save=()=>{try{localStorage.setItem('gomoku-v1',JSON.stringify({cfg,stats}))}catch(e){}};

/* ---------- 音(Web Audioで合成) ---------- */
let ac=null,master=null,nbuf=null;
function audio(){
  if(!cfg.sound)return null;
  if(!ac){try{ac=new(window.AudioContext||window.webkitAudioContext)();master=ac.createDynamicsCompressor();master.threshold.value=-12;master.ratio.value=4;const o=ac.createGain();o.gain.value=.9;master.connect(o);o.connect(ac.destination);
    const len=ac.sampleRate*.6|0;nbuf=ac.createBuffer(1,len,ac.sampleRate);const d=nbuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1}catch(e){ac=null;return null}}
  if(ac.state==='suspended')ac.resume().catch(()=>{});
  return ac;
}
function nz(t,dur,type,f,q,gain){const s=ac.createBufferSource();s.buffer=nbuf;const fl=ac.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;const v=ac.createGain();v.gain.setValueAtTime(gain,t);v.gain.exponentialRampToValueAtTime(.0001,t+dur);s.connect(fl);fl.connect(v);v.connect(master);s.start(t,Math.random()*.4);s.stop(t+dur+.02)}
function tn(t,f0,f1,dur,gain,type){const o=ac.createOscillator();o.type=type||'sine';o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);const v=ac.createGain();v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(gain,t+.0015);v.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(v);v.connect(master);o.start(t);o.stop(t+dur+.02)}
const snd={
  place(white){if(!audio())return;const t=ac.currentTime+.004,k=.93+Math.random()*.14,f=(white?1320:1120)*k;
    nz(t,.009,'highpass',3000*k,.7,1);            // 石が盤を打つ「パチ」
    nz(t,.045,'bandpass',2100*k,3,.32);           // 石そのものの響き
    tn(t,f,f*.985,.075,.3);tn(t,f*2.31,f*2.29,.05,.13);tn(t,f*3.72,f*3.7,.03,.06);
    tn(t,210*k,92,.08,.42);                        // 盤の厚み
    nz(t,.13,'lowpass',620,.9,.24)},               // 榧の胴鳴り
  tick(){if(!audio())return;const t=ac.currentTime;nz(t,.016,'bandpass',3400+Math.random()*700,4,.16);tn(t,2500,2400,.018,.035)},
  jara(){if(!audio())return;const t=ac.currentTime;for(let i=0;i<10;i++){const u=t+Math.random()*.26;nz(u,.016,'bandpass',2500+Math.random()*2400,5,.07+Math.random()*.1);tn(u,1700+Math.random()*1600,1650,.02,.025)}},
  win(){if(!audio())return;const t=ac.currentTime+.05;for(let i=0;i<2;i++){const u=t+i*.3;nz(u,.018,'highpass',1900,.6,.8);tn(u,900,880,.22,.24,'triangle');tn(u,2010,1990,.1,.09)}},
  lose(){if(!audio())return;const t=ac.currentTime+.05;tn(t,330,322,.6,.14,'triangle');tn(t+.28,262,255,.8,.12,'triangle')}
};

/* ---------- 盤の判定と CPU は core.js ---------- */
const {at,run,think,winLine}=window.Core;
/* ---------- 描画 ---------- */
let size=0,dpr=1,cell=0,mg=0,boardImg=null,spB=[],spW=[],spS=null,R=0;
function rnd(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function buildBoard(){
  const W=cv.width,c=document.createElement('canvas');c.width=c.height=W;const g=c.getContext('2d'),r=rnd(11);
  const lg=g.createLinearGradient(0,0,W*.3,W);lg.addColorStop(0,'#ecc985');lg.addColorStop(.55,'#e2b76c');lg.addColorStop(1,'#d5a75b');g.fillStyle=lg;g.fillRect(0,0,W,W);
  for(let k=0;k<14;k++){g.fillStyle=`rgba(${r()<.5?'170,110,45':'255,236,190'},${.03+r()*.05})`;g.fillRect(r()*W,0,(8+r()*40)*dpr,W)}
  for(let k=0;k<170;k++){const x=r()*W,amp=(1+r()*5)*dpr,ph=r()*7,fr=1+r()*2;g.strokeStyle=`rgba(140,85,32,${.05+r()*.13})`;g.lineWidth=(.35+r()*1.3)*dpr;g.beginPath();
    for(let y=0;y<=W;y+=W/24)g.lineTo(x+Math.sin(y/W*Math.PI*fr+ph)*amp,y);g.stroke()}
  const vg=g.createRadialGradient(W/2,W/2,W*.3,W/2,W/2,W*.75);vg.addColorStop(0,'rgba(80,45,10,0)');vg.addColorStop(1,'rgba(80,45,10,.22)');g.fillStyle=vg;g.fillRect(0,0,W,W);
  const sh=g.createLinearGradient(0,0,W,W);sh.addColorStop(0,'rgba(255,250,230,.12)');sh.addColorStop(.5,'rgba(255,250,230,0)');g.fillStyle=sh;g.fillRect(0,0,W,W);
  g.strokeStyle='rgba(32,19,8,.82)';g.lineWidth=Math.max(1,.9*dpr);const a=mg*dpr,e=(mg+(N-1)*cell)*dpr;
  g.beginPath();for(let k=0;k<N;k++){const p=Math.round((mg+k*cell)*dpr)+.5;g.moveTo(a,p);g.lineTo(e,p);g.moveTo(p,a);g.lineTo(p,e)}g.stroke();
  g.lineWidth=2*dpr;g.strokeRect(Math.round(a)+.5,Math.round(a)+.5,Math.round(e-a),Math.round(e-a));
  g.fillStyle='rgba(32,19,8,.9)';for(const y of HOSHI)for(const x of HOSHI){if((x===7)!==(y===7))continue;g.beginPath();g.arc(Math.round((mg+x*cell)*dpr)+.5,Math.round((mg+y*cell)*dpr)+.5,Math.max(2.2*dpr,cell*.1*dpr),0,7);g.fill()}
  boardImg=c;
}
function stone(white,seed){
  const r=rnd(seed),c=document.createElement('canvas'),S=Math.ceil(R*2+4);c.width=c.height=S;const g=c.getContext('2d'),o=S/2;
  g.save();g.beginPath();g.arc(o,o,R,0,7);g.clip();
  const rg=g.createRadialGradient(o-R*.36,o-R*.42,R*.04,o,o,R*1.06);
  if(white){rg.addColorStop(0,'#ffffff');rg.addColorStop(.45,'#f5f2ea');rg.addColorStop(.85,'#ddd6c8');rg.addColorStop(1,'#bfb7a6')}
  else{rg.addColorStop(0,'#707070');rg.addColorStop(.17,'#3a3a3a');rg.addColorStop(.55,'#161616');rg.addColorStop(1,'#030303')}
  g.fillStyle=rg;g.fillRect(0,0,S,S);
  if(white){g.translate(o,o);g.rotate(r()*Math.PI);g.strokeStyle='rgba(165,148,120,.2)';g.lineWidth=Math.max(.5,.55*dpr);
    for(let k=-R;k<R;k+=R/(6+r()*3)){g.beginPath();g.moveTo(-R,k);g.quadraticCurveTo(0,k+R*.14,R,k);g.stroke()}g.setTransform(1,0,0,1,0,0)}
  const hl=g.createRadialGradient(o-R*.38,o-R*.45,0,o-R*.38,o-R*.45,R*.32);hl.addColorStop(0,`rgba(255,255,255,${white?.7:.28})`);hl.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=hl;g.fillRect(0,0,S,S);
  g.restore();g.beginPath();g.arc(o,o,R-.5*dpr,0,7);g.strokeStyle=white?'rgba(120,104,82,.35)':'rgba(255,255,255,.06)';g.lineWidth=dpr;g.stroke();
  return c;
}
function buildSprites(){
  R=cell*.47*dpr;spB=[stone(0,3),stone(0,9)];spW=[1,2,3,4].map(s=>stone(1,s*17));
  const c=document.createElement('canvas'),S=Math.ceil(R*3);c.width=c.height=S;const g=c.getContext('2d'),rg=g.createRadialGradient(S/2,S/2,R*.5,S/2,S/2,R*1.35);
  rg.addColorStop(0,'rgba(30,15,0,.5)');rg.addColorStop(1,'rgba(30,15,0,0)');g.fillStyle=rg;g.fillRect(0,0,S,S);spS=c;
}
function layout(){
  const r=stage.getBoundingClientRect(),d=Math.min(3,window.devicePixelRatio||1),s=Math.floor(Math.min(r.width,r.height-26,640));
  if(s<120||(s===size&&d===dpr))return;
  size=s;dpr=d;cv.style.width=cv.style.height=s+'px';cv.width=cv.height=Math.round(s*d);cell=s/(N-1+1.7);mg=cell*.85;buildBoard();buildSprites();draw();
}
const P=i=>[(mg+(i%N)*cell)*dpr,(mg+(i/N|0)*cell)*dpr];
let raf=0;
function loop(){if(!raf)raf=requestAnimationFrame(t=>{raf=0;if(draw(t))loop()})}
function draw(now){
  if(!boardImg)return false;now=now||performance.now();let more=false;
  ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(boardImg,0,0);
  const lift=i=>{if(RM||!G.anim||G.anim.i!==i)return 0;const p=(now-G.anim.t0)/150;if(p<1){more=true;return 1-p*p}return 0};
  for(let i=0;i<N*N;i++)if(G.b[i]){const[x,y]=P(i),l=lift(i),S=spS.width*(1+l*.2);ctx.globalAlpha=1-l*.4;ctx.drawImage(spS,x-S/2+R*.13*(1+l*2),y-S/2+R*.2*(1+l*2),S,S)}
  ctx.globalAlpha=1;
  for(let i=0;i<N*N;i++)if(G.b[i]){const[x,y]=P(i),l=lift(i),sp=G.b[i]===1?spB[i%2]:spW[(i*7)%4],S=sp.width*(1+l*.14);ctx.drawImage(sp,x-S/2,y-S/2-l*R*.2,S,S)}
  const last=G.hist[G.hist.length-1];
  if(last!==undefined&&!G.win){const[x,y]=P(last),m=R*.2;ctx.fillStyle=G.b[last]===1?'#e8613f':'#c8371e';ctx.beginPath();ctx.moveTo(x,y-m);ctx.lineTo(x+m,y);ctx.lineTo(x,y+m);ctx.lineTo(x-m,y);ctx.fill()}
  if(G.pending>=0&&!G.b[G.pending]){const[x,y]=P(G.pending),a=mg*dpr,e=(mg+(N-1)*cell)*dpr;
    ctx.strokeStyle='rgba(200,55,30,.45)';ctx.lineWidth=1.5*dpr;ctx.beginPath();ctx.moveTo(a,y);ctx.lineTo(e,y);ctx.moveTo(x,a);ctx.lineTo(x,e);ctx.stroke();
    const sp=G.turn===1?spB[0]:spW[0];ctx.globalAlpha=.55;ctx.drawImage(sp,x-sp.width/2,y-sp.width/2);ctx.globalAlpha=1}
  if(G.win){const p=RM?1:Math.max(0,Math.min(1,(now-G.winT)/520));if(p<1)more=true;const[x1,y1]=P(G.win[0]),[x2,y2]=P(G.win[1]);
    ctx.strokeStyle='rgba(208,64,36,.88)';ctx.lineCap='round';ctx.lineWidth=cell*.13*dpr;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1+(x2-x1)*p,y1+(y2-y1)*p);ctx.stroke()}
  return more;
}

/* ---------- 対局の進行 ---------- */
let G={b:new Int8Array(N*N),hist:[],turn:1,pending:-1,tok:0};
function newGame(sound){
  hideCard();
  G={b:new Int8Array(N*N),hist:[],turn:1,over:false,win:null,winner:-1,pending:-1,thinking:false,tok:G.tok+1,mode:cfg.mode,level:+cfg.level,human:+cfg.human,anim:null};
  if(sound)snd.jara();ui();draw();
  if(G.mode==='cpu'&&G.human!==1)cpuTurn();
}
const isCpu=()=>G.mode==='cpu';
const canHuman=()=>!G.over&&!G.thinking&&(!isCpu()||G.turn===G.human);
function place(i){
  G.b[i]=G.turn;G.hist.push(i);G.pending=-1;G.anim={i,t0:performance.now()};snd.place(G.turn===2);
  const w=winLine(G.b,i);
  if(w){G.over=true;G.win=w;G.winner=G.turn;G.winT=performance.now()+160;finish()}
  else if(G.hist.length===N*N){G.over=true;G.winner=0;finish()}
  else G.turn=3-G.turn;
  ui();loop();
  if(!G.over&&isCpu()&&G.turn!==G.human)cpuTurn();
}
function cpuTurn(){
  G.thinking=true;ui();const tok=G.tok,t0=performance.now();
  setTimeout(()=>{if(tok!==G.tok)return;const i=think(G);const wait=Math.max(0,380+Math.random()*320-(performance.now()-t0));
    setTimeout(()=>{if(tok!==G.tok)return;G.thinking=false;place(i)},wait)},50);
}
function finish(){
  let seal='和',title='引き分け',sub=`${G.hist.length}手、盤がうまりました`;
  if(G.winner){const n=G.hist.length,me=isCpu()?G.winner===G.human:true;
    if(isCpu()){title=me?'あなたの勝ち':'CPUの勝ち';seal=me?'勝':'負';sub=me?`${n}手で五つならびました`:`${n}手。つぎはきっと`}
    else{title=(G.winner===1?'黒':'白')+'の勝ち';seal='勝';sub=`${n}手で五つならびました`}
    setTimeout(()=>{me?snd.win():snd.lose()},200)}
  if(isCpu()){const k=G.level,s=stats[k]||(stats[k]={w:0,l:0,d:0});s[!G.winner?'d':G.winner===G.human?'w':'l']++;save()}
  $('#seal').textContent=seal;$('#ct').textContent=title;$('#cs').textContent=sub;
  const tok=G.tok;setTimeout(()=>{if(tok===G.tok&&G.over)$('#card').hidden=false},G.winner?900:300);
}
function hideCard(){$('#card').hidden=true;$('#peek').hidden=true}
function undo(){
  if(G.thinking||!G.hist.length)return;hideCard();
  do{const i=G.hist.pop();G.turn=G.b[i];G.b[i]=0}while(isCpu()&&G.turn!==G.human&&G.hist.length);
  G.over=false;G.win=null;G.winner=-1;G.pending=-1;G.anim=null;G.tok++;snd.tick();ui();draw();
  if(isCpu()&&G.turn!==G.human)cpuTurn();
}
function ui(){
  const cpu=isCpu(),hb=G.human===1;
  $('#nB').textContent=cpu?(hb?'あなた':'CPU'):'黒';$('#sB').textContent=cpu?(hb?'先手':'先手・'+LV[G.level]):'先手';
  $('#nW').textContent=cpu?(hb?'CPU':'あなた'):'白';$('#sW').textContent=cpu?(hb?'後手・'+LV[G.level]:'後手'):'後手';
  $('#pB').classList.toggle('on',!G.over&&G.turn===1);$('#pW').classList.toggle('on',!G.over&&G.turn===2);
  let m;
  if(G.over)m=G.winner?(cpu?(G.winner===G.human?'<b>あなたの勝ち</b>':'<b>CPUの勝ち</b>'):`<b>${G.winner===1?'黒':'白'}の勝ち</b>`):'<b>引き分け</b>';
  else if(G.thinking)m='CPUが考えています…';
  else{const who=cpu?'あなたの番':(G.turn===1?'黒の番':'白の番');
    m=`<b>${who}</b>・`+(cfg.tap==2?(G.pending>=0?'もう一度タップで置きます':'打ちたい場所をタップ'):'タップで置きます')}
  $('#msg').innerHTML=m;$('#undo').disabled=G.thinking||!G.hist.length||(cpu&&!G.hist.some((_,k)=>(k%2===0)===(G.human===1)));
}
cv.addEventListener('pointerdown',e=>{
  e.preventDefault();audio();if(!canHuman())return;
  const r=cv.getBoundingClientRect(),x=Math.round((e.clientX-r.left-mg)/cell),y=Math.round((e.clientY-r.top-mg)/cell);
  if(x<0||y<0||x>=N||y>=N)return;const i=y*N+x;
  if(G.b[i]){if(G.pending>=0){G.pending=-1;ui();draw()}return}
  if(cfg.tap==1||G.pending===i)place(i);else{G.pending=i;snd.tick();ui();draw()}
});
$('#undo').onclick=undo;
$('#new').onclick=()=>{audio();newGame(true)};
$('#again').onclick=$('#again2').onclick=()=>{audio();newGame(true)};
$('#look').onclick=()=>{$('#card').hidden=true;$('#peek').hidden=false};

/* ---------- 設定 ---------- */
const sheet=$('#sheet'),dim=$('#dim');
function syncSheet(){
  for(const s of document.querySelectorAll('.seg')){const k=s.dataset.k;for(const b of s.children)b.setAttribute('aria-pressed',String(b.dataset.v==String(cfg[k])))}
  for(const r of document.querySelectorAll('.cpuonly'))r.classList.toggle('off',cfg.mode!=='cpu');
  $('#tb').innerHTML=LV.map((n,k)=>{const s=stats[k]||{w:0,l:0,d:0};return`<tr><td>${n}</td><td>${s.w}</td><td>${s.l}</td><td>${s.d}</td></tr>`}).join('');
}
function openSheet(o){syncSheet();sheet.classList.toggle('open',o);dim.classList.toggle('open',o)}
$('#gear').onclick=()=>openSheet(true);dim.onclick=()=>openSheet(false);
for(const s of document.querySelectorAll('.seg'))s.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=s.dataset.k,v=b.dataset.v;
  cfg[k]=k==='mode'?v:+v;save();syncSheet();if(k==='sound'&&cfg.sound)snd.tick();if(k==='tap'){G.pending=-1;ui();draw()}});
$('#apply').onclick=()=>{audio();openSheet(false);newGame(true)};
$('#reset').onclick=()=>{stats={};save();syncSheet()};

new ResizeObserver(layout).observe(stage);
window.addEventListener('resize',layout);
newGame(false);layout();

// ホーム画面に入れたとき、ネットにつながらなくても開けるようにする (sw.js)
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});

// 自動テストから中身をのぞくための入口
window.__app={
  game:()=>G,cfg:()=>cfg,
  // 盤の (x,y) の点が画面のどこにあるか (canvas の左上からの CSS px)
  point:(x,y)=>({x:mg+x*cell,y:mg+y*cell}),
  newGame
};
}
