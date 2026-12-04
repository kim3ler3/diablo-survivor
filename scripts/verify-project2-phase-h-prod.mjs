// DARK SURVIVORS — PROJECT 2 PHASE H · 운영(PROD) 빌드 최종 검증 (v3.0.0 후보)
//
// 확인하는 것 (디버그 API 없이, 실제 사용자 경로만)
//   P1 빌드 산출물 — 버전 3.0.0 · 디버그 API/테스트 모드 없음
//   P2 홈 — 링크 3종 · 시작 버튼 · 직업 3종만 노출
//   P3 화면 가입 → 계정 바 · 금전 0 · 강화소
//   P4 영구 강화소 — 3항목 · 전후 효과 · 상한 안내
//   P5 도전과제 20행 · 무기 도감 42칸 · 전적 9칸
//   P6 저장 · 복구 — 형식 v4 · 내보내기 가능
//   P7 조작·성장 안내 5단계
//   P8 전장 3장 × 난이도 칩 3개 → 전투 진입 · HUD · 일시정지
//   P9 390×844 · 1280×800 · 844×390 레이아웃(가로 넘침 0 · 모달 화면 안)
//   P10 콘솔·페이지 오류 0건 · 브라우저 다이얼로그 0건
//
// 사용: node scripts/verify-project2-phase-h-prod.mjs [dist경로]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT_REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ROOT = path.resolve(process.argv[2] || process.env.DS_ROOT || path.join(ROOT_REPO, 'dist'));
const OUT = '/workspace/reports/diablo-survivor-project2-phase-h';
const PORT = 5404;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error(`dist가 없습니다: ${ROOT} — 먼저 운영 빌드를 실행하세요`);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
const bundleFiles = fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => f.endsWith('.js'));
const bundle = bundleFiles.map((f) => fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8')).join('\n');
const css = fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8')).join('\n');
const bundleBytes = bundleFiles.reduce((n, f) => n + fs.statSync(path.join(ROOT, 'assets', f)).size, 0);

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', '--user-data-dir=/workspace/.tmp/chrome-profile-ds-hprod-' + process.pid],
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
  if (['error', 'warning'].includes(m.type())) errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('dialog', (d) => {
  dialogSeen = true;
  errors.push('[dialog] ' + d.type() + ' — ' + (d.message() || '').slice(0, 60));
  d.dismiss().catch(() => {});
});

console.log('\n===== P1. 빌드 산출물 =====');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_REPO, 'package.json'), 'utf8'));
// PROJECT 5 PHASE C — 릴리스 버전 3.4.0(이전 기대값 3.3.0). 검사 성격(운영 번들에 옛 버전 문자열 없음)은 그대로다.
check('P1a package.json 버전 3.4.0 · 운영 번들에 옛 버전 문자열 없음', pkg.version === '3.4.0' && !/2\.12\.0/.test(bundle), `${pkg.version} · ${bundleFiles.join(',')} · ${(bundleBytes / 1024).toFixed(2)}kB`);
check('P1b 디버그 API(window.__ds) 문자열이 없다', !/__ds\b/.test(bundle), '');
check('P1c 테스트 전용 모드 진입 문자열이 없다', !/testMode|VITE_DS_DEBUG/.test(bundle), '');
check('P1d CSS 번들이 함께 빌드됐다', css.length > 10000, `${(css.length / 1024).toFixed(1)}kB`);

await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(300);
check('P1e 부팅 후 window.__ds 없음(운영)', await page.evaluate(() => typeof window.__ds === 'undefined'));

console.log('\n===== P2. 홈 · 직업 3종 =====');
const home = await page.evaluate(() => ({
  links: ['#btn-records', '#btn-storage', '#btn-guide'].every((s) => !!document.querySelector(s)),
  start: !!document.querySelector('#btn-start'),
  heroes: document.querySelectorAll('#hero-list .hero-card').length,
  locked: document.querySelectorAll('#hero-list .hero-card.locked, #hero-list .hero-card[disabled]').length,
}));
check('P2a 홈 링크 3종(전적·저장·안내) · 시작 버튼', home.links && home.start, JSON.stringify(home));
check('P2b 노출 직업 3종(잠긴 직업 없음)', home.heroes === 3 && home.locked === 0, `${home.heroes}종 · locked ${home.locked}`);
await page.screenshot({ path: `${OUT}/prod-home-390.png` });

console.log('\n===== P3. 화면 가입 =====');
await page.evaluate(() => document.querySelector('#btn-login').click());
await sleep(350);
await page.evaluate(() => document.querySelector('#acct-switch').click());
await sleep(200);
await page.type('#acct-id', 'hprod');
await page.type('#acct-pw', 'pass1234');
await page.evaluate(() => document.querySelector('#acct-submit').click());
await sleep(600);
const acct = await page.evaluate(() => ({
  name: (document.querySelector('#acct-name').textContent || '').replace(/\s+/g, ' ').trim(),
  gold: (document.querySelector('#acct-gold b')?.textContent || '').trim(),
  shop: !document.querySelector('#btn-shop').classList.contains('hidden'),
  msg: (document.querySelector('#acct-msg')?.textContent || '').trim(),
}));
check('P3 화면 가입 → 계정 바 · 금전 0 · 강화소 버튼', /hprod/.test(acct.name) && acct.gold === '0' && acct.shop, JSON.stringify(acct));

console.log('\n===== P4. 영구 강화소 =====');
await page.evaluate(() => document.querySelector('#btn-shop').click());
await sleep(400);
const shop = await page.evaluate(() => ({
  open: !document.querySelector('#modal-shop').classList.contains('hidden'),
  rows: document.querySelectorAll('#shop-list .shop-row').length,
  delta: (document.querySelector('#shop-list .shop-row .shop-delta')?.textContent || '').replace(/\s+/g, ' ').trim(),
  cap: (document.querySelector('.shop-cap-note')?.textContent || '').replace(/\s+/g, ' ').trim(),
  disabled: [...document.querySelectorAll('#shop-list .shop-buy')].every((b) => b.disabled),
}));
check('P4 강화소 — 3항목 · 전후 효과 · 상한 안내 · 금전 0이면 구매 불가', shop.open && shop.rows === 3 && /\+1강/.test(shop.delta) && /100강/.test(shop.cap) && shop.disabled, `${shop.rows}항목 · ${shop.delta.slice(0, 50)}`);
await page.screenshot({ path: `${OUT}/prod-shop-390.png` });
await page.evaluate(() => document.querySelector('#btn-shop-close').click());
await sleep(200);

console.log('\n===== P5. 도전과제 · 도감 · 전적 =====');
await page.evaluate(() => document.querySelector('#btn-challenges').click());
await sleep(350);
const ch = await page.evaluate(() => ({ open: !document.querySelector('#modal-challenges').classList.contains('hidden'), rows: document.querySelectorAll('#ch-list .ch-row').length }));
check('P5a 도전과제 20행', ch.open && ch.rows === 20, `${ch.rows}행`);
await page.evaluate(() => document.querySelector('#btn-ch-close').click());
await sleep(150);
await page.evaluate(() => document.querySelector('#btn-codex').click());
await sleep(350);
const cx = await page.evaluate(() => ({ open: !document.querySelector('#modal-codex').classList.contains('hidden'), rows: document.querySelectorAll('#codex-list .cx-row').length, total: (document.querySelector('#codex-count')?.textContent || '').replace(/\s+/g, ' ').trim() }));
check('P5b 무기 도감 — 무기 18칸 · 전체 42칸', cx.open && cx.rows === 18 && /\/ 42/.test(cx.total), cx.total);
await page.evaluate(() => document.querySelector('#btn-codex-close').click());
await sleep(150);
await page.evaluate(() => document.querySelector('#btn-records').click());
await sleep(350);
const rec = await page.evaluate(() => ({ open: !document.querySelector('#modal-records').classList.contains('hidden'), cells: document.querySelectorAll('#rec-body .rec-cell').length }));
check('P5c 전적 — 3전장 × 3난이도 9칸', rec.open && rec.cells === 9, `${rec.cells}칸`);
await page.evaluate(() => document.querySelector('#btn-rec-close').click());
await sleep(150);

console.log('\n===== P6. 저장 · 복구 =====');
await page.evaluate(() => document.querySelector('#btn-storage').click());
await sleep(350);
const st = await page.evaluate(() => ({
  open: !document.querySelector('#modal-storage').classList.contains('hidden'),
  text: (document.querySelector('#modal-storage')?.textContent || '').replace(/\s+/g, ' '),
  exportDisabled: document.querySelector('#st-export')?.disabled,
}));
check('P6 저장 모달 — 형식 v4 · 계정은 내보내기 가능', st.open && /v4/.test(st.text) && st.exportDisabled === false, st.text.slice(0, 40));
await page.screenshot({ path: `${OUT}/prod-storage-390.png` });
await page.evaluate(() => document.querySelector('#btn-st-close').click());
await sleep(150);

console.log('\n===== P7. 조작 · 성장 안내 =====');
await page.evaluate(() => document.querySelector('#btn-guide').click());
await sleep(350);
const g = await page.evaluate(() => ({ open: !document.querySelector('#modal-guide').classList.contains('hidden'), steps: document.querySelectorAll('#guide-dots .guide-dot').length, text: (document.querySelector('#guide-body')?.textContent || '').replace(/\s+/g, ' ').trim() }));
check('P7 안내 5단계(이동 안내로 시작)', g.open && g.steps === 5 && /이동/.test(g.text), g.text.slice(0, 40));
await page.evaluate(() => document.querySelector('#guide-close').click());
await sleep(150);

console.log('\n===== P8. 전장 → 전투 =====');
await page.evaluate(() => document.querySelector('#btn-start').click());
await sleep(400);
const stage = await page.evaluate(() => ({
  cards: document.querySelectorAll('#stage-list .stage-card').length,
  chips: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => c.querySelectorAll('.diff-chip').length),
  bosses: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => c.querySelectorAll('.stage-boss').length),
}));
check('P8a 전장 3장 · 난이도 칩 3개 · 보스 3종', stage.cards === 3 && stage.chips.every((n) => n === 3) && stage.bosses.every((n) => n === 3), JSON.stringify(stage));
await page.screenshot({ path: `${OUT}/prod-stage-390.png` });
await page.evaluate(() => document.querySelector('#stage-list .stage-card').click());
await sleep(800);
const play = await page.evaluate(() => ({
  hud: !document.querySelector('#hud').classList.contains('hidden'),
  slots: document.querySelectorAll('#hud-slots > *').length,
  hint: !document.querySelector('#hud-hint').classList.contains('hidden') ? document.querySelector('#hud-hint').textContent.trim() : '',
  timer: (document.querySelector('#hud-timer')?.textContent || '').trim(),
}));
check('P8b 전투 진입 — HUD · 슬롯 · 첫 판 힌트 · 타이머', play.hud && play.slots > 0 && /드래그|자동/.test(play.hint) && /03:00|3:00/.test(play.timer), `${play.timer} · ${play.hint.slice(0, 30)}`);
await page.screenshot({ path: `${OUT}/prod-play-390.png` });
await page.evaluate(() => document.querySelector('#btn-pause').click());
await sleep(400);
const pause = await page.evaluate(() => ({ open: !document.querySelector('#modal-pause').classList.contains('hidden'), resume: !!document.querySelector('#btn-resume') }));
check('P8c 일시정지 · 계속하기', pause.open && pause.resume, '');
await page.evaluate(() => document.querySelector('#btn-quit').click());
await sleep(500);

console.log('\n===== P9. 레이아웃 =====');
async function layoutAt(w, h, tag) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 900, hasTouch: true });
  await sleep(300);
  await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(400);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, start: !!document.querySelector('#btn-start') }));
  check(`P9-${tag} 홈 가로 넘침 0 · 시작 버튼`, m.sw <= m.vw && m.start, `${m.sw}/${m.vw}`);
  await page.screenshot({ path: `${OUT}/prod-home-${w}x${h}.png` });
  await page.evaluate(() => document.querySelector('#btn-storage').click());
  await sleep(800);
  let box = null;
  for (let i = 0; i < 12; i++) {
    box = await page.evaluate(() => {
      const c = document.querySelector('#modal-storage .modal-card');
      if (!c) return null;
      const b = c.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, bo: b.bottom, vw: innerWidth, vh: innerHeight, ov: c.scrollWidth - c.clientWidth };
    });
    if (box && box.t >= -1 && box.bo <= box.vh + 1) break;
    await sleep(300);
  }
  check(`P9-${tag} 저장 모달이 화면 안`, box && box.l >= -1 && box.r <= box.vw + 1 && box.t >= -1 && box.bo <= box.vh + 1 && box.ov <= 1, box ? `${Math.round(box.l)},${Math.round(box.t)}~${Math.round(box.r)},${Math.round(box.bo)} / ${box.vw}x${box.vh}` : 'none');
  await page.evaluate(() => document.querySelector('#btn-st-close').click());
  await sleep(200);
}
await layoutAt(390, 844, '390×844');
await layoutAt(1280, 800, '1280×800');
await layoutAt(844, 390, '844×390');

console.log('\n===== P10. 오류 =====');
check('P10 콘솔 오류·경고 · 페이지 예외 · 다이얼로그 0건', errors.length === 0 && !dialogSeen, errors.slice(0, 3).join(' | ') || '0건');

fs.writeFileSync(`${OUT}/verify-project2-phase-h-prod.log`, `# PROJECT2 PHASE H PROD — ${pass}/${pass + fail}\n` + rows.join('\n') + '\n' + (errors.length ? '\n## errors\n' + errors.join('\n') + '\n' : ''));
console.log('\n' + rows.filter((r) => r.startsWith('FAIL')).join('\n'));
console.log(`\nPROJECT2 PHASE H PROD — ${pass}/${pass + fail}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
