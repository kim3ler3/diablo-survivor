// DARK SURVIVORS — PROJECT 4 PHASE E · 운영 빌드 캡처(디버그 API 없이 실제 클릭 동선)
//   사용: node scripts/shot-p4e-prod.mjs [--vp 1280x800] [--port 5642]
//   결과: /workspace/reports/diablo-survivor-project4-phase-e/shots/prod-<화면>-<뷰포트>.png
//   동선: 홈(게스트) → 회원가입 → 홈 → 시작 → 전장(쉬움/보통/어려움) → 홈(난이도 동기화)
//         → 전장 → 카드 클릭으로 출격 → 일시정지 나가기 → 결과 → 홈(지난 전장·난이도)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const ROOT = path.resolve(arg('--root', '/workspace/drafts/diablo-survivor/dist'));
const OUT = '/workspace/reports/diablo-survivor-project4-phase-e/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5642));
const ONLY = arg('--vp', 'all');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4e-prod-${process.pid}`],
  headless: 'shell',
});
const VPS = [
  { w: 1280, h: 800, tag: '1280x800', dpr: 1, mobile: false },
  { w: 390, h: 844, tag: '390x844', dpr: 2, mobile: true },
  { w: 360, h: 640, tag: '360x640', dpr: 2, mobile: true },
  { w: 844, h: 390, tag: '844x390', dpr: 1, mobile: true },
  { w: 768, h: 700, tag: '768x700', dpr: 2, mobile: true },
  { w: 1024, h: 768, tag: '1024x768', dpr: 1, mobile: false },
];
const errors = [];
const facts = [];
for (const vp of VPS) {
  if (ONLY !== 'all' && !ONLY.split(',').includes(vp.tag)) continue;
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  page.on('pageerror', (e) => errors.push(`[${vp.tag}] ` + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${vp.tag}] ` + m.text());
  });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  const settle = async () => {
    await sleep(360);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
    await sleep(220);
  };
  const shot = async (name) => {
    await settle();
    await page.screenshot({ path: path.join(OUT, `prod-${name}-${vp.tag}.png`) });
  };
  const state = () =>
    page.evaluate(() => {
      const w = document.querySelector('.home-wrap');
      const sw = document.querySelector('.stage-wrap');
      const b = document.querySelector('#btn-start').getBoundingClientRect();
      return {
        debugApi: typeof window.__ds,
        homeScroll: w ? [w.scrollHeight, w.clientHeight] : null,
        stageScroll: sw ? [sw.scrollHeight, sw.clientHeight] : null,
        startVisible: b.top >= 0 && b.bottom <= innerHeight + 1,
        chips: [...document.querySelectorAll('#launch-state .ls-chip')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
        startSub: (document.querySelector('#btn-start .bs-sub') || {}).textContent,
        rail: [...document.querySelectorAll('#stage-diff .sd-btn')].map((x) => x.textContent.replace(/\s+/g, ' ').trim() + (x.classList.contains('sel') ? '*' : '')),
        cards: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => ({
          stage: c.dataset.stage,
          h: Math.round(c.getBoundingClientRect().height),
          clip: c.scrollHeight - c.clientHeight,
          bodyClip: c.querySelector('.stage-body').scrollHeight - c.querySelector('.stage-body').clientHeight,
          go: !!c.querySelector('.stage-go, .stage-run'),
        })),
        hud: !document.querySelector('#hud').classList.contains('hidden'),
      };
    });

  const f = { vp: vp.tag, steps: {} };
  f.steps.guest = await state();
  await shot('home-guest');

  // 실제 클릭으로 회원가입
  await page.evaluate(() => document.querySelector('#btn-login').click());
  await sleep(280);
  await page.evaluate(() => document.querySelector('#acct-switch').click());
  await sleep(200);
  await page.type('#acct-id', 'p4euser');
  await page.type('#acct-pw', 'pass1234');
  await page.evaluate(() => document.querySelector('#acct-submit').click());
  await sleep(760);
  await shot('home');

  // 시작 → 전장 선택(쉬움)
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(340);
  f.steps.stageEasy = await state();
  await shot('stage-easy');

  // 난이도 레일 — 보통 · 어려움
  await page.evaluate(() => document.querySelector('#stage-diff .sd-btn[data-diff="normal"]').click());
  await sleep(260);
  f.steps.stageNormal = await state();
  await shot('stage-normal');
  await page.evaluate(() => document.querySelector('#stage-diff .sd-btn[data-diff="hard"]').click());
  await sleep(260);
  f.steps.stageHard = await state();
  await shot('stage-hard');

  // 홈 복귀 — 로비 난이도가 어려움으로 동기화
  await page.evaluate(() => document.querySelector('#btn-stage-back').click());
  await sleep(320);
  f.steps.homeBackFromStage = await state();
  await shot('home-after-stage');

  // 전장 화면의 전적 버튼 → 전적 모달
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(300);
  await page.evaluate(() => document.querySelector('#btn-stage-records').click());
  await sleep(360);
  await shot('stage-records');
  await page.evaluate(() => document.querySelector('#btn-rec-close').click());
  await sleep(220);

  // 카드 클릭으로 곧바로 출격 → 전투
  await page.evaluate(() => document.querySelector('#stage-list .stage-card[data-stage="forest"]').click());
  await sleep(700);
  f.steps.inGame = await state();
  await shot('game');

  // 일시정지 → 나가기(진행도 정산) → 결과 → 홈(지난 전장 칩)
  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(320);
  await page.evaluate(() => document.querySelector('#btn-quit').click());
  await sleep(600);
  await shot('over');
  await page.evaluate(() => document.querySelector('#btn-home').click());
  await sleep(420);
  f.steps.homeAfterRun = await state();
  await shot('home-after-run');

  // 다시 전장 — 방금 출격한 전장의 기록·클리어 표시가 붙는다
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(340);
  f.steps.stageAfterRun = await state();
  await shot('stage-after-run');

  facts.push(f);
  await page.close();
}
const factsPath = path.join(OUT, 'prod-facts.json');
let merged = facts;
if (ONLY !== 'all' && fs.existsSync(factsPath)) {
  try {
    const prev = JSON.parse(fs.readFileSync(factsPath, 'utf8')).facts || [];
    merged = [...prev.filter((p) => !facts.some((f) => f.vp === p.vp)), ...facts].sort((a, b) => VPS.findIndex((v) => v.tag === a.vp) - VPS.findIndex((v) => v.tag === b.vp));
  } catch {}
}
fs.writeFileSync(factsPath, JSON.stringify({ errors, facts: merged }, null, 1));
await browser.close();
server.close();
console.log('운영 빌드 캡처 완료 · 오류 ' + errors.length + '건');
for (const f of facts) console.log(f.vp, '홈', JSON.stringify(f.steps.guest.homeScroll), '전장', JSON.stringify(f.steps.stageEasy.stageScroll), '레일', f.steps.stageEasy.rail.join(' / '), '카드', f.steps.stageEasy.cards.map((c) => c.stage + ':' + c.h).join(','));
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
