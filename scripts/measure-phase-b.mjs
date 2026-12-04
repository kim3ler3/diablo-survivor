// DARK SURVIVORS PROJECT 5 PHASE B — 시드 고정 자동 플레이 측정기 (계측 확장판)
//
// measure-v285.mjs 를 그대로 계승하고 **계측만** 추가했다(게임 전투 로직·수치 변경 0).
// 추가된 계측(PHASE B):
//  - 보스 대기열: bossLog 의 queue/schedule/spawn/kill 이벤트 전부를 결과에 남긴다(대기열 발생률 산출용).
//  - 레벨업 빈도: 카드 선택창 1회마다 시각·원인(레벨업/보물상자)·선택지 구성·성장 카드 유무를 남긴다.
//    · addXp 를 감싸 실제 레벨업 시각을 1레벨 단위로 기록한다(연속 레벨업 판정).
//    · openChest 를 감싸 보물상자발 선택창 시각을 기록한다.
//  - 최대 강화 이후 불필요한 선택창: 선택지에 성장 카드(무기/패시브/초월)가 하나도 없는 창을 센다.
//
// 주의: 봇 정책은 measure-v285.mjs 와 완전히 동일하다.
//
// 재현성(PHASE B 에서 밝혀진 사실)
//  · 같은 시드라도 **페이지 몇 번째 판이냐**에 따라 결과가 달라진다. 원인은 모듈 전역 ENTITY_ID 가 판마다
//    이어지고, game.js 의 `e.id % 2` 같은 분기가 그 값에 영향을 받기 때문이다(게임 로직 문제이지 측정기 문제가 아니다).
//  · `--fresh 1` 이면 매 판 탭을 새로 열어 ENTITY_ID 를 0 에서 다시 시작하게 한다 → 같은 시드 = 완전히 같은 판.
//    (페이지 로드 비용 때문에 판당 3~4배 느리다. 전/후 1:1 비교가 필요할 때만 쓴다.)
//  · `--clean` 은 판 사이 내부 캐시(공간 인덱스·후보 버퍼 회전·밀집 버킷·텍스트 인덱스)를 되돌린다.
//    이 캐시들은 ENTITY_ID 문제를 없애지 못했다(실험 기록: reports/…-phase-b/verify/).
//
// 사용 예(PHASE B 기준점 540판)
//   node scripts/measure-phase-b.mjs --root .../dist-debug --runs 20 --from 0 --to 2 --workers 2 \
//     --out .../raw/baseline-s00-02.json --tag baseline
//   node scripts/measure-phase-b.mjs ... --from 0 --to 3 --mode frame --speed 2 --out .../speeds/speed-2.json
//
// 원본 헤더(DARK SURVIVORS v2.8.5 (PHASE D) — 시드 고정 자동 플레이 측정기)
//
// v2.6 balance-v26.mjs 를 계승하되 두 가지를 고쳤다.
//  1) **렌더 루프 정지** — 페이지의 requestAnimationFrame 을 무력화하고 renderer.draw 를 no-op 로 만든다.
//     v2.6 측정에서는 RAF 루프가 계속 돌아 (a) 렌더링이 CPU 를 독점해 판당 60~150초가 걸렸고,
//     (b) 우리가 update() 로 돌리는 시뮬레이션과 **동시에 게임 시간을 진행**시켜 같은 시드도 값이 흔들렸다.
//     정지 후 판당 CPU 는 0.5~1.5초, 같은 시드·같은 설정은 완전히 동일한 결과가 나온다(같은 페이지 위치에서 재현 확인 — 아래 '재현성' 참조).
//  2) **계측 확장** — 초월 획득 시각, 카드 제안/선택(무기 선택률), 30/60/90/120/150/180초 화력 스냅샷,
//     사망 원인, 무기별 피해·처치 기여, 피격 원인을 한 판 결과에 함께 남긴다.
//
// 사용 예
//   node scripts/measure-v285.mjs --tag before --runs 20 --out /workspace/reports/ds-v285/before.json
//   node scripts/measure-v285.mjs --tag combo --weapons multiShot,arrowstorm,piercer --out ...json
//   node scripts/measure-v285.mjs --tag p50 --perm 50,50,50 --runs 5 --out ...json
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
const OUT = arg('out', '/workspace/reports/ds-v285/result.json');
const TAG = arg('tag', 'run');
const RUNS = Number(arg('runs', 20));
const FROM = Number(arg('from', 0));
const TO = Number(arg('to', RUNS));
const WORKERS = Number(arg('workers', 2));
const PERM = arg('perm', '0,0,0').split(',').map(Number);
const MAXTIME = Number(arg('maxtime', 420));
const MODE = arg('mode', 'fixed'); // fixed: update(1/60) · frame: game.frame 과 같은 배속 분할
const SPEED = Number(arg('speed', 1));
const DMG = arg('dmg', 'off');
const NOFX = !argv.includes('--fx');
const PORT = Number(arg('port', 5395));
const HEROES = arg('heroes', 'amazon,sorceress,barbarian').split(',');
const DIFFS = arg('diffs', 'easy,normal,hard').split(',');
const STAGES = arg('stages', 'forest,hell,cow').split(',');
const WEAPONS = arg('weapons', '').trim(); // 콤보 고정: "a,b,c"
const POLICY = arg('policy', 'evo'); // evo | weapon | passive | focus
const RELOAD = Number(arg('reload', 40));
// 1이면 매 판마다 탭을 새로 연다(PHASE B — 판 사이에 남는 상태 없이 같은 시드 = 같은 판 보장)
const FRESH = Number(arg('fresh', 0));
const CLEAN = !!argv.includes('--clean');
// 이미 측정된 판을 건너뛴다(셸 호출 시간 제한 때문에 여러 번에 나눠 채울 때 사용)
const SKIP = arg('skip', '').split(',').filter(Boolean);
// PROJECT 5 PHASE C — 레벨업 방식(manual|growth|auto)과 판 길이(초). 기본은 기존과 같은 manual·스테이지 기본(180초).
const LEVELMODE = arg('levelmode', 'manual');
const RUNLEN = Number(arg('runlen', 0));
// 간편 성장의 카드 1장당 성장 단계(기본 2). 밸런스 대안 측정용.
const STEPS = Number(arg('steps', 0));
// 간편 성장 곡선 가중치(기본 0.15). 클수록 레벨업이 적다.
const CURVE = Number(arg('curve', 0));

// 봇이 카드 창을 여는 규칙 — 실제 UI 와 같다.
//  · manual : 큐가 생기면 바로 창이 뜬다(최소 간격 없음)
//  · growth : 마지막 창이 닫힌 뒤 minBattleGap(게임 초)이 지나야 창이 뜬다 → 그동안 전투가 이어진다
//  · auto   : 창이 없다(엔진이 addXp 안에서 소비)
const canOpenWindow = (g, mode) => mode === 'manual' || g.time - (g.lastWindowClosedAt ?? -999) >= (g.minBattleGap ?? 0);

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-profile-d285-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
// 브라우저/탭이 죽으면(장시간 반복 실행에서 간혹 "Target closed") 새로 띄운다 — 남은 판을 이어서 채우기 위해서
let browserRef = browser;
async function ensureBrowser() {
  try {
    if (browserRef.connected) return browserRef;
  } catch (e) {}
  try { await browserRef.close(); } catch (e) {}
  browserRef = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-profile-d285-${process.pid}`],
    headless: 'shell',
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  });
  console.log('[browser] relaunched');
  return browserRef;
}

function hash32(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// ---------- 판 목록 ----------
const jobs = [];
if (WEAPONS) {
  // 콤보 검증 — 같은 무기 조합으로 3난이도 × 3스테이지 × N시드
  for (const hero of HEROES) {
    for (const diff of DIFFS) {
      for (const stage of STAGES) {
        for (let i = FROM; i < TO; i++) {
          jobs.push({ hero, diff, stage, i, combo: WEAPONS, seed: hash32(`${WEAPONS}|${hero}|${diff}|${stage}|${i}`) });
        }
      }
    }
  }
} else {
  for (const hero of HEROES) {
    for (const diff of DIFFS) {
      for (const stage of STAGES) {
        for (let i = FROM; i < TO; i++) {
          jobs.push({ hero, diff, stage, i, seed: hash32(`${hero}|${diff}|${stage}|${i}`) });
        }
      }
    }
  }
}

// ---------- 이미 측정된 판 건너뛰기 ----------
if (SKIP.length) {
  const seen = new Set();
  const expand = (pat) => {
    const dir = path.dirname(pat);
    const base = path.basename(pat);
    const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    try {
      return fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)).sort();
    } catch (e) {
      return [];
    }
  };
  for (const pat of SKIP) {
    for (const f of expand(pat)) {
      try {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        for (const r of d.results || []) {
          if (r && r.time !== undefined) seen.add(`${r.hero}|${r.diff}|${r.stage}|${r.seed}|${r.combo || ''}|${(r.perm || [0, 0, 0]).join('.')}`);
        }
      } catch (e) {}
    }
  }
  const before = jobs.length;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (seen.has(`${j.hero}|${j.diff}|${j.stage}|${j.seed}|${j.combo || ''}|${PERM.join('.')}`)) jobs.splice(i, 1);
  }
  console.log(`[skip] ${before - jobs.length}판 건너뜀 · 남은 ${jobs.length}판`);
}

const t0 = Date.now();
const results = [];
const errors = [];
let done = 0;
let finished = false;

async function openPage(id) {
  const b = await ensureBrowser();
  const page = await b.newPage();
  page.on('pageerror', (e) => console.log(`[w${id} pageerror]`, e.message));
  await initPage(page);
  return page;
}

async function initPage(page) {
  // 렌더 루프 차단 — 문서 생성 전에 rAF 를 무력화한다(페이지 부트의 requestAnimationFrame(loop) 포함)
  if (!page.__rafStubbed) {
    await page.evaluateOnNewDocument(() => {
      window.__rafCalls = 0;
      window.requestAnimationFrame = () => {
        window.__rafCalls++;
        return 0;
      };
      window.cancelAnimationFrame = () => {};
    });
    page.__rafStubbed = true;
  }
  // 페이지 로드가 간혹 30초 타임아웃으로 실패한다(같은 브라우저에 탭을 동시에 열 때). 2회까지 재시도한다.
  let navErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
      navErr = null;
      break;
    } catch (e) {
      navErr = e;
      await new Promise((r) => setTimeout(r, 800 + attempt * 1200));
    }
  }
  if (navErr) throw navErr;
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await page.evaluate(() => {
    try { window.__ds.audio.setMuted(true); } catch (e) {}
    // PHASE B — 오디오 초기화(노이즈·임펄스 버퍼 생성)가 **첫 판 도중**에 일어나면
    // Math.random 스트림을 그 판에서만 밀어 같은 시드의 결과가 페이지 "몇 번째 판이냐"에 따라 달라졌다.
    // 판 밖에서 미리 초기화해 두면 모든 판이 같은 스트림에서 출발한다.
    try { window.__ds.audio.init(); } catch (e) {}
    const g = window.__ds.game;
    g.renderer.draw = () => {}; // 렌더 비용 0
    g.hooks = {};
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
      // 봇이 카드 창을 여는 규칙 — 실제 UI 와 같다(간편 성장은 마지막 창이 닫힌 뒤 최소 전투 간격이 지나야 뜬다)
      canOpenWindow(g, mode) {
        if (mode === 'manual') return true;
        return g.time - (g.lastWindowClosedAt ?? -999) >= (g.minBattleGap ?? 0);
      },
      standoff(weapon) {
        if (weapon === 'whirlwind') return 96;
        if (weapon === 'groundStomp') return 150;
        if (weapon === 'frostburst') return 140;
        if (weapon === 'decisiveStrike') return 120;
        if (weapon === 'hammerOfAncients') return 140;
        return 300;
      },
      mainPassive: { multiShot: 'projectiles', frozenOrb: 'attackPower', whirlwind: 'attackSpeed', blessedHammer: 'attackPower', boneSpear: 'projectiles' },
      // 카드 점수 — v2.6 과 동일(비교 가능성). policy 로 우선순위만 바꾼다.
      score(c, g, policy) {
        const p = g.player;
        const combo = window.__curCombo;
        const inCombo = (id) => !combo || combo.includes(id);
        switch (c.kind) {
          case 'evolve':
            return 1000;
          case 'weaponUp':
            if (policy === 'weapon') return 950;
            if (combo) return inCombo(c.id) ? 700 + (5 - (c.level || 5)) * 6 : 100;
            return c.id === g.hero.weapon ? 910 : 500 + (5 - (c.level || 5)) * 6;
          case 'weaponNew':
            if (policy === 'weapon') return 960;
            return 700;
          case 'passiveNew': {
            // 지금 가진 무기의 짝 패시브가 초월 조건이다 — 콤보 실행에서는 콤보 무기 기준으로 판단
            const owned = g.wpns.map((w) => w.id);
            const need = owned.some((id) => window.__m.mainPassive[id] === c.id || window.__pairs[id] === c.id);
            return need ? 850 : 300;
          }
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
      pickCard(g, ch, policy) {
        let best = null;
        let bs = -1;
        for (const c of ch) {
          const s = window.__m.score(c, g, policy);
          if (s > bs) {
            bs = s;
            best = c;
          }
        }
        return best;
      },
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
        g.hooks = {};
        if (cfg.nofx) g.spawnParticle = () => {};
        g.setDamageMode(cfg.dmg || 'off');
        // PHASE B — 판 사이에 남는 내부 캐시(공간 인덱스·후보 버퍼 회전·밀집 버킷)를 판 시작에서 되돌린다.
        //   게임 로직은 그대로이고, 같은 시드가 페이지 "몇 번째 판이냐"와 무관하게 같은 결과를 내게 하는 측정용 조치다.
        if (cfg.clean) {
          g._grid = null;
          g._sepBuckets = null;
          if (g._qpool) g._qpool.next = 0;
          g._particlePool = [];
          if (g.textIndex) g.textIndex.clear();
        }
        g.setPermanent({ atk: cfg.perm[0], def: cfg.perm[1], hp: cfg.perm[2] });
        // PROJECT 5 PHASE C — 레벨업 방식·판 길이는 start() 전에 정한다(경험치 곡선·보스 시각이 여기서 정해진다)
        g.setLevelMode(cfg.levelmode || 'manual');
        g.setRunLength(cfg.runlen || 0);
        if (cfg.steps) g.setGrowthSteps(cfg.steps);
        if (cfg.curve) g.setGrowthCurve(cfg.curve);
        Math.random = window.__m.mulberry32(cfg.seed);
        const botRng = window.__m.mulberry32((cfg.seed ^ 0x9e3779b9) >>> 0);
        window.__curCombo = cfg.combo ? cfg.combo.split(',') : null;
        g.start(cfg.hero, cfg.stage, cfg.diff);
        // 콤보 고정 — 시작 무기를 지우고 조합의 3종을 Lv.1 로 장착한다
        if (cfg.combo) {
          g.wpns.length = 0;
          for (const id of cfg.combo.split(',')) g.addWeapon(id, true);
        }
        const evoLog = [];
        const pickLog = [];
        window.__lvlLog = [];
        window.__chestLog = [];
        g.hooks = {
          onEvolve: (info) => {
            evoLog.push({ id: info.weapon.id, evo: info.weapon.evo.id, t: +g.time.toFixed(2), level: g.player.level });
          },
        };
        const mem = {
          standoff: cfg.combo ? Math.min(...cfg.combo.split(',').map((id) => window.__m.standoff(id))) : window.__m.standoff(g.hero.weapon),
          orbit: botRng() < 0.5 ? -1 : 1,
          phase: botRng() * 6.28,
        };
        const dt = 1 / 60;
        const dtMs = 16.6667;
        const snaps = [];
        const snapAt = [30, 60, 90, 120, 150, 180];
        let snapIdx = 0;
        const offered = {};
        let minHp = g.player.hp;
        let step = 0;
        let levelPicks = 0;
        let noGrowth = 0;
        let windowOpens = 0;
        const windowLog = [];
        let autoPicks = 0;
        let bonusRewards = 0;
        const firstHurtAt = { t: null };
        const hurtStart = g.hurtEvents;
        while (g.phase === 'playing' || g.phase === 'levelup') {
          let guard = 0;
          while (g.levelQueue > 0 && guard++ < 400) {
            // 간편 성장 — 실제 UI 처럼 '최소 전투 간격'이 지나야 창이 뜬다. 아직이면 전투를 계속한다.
            if (g.phase !== 'levelup' && !window.__m.canOpenWindow(g, cfg.levelmode)) break;
            if (g.phase !== 'levelup') {
              windowOpens++;
              windowLog.push({ t: +g.time.toFixed(2), queue: g.levelQueue, level: g.player.level });
            }
            const ch = g.buildChoices(3, false);
            const kinds = ch.map((c) => c.kind);
            // 성장 카드 = 무기 신규/강화/초월/패시브. 회복·금화만 뜨면 '더 키울 것이 없는' 창이다.
            const growth = ch.some((c) => c.kind !== 'heal' && c.kind !== 'gold');
            const chest = !!g.pendingChest;
            const cards = ch.map((c) => `${c.kind}:${c.id}`);
            for (const c of ch) {
              if (c.kind === 'weaponNew' || c.kind === 'weaponUp') offered[c.id] = (offered[c.id] || 0) + 1;
            }
            const card = window.__m.pickCard(g, ch, cfg.policy);
            g.phase = 'levelup';
            g.applyCard(card);
            pickLog.push({ t: +g.time.toFixed(2), kind: card.kind, id: card.id, lv: card.level || null, chest, growth, lvAt: g.player.level, cards, q: g.levelQueue });
            if (!growth) noGrowth++;
            levelPicks++;
          }
          if (g.phase !== 'playing') break;
          if (g.time >= cfg.maxTime) break;
          while (snapIdx < snapAt.length && g.time >= snapAt[snapIdx]) {
            snaps.push({
              t: snapAt[snapIdx],
              dmg: Math.round(g.totalDamage),
              level: g.player.level,
              evo: g.wpns.filter((w) => w.evo).length,
              enemies: g.enemies.length,
              hp: Math.round(g.player.hp),
            });
            snapIdx++;
          }
          window.__m.move(g, botRng, mem);
          if (cfg.mode === 'frame') {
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
          if (g.hurtEvents > hurtStart && firstHurtAt.t === null) firstHurtAt.t = +g.time.toFixed(1);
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
        for (const k of Object.keys(bossKills)) bossTimes[k] = +(bossKills[k] - (bossSpawns[k] ?? bossKills[k])).toFixed(2);
        // PHASE B — 보스 대기열 계측: 예정 시각에 왔지만 이전 보스가 살아 있어 밀린 사건
        const queued = [];
        const spawnedAt = {};
        for (const e of g.bossLog) if (e.e === 'spawn') spawnedAt[e.index] = e.t;
        for (const e of g.bossLog) {
          if (e.e === 'queue') {
            queued.push({ index: e.index, id: e.id, queuedAt: e.t, spawnedAt: spawnedAt[e.index] ?? null, wait: spawnedAt[e.index] != null ? +(spawnedAt[e.index] - e.t).toFixed(2) : null });
          }
        }
        const bossKillIds = {};
        for (const e of g.bossLog) if (e.e === 'kill') bossKillIds[e.index] = e.id;
        const dmgBy = {};
        for (const [k, v] of Object.entries(g.dmgBy)) dmgBy[k] = { dmg: Math.round(v.dmg), hits: v.hits, kills: v.kills };
        return {
          hero: cfg.hero,
          diff: cfg.diff,
          stage: cfg.stage,
          seed: cfg.seed,
          combo: cfg.combo || null,
          perm: cfg.perm,
          policy: cfg.policy,
          mode: cfg.mode,
          speed: cfg.speed,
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
          firstHurtAt: firstHurtAt.t,
          lastHurt: g.lastHurt ? { ...g.lastHurt } : null,
          dmgBy,
          bossKills,
          bossTimes,
          bossCount: Object.keys(bossKills).length,
          finalBossDefeated: !!g.finalBossDefeated,
          levelMode: cfg.levelmode,
          runLength: g.stage ? g.stage.duration : null,
          runScale: g.runScale,
          windowOpens,
          windowLog,
          autoPicks: (g.levelPickLog || []).filter((x) => x.source === 'auto' || x.source === 'chest').length,
          bonusRewards: g.bonusCount || 0,
          chestAuto: g.chestAutoCount || 0,
          pickSources: (g.levelPickLog || []).reduce((a, x) => ((a[x.source] = (a[x.source] || 0) + 1), a), {}),
          weapons: g.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: !!w.evo })),
          evoCount: g.wpns.filter((w) => w.evo).length,
          evoLog,
          passives: { ...g.passives },
          levelPicks,
          noGrowthWindows: noGrowth,
          chestWindows: pickLog.filter((w) => w.chest).length,
          levelUpLog: (window.__lvlLog || []).slice(),
          chestLog: (window.__chestLog || []).slice(),
          bossLog: g.bossLog.map((e) => ({ e: e.e, i: e.index, id: e.id, t: e.t })),
          bossQueue: queued,
          bossQueueCount: queued.length,
          bossKillIds,
          picked: pickLog,
          offered,
          snaps,
          enemies: g.enemies.length,
          rafCalls: window.__rafCalls || 0,
        };
      },
    };
    window.__pairs = {};
    for (const w of window.__ds.content.summary().weapons) window.__pairs[w.id] = w.passive;
    // ---- PHASE B 계측 래퍼(게임 로직은 건드리지 않는다: 반환값·RNG 소비 없음) ----
    if (!window.__m.wrapped) {
      const gg = window.__ds.game;
      const origAddXp = gg.addXp.bind(gg);
      gg.addXp = (n) => {
        const before = gg.player ? gg.player.level : 1;
        const ret = origAddXp(n);
        if (gg.player && gg.player.level > before) {
          for (let L = before + 1; L <= gg.player.level; L++) {
            (window.__lvlLog || (window.__lvlLog = [])).push({ t: +gg.time.toFixed(2), level: L });
          }
        }
        return ret;
      };
      const origOpenChest = gg.openChest.bind(gg);
      gg.openChest = () => {
        (window.__chestLog || (window.__chestLog = [])).push({ t: +gg.time.toFixed(2), level: gg.player ? gg.player.level : 1 });
        return origOpenChest();
      };
      window.__m.wrapped = true;
    }
  });
}

function save() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const meta = { tag: TAG, errors: errors.length, runs: RUNS, from: FROM, to: TO, perm: PERM, mode: MODE, speed: SPEED, dmg: DMG, nofx: NOFX, maxTime: MAXTIME, root: ROOT, heroes: HEROES, diffs: DIFFS, stages: STAGES, combo: WEAPONS || null, policy: POLICY, levelmode: LEVELMODE, runlen: RUNLEN, steps: STEPS, curve: CURVE, elapsedSec: +((Date.now() - t0) / 1000).toFixed(1), generatedAt: new Date().toISOString() };
  fs.writeFileSync(OUT, JSON.stringify({ meta, results }, null, 1));
}

const workers = [];
for (let i = 0; i < Math.min(WORKERS, jobs.length); i++) workers.push(await openPage(i));
let next = 0;
async function drain(page, wid) {
  let myDone = 0;
  while (true) {
    const idx = next++;
    if (idx >= jobs.length) return;
    const job = jobs[idx];
    const cfg = { ...job, clean: CLEAN, perm: PERM, maxTime: MAXTIME, mode: MODE, speed: SPEED, dmg: DMG, nofx: NOFX, policy: POLICY, levelmode: LEVELMODE, runlen: RUNLEN, steps: STEPS, curve: CURVE };
    let r;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (page.isClosed()) page = await openPage(wid);
        r = await page.evaluate((c) => window.__m.run(c), cfg);
        break;
      } catch (e) {
        r = { hero: job.hero, diff: job.diff, stage: job.stage, seed: job.seed, end: 'error', error: String(e && e.message) };
        // 탭이 닫혔거나 프로토콜이 깨졌으면 탭을 새로 연다(브라우저가 죽었으면 ensureBrowser가 재기동)
        try {
          try { await page.close(); } catch (e2) {}
          page = await openPage(wid);
        } catch (e2) {
          try { await ensureBrowser(); page = await openPage(wid); } catch (e3) { break; }
        }
      }
    }
    if (r && r.end === "error") { errors.push({ idx, ...r }); console.log(`[err] ${job.hero}/${job.diff}/${job.stage} ${r.error}`); }
    if (process.env.DS_VERBOSE) console.log(`[run] ${job.hero}/${job.diff}/${job.stage} i${job.i} -> ${r && r.end} ${r && r.time}s ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    results[idx] = r;
    save();
    done++;
    if (FRESH && myDone + 1 < jobs.length && (myDone + 1) % FRESH === 0) {
      // 매 판 새 상태에서 시작 — 판 사이 잔여 상태로 결과가 흔들리지 않게 한다
      try {
        await page.close();
        page = await openPage(wid);
      } catch (e) {}
    } else if (done % RELOAD === 0) {
      try {
        await page.close();
        page = await openPage(wid);
      } catch (e) {}
    }
    myDone++;
    if (done % 25 === 0 || done === jobs.length) {
      const el = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`[${TAG}] ${done}/${jobs.length} · ${el}s · ${(el / done).toFixed(2)}s/run · err ${errors.length}`);
    }
  }
}
await Promise.all(workers.map((p, i) => drain(p, i)));

save();
console.log(`saved ${OUT} (${jobs.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
await browserRef.close();
server.close();
finished = true;
