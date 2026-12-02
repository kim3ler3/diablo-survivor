// PROJECT 3 PHASE L — 운영 빌드(dist) 실검증 + 스크린샷 (디버그 API 없이 UI 클릭만 사용)
//   사용: node scripts/shot-project3-phase-l.mjs [출력폴더]
//   확인: window.__ds 미노출 · 콘솔/페이지 오류 0 · 홈/전장/전투/일시정지(품질·사운드·흔들림)/도감/도전과제/강화
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-l';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.DS_PORT || 5451);
const ONLY = process.env.ONLY || 'all';
const want = (k) => ONLY === 'all' || ONLY === k;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const shotLog = [];

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3l-shot-${process.pid}`],
  headless: 'shell',
});

const click = async (page, sel, label) => {
  const ok = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  }, sel);
  if (!ok) console.log('  ! 없음 ', label || sel);
  return ok;
};
const shot = async (page, name) => {
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await sleep(180);
  await page.screenshot({ path: path.join(OUT, name) });
  shotLog.push(name);
  console.log('  · ' + name);
};

async function open(vp, label) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport(vp);
  page.on('pageerror', (e) => errors.push(`[${label}][pageerror] ` + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${label}][console] ` + m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  const exposed = await page.evaluate(() => typeof window.__ds !== 'undefined');
  console.log(`  · ${label}: window.__ds 노출 = ${exposed}`);
  if (exposed) errors.push(`[${label}] window.__ds 가 운영 빌드에 노출됨`);
  await sleep(500);
  return page;
}

// 계정 생성(로컬 저장) — 도감·도전과제·강화 화면을 열기 위해 필요
async function signup(page) {
  await click(page, '#btn-login', '로그인 열기');
  await sleep(250);
  await click(page, '#acct-switch', '회원가입 전환');
  await sleep(200);
  await page.evaluate(() => {
    document.querySelector('#acct-id').value = 'phaseL';
    document.querySelector('#acct-pw').value = 'test1234';
    document.querySelector('#acct-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
  await sleep(700);
  const who = await page.evaluate(() => document.querySelector('#acct-name')?.textContent?.trim() || '');
  console.log('  · 가입 결과:', who);
}

async function toBattle(page, stage = 'forest', diff = 'easy') {
  await click(page, `.hero-card[data-hero="sorceress"]`, '소서리스');
  await sleep(150);
  await click(page, `#diff-btns .diff-btn[data-diff="${diff}"]`, diff);
  await sleep(150);
  await click(page, '#btn-start', '지옥으로 향하다');
  await sleep(400);
  await click(page, `#stage-list .stage-card[data-stage="${stage}"]`, stage);
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
}

// 레벨업 카드 자동 선택 + 이동(포인터 드래그)로 20초 가까이 생존
async function play(page, seconds) {
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) {
    await page.evaluate(() => {
      const card = document.querySelector('#modal-levelup .pick-card');
      if (card) card.click();
    });
    await sleep(400);
  }
}

// ---------- PC 1280×800 ----------
if (want('pc')) {
  const pc = await open({ width: 1280, height: 800, deviceScaleFactor: 1 }, 'PC');
  await pc.evaluate(() => localStorage.clear());
  await pc.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await pc.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(600);
  await shot(pc, '01-pc-home-lobby.png');
  await signup(pc);
  await shot(pc, '02-pc-home-account.png');
  await click(pc, '#btn-codex');
  await sleep(400);
  await shot(pc, '03-pc-codex-weapons.png');
  await click(pc, '#codex-tabs .codex-tab[data-tab="evolutions"]');
  await sleep(400);
  await shot(pc, '04-pc-codex-evolutions.png');
  await click(pc, '#btn-codex-close');
  await sleep(250);
  await click(pc, '#btn-challenges');
  await sleep(400);
  await shot(pc, '05-pc-challenges.png');
  await click(pc, '#btn-ch-close');
  await sleep(250);
  await click(pc, '#btn-shop');
  await sleep(400);
  await shot(pc, '06-pc-shop-upgrade.png');
  await click(pc, '#btn-shop-close');
  await sleep(250);
  await click(pc, '#btn-start');
  await sleep(500);
  await shot(pc, '07-pc-stage-select.png');
  await click(pc, '#btn-stage-back');
  await sleep(300);
  await toBattle(pc, 'hell', 'easy');
  await play(pc, 22);
  await shot(pc, '08-pc-battle-hell.png');
  await click(pc, '#btn-pause');
  await sleep(500);
  await shot(pc, '09-pc-pause-quality.png');
  await click(pc, '#quality-btns .dmg-mode-btn[data-quality="high"]');
  await sleep(400);
  await shot(pc, '10-pc-pause-quality-high.png');
  await click(pc, '#shake-presets .dmg-mode-btn[data-shake="35"]');
  await sleep(350);
  await shot(pc, '11-pc-pause-shake-audio.png');
  await pc.close();
}

// ---------- 모바일 390×844 ----------
if (want('mobile')) {
  const mp = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'mobile');
  await mp.evaluate(() => localStorage.clear());
  await mp.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await mp.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(600);
  await shot(mp, '20-mobile-home-lobby.png');
  await toBattle(mp, 'forest', 'easy');
  await play(mp, 20);
  await shot(mp, '21-mobile-battle-forest.png');
  await click(mp, '#btn-pause');
  await sleep(500);
  await shot(mp, '22-mobile-pause-quality.png');
  await click(mp, '#quality-btns .dmg-mode-btn[data-quality="low"]');
  await sleep(400);
  await shot(mp, '23-mobile-pause-quality-low.png');
  await click(mp, '#btn-resume');
  await sleep(600);
  await shot(mp, '24-mobile-battle-low.png');
  await click(mp, '#btn-pause');
  await sleep(300);
  await click(mp, '#quality-btns .dmg-mode-btn[data-quality="normal"]');
  await sleep(300);
  await click(mp, '#btn-resume');
  await mp.close();
}

// ---------- 폴드8 펼침 근사(884×1104) ----------
if (want('fold8')) {
  const fd = await open({ width: 884, height: 1104, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'fold8');
  await fd.evaluate(() => localStorage.clear());
  await fd.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await fd.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(600);
  await shot(fd, '30-fold8-unfolded-home.png');
  await toBattle(fd, 'cow', 'normal');
  await play(fd, 18);
  await shot(fd, '31-fold8-unfolded-battle.png');
  await click(fd, '#btn-pause');
  await sleep(400);
  await shot(fd, '32-fold8-unfolded-pause.png');
  await fd.close();
}

await browser.close();
server.close();
fs.writeFileSync(path.join(OUT, 'shot-log.json'), JSON.stringify({ files: shotLog, errors }, null, 2));
console.log(`완료 — ${OUT} · 캡처 ${shotLog.length}장 · 오류 ${errors.length}`);
if (errors.length) console.log(errors.slice(0, 10).join('\n'));
