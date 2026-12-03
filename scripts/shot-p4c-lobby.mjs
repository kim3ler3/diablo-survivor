// DARK SURVIVORS — PROJECT 4 PHASE C · 메인 로비 캡처(로컬 전용)
//   사용: node scripts/shot-p4c-lobby.mjs [--root dist-debug] [--tag dev]
//   결과: /workspace/reports/diablo-survivor-project4-phase-c/shots/<tag>-<화면>-<뷰포트>.png
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const ROOT = path.resolve(arg('--root', '/workspace/drafts/diablo-survivor/dist-debug'));
const TAG = arg('--tag', 'dev');
const OUT = '/workspace/reports/diablo-survivor-project4-phase-c/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5521));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4c-shots-${process.pid}`],
  headless: 'shell',
});

const VPS = [
  { w: 1280, h: 800, tag: '1280x800', dpr: 1, mobile: false },
  { w: 390, h: 844, tag: '390x844', dpr: 2, mobile: true },
  { w: 360, h: 640, tag: '360x640', dpr: 2, mobile: true },
  { w: 844, h: 390, tag: '844x390', dpr: 1, mobile: true },
  { w: 768, h: 700, tag: '768x700', dpr: 2, mobile: true },
];

const errors = [];
for (const vp of VPS) {
  if (ONLY !== 'all' && ONLY !== vp.tag) continue;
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
  // 이미지 디코딩을 기다린다(고해상도 캡처에서 늦게 그려지는 것을 막는다)
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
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
    await sleep(140);
    await page.screenshot({ path: path.join(OUT, `${TAG}-${name}-${vp.tag}.png`) });
  };

  await sleep(400);
  await shot('home-guest');

  // 계정 상태(금전·강화 표시)
  await page.evaluate(() => {
    const ds = window.__ds;
    ds.ui.signup('p4c', 'test1234');
    ds.ui.toHome();
  });
  await sleep(500);
  await shot('home-account');

  // 다른 직업 선택(강조 확인)
  await page.evaluate(() => document.querySelector('#hero-list .hero-card[data-hero="barbarian"]')?.click());
  await sleep(260);
  await shot('home-barbarian');
  await page.evaluate(() => document.querySelector('#hero-list .hero-card[data-hero="sorceress"]')?.click());
  await sleep(260);
  await shot('home-sorceress');

  // 설정(로비에서 열기)
  await page.evaluate(() => document.querySelector('#btn-settings')?.click());
  await sleep(420);
  await shot('settings');
  await page.evaluate(() => document.querySelector('#btn-resume')?.click());
  await sleep(250);

  // 스크롤 하단(작은 화면에서 출격 바가 고정되는지)
  await page.evaluate(() => {
    const w = document.querySelector('.home-wrap');
    if (w) w.scrollTop = w.scrollHeight;
  });
  await sleep(200);
  await shot('home-scrolled');

  await page.close();
}
await browser.close();
server.close();
console.log(`PHASE C 로비 캡처 완료 · 오류 ${errors.length}건`);
if (errors.length) console.log(errors.slice(0, 8).join('\n'));
