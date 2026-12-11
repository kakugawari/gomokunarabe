/*!
 * core.js — 五目ならべの盤の判定と CPU。DOM を触らないので node でテストできる。
 *
 * 盤は長さ 15x15 の配列 (0=空き 1=黒 2=白)。ルールは自由ルール
 * (たて・よこ・ななめに 5 つ以上ならべたら勝ち。禁じ手なし)。
 *
 * CPU の強さ
 *   0 よわい: 形の点数で選び、ときどき守りを見落とす
 *   1 ふつう: 形の点数でいちばん良い手。短い「四の連続で勝つ手順 (VCF)」も読む
 *   2 つよい: VCF と「四と三で攻め切る手順 (VCT)」を読み、相手にそれがある手は選ばない
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && typeof module.exports === 'object') {
    module.exports = factory();
  } else {
    root.Core = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const N = 15, D = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const at=(b,x,y)=>x<0||y<0||x>=N||y>=N?3:b[y*N+x];
function run(b,x,y,dx,dy,c){let n=1,i=1;while(at(b,x+dx*i,y+dy*i)===c){n++;i++}i=1;while(at(b,x-dx*i,y-dy*i)===c){n++;i++}return n}
function fours(b,x,y,dx,dy,c,list){let n=0;for(let k=-4;k<=4;k++){if(!k)continue;const px=x+dx*k,py=y+dy*k;if(at(b,px,py)!==0)continue;const j=py*N+px;b[j]=c;if(run(b,x,y,dx,dy,c)>=5){n++;if(list)list.push(j)}b[j]=0}return n}
function shape(b,x,y,dx,dy,c){
  if(run(b,x,y,dx,dy,c)>=5)return 6;
  const f=fours(b,x,y,dx,dy,c);if(f>=2)return 5;if(f===1)return 4;
  let dead=0;
  for(let k=-4;k<=4;k++){if(!k)continue;const px=x+dx*k,py=y+dy*k;if(at(b,px,py)!==0)continue;const j=py*N+px;b[j]=c;const f2=fours(b,x,y,dx,dy,c);b[j]=0;if(f2>=2)return 3;if(f2===1)dead=1}
  return dead?2:0;
}
function twos(b,x,y,dx,dy,c){let s=0;for(let st=-4;st<=0;st++){let own=0,ok=true;for(let k=st;k<st+5;k++){const v=at(b,x+dx*k,y+dy*k);if(v===c)own++;else if(v!==0){ok=false;break}}if(ok)s+=own>=2?own*own:1}return s}
function score(b,i,c){
  const x=i%N,y=i/N|0;b[i]=c;let f5=0,l4=0,f4=0,l3=0,d3=0,tw=0;
  for(const[dx,dy]of D){const s=shape(b,x,y,dx,dy,c);if(s===6)f5++;else if(s===5)l4++;else if(s===4)f4++;else{if(s===3)l3++;else if(s===2)d3++;tw+=twos(b,x,y,dx,dy,c)}}
  b[i]=0;
  if(f5)return 1e8;if(l4||f4>=2)return 1e7;if(f4&&l3)return 1e6;if(l3>=2)return 5e5;
  return f4*8000+l3*3000+d3*350+tw*6;
}
function five(b,i,c){const x=i%N,y=i/N|0;b[i]=c;let r=false;for(const[dx,dy]of D)if(run(b,x,y,dx,dy,c)>=5){r=true;break}b[i]=0;return r}
function near(b,d){const out=[],m=new Uint8Array(N*N);for(let i=0;i<N*N;i++)if(b[i]){const x=i%N,y=i/N|0;for(let dy=-d;dy<=d;dy++)for(let dx=-d;dx<=d;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=N||Y>=N)continue;const j=Y*N+X;if(!b[j]&&!m[j]){m[j]=1;out.push(j)}}}return out}
function maybeFour(b,i,c){const x=i%N,y=i/N|0;for(const[dx,dy]of D){let n=0;for(let k=-4;k<=4;k++)if(k&&at(b,x+dx*k,y+dy*k)===c)n++;if(n>=3)return true}return false}
// 四を打ち続けて勝つ手順(VCF)をさがす
function vcf(b,c,depth,bud){
  if(depth<=0||--bud.n<=0)return -1;
  const o=3-c,cs=near(b,2);
  for(const i of cs)if(five(b,i,c))return i;
  const of=cs.filter(i=>five(b,i,o));if(of.length>1)return -1;
  for(const i of of.length?of:cs){
    if(!maybeFour(b,i,c))continue;
    const x=i%N,y=i/N|0;b[i]=c;const pts=[];for(const[dx,dy]of D)fours(b,x,y,dx,dy,c,pts);
    const u=[...new Set(pts)];
    if(!u.length){b[i]=0;continue}
    if(u.length>1){b[i]=0;return i}
    const q=u[0];b[q]=o;let bad=false;const qx=q%N,qy=q/N|0;for(const[dx,dy]of D)if(run(b,qx,qy,dx,dy,o)>=5){bad=true;break}
    const r=bad?-1:vcf(b,c,depth-1,bud);b[q]=0;b[i]=0;
    if(r>=0)return i;if(bud.n<=0)return -1;
  }
  return -1;
}
// 新しい石iの通る線の上で、cが次に五にできる点(四)と活四にできる点(活三)
function threats(b,i,c){
  const x=i%N,y=i/N|0,f=new Set(),l=new Set(),dirs=[];
  for(const[dx,dy]of D){let hit=false;for(let k=-4;k<=4;k++){const px=x+dx*k,py=y+dy*k;if(at(b,px,py)!==0)continue;const j=py*N+px;b[j]=c;
    if(run(b,px,py,dx,dy,c)>=5)f.add(j);else if(fours(b,px,py,dx,dy,c)>=2){l.add(j);hit=true}b[j]=0}if(hit)dirs.push([dx,dy])}
  return{f,l,dirs};
}
function lineCells(b,i,dirs){const x=i%N,y=i/N|0,r=[];for(const[dx,dy]of dirs)for(let k=-5;k<=5;k++){if(k&&at(b,x+dx*k,y+dy*k)===0)r.push((y+dy*k)*N+x+dx*k)}return r}
function maybeThree(b,i,c){const x=i%N,y=i/N|0;for(const[dx,dy]of D){let n=0;for(let k=-3;k<=3;k++)if(k){const v=at(b,x+dx*k,y+dy*k);if(v===c)n++}if(n>=2)return true}return false}
function isFour(b,i,c){if(!maybeFour(b,i,c))return false;const x=i%N,y=i/N|0;b[i]=c;let r=false;for(const[dx,dy]of D)if(fours(b,x,y,dx,dy,c)){r=true;break}b[i]=0;return r}
// 四と三で攻め切る手順(VCT)をさがす。時間切れは「見つからない」あつかい
function vct(b,c,depth,dl){
  if(depth<=0||now()>dl)return -1;
  const o=3-c,cs=near(b,2);
  for(const i of cs)if(five(b,i,c))return i;
  const of=cs.filter(i=>five(b,i,o));if(of.length>1)return -1;
  for(const i of of.length?of:cs.filter(i=>maybeThree(b,i,c))){
    b[i]=c;const t=threats(b,i,c);let ok=false;
    if(t.f.size>1)ok=true;
    else if(t.f.size===1){const q=[...t.f][0];if(!five(b,q,o)){b[q]=o;ok=vct(b,c,depth-1,dl)>=0;b[q]=0}}
    else if(t.l.size){
      const resp=new Set([...t.l,...lineCells(b,i,t.dirs)]);for(const j of near(b,2))if(isFour(b,j,o))resp.add(j);
      ok=true;for(const r of resp){b[r]=o;const res=vct(b,c,depth-1,dl);b[r]=0;if(res<0){ok=false;break}}
    }
    b[i]=0;if(ok)return i;if(now()>dl)return -1;
  }
  return -1;
}
function think(G,rng){
  const R=rng||Math.random;
  const b=new Int8Array(G.b),c=G.turn,o=3-c,L=G.level;
  if(!G.hist.length)return 7*N+7;
  const cs=near(b,2);
  if(!(L===0&&R()<.12))for(const i of cs)if(five(b,i,c))return i;
  const of=cs.filter(i=>five(b,i,o));if(of.length&&!(L===0&&R()<.08))return of[0];
  if(L>0){const r=vcf(b,c,L===2?12:4,{n:L===2?4000:400});if(r>=0)return r}
  if(L===2){const dl=now()+650;for(const dp of[3,5,7]){const r=vct(b,c,dp,dl);if(r>=0)return r;if(now()>dl)break}}
  const w=L===0?.55:.9;
  const sc=cs.map(i=>{const x=i%N,y=i/N|0;const a=score(b,i,c);let d=score(b,i,o);if(L===0&&d<1e7&&R()<.35)d*=.1;
    return{i,s:a+d*w+(7-Math.max(Math.abs(x-7),Math.abs(y-7)))*2+R()*(L===0?80:12)}}).sort((p,q)=>q.s-p.s);
  if(L===0)return R()<.55?sc[0].i:sc[R()*Math.min(4,sc.length)|0].i;
  if(L===1)return sc[0].i;
  let best=null;
  for(const m of sc.slice(0,8)){
    b[m.i]=c;let v=m.s;
    if(vcf(b,o,10,{n:900})>=0)v-=5e7;
    else if(vct(b,o,4,now()+60)>=0)v-=3e7;
    else{let mo=0;for(const j of near(b,2)){const s=score(b,j,o);if(s>mo)mo=s}v-=mo*.25}
    b[m.i]=0;if(!best||v>best.v)best={i:m.i,v};
  }
  return best.i;
}
function winLine(b,i){const c=b[i],x=i%N,y=i/N|0;for(const[dx,dy]of D){if(run(b,x,y,dx,dy,c)<5)continue;let a=0,z=0;while(at(b,x-dx*(a+1),y-dy*(a+1))===c)a++;while(at(b,x+dx*(z+1),y+dy*(z+1))===c)z++;return[(y-dy*a)*N+x-dx*a,(y+dy*z)*N+x+dx*z]}return null}

  return { N, D, at, run, fours, shape, score, five, near, vcf, vct, threats, think, winLine };
});
