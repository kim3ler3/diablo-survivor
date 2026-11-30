// v2.8.7 PHASE F — 전투 스크린샷 + 픽셀 지문(전/후 화면 동일성 대조)
//
// 사용
//   node scripts/shot-v287.mjs --root <dist> --out /workspace/reports/diablo-survivor-v287 --tag after
//   node scripts/shot-v287.mjs --root /workspace/tmp/ds-v286-base-dist --out /tmp/base --tag before --hashOnly
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const ROOT = arg('root', '/workspace/drafts/diablo-survivor/dist');
const OUT = arg('out', '/workspace/reports/diablo-survivor-v287');
const TAG = arg('tag', 'after');
const HASH_ONLY = argv.includes('--hashOnly');
const PORT = Number(arg('port', 5415));
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  const b = fs.readFileSync(f);
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': b.length });
  res.end(b);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const SCENES = [
  { id: 'mobile-sorceress-evo', w: 390, h: 844, mobile: true, hero: 'sorceress', ids: ['frozenOrb', 'chainLightning', 'emberWyrm'], seconds: 75 },
  { id: 'mobile-barbarian-evo', w: 390, h: 844, mobile: true, hero: 'barbarian', ids: ['whirlwind', 'hammerOfAncients', 'groundStomp'], seconds: 75 },
  { id: 'mobile-amazon-base', w: 390, h: 844, mobile: true, hero: 'amazon', ids: ['multiShot', 'arrowstorm', 'piercer'], seconds: 60, base: true },
  { id: 'pc-sorceress-evo', w: 1280, h: 800, mobile: false, hero: 'sorceress', ids: ['frozenOrb', 'chainLightning', 'emberWyrm'], seconds: 75 },
];

const hashes = {};
for (const sc of SCENES) {
  const browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-shot287-${process.pid}-${sc.id}`],
    headless: 'shell',
    defaultViewport: { width: sc.w, height: sc.h, deviceScaleFactor: 1, isMobile: sc.mobile, hasTouch: sc.mobile },
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; window.cancelAnimationFrame = () => {}; });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  const res = await page.evaluate((sc) => {
    try { window.__ds.audio.setMuted(true); } catch (e) {}
    const g = window.__ds.game;
    let a = 20261201;
    Math.random = function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    g.start(sc.hero, 'forest', 'hard');
    g.debug.god();
    g.wpns.length = 0;
    for (const id of sc.ids) {
      g.addWeapon(id, true);
      g.debug.maxWeapon(id);
      if (!sc.base) g.applyCard({ kind: 'evolve', weaponId: id });
    }
    g.setDamageMode('full');
    const steps = Math.round(sc.seconds * 60);
    for (let i = 0; i < steps; i++) {
      while (g.levelQueue > 0) { g.phase = 'levelup'; g.buildChoices(3, false); g.phase = 'playing'; g.levelQueue = 0; }
      const p = g.player;
      p.moveX = Math.cos(g.time * 0.7);
      p.moveY = Math.sin(g.time * 0.9) * 0.6;
      g.update(1 / 60);
    }
    // 같은 상태에서 한 번 그린 화면의 픽셀 지문(FNV-1a)
    g.updateCamera(1 / 60);
    g.renderer.draw(g, 1 / 60);
    const cv = g.renderer.canvas;
    const ctx = g.renderer.ctx;
    const img = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < img.length; i += 4) { h ^= img[i] + img[i + 1] * 3 + img[i + 2] * 7; h = Math.imul(h, 16777619) >>> 0; }
    return { hash: h >>> 0, w: cv.width, h: cv.height, enemies: g.enemies.length, projectiles: g.projectiles.length, effects: g.effects.length, texts: g.texts.length, time: +g.time.toFixed(1) };
  }, sc);
  hashes[sc.id] = res.hash;
  if (!HASH_ONLY) {
    // HUD 없는 캔버스 자체를 PNG 로 저장
    const dataUrl = await page.evaluate(() => window.__ds.renderer.canvas.toDataURL('image/png'));
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, `${sc.id}.png`), buf);
  }
  console.log(`${sc.id}: hash=${res.hash} ${res.w}x${res.h} enemies=${res.enemies} proj=${res.projectiles} effects=${res.effects} texts=${res.texts} t=${res.time}`);
  await browser.close();
}
fs.writeFileSync(path.join(OUT, `pixel-hash-${TAG}.json`), JSON.stringify(hashes, null, 1));
server.close();
process.exit(0);
