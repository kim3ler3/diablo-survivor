// PROJECT 3 PHASE I — 아이콘 작업 전 레이아웃 기준선 캡처 (로컬 전용)
//   사용: DS_ROOT=<dist-debug> node scripts/phase-i-baseline.mjs [출력 JSON]
//   아이콘을 바꿔도 "메뉴 구조·레이아웃이 그대로"임을 나중에 수치로 비교하기 위한 기준값이다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/drafts/diablo-survivor/scripts/phase-i-layout-baseline.json';
const PORT = Number(process.env.DS_PORT || 5431);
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

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3i-base-${process.pid}`],
  headless: 'shell',
});

async function open(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await p.evaluate(() => { const ds = window.__ds; ds.account._internal.reset(); ds.ui.signup('phasei', 'test1234'); ds.ui.toHome(); });
  await sleep(300);
  return p;
}

async function homeMetrics(p) {
  return p.evaluate(() => {
    const one = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height];
    };
    return {
      doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      heroList: one('#hero-list'),
      heroCard: one('.hero-card'),
      detail: one('#hero-detail'),
      arsenal: one('#home-arsenal'),
      steps: one('#home-steps'),
      start: one('#btn-start'),
    };
  });
}

async function stageMetrics(p) {
  await p.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(300);
  return p.evaluate(() => ({
    cards: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => {
      const b = c.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height];
    }),
    names: [...document.querySelectorAll('#stage-list .stage-name')].map((c) => {
      const b = c.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height];
    }),
    bodyOverflow: [...document.querySelectorAll('#stage-list .stage-body')].map((b) => b.scrollHeight - b.clientHeight),
    cardOverflow: [...document.querySelectorAll('#stage-list .stage-card')].map((b) => b.scrollHeight - b.clientHeight),
  }));
}

async function hudMetrics(p) {
  await p.evaluate(() => {
    const ds = window.__ds;
    ds.ui.playHero('barbarian', 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god();
    g.wpns.length = 0;
    g.addWeapon('whirlwind', false);
    g.addWeapon('doubleThrow', true);
    g.addWeapon('hammerOfAncients', false);
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
    ds.ui.syncHud();
  });
  await sleep(420);
  return p.evaluate(() => {
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height];
    };
    const box = document.querySelector('#hud-slots');
    return {
      slots: [...box.children].map((el) => ({ ...{ group: el.dataset.group }, rect: r(el) })),
      top: r(document.querySelector('.hud-top')),
      bottom: r(document.querySelector('.hud-bottom')),
      zoom: r(document.querySelector('.hud-zoom')),
      slotBox: [box.scrollWidth, box.scrollHeight],
    };
  });
}

const out = {};
for (const [tag, vp] of Object.entries({ mobile: { width: 390, height: 844 }, pc: { width: 1280, height: 800 } })) {
  const p = await open(vp);
  out[tag] = { home: await homeMetrics(p), stage: await stageMetrics(p), hud: await hudMetrics(p) };
  await p.close();
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log('wrote', OUT);
await browser.close();
server.close();
