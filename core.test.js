const test = require('node:test');
const assert = require('node:assert');
const C = require('./core.js');
const { N } = C;

/** 決まった順番で数を出す乱数。CPU の手を毎回同じにして試す */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const idx = (x, y) => y * N + x;
/** 黒と白を [x,y] の並びで置いた盤を作る */
function board(blacks, whites) {
  const b = new Int8Array(N * N);
  for (const [x, y] of blacks) b[idx(x, y)] = 1;
  for (const [x, y] of whites || []) b[idx(x, y)] = 2;
  return b;
}
const game = (b, turn, level, n) => ({ b, turn, level, hist: new Array(n || 4).fill(0) });

test('5 つならぶと勝ち。たて・よこ・ななめ・逆ななめ', () => {
  const lines = [
    [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7]],
    [[7, 3], [7, 4], [7, 5], [7, 6], [7, 7]],
    [[3, 3], [4, 4], [5, 5], [6, 6], [7, 7]],
    [[7, 3], [6, 4], [5, 5], [4, 6], [3, 7]]
  ];
  for (const l of lines) {
    const b = board(l);
    const last = idx(...l[4]);
    const w = C.winLine(b, last);
    assert.ok(w, `勝ちになるはず: ${JSON.stringify(l)}`);
    assert.deepStrictEqual(new Set(w), new Set([idx(...l[0]), last]), '両端が勝ちの線になる');
  }
});

test('4 つでは勝ちにならない。間に相手の石があっても勝ちにならない', () => {
  assert.strictEqual(C.winLine(board([[3, 7], [4, 7], [5, 7], [6, 7]]), idx(6, 7)), null);
  const b = board([[3, 7], [4, 7], [6, 7], [7, 7], [8, 7]], [[5, 7]]);
  assert.strictEqual(C.winLine(b, idx(8, 7)), null);
});

test('6 つ以上でも勝ち (自由ルール。禁じ手なし)', () => {
  const b = board([[2, 7], [3, 7], [4, 7], [6, 7], [7, 7], [5, 7]]);
  assert.ok(C.winLine(b, idx(5, 7)));
});

test('盤の端でも正しく判定する (はみ出しを石と見ない)', () => {
  const b = board([[10, 0], [11, 0], [12, 0], [13, 0], [14, 0]]);
  assert.ok(C.winLine(b, idx(14, 0)));
  const c = board([[11, 0], [12, 0], [13, 0], [14, 0]]);
  assert.strictEqual(C.winLine(c, idx(14, 0)), null);
});

test('最初の一手は天元 (まん中)', () => {
  assert.strictEqual(C.think({ b: new Int8Array(N * N), turn: 1, level: 2, hist: [] }), idx(7, 7));
});

for (const level of [0, 1, 2]) {
  test(`強さ ${level}: 五にできるときは五にする`, () => {
    // 黒が 4 つ (片側だけ空き)。白にも三がある
    const b = board([[3, 7], [4, 7], [5, 7], [6, 7]], [[2, 7], [5, 5], [6, 5], [7, 5]]);
    for (let s = 1; s <= 20; s++) {
      if (level === 0) continue; // よわいは わざと見落とすことがある
      assert.strictEqual(C.think(game(b, 1, level), rng(s)), idx(7, 7));
    }
    if (level === 0) {
      const hits = Array.from({ length: 40 }, (_, s) => C.think(game(b, 1, 0), rng(s + 1)) === idx(7, 7)).filter(Boolean).length;
      assert.ok(hits >= 30, `よわいでも たいていは五にする (${hits}/40)`);
    }
  });
}

for (const level of [1, 2]) {
  test(`強さ ${level}: 相手の四は必ず止める`, () => {
    const b = board([[3, 3], [9, 9]], [[3, 7], [4, 7], [5, 7], [6, 7], [2, 7]].slice(0, 4));
    // 白が 3..6 に 4 つ。両端 (2,7)(7,7) のどちらかで止めないと負け。片方は黒で埋めておく
    b[idx(2, 7)] = 1;
    for (let s = 1; s <= 10; s++) assert.strictEqual(C.think(game(b, 1, level), rng(s)), idx(7, 7));
  });

  test(`強さ ${level}: 相手の活三 (両側が空いた三) を止める`, () => {
    const b = board([[2, 2], [12, 12]], [[5, 7], [6, 7], [7, 7]]);
    const stops = new Set([idx(4, 7), idx(8, 7), idx(3, 7), idx(9, 7)]);
    for (let s = 1; s <= 10; s++) {
      const m = C.think(game(b, 1, level), rng(s));
      assert.ok(stops.has(m), `三の端で止めるはず (${m % N},${(m / N) | 0})`);
    }
  });
}

test('四の連続で勝つ手順 (VCF) を見つける', () => {
  // 黒: よこに 3 つ (片側を白がふさぐ) と、たてに 3 つ (片側を白がふさぐ)。
  // (7,7) に打つと よこの四とたての四が同時にでき、止めきれない
  const b = board([[4, 7], [5, 7], [6, 7], [7, 4], [7, 5], [7, 6]], [[3, 7], [7, 3]]);
  const m = C.vcf(new Int8Array(b), 1, 10, { n: 4000 });
  assert.ok(m >= 0, 'VCF があるはず');
  assert.strictEqual(m, idx(7, 7));
});

test('CPU はいつも空いている所に打つ (300 手ぶん)', () => {
  let moves = 0;
  for (let s = 1; s <= 6 && moves < 300; s++) {
    const G = { b: new Int8Array(N * N), turn: 1, level: s % 3, hist: [] };
    const R = rng(s);
    while (G.hist.length < N * N) {
      const i = C.think(G, R);
      assert.ok(i >= 0 && i < N * N && G.b[i] === 0, `空いた点のはず (${i})`);
      G.b[i] = G.turn; G.hist.push(i); moves++;
      if (C.winLine(G.b, i)) break;
      G.turn = 3 - G.turn;
    }
  }
  assert.ok(moves >= 100);
});

/** level の黒と level の白を対局させて、勝った色 (0 は引き分け) */
function play(lb, lw, seed) {
  const G = { b: new Int8Array(N * N), turn: 1, hist: [] };
  const R = rng(seed);
  while (G.hist.length < N * N) {
    G.level = G.turn === 1 ? lb : lw;
    const i = C.think(G, R);
    G.b[i] = G.turn; G.hist.push(i);
    if (C.winLine(G.b, i)) return G.turn;
    G.turn = 3 - G.turn;
  }
  return 0;
}

test('ふつうは よわいに勝ち越す (先手でも後手でも)', () => {
  // 5 組 x 20 局を測ると 17〜20 勝だった。線は 15 に置く
  let w = 0;
  for (let s = 1; s <= 10; s++) { if (play(1, 0, s) === 1) w++; if (play(0, 1, s + 50) === 2) w++; }
  assert.ok(w >= 15, `20 局中 ${w} 勝`);
});

test('つよいは ふつうに勝ち越す (先手でも後手でも)', () => {
  let w = 0, l = 0;
  for (let s = 1; s <= 3; s++) {
    const a = play(2, 1, s); if (a === 1) w++; else if (a === 2) l++;
    const b = play(1, 2, s + 20); if (b === 2) w++; else if (b === 1) l++;
  }
  assert.ok(w > l && w >= 3, `6 局で ${w} 勝 ${l} 敗`);
});
