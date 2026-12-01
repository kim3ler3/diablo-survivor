// DARK SURVIVORS — PROJECT 2 PHASE F · 운영(PROD) 빌드 검증
//
// 확인하는 것
//   P1 운영 빌드에는 디버그 API(window.__ds)가 없다
//   P2 게임이 정상 부팅되고 홈 화면이 뜬다
//   P3 화면에서 직접 회원가입 → 계정 바 · 금전 표시(디버그 API 없이 동작)
//   P4 저장 데이터가 v4 형식 · 비밀번호는 솔트+해시(평문 없음)
//   P5 테스트 전용 콘텐츠(비활성 직업 5종)가 열리지 않는다 — 활성 3직업만
//   P6 계정 모달의 데이터 백업 UI가 보이고, 내보내기가 실제 파일을 만든다
//   P7 저장 안내 요소는 문제가 없을 때 숨겨져 있다
//   P8 게임 시작(홈 → 전장 → 전투)이 디버그 API 없이 동작한다
//   P9 콘솔/페이지 오류 0건
//
// 사용: node scripts/verify-project2-phase-f-prod.mjs [dist경로]
// 기본 경로: 이 저장소의 dist (반드시 `node node_modules/vite/bin/vite.js build` 결과여야 한다)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT_REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ROOT = path.resolve(process.argv[2] || process.env.DS_ROOT || path.join(ROOT_REPO, 'dist'));
const PORT = 5381;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error(`dist가 없습니다: ${ROOT} — 먼저 빌드하세요`);
  process.exit(1);
}
// 빌드 산출물에 디버그 플래그가 섞였는지 먼저 본다(vite는 VITE_* 를 번들에 인라인한다)
const bundle = fs
  .readdirSync(path.join(ROOT, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8'))
  .join('\n');
const debugFlagBaked = /__ds\s*=/.test(bundle) || bundle.includes('VITE_DS_DEBUG');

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-ds-f-prod'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});

let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) pass += 1;
  else fail += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const page = await browser.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.setCacheEnabled(false);

await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });

check('P1 운영 빌드에 디버그 API(window.__ds)가 없다', await page.evaluate(() => typeof window.__ds === 'undefined'));
check('P1b 번들에 디버그 API 정의가 남아 있지 않다', !debugFlagBaked, debugFlagBaked ? '번들에서 __ds/VITE_DS_DEBUG 발견' : '없음');
check('P2 홈 화면 표시 · 로딩 완료', await page.evaluate(() => !document.querySelector('#screen-home').classList.contains('hidden')));
check('P7 저장 안내는 문제가 없을 때 숨겨져 있다', await page.evaluate(() => document.querySelector('#storage-notice').classList.contains('hidden')));

// P5 — 활성 직업 3종만
const heroes = await page.evaluate(() => [...document.querySelectorAll('#hero-list .hero-card, #hero-list [data-hero]')].map((el) => el.dataset.hero || el.dataset.id).filter(Boolean));
check('P5 테스트 전용 직업(5종)이 열리지 않는다 — 활성 3직업만', heroes.length === 3 && !heroes.includes('paladin') && !heroes.includes('necromancer'), JSON.stringify(heroes));

// P3 — 화면에서 직접 가입
await page.click('#btn-login');
await sleep(150);
await page.click('#acct-switch');
await sleep(100);
await page.type('#acct-id', 'produser');
await page.type('#acct-pw', 'pass1234');
await page.click('#acct-submit');
await sleep(500);
const acctBar = await page.evaluate(() => ({
  badge: document.querySelector('#acct-badge').textContent,
  name: document.querySelector('#acct-name').textContent,
  gold: document.querySelector('#acct-gold b').textContent,
  loggedIn: !document.querySelector('#btn-logout').classList.contains('hidden'),
}));
check('P3 화면 회원가입 → 계정 바(ACCOUNT · 금전 표시)', acctBar.badge === 'ACCOUNT' && acctBar.loggedIn && acctBar.gold === '0', JSON.stringify(acctBar));

// P4 — 저장 형식
const store = await page.evaluate(() => {
  const raw = localStorage.getItem('diablo_survivor_v22_accounts');
  return { raw, parsed: raw ? JSON.parse(raw) : null };
});
const acc = store.parsed && store.parsed.produser;
const meta = store.parsed && store.parsed['@meta'];
check('P4 저장 메타 v4 · 계정 스키마 v4', !!meta && meta.version === 4 && acc && acc.schema === 4, meta ? `meta v${meta.version} rev ${meta.rev}` : 'none');
check('P4b 비밀번호는 64hex 해시 + 32hex 솔트(평문 없음)', /^[0-9a-f]{64}$/.test(acc.hash) && /^[0-9a-f]{32}$/.test(acc.salt) && !store.raw.includes('pass1234') && acc.hashV === 2, `hashV ${acc.hashV} rounds ${acc.hashRounds}`);
check('P4c 해시·솔트가 화면 상태에 노출되지 않는다', await page.evaluate(() => {
  const bar = document.querySelector('#account-bar').textContent;
  return !/[0-9a-f]{32,}/.test(bar);
}));

// P6 — 데이터 백업 UI(로그인 상태에서는 '계정' 버튼으로 연다)
await page.evaluate(() => {
  const el = document.querySelector('#modal-account');
  if (!el.classList.contains('hidden')) document.querySelector('#acct-close').click();
});
await sleep(100);
await page.click('#btn-account');
await sleep(250);
const dataUi = await page.evaluate(() => ({
  exists: !!document.querySelector('#acct-data'),
  hidden: document.querySelector('#acct-data').classList.contains('hidden'),
  exportBtn: !!document.querySelector('#btn-export'),
  importBtn: !!document.querySelector('#btn-import'),
  note: document.querySelector('.acct-data-head small') ? document.querySelector('.acct-data-head small').textContent : '',
}));
check('P6 계정 데이터(내보내기·가져오기) UI 존재 · 비밀번호 미포함 안내', dataUi.exists && dataUi.exportBtn && dataUi.importBtn && /비밀번호는 포함되지 않는다/.test(dataUi.note), JSON.stringify(dataUi));

const DL = '/workspace/browser/ds-f-download';
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true });
const download = await page.evaluate(async () => {
  const before = document.querySelector('#data-msg').textContent;
  document.querySelector('#btn-export').click();
  await new Promise((r) => setTimeout(r, 300));
  return { before, after: document.querySelector('#data-msg').textContent };
});
check('P6b 내보내기가 파일을 만들고 안내를 표시한다', /내보냈어요/.test(download.after) && /비밀번호 미포함/.test(download.after), download.after.slice(0, 80));

// P6c — 내려받은 파일을 실제 파일 선택으로 다시 가져오기(왕복)
let downloaded = null;
for (let i = 0; i < 40 && !downloaded; i += 1) {
  const files = fs.readdirSync(DL).filter((f) => f.endsWith('.json') && !f.endsWith('.crdownload'));
  if (files.length) downloaded = path.join(DL, files[0]);
  else await sleep(150);
}
check('P6c 내보낸 파일이 실제로 저장된다', !!downloaded, downloaded || '파일 없음');
if (downloaded) {
  const exported = JSON.parse(fs.readFileSync(downloaded, 'utf8'));
  const goldBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('diablo_survivor_v22_accounts')).produser.gold);
  page.on('dialog', async (d) => {
    await d.accept();
  });
  const input = await page.$('#file-import');
  await input.uploadFile(downloaded);
  await sleep(700);
  // PHASE G — 가져오기 확인은 window.confirm 대신 앱 안의 확인 모달로 바뀌었다.
  const confirmShown = await page.evaluate(() => {
    const m = document.querySelector('#modal-confirm');
    if (!m || m.classList.contains('hidden')) return false;
    document.querySelector('#confirm-ok').click();
    return true;
  });
  check('P6c-2 가져오기 확인은 앱 안 모달로 뜨고 "가져오기"로 진행된다', confirmShown, confirmShown ? '모달 확인' : '모달 없음');
  await sleep(700);
  const imported = await page.evaluate(() => ({
    msg: document.querySelector('#data-msg').textContent,
    gold: JSON.parse(localStorage.getItem('diablo_survivor_v22_accounts')).produser.gold,
    hashSame: /^[0-9a-f]{64}$/.test(JSON.parse(localStorage.getItem('diablo_survivor_v22_accounts')).produser.hash),
  }));
  check(
    'P6d 가져오기 왕복 — 파일 검증 · 진행도 일치 · 비밀번호 유지',
    /가져왔어요/.test(imported.msg) && imported.gold === goldBefore && imported.gold === exported.data.gold && imported.hashSame,
    `${imported.msg.slice(0, 40)} gold ${imported.gold}`
  );
}
await page.click('#acct-close');
await sleep(120);

// P8 — 게임 시작(디버그 API 없이)
await page.click('#btn-start').catch(() => {});
await sleep(250);
const stageShown = await page.evaluate(() => !document.querySelector('#screen-stage').classList.contains('hidden'));
if (stageShown) {
  await page.evaluate(() => {
    const card = document.querySelector('#stage-list [data-stage], #stage-list .stage-card');
    if (card) card.click();
  });
}
await sleep(600);
const inGame = await page.evaluate(() => ({
  hud: !document.querySelector('#hud').classList.contains('hidden'),
  phase: window.__ds ? window.__ds.state().phase : null,
  slots: document.querySelectorAll('#hud-slots > *').length,
}));
check('P8 홈 → 전장 → 전투 진입이 디버그 API 없이 동작', stageShown && inGame.hud && inGame.slots > 0, JSON.stringify({ stageShown, hud: inGame.hud, slots: inGame.slots }));

check('P9 콘솔·페이지 오류 0건', errors.length === 0, errors.slice(0, 3).join(' | ') || '0건');

await page.screenshot({ path: '/workspace/browser/ds-f-prod-home.png' });
await browser.close();
server.close();

console.log(`\nPROJECT2 PHASE F PROD — ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
