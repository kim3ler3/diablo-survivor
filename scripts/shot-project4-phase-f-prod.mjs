// DARK SURVIVORS — PROJECT 4 PHASE F · 운영 빌드 캡처(디버그 API 없이 실제 클릭 동선)
//   사용: node scripts/shot-project4-phase-f-prod.mjs [--vp 390x844,1280x800] [--port 5648]
//   결과: /workspace/reports/diablo-survivor-project4-phase-f/shots/prod-<화면>-<뷰포트>.png + prod-facts.json
//   동선: 게스트 → 회원가입 → 시작 → 전장 카드 → 전투(HUD) → 자연 레벨업(대기) → 일시정지 → 계속하기 → 일시정지 → 나가기 → 결과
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-f/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5648));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4f-prod-${process.pid}`],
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
  await sleep(400);
  const shot = async (name) => {
    await sleep(260);
    await page.screenshot({ path: path.join(OUT, `prod-${name}-${vp.tag}.png`) });
  };
  const hudState = () =>
    page.evaluate(() => {
      const vis = (el) => !!el && !el.closest('.hidden');
      const small = [];
      const walker = document.createTreeWalker(document.querySelector('#hud'), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const t = walker.currentNode;
        if (!t.textContent.trim()) continue;
        const el = t.parentElement;
        if (!el || !vis(el)) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 10.99) small.push(`${el.id || el.className}:${fs}`);
      }
      const taps = [...document.querySelectorAll('#hud button')].filter((b) => vis(b)).map((b) => {
        const r = b.getBoundingClientRect();
        return `${b.id}:${Math.round(r.width)}x${Math.round(r.height)}`;
      });
      const box = (sel) => {
        const el = document.querySelector(sel);
        if (!el || !vis(el)) return null;
        const b = el.getBoundingClientRect();
        return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
      };
      return {
        debugApi: typeof window.__ds,
        hud: box('#hud'),
        status: box('.hud-status'),
        hp: box('#hud-hp'),
        stage: box('.hud-stage'),
        timer: (document.querySelector('#hud-timer') || {}).textContent,
        buttons: taps,
        slots: box('#hud-slots'),
        zoom: box('.hud-zoom'),
        boss: box('#hud-boss'),
        smallText: small,
        docOverflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
  const f = { vp: vp.tag, steps: {} };

  // 회원가입(실제 클릭)
  await page.evaluate(() => document.querySelector('#btn-login').click());
  await sleep(280);
  await page.evaluate(() => document.querySelector('#acct-switch').click());
  await sleep(200);
  await page.type('#acct-id', 'p4fuser');
  await page.type('#acct-pw', 'pass1234');
  await page.evaluate(() => document.querySelector('#acct-submit').click());
  await sleep(800);

  // 시작 → 전장 → 카드 클릭 출격
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(360);
  await page.evaluate(() => document.querySelector('#stage-list .stage-card[data-stage="forest"]').click());
  await sleep(900);
  f.steps.game = await hudState();
  await shot('game');

  // 자연 레벨업을 기다린다(자동 공격) — 최대 30초
  let lv = false;
  for (let i = 0; i < 30; i++) {
    lv = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (lv) break;
    await sleep(1000);
  }
  f.steps.levelup = { appeared: lv };
  if (lv) {
    await shot('levelup');
    f.steps.levelup.title = await page.evaluate(() => document.querySelector('#modal-levelup .levelup-title')?.textContent.replace(/\s+/g, ' ').trim());
    f.steps.levelup.cards = await page.evaluate(() => [...document.querySelectorAll('#card-list .pick-card')].map((el) => ({ t: el.querySelector('.pick-title')?.textContent, h: Math.round(el.getBoundingClientRect().height), inView: el.getBoundingClientRect().bottom <= innerHeight + 1 })));
    await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
    await sleep(400);
  }

  // 일시정지 — CTA 화면 안 + 설정까지 스크롤
  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(420);
  f.steps.pause = await page.evaluate(() => {
    const card = document.querySelector('#modal-pause .pause-card');
    const b = card.getBoundingClientRect();
    const cta = document.querySelector('#btn-resume').getBoundingClientRect();
    const bgm = document.querySelector('#bgm-range').getBoundingClientRect();
    return {
      open: !document.querySelector('#modal-pause').classList.contains('hidden'),
      card: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)],
      inside: b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1,
      scroll: [card.scrollHeight, card.clientHeight],
      ctaVisible: cta.top >= -1 && cta.bottom <= innerHeight + 1,
      ctaH: Math.round(cta.height),
      bgmW: Math.round(bgm.width),
      stats: [...document.querySelectorAll('#pause-stats > div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
      groups: [...document.querySelectorAll('.pause-settings .dmg-setting')].map((g) => g.querySelector('.dmg-setting-head span')?.textContent),
      overflowX: card.scrollWidth - card.clientWidth,
    };
  });
  await shot('pause');
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(300);
  await shot('game-resumed');
  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(320);
  await page.evaluate(() => document.querySelector('#btn-quit').click());
  await sleep(700);
  f.steps.over = await page.evaluate(() => !document.querySelector('#modal-over').classList.contains('hidden'));
  await shot('over');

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
for (const f of facts) {
  const g = f.steps.game;
  console.log(f.vp, 'debugApi', g.debugApi, 'HUD', JSON.stringify(g.status), 'slots', JSON.stringify(g.slots), '버튼', g.buttons.join(','), '<11px', g.smallText.length, 'pause CTA', f.steps.pause?.ctaVisible, 'scroll', JSON.stringify(f.steps.pause?.scroll), '레벨업', f.steps.levelup?.appeared);
}
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
