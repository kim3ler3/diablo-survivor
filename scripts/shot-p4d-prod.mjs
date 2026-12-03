// DARK SURVIVORS — PROJECT 4 PHASE D · 운영 빌드 캡처(디버그 API 없이 실제 클릭 동선)
//   사용: node scripts/shot-p4d-prod.mjs [--vp 1280x800] [--port 5641]
//   결과: /workspace/reports/diablo-survivor-project4-phase-d/shots/prod-<화면>-<뷰포트>.png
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-d/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5641));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4d-prod-${process.pid}`],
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
  const settle = async () => {
    await sleep(380);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
    await sleep(240);
  };
  const shot = async (name) => {
    await settle();
    await page.screenshot({ path: path.join(OUT, `prod-${name}-${vp.tag}.png`) });
  };
  facts.push({
    vp: vp.tag,
    debugApi: await page.evaluate(() => typeof window.__ds),
    startVisible: await page.evaluate(() => {
      const b = document.querySelector('#btn-start').getBoundingClientRect();
      return b.top >= 0 && b.bottom <= innerHeight + 1;
    }),
    scroll: await page.evaluate(() => {
      const w = document.querySelector('.home-wrap');
      return [w.scrollHeight, w.clientHeight];
    }),
  });
  await sleep(300);
  await shot('home-guest');

  // 실제 클릭으로 가입 → 계정 상태
  await page.evaluate(() => document.querySelector('#btn-login').click());
  await sleep(260);
  await page.evaluate(() => document.querySelector('#acct-switch').click());
  await sleep(180);
  await page.type('#acct-id', 'p4duser');
  await page.type('#acct-pw', 'pass1234');
  await page.evaluate(() => document.querySelector('#acct-submit').click());
  await sleep(700);
  await shot('home');
  for (const hero of ['sorceress', 'barbarian', 'amazon']) {
    await page.evaluate((id) => document.querySelector(`#hero-list .hero-card[data-hero="${id}"]`)?.click(), hero);
    await sleep(280);
    await shot(`home-${hero}`);
  }
  await page.evaluate(() => {
    const w = document.querySelector('.home-wrap');
    if (w) w.scrollTop = w.scrollHeight;
  });
  await sleep(220);
  await shot('home-scrolled');
  await page.close();
}
fs.writeFileSync(path.join(OUT, 'prod-facts.json'), JSON.stringify({ errors, facts }, null, 1));
await browser.close();
server.close();
console.log('운영 빌드 캡처 완료 · 오류 ' + errors.length + '건');
console.log(JSON.stringify(facts));
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
