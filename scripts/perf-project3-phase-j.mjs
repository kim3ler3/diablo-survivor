// DARK SURVIVORS PROJECT 3 PHASE J — 동일 30개 장면 성능 측정기 (전/후 · 품질 3단계)
//
// 같은 스크립트로 **기준 빌드(PHASE I, 9796fc6)** 와 **PHASE J 빌드를 품질별(낮음·보통·높음)** 측정한다.
//  · 장면: 직업 3종 × (일반 무기 3종 / 초월 무기 3종) × 1배속·3배속 × 모바일(390×844)·PC(1280×800)
//          = 전투 24장면 + 스트레스 6장면(직업 3 × 적 260기 추가 × 3배속 × 초월) = **30장면**
//  · 지표: 업데이트/렌더/전체 p50·p95·p99·최대, 느린 프레임(60ms 초과), JS Heap, 최대 적·투사체·파티클
//  · 추가: 같은 시드에서 최종 상태를 남개 **전투 판정 불변** 대조에 쓴다.
//
// 사용
//   node scripts/perf-project3-phase-j.mjs --root /workspace/tmp/ds-phase-j-base-debug --tag before --quality normal --out ...
//   node scripts/perf-project3-phase-j.mjs --root <debug dist> --tag after --quality low|normal|high --out ...
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const ROOT = arg('root', '/workspace/drafts/diablo-survivor/dist-debug');
const OUT = arg('out', '/workspace/reports/pj/perf.json');
const TAG = arg('tag', 'run');
const QUALITY = arg('quality', 'normal'); // before 빌드에는 품질 API가 없어 무시된다
const FRAMES = Number(arg('frames', 200));
const WARM = Number(arg('warm', 90));
const REPS = Number(arg('reps', 2));
const PORT = Number(arg('port', 5397));
const ONLY = arg('only', '');
const DMG = arg('dmg', 'full'); // full(가장 무거운 표시) — 3모드 중 최악
const BATTLE = !argv.includes('--no-battle');
const FILTER_VP = arg('vp', '');
const FILTER_HERO = arg('hero', '');
const FILTER_MODE = arg('mode', '');
const FILTER_SPEED = arg('speeds', '');
const STRESS = !argv.includes('--no-stress');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// ---------- 장면 정의 ----------
// 각 직업의 대표 3종 (투사체·광역·설치형이 고루 섞이게)
const LOADOUTS = {
  barbarian: ['whirlwind', 'hammerOfAncients', 'groundStomp'],
  sorceress: ['frozenOrb', 'chainLightning', 'emberWyrm'],
  amazon: ['multiShot', 'arrowstorm', 'piercer'],
};
const VIEWPORTS = [
  { id: 'mobile', w: 390, h: 844, mobile: true },
  { id: 'pc', w: 1280, h: 800, mobile: false },
];

function hash32(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const jobs = [];
for (const vp of VIEWPORTS) {
  if (BATTLE && ONLY !== 'stress') {
    for (const hero of Object.keys(LOADOUTS)) {
      for (const mode of ['base', 'evo']) {
        for (const speed of [1, 3]) {
          jobs.push({ kind: 'battle', vp, hero, mode, speed, seed: hash32(`${hero}|${mode}|${speed}`) });
        }
      }
    }
  }
  if (STRESS && (!ONLY || ONLY === 'stress')) {
    for (const hero of Object.keys(LOADOUTS)) {
      jobs.push({ kind: 'stress', vp, hero, mode: 'evo', speed: 3, seed: hash32(`stress|${hero}`) });
    }
  }
}
const filtered = jobs.filter((j) =>
  (!FILTER_VP || j.vp.id === FILTER_VP) &&
  (!FILTER_HERO || j.hero === FILTER_HERO) &&
  (!FILTER_MODE || j.mode === FILTER_MODE) &&
  (!FILTER_SPEED || FILTER_SPEED.split(',').map(Number).includes(j.speed)));
jobs.length = 0;
jobs.push(...filtered);
console.log(`[jobs] ${jobs.length}개 장면 · frames=${FRAMES} warm=${WARM}s reps=${REPS} root=${ROOT}`);

// ---------- 브라우저 ----------
const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--enable-precise-memory-info', '--js-flags=--expose-gc'];
async function launch(vp) {
  return puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, ...launchArgs, `--user-data-dir=/workspace/.tmp/chrome-perf287-${process.pid}-${vp.id}`],
    headless: 'shell',
    defaultViewport: { width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile },
  });
}

const PAGE_INIT = () => {
  // rAF 는 우리 루프만 돌린다(페이지 자체 루프가 프레임 시간을 오염시키지 않게)
  window.requestAnimationFrame = () => 0;
  window.cancelAnimationFrame = () => {};
};

async function openPage(browser) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.evaluateOnNewDocument(PAGE_INIT);
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  // 초기 로딩 시간·전송량(같은 서버·같은 브라우저 조건에서 비교)
  const load = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const res = performance.getEntriesByType('resource');
    let bytes = 0;
    let imgs = 0;
    for (const r of res) {
      bytes += r.encodedBodySize || r.transferSize || 0;
      if (/\.(png|webp|jpg|jpeg)$/i.test(r.name)) imgs += r.encodedBodySize || r.transferSize || 0;
    }
    return {
      readyMs: +performance.now().toFixed(1),
      domMs: nav ? +(nav.domContentLoadedEventEnd || 0).toFixed(1) : null,
      resources: res.length,
      bytes,
      imageBytes: imgs,
      jsBytes: res.filter((r) => /\.js$/.test(r.name)).reduce((a, r) => a + (r.encodedBodySize || 0), 0),
    };
  });
  await page.evaluate((q) => {
    if (window.__ds && window.__ds.quality) window.__ds.quality.set(q);
    try { window.__ds.audio.setMuted(true); } catch (e) {}
    const g = window.__ds.game;
    const orig = g.renderer.draw.bind(g.renderer);
    window.__perf = { drawMs: 0 };
    g.renderer.draw = (game, dt) => {
      const t = performance.now();
      orig(game, dt);
      window.__perf.drawMs += performance.now() - t;
    };
    window.__m = {
      mulberry32(a) {
        return function () {
          a |= 0;
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      },
      standoff(weapon) {
        if (weapon === 'whirlwind') return 96;
        if (weapon === 'groundStomp') return 150;
        if (weapon === 'frostburst') return 140;
        if (weapon === 'decisiveStrike') return 120;
        if (weapon === 'hammerOfAncients') return 140;
        return 300;
      },
      mainPassive: { multiShot: 'projectiles', frozenOrb: 'attackPower', whirlwind: 'attackSpeed' },
      score(c, g, policy) {
        const p = g.player;
        switch (c.kind) {
          case 'evolve': return 1000;
          case 'weaponUp':
            if (policy === 'weapon') return 950;
            return c.id === g.hero.weapon ? 910 : 500 + (5 - (c.level || 5)) * 6;
          case 'weaponNew': return policy === 'weapon' ? 960 : 700;
          case 'passiveNew': {
            const owned = g.wpns.map((w) => w.id);
            const need = owned.some((id) => window.__m.mainPassive[id] === c.id || window.__pairs[id] === c.id);
            return need ? 850 : 300;
          }
          case 'passiveUp': return 200 + (5 - (c.level || 5)) * 2;
          case 'heal': return p.hp / p.maxHp < 0.45 ? 450 : 60;
          case 'gold': return 10;
          default: return 1;
        }
      },
      pickCard(g, ch, policy) {
        let best = null;
        let bs = -1;
        for (const c of ch) {
          const s = window.__m.score(c, g, policy);
          if (s > bs) { bs = s; best = c; }
        }
        return best;
      },
      move(g, botRng, mem) {
        const p = g.player;
        let fx = 0, fy = 0;
        const W = 2800, H = 2200, m = 300;
        if (p.x < m) fx += ((m - p.x) / m) * 1.4;
        if (p.x > W - m) fx -= ((p.x - (W - m)) / m) * 1.4;
        if (p.y < m) fy += ((m - p.y) / m) * 1.4;
        if (p.y > H - m) fy -= ((p.y - (H - m)) / m) * 1.4;
        let nx = 0, ny = 0, nd = 1e9;
        for (const e of g.enemies) {
          if (e.dead) continue;
          const dx = e.x - p.x, dy = e.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < nd) { nd = d; nx = dx; ny = dy; }
        }
        const R = mem.standoff;
        if (nd < 1e8) {
          const ux = nx / (nd || 1), uy = ny / (nd || 1);
          if (nd < R * 0.85) { fx -= ux * 1.7; fy -= uy * 1.7; }
          else if (nd > R * 1.45) { fx += ux * 0.9; fy += uy * 0.9; }
          fx += -uy * mem.orbit * 0.9;
          fy += ux * mem.orbit * 0.9;
        }
        for (const tg of g.telegraphs) {
          if (tg.bossId === undefined) continue;
          const dx = p.x - tg.x, dy = p.y - tg.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < tg.radius + 46) { fx += (dx / d) * 2.6; fy += (dy / d) * 2.6; }
        }
        for (const hz of g.hazards) {
          if (hz.friendly) continue;
          const dx = p.x - hz.x, dy = p.y - hz.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < hz.r + 40) { fx += (dx / d) * 2.2; fy += (dy / d) * 2.2; }
        }
        for (const b of g.eBullets) {
          const dx = p.x - b.x, dy = p.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < 110 && b.vx * dx + b.vy * dy > 0) {
            const sp = Math.hypot(b.vx, b.vy) || 1;
            fx += (-b.vy / sp) * 1.6;
            fy += (b.vx / sp) * 1.6;
          }
        }
        const len = Math.hypot(fx, fy);
        if (len < 0.06) {
          const a = g.time * 0.8 + mem.phase;
          fx = Math.cos(a); fy = Math.sin(a);
        }
        p.moveX = fx;
        p.moveY = fy;
      },
      // 한 판을 정해진 지점까지 봇으로 돌린다(그리기 없음 — 준비 단계)
      warm(g, botRng, mem, until) {
        let guard = 0;
        while (g.time < until && g.phase === 'playing' && guard++ < 40000) {
          let k = 0;
          while (g.levelQueue > 0 && k++ < 60) {
            g.phase = 'levelup';
            g.applyCard(window.__m.pickCard(g, g.buildChoices(3, false), 'evo'));
            g.phase = 'playing';
          }
          if (g.phase !== 'playing') break;
          window.__m.move(g, botRng, mem);
          g.update(1 / 60);
        }
      },
      loadout(g, ids, evo) {
        g.wpns.length = 0;
        for (const id of ids) g.addWeapon(id, true);
        for (const id of ids) {
          g.debug.maxWeapon(id);
          if (evo) g.applyCard({ kind: 'evolve', weaponId: id });
        }
      },
      pct(sorted, q) {
        if (!sorted.length) return 0;
        const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)));
        return sorted[i];
      },
      run(cfg) {
        const g = window.__ds.game;
        // PHASE J — 장면마다 품질을 명시적으로 맞춘다(이전 job의 설정이 남지 않게)
        if (window.__ds.quality) window.__ds.quality.set(cfg.quality);
        g.hooks = {};
        g.setDamageMode(cfg.dmg || 'full');
        g.setPermanent({ atk: 0, def: 0, hp: 0 });
        Math.random = window.__m.mulberry32(cfg.seed);
        const botRng = window.__m.mulberry32((cfg.seed ^ 0x9e3779b9) >>> 0);
        g.start(cfg.hero, 'forest', 'hard');
        g.debug.god(); // 준비 단계에서 죽지 않게(양쪽 빌드에 같은 조건)
        const ids = cfg.ids;
        const mem = {
          standoff: Math.min(...ids.map((id) => window.__m.standoff(id))),
          orbit: botRng() < 0.5 ? -1 : 1,
          phase: botRng() * 6.28,
        };
        // 준비 — 봇으로 전장을 만든다(그리기 없음)
        window.__m.warm(g, botRng, mem, cfg.warm);
        window.__m.loadout(g, ids, cfg.mode === 'evo');
        g.debug.god();
        if (cfg.kind === 'stress') {
          // 극한 밀집 — 적 260기 + 무기 3종(초월). 성능 병목을 증폭해 비교한다.
          const p = g.player;
          for (let i = 0; i < 260; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = 60 + Math.random() * 520;
            g.debug.spawnAt('fallen', p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, i % 7 === 0);
          }
        }
        g.speed = cfg.speed;
        const ctx = window.__ds.renderer.ctx;
        // 예열 프레임(캐시·JIT·스프라이트 준비) — 측정에서 제외
        for (let i = 0; i < 20; i++) {
          window.__m.move(g, botRng, mem);
          g.frame(1000 / 60);
        }
        if (window.gc) window.gc();
        const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
        const rows = [];
        const slow = [];
        let maxProj = 0, maxEnemies = 0, sumEffects = 0, sumParticles = 0, sumTexts = 0, sumProj = 0, heapMax = 0;
        for (let i = 0; i < cfg.frames; i++) {
          let k = 0;
          while (g.levelQueue > 0 && k++ < 60) {
            g.phase = 'levelup';
            g.applyCard(window.__m.pickCard(g, g.buildChoices(3, false), 'evo'));
            g.phase = 'playing';
          }
          if (g.phase !== 'playing') break;
          window.__m.move(g, botRng, mem);
          window.__perf.drawMs = 0;
          const t0 = performance.now();
          g.frame(1000 / 60);
          const jsTotal = performance.now() - t0;
          // 캔버스 래스터화를 프레임마다 강제로 끝낸다(SwiftShader 소프트웨어 렌더).
          //   이렇게 하지 않으면 래스터 비용이 몇 프레임씩 모였다가 한 프레임에 몰려 p95 가 환경 잡음이 된다.
          ctx.getImageData(0, 0, 1, 1);
          const total = performance.now() - t0;
          const draw = window.__perf.drawMs;
          if (i >= 5) rows.push([total, jsTotal, Math.max(0, jsTotal - draw), draw]); // 초기 5프레임은 제외(래스터 경로 예열)
          if (total > 60) slow.push({ i, total: +total.toFixed(1), js: +jsTotal.toFixed(1), upd: +(jsTotal - draw).toFixed(1), draw: +draw.toFixed(1), proj: g.projectiles.length, enemies: g.enemies.length, effects: g.effects.length, particles: g.particles.length, texts: g.texts.length });
          if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
          if (g.enemies.length > maxEnemies) maxEnemies = g.enemies.length;
          sumEffects += g.effects.length;
          sumParticles += g.particles.length;
          sumTexts += g.texts.length;
          sumProj += g.projectiles.length;
          if (performance.memory) {
            const h = performance.memory.usedJSHeapSize;
            if (h > heapMax) heapMax = h;
          }
        }
        const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
        if (rows.length < 10) return { tag: cfg.tag, kind: cfg.kind, vp: cfg.vp, hero: cfg.hero, mode: cfg.mode, speed: cfg.speed, frames: rows.length, failed: `측정 프레임 부족(${rows.length})` };
        const col = (j) => rows.map((r) => r[j]).sort((a, b) => a - b);
        const stat = (arr) => ({
          mean: +(arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)).toFixed(3),
          p50: +window.__m.pct(arr, 0.5).toFixed(3),
          p95: +window.__m.pct(arr, 0.95).toFixed(3),
          p99: +window.__m.pct(arr, 0.99).toFixed(3),
          max: +arr[arr.length - 1].toFixed(3),
        });
        const totalA = col(0), jsA = col(1), updA = col(2), drawA = col(3);
        return {
          tag: cfg.tag,
          kind: cfg.kind,
          vp: cfg.vp,
          hero: cfg.hero,
          mode: cfg.mode,
          speed: cfg.speed,
          frames: rows.length,
          total: stat(totalA),
          js: stat(jsA),
          update: stat(updA),
          draw: stat(drawA),
          slow: slow.slice(0, 12),
          slowCount: slow.length,
          quality: window.__ds.quality ? window.__ds.quality.get() : 'base(phase-i)',
          maxProjectiles: maxProj,
          maxEnemies,
          avgProjectiles: +(sumProj / Math.max(1, rows.length)).toFixed(1),
          avgEffects: +(sumEffects / Math.max(1, rows.length)).toFixed(1),
          avgParticles: +(sumParticles / Math.max(1, rows.length)).toFixed(1),
          avgTexts: +(sumTexts / Math.max(1, rows.length)).toFixed(1),
          heapMB: { start: +(heap0 / 1048576).toFixed(1), end: +(heap1 / 1048576).toFixed(1), max: +(heapMax / 1048576).toFixed(1) },
          // 전투 판정 불변 대조용 지문
          state: {
            time: +g.time.toFixed(2),
            kills: g.kills,
            totalDamage: Math.round(g.totalDamage),
            enemies: g.enemies.length,
            level: g.player.level,
            weapons: g.wpns.map((w) => `${w.id}:${w.lv}${w.evo ? '*EVO' : ''}`).join(','),
          },
        };
      },
    };
    window.__pairs = {};
    for (const w of window.__ds.content.summary().weapons) window.__pairs[w.id] = w.passive;
  }, QUALITY);
  page.__load = load;
  return page;
}

// ---------- 실행 ----------
const results = [];
const errors = [];
const loadInfo = {};
const browserRef = {};
let page = null;
let vpNow = null;

for (const job of jobs) {
  if (!page || vpNow !== job.vp.id) {
    if (page) await page.close().catch(() => {});
    if (browserRef[vpNow]) await browserRef[vpNow].close().catch(() => {});
    const b = await launch(job.vp);
    browserRef[job.vp.id] = b;
    page = await openPage(b);
    vpNow = job.vp.id;
    if (page.__load) loadInfo[job.vp.id] = page.__load;
  }
  for (let rep = 0; rep < REPS; rep++) {
    const cfg = {
      tag: `${TAG}#${rep}`,
      kind: job.kind,
      vp: job.vp.id,
      hero: job.hero,
      mode: job.mode,
      speed: job.speed,
      seed: job.seed,
      ids: LOADOUTS[job.hero],
      frames: FRAMES,
      warm: WARM,
      dmg: DMG,
      quality: QUALITY,
    };
    try {
      const r = await page.evaluate((c) => window.__m.run(c), cfg);
      if (r.failed) { errors.push({ job, rep, message: r.failed }); console.log(`[short] ${job.vp.id}/${job.kind}/${job.hero}/${job.mode}/x${job.speed} rep${rep}: ${r.failed}`); continue; }
      results.push(r);
      console.log(`[${job.vp.id}/${job.kind}/${job.hero}/${job.mode}/x${job.speed}] rep${rep} total p50=${r.total.p50} p95=${r.total.p95} p99=${r.total.p99} max=${r.total.max} · upd p50=${r.update.p50} p95=${r.update.p95} · draw p50=${r.draw.p50} p95=${r.draw.p95} · proj ${r.maxProjectiles} · enemies ${r.maxEnemies} · heap ${r.heapMB.max}MB · slow=${r.slow.length}`);
    } catch (e) {
      errors.push({ job, rep, message: String(e && e.message) });
      console.log(`[error] ${job.vp.id}/${job.kind}/${job.hero}/${job.mode}/x${job.speed} rep${rep}: ${e && e.message}`);
      await page.close().catch(() => {});
      page = await openPage(browserRef[vpNow]);
    }
  }
}
if (page) await page.close().catch(() => {});
for (const b of Object.values(browserRef)) await b.close().catch(() => {});

// 장면별 rep 중앙값(=가장 안정적인 대표값)
const merged = [];
const groups = new Map();
for (const r of results) {
  const key = `${r.vp}|${r.kind}|${r.hero}|${r.mode}|x${r.speed}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}
for (const [key, list] of groups) {
  const pick = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const base = { ...list[0] };
  base.total = { mean: pick(list.map((r) => r.total.mean)), p50: pick(list.map((r) => r.total.p50)), p95: pick(list.map((r) => r.total.p95)), p99: pick(list.map((r) => r.total.p99)), max: pick(list.map((r) => r.total.max)) };
  base.update = { mean: pick(list.map((r) => r.update.mean)), p50: pick(list.map((r) => r.update.p50)), p95: pick(list.map((r) => r.update.p95)), p99: pick(list.map((r) => r.update.p99)), max: pick(list.map((r) => r.update.max)) };
  base.draw = { mean: pick(list.map((r) => r.draw.mean)), p50: pick(list.map((r) => r.draw.p50)), p95: pick(list.map((r) => r.draw.p95)), p99: pick(list.map((r) => r.draw.p99)), max: pick(list.map((r) => r.draw.max)) };
  base.maxProjectiles = Math.max(...list.map((r) => r.maxProjectiles));
  base.maxEnemies = Math.max(...list.map((r) => r.maxEnemies));
  base.heapMB = { start: pick(list.map((r) => r.heapMB.start)), end: pick(list.map((r) => r.heapMB.end)), max: Math.max(...list.map((r) => r.heapMB.max)) };
  base.reps = list.length;
  base.key = key;
  merged.push(base);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify(
    {
      meta: { tag: TAG, root: ROOT, frames: FRAMES, warm: WARM, reps: REPS, dmg: DMG, quality: QUALITY, jobs: jobs.length, errors: errors.length, generatedAt: new Date().toISOString(), load: loadInfo },
      merged,
      raw: results,
      errors,
    },
    null,
    1,
  ),
);
console.log(`[done] ${merged.length} 장면 → ${OUT} (오류 ${errors.length})`);
server.close();
process.exit(0);
