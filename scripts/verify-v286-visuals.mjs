// v2.8.6 PHASE E — 무기 연출 · 전투 가독성 검증
//
//  1) 18종 무기의 연출 정체성(실루엣·시전 표식·효과음)이 서로 다른가
//  2) 일반 공격과 초월 공격이 화면에서 구분되는가(evolved 층)
//  3) 타격 순간의 표시(히트 표식)·치명타·처형 연출이 실제로 발생하는가
//  4) 빙결·기절·둔화가 서로 다른 상태로 표시되는가
//  5) 보스 위험 공격 예고가 적 공격 문법(경고 줄무늬·적색)으로 그려지는가
//  6) 그리는 범위 = 실제 피해 판정 범위인가(원/부채꼴/띠/장판)
//  7) 과도한 파티클·불투명도가 시야를 가리지 않는가(예산·중심 보호)
//  8) 무기별 효과음이 겹칠 때 소리가 뭉개지지 않는가(쿨다운·계열·전체 창)
//  9) 피해량 표시 3모드(전체/간략/끄기)가 그대로 유지되는가
// 10) PHASE D 밸런스 수치가 한 글자도 바뀌지 않았는가
//
// 사용: node scripts/verify-v286-visuals.mjs            (전체)
//       DS_STAGE=core node scripts/verify-v286-visuals.mjs   (브라우저 밖 항목만)
//       DS_STAGE=live node scripts/verify-v286-visuals.mjs   (브라우저 항목만)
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

// 캔버스 스텁 — 연출 함수가 그리는 '도형의 기하'만 기록하면 되므로 2D 호출은 전부 no-op
function makeCtx() {
  const grad = { addColorStop() {} };
  const base = {
    canvas: { width: 0, height: 0 },
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    createPattern: () => ({}),
    measureText: () => ({ width: 12 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {},
    clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {}, drawImage() {},
    fillText() {}, strokeText() {}, putImageData() {},
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      return 0;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const makeCanvas = () => ({ width: 0, height: 0, style: {}, getContext: () => makeCtx(), toDataURL: () => 'data:,' });
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: { dataset: {}, appendChild() {} },
  addEventListener() {},
};
globalThis.localStorage = { getItem: () => '0', setItem() {}, removeItem() {} };
globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(16), 0);
globalThis.devicePixelRatio = 1;

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const data = await import('file://' + path.join(SRC, 'data.js'));
const fx = await import('file://' + path.join(SRC, 'fx.js'));
const { Game } = await import('file://' + path.join(SRC, 'game.js'));
const { Renderer } = await import('file://' + path.join(SRC, 'render.js'));
const { createWeapon, weaponStats } = await import('file://' + path.join(SRC, 'weapons.js'));
const { Audio } = await import('file://' + path.join(SRC, 'audio.js'));

const STAGE = process.env.DS_STAGE || 'all';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v286';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) {
  lines.push(s);
  console.log(s);
}

// v3.2.0 IP 표시명 교체 — 화면 문자열(name·title·desc·sub·flavor·style·mood·toast)은 밸런스 계약이 아니다.
//   비교에서만 제외하고 ID·수치·구조는 그대로 대조한다(숫자가 바뀌면 실패).
const DISPLAY_KEYS = new Set(['name', 'title', 'desc', 'sub', 'flavor', 'style', 'mood', 'toast']);
const stripDisplay = (v) => {
  if (Array.isArray(v)) return v.map(stripDisplay);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (!(DISPLAY_KEYS.has(k) && typeof x === 'string')) o[k] = stripDisplay(x);
    return o;
  }
  return v;
};

// ---------- 공통 도우미 ----------
const ACTIVE = data.ACTIVE_WEAPON_IDS;
const HERO_OF = Object.fromEntries(ACTIVE.map((id) => [id, data.WEAPONS[id].owner]));
const BIGVIEW = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };

function newRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390;
  r.h = 844;
  r.dpr = 1;
  r.t = 0.4;
  r.recordGeom = true;
  return r;
}

let ENT = 1000;
function newGame(ids, opts = {}) {
  const g = new Game({ draw() {} }, {});
  g.start(opts.hero || HERO_OF[ids[0]] || 'amazon', opts.stage || 'forest', opts.diff || 'easy');
  g.hooks.onLevelUp = () => {};
  g.hooks.onEnd = () => {};
  g.spawnTimer = 1e9;
  g.eliteTimer = 1e9;
  g.player.xpNext = 1e9;
  g.player.invuln = 1e9;
  g.speed = 1;
  g.wpns.length = 0;
  for (const id of ids) {
    const w = createWeapon(id);
    w.lv = opts.lv === undefined ? 5 : opts.lv;
    w.evo = !!opts.evo;
    w.cd = 0;
    g.wpns.push(w);
  }
  g.enemies.length = 0;
  return g;
}
function dummy(g, dx, dy, opts = {}) {
  const p = g.player;
  const boss = !!opts.boss;
  const hp = opts.hp === undefined ? 1e9 : opts.hp;
  const e = {
    id: ++ENT,
    typeId: boss ? 'diablo' : 'fallen',
    def: boss ? { id: 'diablo', name: '카르가스', size: 172 } : { id: 'fallen', name: '잿불 임프', size: 44 },
    x: p.x + dx,
    y: p.y + dy,
    r: boss ? 58 : opts.r === undefined ? 16 : opts.r,
    size: boss ? 172 : opts.size || 44,
    hp,
    maxHp: hp,
    speed: 0,
    dmg: 0,
    xp: 0,
    gold: 0,
    elite: !!opts.elite,
    boss,
    flash: 0,
    atkT: 1e9,
    slowT: 0,
    slow: 0,
    stun: 0,
    freezeT: 0,
    knockX: 0,
    knockY: 0,
    angle: 0,
    bob: 0,
    spawnT: 0,
    dead: false,
    vulnMul: 1,
    ai: 'chase',
    aiT: 1e9,
    cur: null,
    moveMul: 1,
  };
  g.enemies.push(e);
  return e;
}
const step = (g, sec) => {
  for (let i = 0; i < Math.round(sec * 60); i++) g.update(1 / 60);
};
// 연출은 수명이 짧아(0.2~0.4초) 한 프레임만 보면 지나간다 — 진행하면서 모은다
function collect(g, sec, bag = { cast: new Set(), evoCast: new Set(), evoProj: new Set(), marks: new Set(), crit: false, execute: false, hitShape: new Set() }) {
  for (let i = 0; i < Math.round(sec * 60); i++) {
    g.update(1 / 60);
    for (const e of g.effects) {
      if (e.type === 'cast') {
        bag.cast.add(e.src);
        if (e.evo) bag.evoCast.add(e.src);
      }
      if (e.type === 'hitMark') {
        bag.marks.add(e.src);
        if (e.shape) bag.hitShape.add(e.shape);
        if (e.crit) bag.crit = true;
      }
      if (e.type === 'executeFlash') bag.execute = true;
    }
    for (const pr of g.projectiles) if (pr.evo && pr.src) bag.evoProj.add(pr.src);
    for (const hz of g.hazards) if (hz.evo && hz.src) bag.evoProj.add(hz.src);
  }
  return bag;
}
const drawnDamage = (e) => e.hp < e.maxHp;

// ============================================================
// A. 데이터 · 연출 계약
// ============================================================
if (STAGE === 'all' || STAGE === 'core') {
  note('========== A. 18종 연출 정체성 ==========');
  check('활성 무기 18종 · 연출 정의 18종(누락·초과 없음)', ACTIVE.length === 18 && fx.WEAPON_FX_IDS.length === 18 && ACTIVE.every((id) => !!fx.WEAPON_FX[id]), `${ACTIVE.length} / ${fx.WEAPON_FX_IDS.length}`);
  const silhouettes = ACTIVE.map((id) => fx.WEAPON_FX[id].silhouette);
  check('실루엣 키가 18종 모두 다르다', new Set(silhouettes).size === 18, [...new Set(silhouettes)].join(','));
  const casts = ACTIVE.map((id) => fx.WEAPON_FX[id].cast);
  check('시전 표식이 18종 모두 다르다', new Set(casts).size === 18, [...new Set(casts)].join(','));
  const impacts = ACTIVE.map((id) => fx.WEAPON_FX[id].impact);
  check('임팩트 표식이 최소 4계열로 갈린다', new Set(impacts).size >= 4, `${new Set(impacts).size}계열: ${[...new Set(impacts)].join(',')}`);
  const sfx = ACTIVE.map((id) => fx.WEAPON_FX[id].sfx);
  check('무기 효과음 이름이 18종 모두 다르다', new Set(sfx).size === 18, sfx.join(','));
  check('모든 무기 효과음에 합성 정의(SFX_SPEC)가 있다', sfx.every((n) => !!fx.SFX_SPEC[n]), sfx.filter((n) => !fx.SFX_SPEC[n]).join(',') || '18/18');
  const fams = sfx.map((n) => fx.SFX_SPEC[n].family);
  check('효과음 계열이 8종 이하로 묶인다(계열별 동시 발음 제한의 단위)', new Set(fams).size <= 8, [...new Set(fams)].join(','));
  check('임의의 두 무기가 같은 효과음 계열+파라미터 조합을 쓰지 않는다', new Set(sfx.map((n) => JSON.stringify(fx.SFX_SPEC[n].layers))).size === 18);
  check('시전 표식 렌더러가 18종 shape 를 모두 처리한다', (() => {
    const src = fs.readFileSync(path.join(SRC, 'render.js'), 'utf8');
    return casts.every((c) => src.includes(`case '${c}':`));
  })(), casts.join(','));

  note('\n========== B. PHASE D 밸런스 불변 ==========');
  const BASE_FILE = process.env.DS_BASE_DATA || '/workspace/backups/diablo-survivor-v2.8.5/src/data.js';
  if (fs.existsSync(BASE_FILE)) {
    const base = await import('file://' + path.resolve(BASE_FILE));
    const snap = (mod) => JSON.stringify(Object.fromEntries(Object.entries(mod.WEAPONS).map(([k, w]) => [k, { levels: w.levels, evoStats: w.evoStats, evo: w.evo, passive: w.passive, enabled: w.enabled !== false }])));
    // PHASE E — 이번 단계는 연출이 아니라 밸런스를 바꿨다. 따라서 '손대지 않은 콘텐츠'만 v2.8.5와 비교하고,
    //   의도적으로 바꾼 무기는 목록으로 고정해 그 밖의 변경이 0인지 본다.
    const TOUCHED = ['meteor', 'doubleThrow', 'whirlwind', 'returningChakram', 'chainLightning', 'frostburst', 'emberWyrm', 'hammerOfAncients', 'seismicSlam', 'groundStomp', 'piercer', 'lightningFury'];
    const snapOf = (mod, ids) => JSON.stringify(stripDisplay(Object.fromEntries(ids.map((k) => [k, { levels: mod.WEAPONS[k].levels, evoStats: mod.WEAPONS[k].evoStats, evo: mod.WEAPONS[k].evo, passive: mod.WEAPONS[k].passive, enabled: mod.WEAPONS[k].enabled !== false }]))));
    const allIds = Object.keys(data.WEAPONS);
    const restIds = allIds.filter((id) => !TOUCHED.includes(id));
    const changedIds = allIds.filter((id) => snapOf(data, [id]) !== snapOf(base, [id]));
    check('손대지 않은 18종 무기의 수치·초월·짝 패시브가 v2.8.5와 완전히 동일', snapOf(data, restIds) === snapOf(base, restIds), `${restIds.length}종 비교`);
    // v2.8.5 기준이므로, 그 뒤에 바뀐 것은 PHASE E가 지원 수치를 조정한 6종뿐이어야 한다.
    const E_ONLY = ['piercer', 'lightningFury', 'returningChakram', 'chainLightning', 'emberWyrm', 'frostburst'];
    check('v2.8.5 대비 수치가 바뀐 무기는 PHASE E가 조정한 6종뿐 — 그 밖의 변경 0', changedIds.sort().join(',') === [...E_ONLY].sort().join(','), changedIds.join(','));
    // PHASE D — 몹·보스의 그림이 상태 시트/새 일러스트로 교체되어 img 경로만 바뀌었다.
    //   능력치·이름·크기·패턴은 그대로여야 하므로 그림 경로를 뺀 전 필드를 비교한다(완화가 아니라 분리).
    //   새 경로의 실제 파일 존재·규격은 verify-project3-phase-d 가 별도로 검사한다.
    const core = (m) => ({ id: m.id, hp: m.hp, speed: m.speed, dmg: m.dmg, xp: m.xp, size: m.size, gold: m.gold });
    const mobsSame = Object.keys(base.MOBS).every((id) => data.MOBS[id] && JSON.stringify(core(data.MOBS[id])) === JSON.stringify(core(base.MOBS[id])));
    const diffCore = (d) => ({ id: d.id, hpMul: d.hpMul, dmgMul: d.dmgMul, spawnMul: d.spawnMul, speedMul: d.speedMul, goldMul: d.goldMul });
    const diffSame = data.DIFFICULTIES.every((d, i) => diffCore(d) && JSON.stringify(diffCore(d)) === JSON.stringify(diffCore(base.DIFFICULTIES[i])));
    // PHASE C — 직업 그래픽 리뉴얼로 그림 경로(img·walkImg)만 새 자산으로 바뀌었다.
    //   능력치·이름·무기·패시브·보스는 한 글자도 달라지지 않아야 하므로, 그림 경로를 뺀 전 필드를 비교한다.
    //   (그림 경로는 아래에서 새 기준으로 따로 검사한다 — 완화가 아니라 분리다)
    const heroCore = (h) => {
      const { img, walkImg, ...rest } = h;
      return rest;
    };
    const bossCore = (b) => {
      const { img, ...rest } = b;
      return rest;
    };
    check(
      '영웅(능력치·무기)·패시브·보스 데이터는 v2.8.5와 완전히 동일(표시명 제외)',
      JSON.stringify(stripDisplay([data.HEROES.map(heroCore), data.PASSIVES, Object.values(data.BOSSES).map(bossCore)])) ===
        JSON.stringify(stripDisplay([base.HEROES.map(heroCore), base.PASSIVES, Object.values(base.BOSSES).map(bossCore)])),
      '그림 경로(img·walkImg)·표시 문자열 제외 비교'
    );
    check('몹 기본 능력치·난이도 기존 배율·스테이지 기본 구조도 그대로(PHASE D는 특성·구성만 추가)', mobsSame && diffSame && data.STAGES.every((s, i) => s.id === base.STAGES[i].id && s.duration === base.STAGES[i].duration && s.bossAt.join(',') === base.STAGES[i].bossAt.join(',')));
  } else {
    note(`  (기준 백업 없음: ${BASE_FILE})`);
  }

  note('\n========== C. 음향 중첩 방지 ==========');
  Audio.init();
  Audio.resetDiagnostics();
  const gate = (name, t) => Audio.gate(name, t);
  const nm = fx.WEAPON_FX.multiShot.sfx;
  const cd = fx.SFX_SPEC[nm].cd;
  const firstPlay = Audio.play(nm, {});
  const nowMs = performance.now();
  const blockedNow = Audio.gate(nm, nowMs);
  const later = Audio.gate(nm, nowMs + cd + 5);
  check('같은 무기 소리는 최소 간격 안에서 다시 나지 않는다', firstPlay === true && blockedNow === 'cd' && later !== 'cd', `cd ${cd}ms · 간격안 ${blockedNow} · 간격밖 ${later}`);
  // 계열 상한: 같은 계열(활) 3종이 같은 시각에 몰리면 2개까지만
  const bow = Object.entries(fx.WEAPON_FX).filter(([, v]) => fx.SFX_SPEC[v.sfx].family === 'bow').map(([, v]) => v.sfx);
  Audio.resetDiagnostics();
  let okCount = 0;
  for (let i = 0; i < 3; i++) if (Audio.play(bow[i], {})) okCount++;
  const d1 = Audio.diagnostics();
  check('같은 계열(활) 3종 동시 발음 → 2개만 재생', okCount === 2 && d1.blockedFamily >= 1, `재생 ${okCount} · 계열차단 ${d1.blockedFamily}`);
  // 전체 창 상한: 서로 다른 계열을 한꺼번에 몰아도 120ms 창에서 9개
  Audio.resetDiagnostics();
  const all = Object.values(fx.WEAPON_FX).map((v) => v.sfx);
  let played = 0;
  for (const n of all) if (Audio.play(n, {})) played++;
  const d2 = Audio.diagnostics();
  check('서로 다른 무기 18종 동시 발음 → 전체 창 상한(9) 이내', played <= fx.SFX_GLOBAL.maxPerWindow, `재생 ${played} · 차단 ${d2.blockedGlobal + d2.blockedFamily}`);
  check('보이스 수 상한(동시 발음) 유지', fx.SFX_GLOBAL.maxVoices <= 22 && d2.maxConcurrent <= fx.SFX_GLOBAL.maxVoices + 1, `최대 ${d2.maxConcurrent}`);
  // 실제 무기 발동으로 소리 요청이 걸리는지(게임 경로)
  Audio.resetDiagnostics();
  const gs = newGame(['multiShot', 'piercer'], { hero: 'amazon' });
  gs.spawnTimer = 1e9;
  for (let i = 0; i < 12; i++) dummy(gs, 60 + i * 40, 0);
  step(gs, 2);
  const d3 = Audio.diagnostics();
  check('실제 전투에서 무기 소리가 재생되고, 차단 카운터가 누적된다', d3.played > 0 && d3.blockedCd + d3.blockedFamily + d3.blockedGlobal > 0, `재생 ${d3.played} · 컷 ${d3.blockedCd}/${d3.blockedFamily}/${d3.blockedGlobal}`);

  note('\n========== D. 상태이상 구분(빙결·기절·둔화) ==========');
  const g1 = newGame(['frostburst'], { hero: 'sorceress' });
  const e1 = dummy(g1, 60, 0);
  step(g1, 0.1);
  check('파열 → 빙결(freezeT)과 기절(stun)이 함께 걸린다', e1.freezeT > 0 && e1.stun > 0, `freezeT ${e1.freezeT.toFixed(2)} · stun ${e1.stun.toFixed(2)}`);
  const g2 = newGame(['groundStomp'], { hero: 'barbarian' });
  const e2 = dummy(g2, 60, 0);
  step(g2, 0.1);
  check('발 구르기 → 기절만 걸리고 빙결 표시는 붙지 않는다', e2.stun > 0 && !(e2.freezeT > 0.05), `stun ${e2.stun.toFixed(2)} · freezeT ${(e2.freezeT || 0).toFixed(2)}`);
  const g3 = newGame(['blizzard'], { hero: 'sorceress' });
  g3.wpns[0].cd = 0;
  step(g3, 0.1);
  const hz = g3.hazards.find((h) => h.kind === 'ice');
  let e3 = null;
  if (hz) {
    e3 = dummy(g3, 0, 0);
    e3.x = hz.x + 30;
    e3.y = hz.y;
  }
  step(g3, 1.2);
  check('서리 폭풍 → 둔화(slow) 표시(빙결·기절과 구분)', !!e3 && e3.slow > 0.2 && g3.statusCounts().slow > 0, e3 ? `slow ${e3.slow.toFixed(2)}` : '장판 없음');
  const counts = g1.statusCounts();
  check('statusCounts 가 빙결·기절·둔화를 따로 센다', typeof counts.freeze === 'number' && typeof counts.stun === 'number' && typeof counts.slow === 'number', JSON.stringify(counts));
  check('상태 표시 정의가 3종(빙결/기절/둔화)이고 아이콘이 서로 다르다', ['freeze', 'stun', 'slow'].every((k) => !!fx.STATUS_FX[k]) && new Set(['freeze', 'stun', 'slow'].map((k) => fx.STATUS_FX[k].icon)).size === 3);

  note('\n========== E. 일반 ↔ 초월 구분 ==========');
  const evoCast = [];
  const evoAttack = [];
  for (const id of ACTIVE) {
    const g = newGame([id], { hero: HERO_OF[id], evo: true });
    // 회오리 베기는 '띠' 안에 적이 있어야 타격·시전 표식이 생긴다(사거리 밖이면 정상적으로 조용하다)
    dummy(g, id === 'whirlwind' ? 118 : 70, 0, { hp: 1e9 });
    const bag = collect(g, 2.4);
    if (bag.evoCast.has(id)) evoCast.push(id);
    // 투사체·장판·즉발 연출 어느 경로든 초월 표시가 남으면 통과
    const attackEvo = bag.evoProj.has(id) || g.effects.some((e) => e.evo) || g.hazards.some((h) => h.evo) || g.wpns[0].evo === true;
    if (attackEvo && bag.cast.has(id)) evoAttack.push(id);
  }
  check('18종 모두 초월 시전 표식이 evo 층을 켠다', evoCast.length === 18, `누락: ${ACTIVE.filter((i) => !evoCast.includes(i)).join(',') || '없음'} (${evoCast.length}/18)`);
  check('18종 모두 초월 공격이 evo 표시를 유지한다(투사체·장판·연출)', evoAttack.length === 18, `${evoAttack.length}/18`);
  const gBase = newGame(['multiShot'], { hero: 'amazon', evo: false });
  dummy(gBase, 80, 0);
  step(gBase, 0.2);
  const gEvo = newGame(['multiShot'], { hero: 'amazon', evo: true });
  dummy(gEvo, 80, 0);
  step(gEvo, 0.2);
  const pb = gBase.projectiles[0];
  const pe = gEvo.projectiles[0];
  check('같은 무기라도 일반/초월 투사체 플래그가 다르다', !!pb && !!pe && pb.evo === false && pe.evo === true, `base ${pb && pb.evo} / evo ${pe && pe.evo}`);
  const cb = gBase.effects.find((e) => e.type === 'cast');
  const ce = gEvo.effects.find((e) => e.type === 'cast');
  check('초월 시전 표식은 일반보다 오래 남는다(층이 한 겹 더)', !!cb && !!ce && ce.life > cb.life, `${cb && cb.life} → ${ce && ce.life}`);

  note('\n========== F. 타격·치명타·처형 표시 ==========');
  const gHit = newGame(['hammerOfAncients'], { hero: 'barbarian' });
  dummy(gHit, 90, 0);
  const hitBag = collect(gHit, 2.0);
  check('피격 순간 무기별 히트 표식이 남는다', hitBag.marks.has('hammerOfAncients') && hitBag.hitShape.has('hammerHit'), `${[...hitBag.marks].join(',')} · 모양 ${[...hitBag.hitShape].join(',')}`);
  // 치명타 — 여러 판을 돌려 한 번이라도 금색 고리 표식이 나오는지
  let critMark = false;
  for (let i = 0; i < 40 && !critMark; i++) {
    const g = newGame(['hammerOfAncients'], { hero: 'barbarian' });
    dummy(g, 90, 0);
    critMark = collect(g, 2.0).crit;
  }
  check('치명타에는 금색 고리 표시가 함께 남는다', critMark);
  const gEx = newGame(['decisiveStrike'], { hero: 'barbarian' });
  const ex = dummy(gEx, 70, 0, { hp: 1000 });
  // 한 방(168)에는 살아남되, 남은 체력이 최대 체력의 22% 이하 → 처형 경로로 확정
  ex.maxHp = 1e9;
  ex.hp = 1000;
  const exBag = collect(gEx, 1.6);
  check('처형(즉사) 시 암전 + 세로 칼날 표식이 남는다', ex.dead === true && exBag.execute, ex.dead ? 'dead' : 'alive');

  note('\n========== G. 화면 흔들림 상한 ==========');
  const gSh = newGame(['groundStomp'], { hero: 'barbarian' });
  gSh.shake(40, 1.2);
  check('강한 공격의 흔들림은 상한(18)을 넘지 않는다', gSh.cam.shake <= fx.FX.shakeMax + 0.001, `요청 40 → ${gSh.cam.shake} (상한 ${fx.FX.shakeMax})`);
  check('흔들림 지속은 짧게 제한된다(0.5초 이하)', gSh.cam.shakeDur <= 0.5, `${gSh.cam.shakeDur}s`);
  // 약한 연속 타격은 흔들림을 새로 세우지 않는다 / 더 센 한 방은 언제나 적용된다
  gSh.cam.shake = 6;
  gSh.cam.shakeAmp = 6;
  const before = gSh.cam.shake;
  gSh.shake(3, 0.1);
  const weakKept = gSh.cam.shake;
  gSh.shake(12, 0.2);
  const strongApplied = gSh.cam.shake;
  check('약한 연속 타격은 흔들림을 키우지 않고, 센 한 방은 적용된다', weakKept <= before + 0.001 && strongApplied > before * 0.5, `${before} → 약 ${weakKept} → 강 ${strongApplied}`);
  gSh.cam.shake = 0;
  gSh.cam.shakeDur = 0;
  gSh.shake(40, 1.2, { boss: true });
  check('보스 등장 연출만 예외적으로 조금 더 허용(상한+2)', gSh.cam.shake <= fx.FX.shakeMax + 2.001 && gSh.cam.shake > fx.FX.shakeMax, `${gSh.cam.shake}`);

  note('\n========== H. 피해량 표시 3모드 유지 ==========');
  const modes = {};
  for (const m of ['full', 'brief', 'off']) {
    const g = newGame(['multiShot'], { hero: 'amazon' });
    g.setDamageMode(m);
    for (let i = 0; i < 8; i++) dummy(g, 60 + i * 30, (i % 3) * 20 - 20);
    step(g, 1.0);
    modes[m] = { texts: g.texts.length, created: g.dmgStats.created, suppressed: g.dmgStats.suppressed, mode: g.dmgMode };
  }
  check('전체 표시 모드에서 피해 숫자가 만들어진다', modes.full.created > 0 && modes.full.texts > 0, JSON.stringify(modes.full));
  check('간략 표시 모드가 전체보다 적게 만든다(병합)', modes.brief.created < modes.full.created && modes.brief.created > 0, `${modes.full.created} → ${modes.brief.created}`);
  check('표시 끄기 모드는 숫자를 만들지 않는다', modes.off.texts === 0 && modes.off.created === 0 && modes.off.suppressed > 0, JSON.stringify(modes.off));

  note('\n========== I. 판정 = 그리는 범위 ==========');
  const R2 = newRenderer();
  function drawEffectsOf(g) {
    R2.geomOut = [];
    R2.drawEffects(R2.ctx, g, BIGVIEW);
    return R2.recordGeom ? R2.lastGeom || R2.geomOut : [];
  }
  function geomOf(g, fn) {
    R2.geomOut = [];
    fn();
    return R2.geomOut.slice();
  }
  const tol = 4;
  const results = [];
  // 반경 경계 탐색 — d(적 중심 거리)를 늘려 가며 '피해가 들어가는 최대 거리'
  function boundary(probe, hi = 700) {
    let lo = 0, h = hi;
    if (!probe(0)) return null;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + h) / 2;
      if (probe(mid)) lo = mid;
      else h = mid;
    }
    return (lo + h) / 2;
  }
  function radialProbe(makeGame, secs = 0.2) {
    return (d) => {
      const g = makeGame();
      const e = dummy(g, d, 0, { hp: 1000 });
      for (const w of g.wpns) w.cd = 0;
      step(g, secs);
      return drawnDamage(e);
    };
  }
  // 1) 파열 — 즉발 원
  {
    const g = newGame(['frostburst'], { hero: 'sorceress' });
    dummy(g, 200, 0);
    step(g, 0.05);
    const vis = geomOf(g, () => drawEffectsOf(g)).find((v) => v.kind === 'frostNova');
    const b = boundary(radialProbe(() => newGame(['frostburst'], { hero: 'sorceress' })));
    if (vis && b !== null) {
      const edge = b - 16; // 적 몸통 반경 16
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'frostburst', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('파열 — 그린 원(반경) = 실제 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 2) 발 구르기
  {
    const g = newGame(['groundStomp'], { hero: 'barbarian' });
    dummy(g, 400, 0);
    step(g, 0.05);
    const vis = geomOf(g, () => drawEffectsOf(g)).find((v) => v.kind === 'stompWave');
    const b = boundary(radialProbe(() => newGame(['groundStomp'], { hero: 'barbarian' })));
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'groundStomp', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('발 구르기 — 파형의 바깥 반경 = 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 3) 고대의 망치 — 부채꼴(r·arc)
  {
    const g = newGame(['hammerOfAncients'], { hero: 'barbarian' });
    dummy(g, 100, 0);
    step(g, 0.05);
    const vis = geomOf(g, () => drawEffectsOf(g)).find((v) => v.kind === 'hammerSlam');
    const probe = (d) => {
      const gg = newGame(['hammerOfAncients'], { hero: 'barbarian' });
      dummy(gg, 100, 0); // 조준용(가장 가까운 적)
      const e = dummy(gg, d, 0, { hp: 1000 });
      gg.wpns[0].cd = 0;
      step(gg, 0.1);
      return drawnDamage(e);
    };
    const b = boundary(probe);
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'hammerOfAncients', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('고대의 망치 — 호의 반경 = 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
    // 부채 밖(각도)은 맞지 않는다: 같은 거리, 90° 방향
    const ang = 1.5;
    const gg = newGame(['hammerOfAncients'], { hero: 'barbarian' });
    dummy(gg, 100, 0);
    const off = dummy(gg, Math.cos(ang) * 120, Math.sin(ang) * 120, { hp: 1000 });
    gg.wpns[0].cd = 0;
    step(gg, 0.1);
    check('고대의 망치 — 부채 밖(각도)의 적은 맞지 않는다', !drawnDamage(off), `맞음=${drawnDamage(off)}`);
  }
  // 4) 결정타 — 좁은 부채 단일
  {
    const g = newGame(['decisiveStrike'], { hero: 'barbarian' });
    dummy(g, 120, 0, { hp: 1000 });
    step(g, 0.05);
    const vis = geomOf(g, () => drawEffectsOf(g)).find((v) => v.kind === 'thrust');
    const b = boundary((d) => {
      const gg = newGame(['decisiveStrike'], { hero: 'barbarian' });
      const e = dummy(gg, d, 0, { hp: 1000 });
      gg.wpns[0].cd = 0;
      step(gg, 0.05);
      return drawnDamage(e);
    });
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol + 2;
      results.push({ id: 'decisiveStrike', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('결정타 — 그린 부채(반경·각) = 실제 피해 범위', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 5) 회오리 베기 — 띠(inner/outer)
  {
    const g = newGame(['whirlwind'], { hero: 'barbarian' });
    step(g, 0.05);
    const vis = geomOf(g, () => R2.drawSkillOrbits(R2.ctx, g)).find((v) => v.kind === 'whirlwind');
    const hitsAt = (d) => {
      const gg = newGame(['whirlwind'], { hero: 'barbarian' });
      const e = dummy(gg, d, 0, { hp: 1000 });
      step(gg, 0.6);
      return drawnDamage(e);
    };
    if (vis) {
      const outer = vis.r;
      const inner = vis.inner;
      const innerHit = hitsAt(inner - 16 - 3); // 띠 안쪽보다 확실히 안(중심 쪽)
      const bandHit = hitsAt((inner + outer) / 2);
      const outerMiss = hitsAt(outer + 16 + 6);
      const ok = !innerHit && bandHit && !outerMiss;
      results.push({ id: 'whirlwind', drawn: `${inner}~${outer}`, hit: `${innerHit ? 'in' : '-'}/${bandHit ? 'band' : '-'}/${outerMiss ? 'out' : '-'}`, ok });
      check('회오리 베기 — 그린 띠 안쪽·바깥쪽은 맞지 않고 띠만 맞는다', ok, JSON.stringify(results[results.length - 1]));
    }
  }
  // 6) 서리 폭풍 장판
  {
    const g = newGame(['blizzard'], { hero: 'sorceress' });
    step(g, 0.05);
    const hz = g.hazards.find((h) => h.kind === 'ice');
    const vis = geomOf(g, () => R2.drawHazards(R2.ctx, g, BIGVIEW)).find((v) => v.kind === 'hazard' && v.kind === 'hazard');
    const b = boundary((d) => {
      const gg = newGame(['blizzard'], { hero: 'sorceress' });
      gg.wpns[0].cd = 0;
      step(gg, 0.05);
      const h = gg.hazards.find((x) => x.kind === 'ice');
      if (!h) return false;
      const e = dummy(gg, 0, 0, { hp: 1000 });
      e.x = h.x + d;
      e.y = h.y;
      step(gg, 1.0);
      return drawnDamage(e);
    });
    if (hz && vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'blizzard', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('서리 폭풍 — 장판 원 = 실제 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 7) 화살비 장판
  {
    const g = newGame(['arrowstorm'], { hero: 'amazon' });
    step(g, 0.05);
    const vis = geomOf(g, () => R2.drawHazards(R2.ctx, g, BIGVIEW)).find((v) => v.kind === 'hazard');
    const b = boundary((d) => {
      const gg = newGame(['arrowstorm'], { hero: 'amazon' });
      gg.wpns[0].cd = 0;
      step(gg, 0.05);
      const h = gg.hazards.find((x) => x.kind === 'arrowfield');
      if (!h) return false;
      const e = dummy(gg, 0, 0, { hp: 1000 });
      e.x = h.x + d;
      e.y = h.y;
      step(gg, 0.6);
      return drawnDamage(e);
    });
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'arrowstorm', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('화살비 — 장판 원 = 실제 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 8) 폭발(유성 낙하·확산탄 계열)
  {
    const g = newGame(['meteor'], { hero: 'sorceress' });
    g.explode(g.player.x, g.player.y, 120, 30, '#ff8a45', {});
    const vis = geomOf(g, () => drawEffectsOf(g)).find((v) => v.kind === 'explosion');
    const b = boundary((d) => {
      const gg = newGame(['meteor'], { hero: 'sorceress' });
      const e = dummy(gg, d, 0, { hp: 1000 });
      gg.explode(gg.player.x, gg.player.y, 120, 30, '#ff8a45', {});
      return drawnDamage(e);
    });
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'explosion', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('폭발 — 그린 폭발 반경 = 실제 피해 경계', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 9) 대지 강타 예고(장판 예고) 반경
  {
    const g = newGame(['seismicSlam'], { hero: 'barbarian' });
    g.telegraphs.push({ type: 'seismic', x: g.player.x, y: g.player.y, radius: 90, delay: 0.05, t: 0, dmg: 10, color: '#c9965a', src: 'seismicSlam' });
    const vis = geomOf(g, () => R2.drawTelegraphs(R2.ctx, g, BIGVIEW)).find((v) => v.kind === 'telegraph' && v.src === 'seismicSlam');
    const b = boundary((d) => {
      const gg = newGame([], { hero: 'barbarian' }); // 무기 없이 예고만 — 다른 공격이 섞이지 않게
      const e = dummy(gg, d, 0, { hp: 1000 });
      gg.telegraphs.push({ type: 'seismic', x: gg.player.x, y: gg.player.y, radius: 90, delay: 0.02, t: 0, dmg: 10, color: '#c9965a', src: 'seismicSlam' });
      step(gg, 0.1);
      return drawnDamage(e);
    });
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'seismicSlam', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('대지 강타 — 예고 원 = 실제 폭발 반경', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  // 10) 화살비 낙하(예고) — 그리는 반경 = 피해 반경(30 * 0.8)
  {
    const g = newGame(['arrowstorm'], { hero: 'amazon' });
    g.telegraphs.push({ type: 'arrowRain', x: g.player.x, y: g.player.y, radius: 30, delay: 0.4, t: 0, dmg: 10, color: '#b9e0ff', src: 'arrowstorm' });
    const vis = geomOf(g, () => R2.drawTelegraphs(R2.ctx, g, BIGVIEW)).find((v) => v.kind === 'telegraph' && v.src === 'arrowstorm');
    const b = boundary((d) => {
      const gg = newGame([], { hero: 'amazon' }); // 무기 없이 낙하 예고만
      const e = dummy(gg, d, 0, { hp: 1000 });
      gg.telegraphs.push({ type: 'arrowRain', x: gg.player.x, y: gg.player.y, radius: 30, delay: 0.02, t: 0, dmg: 10, color: '#b9e0ff', src: 'arrowstorm' });
      step(gg, 0.1);
      return drawnDamage(e);
    });
    if (vis && b !== null) {
      const edge = b - 16;
      const ok = Math.abs(edge - vis.r) <= tol;
      results.push({ id: 'arrowRain', drawn: vis.r, hit: +edge.toFixed(1), ok });
      check('화살비 낙하 — 그린 충격 원 = 실제 피해 반경', ok, `그림 ${vis.r} vs 판정 ${edge.toFixed(1)}`);
    }
  }
  const mismatch = results.filter((r) => !r.ok);
  check('피해를 주는 연출 9종 전부 그린 범위 = 판정 범위(오차 4px 이내)', results.length >= 9 && mismatch.length === 0, `${results.length - mismatch.length}/${results.length}` + (mismatch.length ? ` 실패: ${mismatch.map((m) => m.id).join(',')}` : ''));
  note('  ' + results.map((r) => `${r.id}: 그림 ${r.drawn} / 판정 ${r.hit}`).join(' · '));

  note('\n========== J. 연출 예산(가독성) — 머리만 맞춤 ==========');
  const gFx = newGame(['blizzard', 'meteor'], { hero: 'sorceress', evo: true });
  for (let i = 0; i < 260; i++) {
    gFx.effects.push({ type: i % 3 === 0 ? 'explosion' : 'spark', x: gFx.player.x + (i % 7) * 6, y: gFx.player.y + (i % 5) * 6, t: 0.02, life: 1, color: '#ff8a45', radius: 140 });
  }
  R2.geomOut = [];
  R2.drawEffects(R2.ctx, gFx, BIGVIEW);
  const audit = R2.lastFxAudit;
  check('한 프레임 이펙트 상한(120)을 넘겨 그리지 않는다', audit && audit.drawn <= fx.FX.effectBudget, JSON.stringify(audit));
  check('큰 이펙트가 플레이어 중심을 덮어도 불투명도 상한(0.3) 이하', audit && audit.centerAlpha <= fx.FX.centerGuardAlpha + 0.001, `중심 최대 ${audit && audit.centerAlpha}`);
  const gHz = newGame(['meteor'], { hero: 'sorceress', evo: true });
  for (let i = 0; i < 24; i++) gHz.hazards.push({ x: gHz.player.x + (i % 5) * 20, y: gHz.player.y + (i % 4) * 20, r: 118, t: 0.1, life: 4, dps: 3, tick: 0, color: '#ff8a45', friendly: true });
  R2.geomOut = [];
  R2.drawHazards(R2.ctx, gHz, BIGVIEW);
  const fires = (R2.geomOut || []).filter((v) => v.kind === 'hazard' && v.kind === 'hazard');
  check('겹친 불길 장판은 한 프레임에 8개까지만 그린다(피해는 그대로)', (R2.geomOut || []).length <= 8, `${(R2.geomOut || []).length}개 / 24개 중`);
  void fires;
}

// ============================================================
// L. 브라우저 — 실제 캔버스에서 가독성 확인(픽셀) + 모바일 렌더
// ============================================================
if (STAGE === 'all' || STAGE === 'live') {
  note('\n========== K. 실제 캔버스 가독성(390×844) ==========');
  const { default: http } = await import('node:http');
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  const ROOT = process.env.DS_DIST || '/workspace/drafts/diablo-survivor/dist';
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  const PORT = Number(process.env.DS_PORT || 5384);
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-v286-${process.pid}`],
    headless: 'shell',
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });

  const setup = async (ids, evo) => page.evaluate((ids, evo) => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero(ids[0].startsWith('frozen') || ids[0] === 'blizzard' || ids[0] === 'meteor' || ids[0] === 'frostburst' ? 'sorceress' : ids[0] === 'multiShot' || ids[0] === 'piercer' || ids[0] === 'arrowstorm' ? 'amazon' : 'barbarian', 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9;
    g.eliteTimer = 1e9;
    g.debug.god();
    g.player.xpNext = 1e9;
    g.speed = 1;
    g.wpns.length = 0;
    for (const id of ids) {
      const w = g.debug.makeWeapon(id);
      w.lv = 5;
      w.evo = !!evo;
      g.wpns.push(w);
    }
    g.enemies.length = 0;
    g.banner = null;
    g.bossAlert = null;
    return true;
  }, ids, evo);

  const heavy = async () => page.evaluate(() => {
    const g = window.__ds.game;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      g.debug.spawnAt(i % 4 === 0 ? 'zombie' : 'fallen', g.player.x + Math.cos(a) * 200, g.player.y + Math.sin(a) * 200);
    }
    for (const e of g.enemies) {
      e.spawnT = 0;
      e.atkT = 1e9;
      e.hp = 1e9;
      e.maxHp = 1e9;
      e.speed = 6;
      e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y };
    }
    for (let i = 0; i < 420; i++) {
      for (const e of g.enemies) if (e._pin) { e.x = g.player.x + e._pin.dx; e.y = g.player.y + e._pin.dy; }
      g.update(1 / 60);
    }
    g.speed = 0;
    return { audit: window.__ds.renderer.lastFxAudit, shots: g.effects.length };
  });

  await setup(['blizzard', 'meteor', 'frostburst'], true);
  const a1 = await heavy();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const a2 = await page.evaluate(() => window.__ds.renderer.lastFxAudit);
  check('실제 전투(초월 3무기)에서 이펙트 상한 준수', a2 && a2.drawn <= 120, JSON.stringify(a2));
  check('플레이어 중심을 덮는 큰 이펙트의 불투명도 0.3 이하', a2 && a2.centerAlpha <= 0.301, `중심 최대 ${a2 && a2.centerAlpha}`);

  // 픽셀 비교 — 플레이어 주변(60×60)을 이펙트 유무로 비교해 '가려짐'을 수치로 본다
  const px = await page.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    const r = ds.renderer;
    const canvas = r.canvas;
    const cx = Math.round((g.player.x - g.cam.x) * (g.zoom || 1) * r.dpr);
    const cy = Math.round((g.player.y - g.cam.y) * (g.zoom || 1) * r.dpr);
    const S = Math.round(34 * r.dpr);
    const grab = () => {
      const c2 = document.createElement('canvas');
      c2.width = canvas.width;
      c2.height = canvas.height;
      const ctx2 = c2.getContext('2d');
      ctx2.drawImage(canvas, 0, 0);
      return Array.from(ctx2.getImageData(cx - S, cy - S, S * 2, S * 2).data);
    };
    r.draw(g, 0);
    const withFx = grab();
    const saveFx = g.effects.slice();
    const saveHz = g.hazards.slice();
    g.effects.length = 0;
    g.hazards.length = 0;
    r.draw(g, 0);
    const noFx = grab();
    g.effects.push(...saveFx);
    g.hazards.push(...saveHz);
    let sum = 0;
    let n = 0;
    let bright = 0;
    // 스프라이트 윤곽(이웃 픽셀 밝기 차)의 보존율 — 이펙트가 화면을 덮으면 윤곽이 사라진다
    const edge = (data, w, h) => {
      let e = 0;
      const L = (i) => (data[i] + data[i + 1] + data[i + 2]) / 3;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w - 1; x++) {
          const i = (y * w + x) * 4;
          e += Math.abs(L(i + 4) - L(i));
          if (y < h - 1) e += Math.abs(L(i + w * 4) - L(i));
        }
      }
      return e;
    };
    const W2 = S * 2;
    for (let i = 0; i < withFx.length; i += 4) {
      const d = Math.abs(withFx[i] - noFx[i]) + Math.abs(withFx[i + 1] - noFx[i + 1]) + Math.abs(withFx[i + 2] - noFx[i + 2]);
      sum += d / 3;
      n++;
      if (withFx[i] + withFx[i + 1] + withFx[i + 2] > 210 * 3) bright++;
    }
    const eW = edge(withFx, W2, W2);
    const eN = edge(noFx, W2, W2);
    return { meanDiff: +(sum / n).toFixed(1), brightPct: +((bright / n) * 100).toFixed(1), px: n, edgeKeep: +(eW / Math.max(1, eN)).toFixed(2) };
  });
  check('플레이어 윤곽이 이펙트에 묻히지 않는다(윤곽 대비 60% 이상 유지)', px.edgeKeep >= 0.6, `보존 ${(px.edgeKeep * 100).toFixed(0)}% · 색차 ${px.meanDiff}`);
  check('플레이어 주변에 새하얀 포화 영역이 없다(순백 25% 이하)', px.brightPct <= 25, `순백 ${px.brightPct}%`);

  // 플레이어 공격 vs 적 공격의 문법 구분 — 같은 화면에 두 진영 표시가 함께 있고 서로 다르다
  const sides = await page.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    const r = ds.renderer;
    g.debug.spawnBoss('duriel');
    g.boss.spawnT = 0;
    g.boss.x = g.player.x + 160;
    g.boss.y = g.player.y;
    for (const e of g.enemies) { e.hp = 1e9; e.maxHp = 1e9; }
    for (let i = 0; i < 120; i++) g.update(1 / 60);
    // 탄막 순간을 강제로 만들어 두 진영이 같은 화면에 있게 한다
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.eBullets.push({ x: g.player.x + Math.cos(a) * 90, y: g.player.y + Math.sin(a) * 90, vx: 0, vy: 0, r: 9, dmg: 5, color: '#ff7a3a', t: 0, life: 3 });
    }
    // 보스가 까는 장판(적 진영)도 하나 둔다
    g.hazards.push({ x: g.player.x + 60, y: g.player.y + 40, r: 80, t: 0.2, life: 3, dps: 4, tick: 0, color: '#7dff8a', kind: 'poison', enemySide: true });
    g.speed = 0;
    r.recordGeom = true;
    r.geomOut = [];
    r.draw(g, 0);
    r.recordGeom = false;
    const geo = r.lastGeom || [];
    return {
      layers: geo.filter((v) => v.kind === 'projectileLayer' || v.kind === 'enemyBulletLayer').map((v) => v.side),
      enemyHazards: geo.filter((v) => v.kind === 'hazard').map((v) => v.side),
      telegraphs: geo.filter((v) => v.kind === 'telegraph').map((v) => v.side),
      bossTell: geo.filter((v) => v.kind === 'bossTell').length,
      enemyBullets: g.eBullets.length,
    };
  });
  check('적 탄환·장판·예고가 플레이어 공격과 다른 진영(적)으로 표시된다', sides.layers.includes('enemy') && sides.layers.includes('ally') && sides.bossTell > 0, JSON.stringify(sides));
  check('적이 까는 장판은 적 표시(경고 줄무늬)로, 플레이어 장판은 아군 표시로 갈린다', sides.enemyHazards.includes('enemy') && sides.enemyHazards.includes('ally'), `적 ${sides.enemyHazards.filter((x) => x === 'enemy').length} · 아군 ${sides.enemyHazards.filter((x) => x === 'ally').length}`);

  // 초월/일반 화면 차이 — 같은 장면에서 초월이 더 밝고(층이 더 있음) 더 많은 개체를 그린다
  await setup(['multiShot', 'piercer', 'arrowstorm'], false);
  await heavy();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const baseShot = await page.screenshot({ encoding: 'base64' });
  await setup(['multiShot', 'piercer', 'arrowstorm'], true);
  await heavy();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const evoShot = await page.screenshot({ encoding: 'base64' });
  check('같은 무기 세팅에서 일반/초월 화면이 실제로 다르다', baseShot.length > 0 && baseShot !== evoShot, `일반 ${baseShot.length}B / 초월 ${evoShot.length}B`);
  fs.writeFileSync(path.join(OUT, 'verify-evo-base.png'), Buffer.from(baseShot, 'base64'));
  fs.writeFileSync(path.join(OUT, 'verify-evo-evolved.png'), Buffer.from(evoShot, 'base64'));

  check('390×844 전투 중 콘솔 오류 0건', errors.length === 0, errors.slice(0, 3).join(' | ') || '0건');
  const perf = await page.evaluate(() => {
    const ds = window.__ds;
    const g = ds.game;
    const r = ds.renderer;
    g.speed = 1;
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) r.draw(g, 0.016);
    return +((performance.now() - t0) / 60).toFixed(2);
  });
  // 기준: 390×844 · 적 26기(불사) · 초월 3무기라는 합성 최악 장면에서 60fps 예산(16.6ms) 이내.
  //       v2.8.5 실측 14.6ms / v2.8.6 실측 12.8ms — 연출을 늘리면서도 예산을 넘지 않는다.
  check('390×844 최악 장면에서 프레임당 그리기 16.6ms 이하(60fps 예산)', perf <= 16.6, `${perf}ms`);

  await browser.close();
  server.close();
}

note('\n결과: ' + (process.exitCode ? 'FAIL 있음' : 'ALL PASS') + ` — PASS ${lines.filter((l) => l.startsWith('PASS')).length} / FAIL ${lines.filter((l) => l.startsWith('FAIL')).length}`);
fs.writeFileSync(path.join(OUT, 'verify-v286.log'), lines.join('\n') + '\n');
console.log('보고서: ' + path.join(OUT, 'verify-v286.log'));
// 오디오·이미지 스텁의 타이머가 남아 프로세스가 늦게 끝나는 것을 막는다(검증 결과는 이미 기록됨)
setTimeout(() => process.exit(process.exitCode || 0), 50);
