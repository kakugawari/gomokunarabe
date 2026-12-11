/*
 * ブラウザで実際に動かして確かめるテスト。
 *
 *   npm i -D playwright && npm run test:ui
 *
 * 画面まわりの不具合は node のテストでは捕まらない。ここでは本物の
 * ブラウザを立ち上げ、指の操作をそのまま再現して確かめる。
 *
 * ★ アプリを作ったら「ここにアプリごとの確認を足す」に書き足すこと。
 *   直した不具合には、かならず見張り役をここに置く。
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');

const PORT = Number(process.env.PORT || 8123);
const URL = `http://localhost:${PORT}/`;
const ROOT = __dirname;
const CHROMIUM = process.env.CHROMIUM_PATH;   // 手元の Chromium を使いたいとき

let passed = 0;
let failed = 0;

function ok(condition, message) {
  if (condition) {
    passed++;
    console.log('  \x1b[32m✓\x1b[0m ' + message);
  } else {
    failed++;
    console.log('  \x1b[31m✗ FAIL\x1b[0m ' + message);
  }
}

function skip(message) {
  console.log('  \x1b[90m- とばした: ' + message + '\x1b[0m');
}

function section(name) {
  console.log('\n' + name);
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      http.get(URL, (res) => { res.resume(); resolve(); })
        .on('error', () => {
          if (Date.now() - started > 10000) reject(new Error('サーバーが起動しない'));
          else setTimeout(tick, 100);
        });
    };
    tick();
  });
}

/**
 * 何かした直後に、その要素が本来の場所からどれだけずれるかを
 * 1 フレームずつ測る。「置いた瞬間に一瞬とぶ」たぐいの不具合はこれで見つかる。
 *
 * @returns {Promise<number>} 最大のずれ (px)
 */
function measureJump(page, selector, act) {
  return page.evaluate(async ({ sel, code }) => {
    const before = document.querySelector(sel).getBoundingClientRect();
    // eslint-disable-next-line no-new-func
    new Function(code)();
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector(sel);
      if (!el) { worst = Infinity; break; }
      const now = el.getBoundingClientRect();
      worst = Math.max(worst, Math.abs(now.left - before.left), Math.abs(now.top - before.top));
    }
    return Math.round(worst);
  }, { sel: selector, code: act });
}

async function run() {
  let chromium;
  let devices;
  try {
    ({ chromium, devices } = require('playwright'));
  } catch (e) {
    console.error('playwright が必要です:  npm i -D playwright');
    process.exit(1);
  }

  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], {
    stdio: 'ignore'
  });
  await waitForServer();

  const browser = await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  const errors = [];

  try {
    // ------------------------------------------------ スマホで開く
    section('スマホで開く');
    const context = await browser.newContext({ ...devices['iPhone 13'] });
    const phone = await context.newPage();
    phone.on('pageerror', (e) => errors.push('スマホ: ' + e.message));
    phone.on('console', (m) => { if (m.type() === 'error') errors.push('スマホ: ' + m.text()); });
    await phone.goto(URL, { waitUntil: 'load' });
    ok(true, 'ページが開く');

    const fit = await phone.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      title: document.title.trim(),
      painted: document.body.innerText.trim().length + document.querySelectorAll('canvas, svg, img').length
    }));
    ok(fit.wide <= 1, 'スマホ幅で横スクロールが出ない');
    ok(fit.title.length > 0, `ページの名前 (title) がある (${fit.title})`);
    ok(fit.painted > 0, '画面に何か出ている (真っ白ではない)');

    // ホーム画面から開いたとき、時計や電池の帯の下まで描く指定がそろっている
    // (無いと、画面のいちばん上が theme-color の板になる。帯そのものは実機でしか見られない)
    const bar = await phone.evaluate(() => {
      const meta = (n) => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
      return {
        capable: meta('apple-mobile-web-app-capable'),
        style: meta('apple-mobile-web-app-status-bar-style'),
        cover: /viewport-fit=cover/.test(meta('viewport')),
        theme: meta('theme-color')
      };
    });
    ok(bar.capable === 'yes' && bar.style === 'black-translucent' && bar.cover,
      `ホーム画面から開くと帯の下まで描く指定がある (${JSON.stringify(bar)})`);
    ok(/^#[0-9a-f]{6}$/i.test(bar.theme), `帯の色 (theme-color) が決めてある (${bar.theme})`);

    // ------------------------------------------------ ここにアプリごとの確認を足す
    section('五目ならべ (iPhone 16 Plus の大きさ)');
    // 端末名を決め打ちしない (入っている playwright が知らないことがある。CLAUDE.md の落とし穴)
    const plusDev = devices['iPhone 16 Plus'] || devices['iPhone 15 Plus'] || devices['iPhone 14 Plus'] || {};
    const plusCtx = await browser.newContext({
      ...plusDev, viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true
    });
    const pg = await plusCtx.newPage();
    pg.on('pageerror', (e) => errors.push('16 Plus: ' + e.message));
    pg.on('console', (m) => { if (m.type() === 'error') errors.push('16 Plus: ' + m.text()); });
    await pg.goto(URL, { waitUntil: 'load' });
    await pg.waitForFunction(() => window.__app && window.Core);
    const frames = (n) => pg.evaluate((k) => new Promise((r) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);

    // 実機の安全域 (上 59・下 34) を差し込んでも、盤とボタンが画面に収まる
    const fitPlus = await pg.evaluate(async () => {
      const app = document.querySelector('.app');
      app.style.paddingTop = '69px';
      app.style.paddingBottom = '48px';
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => setTimeout(r, 100));
      const cv = document.getElementById('cv').getBoundingClientRect();
      const bar = document.querySelector('.bar').getBoundingClientRect();
      const msg = document.getElementById('msg').getBoundingClientRect();
      const out = { cw: Math.round(cv.width), ch: Math.round(cv.height), cvBottom: Math.round(cv.bottom), cvTop: Math.round(cv.top),
        barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), msgBottom: Math.round(msg.bottom) };
      app.style.paddingTop = '';
      app.style.paddingBottom = '';
      return out;
    });
    ok(fitPlus.cw >= 380 && fitPlus.cw === fitPlus.ch, `盤が正方形で大きく出る (${fitPlus.cw}x${fitPlus.ch})`);
    // 盤の下には厚み (影) が 13px 出る。その下にボタンが来ること
    ok(fitPlus.cvBottom + 13 <= fitPlus.barTop && fitPlus.msgBottom <= fitPlus.cvTop,
      `盤が字やボタンに重ならない (${JSON.stringify(fitPlus)})`);
    ok(fitPlus.barBottom <= 932 - 34, `ボタンが下の安全域より上にある (下端 ${fitPlus.barBottom})`);
    await frames(3);

    const tapPoint = async (x, y) => {
      const box = await pg.locator('#cv').boundingBox();
      const p = await pg.evaluate(([a, b]) => window.__app.point(a, b), [x, y]);
      await pg.touchscreen.tap(box.x + p.x, box.y + p.y);
    };
    const g = () => pg.evaluate(() => { const G = window.__app.game(); return { n: G.hist.length, turn: G.turn, pending: G.pending, over: G.over, winner: G.winner, thinking: G.thinking }; });

    // 2 回タップ: 1 回目は仮置き、同じ所をもう一度で置く
    await tapPoint(7, 7);
    let st = await g();
    ok(st.n === 0 && st.pending === 7 * 15 + 7, `1 回目のタップでは仮置きだけ (${JSON.stringify(st)})`);
    await tapPoint(7, 7);
    st = await g();
    ok(st.n === 1, `同じ所をもう一度タップすると置ける (${st.n} 手)`);
    await pg.waitForFunction(() => window.__app.game().hist.length === 2 && !window.__app.game().thinking, null, { timeout: 8000 }).catch(() => {});
    st = await g();
    ok(st.n === 2 && st.turn === 1, `CPU が打ち返し、こちらの番に戻る (${JSON.stringify(st)})`);
    const cpuMove = await pg.evaluate(() => window.__app.game().hist[1]);
    ok(cpuMove !== 7 * 15 + 7, 'CPU は空いている所に打つ');

    // 打った所以外をタップすると仮置きが移る。石のある所は無視
    await tapPoint(7, 7);
    st = await g();
    ok(st.n === 2 && st.pending === -1, `石のある所をタップしても何も起きない (${JSON.stringify(st)})`);

    // まった: こちらの手と CPU の手をまとめて戻す
    await pg.locator('#undo').tap();
    st = await g();
    ok(st.n === 0 && st.turn === 1, `まったで 2 手戻り、こちらの番になる (${JSON.stringify(st)})`);
    ok(await pg.locator('#undo').isDisabled(), '何も打っていないとき、まったは押せない');

    // 設定: ふたりで・1 回タップ
    await pg.locator('#gear').tap();
    await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => document.getElementById('sheet').classList.contains('open')), '歯車でせっていが開く');
    await pg.locator('.seg[data-k="mode"] button[data-v="duo"]').tap();
    await pg.locator('.seg[data-k="tap"] button[data-v="1"]').tap();
    ok(await pg.locator('.seg[data-k="level"]').evaluate((e) => getComputedStyle(e.closest('.row')).opacity < 0.5),
      'ふたりでのときは CPU のつよさを選べない見た目になる');
    await pg.locator('#apply').tap();
    await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => !document.getElementById('sheet').classList.contains('open') && window.__app.game().mode === 'duo'),
      '「この設定で新しい対局」で閉じて、ふたりで対局が始まる');
    ok((await pg.locator('#nB').textContent()) === '黒' && (await pg.locator('#nW').textContent()) === '白', '札が黒と白になる');

    // 1 回タップで、黒が 5 つならべて勝つ
    const seq = [[3, 7], [3, 9], [4, 7], [4, 9], [5, 7], [5, 9], [6, 7], [6, 9], [7, 7]];
    for (const [x, y] of seq) { await tapPoint(x, y); await pg.waitForTimeout(40); }
    st = await g();
    ok(st.over && st.winner === 1 && st.n === 9, `5 つならぶと黒の勝ちで終わる (${JSON.stringify(st)})`);
    await pg.waitForSelector('#card:not([hidden])', { timeout: 3000 }).catch(() => {});
    ok(await pg.locator('#card').isVisible(), '結果の札が出る');
    ok((await pg.locator('#ct').textContent()) === '黒の勝ち', `札の字 (${await pg.locator('#ct').textContent()})`);
    await tapPoint(10, 10);
    ok((await g()).n === 9, '終わったあとは盤をタップしても打てない');
    await pg.locator('#look').tap();
    ok(await pg.locator('#peek').isVisible() && !(await pg.locator('#card').isVisible()), '「盤を見る」で札がどき、もう一局のボタンだけ残る');
    await pg.locator('#again2').tap();
    st = await g();
    ok(st.n === 0 && !st.over, `もう一局で新しい対局になる (${JSON.stringify(st)})`);

    // 設定は次に開いたときも残る (localStorage)
    await pg.reload({ waitUntil: 'load' });
    await pg.waitForFunction(() => window.__app);
    ok(await pg.evaluate(() => window.__app.cfg().mode === 'duo' && window.__app.cfg().tap === 1), 'せっていが開き直しても残る');
    await pg.evaluate(() => { localStorage.clear(); });
    await plusCtx.close();

    // ------------------------------------------------ 明るい画面・暗い画面
    section('明るい画面と暗い画面');
    for (const scheme of ['light', 'dark']) {
      const themed = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
      const page = await themed.newPage();
      page.on('pageerror', (e) => errors.push(scheme + ': ' + e.message));
      await page.goto(URL, { waitUntil: 'load' });
      const colors = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        fg: getComputedStyle(document.body).color
      }));
      ok(colors.bg !== colors.fg, `${scheme}: 文字と背景の色が違う (${colors.bg} / ${colors.fg})`);
      await themed.close();
    }

    // ------------------------------------------------ アイコン (用意していれば)
    section('アイコン');
    const desk = await browser.newPage();
    await desk.goto(URL);
    const apple = await desk.evaluate(() =>
      document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'));
    // 対象は iPhone のホーム画面から開く使い方なので、無ければとばさずに落とす
    // (とばしにしていたら、れんだメーターでアイコンが無いまま公開した。CLAUDE.md の落とし穴)
    ok(!!apple, 'ホーム画面用のアイコン (apple-touch-icon) の指定がある');
    if (apple) {
      // iOS は SVG のアイコンを使えない
      ok(apple.endsWith('.png'), `ホーム画面用アイコンが PNG (${apple})`);
      const res = await desk.request.get(URL + apple.replace('./', ''));
      ok(res.ok(), `${apple} が配信される`);
    }

    // ------------------------------------------------ 更新とオフライン (sw.js があれば)
    section('更新とオフライン');
    if (!fs.existsSync(path.join(ROOT, 'sw.js'))) {
      skip('サービスワーカーはまだ無い (オフライン対応するときに用意する)');
    } else {
      const swCtx = await browser.newContext();
      const swPage = await swCtx.newPage();
      await swPage.goto(URL, { waitUntil: 'load' });
      ok(await swPage.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active).catch(() => false)),
        'サービスワーカーが動く');
      await swPage.waitForTimeout(800);

      // 直したものが 1 回のリロードで出るか (キャッシュ優先だと古い画面が出る)
      const indexPath = path.join(ROOT, 'index.html');
      const original = fs.readFileSync(indexPath, 'utf8');
      // 画面を JS で描くアプリもあるので、<h1> ではなく <title> を書き換えて見る
      const marker = original.match(/<title[^>]*>([^<]*)<\/title>/);
      fs.writeFileSync(indexPath, original.replace(marker[0], '<title>こうしんかくにん</title>'));
      await swPage.reload();
      await swPage.waitForTimeout(400);
      const title = await swPage.title();
      fs.writeFileSync(indexPath, original);
      ok(title.trim() === 'こうしんかくにん', `直したものが 1 回のリロードで出る (${title.trim()})`);

      await swPage.reload();
      await swPage.waitForTimeout(500);
      await swCtx.setOffline(true);
      await swPage.reload().catch(() => {});
      await swPage.waitForTimeout(400);
      // 画面が絵だけで字が無いアプリもあるので、字の量ではなくページの名前で見る (はんにんダンスで踏んだ)
      ok(await swPage.evaluate(() => document.title.length > 0 && document.body.children.length > 0).catch(() => false),
        'ネットにつながらなくても開ける');
      await swCtx.setOffline(false);
    }

    section('エラー');
    ok(errors.length === 0, errors.length ? '画面のエラー: ' + errors.join(' / ') : 'JS エラーなし');
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${passed} 件合格 / ${failed} 件失敗`);
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
