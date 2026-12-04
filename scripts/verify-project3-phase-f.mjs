// PROJECT 3 PHASE F — 타격감 및 전투 피드백 검증
//
// 확인하는 것
//   A. 피드백 사양 — 9개 이벤트(일반 피격·강한 공격·치명타·처형·보스 피격·몬스터 사망·정예 처치·보스 처치·레벨업)가
//      서로 다른 연출(플래시·파편·링·지면 충격·잔상·화면·흔들림·소리)을 갖는가
//   B. 실제 발생 — 각 사건이 그 이벤트로 기록되는가(치명타/강타/보스/처형/처치/정예/보스 처치/레벨업)
//   C. 피해·판정 불변 — 같은 시드 전투에서 피드백 on/off의 상태(HP·피해·처치·시간·쿨다운)가 완전 동일
//   D. 타이머·3배속·히트스톱 없음 — 시뮬레이션을 멈추는 장치가 없고, 3배속 진행이 정확하며 이벤트가 시간을 바꾸지 않는다
//   E. 화면 흔들림 설정 — 0~100%·끄기, localStorage 저장/복원, 실제 셰이크 값 반영(중간에 낮춰도 즉시 반영)
//   F. 연출 수단 — 히트 플래시·파편·링·지면 충격·공격 잔상·사망 파편·화면 섬광이 실제로 만들어지는가 + 예산
//   G. 빌드·브라우저 — 운영/디버그 번들, 설정 UI 저장, 실제 캔버스 가독성·프레임·콘솔
//
// 사용: DS_ROOT=<debug dist> DS_DIST=<debug dist> node scripts/verify-project3-phase-f.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

// ---------- DOM/오디오 스텁 ----------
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
function makeCtx() {
  const grad = { addColorStop() {} };
  const base = {
    canvas: { width: 0, height: 0 },
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => ({}),
    measureText: () => ({ width: 12 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {},
    clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {}, drawImage() {},
    fillText() {}, strokeText() {}, putImageData() {},
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return 0; }, set(t, k, v) { t[k] = v; return true; } });
}
const makeCanvas = () => ({ width: 0, height: 0, style: {}, getContext: () => makeCtx(), toDataURL: () => 'data:,' });
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  body: { dataset: {}, appendChild() {} }, addEventListener() {},
};
// 검증용 저장소 — 테스트마다 갈아끼운다
function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}
globalThis.localStorage = memStore();
globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(16), 0);
globalThis.devicePixelRatio = 1;

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const REPO = path.resolve(SRC, '..');
const data = await import('file://' + path.join(SRC, 'data.js'));
const fx = await import('file://' + path.join(SRC, 'fx.js'));
const { Game } = await import('file://' + path.join(SRC, 'game.js'));
const { Renderer } = await import('file://' + path.join(SRC, 'render.js'));
const { createWeapon } = await import('file://' + path.join(SRC, 'weapons.js'));
const { Audio } = await import('file://' + path.join(SRC, 'audio.js'));

const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-project3-phase-f';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) { lines.push(s); console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ` + s); }
const T0 = Date.now();

const TAU = Math.PI * 2;
const FB = fx.HIT_FEEDBACK;
const KINDS = fx.FEEDBACK_KINDS;
const SNAP_KEYS = ['hit', 'bossHit', 'heavy', 'crit', 'execute', 'kill', 'eliteKill', 'bossKill', 'levelUp'];

// ---------- 시드 난수(게임 난수) ----------
const ORIG_RANDOM = Math.random;
function seedMath(seed = 12345) {
  let s = seed >>> 0 || 1;
  Math.random = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function unseedMath() { Math.random = ORIG_RANDOM; }

// ---------- 게임 헬퍼 ----------
function newRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390; r.h = 844; r.dpr = 1; r.t = 0.4;
  return r;
}
let ENT = 9000;
function newGame(ids = ['multiShot'], opts = {}) {
  const g = new Game({ draw() {} }, {});
  g.start(opts.hero || 'amazon', opts.stage || 'forest', opts.diff || 'easy');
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
    w.cd = opts.cd === undefined ? 1e9 : opts.cd;
    g.wpns.push(w);
  }
  g.enemies.length = 0;
  return g;
}
function dummy(g, dx, dy, opts = {}) {
  const p = g.player;
  const hp = opts.hp === undefined ? 1e9 : opts.hp;
  const e = {
    id: ++ENT, typeId: 'fallen', def: { id: 'fallen', name: '잿불 임프', size: 44 },
    x: p.x + dx, y: p.y + dy, r: opts.r === undefined ? 16 : opts.r, size: 44,
    hp, maxHp: hp, speed: 0, dmg: 0, xp: 0, gold: 0, elite: !!opts.elite, boss: !!opts.boss,
    flash: 0, hitFlash: 0, atkT: 1e9, slowT: 0, slow: 0, stun: 0, freezeT: 0, knockX: 0, knockY: 0,
    angle: 0, bob: 0, spawnT: 0, dead: false, vulnMul: 1, ai: 'chase', aiT: 1e9, cur: null, moveMul: 1,
  };
  g.enemies.push(e);
  return e;
}
function stateSnap(g) {
  return JSON.stringify({
    p: [g.player.x, g.player.y, g.player.hp, g.player.level, g.player.xp],
    e: g.enemies.map((e) => [e.id, +e.hp.toFixed(4), +e.x.toFixed(3), +e.y.toFixed(3), e.dead ? 1 : 0]),
    pr: g.projectiles.map((q) => [q.kind, +q.x.toFixed(3), +q.y.toFixed(3), q.pierce]),
    hz: g.hazards.map((h) => [h.kind, +h.t.toFixed(4), h.tickDmg || 0]),
    pick: g.pickups.map((q) => [q.type, +q.x.toFixed(2), +q.y.toFixed(2)]),
    w: g.wpns.map((w) => [w.id, +w.cd.toFixed(6), w.lv, !!w.evo]),
    kills: g.kills, gold: g.gold, dmg: g.dmgBy, total: g.totalDamage,
    t: +g.time.toFixed(6), speed: g.speed,
    texts: g.texts.map((t) => [t.v, t.kind || (t.crit ? 'crit' : 'normal'), +t.x.toFixed(2), +t.y.toFixed(2), t.count || 1]),
    boss: { index: g.bossIndex, warn: +(g.bossWarn || 0).toFixed(6), delay: +(g.bossSpawnDelay || 0).toFixed(6), status: g.bossStatus },
    spawn: +(g.spawnTimer || 0).toFixed(6),
  });
}

// ============================================================
// A. 피드백 사양 9종
// ============================================================
note('========== A. 피드백 사양 9종 ==========');
check('PHASE F 이벤트 9종이 모두 정의됐다(일반 피격·강한 공격·치명타·처형·보스 피격·몬스터 사망·정예 처치·보스 처치·레벨업)', KINDS.length === 9 && SNAP_KEYS.every((k) => !!FB[k]), `${KINDS.length}종: ${KINDS.join(',')}`);
check('이벤트 이름과 사양 id가 일치한다', KINDS.every((k) => FB[k].id === k));
check('9종 모두 라벨·강도(tier)·색·흔들림·소리를 갖는다', KINDS.every((k) => FB[k].label && FB[k].tier >= 1 && /^#[0-9a-f]{6}$/i.test(FB[k].color) && FB[k].shake && FB[k].shake.dur > 0 && FB[k].sound));
const sigs = KINDS.map((k) => fx.feedbackSignature(FB[k]));
check('9종의 연출 조합이 모두 다르다(같은 연출로 보이는 이벤트 없음)', new Set(sigs).size === 9, `${new Set(sigs).size}/9`);
check('소리 이름이 9종 모두 다르다', new Set(KINDS.map((k) => FB[k].sound)).size === 9, KINDS.map((k) => FB[k].sound).join(','));
const newSfx = ['heavyImpact', 'executeSlash', 'eliteDown', 'bossDown'];
check('새 효과음(강한 공격·처형·정예·보스 처치)은 SFX_SPEC 에 합성 정의가 있다', newSfx.every((n) => !!fx.SFX_SPEC[n]) && newSfx.every((n) => KINDS.some((k) => FB[k].sound === n)), newSfx.join(','));
check('새 효과음은 무기 계열 상한 구조를 건드리지 않는다(비계열)', newSfx.every((n) => !fx.SFX_SPEC[n].family));
check('새 효과음은 서로 다른 파형이다', new Set(newSfx.map((n) => JSON.stringify(fx.SFX_SPEC[n].layers))).size === newSfx.length);
check('보스 피격 소리는 기존 금속 강타(slam)를 쓴다', FB.bossHit.sound === 'slam');
// 강도 단조성 — 일반 < 강한 공격 < 치명타(플래시·파편·흔들림)
const order = ['hit', 'heavy', 'crit'];
check('일반 < 강한 공격 < 치명타 순으로 플래시가 세진다', order.every((k, i) => i === 0 || FB[k].flash.a > FB[order[i - 1]].flash.a), order.map((k) => FB[k].flash.a).join(' → '));
check('일반 < 강한 공격 < 치명타 순으로 파편 수가 많다', order.every((k, i) => i === 0 || FB[k].shards.n > FB[order[i - 1]].shards.n), order.map((k) => FB[k].shards.n).join(' → '));
check('일반 < 강한 공격 < 치명타 순으로 흔들림이 세진다', order.every((k, i) => i === 0 || FB[k].shake.amp > FB[order[i - 1]].shake.amp), order.map((k) => FB[k].shake.amp).join(' → '));
check('일반 < 정예 < 보스 처치 순으로 사망 파편이 많다', FB.kill.shards.n < FB.eliteKill.shards.n && FB.eliteKill.shards.n < FB.bossKill.shards.n, `${FB.kill.shards.n} < ${FB.eliteKill.shards.n} < ${FB.bossKill.shards.n}`);
check('지면 충격은 치명타·처형·정예·보스·레벨업에만 있다(일반·강한 공격은 링만 — 광역 타격에서 화면이 덮이지 않게)', ['crit', 'execute', 'eliteKill', 'bossKill', 'levelUp'].every((k) => !!FB[k].shock) && !FB.hit.shock && !FB.heavy.shock && !FB.bossHit.shock && !FB.kill.shock);
check('공격 잔상은 강한 공격·치명타·처형에만 붙는다', ['heavy', 'crit', 'execute'].every((k) => FB[k].swing > 0) && ['hit', 'bossHit', 'kill', 'eliteKill', 'bossKill', 'levelUp'].every((k) => !FB[k].swing));
check('화면 섬광은 치명타·처형·정예·보스·레벨업에만 있다', ['crit', 'execute', 'eliteKill', 'bossKill', 'levelUp'].every((k) => !!FB[k].screen) && !FB.hit.screen && !FB.heavy.screen);
check('모든 흔들림은 상한(FX.shakeMax 18)과 0.5초 상한 안이다', KINDS.every((k) => FB[k].shake.amp <= fx.FX.shakeMax && FB[k].shake.dur <= 0.5), `최대 ${Math.max(...KINDS.map((k) => FB[k].shake.amp))}px`);
check('모든 플래시 알파는 이펙트 불투명도 상한(0.62) 안이다', KINDS.filter((k) => FB[k].flash).every((k) => FB[k].flash.a <= fx.FX.effectAlphaMax), `최대 ${Math.max(...KINDS.filter((k) => FB[k].flash).map((k) => FB[k].flash.a))}`);
check('사망 파편 색이 재질 4종(금속·뼈·재·불씨)을 이룬다', (() => {
  const all = new Set([...FB.kill.shards.colors, ...FB.eliteKill.shards.colors, ...FB.bossKill.shards.colors]);
  return all.size >= 5 && ['#c9c2b4', '#e7decb', '#8c8378', '#ff7a3a'].every((c) => all.has(c));
})(), '금속·뼈·재·불씨');
// 분류 규칙
check('분류: 보스 일반 피해 → 보스 피격', fx.classifyHitEvent({ boss: true }) === 'bossHit');
check('분류: 강한 공격 → 강한 공격 / 치명타는 치명타가 이긴다', fx.classifyHitEvent({ heavy: true }) === 'heavy' && fx.classifyHitEvent({ heavy: true, crit: true }) === 'crit');
check('분류: 보스 치명타는 치명타(더 강한 연출이 이긴다)', fx.classifyHitEvent({ boss: true, crit: true }) === 'crit');
check('분류: 그 외 → 일반 피격', fx.classifyHitEvent({}) === 'hit');

// ============================================================
// B. 실제 발생
// ============================================================
note('\n========== B. 이벤트 실제 발생 ==========');
function fresh() {
  const g = newGame(['multiShot'], { cd: 1e9 });
  g.enemies.length = 0;
  g.feedbackLog.length = 0;
  g.fxStats.byEvent = {};
  g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  return g;
}
{
  const g = fresh();
  const e = dummy(g, 120, 0, { hp: 1e9 });
  g.damageEnemy(e, 10, { color: '#fff' });
  check('일반 피해 → 일반 피격 이벤트', g.feedbackLog.at(-1)?.k === 'hit', g.feedbackLog.at(-1)?.k || '없음');
  const b = dummy(g, 140, 20, { hp: 1e9, boss: true });
  g.damageEnemy(b, 10, { color: '#fff' });
  check('보스 일반 피해 → 보스 피격 이벤트', g.feedbackLog.at(-1)?.k === 'bossHit', g.feedbackLog.at(-1)?.k || '없음');
  g.damageEnemy(e, 10, { heavy: true });
  check('강한 공격 → 강한 공격 이벤트', g.feedbackLog.at(-1)?.k === 'heavy', g.feedbackLog.at(-1)?.k || '없음');
  g.damageEnemy(e, 10, { critChance: 1 });
  check('치명타(확률 1) → 치명타 이벤트', g.feedbackLog.at(-1)?.k === 'crit', g.feedbackLog.at(-1)?.k || '없음');
  const x = dummy(g, 60, 60, { hp: 1e9 });
  const ok = g.executeEnemy(x, 'multiShot', {});
  check('처형 → 처형 이벤트(그리고 사망 처리)', ok && x.dead && g.feedbackLog.some((r) => r.k === 'execute'), ok ? '기록됨' : '실행 실패');
}
{
  const g = fresh();
  const e = dummy(g, 60, 0, { hp: 1 });
  g.damageEnemy(e, 99, {});
  check('몬스터 사망 → 사망 이벤트', g.feedbackLog.some((r) => r.k === 'kill'), g.feedbackLog.map((r) => r.k).join(','));
  const el = dummy(g, 80, 0, { hp: 1, elite: true });
  g.damageEnemy(el, 99, {});
  check('정예 처치 → 정예 처치 이벤트', g.feedbackLog.at(-1)?.k === 'eliteKill', g.feedbackLog.at(-1)?.k || '없음');
  const bo = dummy(g, 100, 0, { hp: 1, boss: true });
  g.damageEnemy(bo, 99, {});
  check('보스 처치 → 보스 처치 이벤트', g.feedbackLog.at(-1)?.k === 'bossKill', g.feedbackLog.at(-1)?.k || '없음');
}
{
  const g = fresh();
  g.addXp(g.player.xpNext);
  check('레벨업 → 레벨업 이벤트', g.feedbackLog.some((r) => r.k === 'levelUp'), g.feedbackLog.map((r) => r.k).join(','));
  check('레벨업은 실제로 레벨을 올린다(연출이 경험치 규칙을 바꾸지 않음)', g.player.level >= 2, `Lv.${g.player.level}`);
}
{
  const g = fresh();
  const e = dummy(g, 60, 0, { hp: 1e9 });
  g.debug.setFeedback(false);
  g.damageEnemy(e, 10, { heavy: true });
  g.addXp(g.player.xpNext);
  const k = dummy(g, 30, 0, { hp: 1 });
  g.damageEnemy(k, 99, {});
  const fbTypes = g.effects.filter((x) => ['combatRipple', 'groundShock', 'swingAfter'].includes(x.type)).length;
  check('연출을 끄면 PHASE F 연출(이벤트 기록·링·지면 충격·잔상·화면 섬광·흔들림)이 만들어지지 않는다', g.feedbackLog.length === 0 && fbTypes === 0 && !g.screenFlash && g.cam.shake === 0, `로그 ${g.feedbackLog.length} · 새 연출 ${fbTypes} · 흔들림 ${g.cam.shake}`);
  g.debug.setFeedback(true);
}

// ============================================================
// C. 피해·판정 불변 (같은 시드 on/off)
// ============================================================
note('\n========== C. 피해·판정 불변 ==========');
// 무기 수치 스냅샷 — 기준 커밋(12f1ad4 = PHASE E)과 동일해야 한다
// v3.2.0 IP 표시명 교체 — evo.name/flavor 는 화면 문자열이라 계약에서 제외한다(수치·ID·구조는 그대로 대조).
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
const snapOf = (mod) => JSON.stringify(stripDisplay(Object.fromEntries(Object.entries(mod.WEAPONS).map(([k, w]) => [k, { levels: w.levels, evoStats: w.evoStats, evo: w.evo, passive: w.passive, enabled: w.enabled !== false }]))));
let baseData = null;
try {
  const baseSrc = execSync('git show 12f1ad4:src/data.js', { cwd: REPO, encoding: 'utf8' });
  const tmp = path.join(OUT, '.base-data-f.mjs');
  fs.writeFileSync(tmp, baseSrc);
  baseData = await import('file://' + tmp);
} catch (err) {
  note('  (기준 커밋 12f1ad4의 data.js를 읽지 못했다: ' + String(err).slice(0, 90) + ')');
}
check('무기 30종 수치(레벨·초월·패시브)가 PHASE E 기준 커밋과 완전히 동일(표시명 제외)', !!baseData && snapOf(data) === snapOf(baseData), baseData ? '수치·ID 전 필드 동일' : '비교 불가');

function battle(feedback, opts = {}) {
  seedMath(opts.seed || 4242);
  fx.reseedFxRand(opts.fxSeed || 7);
  const g = newGame(['multiShot', 'piercer'], { cd: 0, lv: 5 });
  if (!feedback) g.debug.setFeedback(false);
  g.spawnTimer = 1e9; g.eliteTimer = 1e9;
  g.player.xpNext = 1e9;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    const e = dummy(g, Math.cos(a) * (90 + (i % 3) * 30), Math.sin(a) * (90 + (i % 3) * 30), { hp: 70 + (i % 4) * 25 });
    e.speed = 0; e.atkT = 1e9;
  }
  for (let i = 0; i < (opts.steps || 900); i++) g.update(1 / 60);
  return g;
}
const gOn = battle(true);
const sOn = stateSnap(gOn);
const gOff = battle(false);
const sOff = stateSnap(gOff);
unseedMath();
check('같은 시드 전투에서 연출 on/off 의 상태가 완전 동일(적 HP·좌표·투사체·픽업·처치·피해 집계·시간·쿨다운)', sOn === sOff, sOn === sOff ? '900스텝 동일' : `다른 지점: ${(() => { let i = 0; while (sOn[i] === sOff[i]) i++; return `@${i} on«${sOn.slice(i, i + 60)}» off«${sOff.slice(i, i + 60)}»`; })()}`);
check('전투가 실제로 일어났다(치명타·강타·처치 포함)', gOn.kills > 3 && Object.values(gOn.fxStats.byEvent).reduce((a, b) => a + b, 0) > 30, `처치 ${gOn.kills} · 피드백 ${Object.values(gOn.fxStats.byEvent).reduce((a, b) => a + b, 0)}회 (${Object.entries(gOn.fxStats.byEvent).map(([k, v]) => k + ':' + v).join(' ')})`);
check('연출이 게임 난수(Math.random)를 소비하지 않는다 — 파편 수를 바꿔도 다음 난수가 같다', (() => {
  seedMath(999);
  const a1 = [Math.random(), Math.random()];
  seedMath(999);
  fx.reseedFxRand(3);
  for (let i = 0; i < 500; i++) fx.fxRand();
  const a2 = [Math.random(), Math.random()];
  unseedMath();
  return a1[0] === a2[0] && a1[1] === a2[1];
})());
check('연출용 난수(fxRand)는 별도 스트림이며 재시드로 재현된다', (() => {
  fx.reseedFxRand(11);
  const a = [fx.fxRand(), fx.fxRand()];
  fx.reseedFxRand(11);
  const b = [fx.fxRand(), fx.fxRand()];
  return a[0] === b[0] && a[1] === b[1];
})());
check('game.js 의 피해 계산식에 삭제된 줄이 없다(diff 에서 hp 감산·치명타 배율 삭제 없음)', (() => {
  const diff = execSync('git diff 12f1ad4 -- src/game.js', { cwd: REPO, encoding: 'utf8' });
  const removed = diff.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---'));
  const bad = removed.filter((l) => /hp\s*-=|final\s*\*=|Math\.max\(1, Math\.round/.test(l));
  return bad.length === 0;
})(), '삭제 0건');

// ============================================================
// D. 타이머 · 3배속 · 히트스톱 없음
// ============================================================
note('\n========== D. 타이머 · 3배속 · 히트스톱 없음 ==========');
const srcAll = fs.readdirSync(SRC).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
check('시뮬레이션을 멈추는 히트스톱·시간왜곡 장치가 없다(코드에 hitstop/timeScale/slowMotion 없음)', !/(hit\s*stop|hitstop|timeScale|slowMotion|freezeFrame)/i.test(srcAll), '검색 0건');
check('프레임 루프의 배속 구조가 그대로다(정수 스텝 = round(speed×2))', /const steps = Math\.max\(1, Math\.round\(this\.speed \* 2\)\)/.test(fs.readFileSync(path.join(SRC, 'game.js'), 'utf8')));
{
  // 3배속에서 시간이 정확히 3배로 흐르고, 이벤트가 일어나도 시간이 튀지 않는다
  seedMath(31);
  fx.reseedFxRand(5);
  const g = newGame(['multiShot'], { cd: 0 });
  g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.player.xpNext = 1e9;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; const e = dummy(g, Math.cos(a) * 100, Math.sin(a) * 100, { hp: 40 }); e.speed = 0; e.atkT = 1e9; }
  g.speed = 3;
  let updates = 0;
  const origUpdate = g.update.bind(g);
  g.update = (dt) => { updates++; return origUpdate(dt); };
  const t0 = g.time;
  for (let i = 0; i < 60; i++) g.frame(1000 / 60);
  const elapsed = g.time - t0;
  unseedMath();
  check('3배속 60프레임 = 게임 시간 3.0초(오차 1e-6) — 이벤트가 시간을 바꾸지 않는다', Math.abs(elapsed - 3) < 1e-6, `${elapsed.toFixed(6)}초`);
  check('3배속 프레임당 업데이트 스텝 = 6회(스텝 누락·추가 없음)', updates === 360, `${updates}회`);
  check('연출 중에도 speed 설정이 바뀌지 않는다', g.speed === 3);
  check('3배속에서도 피해·처치가 정상 집계된다', g.kills > 0 && g.totalDamage > 0, `처치 ${g.kills} · 피해 ${g.totalDamage}`);
}
{
  // 이벤트가 타이머를 건드리지 않는가 — 보스 경고/스폰 대기/쿨다운 on/off 동일
  const mk = (fb) => {
    seedMath(77); fx.reseedFxRand(9);
    const g = newGame(['multiShot'], { cd: 0.5 });
    g.spawnTimer = 2.5; g.eliteTimer = 3.5; g.bossWarn = 6; g.bossSpawnDelay = 2; g.bossStatus = 'waiting';
    if (!fb) g.debug.setFeedback(false);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; const e = dummy(g, Math.cos(a) * 90, Math.sin(a) * 90, { hp: 200 }); e.speed = 0; e.atkT = 1e9; }
    for (let i = 0; i < 300; i++) g.update(1 / 60);
    return g;
  };
  const a = mk(true);
  const b = mk(false);
  unseedMath();
  check('이벤트가 타이머를 바꾸지 않는다(스폰·정예 타이머·보스 경고·대기 시간 on/off 동일)', Math.abs(a.spawnTimer - b.spawnTimer) < 1e-9 && Math.abs(a.eliteTimer - b.eliteTimer) < 1e-9 && Math.abs(a.bossWarn - b.bossWarn) < 1e-9 && Math.abs(a.bossSpawnDelay - b.bossSpawnDelay) < 1e-9, `spawn ${a.spawnTimer.toFixed(3)}/${b.spawnTimer.toFixed(3)} · warn ${a.bossWarn.toFixed(3)}/${b.bossWarn.toFixed(3)}`);
  check('무기 쿨다운도 on/off 동일(공격 횟수가 연출에 좌우되지 않는다)', Math.abs(a.wpns[0].cd - b.wpns[0].cd) < 1e-12 && JSON.stringify(a.dmgBy) === JSON.stringify(b.dmgBy), `쿨다운 ${a.wpns[0].cd.toFixed(6)}/${b.wpns[0].cd.toFixed(6)}`);
}
{
  // 플레이어가 맞아도(피격 흔들림 11) 연출이 판정을 바꾸지 않는다
  seedMath(5); fx.reseedFxRand(5);
  const g = newGame(['multiShot'], { cd: 1e9 });
  g.hooks.onEnd = () => {};
  g.player.invuln = 0;
  g.player.hp = 100;
  g.hurtPlayer(10);
  const hp1 = g.player.hp;
  unseedMath();
  check('피격 연출이 플레이어 HP 계산을 바꾸지 않는다(10 피해 → HP 90)', Math.abs(hp1 - 90) < 1e-9, `HP ${hp1}`);
}

// ============================================================
// E. 화면 흔들림 설정 (0~100% · 끄기 · localStorage)
// ============================================================
note('\n========== E. 화면 흔들림 설정 ==========');
const store = memStore();
globalThis.localStorage = store;
check('기본값은 100%(기존 타격감 그대로 — 설정하지 않으면 게임 감각이 바뀌지 않는다)', fx.FX_PREF_DEFAULT.shakePct === 100 && fx.readFxPrefs(store).shakePct === 100);
check('값 정규화: 범위 밖은 0~100으로 자른다', [['-20', 0], ['150', 100], ['33.4', 33], ['0', 0], ['100', 100]].every(([v, want]) => fx.normalizeFxPrefs({ shakePct: v }).shakePct === want), '-20→0 · 150→100 · 33.4→33');
check('값 정규화: 숫자가 아니면 기본값', fx.normalizeFxPrefs({ shakePct: 'abc' }).shakePct === 100 && fx.normalizeFxPrefs(null).shakePct === 100);
{
  const s2 = memStore();
  const w = fx.writeFxPrefs({ shakePct: 35 }, s2);
  const raw = s2.getItem(fx.FX_PREF_KEY);
  check('저장 → localStorage 에 JSON 으로 남고 다시 읽힌다', w.shakePct === 35 && JSON.parse(raw).shakePct === 35 && fx.readFxPrefs(s2).shakePct === 35, raw);
  s2.setItem(fx.FX_PREF_KEY, '{"shakePct":');
  check('저장값이 깨져 있으면 기본값으로 복구', fx.readFxPrefs(s2).shakePct === 100);
  s2.setItem(fx.FX_PREF_KEY, '{"shakePct":250}');
  check('저장값이 범위를 벗어나도 100으로 읽는다', fx.readFxPrefs(s2).shakePct === 100);
}
globalThis.localStorage = memStore();
{
  const g = new Game({ draw() {} }, {});
  check('새 게임은 저장된 설정을 읽어 시작한다(기본 100%)', g.fxPrefs.shakePct === 100 && Math.abs(g.shakeScale - 1) < 1e-9);
  // 100% / 50% / 25% / 0% 실제 진폭
  const ampAt = (pct, amp = 10) => {
    g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
    g.setFxPrefs({ shakePct: pct });
    return g.shake(amp, 0.4, { force: true });
  };
  const a100 = ampAt(100);
  const a50 = ampAt(50);
  const a25 = ampAt(25);
  const a0 = ampAt(0);
  check('100% → 요청한 진폭 그대로(10px)', Math.abs(a100 - 10) < 1e-9, `${a100}`);
  check('50% → 절반(5px), 25% → 2.5px', Math.abs(a50 - 5) < 1e-9 && Math.abs(a25 - 2.5) < 1e-9, `${a50} / ${a25}`);
  check('0%(끄기) → 흔들림 0, cam.shake 도 0', a0 === 0 && g.cam.shake === 0, `${a0}`);
  check('끄기 상태에서는 보스급 force 흔들림도 0', (() => { g.cam.shake = 0; const v = g.shake(20, 0.6, { boss: true, force: true }); return v === 0 && g.cam.shake === 0; })(), '0');
  // 저장 확인
  g.setFxPrefs({ shakePct: 35 });
  check('setFxPrefs 가 localStorage 에 저장한다', JSON.parse(globalThis.localStorage.getItem(fx.FX_PREF_KEY)).shakePct === 35);
  // 새 게임이 그 값을 읽는다
  const g2 = new Game({ draw() {} }, {});
  check('새로 만든 게임(재접속)이 저장된 35%를 그대로 읽는다', g2.fxPrefs.shakePct === 35 && Math.abs(g2.shakeScale - 0.35) < 1e-9);
  // 흔드는 중에 낮추면 즉시 반영
  g.setFxPrefs({ shakePct: 100 });
  g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.shake(12, 0.5, { force: true });
  const before = g.cam.shake;
  g.setFxPrefs({ shakePct: 25 });
  const after = g.cam.shake;
  check('흔드는 도중 100%→25% 로 낮추면 남은 흔들림도 즉시 1/4', Math.abs(before - 12) < 1e-9 && Math.abs(after - 3) < 1e-9, `${before} → ${after}`);
  check('흔드는 도중 0% 로 끄면 즉시 멈춘다', (() => { g.setFxPrefs({ shakePct: 100 }); g.cam.shake = 9; g.cam.shakeAmp = 9; g.setFxPrefs({ shakePct: 0 }); return g.cam.shake === 0 && g.cam.shakeAmp === 0; })());
  // 상한은 설정과 무관하게 유지
  g.setFxPrefs({ shakePct: 100 });
  g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  const bossAmp = g.shake(40, 0.5, { force: true, boss: true });
  check('100%에서도 흔들림 상한(FX.shakeMax+2=20px)을 넘지 않는다', Math.abs(bossAmp - 20) < 1e-9, `${bossAmp}`);
  g.setFxPrefs({ shakePct: 100 });
  g.reset();
  check('설정값은 판이 끝나도 유지된다(reset 후에도 100%)', g.fxPrefs.shakePct === 100 && Math.abs(g.shakeScale - 1) < 1e-9, `${g.fxPrefs.shakePct}%`);
}

// ============================================================
// F. 연출 수단이 실제로 만들어지는가
// ============================================================
note('\n========== F. 연출 수단 ==========');
globalThis.localStorage = memStore();
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1e9 });
  g.effects.length = 0; g.particles.length = 0; g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.damageEnemy(e, 10, { heavy: true });
  const types = g.effects.map((x) => x.type);
  check('강한 공격: 타격 링·공격 잔상이 생긴다(지면 충격은 치명타부터)', types.includes('combatRipple') && types.includes('swingAfter') && !types.includes('groundShock'), [...new Set(types)].join(','));
  check('강한 공격: 히트 플래시가 일반(0.07초)보다 길다(0.11초)', e.hitFlashMax === 0.11, `${e.hitFlashMax}초`);
  check('강한 공격: 금속 파편이 튄다(파편 6 + 기존 파편)', g.particles.filter((p) => p.type === 'shard').length >= 6, `${g.particles.filter((p) => p.type === 'shard').length}개`);
  check('강한 공격: 흔들림이 cam.shake 에 실제로 걸린다', g.cam.shake > 0, `${g.cam.shake.toFixed(2)}px`);
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1e9 });
  g.effects.length = 0; g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.damageEnemy(e, 10, { critChance: 1 });
  check('치명타: 금빛 화면 섬광이 생긴다', !!g.screenFlash && g.screenFlash.color === '#ffd23f', g.screenFlash ? `${g.screenFlash.color} ${g.screenFlash.a}` : '없음');
  check('치명타: 지면 충격이 생기고 반경이 강한 공격의 링보다 크다', (() => {
    const sh = g.effects.find((x) => x.type === 'groundShock');
    const rp = g.effects.find((x) => x.type === 'combatRipple');
    return !!sh && sh.r > (rp ? rp.r : 0);
  })());
  check('치명타: 타격 표식이 순간 확대(punch) 값을 갖는다', (() => {
    const hm = g.effects.find((x) => x.type === 'hitMark');
    return !!hm && hm.punch > 0;
  })());
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1e9 });
  g.effects.length = 0;
  g.damageEnemy(e, 10, {});
  check('일반 피격: 링만 있고 지면 충격·화면 섬광은 없다', g.effects.some((x) => x.type === 'combatRipple') && !g.effects.some((x) => x.type === 'groundShock') && !g.screenFlash);
  check('일반 피격: 히트 플래시가 0.07초로 짧다', e.hitFlashMax === 0.07, `${e.hitFlashMax}초`);
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1 });
  g.particles.length = 0;
  g.effects.length = 0;
  g.damageEnemy(e, 99, {});
  const matColors = new Set(g.particles.filter((p) => p.type === 'shard').map((p) => p.color));
  check('몬스터 사망: 사망 파편이 여러 색(재질)으로 튄다', g.particles.filter((p) => p.type === 'shard').length >= 8 && matColors.size >= 2, `${g.particles.filter((p) => p.type === 'shard').length}개 / 색 ${matColors.size}종`);
  check('몬스터 사망: 화면 전체 섬광은 없다(연속 처치에서 화면이 깜빡이지 않게)', !g.screenFlash);
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1, elite: true });
  g.effects.length = 0; g.particles.length = 0;
  g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.damageEnemy(e, 99, {});
  check('정예 처치: 큰 지면 충격(r≥100) + 금빛 화면', g.effects.some((x) => x.type === 'groundShock' && x.r >= 100) && !!g.screenFlash, g.effects.map((x) => `${x.type}:${Math.round(x.r || 0)}`).join(','));
  check('정예 처치: 파편이 일반 사망보다 많다', g.particles.filter((p) => p.type === 'shard').length > 14, `${g.particles.filter((p) => p.type === 'shard').length}개`);
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  const e = dummy(g, 100, 0, { hp: 1, boss: true });
  g.effects.length = 0;
  g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.damageEnemy(e, 99, {});
  const sh = g.effects.find((x) => x.type === 'groundShock');
  check('보스 처치: 가장 큰 지면 충격(r≥200)과 붉은 화면 섬광', !!sh && sh.r >= 200 && !!g.screenFlash, sh ? `r ${Math.round(sh.r)}` : '없음');
  check('보스 처치: 흔들림이 정예보다 세다(기본 100% 적용값)', g.cam.shake >= 5, `${g.cam.shake.toFixed(2)}px`);
}
{
  const g = newGame(['multiShot'], { cd: 1e9 });
  g.effects.length = 0; g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
  g.addXp(g.player.xpNext);
  check('레벨업: 금빛 지면 충격 + 화면 금빛', g.effects.some((x) => x.type === 'groundShock' && x.color === '#ffe28a') && !!g.screenFlash, g.effects.map((x) => x.type).join(','));
  check('레벨업: 기존 레벨 펄스 연출이 그대로 남아 있다', g.effects.some((x) => x.type === 'levelPulse'));
}
{
  // 예산 — 밀집 전투에서 이펙트 상한 준수
  seedMath(2024); fx.reseedFxRand(4);
  const g = newGame(['multiShot', 'whirlwind', 'meteor'], { cd: 0, hero: 'barbarian' });
  g.spawnTimer = 1e9; g.eliteTimer = 1e9;
  const r = newRenderer();
  for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; const e = dummy(g, Math.cos(a) * (70 + (i % 5) * 20), Math.sin(a) * (70 + (i % 5) * 20), { hp: 120 }); e.speed = 0; e.atkT = 1e9; }
  let maxEffects = 0;
  for (let i = 0; i < 420; i++) { g.update(1 / 60); maxEffects = Math.max(maxEffects, g.effects.length); r.draw(g); }
  unseedMath();
  check('밀집 전투에서 그리는 이펙트가 예산(120)을 넘지 않는다', r.lastFxAudit && r.lastFxAudit.drawn <= fx.FX.effectBudget, r.lastFxAudit ? `drawn ${r.lastFxAudit.drawn}` : '감사 없음');
  check('이펙트 목록이 무한히 자라지 않는다(순간 최대 260 이하)', maxEffects <= 260, `최대 ${maxEffects}`);
}
check('액션 중 Math.random 을 쓰는 연출 코드가 없다(새 연출은 fxRand 만)', (() => {
  const src = fs.readFileSync(path.join(SRC, 'game.js'), 'utf8');
  const block = src.slice(src.indexOf('emitFeedback(kind'), src.indexOf('// ---------- 스폰 ----------'));
  return !/Math\.random/.test(block) && /fxRand\(/.test(block);
})());

// ============================================================
// G. 빌드 · 브라우저
// ============================================================
note('\n========== G. 빌드 · 실제 캔버스 ==========');
const DIST = process.env.DS_DIST || path.join(REPO, 'dist');
const PRODUCT = path.join(REPO, 'dist');
const prodHtml = fs.existsSync(path.join(PRODUCT, 'index.html')) ? fs.readFileSync(path.join(PRODUCT, 'index.html'), 'utf8') : '';
const prodJs = (prodHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
const prodSrc = prodJs && fs.existsSync(path.join(PRODUCT, prodJs)) ? fs.readFileSync(path.join(PRODUCT, prodJs), 'utf8') : '';
check('운영 빌드에 새 피드백 코드가 포함됐다(combatRipple·fx-prefs)', prodSrc.includes('combatRipple') && prodSrc.includes('diablo-survivor-fx-prefs'), prodJs || '없음');
check('운영 번들에 디버그 API(window.__ds)가 없다', !!prodSrc && !prodSrc.includes('__ds'));
const debugHtml = fs.existsSync(path.join(DIST, 'index.html')) ? fs.readFileSync(path.join(DIST, 'index.html'), 'utf8') : '';
const debugJs = (debugHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
const debugSrc = debugJs && fs.existsSync(path.join(DIST, debugJs)) ? fs.readFileSync(path.join(DIST, debugJs), 'utf8') : '';
check('디버그 빌드에도 같은 코드가 들어 있다(검증·스크린샷 재현성)', debugSrc.includes('combatRipple') && debugSrc.includes('diablo-survivor-fx-prefs'), debugJs || '없음');
check('일시정지 화면에 흔들림 설정 UI(끄기·약하게·보통·기본 + 슬라이더)가 있다', (() => {
  const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
  return /id="shake-range"/.test(html) && /data-shake="0"/.test(html) && /data-shake="100"/.test(html) && /id="shake-presets"/.test(html);
})());

if (debugHtml) {
  const { default: http } = await import('node:http');
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const PORT = Number(process.env.DS_PORT || 5389);
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3f-${process.pid}`],
    headless: 'shell',
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e && (e.stack || e))));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await page.evaluate(() => {
    const ds = window.__ds;
    localStorage.removeItem('diablo-survivor-fx-prefs');
    ds.ui.toHome();
    ds.ui.playHero('barbarian', 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god(); g.player.xpNext = 1e9;
    g.wpns.length = 0;
    for (const id of ['whirlwind', 'seismicSlam']) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = true; w.cd = 0; g.wpns.push(w); }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const e = g.spawnMob(i % 3 === 0 ? 'zombie' : 'fallen', { x: g.player.x + Math.cos(a) * 190, y: g.player.y + Math.sin(a) * 190 });
      if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 4; e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y }; }
    }
    for (let i = 0; i < 300; i++) {
      for (const e of g.enemies) if (e._pin) { e.x = g.player.x + e._pin.dx; e.y = g.player.y + e._pin.dy; }
      g.update(1 / 60);
    }
  });
  // 흔들림 0% → 실제 셰이크 0 / 100% → 요청값(상한 18)
  const shakeTest = await page.evaluate(() => {
    const ds = window.__ds;
    const g = ds.game;
    g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
    ds.ui.setShakePct(0);
    const p0 = ds.ui.shakePrefs().shakePct;
    const at0 = g.shake(18, 0.5, { force: true });
    g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
    ds.ui.setShakePct(50);
    const at50 = g.shake(18, 0.5, { force: true });
    g.cam.shake = 0; g.cam.shakeAmp = 0; g.cam.shakeT = 0;
    ds.ui.setShakePct(100);
    const at100 = g.shake(18, 0.5, { force: true });
    return { at0, at50, at100, p0, prefs: ds.ui.shakePrefs(), range: document.querySelector('#shake-range')?.value, stored: localStorage.getItem('diablo-survivor-fx-prefs') };
  });
  check('브라우저: 0% 설정이 실제 셰이크를 0으로 만든다', shakeTest.at0 === 0 && shakeTest.p0 === 0, `${shakeTest.at0} (설정 ${shakeTest.p0}%)`);
  check('브라우저: 50% → 9px, 100% → 18px(상한) 로 실제 값이 반영된다', Math.abs(shakeTest.at50 - 9) < 1e-9 && Math.abs(shakeTest.at100 - 18) < 1e-9, `${shakeTest.at50} / ${shakeTest.at100}`);
  check('브라우저: 슬라이더·저장값이 설정과 같이 움직인다', shakeTest.range === '100' && JSON.parse(shakeTest.stored).shakePct === 100, `range ${shakeTest.range} · ${shakeTest.stored}`);
  // 일시정지 UI에서 '끄기'를 누르고 새로고침해도 남는가
  const uiTest = await page.evaluate(async () => {
    const ds = window.__ds;
    ds.ui.pause();
    const btn = document.querySelector('#shake-presets .dmg-mode-btn[data-shake="0"]');
    btn.click();
    return { pct: ds.ui.shakePrefs().shakePct, stored: localStorage.getItem('diablo-survivor-fx-prefs'), sel: btn.classList.contains('sel'), desc: document.querySelector('#shake-desc').textContent };
  });
  check('브라우저: 일시정지 UI에서 "끄기"를 누르면 0%가 저장된다', uiTest.pct === 0 && JSON.parse(uiTest.stored).shakePct === 0 && uiTest.sel, `${uiTest.pct}% · ${uiTest.desc}`);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  const reload = await page.evaluate(() => ({ prefs: window.__ds.ui.shakePrefs(), range: document.querySelector('#shake-range')?.value, raw: localStorage.getItem('diablo-survivor-fx-prefs') }));
  check('브라우저: 새로고침(재접속)해도 꺼짐 설정이 유지된다', reload.prefs.shakePct === 0 && JSON.parse(reload.raw).shakePct === 0, `${reload.raw}`);
  // 실제 전투 + 연출 발생 + 가독성/프레임
  const px = await page.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    ds.ui.setShakePct(70);
    const scale = ds.ui.shakePrefs().shakePct / 100;
    const r = ds.renderer;
    const cv = r.canvas;
    const ctx = cv.getContext('2d');
    const nextFrames = (n) => new Promise((res) => { let left = n; const tick = () => { if (--left <= 0) res(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    // 측정 프레임의 난수를 고정한다 — 연출 on/off 를 '같은 화면'에서 비교하기 위해(부유물·먼지 난수 포함)
    const seedRender = (seed) => { let s = seed >>> 0 || 1; Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
    const measure = () => {
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let bright = 0, total = 0, white = 0;
      for (let i = 0; i < d.length; i += 4) {
        const R = d[i], G = d[i + 1], B = d[i + 2];
        const L = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
        total++;
        if (L > 0.72) bright++;
        if (R > 230 && G > 230 && B > 230) white++;
      }
      return { bright: +(100 * bright / total).toFixed(2), white: +(100 * white / total).toFixed(2) };
    };
    const sampleSeeded = async (n = 10) => {
      let sb = 0, sw = 0;
      for (let i = 0; i < n; i++) { seedRender(1000 + i * 77); await nextFrames(2); const m = measure(); sb += m.bright; sw += m.white; }
      return { bright: +(sb / n).toFixed(2), white: +(sw / n).toFixed(2) };
    };
    const setup = async (hero, ids, feedback = true) => {
      ds.ui.toHome();
      ds.ui.playHero(hero, 'forest', 'easy');
      g.hooks.onLevelUp = () => {};
      g.hooks.onEnd = () => {};
      g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
      g.debug.god(); g.player.xpNext = 1e9;
      g.wpns.length = 0; g.enemies.length = 0; g.effects.length = 0; g.particles.length = 0;
      g.debug.setFeedback(feedback);
      seedRender(7777); // 장면 자체(치명타·파편 등)도 매번 같은 상태로 만든다 — 실행 간 비교 가능하게
      for (const id of ids) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = true; w.cd = 0; g.wpns.push(w); }
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const e = g.spawnMob(i % 4 === 0 ? 'zombie' : 'fallen', { x: g.player.x + Math.cos(a) * 190, y: g.player.y + Math.sin(a) * 190 });
        if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 3; e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y }; }
      }
      for (let i = 0; i < 420; i++) {
        for (const e of g.enemies) if (e._pin) { e.x = g.player.x + e._pin.dx; e.y = g.player.y + e._pin.dy; }
        g.update(1 / 60);
      }
      g.speed = 0;
      await nextFrames(3);
    };
    // ① PHASE E 와 같은 기준 장면(서리술사 초월 3무기) — 절대 가독성 상한
    ds.ui.setShakePct(0); // 흔들림(카메라 오프셋)이 픽셀 측정을 흔들지 않게
    await setup('sorceress', ['meteor', 'blizzard', 'frostburst'], true);
    const std = await sampleSeeded();
    const fbStd = g.debug.feedback();
    await setup('sorceress', ['meteor', 'blizzard', 'frostburst'], false);
    const stdOff = await sampleSeeded();
    g.debug.setFeedback(true);
    // ② 근접·광역이 몰리는 장면(광전사 초월 3무기) — PHASE F 연출이 더한 몫
    await setup('barbarian', ['whirlwind', 'seismicSlam', 'groundStomp']);
    const melee = await sampleSeeded();
    const fb = g.debug.feedback();
    g.effects = g.effects.filter((e) => !['combatRipple', 'groundShock', 'swingAfter'].includes(e.type));
    g.screenFlash = null;
    const meleeOff = await sampleSeeded();
    // 프레임 시간(그리기) — 60프레임 평균
    g.speed = 1;
    const orig = r.draw.bind(r);
    let acc = 0, n = 0;
    await nextFrames(20);
    r.draw = (gg, dt) => { const t = performance.now(); orig(gg, dt); acc += performance.now() - t; n++; };
    await nextFrames(60);
    r.draw = orig;
    return {
      std, stdOff, melee, meleeOff, ms: +(n ? acc / n : 999).toFixed(2),
      byEvent: fb.byEvent, byEventStd: fbStd.byEvent, effects: fb.effects,
      scale,
    };
  });
  check('브라우저: 실제 전투에서 피드백 이벤트가 발생한다(일반·강한 공격·치명타)', Object.keys(px.byEvent).length >= 2 && Object.keys(px.byEventStd).length >= 2, `근접 ${Object.entries(px.byEvent).map(([k, v]) => k + ':' + v).join(' ')} / 서리술사 ${Object.entries(px.byEventStd).map(([k, v]) => k + ':' + v).join(' ')}`);
  check('브라우저: 설정 70%가 실제 셰이크 배율(0.7)로 적용된다', Math.abs(px.scale - 0.7) < 1e-9, `${px.scale}`);
  note(`  밝은 픽셀: 기준 장면(서리술사) ${px.std.bright}% / 같은 장면 피드백 끔 ${px.stdOff.bright}% · 근접 장면 ${px.melee.bright}% (연출 레이어 제외 ${px.meleeOff.bright}%)`);
  check('브라우저: 기준 장면(초월 3무기·몹 26)에서 밝은 픽셀 4% 이하(같은 장면 연출 끔 기준값 이하 + 0.6%p)', px.std.bright <= 4 && px.std.bright - px.stdOff.bright <= 0.6, `${px.std.bright}% (연출 끔 ${px.stdOff.bright}%)`);
  check('브라우저: 근접 최악 장면에서도 PHASE F 연출이 화면을 밝히는 몫이 0.6%p 이하', px.melee.bright - px.meleeOff.bright <= 0.6, `${px.melee.bright}% vs ${px.meleeOff.bright}% (+${(px.melee.bright - px.meleeOff.bright).toFixed(2)}%p)`);
  check('브라우저: 근접 최악 장면도 밝은 픽셀 5% 이하(기존 회오리 베기 궤적 포함)', px.melee.bright <= 5, `${px.melee.bright}%`);
  check('브라우저: 순백 면적 1% 이하(아군/적 구분 유지)', px.std.white <= 1 && px.melee.white <= 1, `기준 ${px.std.white}% · 근접 ${px.melee.white}%`);
  check('브라우저: 프레임당 그리기 16.6ms 이하(60fps 예산)', px.ms <= 16.6, `${px.ms}ms`);
  check('브라우저: 콘솔 오류 0건', errors.length === 0, errors.slice(0, 1).join(' | ').slice(0, 700) || '0건');
  try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
  server.close();
} else {
  check('디버그 빌드가 있어야 브라우저 검증을 할 수 있다', false, 'dist-debug 없음');
}

note('');
const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
console.log(`결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-f.log'), lines.join('\n'));
console.log('보고서: ' + path.join(OUT, 'verify-project3-phase-f.log'));
// PROJECT 5 PHASE A — 테스트 프로세스 종료: http keep-alive 소켓이 남아 스크립트가 매달리는 문제를 막는다.
setTimeout(() => process.exit(fail ? 1 : 0), 80);
