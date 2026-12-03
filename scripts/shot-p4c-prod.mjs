// DARK SURVIVORS — PROJECT 4 PHASE C · 운영 빌드 로비·메뉴 캡처(디버그 API 없이 실제 클릭 동선)
//   사용: node scripts/shot-p4c-prod.mjs [--vp 1280x800]
//   결과: /workspace/reports/diablo-survivor-project4-phase-c/shots/final-<화면>-<뷰포트>.png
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-c/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5541));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4c-prod-${process.pid}`],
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
const facts = [];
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
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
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
    await page.screenshot({ path: path.join(OUT, `final-${name}-${vp.tag}.png`) });
  };
  facts.push({
    vp: vp.tag,
    debugApi: await page.evaluate(() => typeof window.__ds),
    startVisible: await page.evaluate(() => {
      const b = document.querySelector('#btn-start').getBoundingClientRect();
      return b.top >= 0 && b.bottom <= innerHeight + 1;
    }),
  });
  await sleep(350);
  await shot('home-guest');

  // 실제 클릭으로 가입 → 계정 상태
  await page.evaluate(() => document.querySelector('#btn-login').click());
  await sleep(250);
  await page.evaluate(() => document.querySelector('#acct-switch').click());
  await sleep(160);
  await page.type('#acct-id', 'p4cuser');
  await page.type('#acct-pw', 'pass1234');
  await page.evaluate(() => document.querySelector('#acct-submit').click());
  await sleep(600);
  await shot('home');
  // 메뉴(모달)
  await page.evaluate(() => document.querySelector('#btn-account').click());
  await sleep(350);
  await shot('menu-account');
  await page.evaluate(() => document.querySelector('#acct-close').click());
  await page.evaluate(() => document.querySelector('#btn-settings').click());
  await sleep(350);
  await shot('menu-settings');
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(200);
  await page.evaluate(() => document.querySelector('#btn-shop').click());
  await sleep(350);
  await shot('menu-shop');
  await page.evaluate(() => document.querySelector('#btn-shop-close').click());
  await page.evaluate(() => document.querySelector('#btn-challenges').click());
  await sleep(350);
  await shot('menu-challenges');
  await page.evaluate(() => document.querySelector('#btn-ch-close').click());
  await page.evaluate(() => document.querySelector('#btn-codex').click());
  await sleep(350);
  await shot('menu-codex');
  await page.evaluate(() => document.querySelector('#btn-codex-close').click());
  await sleep(200);
  await page.evaluate(() => document.querySelector('#hero-list .hero-card[data-hero="sorceress"]')?.click());
  await sleep(250);
  await shot('home-sorceress');
  await page.close();
}
await browser.close();
server.close();
console.log('운영 빌드 캡처 완료 · 오류 ' + errors.length + '건');
console.log(JSON.stringify(facts));
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
