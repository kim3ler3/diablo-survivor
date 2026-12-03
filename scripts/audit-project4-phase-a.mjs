// PROJECT 4 PHASE A — 반응형·터치 보조 감사(추가 계측)
//   사용: node scripts/audit-project4-phase-a.mjs
//   확인: 9슬롯 HUD(390) · 844×390 가로 · 360×640 소형 · 모달 카드/버튼 화면 안 여부
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = '/workspace/reports/diablo-survivor-project4-phase-a';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  const b = fs.readFileSync(f); res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(b);
});
await new Promise((r) => server.listen(5481, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu'],
  headless: 'shell',
});
const results = [];
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://127.0.0.1:5481/diablo-survivor/', { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');
await sleep(400);
await page.evaluate(() => { window.__ds.ui.signup('auditx', 'test1234'); });
await sleep(400);

const measureModal = async (tag, sel) => {
  const m = await page.evaluate((s) => {
    const vw = innerWidth, vh = innerHeight;
    const el = document.querySelector(s);
    if (!el) return { missing: true };
    const b = el.getBoundingClientRect();
    const btns = [...el.querySelectorAll('button')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => {
      const r = x.getBoundingClientRect();
      return { t: (x.textContent || x.getAttribute('aria-label') || '').trim().slice(0, 18), w: +r.width.toFixed(0), h: +r.height.toFixed(0), inView: r.top >= -1 && r.bottom <= vh + 1 };
    });
    return { vw, vh, rect: { l: +b.left.toFixed(0), t: +b.top.toFixed(0), w: +b.width.toFixed(0), h: +b.height.toFixed(0), b: +b.bottom.toFixed(0) }, inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1, scroll: `${el.scrollHeight}/${el.clientHeight}`, btns };
  }, sel);
  console.log(tag, JSON.stringify(m));
  results.push({ tag, ...m });
  return m;
};

// 1) 9슬롯 HUD
await page.evaluate(() => {
  window.__ds.ui.selectHero('amazon');
  window.__ds.ui.playHero('amazon', 'forest', 'normal');
});
await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'));
await sleep(600);
await page.evaluate(() => {
  const g = window.__ds.game;
  ['multiShot', 'piercer', 'lightningFury'].forEach((id) => g.debug.maxWeapon(id));
  ['projectiles', 'attackPower', 'magnet', 'attackSpeed', 'moveSpeed', 'vitality'].forEach((id) => g.debug.givePassive(id, 1));
  g.debug.god();
});
await sleep(600);
const slots = await page.evaluate(() => {
  const box = document.querySelector('#hud-slots');
  const r = box.getBoundingClientRect();
  const kids = [...box.children].map((c) => { const x = c.getBoundingClientRect(); return { w: +x.width.toFixed(0), h: +x.height.toFixed(0), l: +x.left.toFixed(0), t: +x.top.toFixed(0) }; });
  return { count: box.dataset.count, max: box.dataset.max, box: { l: +r.left.toFixed(0), t: +r.top.toFixed(0), w: +r.width.toFixed(0), h: +r.height.toFixed(0), bottom: +r.bottom.toFixed(0) }, kids, vw: innerWidth, overflowX: box.scrollWidth - box.clientWidth };
});
console.log('9슬롯 HUD', JSON.stringify(slots));
results.push({ tag: '9슬롯 HUD', ...slots });
await page.screenshot({ path: path.join(OUT, 'shots', 'extra-hud-9slots-mob.png') });
await page.evaluate(() => { document.querySelector('#modal-pause .hidden'); document.querySelector('#btn-pause').click(); });
await sleep(500);
await measureModal('390×844 일시정지 카드', '#modal-pause .modal-card');
const resumeVis = await page.evaluate(() => { const b = document.querySelector('#btn-resume').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), vh: innerHeight, visible: b.top >= 0 && b.bottom <= innerHeight }; });
console.log('390×844 계속하기', JSON.stringify(resumeVis));
results.push({ tag: '390×844 계속하기', ...resumeVis });
await page.evaluate(() => { document.querySelector('#btn-resume').click(); });

// 2) 844×390 가로
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(500);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(500);
await page.evaluate(() => { document.querySelector('#btn-shop').click(); });
await sleep(500);
const shopL = await measureModal('844×390 영구강화', '#modal-shop .modal-card');
await page.evaluate(() => { const c = document.querySelector('#modal-shop .modal-card'); c.scrollTop = c.scrollHeight; });
await sleep(200);
const shopFoot = await page.evaluate(() => { const b = document.querySelector('#btn-shop-close').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), vh: innerHeight, visible: b.top >= 0 && b.bottom <= innerHeight }; });
console.log('844×390 닫기 버튼', JSON.stringify(shopFoot));
results.push({ tag: '844×390 닫기', ...shopFoot });
await page.screenshot({ path: path.join(OUT, 'shots', 'extra-844x390-shop-mob.png') });
await page.evaluate(() => { document.querySelector('#btn-shop-close').click(); });
await sleep(300);
await page.evaluate(() => { document.querySelector('#btn-codex').click(); });
await sleep(500);
await measureModal('844×390 도감', '#modal-codex .modal-card');
await page.screenshot({ path: path.join(OUT, 'shots', 'extra-844x390-codex-mob.png') });
await page.evaluate(() => { document.querySelector('#btn-codex-close').click(); });

// 3) 360×640 소형 폰
await page.setViewport({ width: 360, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(500);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(500);
const homeFit = await page.evaluate(() => {
  const cta = document.querySelector('#btn-start').getBoundingClientRect();
  const wrap = document.querySelector('.home-wrap');
  return { cta: { top: Math.round(cta.top), bottom: Math.round(cta.bottom) }, vh: innerHeight, ctaVisible: cta.top >= 0 && cta.bottom <= innerHeight, wrapScroll: `${wrap.scrollHeight}/${wrap.clientHeight}`, hOver: document.documentElement.scrollWidth - innerWidth };
});
console.log('360×640 홈 CTA', JSON.stringify(homeFit));
results.push({ tag: '360×640 홈 CTA', ...homeFit });
await page.screenshot({ path: path.join(OUT, 'shots', 'extra-360x640-home-mob.png') });
await page.evaluate(() => { window.__ds.ui.playHero('amazon', 'forest', 'normal'); });
await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'));
await sleep(700);
await page.evaluate(() => { document.querySelector('#btn-pause').click(); });
await sleep(500);
const pause360 = await page.evaluate(() => {
  const b = document.querySelector('#btn-resume').getBoundingClientRect();
  const q = document.querySelector('#btn-quit').getBoundingClientRect();
  const card = document.querySelector('#modal-pause .modal-card');
  return { resume: { top: Math.round(b.top), bottom: Math.round(b.bottom) }, quit: { top: Math.round(q.top), bottom: Math.round(q.bottom) }, vh: innerHeight, card: `${card.scrollHeight}/${card.clientHeight}` };
});
console.log('360×640 일시정지', JSON.stringify(pause360));
results.push({ tag: '360×640 일시정지', ...pause360 });
await page.screenshot({ path: path.join(OUT, 'shots', 'extra-360x640-pause-mob.png') });

fs.writeFileSync(path.join(OUT, 'audit-extra.json'), JSON.stringify(results, null, 2));
await browser.close(); server.close();
