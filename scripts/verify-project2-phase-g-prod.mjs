// DARK SURVIVORS — PROJECT 2 PHASE G · 운영(PROD) 빌드 검증
//
// 확인하는 것 (디버그 API 없이, 실제 사용자 경로만)
//   P1 운영 빌드에는 window.__ds 가 없다
//   P2 홈에 전적·저장·안내 링크가 있고 기본 화면이 뜬다
//   P3 화면에서 회원가입 → 계정 바 · 금전 표시(디버그 API 없이)
//   P4 안내 모달 — 5단계 이동/닫기, 기본 다이얼로그 없음
//   P5 전적 · 저장 모달이 열리고 상태를 보여 준다
//   P6 가져오기 확인은 앱 안 모달(브라우저 confirm 아님)
//   P7 전장 선택 카드에 난이도 칩 3개
//   P8 홈 → 전장 → 전투 진입 · HUD 슬롯
//   P9 레이아웃 — 390×844 · 844×390 가로 넘침 0 · 모달 카드 화면 안
//   P10 콘솔·페이지 오류 0건
//
// 사용: node scripts/verify-project2-phase-g-prod.mjs [dist경로]
// 기본: 이 저장소의 dist (반드시 `node node_modules/vite/bin/vite.js build` 결과)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT_REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ROOT = path.resolve(process.argv[2] || process.env.DS_ROOT || path.join(ROOT_REPO, 'dist'));
const OUT = '/workspace/reports/diablo-survivor-project2-phase-g';
const PORT = 5398;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error(`dist가 없습니다: ${ROOT} — 먼저 운영 빌드를 실행하세요`);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
const bundle = fs
  .readdirSync(path.join(ROOT, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8'))
  .join('\n');

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('not found');
    return;
  }
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-ds-gprod-' + process.pid],
  headless: 'shell',
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

let pass = 0;
let fail = 0;
const rows = [];
const errors = [];
let dialogSeen = false;
const check = (name, cond, detail = '') => {
  const ok = !!cond;
  if (ok) pass += 1;
  else fail += 1;
  rows.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('[console] ' + m.text());
});
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('dialog', async (d) => {
  dialogSeen = true;
  errors.push('[dialog] ' + d.type() + ' — ' + String(d.message()).slice(0, 50));
  await d.dismiss().catch(() => {});
});

check('P1 운영 번들에 디버그 API 문자열이 없다', !/__ds\s*=/.test(bundle) && !bundle.includes('VITE_DS_DEBUG'), `${(bundle.length / 1024).toFixed(1)}kB`);

await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(300);
check('P1b window.__ds 가 없다(운영 빌드)', await page.evaluate(() => typeof window.__ds === 'undefined'));

const home = await page.evaluate(() => ({
  links: ['#btn-records', '#btn-storage', '#btn-guide'].map((s) => !!document.querySelector(s)),
  pulse: document.querySelector('#btn-guide').classList.contains('new'),
  steps: !!document.querySelector('#home-steps'),
  version: document.querySelector('#home-steps') ? 'ok' : '',
}));
check('P2 홈에 전적·저장·안내 링크 · 첫 사용 강조', home.links.every(Boolean) && home.pulse && home.steps, JSON.stringify(home));

// P3 — 화면에서 직접 회원가입
await page.evaluate(() => document.querySelector('#btn-login').click());
await sleep(350);
const modalOpen = await page.evaluate(() => !document.querySelector('#modal-account').classList.contains('hidden'));
if (!modalOpen) errors.push('[test] 로그인 모달이 열리지 않았다');
// 로그인 화면 → 회원가입으로 전환
await page.evaluate(() => document.querySelector('#acct-switch').click());
await sleep(200);
await page.type('#acct-id', 'gprod');
await page.type('#acct-pw', 'pass1234');
const typed = await page.evaluate(() => ({ id: document.querySelector('#acct-id').value, pw: document.querySelector('#acct-pw').value.length }));
if (typed.id !== 'gprod' || typed.pw !== 8) errors.push('[test] 입력이 들어가지 않았다 ' + JSON.stringify(typed));
await page.evaluate(() => document.querySelector('#acct-submit').click());
await sleep(500);
const acctMsgText = await page.evaluate(() => document.querySelector('#acct-msg').textContent.trim());
if (acctMsgText) errors.push('[test] 가입 메시지: ' + acctMsgText);
const acct = await page.evaluate(() => ({
  name: document.querySelector('#acct-name').textContent.replace(/\s+/g, ' ').trim(),
  gold: document.querySelector('#acct-gold b').textContent.trim(),
  shop: !document.querySelector('#btn-shop').classList.contains('hidden'),
}));
check('P3 화면 가입 → 계정 바 · 금전 · 강화소', /gprod/.test(acct.name) && acct.gold === '0' && acct.shop, JSON.stringify(acct));

// P4 — 안내 모달
await page.evaluate(() => document.querySelector('#btn-guide').click());
await sleep(300);
const g = await page.evaluate(() => ({
  open: !document.querySelector('#modal-guide').classList.contains('hidden'),
  steps: document.querySelectorAll('#guide-dots .guide-dot').length,
  text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' ').trim(),
}));
check('P4 안내 모달 5단계가 열린다', g.open && g.steps === 5 && /이동/.test(g.text), `${g.steps}단계`);
await page.screenshot({ path: `${OUT}/prod-guide.png` });
await page.evaluate(() => document.querySelector('#guide-close').click());
await sleep(200);

// P5 — 전적 · 저장 모달
await page.evaluate(() => document.querySelector('#btn-records').click());
await sleep(300);
const rec = await page.evaluate(() => ({
  open: !document.querySelector('#modal-records').classList.contains('hidden'),
  cells: document.querySelectorAll('#rec-body .rec-cell').length,
  sub: document.querySelector('#rec-sub').textContent.replace(/\s+/g, ' ').trim(),
}));
check('P5 전적 모달 — 9칸 · 요약', rec.open && rec.cells === 9 && /클리어/.test(rec.sub), rec.sub);
await page.screenshot({ path: `${OUT}/prod-records.png` });
await page.evaluate(() => document.querySelector('#btn-rec-close').click());
await sleep(150);
await page.evaluate(() => document.querySelector('#btn-storage').click());
await sleep(300);
const st = await page.evaluate(() => ({
  open: !document.querySelector('#modal-storage').classList.contains('hidden'),
  rows: document.querySelectorAll('#st-health .st-rows div').length,
  exportDisabled: document.querySelector('#st-export').disabled,
  msg: document.querySelector('#st-msg').textContent.trim(),
}));
check('P5b 저장 모달 — 상태 6줄 · 계정은 내보내기 가능', st.open && st.rows === 6 && !st.exportDisabled, `${st.rows}줄 / ${st.msg}`);
await page.screenshot({ path: `${OUT}/prod-storage.png` });
await page.evaluate(() => document.querySelector('#btn-st-close').click());
await sleep(150);

// P6 — 가져오기 확인은 앱 안 모달(브라우저 confirm 아님)
const confirmUi = await page.evaluate(() => !!document.querySelector('#modal-confirm') && !!document.querySelector('#confirm-ok'));
check('P6 가져오기 확인용 앱 모달이 준비되어 있다', confirmUi && !dialogSeen);

// P7 — 전장 카드 난이도 칩
await page.evaluate(() => document.querySelector('#btn-start').click());
await sleep(350);
const stage = await page.evaluate(() => ({
  cards: document.querySelectorAll('#stage-list .stage-card').length,
  chips: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => c.querySelectorAll('.diff-chip').length),
  btn: !!document.querySelector('#btn-stage-records'),
}));
check('P7 전장 카드 3장 · 카드마다 난이도 칩 3개', stage.cards === 3 && stage.chips.every((n) => n === 3) && stage.btn, JSON.stringify(stage.chips));
await page.screenshot({ path: `${OUT}/prod-stage.png` });

// P8 — 전투 진입
await page.evaluate(() => document.querySelector('#stage-list .stage-card').click());
await sleep(700);
const inGame = await page.evaluate(() => ({
  hud: !document.querySelector('#hud').classList.contains('hidden'),
  slots: document.querySelectorAll('#hud-slots > *').length,
  hint: !document.querySelector('#hud-hint').classList.contains('hidden') ? document.querySelector('#hud-hint').textContent.trim() : '',
}));
check('P8 홈 → 전장 → 전투 진입 · HUD 슬롯 · 첫 판 힌트', inGame.hud && inGame.slots > 0 && /드래그|자동/.test(inGame.hint), JSON.stringify(inGame));
await page.screenshot({ path: `${OUT}/prod-play.png` });

/** 레이아웃 검사 — 문서 가로 넘침 + 모달 카드 화면 안 */
async function layoutAt(w, h, tag) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 900, hasTouch: true });
  await sleep(400);
  // 새로고침으로 홈에 돌아가 링크를 눌러 모달을 연다(세션은 유지된다)
  await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(350);
  const homeOverflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { sw: doc.scrollWidth, vw: window.innerWidth, sh: doc.scrollHeight, vh: window.innerHeight };
  });
  check(`${tag} 홈 가로 넘침 없음`, homeOverflow.sw <= homeOverflow.vw + 1, `${homeOverflow.sw}/${homeOverflow.vw}`);
  for (const [name, openSel, closeSel, shotName] of [
    ['전적', '#btn-records', '#btn-rec-close', 'records'],
    ['저장', '#btn-storage', '#btn-st-close', 'storage'],
    ['강화소', '#btn-shop', '#btn-shop-close', 'shop'],
  ]) {
    const opened = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden')) return false;
      el.click();
      return true;
    }, openSel);
    if (!opened) {
      check(`${tag} ${name} 열림`, false, '버튼 없음');
      continue;
    }
    await sleep(650);
    const box = await page.evaluate(() => {
      const card = document.querySelector('.modal:not(.hidden) .modal-card');
      if (!card) return null;
      const b = card.getBoundingClientRect();
      const doc = document.documentElement;
      return {
        l: b.left,
        r: b.right,
        t: b.top,
        bo: b.bottom,
        vw: window.innerWidth,
        vh: window.innerHeight,
        sw: doc.scrollWidth,
        ov: card.scrollWidth - card.clientWidth,
      };
    });
    check(
      `${tag} ${name} 카드가 화면 안`,
      box && box.l >= -1 && box.r <= box.vw + 1 && box.t >= -1 && box.bo <= box.vh + 1 && box.ov <= 1 && box.sw <= box.vw + 1,
      box ? `${Math.round(box.l)},${Math.round(box.t)}~${Math.round(box.r)},${Math.round(box.bo)} / ${box.vw}x${box.vh}` : 'none'
    );
    await page.screenshot({ path: `${OUT}/prod-${shotName}-${w}x${h}.png` });
    await page.evaluate((sel) => document.querySelector(sel)?.click(), closeSel);
    await sleep(200);
  }
}
await layoutAt(390, 844, '390×844');
await layoutAt(844, 390, '844×390');

check('P10 콘솔·페이지 오류 0건 · 기본 다이얼로그 없음', errors.length === 0 && !dialogSeen, errors.slice(0, 3).join(' | ') || '0건');

fs.writeFileSync(`${OUT}/verify-phase-g-prod.log`, `# PROJECT2 PHASE G PROD — ${pass}/${pass + fail}\n` + rows.join('\n') + '\n' + (errors.length ? '\n## errors\n' + errors.join('\n') + '\n' : ''));
console.log(rows.join('\n'));
console.log(`\nPROJECT2 PHASE G PROD — ${pass}/${pass + fail}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
