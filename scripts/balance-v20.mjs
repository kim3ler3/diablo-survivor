// 디아블로 서바이버 v2.0 — 밸런스 봇 (직업별 자동 생존 + 카드 선택)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const PORT = 5361;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: '/workspace/.tmp/al2023/lib:/workspace/.tmp/chromium-tmp' },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-bal'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');

const heroes = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer'];
for (const stage of ['forest', 'hell', 'cow']) {
  for (const hero of heroes) {
    const res = await page.evaluate(
      (h, s) => {
        const g = window.__ds.game;
        g.start(h, s);
        g.phase = 'playing';
        let t = 0;
        let clicks = 0;
        const dt = 1 / 60;
        while (t < 185 && (g.phase === 'playing' || g.phase === 'levelup')) {
          // 자동 카드 선택
          if (g.phase === 'levelup' || g.levelQueue > 0) {
            let guard = 0;
            while (g.levelQueue > 0 && guard++ < 40) {
              const ch = g.buildChoices(3, false);
              const order = ['evolve', 'weaponNew', 'weaponUp', 'passiveUp', 'passiveNew', 'heal', 'gold'];
              let pick = ch[0];
              for (const k of order) {
                const c = ch.find((x) => x.kind === k);
                if (c) {
                  pick = c;
                  break;
                }
              }
              g.phase = 'levelup';
              g.applyCard(pick);
              clicks++;
            }
            g.phase = 'playing';
          }
          // 카이팅: 가장 가까운 적 반대 방향 + 원형 이동
          const p = g.player;
          let nx = Math.cos(g.time * 0.7);
          let ny = Math.sin(g.time * 0.55);
          let near = null;
          let nd = 1e9;
          for (const e of g.enemies) {
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d < nd) {
              nd = d;
              near = e;
            }
          }
          if (near && nd < 220) {
            nx = (p.x - near.x) / (nd || 1);
            ny = (p.y - near.y) / (nd || 1);
          }
          p.moveX = nx;
          p.moveY = ny;
          g.update(dt);
          t += dt;
        }
        while (g.levelQueue > 0) {
          const ch = g.buildChoices(3, false);
          const order = ['evolve', 'weaponNew', 'weaponUp', 'passiveUp', 'passiveNew', 'heal', 'gold'];
          let pick = ch[0];
          for (const k of order) {
            const c = ch.find((x) => x.kind === k);
            if (c) {
              pick = c;
              break;
            }
          }
          g.phase = 'levelup';
          g.applyCard(pick);
        }
        g.phase = g.player.hp > 0 ? 'playing' : 'dead';
        return {
          hero: h,
          stage: s,
          phase: g.phase,
          time: +Math.min(180, g.time).toFixed(1),
          level: g.player.level,
          kills: g.kills,
          hp: Math.round(g.player.hp),
          weapons: g.wpns.map((w) => `${w.id}${w.evo ? '★' : 'Lv' + w.lv}`),
          passives: { ...g.passives },
          dps: Math.round(g.totalDamage / Math.max(1, g.time)),
          enemies: g.enemies.length,
          clicks,
        };
      },
      hero,
      stage
    );
    console.log(JSON.stringify(res));
  }
}
await browser.close();
server.close();
