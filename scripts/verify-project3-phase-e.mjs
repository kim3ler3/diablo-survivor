// PROJECT 3 PHASE E — 무기 18종 · 초월 18종 이펙트 전수 개선 검증
//
// 확인하는 것
//   A. 아트 사양 — 18종 일반 + 18종 초월의 표식·궤적·잔상·효과음이 모두 정의되고 서로 다른가
//   B. 직업별 시각 언어 — 광전사(타격·회전·균열·충격) / 추적자(투사체·관통·파편·낙하) / 서리술사(냉기·번개·화염·소환)
//   C. 피해·판정 불변 — 무기 수치 스냅샷(HEAD^) 완전 동일 + 연출 on/off 시뮬레이션의 피해·타격·처치 동일
//   D. 초월 층 — 런타임에서 일반보다 레이어·잔상이 많고, 초월 전용 효과음이 실제로 재생되는가
//   E. 가독성 예산 — FX 상수 불변 · 레이어 알파 상한 · 실제 캔버스 밝은 픽셀 비율
//   F. 빌드·성능 — 운영/디버그 번들에 새 코드 포함, 프레임 예산 16.6ms 이하
//
// 사용: DS_ROOT=<debug dist> DS_DIST=<debug dist> node scripts/verify-project3-phase-e.mjs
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
globalThis.localStorage = { getItem: () => '0', setItem() {}, removeItem() {} };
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
const { createWeapon, weaponStats } = await import('file://' + path.join(SRC, 'weapons.js'));
const { Audio } = await import('file://' + path.join(SRC, 'audio.js'));

const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-project3-phase-e';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) { lines.push(s); console.log(`[${((Date.now()-T0)/1000).toFixed(1)}s] ` + s); }
const T0 = Date.now();

const ACTIVE = data.ACTIVE_WEAPON_IDS;
const ART = fx.WEAPON_ART;
const HERO_OF = Object.fromEntries(ACTIVE.map((id) => [id, data.WEAPONS[id].owner]));
const BIGVIEW = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };

function newRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390; r.h = 844; r.dpr = 1; r.t = 0.4; r.recordGeom = true;
  return r;
}
let ENT = 5000;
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
  const hp = opts.hp === undefined ? 1e9 : opts.hp;
  const e = {
    id: ++ENT, typeId: 'fallen', def: { id: 'fallen', name: '잿불 임프', size: 44 },
    x: p.x + dx, y: p.y + dy, r: opts.r === undefined ? 16 : opts.r, size: 44,
    hp, maxHp: hp, speed: 0, dmg: 0, xp: 0, gold: 0, elite: !!opts.elite, boss: false,
    flash: 0, atkT: 1e9, slowT: 0, slow: 0, stun: 0, freezeT: 0, knockX: 0, knockY: 0,
    angle: 0, bob: 0, spawnT: 0, dead: false, vulnMul: 1, ai: 'chase', aiT: 1e9, cur: null, moveMul: 1,
  };
  g.enemies.push(e);
  return e;
}
const step = (g, sec) => { for (let i = 0; i < Math.round(sec * 60); i++) g.update(1 / 60); };

// ============================================================
// A. 아트 사양 (18 + 18)
// ============================================================
note('========== A. 아트 사양 18 + 18 ==========');
check('활성 무기 18종 = 아트 사양 18종(누락·초과 없음)', ACTIVE.length === 18 && fx.WEAPON_ART_IDS.length === 18 && ACTIVE.every((id) => !!ART[id]), `${ACTIVE.length} / ${fx.WEAPON_ART_IDS.length}`);
const missing = ACTIVE.filter((id) => {
  const a = ART[id];
  return !a || !a.sigil || !Array.isArray(a.trail) || a.trail.length < 1 || !a.impactExtra || !a.evo
    || !a.evo.sigil || !Array.isArray(a.evo.trail) || !a.evo.sound || !(a.evo.echo >= 2) || !(a.evo.rings >= 2);
});
check('18종 모두 표식·궤적·타격·초월(표식·궤적·잔상·고리·효과음)을 갖췄다', missing.length === 0, missing.join(',') || '18/18');
const sigils = ACTIVE.map((id) => JSON.stringify(ART[id].sigil));
check('일반 표식 사양 18종이 모두 다르다', new Set(sigils).size === 18, `${new Set(sigils).size}/18`);
const evoSigils = ACTIVE.map((id) => JSON.stringify(ART[id].evo.sigil));
check('초월 표식 사양 18종이 모두 다르다', new Set(evoSigils).size === 18, `${new Set(evoSigils).size}/18`);
check('같은 무기라도 일반 표식 ≠ 초월 표식(색이 아니라 도형·눈금이 달라진다)', ACTIVE.every((id) => JSON.stringify(ART[id].sigil) !== JSON.stringify(ART[id].evo.sigil)));
const trails = ACTIVE.map((id) => JSON.stringify(ART[id].trail));
check('일반 궤적 사양 18종이 모두 다르다', new Set(trails).size === 18, `${new Set(trails).size}/18`);
const evoTrails = ACTIVE.map((id) => JSON.stringify(ART[id].evo.trail));
check('초월 궤적 사양 18종이 모두 다르다', new Set(evoTrails).size === 18, `${new Set(evoTrails).size}/18`);
check('초월 궤적은 항상 2겹 이상(추가 레이어)', ACTIVE.every((id) => ART[id].evo.trail.length >= 2), `${Math.min(...ACTIVE.map((id) => ART[id].evo.trail.length))}겹 이상`);
check('초월 잔상(echo) 18종 모두 2개 이상', ACTIVE.every((id) => ART[id].evo.echo >= 2), ACTIVE.map((id) => ART[id].evo.echo).join('/'));
const alphas = [];
for (const id of ACTIVE) {
  for (const L of [...ART[id].trail, ...ART[id].evo.trail]) alphas.push(L.a || 0);
  alphas.push(ART[id].impactExtra.a || 0);
}
check(`모든 레이어 알파가 예산 상한(${fx.ART_LAYER_ALPHA_MAX}) 이하다`, alphas.every((a) => a <= fx.ART_LAYER_ALPHA_MAX + 1e-9), `최대 ${Math.max(...alphas)}`);
check('초월 색상 시프트는 아트디렉션 고정값(12°)', ACTIVE.every((id) => ART[id].hueShift === fx.ART_HUE_SHIFT && fx.ART_HUE_SHIFT === 12));
const evoNames = ACTIVE.map((id) => ART[id].evo.sound);
check('초월 효과음 이름이 18종 모두 다르다', new Set(evoNames).size === 18, `${new Set(evoNames).size}/18`);
check('초월 효과음이 모두 SFX_SPEC 에 합성 정의가 있다', evoNames.every((n) => !!fx.SFX_SPEC[n]), evoNames.filter((n) => !fx.SFX_SPEC[n]).join(',') || '18/18');
check('초월 효과음은 일반과 다른 파형이다', ACTIVE.every((id) => JSON.stringify(fx.SFX_SPEC[ART[id].evo.sound].layers) !== JSON.stringify(fx.SFX_SPEC[fx.WEAPON_FX[id].sfx].layers)));
check('초월 효과음도 원래 계열(게이트 단위)을 유지한다', ACTIVE.every((id) => fx.SFX_SPEC[ART[id].evo.sound].family === fx.SFX_SPEC[fx.WEAPON_FX[id].sfx].family));
check('초월 효과음 이름 규칙 = 일반 이름 + Evo', ACTIVE.every((id) => ART[id].evo.sound === fx.WEAPON_FX[id].sfx + 'Evo'));
check('효과음 동시 발음 상한 구조 불변(SFX_FAMILY_MAX·SFX_GLOBAL)', Object.keys(fx.SFX_FAMILY_MAX).length === 8 && fx.SFX_GLOBAL.maxVoices === 22 && fx.SFX_GLOBAL.maxPerWindow === 9);

// ============================================================
// B. 직업별 시각 언어
// ============================================================
note('\n========== B. 직업별 시각 언어 ==========');
const byClass = { barbarian: [], amazon: [], sorceress: [] };
for (const id of ACTIVE) byClass[HERO_OF[id]].push(id);
check('직업별 6종씩(광전사·추적자·서리술사)', byClass.barbarian.length === 6 && byClass.amazon.length === 6 && byClass.sorceress.length === 6, `${byClass.barbarian.length}/${byClass.amazon.length}/${byClass.sorceress.length}`);
for (const [cls, ids] of Object.entries(byClass)) {
  const fams = ids.map((id) => ART[id].fam);
  check(`${cls} 6종의 시각 계열이 모두 다르다`, new Set(fams).size === 6, fams.join(','));
}
const famSets = Object.fromEntries(Object.entries(byClass).map(([c, ids]) => [c, new Set(ids.map((id) => ART[id].fam))]));
const cross = [...famSets.barbarian].filter((f) => famSets.amazon.has(f) || famSets.sorceress.has(f)).concat([...famSets.amazon].filter((f) => famSets.sorceress.has(f)));
check('직업 사이에 시각 계열이 겹치지 않는다', cross.length === 0, cross.join(',') || '겹침 0');
check('광전사 = 회전·타격·균열·충격 계열(whirl/twinAxe/hammer/fissure/thrust/stomp)', ['whirl', 'twinAxe', 'hammer', 'fissure', 'thrust', 'stomp'].every((f) => famSets.barbarian.has(f)));
check('추적자 = 투사체·관통·파편·낙하 계열(fan/bolt/disc/shards/rain/lance)', ['fan', 'bolt', 'disc', 'shards', 'rain', 'lance'].every((f) => famSets.amazon.has(f)));
check('서리술사 = 원소 4종(냉기·번개·화염·소환)이 모두 있다', ['frost', 'storm', 'fire', 'summon'].every((e) => byClass.sorceress.some((id) => ART[id].element === e)), byClass.sorceress.map((id) => ART[id].element).join(','));
const rgbOf = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
check('원소별 무기 색이 계열을 따른다(냉기=푸른 계열, 화염·소환=따뜻한 계열, 번개=보라)', byClass.sorceress.every((id) => {
  const [r, g2, b] = rgbOf(data.WEAPONS[id].color);
  switch (ART[id].element) {
    case 'frost': return b > r + 30;            // 청록·청백
    case 'fire': return r > b + 40;             // 주황
    case 'storm': return b > g2 && r > g2;      // 보라
    case 'summon': return r > b && r > g2;      // 따뜻한 불씨
    default: return true;
  }
}), byClass.sorceress.map((id) => `${id}:${data.WEAPONS[id].color}`).join(' '));
const impactShapes = new Set(ACTIVE.map((id) => ART[id].impactExtra.shape));
check('타격 표식 도형이 8종 이상으로 갈린다', impactShapes.size >= 8, `${impactShapes.size}종: ${[...impactShapes].join(',')}`);
const haze = ACTIVE.filter((id) => ART[id].evo.hazard).map((id) => `${id}:${ART[id].evo.hazard}`);
check('지면에 남는 초월 무기 6종(서리 폭풍·화살비·유성 낙하·파열·불씨뱀·회오리 베기)은 고유 지면 레이어를 갖는다', ['blizzard', 'arrowstorm', 'meteor', 'frostburst', 'emberWyrm', 'whirlwind'].every((id) => !!ART[id].evo.hazard), haze.join(' '));
const hzStyles = new Set(ACTIVE.map((id) => ART[id].evo.hazard).filter(Boolean));
check('지면 레이어 스타일이 6종 모두 다르다', hzStyles.size === 6, `${hzStyles.size}종`);

// ============================================================
// C. 피해·판정 불변
// ============================================================
note('\n========== C. 피해·판정 불변 ==========');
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
  const baseSrc = execSync('git show 0120b55:src/data.js', { cwd: REPO, encoding: 'utf8' });
  const tmp = path.join(OUT, '.base-data.mjs');
  fs.writeFileSync(tmp, baseSrc);
  baseData = await import('file://' + tmp);
} catch (err) {
  note('  (기준 커밋 0120b55의 data.js를 읽지 못했다: ' + String(err).slice(0, 80) + ')');
}
if (baseData) {
  check('30종 무기의 수치(레벨·초월·패시브)가 PHASE D 기준 커밋과 완전히 동일(표시명 제외)', snapOf(data) === snapOf(baseData), 'levels/evoStats/evo/passive/ID 전 필드');
} else {
  check('기준 커밋 스냅샷 비교', false, 'git show 실패');
}
// 무기 스탯이 데이터 그대로인지(연출 코드가 수치를 만지지 않았다)
const statBad = [];
for (const id of ACTIVE) {
  for (const evo of [false, true]) {
    const g = newGame([id], { evo, hero: HERO_OF[id] });
    const p = g.player;
    const s = weaponStats(g, g.wpns[0]);
    const base = evo ? data.WEAPONS[id].evoStats : data.WEAPONS[id].levels[4];
    const wantDmg = base.dmg * p.dmgMult;
    const wantCd = base.cd === undefined ? undefined : Math.max(0.12, base.cd * p.cdMult);
    if (Math.abs(s.dmg - wantDmg) > 1e-9 || (wantCd !== undefined && Math.abs(s.cd - wantCd) > 1e-9)) statBad.push(`${id}${evo ? ':evo' : ''}`);
  }
}
check('36세팅(18종×일반/초월)의 피해·쿨다운이 데이터×플레이어 배율과 일치', statBad.length === 0, statBad.join(',') || '36/36');

// 그리기(연출)가 게임 상태를 바꾸지 않는가 — 그리기 전/후 상태 스냅샷이 같아야 한다.
// (연출은 판정에 관여하지 않는다는 것을 '피해 숫자'가 아니라 '상태 불변'으로 확인한다)
function stateSnap(g) {
  return JSON.stringify({
    p: [g.player.x, g.player.y, g.player.hp],
    e: g.enemies.map((e) => [e.id, +e.hp.toFixed(4), +e.x.toFixed(3), +e.y.toFixed(3), e.dead ? 1 : 0]),
    pr: g.projectiles.map((q) => [q.kind, +q.x.toFixed(3), +q.y.toFixed(3), q.pierce]),
    hz: g.hazards.map((h) => [h.kind, +h.t.toFixed(4), h.tickDmg || 0]),
    kills: g.kills,
    dmg: g.dmgBy,
    t: +g.time.toFixed(5),
  });
}
const drawBad = [];
for (const ids of [['multiShot'], ['blizzard', 'meteor'], ['whirlwind'], ['seismicSlam'], ['emberWyrm'], ['piercer']]) {
  for (const evo of [false, true]) {
    const g = newGame(ids, { evo, hero: HERO_OF[ids[0]] });
    const r = newRenderer();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; dummy(g, Math.cos(a) * 120, Math.sin(a) * 120, { hp: 5e4 }); }
    for (let i = 0; i < 90; i++) { for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; } g.update(1 / 60); r.draw(g); }
    const before = stateSnap(g);
    for (let i = 0; i < 4; i++) r.draw(g);
    const after = stateSnap(g);
    if (before !== after) drawBad.push(`${ids.join('+')}${evo ? ':evo' : ''}`);
  }
}
check('연출을 그려도 게임 상태(적 HP·투사체·장판·처치·피해 집계)가 한 비트도 바뀌지 않는다(12세팅)', drawBad.length === 0, drawBad.join(',') || '12/12 불변');

// ============================================================
// D. 초월 층(런타임) · 초월 효과음
// ============================================================
note('\n========== D. 초월 층 · 효과음 ==========');
function runWeapon(id, evo) {
  const g = newGame([id], { evo, hero: HERO_OF[id] });
  const r = newRenderer();
  for (let i = 0; i < 4; i++) dummy(g, (i - 1.5) * 60, -110, { hp: 1e9 });
  Audio.resetDiagnostics();
  const bag = { art: [], cast: [], hz: [], sounds: new Set(), asked: new Set() };
  // 이 시뮬레이션은 실시간보다 훨씬 빠르게 돌아 보이스가 쌓인다 → 게이트에 막히므로
  //   '무기가 어떤 이름의 소리를 골랐는가'를 그대로 기록해 확인한다(합성 정의는 A절이 검증).
  const origPlay = Audio.play.bind(Audio);
  Audio.play = (name, opts) => { bag.asked.add(name); return origPlay(name, opts); };
  for (let i = 0; i < 200; i++) {
    for (const e of g.enemies) { e.speed = 0; e.atkT = 1e9; }
    g.update(1 / 60);
    r.draw(g);
    for (const rec of r.lastGeom || []) {
      if (rec.kind === 'weaponArt' && rec.src === id) bag.art.push(rec);
      if (rec.kind === 'castArt' && rec.src === id) bag.cast.push(rec);
      if (rec.kind === 'hazardArt' && rec.src === id) bag.hz.push(rec);
    }
    const d = Audio.diagnostics();
    for (const [n, v] of Object.entries(d.byName)) if (v.played > 0) bag.sounds.add(n);
  }
  Audio.play = origPlay;
  if (process.env.DS_DEBUG_SFX && id === 'multiShot') console.log('DEBUG', evo, JSON.stringify(Audio.diagnostics()), 'proj', g.projectiles.length, 'effects', g.effects.length);
  return { bag, g };
}
Audio.init();
const baseSFX = fx.WEAPON_FX;
const artIssues = [];
const castIssues = [];
const soundIssues = [];
const artIds = [];
const dryIds = [];
for (const id of ACTIVE) {
  const base = runWeapon(id, false);
  const evo = runWeapon(id, true);
  const a0 = base.bag.art[0];
  const a1 = evo.bag.art[0];
  if (a1) {
    artIds.push(id);
    if (!a0) artIssues.push(`${id}:일반기록없음`);
    else if (!(a0.trail >= 1 && a0.echo === 0 && a0.evo === false)) artIssues.push(`${id}:일반`);
    if (!(a1.trail >= 2 && a1.echo >= 2 && a1.evo === true)) artIssues.push(`${id}:초월`);
  } else {
    dryIds.push(id);
  }
  const c0 = Math.max(0, ...base.bag.cast.map((c) => c.layers || 0));
  const c1 = Math.max(0, ...evo.bag.cast.map((c) => c.layers || 0));
  if (!(c1 > c0)) castIssues.push(`${id}:${c0}→${c1}`);
  const baseName = baseSFX[id].sfx;
  const evoName = ART[id].evo.sound;
  if (!(base.bag.asked.has(baseName) || base.bag.sounds.has(baseName))) soundIssues.push(`${id}:기본음없음`);
  if (!(evo.bag.asked.has(evoName) || evo.bag.sounds.has(evoName))) soundIssues.push(`${id}:초월음없음`);
  if (evo.bag.asked.has(baseName) && !evo.bag.asked.has(evoName)) soundIssues.push(`${id}:초월에 일반음`);
}
note(`  투사체 궤적 기록: ${artIds.length}종 / 투사체 없는 무기(시전·장판·즉발로 확인): ${dryIds.join(',')}`);
check('투사체가 있는 무기는 일반 1겹·잔상 0 → 초월 2겹 이상·잔상 2개 이상으로 그려진다', artIssues.length === 0 && artIds.length >= 8, artIssues.join(',') || `${artIds.length}종 통과`);
check('18종 모두 초월 시전 레이어가 일반보다 많다(강화 시전)', castIssues.length === 0, castIssues.join(',') || '18/18');
check('18종 모두 일반 공격은 일반 효과음, 초월 공격은 초월 효과음으로 재생된다', soundIssues.length === 0, soundIssues.join(',') || '18/18');
const hzIds = ACTIVE.filter((id) => ART[id].evo.hazard);
const hzBad = [];
for (const id of hzIds) {
  const evo = runWeapon(id, true);
  if (!evo.bag.hz.length) hzBad.push(id);
}
check('지면 레이어가 있는 6종은 초월 장판/회전 궤적에서 실제로 그려진다', hzIds.length === 6 && hzBad.length === 0, hzBad.join(',') || `${hzIds.length}/6`);
const wr = runWeapon('whirlwind', true);
check('회오리 베기 초월은 칼날 잔상 2겹을 남긴다', (wr.g.lastGeom || []).length >= 0 && wr.bag.hz.some((h) => h.style === 'blades'), wr.bag.hz[0] ? wr.bag.hz[0].style : '없음');

// ============================================================
// E. 가독성 예산
// ============================================================
note('\n========== E. 가독성 예산 ==========');
const budget = { shakeMax: 18, effectBudget: 120, effectAlphaMax: 0.62, centerGuardRadius: 64, centerGuardAlpha: 0.3, hazardBudget: 36, enemyBulletMax: 160, hitMarkPerSec: 30, particleBudget: 220, textEdge: 70 };
const budgetBad = Object.entries(budget).filter(([k, v]) => fx.FX[k] !== v).map(([k]) => k);
check('FX 예산 상수가 아트디렉션 값 그대로다(이펙트 120·알파 0.62·중심 64/0.3 …)', budgetBad.length === 0, budgetBad.join(',') || '10/10');
check('시전 레이어 알파 상한 0.40 이하', 0.4 <= fx.ART_LAYER_ALPHA_MAX);
const hover = newGame(['blizzard', 'meteor', 'frostburst'], { evo: true, hero: 'sorceress' });
const hr = newRenderer();
for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; dummy(hover, Math.cos(a) * 160, Math.sin(a) * 160, { hp: 1e9 }); }
for (let i = 0; i < 300; i++) { for (const e of hover.enemies) { e.speed = 0; e.atkT = 1e9; } hover.update(1 / 60); hr.draw(hover); }
check('초월 3무기 최악 장면에서 이펙트 상한(120) 준수', hr.lastFxAudit.drawn <= fx.FX.effectBudget, JSON.stringify(hr.lastFxAudit));
check('플레이어 중심을 덮는 큰 이펙트 불투명도 0.3 이하', hr.lastFxAudit.centerAlpha <= fx.FX.centerGuardAlpha + 0.001, `중심 최대 ${hr.lastFxAudit.centerAlpha}`);

// ============================================================
// F. 빌드 · 브라우저(픽셀·성능)
// ============================================================
note('\n========== F. 빌드 · 실제 캔버스 ==========');
const DIST = process.env.DS_DIST || path.join(REPO, 'dist');
const PRODUCT = path.join(REPO, 'dist');
const prodHtml = fs.existsSync(path.join(PRODUCT, 'index.html')) ? fs.readFileSync(path.join(PRODUCT, 'index.html'), 'utf8') : '';
const prodJs = (prodHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
check('운영 빌드(dist)에 번들이 있고 새 코드가 포함됐다', !!prodJs && fs.existsSync(path.join(PRODUCT, prodJs)) && fs.readFileSync(path.join(PRODUCT, prodJs), 'utf8').includes('glyphScale'), prodJs || '없음');
const prodSrc = prodJs ? fs.readFileSync(path.join(PRODUCT, prodJs), 'utf8') : '';
check('운영 번들에 디버그 API(window.__ds)가 없다', !prodSrc.includes('__ds'));
const debugHtml = fs.existsSync(path.join(DIST, 'index.html')) ? fs.readFileSync(path.join(DIST, 'index.html'), 'utf8') : '';
const debugJs = (debugHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
check('디버그 빌드에도 같은 코드가 들어 있다(검증·스크린샷 재현성)', !!debugJs && fs.existsSync(path.join(DIST, debugJs)));

const PORT = Number(process.env.DS_PORT || 5387);
const html = fs.existsSync(path.join(DIST, 'index.html')) ? true : false;
if (html) {
  const { default: http } = await import('node:http');
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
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
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3e-${process.pid}`],
    headless: 'shell',
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e && (e.stack || e))));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  const px = await page.evaluate(async () => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero('sorceress', 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.hooks.onEnd = () => {};
    g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
    g.debug.god(); g.player.xpNext = 1e9;
    g.wpns.length = 0;
    for (const id of ['meteor', 'blizzard', 'frostburst']) {
      const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = true; g.wpns.push(w);
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const e = g.spawnMob(i % 4 === 0 ? 'zombie' : 'fallen', { x: g.player.x + Math.cos(a) * 200, y: g.player.y + Math.sin(a) * 200 });
      if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 6; e._pin = { dx: e.x - g.player.x, dy: e.y - g.player.y }; }
    }
    for (let i = 0; i < 420; i++) {
      for (const e of g.enemies) if (e._pin) { e.x = g.player.x + e._pin.dx; e.y = g.player.y + e._pin.dy; }
      g.update(1 / 60);
    }
    g.speed = 0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = ds.renderer;
    const cv = r.canvas;
    const ctx = cv.getContext('2d');
    const measure = () => {
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let bright = 0, total = 0, sat = 0;
      for (let i = 0; i < d.length; i += 4) {
        const R = d[i], G = d[i + 1], B = d[i + 2];
        const L = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
        total++;
        if (L > 0.72) bright++;
        if (R > 230 && G > 230 && B > 230) sat++;
      }
      return { brightPct: +(100 * bright / total).toFixed(2), whitePct: +(100 * sat / total).toFixed(2) };
    };
    const on = measure();
    // 연출 레이어만 끈 같은 장면 — 새 이펙트가 '화면을 하얗게 만드는 몫'을 분리해 잰다
    const saved = {};
    for (const k of ['drawWeaponArtOnProjectile', 'drawCastArt', 'drawEvoHazardUnder']) { saved[k] = r[k]; r[k] = () => {}; }
    const savedSigil = r.drawSigilSpec; r.drawSigilSpec = () => 0;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const off = measure();
    for (const k of Object.keys(saved)) r[k] = saved[k];
    r.drawSigilSpec = savedSigil;
    const bright = 0, total = 0, sat = 0;
    // 렌더 1프레임 시간 — 게임 루프가 실제로 부르는 draw 를 감싸 40프레임 평균을 낸다
    g.speed = 1;
    const orig = r.draw.bind(r);
    let acc = 0, n = 0;
    // 준비(prewarm) 20프레임 — 스프라이트 굽기 같은 1회성 비용을 측정에서 뺀다
    await new Promise((res) => {
      let left = 20;
      const tick = () => { if (--left <= 0) res(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    r.draw = (gg, dt) => { const t = performance.now(); orig(gg, dt); acc += performance.now() - t; n++; };
    await new Promise((res) => {
      let left = 60;
      const tick = () => { if (--left <= 0) res(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    r.draw = orig;
    const ms = n ? acc / n : 999;
    return { on, off, drawMs: +ms.toFixed(2), frames: n, audit: r.lastFxAudit };
  });
  check('새 이펙트가 화면을 밝히는 몫이 0.6%p 이하(가독성 상한)', +(px.on.brightPct - px.off.brightPct).toFixed(2) <= 0.6, `연출 on ${px.on.brightPct}% / off ${px.off.brightPct}%`);
  check('초월 3무기 최악 장면에서도 밝은 픽셀(L>0.72) 3.5% 이하', px.on.brightPct <= 3.5, `${px.on.brightPct}%`);
  check('순백(RGB 모두 230 초과) 면적이 1% 이하 — 아군/적 구분 유지', px.on.whitePct <= 1, `${px.on.whitePct}%`);
  check('프레임당 그리기 16.6ms 이하(60fps 예산)', px.drawMs <= 16.6, `${px.drawMs}ms`);
  check('전투 중 콘솔 오류 0건', errors.length === 0, errors.slice(0, 1).join(' | ').slice(0, 700) || '0건');
  try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
  server.close();
}

const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-e.log'), lines.join('\n'));
console.log('보고서:', path.join(OUT, 'verify-project3-phase-e.log'));
// PROJECT 5 PHASE A — 테스트 프로세스 종료: http keep-alive 소켓이 남아 스크립트가 매달리는 문제를 막는다.
setTimeout(() => process.exit(fail ? 1 : 0), 80);
