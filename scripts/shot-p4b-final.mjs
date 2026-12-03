// PROJECT 4 PHASE B — 운영 빌드 최종 캡처(디버그 API 없이 실제 클릭 동선)
//   사용: node scripts/shot-p4b-final.mjs
//   결과: /workspace/reports/diablo-survivor-project4-phase-b/shots/final-<화면>-<뷰포트>.png
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/reports/diablo-survivor-project4-phase-b/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5488;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => {
  const u = decodeURIComponent((q.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return s.writeHead(404).end('x');
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4b-final-${process.pid}`],
  headless: 'shell',
});
const errors = [];
const VPS = [
  { w: 1280, h: 800, tag: '1280x800', dpr: 1, mobile: false },
  { w: 390, h: 844, tag: '390x844', dpr: 2, mobile: true },
  { w: 360, h: 640, tag: '360x640', dpr: 2, mobile: true },
  { w: 844, h: 390, tag: '844x390', dpr: 1, mobile: true },
];
for (const vp of VPS) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  page.on('pageerror', (e) => errors.push(`[${vp.tag}] ` + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${vp.tag}] ` + m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await sleep(500);
  const settle = () =>
    page.evaluate(() => {
      document.getAnimations().forEach((a) => {
        try {
          a.finish();
        } catch {}
      });
    });
  const shot = async (name) => {
    await settle();
    await sleep(120);
    await page.screenshot({ path: path.join(OUT, `final-${name}-${vp.tag}.png`) });
  };
  await shot('home');
  // 전장 선택
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(420);
  await shot('stage');
  // 실제 판 시작(첫 전장 카드)
  await page.evaluate(() => document.querySelector('#stage-list .stage-card').click());
  await sleep(1200);
  await page.evaluate(() => {
    if (document.querySelector('#modal-levelup:not(.hidden)')) document.querySelector('#modal-levelup .pick-card')?.click();
  });
  await sleep(500);
  await shot('play');
  // 일시정지
  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(420);
  await shot('pause');
  // 안내 모달(일시정지 안내 링크)
  await page.evaluate(() => document.querySelector('#btn-pause-guide')?.click());
  await sleep(420);
  await shot('guide');
  await page.evaluate(() => document.querySelector('#guide-close')?.click());
  await page.evaluate(() => document.querySelector('#btn-resume')?.click());
  await sleep(300);
  await page.close();
}
await browser.close();
server.close();
console.log('운영 빌드 캡처 완료 · 콘솔/페이지 오류 ' + errors.length + '건');
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
