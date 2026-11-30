// v2.8.6 PHASE E — 로컬 dist 전투 연출 스크린샷(모바일 390×844 · PC 1280×800)
// 라이브 배포 없이 빌드 결과만 촬영한다.  사용: node scripts/shot-v286.mjs [출력폴더]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-v286';
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(5396, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-v286-shot-${process.pid}`],
  headless: 'shell',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto('http://127.0.0.1:5396/diablo-survivor/', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(500);
  await p.evaluate(() => {
    const ds = window.__ds;
    window.__t = {
      setup(ids, opts = {}) {
        ds.ui.toHome();
        ds.ui.playHero(opts.hero || 'sorceress', opts.stage || 'forest', opts.diff || 'easy');
        const g = ds.game;
        g.hooks.onLevelUp = () => {};
        g.hooks.onEnd = () => {};
        g.spawnTimer = 1e9;
        g.eliteTimer = 1e9;
        g.debug.god();
        g.player.xpNext = 1e9;
        g.speed = 1;
        g.wpns.length = 0;
        for (const id of ids) {
          const w = g.debug.makeWeapon(id);
          w.lv = opts.lv === undefined ? 5 : opts.lv;
          w.evo = !!opts.evo;
          g.wpns.push(w);
        }
        for (const [k, v] of Object.entries(opts.passives || {})) g.debug.givePassive(k, v);
        g.enemies.length = 0;
        g.banner = null;
        g.bossAlert = null;
        return g;
      },
      // 촬영용 표적 — 죽지 않게 체력을 크게 두고, 제자리에 세운다(연출만 보이게)
      crowd(n, ring, opts = {}) {
        const g = ds.game;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (opts.phase || 0);
          g.debug.spawnAt(opts.mob || (i % 4 === 0 ? 'zombie' : 'fallen'), g.player.x + Math.cos(a) * ring, g.player.y + Math.sin(a) * ring, false);
        }
        for (const e of g.enemies) {
          e.spawnT = 0;
          e.atkT = 1e9;
          e.hp = 1e9;
          e.maxHp = 1e9;
          e.speed = 6;
        }
        return g.enemies.length;
      },
      step(sec) {
        const g = ds.game;
        for (let i = 0; i < Math.round(sec * 60); i++) g.update(1 / 60);
      },
      // 표적을 플레이어 주위 고리에 고정한다(넉백·접근으로 무리가 흩어져 화면이 비는 것을 막는다)
      pin() {
        const g = ds.game;
        for (const e of g.enemies) {
          if (e._pin) { e.x = g.player.x + e._pin.dx; e.y = g.player.y + e._pin.dy; }
        }
      },
      bot(sec, standoff = 200) {
        const g = ds.game;
        const pl = g.player;
        for (const e of g.enemies) if (!e._pin) e._pin = { dx: e.x - pl.x, dy: e.y - pl.y };
        for (let i = 0; i < Math.round(sec * 60); i++) {
          this.pin();
          let fx = 0, fy = 0, nd = 1e9, nx = 0, ny = 0;
          for (const e of g.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - pl.x, e.y - pl.y);
            if (d < nd) { nd = d; nx = e.x - pl.x; ny = e.y - pl.y; }
          }
          if (nd < 1e8) {
            const ux = nx / (nd || 1), uy = ny / (nd || 1);
            if (nd < standoff - 60) { fx -= ux * 1.6; fy -= uy * 1.6; }
            else if (nd > standoff + 40) { fx += ux; fy += uy; }
            fx += -uy * 0.5;
            fy += ux * 0.5;
          }
          pl.moveX = fx;
          pl.moveY = fy;
          g.update(1 / 60);
        }
      },
      // 상태이상 세 가지를 서로 다른 적에 건다(빙결/기절/둔화)
      statuses() {
        const g = ds.game;
        for (let i = 0; i < g.enemies.length; i++) {
          const e = g.enemies[i];
          if (i === 0) { e.freezeT = 3; e.stun = 3; e.slow = 1; e.slowT = 3; }
          else if (i === 1) { e.stun = 3; e.freezeT = 0; }
          else if (i === 2) { e.slow = 0.6; e.slowT = 3; }
        }
      },
      freeze() {
        ds.game.speed = 0;
      },
    };
  });
  return p;
}
const shot = async (p, name) => {
  await p.screenshot({ path: `${OUT}/${name}.png` });
  console.log('SHOT', name);
};

// ---------- 1·2. 모바일 소서리스 — 일반 / 초월 비교 ----------
for (const [evo, name] of [[false, '01-mobile-sorceress-base'], [true, '02-mobile-sorceress-evo']]) {
  const p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluate((evo) => {
    const t = window.__t;
    t.setup(['frozenOrb', 'blizzard', 'meteor'], { evo, hero: 'sorceress' });
    t.crowd(24, 210);
    t.bot(6.5, 230);
    t.freeze();
  }, evo);
  await sleep(120);
  await shot(p, name);
  await p.close();
}

// ---------- 3. 모바일 바바리안 근접 ----------
let p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate(() => {
  const t = window.__t;
  t.setup(['whirlwind', 'hammerOfAncients', 'seismicSlam'], { evo: false, hero: 'barbarian' });
  t.crowd(22, 120);
  t.bot(5.5, 110);
  t.freeze();
});
await sleep(120);
await shot(p, '03-mobile-barbarian-base');
await p.close();

// ---------- 4. 모바일 아마존 원거리(초월) ----------
p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate(() => {
  const t = window.__t;
  t.setup(['multiShot', 'piercer', 'arrowstorm'], { evo: true, hero: 'amazon' });
  t.crowd(26, 240);
  t.bot(6.0, 250);
  t.freeze();
});
await sleep(120);
await shot(p, '04-mobile-amazon-evo');
await p.close();

// ---------- 5. 상태이상 구분 ----------
p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate(() => {
  const t = window.__t;
  t.setup([], { hero: 'sorceress' });
  const g = window.__ds.game;
  g.spawnTimer = 1e9;
  for (let i = 0; i < 3; i++) {
    const a = -0.9 + i * 0.9;
    g.debug.spawnAt(i === 1 ? 'zombie' : 'fallen', g.player.x + Math.cos(a) * 120, g.player.y + Math.sin(a) * 120, false);
  }
  for (const e of g.enemies) { e.spawnT = 0; e.atkT = 1e9; e.speed = 6; }
  t.step(0.2);
  t.statuses();
  t.step(0.15);
  t.freeze();
});
await sleep(120);
await shot(p, '05-mobile-status-freeze-stun-slow');
await p.close();

// ---------- 6. 보스 위험 공격 예고 ----------
p = await open({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.evaluate(() => {
  const t = window.__t;
  t.setup([], { hero: 'amazon' });
  const g = window.__ds.game;
  g.debug.spawnBoss('duriel');
  const b = g.boss;
  b.spawnT = 0;
  b.x = g.player.x + 170;
  b.y = g.player.y + 30;
  b.ai = 'chase';
  b.aiT = 0.01;
  b.attackIdx = 0;
  t.step(0.5);
  g.bossAlert = null;
  g.banner = null;
  t.freeze();
  window.__bossState = { ai: b.ai, tell: b.tell && b.tell.kind, attack: b.cur && b.cur.name, aiT: +b.aiT.toFixed(2) };
});
console.log('BOSS', JSON.stringify(await p.evaluate(() => window.__bossState)));
await sleep(120);
await shot(p, '06-mobile-boss-telegraph');
await p.close();

// ---------- 7. PC 1280×800 ----------
p = await open({ width: 1280, height: 800, deviceScaleFactor: 1 });
await p.evaluate(() => {
  const t = window.__t;
  t.setup(['blizzard', 'chainLightning', 'frostburst'], { evo: true, hero: 'sorceress' });
  t.crowd(36, 210);
  t.bot(7.0, 220);
  t.freeze();
});
await sleep(120);
await shot(p, '07-pc-1280x800-evo');
await p.close();

await browser.close();
server.close();
console.log('DONE', OUT);
