// DARK SURVIVORS v2.8.5 (PHASE D) — Node 직접 실행 측정기
//
// 브라우저(measure-v285.mjs)와 **같은 게임 코드(src/game.js)** 를 DOM/오디오 스텁만 씌워 Node 에서 직접 돌린다.
// 렌더러·RAF 가 없으므로 판당 CPU 가 0.15~0.4초이고, 같은 시드는 완전히 같은 결과를 낸다.
// 브라우저 하네스와 같은 시드로 교차 확인해 결과 객체가 같은지 검증했다(보고서 §측정 방법).
//
// 사용 예
//   node scripts/measure-v285-node.mjs --tag before --runs 20 --out /workspace/reports/ds-v285/before.json
//   node scripts/measure-v285-node.mjs --tag c1 --weapons multiShot,arrowstorm,piercer --runs 2 --out combo1.json
//   node scripts/measure-v285-node.mjs --tag p100 --perm 100,100,100 --runs 10 --out p100.json
import fs from 'node:fs';
import path from 'node:path';

// ---------- DOM/오디오 스텁 ----------
globalThis.window = globalThis;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const anode = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: param() });
globalThis.AudioContext = class {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.destination = anode();
    this.state = 'running';
  }
  createGain() { return anode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { const n = anode(); n.buffer = null; n.playbackRate = param(); n.start = () => {}; n.stop = () => {}; return n; }
  createOscillator() { const n = anode(); n.start = () => {}; n.stop = () => {}; return n; }
  createBiquadFilter() { return anode(); }
  createWaveShaper() { return anode(); }
  createConvolver() { return anode(); }
  createDynamicsCompressor() { return anode(); }
  createStereoPanner() { return anode(); }
  createDelay() { return anode(); }
  createAnalyser() { return anode(); }
  resume() {}
};
globalThis.localStorage = { getItem: () => '1', setItem() {}, removeItem() {} };
globalThis.performance = globalThis.performance || { now: () => Date.now() };

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const { Game } = await import(path.join(SRC, 'game.js'));
const data = await import(path.join(SRC, 'data.js'));

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const OUT = arg('out', '/workspace/reports/ds-v285/node.json');
const TAG = arg('tag', 'run');
const RUNS = Number(arg('runs', 20));
const FROM = Number(arg('from', 0));
const TO = Number(arg('to', RUNS));
const PERM = arg('perm', '0,0,0').split(',').map(Number);
const MAXTIME = Number(arg('maxtime', 420));
const MODE = arg('mode', 'fixed');
const SPEED = Number(arg('speed', 1));
const HEROES = arg('heroes', 'amazon,sorceress,barbarian').split(',');
const DIFFS = arg('diffs', 'easy,normal,hard').split(',');
const STAGES = arg('stages', 'forest,hell,cow').split(',');
const WEAPONS = arg('weapons', '').trim();
const POLICY = arg('policy', 'evo');
const BUDGET = Number(arg('budget', 0)); // 초 단위 — 이 시간을 넘기면 새 판을 시작하지 않고 정상 종료(브라우저·프로세스 잔류 방지)
const SKIP = arg('skip', '').split(',').filter(Boolean);

const mulberry32 = (a) => function () {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// 게임 난수 — **함수 정체성을 고정**한다. 판마다 Math.random 에 새 클로저를 대입하면
// 호출 지점이 메가모픽이 되어 V8 이 최적화를 풀고, 판을 거듭할수록 느려진다(실측: 27판 중 후반 3배 느려짐).
let rngState = 0;
function gameRng() {
  rngState |= 0;
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
Math.random = gameRng;
const hash32 = (s) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};

// ---------- 봇 정책 (브라우저 하네스와 동일) ----------
const MAIN_PASSIVE = { multiShot: 'projectiles', frozenOrb: 'attackPower', whirlwind: 'attackSpeed', blessedHammer: 'attackPower', boneSpear: 'projectiles' };
const PAIRS = Object.fromEntries(Object.values(data.WEAPONS).map((w) => [w.id, w.passive]));
function standoff(weapon) {
  if (weapon === 'whirlwind') return 96;
  if (weapon === 'groundStomp') return 150;
  if (weapon === 'frostburst') return 140;
  if (weapon === 'decisiveStrike') return 120;
  if (weapon === 'hammerOfAncients') return 140;
  return 300;
}
function scoreCard(c, g, policy, combo) {
  const p = g.player;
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
      const owned = g.wpns.map((w) => w.id);
      const need = owned.some((id) => MAIN_PASSIVE[id] === c.id || PAIRS[id] === c.id);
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
}
function pickCard(g, ch, policy, combo) {
  let best = null;
  let bs = -1;
  for (const c of ch) {
    const s = scoreCard(c, g, policy, combo);
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}
function botMove(g, botRng, mem) {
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
    if (d < nd) { nd = d; nx = dx; ny = dy; }
  }
  const R = mem.standoff;
  if (nd < 1e8) {
    const ux = nx / (nd || 1);
    const uy = ny / (nd || 1);
    if (nd < R * 0.85) { fx -= ux * 1.7; fy -= uy * 1.7; }
    else if (nd > R * 1.45) { fx += ux * 0.9; fy += uy * 0.9; }
    const s = mem.orbit;
    fx += -uy * s * 0.9;
    fy += ux * s * 0.9;
  }
  for (const tg of g.telegraphs) {
    if (tg.bossId === undefined) continue;
    const dx = p.x - tg.x;
    const dy = p.y - tg.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < tg.radius + 46) { fx += (dx / d) * 2.6; fy += (dy / d) * 2.6; }
  }
  for (const hz of g.hazards) {
    if (hz.friendly) continue;
    const dx = p.x - hz.x;
    const dy = p.y - hz.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < hz.r + 40) { fx += (dx / d) * 2.2; fy += (dy / d) * 2.2; }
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
}

// ---------- 한 판 ----------
const SNAP_AT = [30, 60, 90, 120, 150, 180];
function runOne(cfg) {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.hooks = {};
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.setPermanent({ atk: cfg.perm[0], def: cfg.perm[1], hp: cfg.perm[2] });
  const origRandom = Math.random;
  rngState = cfg.seed;
  const botRng = mulberry32((cfg.seed ^ 0x9e3779b9) >>> 0);
  const combo = cfg.combo ? cfg.combo.split(',') : null;
  try {
    g.start(cfg.hero, cfg.stage, cfg.diff);
    if (combo) {
      g.wpns.length = 0;
      for (const id of combo) g.addWeapon(id, true);
    }
    const evoLog = [];
    g.hooks = {
      onEvolve: (info) => evoLog.push({ id: info.weapon.id, evo: info.weapon.evo.id, t: +g.time.toFixed(2), level: g.player.level }),
    };
    // 콤보 실행은 조합 안에서 가장 짧은 사거리를 유지 기준으로 삼는다(근접 무기가 섞이면 접근해서 싸운다)
    const mem = { standoff: combo ? Math.min(...combo.map(standoff)) : standoff(g.hero.weapon), orbit: botRng() < 0.5 ? -1 : 1, phase: botRng() * 6.28 };
    const snaps = [];
    let snapIdx = 0;
    const offered = {};
    const pickLog = [];
    let minHp = g.player.hp;
    let levelPicks = 0;
    let firstHurtAt = null;
    const hurtStart = g.hurtEvents;
    const dt = 1 / 60;
    while (g.phase === 'playing' || g.phase === 'levelup') {
      let guard = 0;
      while (g.levelQueue > 0 && guard++ < 60) {
        const ch = g.buildChoices(3, false);
        for (const c of ch) if (c.kind === 'weaponNew' || c.kind === 'weaponUp') offered[c.id] = (offered[c.id] || 0) + 1;
        const card = pickCard(g, ch, cfg.policy, combo);
        g.phase = 'levelup';
        g.applyCard(card);
        pickLog.push({ t: +g.time.toFixed(1), kind: card.kind, id: card.id, lv: card.level || null });
        levelPicks++;
      }
      if (g.phase !== 'playing') break;
      if (g.time >= cfg.maxTime) break;
      while (snapIdx < SNAP_AT.length && g.time >= SNAP_AT[snapIdx]) {
        snaps.push({ t: SNAP_AT[snapIdx], dmg: Math.round(g.totalDamage), level: g.player.level, evo: g.wpns.filter((w) => w.evo).length, enemies: g.enemies.length, hp: Math.round(g.player.hp) });
        snapIdx++;
      }
      botMove(g, botRng, mem);
      if (cfg.mode === 'frame') {
        const steps = Math.max(1, Math.round(cfg.speed * 2));
        const frameDt = 16.6667 / 1000;
        for (let i = 0; i < steps; i++) {
          if (g.phase !== 'playing') break;
          g.update((frameDt * cfg.speed) / steps);
        }
      } else {
        g.update(dt);
      }
      if (g.hurtEvents > hurtStart && firstHurtAt === null) firstHurtAt = +g.time.toFixed(1);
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
      firstHurtAt,
      lastHurt: g.lastHurt ? { ...g.lastHurt } : null,
      dmgBy,
      bossKills,
      bossTimes,
      bossCount: Object.keys(bossKills).length,
      finalBossDefeated: !!g.finalBossDefeated,
      weapons: g.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: !!w.evo })),
      evoCount: g.wpns.filter((w) => w.evo).length,
      evoLog,
      passives: { ...g.passives },
      levelPicks,
      picked: pickLog,
      offered,
      snaps,
      enemies: g.enemies.length,
    };
  } finally {
    Math.random = gameRng;
  }
}

// ---------- 판 목록 ----------
const jobs = [];
if (WEAPONS) {
  for (const hero of HEROES) for (const diff of DIFFS) for (const stage of STAGES) for (let i = FROM; i < TO; i++) jobs.push({ hero, diff, stage, i, combo: WEAPONS, seed: hash32(`${WEAPONS}|${hero}|${diff}|${stage}|${i}`) });
} else {
  for (const hero of HEROES) for (const diff of DIFFS) for (const stage of STAGES) for (let i = FROM; i < TO; i++) jobs.push({ hero, diff, stage, i, seed: hash32(`${hero}|${diff}|${stage}|${i}`) });
}

const t0 = Date.now();
const results = [];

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

for (const job of jobs) {
  if (BUDGET && (Date.now() - t0) / 1000 > BUDGET) {
    console.log(`[budget] ${((Date.now() - t0) / 1000).toFixed(1)}s 초과 — 남은 ${jobs.length - results.length}판은 다음 호출에서`);
    break;
  }
  const _t = Date.now();
  try {
    const _r = runOne({ ...job, perm: PERM, maxTime: MAXTIME, mode: MODE, speed: SPEED, policy: POLICY });
    results.push(_r);
    if (process.env.DS_VERBOSE) console.log(`[run] ${job.hero}/${job.diff}/${job.stage} i${job.i} -> ${_r.end} ${_r.time}s enemies=${_r.enemies} ${Date.now() - _t}ms`);
  } catch (e) {
    results.push({ hero: job.hero, diff: job.diff, stage: job.stage, seed: job.seed, combo: job.combo || null, end: 'error', error: String(e && e.stack || e) });
  }
  if (results.length % 200 === 0) console.log(`[${TAG}] ${results.length}/${jobs.length} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

const meta = { tag: TAG, runs: jobs.length, from: FROM, to: TO, perm: PERM, mode: MODE, speed: SPEED, maxTime: MAXTIME, heroes: HEROES, diffs: DIFFS, stages: STAGES, combo: WEAPONS || null, policy: POLICY, elapsedSec: +((Date.now() - t0) / 1000).toFixed(1), generatedAt: new Date().toISOString() };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
// 기존 결과 파일이 있으면 합친다(여러 번에 나누어 채울 때 앞서 측정한 판을 덮어쓰지 않는다)
let merged = results;
try {
  const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const seen = new Set(results.filter((r) => r && r.time !== undefined).map((r) => `${r.hero}|${r.diff}|${r.stage}|${r.seed}|${r.combo || ''}`));
  merged = results.concat((prev.results || []).filter((r) => r && r.time !== undefined && !seen.has(`${r.hero}|${r.diff}|${r.stage}|${r.seed}|${r.combo || ''}`)));
} catch (e) {}
fs.writeFileSync(OUT, JSON.stringify({ meta, results: merged }, null, 1));
console.log(`saved ${OUT} (${merged.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
