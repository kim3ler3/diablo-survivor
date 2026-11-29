// 밸런스 봇 — 카이팅하며 카드를 고르는 자동 플레이로 3분 런을 시뮬레이션한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const PORT = 5351;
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
  defaultViewport: { width: 390, height: 844 },
});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1');

const run = async (hero, stage) =>
  page.evaluate(
    async (hero, stage) => {
      const g = window.__ds.game;
      window.__ds.ui.startGame && null;
      g.start(hero, stage);
      g.hooks = {};
      const marks = [];
      const dt = 1 / 60;
      let t = 0;
      let cards = 0;
      let guard = 0;
      while (t < 200 && guard++ < 40000) {
        if (g.levelQueue > 0 || g.phase === 'levelup') {
          const choices = g.buildChoices(3, true);
          // 선호: 초월 > 무기 업그레이드 > 새 무기 > 패시브
          const order = ['evolve', 'weaponUp', 'weaponNew', 'passiveUp', 'passiveNew'];
          let pickd = choices[0];
          for (const k of order) {
            const c = choices.find((x) => x.kind === k);
            if (c) {
              pickd = c;
              break;
            }
          }
          g.applyCard(pickd);
          cards++;
          continue;
        }
        if (g.phase !== 'playing') break;
        const p = g.player;
        let ax = 0;
        let ay = 0;
        for (const e of g.enemies) {
          if (e.dead) continue;
          const dx = p.x - e.x;
          const dy = p.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 320) {
            const w = (320 - d) / 320 / Math.max(0.35, d / 120);
            ax += (dx / d) * w;
            ay += (dy / d) * w;
          }
        }
        // 월드 중앙/경계 회피
        ax += ((1400 - p.x) / 1400) * 0.5;
        ay += ((1100 - p.y) / 1100) * 0.5;
        const len = Math.hypot(ax, ay) || 1;
        p.moveX = ax / len;
        p.moveY = ay / len;
        g.update(dt);
        t += dt;
        if (marks.length < 4 && t >= [30, 60, 120, 178][marks.length]) {
          marks.push({ t: Math.round(t), lv: p.level, hp: Math.round(p.hp), kills: g.kills, enemies: g.enemies.length, weapons: g.wpns.map((w) => w.id + (w.evo ? '*' : '') + w.lv).join(',') });
        }
      }
      return {
        hero,
        stage,
        phase: g.phase,
        survived: +g.time.toFixed(1),
        level: g.player.level,
        hp: Math.round(g.player.hp),
        maxHp: g.player.maxHp,
        kills: g.kills,
        gold: g.gold,
        cards,
        weapons: g.wpns.map((w) => w.id + (w.evo ? '*' : '') + ':' + w.lv).join(' '),
        passives: JSON.stringify(g.passives),
        marks,
      };
    },
    hero,
    stage
  );

const rows = [];
for (const stage of ['forest', 'hell', 'cow']) rows.push(await run('amazon', stage));
for (const hero of ['sorceress', 'barbarian', 'paladin', 'necromancer']) rows.push(await run(hero, 'forest'));
for (const r of rows) {
  console.log(
    `${r.hero}/${r.stage}: ${r.phase} t=${r.survived}s lv=${r.level} hp=${r.hp}/${r.maxHp} kills=${r.kills} cards=${r.cards} | ${r.weapons} | ${r.passives}`
  );
  console.log('   marks ' + JSON.stringify(r.marks));
}
await browser.close();
server.close();
