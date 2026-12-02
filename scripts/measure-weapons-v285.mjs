// DARK SURVIVORS v2.8.5 (PHASE D) — 무기 단독 성능 프로브 (Node)
//
// 18종을 **같은 조건**에서 따로 돌려 역할별 가치를 잰다.
//   A. 단일 보스 : 카르가스 크기(r58) 더미를 90px 앞에 두고 10초 — 단일 화력
//   B. 6기 무리  : 150~250px 둘레에 6기 더미를 두고 10초 — 다수 화력
//   C. 접근 저지 : 6기 실제 몹(피해 0)이 사방에서 걸어온다. 8초 동안 평균 거리와 첫 접촉 시각을 잰다.
//                  (기절·빙결·넉백·둔화 = 생존형 무기의 실효를 수치로 본다)
// 집계율(무기 귀속 피해 / 총 피해)도 함께 남겨 피해 집계 누락이 없는지 확인한다.
//
// 사용: node scripts/measure-weapons-v285.mjs --tag before --out /workspace/reports/ds-v285/weapons-before.json
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const anode = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: param() });
globalThis.AudioContext = class {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.destination = anode(); this.state = 'running'; }
  createGain() { return anode(); }
  createBuffer(c, l) { return { getChannelData: () => new Float32Array(l) }; }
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

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const { Game } = await import(path.join(SRC, 'game.js'));
const data = await import(path.join(SRC, 'data.js'));
const { createWeapon } = await import(path.join(SRC, 'weapons.js'));

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const OUT = arg('out', '/workspace/reports/ds-v285/weapons.json');
const ONLY = arg('only', '').trim();

const HERO_OF = Object.fromEntries(Object.values(data.WEAPONS).map((w) => [w.id, w.owner]));
const ACTIVE = Object.values(data.WEAPONS).filter((w) => w.enabled !== false && data.isHeroEnabled(w.owner)).map((w) => w.id);

function mkGame(hero) {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.start(hero, 'forest', 'easy');
  g.player.invuln = 1e9;
  g.player.xpNext = 1e9;
  g.spawnTimer = 1e9;
  g.eliteTimer = 1e9;
  g.bossIndex = 1e9; // 자연 보스 큐 차단
  g.spawnMob = () => null;
  g.wpns.length = 0;
  g.enemies.length = 0;
  return g;
}

function dummy(g, { x, y, r = 16, size = 44, hp = 1e9, boss = false }) {
  return {
    id: 9000 + g.enemies.length,
    typeId: boss ? 'bossdummy' : 'fallen',
    def: data.MOBS.fallen,
    x, y, r, size, hp, maxHp: hp, speed: 0, dmg: 0, xp: 0, gold: 0,
    elite: false, boss, flash: 0, atkT: 1e9, slowT: 0, slow: 0, stun: 0,
    knockX: 0, knockY: 0, angle: 0, bob: 0, spawnT: 0, dead: false,
  };
}

// 히트 판정·투사체가 정상 동작하는 무적 더미 목록을 유지한다(죽으면 즉시 재생성)
function keepDummies(g, spec) {
  if (g.enemies.length !== spec.count) {
    g.enemies.length = 0;
    for (let i = 0; i < spec.count; i++) g.enemies.push(dummy(g, spec.at(i, g)));
  }
}

function runCase(id, { evo, mode, sec = 10, hero }) {
  const g = mkGame(hero || HERO_OF[id]);
  const w = createWeapon(id);
  if (evo) { w.evo = true; w.lv = 5; } else w.lv = 5;
  g.wpns.push(w);
  const p = g.player;
  let contactAt = null;
  let distSum = 0;
  let distN = 0;
  if (mode === 'single') {
    keepDummies(g, { count: 1, at: () => ({ x: p.x + 90, y: p.y, r: 58, size: 172, boss: true }) });
  } else if (mode === 'mobs') {
    keepDummies(g, { count: 6, at: (i) => { const a = (i / 6) * Math.PI * 2; const d = 150 + (i % 3) * 50; return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }; } });
  } else if (mode === 'approach') {
    g.enemies.length = 0;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const e = dummy(g, { x: p.x + Math.cos(a) * 420, y: p.y + Math.sin(a) * 420, r: 16, size: 44, hp: 1e9 });
      e.speed = data.MOBS.fallen.speed;
      e.dmg = 0;
      e.atkT = 1e9;
      g.enemies.push(e);
    }
  }
  const dt = 1 / 60;
  const steps = Math.round(sec * 60);
  for (let i = 0; i < steps; i++) {
    if (mode === 'single') keepDummies(g, { count: 1, at: () => ({ x: p.x + 90, y: p.y, r: 58, size: 172, boss: true }) });
    if (mode === 'mobs') keepDummies(g, { count: 6, at: (k) => { const a = (k / 6) * Math.PI * 2; const d = 150 + (k % 3) * 50; return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }; } });
    if (mode !== 'approach') { p.moveX = 0; p.moveY = 0; }
    else {
      // 접근 저지 — 플레이어는 제자리, 몹만 걸어온다. 죽은 더미는 되살린다.
      for (const e of g.enemies) {
        if (e.dead) { e.dead = false; e.hp = 1e9; e.x = p.x + Math.cos(e.angle0 || 0) * 420; e.y = p.y + Math.sin(e.angle0 || 0) * 420; }
        e.dmg = 0;
        e.atkT = 1e9;
      }
      let nd = 1e9;
      for (const e of g.enemies) nd = Math.min(nd, Math.hypot(e.x - p.x, e.y - p.y));
      if (contactAt === null && nd < p.r + 18) contactAt = +(i / 60).toFixed(2);
      if (i % 30 === 0) { distSum += nd; distN++; }
      p.moveX = 0; p.moveY = 0;
    }
    g.update(dt);
    if (g.phase !== 'playing' && g.phase !== 'levelup') break;
  }
  const by = g.dmgBy[id] || { dmg: 0, hits: 0, kills: 0 };
  return {
    id, hero: hero || HERO_OF[id], evo, mode, sec,
    total: Math.round(g.totalDamage),
    attr: Math.round(by.dmg),
    hits: by.hits,
    dps: +(by.dmg / sec).toFixed(1),
    totalDps: +(g.totalDamage / sec).toFixed(1),
    ratio: +(by.dmg / Math.max(1, g.totalDamage)).toFixed(3),
    contactAt,
    avgDist: distN ? Math.round(distSum / distN) : null,
  };
}

const list = ONLY ? ONLY.split(',') : ACTIVE;
const out = {};
for (const id of list) {
  out[id] = {
    single5: runCase(id, { evo: false, mode: 'single' }),
    singleEvo: runCase(id, { evo: true, mode: 'single' }),
    mobs5: runCase(id, { evo: false, mode: 'mobs' }),
    mobsEvo: runCase(id, { evo: true, mode: 'mobs' }),
    hold5: runCase(id, { evo: false, mode: 'approach', sec: 8 }),
    holdEvo: runCase(id, { evo: true, mode: 'approach', sec: 8 }),
  };
  const o = out[id];
  console.log(`${id.padEnd(17)} 단일 Lv5 ${String(o.single5.dps).padStart(7)} 초월 ${String(o.singleEvo.dps).padStart(7)} | 6기 Lv5 ${String(o.mobs5.dps).padStart(7)} 초월 ${String(o.mobsEvo.dps).padStart(7)} | 접근저지 Lv5 ${String(o.hold5.avgDist).padStart(4)}px/${String(o.hold5.contactAt)}s 초월 ${String(o.holdEvo.avgDist).padStart(4)}px/${String(o.holdEvo.contactAt)}s | 집계 ${o.singleEvo.ratio}/${o.mobsEvo.ratio}`);
}
// 기준 더미: 무기를 비우고 같은 조건(접근 저지)을 재서 '무기 없음' 기준선을 남긴다
const base = mkGame('barbarian');
const holdBase = (() => {
  const g = mkGame('barbarian');
  const p = g.player;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const e = dummy(g, { x: p.x + Math.cos(a) * 420, y: p.y + Math.sin(a) * 420, r: 16, size: 44, hp: 1e9 });
    e.speed = data.MOBS.fallen.speed; e.dmg = 0; e.atkT = 1e9;
    g.enemies.push(e);
  }
  let distSum = 0; let n = 0; let contactAt = null;
  for (let i = 0; i < 480; i++) {
    for (const e of g.enemies) { e.dmg = 0; e.atkT = 1e9; }
    let nd = 1e9;
    for (const e of g.enemies) nd = Math.min(nd, Math.hypot(e.x - p.x, e.y - p.y));
    if (contactAt === null && nd < p.r + 18) contactAt = +(i / 60).toFixed(2);
    if (i % 30 === 0) { distSum += nd; n++; }
    p.moveX = 0; p.moveY = 0;
    g.update(1 / 60);
  }
  return { avgDist: Math.round(distSum / n), contactAt };
})();
console.log(`(무기 없음) 접근 저지 ${holdBase.avgDist}px / 접촉 ${holdBase.contactAt}s`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ meta: { tag: arg('tag', 'run'), at: new Date().toISOString(), baselineHold: holdBase, weapons: list }, results: out }, null, 1));
console.log('saved', OUT);
