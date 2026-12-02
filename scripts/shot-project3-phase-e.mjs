// PROJECT 3 PHASE E — 무기·초월 이펙트 스크린샷 (로컬 debug dist · 라이브 배포 없음)
//   사용: DS_ROOT=<debug dist> node scripts/shot-project3-phase-e.mjs [출력폴더]
//   ONLY=pairs|classes|pc|sheet|all   (섹션마다 브라우저를 새로 띄운다 — 누적 스크린샷으로 렌더러가 죽는 환경)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist-debug';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-e';
const PORT = Number(process.env.DS_PORT || 5391);
fs.mkdirSync(OUT, { recursive: true });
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

function launchBrowser() {
  return puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3e-${process.pid}-${Math.random().toString(36).slice(2, 7)}`],
    headless: 'shell',
  });
}

const HERO = (id) => (id === 'multiShot' || id === 'lightningFury' || id === 'returningChakram' || id === 'shardburst' || id === 'arrowstorm' || id === 'piercer' ? 'amazon' : id === 'frozenOrb' || id === 'blizzard' || id === 'chainLightning' || id === 'meteor' || id === 'frostburst' || id === 'emberWyrm' ? 'sorceress' : 'barbarian');
const CLASS = { barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'], amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'], sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'] };

async function open(browser, vp, hero = 'barbarian') {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(400);
  await p.evaluate((hero) => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero(hero, 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9;
    g.eliteTimer = 1e9;
    g.bossQueue.length = 0;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.wpns.length = 0;
    g.enemies.length = 0;
    g.projectiles.length = 0;
    g.hazards.length = 0;
    g.effects.length = 0;
    g.telegraphs.length = 0;
    g.eBullets.length = 0;
    g.texts.length = 0;
    g.banner = null;
    g.bossAlert = null;
    g.speed = 1;
  }, hero);
  return p;
}

const shot = async (p, name) => {
  for (let i = 0; i < 2; i++) {
    try {
      await p.screenshot({ path: `${OUT}/${name}.png` });
      console.log('SHOT', name);
      return;
    } catch (err) {
      console.log('RETRY', name, String(err).slice(0, 70));
      await sleep(400);
    }
  }
};
const cropAt = async (p, name, cx, cy, w, h) => {
  const vp = p.viewport();
  const x = Math.max(0, Math.min(vp.width - w, cx - w / 2));
  const y = Math.max(0, Math.min(vp.height - h, cy - h * 0.58));
  await p.screenshot({ path: `${OUT}/${name}.png`, clip: { x, y, width: w, height: h } });
  console.log('SHOT', name);
};

/** 무기 1종을 고정 장면에서 한 번 발동시킨다 — 적은 플레이어 앞 부채에 고정(판정 아님, 연출 확인용) */
async function fireOnce(p, id, evo, frames = 52) {
  return p.evaluate(async ({ id, evo, frames }) => {
    const ds = window.__ds;
    const g = ds.game;
    g.wpns.length = 0;
    g.projectiles.length = 0;
    g.hazards.length = 0;
    g.effects.length = 0;
    g.telegraphs.length = 0;
    g.enemies.length = 0;
    g.texts.length = 0;
    g.deathFx.length = 0;
    g.player.x = 1000;
    g.player.y = 1000;
    const w = g.debug.makeWeapon(id);
    w.lv = 5;
    w.evo = !!evo;
    g.wpns.push(w);
    const kinds = ['fallen', 'zombie', 'skeleton'];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.3;
      const e = g.spawnMob(kinds[i % 3], { x: g.player.x + Math.cos(a) * (140 + (i % 2) * 40), y: g.player.y + Math.sin(a) * (140 + (i % 2) * 40) });
      if (e) {
        e.spawnT = 0;
        e.speed = 0;
        e.hp = e.maxHp = 1e9;
        e.atkT = 1e9;
        e.state = 'walk';
      }
    }
    for (let i = 0; i < frames; i++) {
      for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; }
      g.update(1 / 60);
    }
    // 공격 직후 프레임을 잡는다 — 쿨다운을 0으로 되돌려 한 번 더 발동시키고 4프레임만 진행
    for (const w of g.wpns) { w.cd = 0; w.hamT = 0; }
    for (let i = 0; i < 4; i++) {
      for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; }
      g.update(1 / 60);
    }
    g.speed = 0;
    const p = g.player;
    // 카메라를 플레이어 중심으로 고정(업데이트가 멈췄으므로 유지된다)
    g.cam.x = p.x - window.innerWidth / 2;
    g.cam.y = p.y - window.innerHeight / 2;
    return { sx: window.innerWidth / 2, sy: window.innerHeight / 2, proj: g.projectiles.length, haz: g.hazards.length, fx: g.effects.length };
  }, { id, evo, frames });
}

const ONLY = process.env.ONLY || 'all';
const want = (k) => ONLY === 'all' || ONLY === k;

// ---------- 1. 일반 vs 초월 비교(18종) ----------
if (want('pairs')) {
  let browser = await launchBrowser();
  const VP = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  let p = await open(browser, VP, 'barbarian');
  let sinceReload = 0;
  let n = 0;
  for (const [cls, ids] of Object.entries(CLASS)) {
    let idx = 0;
    for (const id of ids) {
      idx++;
      for (const evo of [false, true]) {
        try {
          if (!browser.isConnected()) {
            browser = await launchBrowser();
            p = await open(browser, VP, cls);
            sinceReload = 0;
          }
          if (sinceReload >= 8) {
            await p.close().catch(() => {});
            p = await open(browser, VP, cls);
            sinceReload = 0;
          }
          const info = await fireOnce(p, id, evo);
          await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const tag = `${cls === 'barbarian' ? 'bar' : cls === 'amazon' ? 'ama' : 'sor'}-${idx}-${id}-${evo ? 'evo' : 'base'}`;
          await cropAt(p, `10-${tag}`, Math.round(info.sx), Math.round(info.sy), 340, 340);
          sinceReload++;
          n++;
        } catch (err) {
          console.log('SKIP', id, evo, String(err).slice(0, 90));
          try {
            if (browser.isConnected()) await p.close();
          } catch {}
          browser = await launchBrowser();
          p = await open(browser, VP, cls);
          sinceReload = 0;
        }
      }
    }
  }
  await p.close().catch(() => {});
  await browser.close().catch(() => {});
  console.log('pairs done', n);
}

// ---------- 1b. 한 무기만(반복 확인용) ----------
if (want('one')) {
  const id = process.env.WPN || 'multiShot';
  const evo = process.env.EVO === '1';
  const browser = await launchBrowser();
  const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, HERO(id));
  await fireOnce(p, id, evo);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await cropAt(p, `probe-${id}-${evo ? 'evo' : 'base'}`, 195, 422, 340, 340);
  await p.screenshot({ path: `${OUT}/probe-full-${id}-${evo ? 'evo' : 'base'}.png` });
  await p.close().catch(() => {});
  await browser.close();
}

// ---------- 2. 직업별 전투(초월 2무기 + 몹 무리) ----------
if (want('classes')) {
  const browser = await launchBrowser();
  for (const [cls, ids] of Object.entries(CLASS)) {
    const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, cls);
    await p.evaluate(async ({ ids }) => {
      const ds = window.__ds;
      const g = ds.game;
      g.wpns.length = 0;
      for (const id of [ids[2], ids[3]]) {
        const w = g.debug.makeWeapon(id);
        w.lv = 5;
        w.evo = true;
        g.wpns.push(w);
      }
      const kinds = ['fallen', 'zombie', 'skeleton', 'goatman', 'scarab'];
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const e = g.spawnMob(kinds[i % 5], { x: g.player.x + Math.cos(a) * (120 + (i % 3) * 46), y: g.player.y + Math.sin(a) * (120 + (i % 3) * 46) });
        if (e) { e.spawnT = 0; e.speed = 0; e.atkT = 1e9; e.hp = e.maxHp = 1e9; }
      }
      for (let i = 0; i < 150; i++) {
        for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; }
        g.update(1 / 60);
      }
      g.speed = 0;
    }, { ids });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await shot(p, `20-combat-${cls}-390`);
    await p.close().catch(() => {});
  }
  await browser.close();
}

// ---------- 3. PC 1280×800 ----------
if (want('pc')) {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 1280, height: 800, deviceScaleFactor: 1 }, 'sorceress');
  await p.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    g.wpns.length = 0;
    for (const id of ['meteor', 'blizzard']) {
      const w = g.debug.makeWeapon(id);
      w.lv = 5;
      w.evo = true;
      g.wpns.push(w);
    }
    const kinds = ['fallen', 'zombie', 'skeleton', 'cow'];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const e = g.spawnMob(kinds[i % 4], { x: g.player.x + Math.cos(a) * (140 + (i % 4) * 50), y: g.player.y + Math.sin(a) * (140 + (i % 4) * 50) });
      if (e) { e.spawnT = 0; e.speed = 0; e.atkT = 1e9; e.hp = e.maxHp = 1e9; }
    }
    for (let i = 0; i < 160; i++) {
      for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; }
      g.update(1 / 60);
    }
    g.speed = 0;
  });
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await shot(p, '30-pc-1280-combat');
  await p.close().catch(() => {});
  await browser.close();
}

// ---------- 4. 18종 표식 시트(일반/초월) ----------
if (want('sheet')) {
  const browser = await launchBrowser();
  const p = await open(browser, { width: 390, height: 844, deviceScaleFactor: 1 }, 'barbarian');
  const dataUrl = await p.evaluate(() => {
    const ds = window.__ds;
    const art = ds.art;
    const r = ds.renderer;
    const ids = Object.keys(art);
    const cellW = 300;
    const cellH = 150;
    const c = document.createElement('canvas');
    c.width = cellW * 2 + 160;
    c.height = cellH * ids.length + 40;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, c.width, c.height);
    g.font = '700 15px sans-serif';
    g.fillStyle = '#e7decb';
    g.fillText('BASE', 120, 24);
    g.fillText('EVO', cellW + 180, 24);
    ids.forEach((id, i) => {
      const y = 40 + i * cellH + cellH / 2;
      const a = art[id];
      g.font = '600 13px sans-serif';
      g.fillStyle = '#b9a98f';
      g.fillText(`${i + 1}. ${id}`, 10, y - 40);
      g.fillText(a.fam, 10, y - 22);
      const draw = (spec, cx, col) => {
        g.save();
        g.translate(cx, y);
        r.drawSigilSpec(g, spec, 44, 0.7, col, 0.85);
        g.restore();
      };
      draw(a.sigil, 150, '#9fd3a8');
      draw(a.evo.sigil, cellW + 210, '#f2e06b');
      g.strokeStyle = 'rgba(140,130,110,0.25)';
      g.strokeRect(cellW + 60, 40 + i * cellH, cellW - 20, cellH);
    });
    return c.toDataURL('image/png');
  });
  const b64 = dataUrl.split(',')[1];
  fs.writeFileSync(`${OUT}/40-sigil-sheet.png`, Buffer.from(b64, 'base64'));
  console.log('SHOT 40-sigil-sheet');
  await p.close().catch(() => {});
  await browser.close();
}

server.close();
console.log('DONE');
