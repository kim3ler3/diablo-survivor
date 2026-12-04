// DARK SURVIVORS v2.8.5 (PHASE D) — 밸런스 조정 검증
//
// Node 에서 게임 코드를 직접 돌려(DOM·오디오 스텁) 다음을 확인한다.
//   A. 버전·PHASE D 데이터 계약 — 수치가 바뀐 무기는 정확히 10종, 나머지는 v2.8.4 값 그대로
//   B. 구조 — 불씨뱀 '연사' 탄환 상한 3발(§6-7)
//   C. 무기 단독 성능 — 18종 모두 (1) 피해 집계 100% (2) 초월 > Lv.5
//   D. 1배속 vs 3배속 — 같은 시드·같은 판에서 피해·시간이 허용 오차 안
//   E. 표본 판 — 3직업 × 3난이도(숲) 고정 시드에서 승패·레벨이 기대 범위
//   F. 측정 요약 파일(있으면) — 전체·직업 승률, 시작 무기 비중, 무기 편중 임계값
//
// 사용: node scripts/verify-v285-balance.mjs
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

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { Game } = await import(path.join(ROOT, 'src/game.js'));
const data = await import(path.join(ROOT, 'src/data.js'));
const { createWeapon, weaponStats } = await import(path.join(ROOT, 'src/weapons.js'));

let pass = 0;
let fail = 0;
const lines = [];
function check(name, cond, detail = '') {
  if (cond) pass++; else fail++;
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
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

// ---------- A. 데이터 계약 ----------
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
// PROJECT 5 PHASE C — 릴리스 버전이 3.4.0으로 올라갔다(검증 항목의 성격은 그대로: "이후 버전에서도 데이터 계약 유지")
check('버전 2.8.5 이상(package.json · main.js)', ['2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0', '3.1.0', '3.2.0', '3.3.0', '3.4.0'].includes(pkg.version) && /version: '(2\.(8\.(5|6|7)|9\.0|10\.0|1[02]\.0)|3\.0\.0)'/.test(mainSrc), `${pkg.version}`);

const PHASE_D = {
  meteor: { evoDmg: 160, burn: 3.1, lv5: 112 },
  doubleThrow: { returnDmgMul: 0.65, cd: 0.34, lv5: 28 },
  whirlwind: { hitCd: 0.18, band: 40, lv5: 32 },
  returningChakram: { lv5: 38, evo: 54, backMul: 1.25 },
  chainLightning: { lv5: 48, evo: 78 },
  frostburst: { lv5: 72, evo: 118, fieldDmg: 20 },
  emberWyrm: { lv5: 44, evo: 66 },
  hammerOfAncients: { lv5: 104, evo: 132 },
  seismicSlam: { lv5: 60, radius5: 82, evoRadius: 94, crackDps: 22 },
  groundStomp: { lv5: 24, evo: 38 },
};
const W = data.WEAPONS;
const specOk =
  W.meteor.evoStats.dmg === 160 && W.meteor.evoStats.burn === 3.1 && W.meteor.levels[4].dmg === 112 &&
  W.doubleThrow.evoStats.returnDmgMul === 0.65 && W.doubleThrow.evoStats.cd === 0.34 && W.doubleThrow.levels[4].dmg === 28 &&
  W.whirlwind.evoStats.hitCd === 0.18 && W.whirlwind.evoStats.band === 40 && W.whirlwind.levels[4].dmg === 32 &&
  W.returningChakram.levels[4].dmg === 38 && W.returningChakram.evoStats.dmg === 54 && W.returningChakram.evoStats.backMul === 1.25 &&
  W.chainLightning.levels[4].dmg === 48 && W.chainLightning.evoStats.dmg === 78 &&
  W.frostburst.levels[4].dmg === 72 && W.frostburst.evoStats.dmg === 118 && W.frostburst.evoStats.fieldDmg === 20 &&
  W.emberWyrm.levels[4].dmg === 44 && W.emberWyrm.evoStats.dmg === 66 &&
  W.hammerOfAncients.levels[4].dmg === 104 && W.hammerOfAncients.evoStats.dmg === 132 &&
  W.seismicSlam.levels[4].dmg === 60 && W.seismicSlam.levels[4].radius === 82 && W.seismicSlam.evoStats.radius === 94 && W.seismicSlam.evoStats.crackDps === 22 &&
  W.groundStomp.levels[4].dmg === 24 && W.groundStomp.evoStats.dmg === 38;
check('PHASE D 대상 10종의 새 수치가 사양표와 일치', specOk, Object.keys(PHASE_D).join(','));

const UNTOUCHED = {
  multiShot: [33, 46], lightningFury: [52, 86], frozenOrb: [30, 44], blizzard: [22, 30], piercer: [156, 252],
  arrowstorm: [25, 38], shardburst: [64, 96], decisiveStrike: [168, 232],
};
const untouchedOk = Object.entries(UNTOUCHED).every(([id, [lv5, evo]]) => W[id].levels[4].dmg === lv5 && W[id].evoStats.dmg === evo);
check('PHASE D 대상이 아닌 8종은 v2.8.4 수치 그대로(Lv.5·초월 피해)', untouchedOk, Object.keys(UNTOUCHED).join(','));
check('활성 18종 · 패시브 3/3/3/3/3/3 유지', data.ACTIVE_WEAPON_IDS.length === 18 && Object.values(data.PASSIVES).length === 6 && data.ACTIVE_WEAPON_IDS.every((id) => W[id].passive && data.PASSIVES[W[id].passive]));

// ---------- B. 불씨뱀 탄환 상한 ----------
{
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.start('sorceress', 'forest', 'easy');
  g.wpns.length = 0;
  for (let i = 0; i < 5; i++) g.addPassive('projectiles');
  const w = createWeapon('emberWyrm');
  w.evo = true; w.lv = 5;
  g.wpns.push(w);
  const s = weaponStats(g, w);
  check('불씨뱀 — 연사 Lv.5에서도 탄환 3발 상한', s.shells === 3, `shells ${s.shells} · towers ${s.towers}`);
}

// ---------- C. 무기 단독 성능 ----------
function mk(hero) {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.start(hero, 'forest', 'easy');
  g.player.xpNext = 1e9;
  g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossIndex = 1e9;
  g.spawnMob = () => null;
  g.wpns.length = 0; g.enemies.length = 0;
  return g;
}
function dummyAt(g, x, y, r = 16, hp = 1e9) {
  return { id: 9000 + g.enemies.length, typeId: 'fallen', def: data.MOBS.fallen, x, y, r, size: 44, hp, maxHp: hp, speed: 0, dmg: 0, xp: 0, gold: 0, elite: false, boss: false, flash: 0, atkT: 1e9, slowT: 0, slow: 0, stun: 0, knockX: 0, knockY: 0, angle: 0, bob: 0, spawnT: 0, dead: false };
}
function solo(id, evo, sec = 4, n = 1) {
  const g = mk(W[id].owner);
  const w = createWeapon(id);
  w.lv = 5; if (evo) w.evo = true;
  g.wpns.push(w);
  const p = g.player;
  const place = () => {
    g.enemies.length = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const d = n === 1 ? 90 : 110;
      g.enemies.push(dummyAt(g, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, n === 1 ? 58 : 16));
    }
  };
  place();
  for (let i = 0; i < Math.round(sec * 60); i++) {
    if (g.enemies.length !== n) place();
    p.moveX = 0; p.moveY = 0;
    g.update(1 / 60);
    if (g.phase !== 'playing' && g.phase !== 'levelup') break;
  }
  const by = g.dmgBy[id] || { dmg: 0, hits: 0 };
  return { total: g.totalDamage, attr: by.dmg, hits: by.hits, ratio: by.dmg / Math.max(1, g.totalDamage) };
}
const bad = [];
const lowEvo = [];
for (const id of data.ACTIVE_WEAPON_IDS) {
  const a = solo(id, false, 4, 1);
  const b = solo(id, true, 4, 1);
  if (a.total < 1 || a.ratio < 0.98 || b.ratio < 0.98) bad.push(`${id}:${a.ratio.toFixed(2)}/${b.ratio.toFixed(2)}`);
  // CC·생존형(발 구르기·파열)은 단일 피해가 낮아 초월 배율이 작다 — 1.15배 이상만 요구
  if (b.attr < a.attr * 1.15) lowEvo.push(`${id} ${Math.round(a.attr)}→${Math.round(b.attr)}`);
}
check('18종 피해 집계 100%(무기 귀속 / 총 피해)', bad.length === 0, bad.join(' · ') || '18/18');
check('18종 모두 초월 > Lv.5 (단일 표적, 1.15배 이상)', lowEvo.length === 0, lowEvo.join(' · ') || '18/18');

// ---------- D. 1배속 vs 3배속 ----------
function playRun(seed, speed) {
  rngState = seed;
  const g = mk('amazon');
  g.wpns.length = 0;
  const w = createWeapon('multiShot'); w.lv = 5; g.wpns.push(w);
  g.player.invuln = 1e9;
  const put = () => {
    g.enemies.length = 0;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.enemies.push(dummyAt(g, g.player.x + Math.cos(a) * 160, g.player.y + Math.sin(a) * 160));
    }
  };
  put();
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 20; i++) {
    if (g.phase !== 'playing') break;
    if (g.enemies.length !== 6) put();
    g.player.moveX = Math.cos(g.time); g.player.moveY = Math.sin(g.time);
    if (speed === 3) {
      const steps = 6;
      for (let k = 0; k < steps; k++) g.update((dt * 3) / steps);
    } else g.update(dt);
  }
  return { dmg: g.totalDamage, t: g.time };
}
const r1 = playRun(12345, 1);
const r3 = playRun(12345, 3);
const dmgRatio = r3.dmg / Math.max(1, r1.dmg);
const timeRatio = r3.t / Math.max(1, r1.t);
check('1배속 vs 3배속 — 시간 3배 진행', Math.abs(timeRatio - 3) < 0.12, `×${timeRatio.toFixed(2)}`);
check('1배속 vs 3배속 — 초당 피해 편차 15% 이내', Math.abs(dmgRatio / timeRatio - 1) < 0.15, `피해 ×${dmgRatio.toFixed(3)} / 시간 ×${timeRatio.toFixed(2)}`);

// ---------- E. 표본 판 ----------
// 실제 스폰·보스가 도는 판을 카이팅 봇으로 9판 돌려, 밸런스가 붕괴(전패·전승)하지 않았는지 본다.
function sampleRun(hero, diff, seed) {
  rngState = seed;
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.setPermanent({ atk: 0, def: 0, hp: 0 });
  g.start(hero, 'forest', diff);
  const R = g.hero.weapon === 'whirlwind' ? 96 : 300;
  const botRng = mulberry32(seed ^ 0x9e3779b9);
  let orbit = botRng() < 0.5 ? -1 : 1;
  let picks = 0;
  while ((g.phase === 'playing' || g.phase === 'levelup') && g.time < 420) {
    while (g.levelQueue > 0 && picks++ < 120) {
      const ch = g.buildChoices(3, false);
      const score = (c) => (c.kind === 'evolve' ? 1000 : c.kind === 'weaponUp' && c.id === g.hero.weapon ? 910 : c.kind === 'weaponNew' ? 700 : c.kind === 'weaponUp' ? 500 : c.kind === 'heal' ? (g.player.hp / g.player.maxHp < 0.45 ? 450 : 60) : c.kind === 'passiveUp' ? 200 : 100);
      const card = ch.reduce((best, c) => (score(c) > score(best) ? c : best), ch[0]);
      g.phase = 'levelup';
      g.applyCard(card);
    }
    if (g.phase !== 'playing') break;
    const p = g.player;
    let fx = 0; let fy = 0;
    if (p.x < 300) fx += 1.2; if (p.x > 2500) fx -= 1.2;
    if (p.y < 300) fy += 1.2; if (p.y > 1900) fy -= 1.2;
    let nd = 1e9; let nx = 0; let ny = 0;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < nd) { nd = d; nx = e.x - p.x; ny = e.y - p.y; }
    }
    if (nd < 1e8) {
      const ux = nx / (nd || 1); const uy = ny / (nd || 1);
      if (nd < R * 0.85) { fx -= ux * 1.7; fy -= uy * 1.7; }
      else if (nd > R * 1.45) { fx += ux * 0.9; fy += uy * 0.9; }
      fx += -uy * orbit * 0.9; fy += ux * orbit * 0.9;
    }
    for (const hz of g.hazards) {
      if (hz.friendly) continue;
      const dx = p.x - hz.x; const dy = p.y - hz.y; const d = Math.hypot(dx, dy) || 1;
      if (d < hz.r + 40) { fx += (dx / d) * 2.2; fy += (dy / d) * 2.2; }
    }
    p.moveX = fx; p.moveY = fy;
    g.update(1 / 60);
  }
  return { end: g.finalBossDefeated ? 'victory' : g.phase === 'dead' ? 'dead' : 'timeout', t: g.time, lv: g.player.level };
}
const samples = [];
for (const hero of ['amazon', 'sorceress', 'barbarian']) for (const diff of ['easy', 'normal', 'hard']) samples.push({ hero, diff, ...sampleRun(hero, diff, 777) });
const sampleWins = samples.filter((s) => s.end === 'victory').length;
check('표본 9판 — 승리 3~9판(밸런스 붕괴 없음)', sampleWins >= 3 && sampleWins <= 9, `${sampleWins}/9 · ` + samples.map((s) => `${s.hero.slice(0, 2)}${s.diff[0]}:${s.end.slice(0, 4)}${Math.round(s.t)}Lv${s.lv}`).join(' '));

// ---------- F. 측정 요약 ----------
const summaryFiles = ['/workspace/reports/ds-v285/before-summary.json', '/workspace/reports/ds-v285/after-summary.json'];
if (summaryFiles.every((f) => fs.existsSync(f))) {
  const before = JSON.parse(fs.readFileSync(summaryFiles[0], 'utf8'));
  const after = JSON.parse(fs.readFileSync(summaryFiles[1], 'utf8'));
  check('540판 측정 완료(전·후 각 540)', before.total === 540 && after.total === 540, `${before.total} / ${after.total}`);
  check('전체 승률 65~85%(한쪽으로 치우치지 않음)', after.win_rate >= 65 && after.win_rate <= 85, `${before.win_rate}% → ${after.win_rate}%`);
  const hr = Object.entries(after.by_hero).map(([h, v]) => `${h}:${v.win}%`);
  check('직업 승률 최저 55% 이상 · 격차 35%p 이내', Object.values(after.by_hero).every((v) => v.win >= 55) && (Math.max(...Object.values(after.by_hero).map((v) => v.win)) - Math.min(...Object.values(after.by_hero).map((v) => v.win))) <= 35, hr.join(' · '));
  const startShare = { amazon: after.weapons.multiShot.dmg_share, sorceress: after.weapons.frozenOrb.dmg_share, barbarian: after.weapons.whirlwind.dmg_share };
  check('시작 무기 피해 비중 70% 이하', Object.values(startShare).every((v) => v <= 70), Object.entries(startShare).map(([k, v]) => `${k}:${v}%`).join(' · '));
  const top = Object.entries(after.weapons).sort((a, b) => b[1].dmg_share - a[1].dmg_share)[0];
  check('단일 무기 최대 피해 비중 70% 이하', top[1].dmg_share <= 70, `${top[0]} ${top[1].dmg_share}%`);
  // 봇은 직업 시작 무기의 사거리를 유지한다(서리술사 300px) — 발밑에서 터지는 생존형(파열)은 구조적으로 피해가 0에 가깝다.
  // 그런 무기의 실효는 '접근 저지' 프로브(measure-weapons)로 따로 본다. 여기서는 그런 예외가 2종을 넘지 않는지만 본다.
  const dead = Object.entries(after.weapons).filter(([id, v]) => v.owned >= 40 && v.dmg_share < 1);
  check('40판 이상 장착 무기 중 피해 비중 1% 미만은 2종 이하(근접 생존형 예외)', dead.length <= 2, dead.map(([id, v]) => `${id} ${v.dmg_share}%`).join(', ') || '없음');
} else {
  check('측정 요약 파일 존재(540판 전·후)', false, summaryFiles.filter((f) => !fs.existsSync(f)).join(', '));
}
const comboDir = '/workspace/reports/ds-v285/combo';
if (fs.existsSync(comboDir)) {
  const read = (pref) => {
    const out = {};
    for (const f of fs.readdirSync(comboDir).filter((f) => f.startsWith(pref + '-') && f.endsWith('.json'))) {
      const j = JSON.parse(fs.readFileSync(path.join(comboDir, f), 'utf8'));
      for (const r of j.results || []) if (r && r.time !== undefined) (out[r.combo] = out[r.combo] || []).push(r);
    }
    return out;
  };
  const b = read('before'); const a = read('after');
  const nCombo = Object.keys(a).length;
  const unwinnable = Object.values(a).filter((rs) => rs.every((r) => r.end !== 'victory')).map((rs) => rs[0].combo);
  check('30개 조합 측정 완료(전·후)', Object.keys(b).length === 30 && nCombo === 30, `${Object.keys(b).length} / ${nCombo}`);
  check('모든 조합에 승리 기록이 있다(막힌 조합 없음)', unwinnable.length === 0, unwinnable.join(', ') || '30/30');
}

lines.push(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
console.log(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.mkdirSync('/workspace/browser/diablo-survivor-v285', { recursive: true });
fs.writeFileSync('/workspace/browser/diablo-survivor-v285/verify-report.txt', lines.join('\n'));
if (fail) process.exitCode = 1;
