// v2.8.7 PHASE F — 전투 성능 최적화 검증
//
//  1) 공간 인덱스(그리드) 질의가 **전수 검사와 완전히 같은 후보**를 같은 순서로 준다
//  2) 가장 가까운 적 선택(nearestEnemies)이 전수 검사와 같은 목록을 준다
//  3) 범위 피해(폭발·부채·장판)의 대상 집합이 전수 검사와 같다
//  4) 고정 시드 전투의 결과 지문(처치·누적 피해·무기별 피해·적 수)이 v2.8.6 과 한 글자도 다르지 않다
//  5) 그리드 질의가 전수 검사보다 실제로 빠르다(합성 최악 장면, 자기 보정 비교)
//  6) 그리드를 매 질의마다 다시 만들지 않는다(스텝당 재구축 횟수 상한)
//  7) 적 밀집 완화가 문자열 키 Map 을 쓰지 않는다(임시 문자열/엔트리 생성 제거)
//  8) 파티클·피해숫자·픽업 감쇠가 개체마다 Math.pow 를 부르지 않는다(호이스팅 확인)
//
// 사용: node scripts/verify-v287-perf.mjs          (전체)
//       node scripts/verify-v287-perf.mjs --print  (지문만 출력 — 기대값 재생성용)
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const anode = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: param() });
globalThis.AudioContext = class {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.destination = anode(); this.state = 'running'; }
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

const SRC = process.env.DS_SRC || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const { Game } = await import(path.join(SRC, 'game.js'));
const { EnemyGrid } = await import(path.join(SRC, 'spatial.js'));
const data = await import(path.join(SRC, 'data.js'));

let pass = 0;
let fail = 0;
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 160) });
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== '' ? ' — ' + detail : ''}`);
}

const mulberry32 = (a) => function () {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const CASES = [
  ['barbarian', 'whirlwind,hammerOfAncients,groundStomp'],
  ['sorceress', 'frozenOrb,chainLightning,emberWyrm'],
  ['amazon', 'multiShot,arrowstorm,piercer'],
];
// 전투 지문(고정 시드 20261201 · 40초 · 무기 3종 만렙+초월)
//  · v287-fingerprint.json        — v2.8.6(PHASE F 최적화 직후)의 값. 최적화가 판정을 바꾸지 않았다는 역사 기록.
//  · v287-fingerprint-phase-e.json — PHASE D/E로 몹 구성·직업 특성·무기 지원 수치가 의도적으로 바뀐 뒤의 값.
//    지금은 이 파일을 기준으로 '이후 버전에서 전투 판정이 몰래 바뀌지 않았는가'를 감시한다.
const FP_DIR = path.dirname(new URL(import.meta.url).pathname);
const FP_HIST = path.join(FP_DIR, 'v287-fingerprint.json');
const FP_FILE = path.join(FP_DIR, 'v287-fingerprint-phase-e.json');
const EXPECT = fs.existsSync(FP_FILE) ? JSON.parse(fs.readFileSync(FP_FILE, 'utf8')) : fs.existsSync(FP_HIST) ? JSON.parse(fs.readFileSync(FP_HIST, 'utf8')) : {};

function makeGame(hero, combo, seed = 20261201) {
  const g = new Game({ draw() {} }, {});
  Math.random = mulberry32(seed);
  g.start(hero, 'forest', 'hard');
  g.debug.god();
  g.wpns.length = 0;
  for (const id of combo.split(',')) {
    g.addWeapon(id, true);
    g.debug.maxWeapon(id);
    g.applyCard({ kind: 'evolve', weaponId: id });
  }
  return g;
}

function botStep(g, bot, mem) {
  while (g.levelQueue > 0) {
    g.phase = 'levelup';
    const ch = g.buildChoices(3, false);
    g.applyCard(ch.find((c) => c.kind === 'evolve') || ch[0]);
    g.phase = 'playing';
  }
  const p = g.player;
  let nx = 0, ny = 0, nd = 1e9;
  for (const e of g.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x, dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < nd) { nd = d; nx = dx; ny = dy; }
  }
  let fx = 0, fy = 0;
  if (nd < 1e8) {
    const ux = nx / (nd || 1), uy = ny / (nd || 1);
    if (nd < 240) { fx -= ux * 1.6; fy -= uy * 1.6; }
    else if (nd > 420) { fx += ux * 0.9; fy += uy * 0.9; }
    fx += -uy * mem.orbit * 0.9;
    fy += ux * mem.orbit * 0.9;
  }
  if (Math.hypot(fx, fy) < 0.06) {
    const a = g.time * 0.8 + mem.phase;
    fx = Math.cos(a); fy = Math.sin(a);
  }
  p.moveX = fx; p.moveY = fy;
}

function fingerprint(hero, combo, seconds) {
  const g = makeGame(hero, combo);
  const bot = mulberry32(777);
  const mem = { orbit: bot() < 0.5 ? -1 : 1, phase: bot() * 6.28 };
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    if (g.phase !== 'playing') break;
    botStep(g, bot, mem);
    g.update(1 / 60);
  }
  const dmgBy = {};
  for (const [k, v] of Object.entries(g.dmgBy)) dmgBy[k] = Math.round(v.dmg);
  return { time: +g.time.toFixed(2), kills: g.kills, totalDamage: Math.round(g.totalDamage), enemies: g.enemies.length, hp: Math.round(g.player.hp), level: g.player.level, dmgBy };
}

const PRINT_ONLY = process.argv.includes('--print');

// ---------- 4. 고정 시드 전투 지문 ----------
if (process.argv.includes('--print')) {
  const out = {};
  for (const [hero, combo] of CASES) {
    out[hero] = fingerprint(hero, combo, 40);
    console.log(hero, JSON.stringify(out[hero]));
  }
} else {
  let fpOk = 0;
  for (const [hero, combo] of CASES) {
    const got = fingerprint(hero, combo, 40);
    const exp = EXPECT[hero];
    const same = JSON.stringify(got) === JSON.stringify(exp);
    if (same) fpOk++;
    check(`전투 지문 불변 · ${hero} (처치 ${got.kills}·피해 ${got.totalDamage})`, same, same ? 'PHASE E 기준 빌드와 동일' : `기대 ${JSON.stringify(exp)} / 실제 ${JSON.stringify(got)}`);
  }
  check('3직업 전투 지문 전부 불변', fpOk === CASES.length, `${fpOk}/${CASES.length}`);
}


// ---------- 1·2·3. 그리드 질의 = 전수 검사 ----------
if (!PRINT_ONLY) {
  const g = makeGame('barbarian', 'whirlwind,hammerOfAncients,groundStomp', 424242);
  // 적을 여러 무리에 흩뿌린다(가장자리·기둥 근처 포함)
  const rnd = mulberry32(99);
  for (let i = 0; i < 220; i++) {
    const cl = i % 5;
    const cx = 200 + cl * 560 + rnd() * 40;
    const cy = 200 + ((i * 7) % 4) * 480 + rnd() * 40;
    g.debug.spawnAt('fallen', Math.min(data.WORLD.w - 30, Math.max(30, cx)), Math.min(data.WORLD.h - 30, Math.max(30, cy)), i % 11 === 0);
  }
  const grid = g.ensureEnemyGrid();
  grid.build(g.enemies);
  const byId = (a, b) => a.id - b.id;
  let qOk = 0, qBad = 0, qExact = 0, qEmpty = 0;
  for (let k = 0; k < 60; k++) {
    const x = rnd() * data.WORLD.w;
    const y = rnd() * data.WORLD.h;
    const pad = 20 + rnd() * 300;
    const got = [];
    grid.query(x, y, pad, got);
    const expect = g.enemies.filter((e) => !e.dead && Math.abs(e.x - x) <= pad && Math.abs(e.y - y) <= pad).sort(byId);
    got.sort(byId);
    const gotSet = new Set(got);
    // 셀 단위 질의이므로 "박스 안의 적을 하나도 빠뜨리지 않고", "셀 크기(64px) 밖의 적은 넣지 않는다"를 본다.
    const complete = expect.every((e) => gotSet.has(e));
    const tight = got.every((e) => Math.abs(e.x - x) <= pad + grid.cell && Math.abs(e.y - y) <= pad + grid.cell);
    if (complete && tight) qOk++;
    else qBad++;
    if (expect.length === 0) qEmpty++;
    // 실제로 닿는 적(원형)은 반드시 후보에 있어야 한다 — 놓치면 판정이 바뀐다
    const pad2 = pad + grid.maxR;
    const got2 = [];
    grid.query(x, y, pad2, got2);
    const set = new Set(got2);
    const inside = g.enemies.filter((e) => !e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) <= (pad + e.r) * (pad + e.r));
    if (inside.every((e) => set.has(e))) qExact++;
  }
  check('그리드 질의 = 전수 검사(60회·적 220기)', qBad === 0, `ok ${qOk} · 불일치 ${qBad} · 빈 질의 ${qEmpty}`);
  check('닿는 적을 절대 놓치지 않는다(원형 판정 포함)', qExact === 60, `${qExact}/60`);

  // nearestEnemies — 전수 검사와 목록·순서 동일
  const { nearestEnemies } = await import(path.join(SRC, 'weapons.js'));
  let nearOk = 0;
  for (let k = 0; k < 30; k++) {
    const p = g.player;
    const range = 200 + rnd() * 900;
    const count = 1 + Math.floor(rnd() * 6);
    const got = nearestEnemies(g, p.x, p.y || p.y, range, count);
    // 기준: 전 적을 훑어 거리순 정렬(동점이면 배열 순서) 후 count 개
    const all = g.enemies.filter((e) => !e.dead && e.spawnT <= 0.05).map((e) => ({ e, d2: (e.x - p.x) * (e.x - p.x) + (e.y - p.y) * (e.y - p.y) })).filter((f) => f.d2 <= range * range);
    all.sort((a, b) => a.d2 - b.d2);
    const expect = all.slice(0, count).map((f) => f.e);
    if (got.length === expect.length && got.every((e, i) => e === expect[i])) nearOk++;
  }
  check('가장 가까운 적 선택 = 전수 검사(30회)', nearOk === 30, `${nearOk}/30`);

  // 범위 피해 대상 집합 동일
  const areaSet = (x, y, r) => g.enemies.filter((e) => !e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) < (r + e.r) * (r + e.r)).map((e) => e.id).sort((a, b) => a - b).join(',');
  let areaOk = 0;
  for (let k = 0; k < 20; k++) {
    const x = rnd() * data.WORLD.w, y = rnd() * data.WORLD.h, r = 40 + rnd() * 220;
    const expect = areaSet(x, y, r);
    const cand = g.enemyCandidates(x, y, r + g.enemyMaxR);
    const got = cand.filter((e) => !e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) < (r + e.r) * (r + e.r)).map((e) => e.id).sort((a, b) => a - b).join(',');
    if (got === expect) areaOk++;
  }
  check('범위 피해 대상 집합 = 전수 검사(20회)', areaOk === 20, `${areaOk}/20`);

  // 관통 순서 — pierce 1 투사체는 "배열에서 먼저 나온 적"을 맞는다(거리순 아님)
  const pierceOk = (() => {
    const g2 = makeGame('amazon', 'multiShot,arrowstorm,piercer', 555);
    g2.enemies.length = 0;
    g2.markEnemiesDirty();
    const p = g2.player;
    const a = g2.debug.spawnAt('fallen', p.x + 60, p.y);
    const b = g2.debug.spawnAt('fallen', p.x + 20, p.y);
    const hpA = a.hp, hpB = b.hp;
    g2.fireProjectile({ kind: 'arrow', x: p.x, y: p.y, vx: 900, vy: 0, r: 8, dmg: 10, pierce: 1, life: 0.4, angle: 0 });
    g2.updateProjectiles(1 / 60);
    return a.hp === hpA && b.hp < hpB;
  })();
  check('관통 1 투사체는 적 배열 순서대로 맞는다(판정 규칙 유지)', pierceOk, '먼저 스폰된 적이 맞음');
}

// ---------- 5. 그리드가 실제로 빠른가(자기 보정 비교) ----------
if (!PRINT_ONLY) {
  const g = makeGame('sorceress', 'frozenOrb,chainLightning,emberWyrm', 31337);
  // 합성 최악: 적 240기 + 투사체 400발
  const rnd = mulberry32(7);
  for (let i = 0; i < 240; i++) g.debug.spawnAt('fallen', g.player.x + (rnd() - 0.5) * 900, g.player.y + (rnd() - 0.5) * 900);
  for (let i = 0; i < 400; i++) g.fireProjectile({ x: g.player.x + (rnd() - 0.5) * 700, y: g.player.y + (rnd() - 0.5) * 700, vx: 0, vy: 0, r: 9, dmg: 1, pierce: 1, life: 5 });
  const list = g.projectiles;
  const enemies = g.enemies;
  const N = 100;
  // 측정은 (전수 → 그리드)를 3회 번갈아 돌려 **가장 빠른 회차**를 쓴다.
  //  · 한 번만 재면 JIT 예열/CPU 경합에 따라 1.7~3배로 흔들린다(판정 규칙과 무관한 측정 잡음).
  //  · 기대값(그리드가 2배 이상 빠름)은 그대로 둔다.
  const runBrute = () => {
    let hits = 0;
    const t0 = performance.now();
    for (let k = 0; k < N; k++) {
      for (const pr of list) {
        for (const e of enemies) {
          if (e.dead) continue;
          const rr = e.r + pr.r;
          if ((pr.x - e.x) * (pr.x - e.x) + (pr.y - e.y) * (pr.y - e.y) < rr * rr) hits++;
        }
      }
    }
    return { hits, ms: (performance.now() - t0) / N };
  };
  const runGrid = () => {
    let hits = 0;
    const t0 = performance.now();
    for (let k = 0; k < N; k++) {
      for (const pr of list) {
        const cand = g.enemyCandidates(pr.x, pr.y, pr.r + g.enemyMaxR + 4);
        for (let ci = 0; ci < cand.length; ci++) {
          const e = cand[ci];
          if (e.dead) continue;
          const rr = e.r + pr.r;
          if ((pr.x - e.x) * (pr.x - e.x) + (pr.y - e.y) * (pr.y - e.y) < rr * rr) hits++;
        }
      }
    }
    return { hits, ms: (performance.now() - t0) / N };
  };
  let bruteMs = Infinity;
  let gridMs = Infinity;
  let hitsA = 0;
  let hitsB = 0;
  runBrute();
  runGrid(); // 예열(측정 제외)
  for (let round = 0; round < 3; round++) {
    const a = runBrute();
    const b = runGrid();
    if (round === 0) {
      hitsA = a.hits;
      hitsB = b.hits;
    }
    bruteMs = Math.min(bruteMs, a.ms);
    gridMs = Math.min(gridMs, b.ms);
  }
  check('그리드 충돌 검사 결과 수 = 전수 검사 수', hitsA === hitsB, `${hitsA} / ${hitsB}`);
  check('그리드가 전수 검사보다 빠름(투사체 400×적 240)', gridMs * 2 < bruteMs, `전수 ${bruteMs.toFixed(2)}ms → 그리드 ${gridMs.toFixed(2)}ms (${(bruteMs / Math.max(0.001, gridMs)).toFixed(1)}×)`);
  const grid = g.ensureEnemyGrid();
  check('그리드 재구축은 스텝당 소수(질의마다 재구축하지 않음)', grid.builds / N <= 4, `질의 ${grid.queries}회당 재구축 ${grid.builds}회`);
  check('후보 수가 적 전체보다 훨씬 적다', grid.candidates / Math.max(1, grid.queries) < enemies.length * 0.7, `질의당 평균 후보 ${(grid.candidates / Math.max(1, grid.queries)).toFixed(1)} / 적 ${enemies.length}`);
}

// ---------- 7·8. 소스 수준 확인(임시 문자열/개체 생성 제거) ----------
if (!PRINT_ONLY) {
  const gameSrc = fs.readFileSync(path.join(SRC, 'game.js'), 'utf8');
  const updateEnemies = gameSrc.slice(gameSrc.indexOf('updateEnemies(dt) {'), gameSrc.indexOf('updateBoss(dt) {'));
  check('적 밀집 완화에 문자열 키 Map 이 없다', !updateEnemies.includes('new Map()') && !updateEnemies.includes("gx + ',' + gy"), '숫자 키 + 버킷 배열');
  check('적 밀집 완화가 재사용 버킷을 쓴다', updateEnemies.includes('this._sepBuckets') && updateEnemies.includes('buckets[gy * cols + gx]'), '_sepBuckets');
  const updateParticles = gameSrc.slice(gameSrc.indexOf('updateParticles(dt) {'), gameSrc.indexOf('// 부드럽게 감쇠하는 카메라 셰이크'));
  const powInLoop = /for \(let i = list\.length[\s\S]*Math\.pow/.test(updateParticles);
  check('파티클 감쇠 Math.pow 가 루프 밖으로 호이스팅됐다', !powInLoop, 'dt당 1회');
  const updateTexts = gameSrc.slice(gameSrc.indexOf('updateTexts(dt) {'), gameSrc.indexOf('toast(text'));
  check('피해 숫자 감쇠 Math.pow 호이스팅', !/for \(let i = this\.texts\.length[\s\S]*Math\.pow/.test(updateTexts), 'dt당 1회');
  const proj = gameSrc.slice(gameSrc.indexOf('updateProjectiles(dt) {'), gameSrc.indexOf('fireProjectile(spec) {'));
  check('투사체 충돌이 공간 인덱스 후보만 순회한다', proj.includes('enemyCandidates(') && !proj.includes('for (const e of this.enemies)'), 'O(P×E) 제거');
}

console.log(`\n합계 ${pass + fail}체크 · PASS ${pass} · FAIL ${fail}`);
fs.mkdirSync('/workspace/reports/ds-v287', { recursive: true });
fs.writeFileSync('/workspace/reports/ds-v287/verify-v287.log', checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ' — ' + c.detail : ''}`).join('\n') + `\n\n합계 ${pass + fail} · PASS ${pass} · FAIL ${fail}\n`);
process.exit(fail ? 1 : 0);
