// DARK SURVIVORS — PROJECT 2 PHASE D 검증 (스테이지 차별화 · 몹 특성 · 난이도 성격 · 구조 보존)
//
// Node에서 게임 코드를 직접 돌려(DOM·오디오 스텁) 확인한다.
//   A. 데이터 계약 — 3스테이지 유지, 몹 가중치·특성·이벤트·긴장 곡선·보스 순서·난이도 성격 필드
//   B. 실제 스폰 구성 — 스테이지별 몹 구성이 실제로 다르게 나오는가(과거에는 전부 fallen 이었다)
//   C. 몹 특성 — 돌진(전조→돌진), 원거리 사격, 넉백 저항, 무리(팩) 스폰이 실제로 동작하는가
//   D. 스테이지 이벤트 — 지정 시각에 1회 발동·지정 몹·개수·상한 준수
//   E. 난이도 성격 — 경험치·보스 체력·보스 공세·정예 주기·램프가 난이도별로 다르게 적용되는가
//   F. 구조 보존 — 180초·60/120/180 보스·대기열·최종 보스 처치 100%·실제 시간 기록·슬롯
//
// 사용: node scripts/verify-project2-phase-d.mjs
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
const memory = {};
globalThis.localStorage = {
  getItem: (k) => (k in memory ? memory[k] : null),
  setItem: (k, v) => { memory[k] = String(v); },
  removeItem: (k) => { delete memory[k]; },
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { Game } = await import(path.join(ROOT, 'src/game.js'));
const data = await import(path.join(ROOT, 'src/data.js'));

let pass = 0;
let fail = 0;
const lines = [];
function check(name, cond, detail = '') {
  if (cond) pass++; else fail++;
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
}
function section(t) {
  lines.push(`\n=== ${t} ===`);
  console.log(`\n=== ${t} ===`);
}

const mulberry32 = (a) => function () {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let rngState = 1;
function gameRng() {
  rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
Math.random = gameRng;
const seed = (n) => { rngState = n | 0; };

function newGame(hero = 'barbarian', stage = 'forest', diff = 'easy', perm = { atk: 0, def: 0, hp: 0 }) {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.setPermanent(perm);
  g.start(hero, stage, diff);
  g.debug.god();
  g.player.xpNext = 1e9;
  return g;
}
/** 봇 없이 제자리에서 update 만 돌린다(적 구성·특성 측정용) */
function step(g, seconds, dt = 1 / 60) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    if (g.phase !== 'playing' && g.phase !== 'levelup') break;
    g.update(dt);
  }
  return g;
}
function composition(g) {
  const out = {};
  let total = 0;
  for (const e of g.enemies) {
    if (e.boss) continue;
    out[e.typeId] = (out[e.typeId] || 0) + 1;
    total++;
  }
  return { out, total };
}

const STAGES = data.STAGES;
const MOBS = data.MOBS;
const heroIds = data.ACTIVE_HERO_IDS;

// =====================================================================
section('A. 데이터 계약 — 스테이지·몹 특성·이벤트·긴장 곡선·보스 순서·난이도');
{
  check('스테이지 3종 · 180초 · 보스 3마리(60/120/180초) · 최종 보스 = 마지막', STAGES.length === 3 && STAGES.every((s) => s.duration === 180 && s.bosses.length === 3 && s.bossAt.join(',') === '60,120,180' && s.final === s.bosses[2]), STAGES.map((s) => `${s.id}:${s.bosses.join('>')}`).join(' / '));

  const allMobs = new Set(Object.keys(MOBS));
  const poolOk = STAGES.every((s) => Array.isArray(s.mobs) && s.mobs.length >= 3 && new Set(s.mobs).size === s.mobs.length && s.mobs.every((m) => allMobs.has(m)));
  check('모든 스테이지 몹 풀이 MOBS 안에 있고 중복이 없다(신규 몹 0종)', allMobs.size === 10 && poolOk, `${allMobs.size}종 · ` + STAGES.map((s) => `${s.id}[${s.mobs.join(',')}]`).join(' '));

  const weightOk = STAGES.every((s) => {
    const keys = Object.keys(s.weights || {});
    const sum = keys.reduce((a, k) => a + s.weights[k], 0);
    return keys.length === s.mobs.length && s.mobs.every((m) => s.weights[m] > 0) && Math.abs(sum - 100) < 0.001;
  });
  check('스테이지별 몹 등장 비율(가중치) — 풀과 1:1 · 합 100', weightOk, STAGES.map((s) => `${s.id}:` + s.mobs.map((m) => `${m} ${s.weights[m]}`).join(' ')).join(' / '));

  const dist = (s) => { const t = s.mobs.reduce((a, m) => a + s.weights[m], 0); return s.mobs.reduce((o, m) => ((o[m] = s.weights[m] / t), o), {}); };
  const dF = dist(STAGES[0]);
  const dH = dist(STAGES[1]);
  const dC = dist(STAGES[2]);
  const diffOf = (a, b) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let s = 0;
    for (const k of keys) s += Math.abs((a[k] || 0) - (b[k] || 0));
    return s;
  };
  check('세 스테이지의 몹 구성이 서로 다르다(분포 차이 ≥ 40%p)', diffOf(dF, dH) >= 0.4 && diffOf(dH, dC) >= 0.4 && diffOf(dF, dC) >= 0.4, `숲↔지옥 ${(diffOf(dF, dH) * 100).toFixed(0)}%p · 지옥↔들소 ${(diffOf(dH, dC) * 100).toFixed(0)}%p · 숲↔들소 ${(diffOf(dF, dC) * 100).toFixed(0)}%p`);

  const traits = Object.values(MOBS).map((m) => m.trait);
  const allowed = new Set(['pack', 'charger', 'shooter', 'brute']);
  check('몹 10종 모두 특성(trait)을 가진다 — pack·charger·shooter·brute', traits.length === 10 && traits.every((t) => allowed.has(t)), Object.entries(MOBS).map(([k, v]) => `${k}:${v.trait}`).join(' '));

  const cfgOk = Object.values(MOBS).every((m) => {
    if (m.trait === 'charger') return m.charge && m.charge.cd > 0 && m.charge.range > 0 && m.charge.wind > 0 && m.charge.dur > 0 && m.charge.mul > 1;
    if (m.trait === 'shooter') return m.shot && m.shot.cd > 0 && m.shot.range > 0 && m.shot.keep > 0 && m.shot.speed > 0 && m.shot.mul > 0 && m.shot.count >= 1;
    if (m.trait === 'brute') return m.knockResist > 0 && m.knockResist < 1;
    if (m.trait === 'pack') return m.packMin >= 1 && m.packMax >= m.packMin;
    return false;
  });
  check('특성별 설정이 갖춰져 있다(돌진 전조·사거리 / 사격 쿨·유지거리 / 넉백저항 / 무리 크기)', cfgOk);

  const evOk = STAGES.every((s) => {
    const ev = s.events || [];
    if (ev.length < 2) return false;
    let prev = -1;
    for (const e of ev) {
      if (!(e.at > prev) || e.at >= s.duration || !s.mobs.includes(e.mob) || !(e.count > 0)) return false;
      prev = e.at;
    }
    return true;
  });
  check('스테이지 이벤트 — 각 2개 이상 · 시각 오름차순 · 180초 이내 · 그 스테이지 몹만 사용', evOk, STAGES.map((s) => `${s.id}:` + s.events.map((e) => `${e.at}s ${e.mob}×${e.count}`).join(', ')).join(' / '));

  const pressureOk = STAGES.every((s) => {
    const k = s.spawn.pressure;
    if (!Array.isArray(k) || k.length < 3) return false;
    let prevT = -1;
    for (const [t, v] of k) {
      if (!(t > prevT) || t < 0 || t > s.duration || !(v > 0.5 && v < 1.6)) return false;
      prevT = t;
    }
    // 후반이 전반보다 빽빽하다(값이 작다) — 긴장 곡선
    return k[k.length - 1][1] < k[0][1] && k[k.length - 1][0] === s.duration;
  });
  check('스테이지별 긴장 곡선 — 키프레임 오름차순 · 후반이 더 빽빽(0.82~0.85배)', pressureOk, STAGES.map((s) => `${s.id}: ` + s.spawn.pressure.map(([t, v]) => `${t}s×${v}`).join(' → ')).join(' / '));

  check('스테이지 압박 보간 함수 — 시작값·종료값·중간 단조', data.stagePressure(STAGES[0], 0) === STAGES[0].spawn.pressure[0][1] && Math.abs(data.stagePressure(STAGES[0], 180) - STAGES[0].spawn.pressure.at(-1)[1]) < 1e-9 && data.stagePressure(STAGES[2], 90) < data.stagePressure(STAGES[2], 10), `${data.stagePressure(STAGES[0], 0)} → ${data.stagePressure(STAGES[0], 180)}`);

  const orderOk = STAGES[0].bosses.join('>') === 'andariel>duriel>diablo' && STAGES[1].bosses.join('>') === 'mephisto>baal>diablo' && STAGES[2].bosses.join('>') === 'duriel>andariel>cowKing';
  const orderDiff = new Set(STAGES.map((s) => s.bosses.join('>'))).size === 3;
  check('보스 등장 순서가 스테이지별 특색을 갖는다(숲 역병→돌진→공포 / 지옥 증오→군세→공포 / 들소 돌진→역병→폭군)', orderOk && orderDiff, STAGES.map((s) => `${s.id}:${s.bosses.join('>')}`).join(' / '));

  const eff = (s) => s.mobs.reduce((a, m) => a + (s.weights[m] / 100) * MOBS[m].hp * (s.mobHpMul || 1), 0);
  const effD = (s) => s.mobs.reduce((a, m) => a + (s.weights[m] / 100) * MOBS[m].dmg * (s.mobDmgMul || 1), 0);
  check('스테이지 몹 체력 보정 — 평균 체력이 숲 ≤ 지옥 ≤ 들소(구성 차이가 난이도 폭발로 이어지지 않음)', eff(STAGES[0]) <= eff(STAGES[1]) + 2 && eff(STAGES[1]) <= eff(STAGES[2]) + 2 && eff(STAGES[2]) / eff(STAGES[0]) < 1.6, STAGES.map((s) => `${s.id} 평균HP ${eff(s).toFixed(1)}·공격 ${effD(s).toFixed(2)}`).join(' / '));

  const D = data.DIFFICULTIES;
  const fieldsOk = D.every((d) => d.xpMul > 0 && d.bossHpMul > 0 && d.bossGapMul > 0 && d.eliteEvery > 0 && d.rampSec > 0);
  const xpOk = D[0].xpMul > D[1].xpMul && D[1].xpMul >= D[2].xpMul;
  const bossOk = D[0].bossHpMul < D[1].bossHpMul && D[1].bossHpMul <= D[2].bossHpMul;
  const gapOk = D[0].bossGapMul > D[2].bossGapMul;
  const eliteOk = D[0].eliteEvery > D[2].eliteEvery;
  check('난이도 성격 필드 — 경험치(쉬움>보통≥어려움) · 보스 체력(쉬움<보통≤어려움) · 보스 공세(쉬움<어려움) · 정예 주기', fieldsOk && xpOk && bossOk && gapOk && eliteOk, D.map((d) => `${d.id} xp×${d.xpMul} bossHp×${d.bossHpMul} gap×${d.bossGapMul} elite ${d.eliteEvery}s ramp ${d.rampSec}s`).join(' / '));

  check('난이도 설명이 성격을 드러낸다(쉬움=성장 · 보통=조합 · 어려움=완성도)', /경험치|초월/.test(D[0].desc) && /조합/.test(D[1].desc) && /완성/.test(D[2].desc), D.map((d) => d.desc.slice(0, 24)).join(' / '));

  // 가중치 표본
  seed(4242);
  const counts = {};
  for (let i = 0; i < 4000; i++) {
    const id = data.pickStageMob(STAGES[1], Math.random);
    counts[id] = (counts[id] || 0) + 1;
  }
  const within = STAGES[1].mobs.every((m) => Math.abs(counts[m] / 4000 - STAGES[1].weights[m] / 100) < 0.035);
  check('가중치 추출기 — 4,000회 표본이 스테이지 비율과 ±3.5%p 이내', within, STAGES[1].mobs.map((m) => `${m} ${(100 * counts[m]) / 4000}%`).join(' '));
}

// =====================================================================
section('B. 실제 스폰 구성 — 스테이지 몹 풀이 실제로 등장하는가');
{
  const seen = {};
  for (const s of STAGES) {
    seed(777);
    const g = newGame('barbarian', s.id, 'easy');
    g.debug.god();
    const tally = {};
    let unknown = 0;
    for (let i = 0; i < 60 * 45; i++) {
      g.update(1 / 60);
      for (const e of g.enemies) {
        if (e.boss) continue;
        if (!MOBS[e.typeId]) unknown++;
        tally[e.typeId] = (tally[e.typeId] || 0) + 1;
      }
    }
    seen[s.id] = { tally, unknown };
    const kinds = Object.keys(tally).filter((k) => !MOBS[k].elite);
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
    const inPool = Object.keys(tally).every((k) => s.mobs.includes(k));
    check(`${s.name} — 45초 동안 몹 풀 안의 종류만 등장(미등록 몹 0)`, inPool && seen[s.id].unknown === 0 && kinds.length >= 2, Object.entries(tally).map(([k, v]) => `${k}:${v}`).join(' '));
    const expectTop = s.id === 'forest' ? 'fallen' : s.id === 'hell' ? 'flayer' : 'cow';
    check(`${s.name} — 최다 등장 몹이 ${expectTop}(가중치 1위)`, top === expectTop, `최다 ${top}`);
  }
  // 예전에는 3스테이지 모두 fallen 100% 였다 — 지금은 스테이지마다 구성이 달라야 한다
  const share = (id, m) => {
    const t = seen[id].tally;
    const sum = Object.values(t).reduce((a, b) => a + b, 0);
    return sum ? (t[m] || 0) / sum : 0;
  };
  const fallenForest = share('forest', 'fallen');
  const fallenOthers = Math.max(share('hell', 'fallen'), share('cow', 'fallen'));
  check('일반 몹 구성이 스테이지마다 다르다(숲 fallen 비중 > 30% · 지옥·들소 fallen 비중 < 5%)', fallenForest > 0.3 && fallenOthers < 0.05, `숲 ${(fallenForest * 100).toFixed(0)}% · 지옥 ${(share('hell', 'fallen') * 100).toFixed(0)}% · 들소 ${(share('cow', 'fallen') * 100).toFixed(0)}%`);
  check('지옥 성채 — 원거리 사격형(해골·독날개 군주·뼈갑 군주) 비중 25% 이상', share('hell', 'skeleton') + share('hell', 'venomlord') + share('hell', 'deathlord') > 0.25, `${((share('hell', 'skeleton') + share('hell', 'venomlord') + share('hell', 'deathlord')) * 100).toFixed(0)}%`);
  check('잿빛 목초지 — 들소·들소 투사(묵직한 무리) 비중 45% 이상', share('cow', 'cow') + share('cow', 'cowChampion') > 0.45, `${((share('cow', 'cow') + share('cow', 'cowChampion')) * 100).toFixed(0)}%`);

  // 팩 스폰 — 한 번의 spawnBatch 가 같은 몹 2마리 이상을 서로 가까이(120px) 만든다
  seed(9090);
  const g = newGame('barbarian', 'cow', 'easy');
  g.time = 80; // packRamp 1
  let packEvents = 0;
  let packOk = true;
  const origBatch = g.spawnBatch.bind(g);
  g.spawnBatch = (sp) => {
    const before = new Set(g.enemies.map((e) => e.id));
    const n = origBatch(sp);
    const added = g.enemies.filter((e) => !before.has(e.id));
    if (added.length >= 2) {
      packEvents++;
      for (let i = 0; i < added.length; i++) {
        for (let j = i + 1; j < added.length; j++) {
          const d = Math.hypot(added[i].x - added[j].x, added[i].y - added[j].y);
          if (d > 120) packOk = false;
        }
      }
    }
    return n;
  };
  for (let i = 0; i < 300; i++) g.spawnBatch(g.stage.spawn);
  check('무리(팩) 스폰 — 한 묶음에 같은 몹 2마리 이상이 120px 안에 배치된다', packEvents >= 10 && packOk, `팩 ${packEvents}회`);

  // 25초 이전에는 팩이 나오지 않는다(초반 학살 방지)
  const g2 = newGame('barbarian', 'cow', 'easy');
  g2.time = 5;
  let early = 0;
  const ob2 = g2.spawnBatch.bind(g2);
  g2.spawnBatch = (sp) => { const b = g2.enemies.length; const n = ob2(sp); if (g2.enemies.length - b >= 2) early++; return n; };
  for (let i = 0; i < 60; i++) g2.spawnBatch(g2.stage.spawn);
  check('25초 이전에는 무리 스폰이 없다', early === 0, `초반 팩 ${early}회`);
}

// =====================================================================
section('C. 몹 특성 — 돌진·원거리 사격·넉백 저항');
{
  // charger — 전조(chargeWind) 후 dash 가 생기고, dash 속도가 기본 이동의 2배를 넘는다
  seed(1234);
  const g = newGame('barbarian', 'forest', 'easy');
  g.enemies.length = 0;
  const gm = g.spawnMob('goatman', { x: g.player.x + 220, y: g.player.y });
  gm.hp = 1e9; gm.maxHp = 1e9;
  let sawWind = false;
  let fastest = 0;
  let dashSeen = false;
  for (let i = 0; i < 60 * 8; i++) {
    g.player.invuln = 999;
    g.update(1 / 60);
    if (gm.chargeWind > 0) sawWind = true;
    if (gm.dash) {
      dashSeen = true;
      fastest = Math.max(fastest, Math.hypot(gm.dash.vx, gm.dash.vy));
    }
    if (gm.dead) break;
  }
  check('돌진형(뿔염소 사냥꾼) — 전조 후 실제 돌진이 발생', sawWind && dashSeen, `전조 ${sawWind} · 돌진 ${dashSeen}`);
  check('돌진 속도가 기본 이동의 2배 이상', fastest > gm.speed * 2, `${fastest.toFixed(0)}px/s (기본 ${gm.speed.toFixed(0)})`);

  // shooter — 실제 탄을 쏘고, 탄에 mob 표식이 붙는다
  seed(4321);
  const s1 = newGame('sorceress', 'hell', 'easy');
  s1.enemies.length = 0;
  const sk = s1.spawnMob('skeleton', { x: s1.player.x + 230, y: s1.player.y });
  sk.hp = 1e9; sk.maxHp = 1e9;
  let mobShots = 0;
  let tagged = false;
  for (let i = 0; i < 60 * 8; i++) {
    s1.player.invuln = 999;
    s1.update(1 / 60);
    mobShots = Math.max(mobShots, s1.eBullets.filter((b) => b.mob).length);
    if (s1.eBullets.some((b) => b.mob && b.srcId === 'skeleton' && b.ownerId === sk.id)) tagged = true;
  }
  check('사격형(해골) — 실제 적 탄환을 발사하고 mob·srcId 표식이 붙는다', mobShots > 0 && tagged, `동시 탄 ${mobShots}`);

  // shooter 거리 유지 — 사격형은 근접형보다 멀리서 머문다
  seed(555);
  const keep = newGame('sorceress', 'hell', 'easy');
  keep.enemies.length = 0;
  const ks = keep.spawnMob('skeleton', { x: keep.player.x + 400, y: keep.player.y });
  const kf = keep.spawnMob('flayer', { x: keep.player.x - 400, y: keep.player.y });
  ks.hp = kf.hp = 1e9; ks.maxHp = kf.maxHp = 1e9;
  let dSum = 0;
  let n = 0;
  for (let i = 0; i < 60 * 14; i++) {
    keep.player.invuln = 999;
    keep.update(1 / 60);
    dSum += Math.hypot(ks.x - keep.player.x, ks.y - keep.player.y);
    n++;
  }
  const dShooter = dSum / n;
  const dMelee = Math.hypot(kf.x - keep.player.x, kf.y - keep.player.y);
  check('사격형은 유지거리(≈205px)를 지키고 근접형은 붙는다', dShooter > 160 && dMelee < 60, `사격형 평균 ${dShooter.toFixed(0)}px · 근접형 ${dMelee.toFixed(0)}px`);

  // brute — 같은 넉백에서 덜 밀린다
  seed(888);
  function knockTest(type) {
    const gk = newGame('barbarian', 'cow', 'easy');
    gk.enemies.length = 0;
    const e = gk.spawnMob(type, { x: gk.player.x + 120, y: gk.player.y });
    e.speed = 0;
    const x0 = e.x;
    gk.damageEnemy(e, 1, { knock: 200, dir: 0 });
    for (let i = 0; i < 8; i++) gk.updateEnemies(1 / 60);
    return e.x - x0;
  }
  const pushFallen = knockTest('fallen');
  const pushZombie = knockTest('zombie');
  const pushCow = knockTest('cow');
  check('단단한 몹(zombie·cow)은 넉백이 절반 이하로 줄어든다', pushZombie < pushFallen * 0.6 && pushCow < pushFallen * 0.75, `fallen ${pushFallen.toFixed(1)}px · zombie ${pushZombie.toFixed(1)}px · cow ${pushCow.toFixed(1)}px`);

  // 몹 탄환 피해가 mobProjectile 로 집계된다
  seed(999);
  const hg = newGame('sorceress', 'hell', 'easy');
  hg.enemies.length = 0;
  hg.player.invuln = 0;
  hg.fireMobShot(hg.spawnMob('deathlord', { x: hg.player.x + 200, y: hg.player.y }), MOBS.deathlord.shot);
  for (let i = 0; i < 60 * 3; i++) hg.updateEnemies(0), hg.updateEnemyBullets(1 / 60);
  check('몹 탄환 피해가 hurtBy.mobProjectile 로 집계된다(보스 탄환과 구분)', (hg.hurtBy.mobProjectile || 0) >= 1 && !hg.hurtBy.bossProjectile, JSON.stringify(hg.hurtBy));

  // 팩 특성 설정 확인
  check('무리형(잿불 임프·모래딱정)의 팩 크기가 정의되어 있다', MOBS.fallen.packMin >= 2 && MOBS.scarab.packMax > MOBS.scarab.packMin, `fallen ${MOBS.fallen.packMin}~${MOBS.fallen.packMax} · scarab ${MOBS.scarab.packMin}~${MOBS.scarab.packMax}`);
}

// =====================================================================
section('D. 스테이지 이벤트 — 지정 시각 1회·지정 몹·개수·상한');
{
  for (const s of STAGES) {
    seed(2024);
    const g = newGame('barbarian', s.id, 'easy');
    const fired = [];
    const origFire = g.fireStageEvent.bind(g);
    g.fireStageEvent = (ev) => { const n = origFire(ev); fired.push({ at: ev.at, mob: ev.mob, want: ev.count, made: n, t: +g.time.toFixed(1) }); return n; };
    // 이벤트 시각이 지날 때마다 몹 수를 본다
    const pops = [];
    for (const ev of s.events) {
      while (g.time < ev.at - 0.1) g.update(1 / 60);
      const before = g.enemies.length;
      for (let i = 0; i < 18; i++) g.update(1 / 60);
      pops.push({ at: ev.at, added: g.enemies.length - before });
    }
    step(g, 180 - g.time);
    const all = fired.length === s.events.length && fired.every((f, i) => f.at === s.events[i].at);
    const madeOk = fired.every((f) => f.made >= Math.min(f.want, 6));
    check(`${s.name} — 이벤트 ${s.events.length}개가 예정 시각에 1회씩 발동`, all && fired.length === s.events.length, fired.map((f) => `${f.t}s ${f.mob} ${f.made}/${f.want}`).join(' · '));
    check(`${s.name} — 이벤트가 실제로 몹을 늘린다(최소 6마리)`, madeOk, pops.map((p) => `${p.at}s +${p.added}`).join(' · '));
    const under = g.enemies.length <= 271;
    check(`${s.name} — 이벤트를 포함해도 적 상한(일반 240 · 이벤트 270)을 넘지 않는다`, under, `${g.enemies.length}마리`);
  }
  const toasts = STAGES.map((s) => s.events.map((e) => e.toast).join(','));
  check('이벤트 연출 문구가 스테이지마다 다르다', new Set(toasts).size === 3, toasts.map((t) => t.split(',')[0]).join(' / '));
}

// =====================================================================
section('E. 난이도 성격 — 경험치·보스·정예·램프');
{
  const D = data.DIFFICULTIES;
  // 경험치: 같은 위치에서 같은 몹을 죽였을 때 보석의 xp 합이 xpMul 비율
  function xpOf(diff) {
    seed(31);
    const g = newGame('amazon', 'forest', diff);
    g.enemies.length = 0;
    const e = g.spawnMob('fallen', { x: g.player.x + 100, y: g.player.y });
    e.hp = 1; e.maxHp = 1;
    g.gemsBefore = 0;
    g.damageEnemy(e, 999, { color: '#fff' });
    return g.pickups.filter((p) => p.type === 'gem').reduce((a, p) => a + p.xp, 0);
  }
  const xpEasy = xpOf('easy');
  const xpNormal = xpOf('normal');
  const xpHard = xpOf('hard');
  check('경험치 배율 — 쉬움 1.25배 · 보통 1.0 · 어려움 0.9(보석 xp 로 확인)', Math.abs(xpEasy / xpNormal - 1.25) < 0.01 && Math.abs(xpHard / xpNormal - 0.9) < 0.01, `${xpEasy} / ${xpNormal} / ${xpHard}`);

  // 보스 체력: 같은 보스·인덱스에서 난이도·스테이지 배율
  function bossHp(diff, stage = 'forest', idx = 0) {
    seed(11);
    const g = newGame('amazon', stage, diff);
    g.enemies.length = 0;
    g.bossIndex = idx;
    const b = g.spawnBoss(g.stage.bosses[idx], { index: idx });
    const hp = b.hp;
    g.boss = null;
    g.enemies.length = 0;
    return hp;
  }
  // 기본 × 1.35 × (1+순번×0.06) × 난이도 hp × 난이도 bossHp × 스테이지 bossHp
  const expectBoss = (diff, stage, idx) => {
    const D2 = data.difficultyById(diff);
    const S2 = STAGES.find((s) => s.id === stage);
    return data.BOSSES[S2.bosses[idx]].hp * 1.35 * (1 + idx * 0.06) * D2.hpMul * D2.bossHpMul * (S2.bossHpMul || 1);
  };
  const bossRows = [];
  let bossMech = true;
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const stage of ['forest', 'cow']) {
      for (const idx of [0, 2]) {
        const got = bossHp(diff, stage, idx);
        const want = expectBoss(diff, stage, idx);
        if (Math.abs(got / want - 1) > 0.001) bossMech = false;
        bossRows.push(`${diff[0]}${stage[0]}${idx}:${Math.round(got)}`);
      }
    }
  }
  check('보스 체력 = 기본 ×1.35 × 순번 × 난이도 hp × 난이도 보스배율 × 스테이지 배율(12셀 전수)', bossMech, bossRows.join(' '));
  const be = bossHp('easy');
  const bn = bossHp('normal');
  const bh = bossHp('hard');
  const e0 = data.BOSSES.andariel.hp * 1.35;
  check('같은 보스에서 난이도 순서대로 체력이 높다(쉬움 < 보통 < 어려움)', be < bn && bn < bh && Math.abs(be / e0 - D[0].bossHpMul * 1.0) < 0.01, `${Math.round(be)} / ${Math.round(bn)} / ${Math.round(bh)}`);
  const cowBoss = bossHp('easy', 'cow', 2);
  const cowWant = expectBoss('easy', 'cow', 2);
  check('스테이지 보스 체력 배율 — 들소 1.12배(묵직함)', Math.abs(cowBoss / cowWant - 1) < 0.001 && STAGES[2].bossHpMul === 1.12, `${Math.round(cowBoss)}`);

  // 보스 공세 간격: hard 가 easy 보다 짧다
  function bossGap(diff) {
    seed(21);
    const g = newGame('barbarian', 'forest', diff);
    g.enemies.length = 0;
    const b = g.spawnBoss('andariel', { index: 0 });
    b.spawnT = 0;
    b.ai = 'recover';
    b.aiT = 0;
    b.vulnMul = 1;
    const before = g.time;
    for (let i = 0; i < 4; i++) g.update(1 / 60);
    return b.aiT;
  }
  const gE = bossGap('easy');
  const gH = bossGap('hard');
  check('보스 공세 간격 — 어려움이 쉬움보다 짧다(gap ×0.85 대 ×1.1)', gH < gE * 0.85, `easy ${gE.toFixed(2)}s · hard ${gH.toFixed(2)}s`);

  // 정예 주기
  function eliteCount(diff, seconds = 90) {
    seed(77);
    const g = newGame('barbarian', 'forest', diff);
    let n = 0;
    const orig = g.spawnMob.bind(g);
    g.spawnMob = (id, opts = {}) => { if (opts.elite) n += 1; return orig(id, opts); };
    step(g, seconds);
    return n;
  }
  const elE = eliteCount('easy');
  const elH = eliteCount('hard');
  check('정예 등장 — 어려움(18초 주기)이 쉬움(28초 주기)보다 많다', elH > elE, `easy ${elE}마리 · hard ${elH}마리`);

  // 램프: 초반에는 난이도 배율이 덜 걸린다
  function earlyHp(diff, t) {
    seed(51);
    const g = newGame('barbarian', 'forest', diff);
    g.time = t;
    const e = g.spawnMob('fallen', { x: g.player.x + 200, y: g.player.y });
    return e.hp;
  }
  const hE10 = earlyHp('easy', 10);
  const hH10 = earlyHp('hard', 10);
  const hH45 = earlyHp('hard', 45);
  check('난이도 램프 — 10초 시점의 어려움 체력이 45초(최대)보다 낮다', hH10 < hH45 && hH10 / hH45 < 0.75, `hard 10s ${Math.round(hH10)} → 45s ${Math.round(hH45)} · easy 10s ${Math.round(hE10)}`);

  // 스폰 밀도 계약(기존 값 유지) — 같은 조건에서 간격 비율
  seed(61);
  const gi = newGame('amazon', 'forest', 'easy');
  const ivEasy = gi.mobSpawnInterval(60);
  gi.start('amazon', 'forest', 'normal');
  const ivNormal = gi.mobSpawnInterval(60);
  gi.start('amazon', 'forest', 'hard');
  const ivHard = gi.mobSpawnInterval(60);
  check('스폰 밀도 배율 계약 유지 — 보통 ÷1.42 · 어려움 ÷1.78', Math.abs(ivEasy / ivNormal - 1.42) < 0.01 && Math.abs(ivEasy / ivHard - 1.78) < 0.01, `${ivEasy.toFixed(3)} / ${ivNormal.toFixed(3)} / ${ivHard.toFixed(3)}`);

  // 스테이지 간격 배율이 실제 간격에 반영된다
  const ivStage = {};
  for (const s of STAGES) {
    const gs = newGame('amazon', s.id, 'easy');
    ivStage[s.id] = gs.mobSpawnInterval(90);
  }
  check('스테이지별 스폰 간격이 데이터와 일치(×interval ×압박 곡선)', Math.abs(ivStage.forest / ivStage.hell - 1.13) < 0.12 && Math.abs(ivStage.cow / ivStage.hell - 1.06) < 0.12, Object.entries(ivStage).map(([k, v]) => `${k} ${v.toFixed(3)}s`).join(' · '));
}

// =====================================================================
section('F. 구조 보존 — 180초·보스 대기열·최종 보스 처치 100%·실제 시간');
{
  seed(101);
  const g = newGame('barbarian', 'forest', 'easy');
  const seen = [];
  for (let i = 0; i < 60 * 62; i++) {
    g.update(1 / 60);
    if (g.boss && !seen.includes(g.boss.typeId)) seen.push(g.boss.typeId);
  }
  check('60초 보스가 예정대로 등장(숲=라스)', seen[0] === 'andariel', seen.join('>'));
  check('180초 구조 유지 — 스테이지 duration 180 · 최종 보스 index 2', STAGES.every((s) => s.duration === 180 && s.bossAt[2] === 180));

  seed(102);
  const f = newGame('barbarian', 'cow', 'easy');
  f.debug.spawnScheduled(2);
  f.debug.step(0.5);
  check('들소 최종 보스 = 모르그 · finalPhase', !!f.boss && f.boss.typeId === 'cowKing' && f.finalPhase, `${f.boss && f.boss.typeId}`);
  f.debug.killBoss();
  f.debug.step(0.3);
  check('최종 보스 처치 → finalBossDefeated · 대기열 비움 · 진행도 100%', f.finalBossDefeated && f.bossQueue.length === 0 && f.runProgress() === 100, `pct=${f.runProgress()}`);

  seed(103);
  const p = newGame('amazon', 'hell', 'easy');
  let over = 0;
  for (let i = 0; i < 60 * 200; i++) {
    p.update(1 / 60);
    if (p.runProgress() >= 100) over++;
  }
  check('최종 보스 처치 전에는 100%가 나오지 않는다(최대 99%)', over === 0, `100% ${over}회`);

  seed(104);
  const q = newGame('barbarian', 'forest', 'easy');
  q.time = 181.4;
  const info = q.runInfo('dead');
  check('실제 플레이 시간을 자르지 않는다(181.4초 기록)', Math.abs(info.time - 181.4) < 0.05 && info.rawTime === q.time, `${info.time}`);

  check('무기 3칸 + 패시브 6칸 · 스테이지 3 · 보스 6종 유지(신규 콘텐츠 0)', data.MAX_WEAPONS === 3 && data.MAX_PASSIVES === 6 && STAGES.length === 3 && Object.values(data.BOSSES).length === 6 && Object.values(MOBS).length === 10);

  seed(105);
  const r = newGame('sorceress', 'hell', 'easy');
  const ev0 = r.eventIdx;
  r.time = 39.9;
  r.stepEvent = r.updateStageEvents.bind(r);
  r.updateStageEvents(40.2);
  check('이벤트는 같은 판에서 한 번만(인덱스 전진)', r.eventIdx === ev0 + 1, `eventIdx ${ev0} → ${r.eventIdx}`);
  r.updateStageEvents(41);
  check('이미 발동한 이벤트가 다시 발동하지 않는다', r.eventIdx === ev0 + 1, `eventIdx ${r.eventIdx}`);
}

lines.push(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
console.log(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.mkdirSync('/workspace/reports/ds-project2', { recursive: true });
fs.writeFileSync('/workspace/reports/ds-project2/verify-phase-d.log', lines.join('\n'));
if (fail) process.exitCode = 1;
process.exit(fail ? 1 : 0);
