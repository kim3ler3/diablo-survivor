// 디아블로 서바이버 v2.6 — 시드 고정 자동 플레이 측정기
// 5캐릭터 × 난이도 3 × 스테이지 3 × 회차 N = 900회(기본)를 같은 시드로 전/후 비교한다.
//
// · 게임 난수: 페이지의 Math.random을 mulberry32(seed)로 교체 → 같은 시드 = 같은 판
// · 봇 난수: 게임 난수와 분리된 botRng(seed ^ 0x9e3779b9) → 봇/게임 스트림이 서로를 오염시키지 않는다
// · 봇 조작: 모든 캐릭터 공통 알고리즘(거리 유지 + 회피 + 외곽 회피), 유지 거리만 캐릭터 기본 무기 사거리에서 파생
// · 레벨업: 모든 캐릭터 공통 고정 점수 정책(초월 > 주무기 5 > 주무기 패시브 > 새 무기 > 무기 강화 > 패시브 > 회복 > 금화)
// · 영구 강화(계정)는 --perm 으로 지정(기본 0,0,0)
//
// 사용: node scripts/balance-v26.mjs --tag before --runs 20 --out /workspace/reports/ds-v26/before.json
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
const ROOT = arg('root', '/workspace/drafts/diablo-survivor/dist');
const OUT = arg('out', '/workspace/reports/ds-v26/result.json');
const TAG = arg('tag', 'run');
const RUNS = Number(arg('runs', 20));
const FROM = Number(arg('from', 0));
const TO = Number(arg('to', RUNS));
const WORKERS = Number(arg('workers', 5));
const PERM = arg('perm', '0,0,0').split(',').map(Number);
const MAXTIME = Number(arg('maxtime', 420));
const MODE = arg('mode', 'fixed'); // fixed: update(1/60) · frame: game.frame(16.7*…) 2×speed 서브스텝
const SPEED = Number(arg('speed', 1));
const DMG = arg('dmg', 'brief'); // 데미지 표시 모드 — 'off'면 숫자 생성 작업만 생략(판정·난수 스트림 외 영향 없음)
const NOFX = argv.includes('--nofx'); // 파티클 생성만 생략(순수 연출)
const PORT = Number(arg('port', 5391));
const HEROES = arg('heroes', 'amazon,sorceress,barbarian,paladin,necromancer').split(',');
const DIFFS = arg('diffs', 'easy,normal,hard').split(',');
const STAGES = arg('stages', 'forest,hell,cow').split(',');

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

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--js-flags=--expose-gc', `--user-data-dir=/workspace/.tmp/chrome-profile-bal-v26-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});

// ---------- 판 목록 ----------
function hash32(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
const jobs = [];
for (const hero of HEROES) {
  for (const diff of DIFFS) {
    for (const stage of STAGES) {
      for (let i = FROM; i < TO; i++) {
        // 태그가 달라도 같은 시드를 쓰도록 hero/diff/stage/i 만으로 만든다
        jobs.push({ hero, diff, stage, i, seed: hash32(`${hero}|${diff}|${stage}|${i}`) });
      }
    }
  }
}
const t0 = Date.now();
const results = [];
const errors = [];
let done = 0;

// ---------- 페이지 준비 ----------
async function openPage(id) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(`[w${id} pageerror]`, e.message));
  await initPage(page);
  return page;
}

// 페이지를 새로 열어 게임과 측정 함수를 준비한다(장시간 연속 실행 시 렌더러 메모리 누적 방지용 재로드에도 사용)
async function initPage(page) {
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await page.evaluate(() => {
    try {
      window.__ds.audio.setMuted(true);
    } catch (e) {}
    window.__v26 = {
      mulberry32(a) {
        return function () {
          a |= 0;
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      },
      // 캐릭터 시작 무기의 사거리 → 봇 유지 거리(모든 캐릭터 동일 규칙으로 파생)
      standoff(weapon) {
        if (weapon === 'whirlwind') return 96;
        if (weapon === 'blessedHammer') return 120;
        return 300;
      },
      // 주무기 패시브(초월 선행 조건) — data.js 값
      mainPassive: { multiShot: 'projectiles', frozenOrb: 'attackPower', whirlwind: 'attackSpeed', blessedHammer: 'attackPower', boneSpear: 'projectiles' },
      score(c, g) {
        const p = g.player;
        switch (c.kind) {
          case 'evolve':
            return 1000;
          case 'weaponUp':
            return c.id === g.hero.weapon ? 910 : 500 + (5 - (c.level || 5)) * 6;
          case 'weaponNew':
            return 700;
          case 'passiveNew':
            return window.__v26.mainPassive[g.hero.weapon] === c.id ? 850 : 300;
          case 'passiveUp':
            return 200 + (5 - (c.level || 5)) * 2;
          case 'heal':
            return p.hp / p.maxHp < 0.45 ? 450 : 60;
          case 'gold':
            return 10;
          default:
            return 1;
        }
      },
      pickCard(g, ch) {
        let best = null;
        let bs = -1;
        for (const c of ch) {
          const s = window.__v26.score(c, g);
          if (s > bs) {
            bs = s;
            best = c;
          }
        }
        return best;
      },
      // 공통 카이팅 — 외곽 회피 + 유지거리 + 선회 + 전조/장판/탄환 회피
      move(g, botRng, mem) {
        const p = g.player;
        let fx = 0;
        let fy = 0;
        const W = 2800;
        const H = 2200;
        const m = 300;
        if (p.x < m) fx += ((m - p.x) / m) * 1.4;
        if (p.x > W - m) fx -= ((p.x - (W - m)) / m) * 1.4;
        if (p.y < m) fy += ((m - p.y) / m) * 1.4;
        if (p.y > H - m) fy -= ((p.y - (H - m)) / m) * 1.4;
        let nx = 0;
        let ny = 0;
        let nd = 1e9;
        for (const e of g.enemies) {
          if (e.dead) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < nd) {
            nd = d;
            nx = dx;
            ny = dy;
          }
        }
        const R = mem.standoff;
        if (nd < 1e8) {
          const ux = nx / (nd || 1);
          const uy = ny / (nd || 1);
          if (nd < R * 0.85) {
            fx -= ux * 1.7;
            fy -= uy * 1.7;
          } else if (nd > R * 1.45) {
            fx += ux * 0.9;
            fy += uy * 0.9;
          }
          const s = mem.orbit;
          fx += -uy * s * 0.9;
          fy += ux * s * 0.9;
        }
        // 보스 전조 원·착지 강타 회피
        for (const tg of g.telegraphs) {
          if (tg.bossId === undefined) continue;
          const dx = p.x - tg.x;
          const dy = p.y - tg.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < tg.radius + 46) {
            fx += (dx / d) * 2.6;
            fy += (dy / d) * 2.6;
          }
        }
        // 적 장판 회피
        for (const hz of g.hazards) {
          if (hz.friendly) continue;
          const dx = p.x - hz.x;
          const dy = p.y - hz.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < hz.r + 40) {
            fx += (dx / d) * 2.2;
            fy += (dy / d) * 2.2;
          }
        }
        // 날아오는 적 탄환 회피(측면 스텝)
        for (const b of g.eBullets) {
          const dx = p.x - b.x;
          const dy = p.y - b.y;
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
          fx = Math.cos(a);
          fy = Math.sin(a);
        }
        p.moveX = fx;
        p.moveY = fy;
      },
      run(cfg) {
        const g = window.__ds.game;
        g.hooks = {}; // UI·정산 훅 제거(판정에는 영향 없음)
        if (cfg.nofx) g.spawnParticle = () => {};
        g.setDamageMode(cfg.dmg || 'brief');
        g.setPermanent({ atk: cfg.perm[0], def: cfg.perm[1], hp: cfg.perm[2] });
        // 게임 난수 고정
        Math.random = window.__v26.mulberry32(cfg.seed);
        const botRng = window.__v26.mulberry32((cfg.seed ^ 0x9e3779b9) >>> 0);
        g.start(cfg.hero, cfg.stage, cfg.diff);
        const mem = {
          standoff: window.__v26.standoff(g.hero.weapon),
          orbit: botRng() < 0.5 ? -1 : 1,
          phase: botRng() * 6.28,
        };
        const dt = 1 / 60;
        const distSamples = [];
        let minHp = g.player.hp;
        let step = 0;
        let levelPicks = 0;
        const dtMs = 16.6667;
        while (g.phase === 'playing' || g.phase === 'levelup') {
          // 레벨업 카드 — 고정 정책
          let guard = 0;
          while (g.levelQueue > 0 && guard++ < 60) {
            const ch = g.buildChoices(3, false);
            const card = window.__v26.pickCard(g, ch);
            g.phase = 'levelup';
            g.applyCard(card);
            levelPicks++;
          }
          if (g.phase !== 'playing') break;
          if (g.time >= cfg.maxTime) break;
          window.__v26.move(g, botRng, mem);
          if (cfg.mode === 'frame') {
            // 실제 루프와 같은 분할: steps = round(speed*2), 서브스텝 = dt/2 (배속 무관하게 동일)
            const steps = Math.max(1, Math.round(cfg.speed * 2));
            const frameDt = dtMs / 1000;
            for (let i = 0; i < steps; i++) {
              if (g.phase !== 'playing') break;
              g.update((frameDt * cfg.speed) / steps);
            }
          } else {
            g.update(dt);
          }
          step++;
          if (step % 20 === 0) {
            let nd = 1e9;
            for (const e of g.enemies) {
              if (e.dead) continue;
              const d = Math.hypot(e.x - g.player.x, e.y - g.player.y);
              if (d < nd) nd = d;
            }
            distSamples.push(nd < 1e8 ? nd : 0);
          }
          if (g.player.hp < minHp) minHp = g.player.hp;
        }
        const p = g.player;
        const bossKills = {};
        const bossSpawns = {};
        for (const e of g.bossLog) {
          if (e.e === 'spawn') bossSpawns[e.index] = e.t;
          if (e.e === 'kill') bossKills[e.index] = e.t;
        }
        const bossTimes = {};
        for (const k of Object.keys(bossKills)) {
          bossTimes[k] = +(bossKills[k] - (bossSpawns[k] ?? bossKills[k])).toFixed(2);
        }
        const avgDist = distSamples.length ? distSamples.reduce((a, b) => a + b, 0) / distSamples.length : null;
        return {
          hero: cfg.hero,
          diff: cfg.diff,
          stage: cfg.stage,
          seed: cfg.seed,
          end: g.finalBossDefeated ? 'victory' : g.phase === 'dead' ? 'dead' : 'timeout',
          time: +g.time.toFixed(2),
          level: p.level,
          kills: g.kills,
          gold: g.gold,
          xpTotal: g.xpTotal || 0,
          totalDamage: Math.round(g.totalDamage),
          dps: Math.round(g.totalDamage / Math.max(1, g.time)),
          minHp: Math.round(minHp),
          hpLeft: Math.round(p.hp),
          hurtEvents: g.hurtEvents,
          hurtBy: { ...g.hurtBy },
          lastHurt: g.lastHurt ? { ...g.lastHurt } : null,
          dmgBy: JSON.parse(JSON.stringify(g.dmgBy)),
          bossKills,
          bossTimes,
          bossCount: Object.keys(bossKills).length,
          finalBossDefeated: !!g.finalBossDefeated,
          weapons: g.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: !!w.evo })),
          evoCount: g.wpns.filter((w) => w.evo).length,
          passives: { ...g.passives },
          avgDist: avgDist === null ? null : Math.round(avgDist),
          levelPicks,
          enemies: g.enemies.length,
        };
      },
    };
  });
}

function save() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const meta = { tag: TAG, errors: errors.length, runs: RUNS, from: FROM, to: TO, perm: PERM, mode: MODE, speed: SPEED, dmg: DMG, nofx: NOFX, maxTime: MAXTIME, root: ROOT, heroes: HEROES, diffs: DIFFS, stages: STAGES, elapsedSec: +((Date.now() - t0) / 1000).toFixed(1), generatedAt: new Date().toISOString() };
  fs.writeFileSync(OUT, JSON.stringify({ meta, results }, null, 1));
}

const workers = await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, (_, i) => openPage(i)));
let next = 0;
async function drain(page) {
  while (true) {
    const idx = next++;
    if (idx >= jobs.length) return;
    const job = jobs[idx];
    const cfg = { ...job, perm: PERM, maxTime: MAXTIME, mode: MODE, speed: SPEED, dmg: DMG, nofx: NOFX };
    let r;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        r = await page.evaluate((c) => window.__v26.run(c), cfg);
        break;
      } catch (e) {
        r = { hero: job.hero, diff: job.diff, stage: job.stage, seed: job.seed, end: 'error', error: String(e && e.message) };
        // 렌더러가 닫혔으면 페이지를 새로 열어 한 번 더 시도한다
        try {
          await initPage(page);
        } catch (e2) {
          break;
        }
      }
    }
    if (r && r.end === 'error') errors.push({ idx, ...r });
    results[idx] = r;
    try {
      await page.evaluate(() => { if (window.gc) { window.gc(); window.gc(); } });
    } catch (e) {}
    // 6판마다 페이지 재로드 — 장시간 측정에서 메모리 누적으로 탭이 닫히는 것 방지
    if (done % 6 === 0) {
      try {
        await initPage(page);
      } catch (e) {}
    }
    save();
    done++;
    if (done % 25 === 0 || done === jobs.length) {
      const el = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`[${TAG}] ${done}/${jobs.length} · ${el}s · ${(el / done).toFixed(2)}s/run`);
    }
  }
}
await Promise.all(workers.map((p) => drain(p)));

save();
console.log(`saved ${OUT} (${jobs.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
await browser.close();
server.close();
