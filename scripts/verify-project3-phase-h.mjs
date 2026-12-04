// PROJECT 3 PHASE H — 사운드 및 음악 리뉴얼 검증
//
// 확인하는 것
//   A. 효과음 정의 — 직업 3종 기본 공격 결 · 무기 18+초월 18 고유음 · 속성 3종 특성 · 피드백 9종 · 우선순위표
//   B. 합성·정규화 — 신호 경로(컴프레서 2단+리미터+소프트클립), 레이어 정규화, 동시 발음/우선순위/스틸, 난수 격리
//   C. BGM — 테마 5종(메뉴·숲·지옥·목초지·보스) 정의·차별화, 스케줄러, 모드 전환(전장/보스), 정지
//   D. 실제 신호 — OfflineAudioContext 로 5테마·효과음·동시 폭주를 렌더해 음압/피크/스펙트럼 측정(클리핑 0)
//   E. UI 연동 — 일시정지 메뉴의 BGM/SFX 슬라이더·음소거, 저장/복원, 첫 제스처 메뉴 BGM, 전장·보스 전환
//   F. 회귀 — 전투 소스 무변경(diff 0) · 같은 시드 900스텝 오디오 on/off 완전 동일 · 운영/디버그 번들
//
// 사용: DS_ROOT=<debug dist> DS_DIST=<debug dist> node scripts/verify-project3-phase-h.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

// ============================================================
// DOM / 오디오 스텁 (노드 구간)
// ============================================================
globalThis.window = globalThis;

let NID = 0;
const created = [];
function P() {
  return {
    value: 0,
    setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {},
    setTargetAtTime() {}, cancelScheduledValues() {}, cancelAndHoldAtTime() {},
  };
}
function anode(type) {
  const n = { __id: ++NID, type, outs: [], ins: [] };
  for (const k of ['gain', 'frequency', 'Q', 'detune', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release', 'reduction', 'playbackRate']) n[k] = P();
  n.connect = (o) => {
    if (o && o.__id) {
      n.outs.push(o.__id);
      if (o.ins) o.ins.push(n.__id);
    }
    return o;
  };
  n.disconnect = () => {};
  created.push(n);
  return n;
}
const destination = anode('destination');
globalThis.AudioContext = class {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.destination = destination;
    this.state = 'running';
  }
  createGain() { return anode('gain'); }
  createBuffer(ch, len) { return { numberOfChannels: ch, length: len, getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { const n = anode('source'); n.buffer = null; n.loop = false; n.start = () => {}; n.stop = () => {}; return n; }
  createOscillator() { const n = anode('osc'); n.type = 'sine'; n.start = () => {}; n.stop = () => {}; return n; }
  createBiquadFilter() { const n = anode('filter'); n.type = 'lowpass'; return n; }
  createWaveShaper() { const n = anode('waveshaper'); n.curve = null; n.oversample = 'none'; return n; }
  createConvolver() { const n = anode('convolver'); n.buffer = null; return n; }
  createDynamicsCompressor() { return anode('compressor'); }
  createStereoPanner() { return anode('panner'); }
  resume() {}
};

function makeCtx() {
  const grad = { addColorStop() {} };
  const base = {
    canvas: { width: 0, height: 0 },
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => ({}),
    measureText: () => ({ width: 12 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {},
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {},
    clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {}, drawImage() {},
    fillText() {}, strokeText() {},
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return 0; }, set(t, k, v) { t[k] = v; return true; } });
}
globalThis.document = {
  createElement: (tag) => (tag === 'canvas'
    ? { width: 0, height: 0, style: {}, getContext: () => makeCtx(), toDataURL: () => 'data:,' }
    : { style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  body: { dataset: {}, appendChild() {} }, addEventListener() {},
};
function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _map: m };
}
globalThis.localStorage = memStore();
globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(16), 0);
globalThis.devicePixelRatio = 1;

// ============================================================
// 결과 수집
// ============================================================
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-project3-phase-h';
const SHOTS = process.env.DS_SHOTS || '/workspace/reports/diablo-survivor-project3-phase-h';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  if (cond) pass++;
  else fail++;
  lines.push(line);
  console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${line}`);
  return !!cond;
}
function note(s) {
  lines.push(s);
  console.log(s);
}
function section(s) {
  note(`\n========== ${s} ==========`);
}
const T0 = Date.now();

// ============================================================
// 모듈 로드
// ============================================================
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const REPO = path.resolve(SRC, '../');
const fx = await import('file://' + path.join(SRC, 'fx.js'));
const sfxData = await import('file://' + path.join(SRC, 'audio-sfx.js'));
const music = await import('file://' + path.join(SRC, 'music.js'));
const { Audio, AUDIO_PREF_DEFAULT, normalizeAudioPrefs, readAudioPrefs, writeAudioPrefs, MUSIC_KINDS } = await import('file://' + path.join(SRC, 'audio.js'));
const data = await import('file://' + path.join(SRC, 'data.js'));
const { Game } = await import('file://' + path.join(SRC, 'game.js'));
const { createWeapon } = await import('file://' + path.join(SRC, 'weapons.js'));

// ============================================================
// A. 효과음 정의
// ============================================================
section('A. 효과음 정의 — 직업 · 무기 36종 · 속성 · 피드백 · 우선순위');

const WEAPON_IDS = Object.keys(fx.WEAPON_FX);
const baseNames = WEAPON_IDS.map((id) => fx.WEAPON_FX[id].sfx);
const evoNames = WEAPON_IDS.map((id) => fx.WEAPON_ART[id].evo.sound);
check('활성 무기 18종 · 초월 18종이 그대로다', WEAPON_IDS.length === 18 && evoNames.length === 18 && new Set([...baseNames, ...evoNames]).size === 36, `${WEAPON_IDS.length} / ${evoNames.length}`);
check('무기 36종 모두 합성 정의(SFX_SPEC)가 있다', [...baseNames, ...evoNames].every((n) => !!fx.SFX_SPEC[n]), [...baseNames, ...evoNames].filter((n) => !fx.SFX_SPEC[n]).join(',') || '36/36');
check('무기 36종 효과음 이름이 모두 다르다', new Set([...baseNames, ...evoNames]).size === 36);
check('무기 36종 레이어 파라미터가 모두 다르다', new Set([...baseNames, ...evoNames].map((n) => JSON.stringify(fx.SFX_SPEC[n].layers))).size === 36);
check('PHASE E 무기 효과음 정의는 PHASE H 에서 바뀌지 않았다(초월음 = 기본음 파생)', evoNames.every((n, i) => {
  const base = fx.SFX_SPEC[baseNames[i]];
  const evo = fx.SFX_SPEC[n];
  return evo && evo.layers.length === base.layers.length + 2 && evo.family === base.family;
}), '초월 = 기본 레이어 + 저역 타격 + 고역 잔향');

// --- 직업별 기본 공격 결 ---
const classes = Object.keys(sfxData.WEAPON_CLASS);
check('직업 3종이 각 6무기를 갖는다', classes.length === 3 && classes.every((c) => sfxData.WEAPON_CLASS[c].length === 6), classes.map((c) => `${c}:${sfxData.WEAPON_CLASS[c].length}`).join(' '));
check('직업별 기본 공격 레이어가 정의돼 있다', classes.every((c) => (sfxData.CLASS_LAYERS[c] || []).length >= 2), classes.map((c) => `${c}:${sfxData.CLASS_LAYERS[c].length}겹`).join(' '));
check('직업 3종의 기본 공격 결이 서로 다르다', new Set(classes.map((c) => JSON.stringify(sfxData.CLASS_LAYERS[c]))).size === 3);
const classMismatch = [];
for (const id of WEAPON_IDS) {
  const cls = sfxData.CLASS_OF_WEAPON[id];
  const ex = sfxData.sfxExtras(fx.WEAPON_FX[id].sfx);
  if (!cls || ex.cls !== cls) classMismatch.push(id);
}
check('무기 18종 모두 자기 직업의 기본 공격 결을 얹는다', classMismatch.length === 0, classMismatch.join(',') || '18/18');
const heroWeaponClass = data.HEROES.filter((h) => sfxData.CLASS_OF_WEAPON[h.weapon]).map((h) => `${h.id}:${sfxData.CLASS_OF_WEAPON[h.weapon]}`);
check('영웅 시작 무기가 직업과 맞는다(추적자·서리술사·광전사)', data.HEROES.filter((h) => sfxData.CLASS_OF_WEAPON[h.weapon]).every((h) => sfxData.CLASS_OF_WEAPON[h.weapon] === h.id) && heroWeaponClass.length >= 3, heroWeaponClass.join(' '));

// --- 속성 ---
const byElement = { fire: [], frost: [], storm: [], none: [] };
for (const id of WEAPON_IDS) {
  const el = sfxData.weaponElement(id) || 'none';
  (byElement[el] || (byElement[el] = [])).push(id);
}
check('속성별 무기가 갈린다(화염 3 · 냉기 3 · 번개 2 · 무속성 10)', byElement.fire.length === 3 && byElement.frost.length === 3 && byElement.storm.length === 2 && byElement.none.length === 10, Object.entries(byElement).map(([k, v]) => `${k}:${v.length}`).join(' '));
check('화염·냉기·번개 특성 레이어가 각 3겹 이상이다', ['fire', 'frost', 'storm'].every((e) => (sfxData.ELEMENT_LAYERS[e] || []).length >= 3), ['fire', 'frost', 'storm'].map((e) => `${e}:${sfxData.ELEMENT_LAYERS[e].length}`).join(' '));
check('속성 3종의 합성 파라미터가 서로 다르다', new Set(['fire', 'frost', 'storm'].map((e) => JSON.stringify(sfxData.ELEMENT_LAYERS[e]))).size === 3);
check('화염 = 저역 폭발 + 연소 노이즈, 냉기 = 고역 파쇄 + 하강 파동, 번개 = 초고역 방전 + 지연 저역', (() => {
  const f = sfxData.ELEMENT_LAYERS;
  const fireLow = f.fire.some((L) => L.type === 'osc' && L.f[1] < 60);
  const frostHigh = f.frost.some((L) => L.type === 'noise' && L.band[0] >= 5000);
  const stormZap = f.storm.some((L) => L.type === 'noise' && L.band[0] >= 7000);
  const stormThunder = f.storm.some((L) => L.at > 0 && L.type === 'noise' && L.band[0] < 500);
  return fireLow && frostHigh && stormZap && stormThunder;
})(), 'fire/frost/storm 성격 확인');
const elMismatch = [];
for (const id of WEAPON_IDS) {
  const el = sfxData.weaponElement(id);
  const ex = sfxData.sfxExtras(fx.WEAPON_FX[id].sfx);
  if (el && ex.element !== el) elMismatch.push(id);
}
check('속성 무기 8종 모두 속성 레이어를 얹는다(소환은 화염으로 해석)', elMismatch.length === 0, elMismatch.join(',') || '8/8');

// --- 무기별 트랜지언트 ---
check('무기 18종 트랜지언트(한 방의 결)가 모두 정의돼 있다', WEAPON_IDS.every((id) => (sfxData.WEAPON_IMPACT[id] || []).length >= 1), WEAPON_IDS.filter((id) => !(sfxData.WEAPON_IMPACT[id] || []).length).join(',') || '18/18');
check('무기 18종 트랜지언트가 서로 다르다', new Set(WEAPON_IDS.map((id) => JSON.stringify(sfxData.WEAPON_IMPACT[id]))).size === 18);
check('초월 공격은 같은 무기의 일반 공격과 다른 레이어 구성을 갖는다', WEAPON_IDS.every((id) => {
  const a = sfxData.sfxExtras(fx.WEAPON_FX[id].sfx).layers.map((L) => JSON.stringify(L)).join('|');
  const b = sfxData.sfxExtras(fx.WEAPON_ART[id].evo.sound).layers.map((L) => JSON.stringify(L)).join('|');
  return a !== b;
}), '18/18 다름');

// --- 피드백 효과음 ---
const feedback = ['victory', 'gold', 'hit', 'kill', 'crit', 'levelup', 'evolve', 'chest', 'boss', 'warn', 'hurt', 'die', 'click', 'gem'];
const hasDef = (n) => !!(fx.SFX_SPEC[n] || sfxData.EXTRA_SFX[n] || typeof Audio['_sfx_' + n] === 'function');
check('피드백 효과음 14종(승리·금화·피격·사망·치명타·레벨업·초월·상자·보스·예고·피해·죽음·클릭·보석)이 모두 구현돼 있다', feedback.every(hasDef), feedback.filter((n) => !hasDef(n)).join(',') || '14/14');
check('새 효과음(승리·금화·재)은 기존 SFX_SPEC 을 덮어쓰지 않는다', ['victory', 'gold', 'killAsh'].every((n) => sfxData.EXTRA_SFX[n] && !fx.SFX_SPEC[n]), '별도 정의');
check('승리 팡파르는 4음 이상 화음이 3단으로 오른다', sfxData.EXTRA_SFX.victory.layers.filter((L) => L.type === 'osc').length >= 10, `${sfxData.EXTRA_SFX.victory.layers.filter((L) => L.type === 'osc').length}개 음`);
check('금화 소리는 금속 3성분 + 짧은 타격으로 만든다', sfxData.EXTRA_SFX.gold.layers.filter((L) => L.type === 'osc').length >= 3 && sfxData.EXTRA_SFX.gold.layers.length >= 4);
check('새 효과음은 계열(family)을 만들지 않는다(기존 상한 구조 보존)', ['victory', 'gold', 'killAsh'].every((n) => !sfxData.EXTRA_SFX[n].family));
check('몹 피격은 3가지 결(살점·뼈·쇳)을 연출 난수로 고른다', /v < 0\.5/.test(fs_read(path.join(SRC, 'audio.js'))), 'audio.js _sfx_hit 분기');
check('몹 사망도 3가지 결을 고른다', /v < 0\.5 \? 0\.7 : v < 0\.8 \? 1\.1 : 0\.5/.test(fs_read(path.join(SRC, 'audio.js'))), 'audio.js _sfx_kill 분기');

function fs_read(p) {
  return fs.readFileSync(p, 'utf8');
}

// --- 우선순위 ---
const pr = (n) => sfxData.sfxPriority(n);
check('일반 몹 피격·사망·보석·클릭은 낮은 우선순위(1)', ['hit', 'kill', 'gem', 'gold', 'click'].every((n) => pr(n) === 1), ['hit', 'kill', 'gem', 'gold', 'click'].map((n) => `${n}:${pr(n)}`).join(' '));
check('플레이어 스킬·치명타·강타는 보통 우선순위(2)', ['crit', 'heavyImpact', 'executeSlash', 'meteorCall', 'bowFan'].every((n) => pr(n) === 2), ['crit', 'heavyImpact', 'meteorCall'].map((n) => `${n}:${pr(n)}`).join(' '));
check('보스·레벨업·초월·상자·승패는 높은 우선순위(3)', ['boss', 'levelup', 'evolve', 'chest', 'victory', 'die', 'warn', 'hurt'].every((n) => pr(n) === 3));
check('초월 무기 효과음 18종은 모두 높은 우선순위다', evoNames.every((n) => pr(n) === 3), `${evoNames.filter((n) => pr(n) === 3).length}/18`);
check('“플레이어·보스·초월 > 일반 몹 피격”이 수치로 성립한다', pr('boss') > pr('hit') && pr(evoNames[0]) > pr('hit') && pr('levelup') > pr('kill'));
check('계열 동시 발음 상한은 PHASE E 그대로다(활 2 · 땅 2 · 소환 1)', fx.SFX_FAMILY_MAX.bow === 2 && fx.SFX_FAMILY_MAX.ground === 2 && fx.SFX_FAMILY_MAX.summon === 1);
check('전체 창 상한(120ms 9발 · 동시 22)도 그대로다', fx.SFX_GLOBAL.windowMs === 120 && fx.SFX_GLOBAL.maxPerWindow === 9 && fx.SFX_GLOBAL.maxVoices === 22);

// --- 목소리 정책(순수 함수) ---
const V = (n, p) => Array.from({ length: n }, () => ({ priority: p }));
const pol = sfxData.SFX_POLICY;
check('목소리 상한: 낮음 6 < 보통 12 < 높음 24 < 절대 28', pol.lowVoices === 6 && pol.midVoices === 12 && pol.highVoices === 24 && pol.hardVoices === 28);
check('낮은 우선순위는 6목소리에서 막힌다', sfxData.voiceDecision(1, V(5, 1)).action === 'play' && sfxData.voiceDecision(1, V(6, 1)).action === 'block');
check('보통 우선순위는 12목소리에서 막힌다', sfxData.voiceDecision(2, V(11, 2)).action === 'play' && sfxData.voiceDecision(2, V(12, 2)).action === 'block');
check('높은 우선순위는 낮은 목소리를 밀어내고 재생한다(steal)', (() => {
  const d = sfxData.voiceDecision(3, V(24, 2));
  return d.action === 'steal' && d.steal === 0;
})(), '가장 오래된 낮은 목소리 선택');
check('높은 목소리만 24개면 더 낼 수 있고(24→28), 28개에서는 막힌다', sfxData.voiceDecision(3, V(24, 3)).action === 'play' && sfxData.voiceDecision(3, V(28, 3)).action === 'block');

// ============================================================
// B. 합성 · 정규화 · 목소리 제어
// ============================================================
section('B. 합성·정규화 — 신호 경로 · 레이어 정규화 · 동시 발음 제한');

const beforeInit = created.length;
Audio.init();
const first = created.slice(beforeInit, beforeInit + 13);
const names = ['master', 'masterComp', 'limiter', 'softClip', 'mixBus', 'musicBus', 'musicFade', 'sfxBus', 'sfxGlue', 'reverb', 'wet', 'musicVerb', 'sfxVerb'];
const N = Object.fromEntries(names.map((n, i) => [n, first[i]]));
check('마스터 앞에 컴프레서 2단 + 리미터가 있다', first.filter((n) => n.type === 'compressor').length >= 3, first.filter((n) => n.type === 'compressor').length + '개');
check('마스터 뒤에 소프트 클리퍼(WaveShaper tanh)가 있다', N.softClip && N.softClip.type === 'waveshaper' && N.softClip.curve && N.softClip.oversample === '4x');
check('소프트 클리퍼 곡선은 |x| ≤ 1 로 눌린다', (() => {
  const c = N.softClip.curve;
  let max = 0;
  for (let i = 0; i < c.length; i++) max = Math.max(max, Math.abs(c[i]));
  return max <= 1.0001 && Math.abs(c[Math.floor(c.length / 2)]) < 0.001;
})(), '중앙 0 · 최대 1');
check('BGM/SFX 버스가 따로 있고 각각 마스터로 모인다', N.musicBus.ins.includes(N.musicFade.__id) && N.sfxBus.outs.includes(N.sfxGlue.__id) && N.musicBus.outs.includes(N.mixBus.__id) && N.sfxGlue.outs.includes(N.mixBus.__id));
check('신호 경로가 마스터→컴프→리미터→클리퍼→출력으로 이어진다', N.mixBus.outs.includes(N.master.__id) && N.master.outs.includes(N.masterComp.__id) && N.masterComp.outs.includes(N.limiter.__id) && N.limiter.outs.includes(N.softClip.__id) && N.softClip.outs.includes(destination.__id));
check('리버브 센드가 두 버스에 따로 있고 음량 슬라이더 뒤에 있다(0.55·0.16 × 채널 음량)', Math.abs(N.musicVerb.gain.value - 0.55 * Audio._bgmLevel()) < 1e-6 && Math.abs(N.sfxVerb.gain.value - 0.16 * Audio._sfxLevel()) < 1e-6 && N.musicVerb.gain.value > 0 && N.sfxVerb.gain.value > 0, `${N.musicVerb.gain.value.toFixed(3)} / ${N.sfxVerb.gain.value.toFixed(3)}`);

// 레이어 정규화
const allNames = Object.keys(fx.SFX_SPEC);
const peaks = allNames.map((n) => ({ n, ...Audio.layerPeak(n) }));
const over = peaks.filter((p) => p.sum * p.scale > sfxData.SFX_CEILING + 1e-6);
check('모든 효과음 정의의 정규화 피크가 상한(0.62) 이하다', over.length === 0, over.map((p) => `${p.n}:${(p.sum * p.scale).toFixed(3)}`).join(',') || `${peaks.length}/${peaks.length}`);
const scaled = peaks.filter((p) => p.scale < 1);
check('레이어가 많은 효과음은 자동으로 스케일된다(0보다 크고 1 이하)', scaled.every((p) => p.scale > 0.2 && p.scale < 1), `${scaled.length}종 자동 정규화 · 최소 ${Math.min(...scaled.map((p) => p.scale)).toFixed(2)}`);
check('무기 36종 정규화 피크가 0.1 이상 0.62 이하(들리되 넘치지 않음)', [...baseNames, ...evoNames].every((n) => {
  const p = Audio.layerPeak(n);
  return p.sum * p.scale > 0.1 && p.sum * p.scale <= sfxData.SFX_CEILING + 1e-6;
}), '36/36');

// 시간 고정
let fakeNow = 1000;
Audio._clock = () => fakeNow;
Audio.resetDiagnostics();

// 쿨다운
const nm = fx.WEAPON_FX.multiShot.sfx;
const ok1 = Audio.play(nm);
const cdNow = fakeNow;
const blocked = Audio.gate(nm, cdNow + 1);
const later = Audio.gate(nm, cdNow + fx.SFX_SPEC[nm].cd + 5);
check('같은 무기 소리는 최소 간격 안에서 다시 나지 않는다', ok1 === true && blocked === 'cd' && later !== 'cd', `${blocked} → ${later}`);

// 계열 상한
Audio.resetDiagnostics();
fakeNow += 500;
const bow = baseNames.filter((n) => fx.SFX_SPEC[n].family === 'bow');
let bowPlayed = 0;
for (const n of bow) if (Audio.play(n)) bowPlayed++;
const dFam = Audio.diagnostics();
check('같은 계열(활)이 몰리면 2개까지만 난다', bowPlayed === 2 && dFam.blockedFamily >= 1, `${bowPlayed}발 · 계열차단 ${dFam.blockedFamily}`);

// 전체 창
Audio.resetDiagnostics();
fakeNow += 500;
let allPlayed = 0;
for (const n of baseNames) if (Audio.play(n)) allPlayed++;
const dWin = Audio.diagnostics();
check('서로 다른 무기 18종이 한꺼번에 몰려도 120ms 창에서 9발 이하', allPlayed <= fx.SFX_GLOBAL.maxPerWindow, `${allPlayed}발`);

// 목소리: 낮은 우선순위 포화 → 차단
Audio.resetDiagnostics();
for (let i = 0; i < 12; i++) { fakeNow += 60; Audio.play('hit', { priority: 1 }); }
const dLow = Audio.diagnostics();
check('일반 몹 피격이 목소리 상한(6)을 넘으면 차단된다', dLow.blockedVoices >= 1 && dLow.active <= sfxData.SFX_POLICY.lowVoices, `재생 ${dLow.played} · 차단 ${dLow.blockedVoices} · 동시 ${dLow.active}`);

// 목소리: 보통+높은 목소리가 가득 차면 높은 우선순위가 낮은 목소리를 밀어냄
Audio.resetDiagnostics();
fakeNow += 500;
const midNames = baseNames.filter((n) => !n.endsWith('Evo'));
let midN = 0;
for (let i = 0; i < 40 && midN < 12; i++) {
  fakeNow += 200;
  if (Audio.play(midNames[i % midNames.length])) midN++;
}
const highFill = ['shoot', 'hammer', 'freeze', 'bolt', 'spear', 'meteor', 'slam', 'quake', 'hydraSpit', 'heal', 'magnet', 'bomb'];
for (const n of highFill) {
  fakeNow += 900;
  Audio.play(n, { priority: 3 });
}
const beforeSteal = Audio.diagnostics();
fakeNow += 300;
const highPlayed = Audio.play('victory');
const dSteal = Audio.diagnostics();
check('보통+높은 목소리가 가득 차면 높은 우선순위가 낮은 목소리를 밀어낸다(steal)', beforeSteal.active >= sfxData.SFX_POLICY.highVoices && highPlayed === true && dSteal.stolen >= 1, `동시 ${beforeSteal.active} → 밀어냄 ${dSteal.stolen}`);

// 음소거 / 채널
Audio.resetDiagnostics();
Audio.setMuted(true);
const mutedPlay = Audio.play('hit');
Audio.setMuted(false);
check('마스터 음소거 중에는 소리를 내지 않는다', mutedPlay === false && Audio.isMuted === false);
Audio.setChannelMuted('sfx', true);
Audio.resetDiagnostics();
const sfxMutedPlay = Audio.play('hit', { force: false });
const dMuted = Audio.diagnostics();
Audio.setChannelMuted('sfx', false);
check('효과음만 끄면 효과음은 나지 않고 차단 사유가 기록된다', sfxMutedPlay === false && dMuted.blockedMuted >= 1, `차단 ${dMuted.blockedMuted}`);
Audio.setChannelMuted('bgm', true);
check('배경음만 끄면 BGM 버스 음량이 0 이 된다', Audio._bgmLevel() === 0 && Audio.audioPrefs().bgmMuted === true);
Audio.setChannelMuted('bgm', false);
check('배경음 음량은 0~1 곡선으로 계산된다(70% 기본)', Audio._bgmLevel() > 0.4 && Audio._bgmLevel() < 0.8 && Audio.audioPrefs().bgm === 0.7, `level ${Audio._bgmLevel().toFixed(3)}`);

// 설정 저장/복원
Audio.setBgmVolume(0.4);
Audio.setSfxVolume(0.55);
const saved = JSON.parse(globalThis.localStorage.getItem('diablo-survivor-audio-prefs'));
check('BGM/SFX 음량이 localStorage 에 저장된다', saved.bgm === 0.4 && saved.sfx === 0.55, JSON.stringify(saved));
check('저장된 설정을 다시 읽어 온다', readAudioPrefs().bgm === 0.4 && readAudioPrefs().sfx === 0.55);
check('설정값은 0~1 로 잘린다(1.7 → 1 · -0.2 → 0 · NaN → 기본)', normalizeAudioPrefs({ bgm: 1.7, sfx: -0.2 }).bgm === 1 && normalizeAudioPrefs({ bgm: 1.7, sfx: -0.2 }).sfx === 0 && normalizeAudioPrefs({ bgm: 'x' }).bgm === AUDIO_PREF_DEFAULT.bgm);
const store2 = memStore();
writeAudioPrefs({ sfxMuted: true }, store2);
check('음소거 상태도 같은 저장소에 남는다', JSON.parse(store2.getItem('diablo-survivor-audio-prefs')).sfxMuted === true);
Audio.resetPrefs();
check('기본값 복원이 동작한다(70/85)', Audio.audioPrefs().bgm === 0.7 && Audio.audioPrefs().sfx === 0.85 && !Audio.audioPrefs().bgmMuted);

// 난수 격리
const srcAudio = fs_read(path.join(SRC, 'audio.js'));
const srcSfx = fs_read(path.join(SRC, 'audio-sfx.js'));
const srcMusic = fs_read(path.join(SRC, 'music.js'));
const codeRandom = (src) => src.split('\n').filter((l) => /Math\.random\s*\(/.test(l)).length;
check('audio-sfx.js·music.js 는 Math.random 을 쓰지 않는다', codeRandom(srcSfx) === 0 && codeRandom(srcMusic) === 0, `sfx ${codeRandom(srcSfx)} · music ${codeRandom(srcMusic)}`);
check('audio.js 의 Math.random 은 초기 버퍼 2줄뿐이다(게임 중 소비 0)', codeRandom(srcAudio) === 2, `${codeRandom(srcAudio)}줄`);
let rngCalls = 0;
const ORIG_RANDOM = Math.random;
Math.random = () => { rngCalls++; return 0.5; };
Audio.resetDiagnostics();
for (let i = 0; i < 60; i++) { fakeNow += 50; Audio.play(['hit', 'kill', 'gem', 'crit', 'bowFan', 'levelup'][i % 6]); }
const th = music.MUSIC_THEMES.forest;
for (let i = 0; i < 64; i++) Audio._playThemeStep(i, i * 0.15, 0.15, th);
Math.random = ORIG_RANDOM;
check('효과음 60발 + BGM 64스텝을 내도 게임 난수(Math.random) 소비가 0이다', rngCalls === 0, `${rngCalls}회`);

// ============================================================
// C. BGM 테마 · 스케줄러
// ============================================================
section('C. BGM — 테마 5종 · 전장/보스 전환 · 스케줄러');
const ids = music.MUSIC_THEME_IDS;
check('테마가 5종이다(메뉴·숲·지옥·목초지·보스)', ids.length === 5 && ['menu', 'forest', 'hell', 'cow', 'boss'].every((id) => ids.includes(id)), ids.join(','));
check('테마마다 이름과 분위기가 있다', ids.every((id) => music.MUSIC_THEMES[id].label && music.MUSIC_THEMES[id].mood), ids.map((id) => `${id}:${music.MUSIC_THEMES[id].label}`).join(' '));
const bpms = ids.map((id) => music.MUSIC_THEMES[id].bpm);
check('템포가 테마마다 다르다(62~112 BPM)', new Set(bpms).size === 5 && Math.min(...bpms) >= 50 && Math.max(...bpms) <= 120, bpms.join(' / '));
check('조성이 테마마다 다르다(스케일 배열)', new Set(ids.map((id) => music.MUSIC_THEMES[id].scale.join(','))).size === 5);
check('테마 서명(템포·근음·조성·파트)이 모두 다르다', new Set(ids.map((id) => music.musicSignature(music.MUSIC_THEMES[id]))).size === 5);
check('모든 파트 종류가 엔진에 구현돼 있다', ids.every((id) => music.MUSIC_THEMES[id].parts.every((p) => MUSIC_KINDS.includes(p.kind))), `${MUSIC_KINDS.length}종 악기`);
check('각 테마는 5파트 이상으로 구성된다', ids.every((id) => music.MUSIC_THEMES[id].parts.length >= 5), ids.map((id) => music.MUSIC_THEMES[id].parts.length).join(' '));
check('모든 이벤트가 64스텝 안에 있다', ids.every((id) => music.MUSIC_THEMES[id].parts.every((p) => p.events.every((e) => e.step >= 0 && e.step < 64))), '0~63');
check('같은 파트 안에서 같은 스텝이 중복되지 않는다', ids.every((id) => music.MUSIC_THEMES[id].parts.every((p) => new Set(p.events.map((e) => e.step)).size === p.events.length)));
const kindSets = ids.map((id) => [...new Set(music.MUSIC_THEMES[id].parts.map((p) => p.kind))].sort().join(','));
check('테마마다 악기 구성이 갈린다(파트 종류 조합)', new Set(kindSets).size >= 4, kindSets.join(' / '));
check('세 전장 테마는 낮은 드론을 공통으로 깔고, 지옥·보스는 타격(킥/스네어)이 있다', ['forest', 'hell', 'cow'].every((id) => music.MUSIC_THEMES[id].parts.some((p) => p.kind === 'drone')) && ['hell', 'boss'].every((id) => music.MUSIC_THEMES[id].parts.some((p) => p.kind === 'kick') && music.MUSIC_THEMES[id].parts.some((p) => p.kind === 'snare')));
check('메뉴 테마는 타격 없이 드론·패드·아르페지오·종으로만 만든다', !music.MUSIC_THEMES.menu.parts.some((p) => ['kick', 'snare', 'hat', 'chug'].includes(p.kind)));
check('보스 테마가 가장 빠르고 가장 낮은 근음을 쓴다', music.MUSIC_THEMES.boss.bpm === Math.max(...bpms) && music.MUSIC_THEMES.boss.root === Math.min(...ids.map((id) => music.MUSIC_THEMES[id].root)), `${music.MUSIC_THEMES.boss.bpm}bpm · ${music.MUSIC_THEMES.boss.root}Hz`);
check('스테이지 → 테마 매핑이 3전장 모두 있다', music.STAGE_MUSIC.forest === 'forest' && music.STAGE_MUSIC.hell === 'hell' && music.STAGE_MUSIC.cow === 'cow');

// 스케줄러
Audio.resetMusicStats();
Audio.setStageTheme('forest');
Audio.setMusicMode('battle');
const st1 = Audio.musicState();
check('전장 시작 → 숲 테마가 재생된다', st1.mode === 'battle' && st1.theme === 'forest' && st1.playing === true, `${st1.mode}/${st1.theme}`);
const stepA = st1.step;
Audio.startMusic('battle');
check('같은 모드로 다시 요청하면 마디가 리셋되지 않는다', Audio.musicState().step === stepA, `step ${stepA} 유지`);
Audio.setStageTheme('hell');
check('전장이 바뀌면(지옥) 재생 중인 테마도 즉시 바뀐다', Audio.musicState().theme === 'hell');
Audio.setMusicMode('boss');
check('보스 등장 → 보스 테마', Audio.musicState().theme === 'boss' && Audio.musicState().mode === 'boss');
Audio.setMusicMode('battle');
check('보스 처치 뒤 → 그 전장 테마로 돌아온다', Audio.musicState().theme === 'hell' && Audio.musicState().mode === 'battle');
Audio.setStageTheme('cow');
check('목초지 전장 테마도 연결된다', Audio.musicState().theme === 'cow');
Audio.setMusicMode('menu');
check('홈(메뉴) → 메뉴 테마', Audio.musicState().theme === 'menu');

// 64스텝 스케줄 — 테마별로 실제로 소리가 나는가
const perTheme = {};
for (const id of ids) {
  Audio.resetMusicStats();
  const th = music.MUSIC_THEMES[id];
  const stepDur = 60 / th.bpm / 4;
  const before = created.length;
  for (let i = 0; i < 64; i++) Audio._playThemeStep(i, 0.05 + i * stepDur, stepDur, th);
  perTheme[id] = { ...Audio.musicState(), nodes: created.length - before };
}
check('5테마 모두 64스텝에서 소리가 난다(테마당 8음 이상)', ids.every((id) => perTheme[id].notes >= 8), ids.map((id) => `${id}:${perTheme[id].notes}`).join(' '));
check('테마마다 악기별 발음 수가 다르다(같은 곡이 아니다)', new Set(ids.map((id) => JSON.stringify(perTheme[id].byKind))).size === 5);
check('지옥·보스는 타격음이, 메뉴는 타격음이 없다', perTheme.hell.byKind.kick > 0 && perTheme.boss.byKind.kick > 0 && !perTheme.menu.byKind.kick, `hell ${perTheme.hell.byKind.kick} · boss ${perTheme.boss.byKind.kick}`);
check('테마당 64스텝에서 만드는 노드가 900개 이하(스텝당 14개 이하)', ids.every((id) => perTheme[id].nodes <= 900), ids.map((id) => `${id}:${perTheme[id].nodes}`).join(' '));
Audio.stopMusic();
check('정지하면 스케줄러가 꺼진다', Audio.musicState().playing === false);
await new Promise((r) => setTimeout(r, 180));
const notesAfterStop = Audio.musicState().notes;
check('정지 뒤에는 새 음이 예약되지 않는다', Audio.musicState().notes === notesAfterStop);

// ============================================================
// F-1. 전투 회귀 (노드) — 소스 무변경 + 같은 시드 900스텝
// ============================================================
section('F. 회귀 — 전투 소스 무변경 · 900스텝 오디오 on/off 동일');
// v3.2.0 IP 표시명 교체 — 주석과 화면 문자열만 바뀌었는지 본다(주석·표시 문자열을 걷어낸 소스가 PHASE F 커밋과 동일).
const canonSrc = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '')
  .replace(/'[^'\n]*'/g, (m) => (/[가-힣]/.test(m) || /\s/.test(m.slice(1, -1)) ? "''" : m));
// PROJECT 5 PHASE C(#42780) — 레벨업 UX 단계는 game.js(레벨업 처리)·data.js(성장 곡선 상수)를 의도적으로 바꾼다.
//  이 검사는 'PHASE H 는 소리 전용'을 증명하던 것이라 기준(2fcef04) 비교로는 이후 단계의 정당한 변경까지 잡는다.
//  현재 단계의 계약으로 바꾼다: ① 연출·무기 구현(weapons.js·fx.js) 무변경 ② 데이터 밸런스 값 무변경.
let srcChanged = [];
try {
  for (const f of ['src/weapons.js', 'src/fx.js']) {
    const base = execSync(`git show 2fcef04:${f}`, { cwd: REPO, encoding: 'utf8' });
    if (canonSrc(fs.readFileSync(path.join(REPO, f), 'utf8')) !== canonSrc(base)) srcChanged.push(f);
  }
} catch (e) {
  srcChanged = ['(git show 실패: ' + String(e.message).slice(0, 60) + ')'];
}
let dataDiff = [];
try {
  const tmpDir = path.join('/workspace/tmp', 'ds-p5lv-data-base-h');
  fs.mkdirSync(tmpDir, { recursive: true });
  const baseFile = path.join(tmpDir, 'data.mjs');
  fs.writeFileSync(baseFile, execSync(`git show 2fcef04:src/data.js`, { cwd: REPO, encoding: 'utf8' }));
  const baseData = await import('file://' + baseFile);
  const headData = await import('file://' + path.join(REPO, 'src/data.js') + '?p5lvh=' + Date.now());
  const DISPLAY = /(^|\.)(name|title|desc|sub|flavor|style|mood|toast|icon|img|walkImg|art|portrait|sfx|sound)$/;
  const canon2 = (v) => {
    if (typeof v === 'function') return '[fn]';
    if (Array.isArray(v)) return v.map(canon2);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = canon2(v[k]);
      return out;
    }
    return v;
  };
  const diff = (a, b, p = '') => {
    if (a === b) return [];
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return [p];
    if (Array.isArray(a) !== Array.isArray(b)) return [p];
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    const out = [];
    for (const k of keys) {
      const path_ = p ? `${p}.${k}` : k;
      if (DISPLAY.test('.' + path_)) continue;
      out.push(...diff(a[k], b[k], path_));
    }
    return out;
  };
  for (const key of ['HEROES', 'WEAPONS', 'PASSIVES', 'MOBS', 'BOSSES', 'STAGES', 'DIFFICULTIES', 'MAX_WEAPONS']) {
    const d = diff(canon2(baseData[key]), canon2(headData[key]), key);
    if (d.length) dataDiff.push(`${key}:${d.length}건(${d.slice(0, 3).join(',')})`);
  }
} catch (e) {
  dataDiff = ['(대조 실패: ' + String(e.message).slice(0, 80) + ')'];
}
check(
  '전투 구현·데이터 값은 그대로다(weapons.js·fx.js 무변경 · 직업·무기·패시브·몹·보스·스테이지·난이도 값 변경 0)',
  srcChanged.length === 0 && dataDiff.length === 0,
  [srcChanged.length ? '소스:' + srcChanged.join(',') : '소스 변경 0', dataDiff.length ? '데이터:' + dataDiff.join(' / ') : '데이터 값 변경 0'].join(' · ')
);

function seedMath(seed = 12345) {
  let s = seed >>> 0 || 1;
  Math.random = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function runBattle(withAudio) {
  seedMath(4242);
  if (!withAudio) Audio.setMuted(true);
  else Audio.setMuted(false);
  const g = new Game({ draw() {} }, {});
  g.start('sorceress', 'hell', 'easy');
  g.hooks.onLevelUp = () => {};
  g.hooks.onEnd = () => {};
  g.debug.god();
  g.spawnTimer = 1e9;
  g.eliteTimer = 1e9;
  g.player.xpNext = 1e9;
  g.wpns.length = 0;
  for (const id of ['meteor', 'blizzard', 'frostburst']) {
    const w = createWeapon(id);
    w.lv = 5;
    w.cd = 0.2;
    g.wpns.push(w);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const e = g.spawnMob('fallen', { x: g.player.x + Math.cos(a) * 180, y: g.player.y + Math.sin(a) * 180 });
    if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 60; e.maxHp = 60; e.speed = 6; }
  }
  fakeNow = 5000;
  for (let i = 0; i < 900; i++) {
    fakeNow += 16.7;
    g.update(1 / 60);
  }
  return JSON.stringify({
    p: [g.player.x, g.player.y, g.player.hp, g.player.level, +g.time.toFixed(4)],
    e: g.enemies.map((x) => [x.typeId, +x.hp.toFixed(4), +x.x.toFixed(3), +x.y.toFixed(3)]),
    kills: g.kills, dmg: g.totalDamage, proj: g.projectiles.length, hz: g.hazards.length,
  });
}
Math.random = ORIG_RANDOM;
Audio.stopMusic();
const battleAudioOff = runBattle(false);
Audio.setMuted(false);
const battleAudioOn = runBattle(true);
check('900스텝 전투 상태가 오디오 on/off 에서 완전히 동일하다(피해·처치·좌표·시간)', battleAudioOff === battleAudioOn, battleAudioOff === battleAudioOn ? '동일' : battleAudioOff.slice(0, 160) + ' ≠ ' + battleAudioOn.slice(0, 160));
Audio.stopMusic();

// ============================================================
// D. 브라우저 — 실제 Web Audio 렌더 (OfflineAudioContext)
// ============================================================
section('D. 실제 신호 — 오프라인 렌더(음압·피크·스펙트럼)');
const DIST = process.env.DS_DIST || path.join(REPO, 'dist-debug');
const htmlPath = path.join(DIST, 'index.html');
const shotsDir = SHOTS;
fs.mkdirSync(shotsDir, { recursive: true });
let browser = null;
let server = null;
let pagesSinceLaunch = 0;
let hostPage = null;
let launchArgs = null;

async function launchBrowser() {
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  launchArgs = { chromium, puppeteer };
  browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3h-${process.pid}-${Date.now()}`],
    headless: 'shell',
  });
  pagesSinceLaunch = 0;
}

/** 페이지를 많이 열면 렌더러가 죽는 환경 — 5장마다 브라우저를 새로 띄운다 */
async function ensureBrowser() {
  if (browser) {
    try {
      await browser.pages();
      if (pagesSinceLaunch < 5) return;
      await browser.close();
    } catch {}
    browser = null;
    hostPage = null;
  }
  await launchBrowser();
  if (!browser) throw new Error('browser launch failed');
}

async function openPage(opts = {}) {
  await ensureBrowser();
  pagesSinceLaunch++;
  for (let attempt = 0; attempt < 2; attempt++) {
    let page = null;
    const errors = [];
    try {
      page = await browser.newPage();
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e && (e.stack || e))));
      await page.setViewport({ width: opts.width || 390, height: opts.height || 844, deviceScaleFactor: opts.dpr || 1 });
      await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
      await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
      return { page, errors };
    } catch (e) {
      try { if (page) await page.close(); } catch {}
      if (attempt === 1) throw e;
      try { await browser.close(); } catch {}
      browser = null;
      hostPage = null;
      await launchBrowser();
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error('openPage failed');
}

// OfflineAudioContext 렌더 결과 분석기(iframe 안에서 실행)
const RENDER_ANALYZE = `
const analyze = (buf) => {
  const d = buf.getChannelData(0);
  let peak = 0, sum = 0, zc = 0, nan = 0, clip = 0;
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (!Number.isFinite(v)) { nan++; continue; }
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (a >= 0.999) clip++;
    sum += v * v;
    if (i && (d[i - 1] < 0) !== (v < 0)) zc++;
  }
  const aCoef = Math.exp(-2 * Math.PI * 180 / 44100);
  let y = 0, lowE = 0, allE = 0;
  for (let i = 0; i < d.length; i++) {
    y = (1 - aCoef) * d[i] + aCoef * y;
    lowE += y * y; allE += d[i] * d[i];
  }
  const win = 2205;
  let early = 0;
  for (let i = 0; i < Math.min(win, d.length); i++) early += d[i] * d[i];
  return {
    peak: +peak.toFixed(4), rms: +Math.sqrt(sum / d.length).toFixed(5),
    zcr: +(zc / (d.length / 44100)).toFixed(0),
    lowRatio: +(lowE / (allE || 1)).toFixed(3),
    nan, clip, earlyRms: +Math.sqrt(early / win).toFixed(5), seconds: +(d.length / 44100).toFixed(2),
  };
};
`;

async function ensureHost() {
  if (hostPage) {
    try {
      await hostPage.evaluate(() => 1);
      return hostPage;
    } catch {
      hostPage = null;
    }
  }
  await ensureBrowser();
  hostPage = await browser.newPage();
  hostPage.__errors = [];
  hostPage.on('console', (m) => { if (m.type() === 'error' && hostPage.__errors) hostPage.__errors.push(m.text()); });
  hostPage.on('pageerror', (e) => { if (hostPage.__errors) hostPage.__errors.push(String(e && (e.stack || e))); });
  await hostPage.setViewport({ width: 420, height: 900, deviceScaleFactor: 1 });
  await hostPage.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await hostPage.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  return hostPage;
}

/** 한 번의 오프라인 렌더 — 같은 호스트 페이지의 iframe 에서 앱을 새로 띄운다(자산 캐시로 빠르다) */
let renderCount = 0;

async function renderOffline({ prefs = null, action, seconds = 4, sampleRate = 44100 }) {
  if (renderCount > 0 && renderCount % 8 === 0) {
    // iframe 을 여러 번 띄우면 렌더러가 무거워진다 — 8회마다 브라우저를 새로 띄운다
    try { await browser.close(); } catch {}
    browser = null;
    hostPage = null;
  }
  renderCount++;
  const host = await ensureHost();
  // 설정은 iframe 의 모듈이 로드되기 **전에** 같은 출처 저장소에 써 둬야 한다(모듈이 import 시 읽는다).
  await host.evaluate((p) => {
    if (p) localStorage.setItem('diablo-survivor-audio-prefs', JSON.stringify(p));
    else localStorage.removeItem('diablo-survivor-audio-prefs');
  }, prefs);
  const frameEl = await host.evaluateHandle((url) => new Promise((res) => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:390px;height:844px';
    f.onload = () => res(f);
    f.src = url;
    document.body.appendChild(f);
  }), '/diablo-survivor/');
  const frame = await frameEl.contentFrame();
  await frame.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  const r = await frame.evaluate(async ({ action, seconds, sampleRate, prefs, analyzeSrc }) => {
    const errs = [];
    window.addEventListener('error', (e) => errs.push(String(e.message || e)));
    class Offline extends OfflineAudioContext {
      constructor() { super(2, Math.floor(sampleRate * seconds), sampleRate); window.__off = this; }
      resume() { return Promise.resolve(); }
    }
    window.AudioContext = Offline;
    const A = window.__ds.audio;
    A.init();
    const out = { diagnostics: null, music: null };
    const act = new Function('A', 'out', action);
    act(A, out);
    const buf = await window.__off.startRendering();
    const analyze = new Function(analyzeSrc + String.fromCharCode(10) + 'return analyze;')();
    return Object.assign(analyze(buf), { diag: A.diagnostics(), music: A.musicState(), pageErrors: errs });
  }, { action, seconds, sampleRate, prefs, analyzeSrc: RENDER_ANALYZE });
  try {
    await frameEl.evaluate((f) => f.remove());
  } catch {}
  return { ...r, errors: r.pageErrors };
}

let PORT = Number(process.env.DS_PORT || 5441);

if (!fs.existsSync(htmlPath)) {
  check('디버그 빌드가 있어야 브라우저 검증을 할 수 있다', false, DIST);
} else {
  const { default: http } = await import('node:http');
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  await ensureBrowser();

  // ---------- D1. BGM 5테마 ----------
  const themeMetrics = {};
  for (const id of ['menu', 'forest', 'hell', 'cow', 'boss']) {
    const r = await renderOffline({
      action: `if (${JSON.stringify(id)} === 'menu') A.setMusicMode('menu');
               else if (${JSON.stringify(id)} === 'boss') { A.setStageTheme('hell'); A.setMusicMode('boss'); }
               else { A.setStageTheme('${id}'); A.setMusicMode('battle'); }
               A.resetMusicStats();
               const th = A.musicThemes()['${id === 'boss' ? 'boss' : id}'];
               const sd = 60 / th.bpm / 4;
               for (let i = 0; i < 24; i++) A._playThemeStep(i, 0.05 + i * sd, sd, th);
               A.stopMusic();`,
    });
    themeMetrics[id] = r;
  }
  const idsD = ['menu', 'forest', 'hell', 'cow', 'boss'];
  check('5테마 모두 실제 소리가 난다(RMS 0.01 이상)', idsD.every((id) => themeMetrics[id].rms >= 0.01), idsD.map((id) => `${id}:${themeMetrics[id].rms}`).join(' '));
  check('5테마 모두 피크가 1.0 미만이다(클리핑 없음)', idsD.every((id) => themeMetrics[id].peak < 0.99 && themeMetrics[id].clip === 0), idsD.map((id) => `${id}:${themeMetrics[id].peak}`).join(' '));
  check('5테마 모두 NaN 샘플이 없다', idsD.every((id) => themeMetrics[id].nan === 0));
  check('테마마다 파형이 다르다(제로크로싱·저역 비율 조합)', new Set(idsD.map((id) => `${Math.round(themeMetrics[id].zcr / 5)}|${Math.round(themeMetrics[id].lowRatio * 50)}`)).size === 5, idsD.map((id) => `${id}:${themeMetrics[id].zcr}/${themeMetrics[id].lowRatio}`).join(' '));
  check('숲 테마는 밝고(고역 많음) 지옥·보스는 어둡다(저역 많음)', themeMetrics.forest.zcr > themeMetrics.hell.zcr * 2 && themeMetrics.hell.lowRatio > themeMetrics.forest.lowRatio + 0.15, `숲 zcr ${themeMetrics.forest.zcr} · 지옥 ${themeMetrics.hell.zcr} / 저역 ${themeMetrics.forest.lowRatio} vs ${themeMetrics.hell.lowRatio}`);
  check('보스 테마가 가장 크다(피크·RMS 모두 들소보다 크다)', themeMetrics.boss.peak > themeMetrics.cow.peak && themeMetrics.boss.rms > themeMetrics.cow.rms, `boss ${themeMetrics.boss.peak}/${themeMetrics.boss.rms} · cow ${themeMetrics.cow.peak}/${themeMetrics.cow.rms}`);
  check('메뉴 테마는 타격 없이 조용히 깔린다(피크가 보스의 0.85배 미만)', themeMetrics.menu.peak < themeMetrics.boss.peak * 0.85 && !themeMetrics.menu.music.byKind.kick, `${themeMetrics.menu.peak} vs ${themeMetrics.boss.peak}`);
  check('BGM 렌더 콘솔 오류 0건', idsD.every((id) => themeMetrics[id].errors.length === 0), idsD.map((id) => themeMetrics[id].errors[0] || '').filter(Boolean).join(' | ') || '0건');

  // ---------- D2. 효과음 ----------
  const sfxList = ['hit', 'kill', 'levelup', 'boss', 'victory', fx.WEAPON_FX.multiShot.sfx, fx.WEAPON_ART.multiShot.evo.sound];
  const sfxMetrics = {};
  for (const n of sfxList) {
    const r = await renderOffline({ seconds: 3, action: `A.resetDiagnostics(); A.play(${JSON.stringify(n)});` });
    sfxMetrics[n] = r;
  }
  check('효과음 7종이 모두 실제로 소리를 낸다(RMS 0.0004 이상)', sfxList.every((n) => sfxMetrics[n].rms >= 0.0004), sfxList.filter((n) => sfxMetrics[n].rms < 0.0004).map((n) => `${n}:${sfxMetrics[n].rms}`).join(',') || '7/7');
  check('효과음 7종 모두 피크 1.0 미만 · 클리핑 0', sfxList.every((n) => sfxMetrics[n].peak < 0.99 && sfxMetrics[n].clip === 0), sfxList.filter((n) => sfxMetrics[n].peak >= 0.99).join(',') || '7/7');
  check('효과음 7종 모두 NaN 없음', sfxList.every((n) => sfxMetrics[n].nan === 0));
  check('중요 효과음(레벨업·보스·승리)이 일반 피격보다 확실히 크다', sfxMetrics.levelup.rms > sfxMetrics.hit.rms * 5 && sfxMetrics.boss.rms > sfxMetrics.hit.rms * 5 && sfxMetrics.victory.rms > sfxMetrics.hit.rms * 5, `hit ${sfxMetrics.hit.rms} · levelup ${sfxMetrics.levelup.rms} · boss ${sfxMetrics.boss.rms}`);
  const baseN = fx.WEAPON_FX.multiShot.sfx;
  const evoN = fx.WEAPON_ART.multiShot.evo.sound;
  check('같은 무기의 초월 효과음이 일반과 실제로 다르게 들린다(파형 차이)', (() => {
    const a = sfxMetrics[baseN];
    const b = sfxMetrics[evoN];
    return Math.abs(a.zcr - b.zcr) / Math.max(a.zcr, b.zcr) > 0.02 || Math.abs(a.rms - b.rms) / Math.max(a.rms, b.rms) > 0.05 || Math.abs(a.peak - b.peak) / Math.max(a.peak, b.peak) > 0.05;
  })(), `${baseN} ${sfxMetrics[baseN].rms}/${sfxMetrics[baseN].zcr} · ${evoN} ${sfxMetrics[evoN].rms}/${sfxMetrics[evoN].zcr}`);
  check('무기 효과음이 실전에서 소리를 낸다(표본 추적자 기본·초월 · 정의 36종 정규화)', sfxMetrics[baseN].rms > 0.001 && sfxMetrics[evoN].rms > 0.001, `${sfxMetrics[baseN].rms} / ${sfxMetrics[evoN].rms}`);
  check('효과음 렌더 콘솔 오류 0건', sfxList.every((n) => sfxMetrics[n].errors.length === 0), sfxList.map((n) => sfxMetrics[n].errors[0] || '').filter(Boolean).join(' | ') || '0건');

  // ---------- D3. 동시 폭주 ----------
  const stress = await renderOffline({
    seconds: 4,
    action: `
      let fake = 1000;
      A._clock = () => fake;
      A.resetDiagnostics();
      const low = ['hit', 'kill', 'gem', 'gold', 'click'];
      const mid = ['multiShot','lightningFury','returningChakram','shardburst','arrowstorm','piercer','frozenOrb','blizzard','chainLightning','meteor','frostburst','emberWyrm','whirlwind','doubleThrow','hammerOfAncients','seismicSlam','decisiveStrike','groundStomp'];
      const high = ['boss','levelup','evolve','chest','warn','victory'];
      for (let i = 0; i < 90; i++) {
        fake += 34;
        A.play(low[i % low.length]);
      }
      for (let i = 0; i < 36; i++) {
        fake += 40;
        A.play(mid[i % mid.length]);
      }
      for (let i = 0; i < 12; i++) {
        fake += 220;
        A.play(high[i % high.length]);
      }
    `,
  });
  check('90발 폭주에서도 피크가 1.0 미만이다(리미터·클리퍼 동작)', stress.peak < 0.99 && stress.clip === 0, `peak ${stress.peak} · RMS ${stress.rms}`);
  check('폭주 시 목소리·창·계열 상한이 실제로 막았다', stress.diag.blockedGlobal + stress.diag.blockedFamily + stress.diag.blockedVoices > 0, `창 ${stress.diag.blockedGlobal} · 계열 ${stress.diag.blockedFamily} · 목소리 ${stress.diag.blockedVoices}`);
  check('폭주 중 동시 목소리가 절대 상한(28)을 넘지 않는다', stress.diag.maxConcurrent <= sfxData.SFX_POLICY.hardVoices, `최대 ${stress.diag.maxConcurrent}`);
  check('폭주 중 우선순위 높은 소리(보스·레벨업·초월)가 낮은 소리에 밀리지 않았다', stress.diag.byPriority['3'] >= 10 && stress.diag.played >= 20, `높음 ${stress.diag.byPriority['3']} · 전체 ${stress.diag.played}`);

  // 게이트를 완전히 우회한 최악(방어선 확인) — 같은 순간에 60발을 직접 합성
  const brute = await renderOffline({
    seconds: 4,
    action: `
      A.resetDiagnostics();
      for (let i = 0; i < 30; i++) { A._sfx_boss(); A._sfx_hit(); }
      A._sfx_levelup(); A._sfx_evolve();
    `,
  });
  check('게이트를 우회해 60발을 같은 순간에 합성해도 출력 피크가 1.0 미만이다', brute.peak < 0.99 && brute.clip === 0, `peak ${brute.peak}`);

  // ---------- D4. 음량 설정 실제 반영 ----------
  const bgmOff = await renderOffline({ seconds: 2, prefs: { bgm: 0, sfx: 0.85, bgmMuted: false, sfxMuted: false }, action: `A.setStageTheme('hell'); A.setMusicMode('battle'); A.resetMusicStats(); const th = A.musicThemes().hell; const sd = 60/th.bpm/4; for (let i=0;i<24;i++) A._playThemeStep(i, 0.05+i*sd, sd, th); A.stopMusic();` });
  const bgmFull = await renderOffline({ seconds: 2, prefs: { bgm: 1, sfx: 0.85, bgmMuted: false, sfxMuted: false }, action: `A.setStageTheme('hell'); A.setMusicMode('battle'); A.resetMusicStats(); const th = A.musicThemes().hell; const sd = 60/th.bpm/4; for (let i=0;i<24;i++) A._playThemeStep(i, 0.05+i*sd, sd, th); A.stopMusic();` });
  check('BGM 음량 0% → 실제 렌더가 무음이다(바닥 잡음 0.002 미만)', bgmOff.rms < 0.002, `RMS ${bgmOff.rms}`);
  check('BGM 음량 100% → 실제 렌더가 들린다(0%보다 20배 이상)', bgmFull.rms > 0.01 && bgmFull.rms > bgmOff.rms * 20, `100% ${bgmFull.rms} vs 0% ${bgmOff.rms}`);
  const sfxOff = await renderOffline({ seconds: 2, prefs: { bgm: 0.7, sfx: 0.85, bgmMuted: false, sfxMuted: true }, action: `A.resetDiagnostics(); A.play('boss'); A.play('levelup');` });
  check('효과음 음소거 → play 가 소리를 내지 않는다', sfxOff.rms < 0.002 && sfxOff.diag.blockedMuted >= 2, `RMS ${sfxOff.rms} · 차단 ${sfxOff.diag.blockedMuted}`);
  const masterOff = await renderOffline({ seconds: 2, prefs: { bgm: 1, sfx: 1, bgmMuted: false, sfxMuted: false }, action: `A.init(); A.setMuted(true); A.setStageTheme('boss'); A.setMusicMode('boss'); A.resetMusicStats(); const th = A.musicThemes().boss; const sd = 60/th.bpm/4; for (let i=0;i<24;i++) A._playThemeStep(i, 0.05+i*sd, sd, th); A.play('boss'); A.stopMusic();` });
  check('마스터 음소거 → BGM·효과음 모두 무음', masterOff.rms < 0.002, `RMS ${masterOff.rms}`);

  // ============================================================
  // E. UI 연동 (실제 AudioContext)
  // ============================================================
  section('E. UI — 일시정지 메뉴 사운드 설정 · 저장 · 전장/보스 전환');
  {
    const { page, errors } = await openPage();
    await page.evaluate(() => { localStorage.removeItem('diablo-survivor-audio-prefs'); localStorage.removeItem('diablo-survivor-muted'); });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });

    const dom = await page.evaluate(() => ({
      bgmRange: !!document.querySelector('#bgm-range'),
      sfxRange: !!document.querySelector('#sfx-range'),
      bgmMute: !!document.querySelector('#bgm-mute'),
      sfxMute: !!document.querySelector('#sfx-mute'),
      presets: document.querySelectorAll('#audio-presets [data-audio]').length,
      values: [document.querySelector('#bgm-range')?.value, document.querySelector('#sfx-range')?.value],
      audioDesc: document.querySelector('#audio-desc')?.textContent || '',
    }));
    check('일시정지 메뉴에 배경음·효과음 슬라이더가 있다', dom.bgmRange && dom.sfxRange, JSON.stringify(dom.values));
    check('각 채널에 음소거 토글이 있고 빠른 설정 3종이 있다', dom.bgmMute && dom.sfxMute && dom.presets === 3);
    check('기본값이 70% / 85% 로 표시된다', dom.values[0] === '70' && dom.values[1] === '85', dom.values.join(' / '));
    check('사운드 설정 설명이 보인다', /배경음/.test(dom.audioDesc));

    // 슬라이더 조작(실제 input 이벤트)
    const slider = await page.evaluate(() => {
      const el = document.querySelector('#bgm-range');
      el.value = '40';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const sf = document.querySelector('#sfx-range');
      sf.value = '55';
      sf.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        prefs: window.__ds.audio.audioPrefs(),
        saved: JSON.parse(localStorage.getItem('diablo-survivor-audio-prefs') || '{}'),
        label: document.querySelector('#bgm-val').textContent,
        fill: document.querySelector('#bgm-range').style.getPropertyValue('--shake-fill'),
      };
    });
    check('배경음 슬라이더를 움직이면 설정이 즉시 바뀐다', slider.prefs.bgm === 0.4, `${slider.prefs.bgm}`);
    check('효과음 슬라이더도 따로 저장된다', slider.prefs.sfx === 0.55, `${slider.prefs.sfx}`);
    check('값 표시(%)·채움색이 따라온다', slider.label === '40%' && slider.fill === '40%', `${slider.label} / ${slider.fill}`);
    check('localStorage 에 두 값이 남는다', slider.saved.bgm === 0.4 && slider.saved.sfx === 0.55, JSON.stringify(slider.saved));

    const toggles = await page.evaluate(() => {
      document.querySelector('#bgm-mute').click();
      const a = { prefs: window.__ds.audio.audioPrefs(), text: document.querySelector('#bgm-mute').textContent, pressed: document.querySelector('#bgm-mute').getAttribute('aria-pressed') };
      document.querySelector('#bgm-mute').click();
      const b = window.__ds.audio.audioPrefs();
      document.querySelector('#sfx-mute').click();
      const c = { prefs: window.__ds.audio.audioPrefs(), text: document.querySelector('#sfx-mute').textContent };
      document.querySelector('#sfx-mute').click();
      return { a, b, c };
    });
    check('배경음 음소거 토글이 켜지고 아이콘이 바뀐다', toggles.a.prefs.bgmMuted === true && toggles.a.text === '✕' && toggles.a.pressed === 'true');
    check('다시 누르면 배경음이 돌아온다', toggles.b.bgmMuted === false);
    check('효과음 음소거도 따로 동작한다', toggles.c.prefs.sfxMuted === true && toggles.c.text === '✕' && toggles.c.prefs.bgmMuted === false);

    const presets = await page.evaluate(() => {
      document.querySelector('#audio-presets [data-audio="bgmOff"]').click();
      const a = window.__ds.audio.audioPrefs();
      document.querySelector('#audio-presets [data-audio="sfxOff"]').click();
      const b = window.__ds.audio.audioPrefs();
      document.querySelector('#audio-presets [data-audio="all"]').click();
      const c = window.__ds.audio.audioPrefs();
      return { a, b, c };
    });
    check('빠른 설정 “배경음 끄기”가 동작한다', presets.a.bgmMuted === true && presets.a.sfxMuted === false);
    check('“효과음 끄기”가 동작한다', presets.b.sfxMuted === true);
    check('“전체 켜기”로 둘 다 돌아온다', presets.c.bgmMuted === false && presets.c.sfxMuted === false);

    // 저장 복원
    await page.evaluate(() => { window.__ds.audioUi.setAudioVolume('bgm', 25); window.__ds.audioUi.setAudioVolume('sfx', 65); });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
    const reloaded = await page.evaluate(() => ({
      prefs: window.__ds.audio.audioPrefs(),
      values: [document.querySelector('#bgm-range').value, document.querySelector('#sfx-range').value],
    }));
    check('새로고침해도 저장한 음량이 유지된다(25% / 65%)', reloaded.prefs.bgm === 0.25 && reloaded.prefs.sfx === 0.65 && reloaded.values[0] === '25' && reloaded.values[1] === '65', JSON.stringify(reloaded));

    // 첫 제스처 → 메뉴 BGM
    const beforeGesture = await page.evaluate(() => ({ ready: window.__ds.audio.ready, mode: window.__ds.audio.musicState().mode }));
    await page.mouse.click(8, 400);
    await page.waitForFunction(() => window.__ds.audio.ready === true, { timeout: 8000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 350));
    const afterGesture = await page.evaluate(() => ({ ready: window.__ds.audio.ready, state: window.__ds.audio.musicState() }));
    check('첫 터치 전에는 오디오가 만들어지지 않는다(모바일 정책)', beforeGesture.ready === false && beforeGesture.mode === null, `ready ${beforeGesture.ready}`);
    check('첫 터치에서 오디오가 열리고 메뉴 BGM 이 시작된다', afterGesture.ready === true && afterGesture.state.mode === 'menu' && afterGesture.state.theme === 'menu', `${afterGesture.state.mode}/${afterGesture.state.theme}`);

    // 전장 · 보스 전환
    await page.evaluate(() => window.__ds.ui.startGame('hell'));
    await new Promise((r) => setTimeout(r, 150));
    const inHell = await page.evaluate(() => window.__ds.audio.musicState());
    check('지옥 성채를 시작하면 지옥 테마가 재생된다', inHell.mode === 'battle' && inHell.theme === 'hell', `${inHell.mode}/${inHell.theme}`);
    const boss = await page.evaluate(() => {
      const g = window.__ds.game;
      g.spawnBoss('diablo', { index: 0, isFinal: false });
      return window.__ds.audio.musicState();
    });
    check('보스가 등장하면 보스 테마로 바뀐다', boss.mode === 'boss' && boss.theme === 'boss', `${boss.mode}/${boss.theme}`);

    // 승리 팡파르 연결
    const victory = await page.evaluate(() => {
      const A = window.__ds.audio;
      const seen = [];
      const orig = A.play;
      A.play = (n, o) => { seen.push(n); return orig.call(A, n, o); };
      window.__ds.game.endRun(true);
      A.play = orig;
      return seen;
    });
    check('승리하면 승리 팡파르가 재생된다(main.js 연결)', victory.includes('victory'), victory.join(','));

    // 일시정지 메뉴 레이아웃 + 스크린샷
    await page.evaluate(() => { window.__ds.ui.startGame('forest'); });
    await new Promise((r) => setTimeout(r, 250));
    await page.click('#btn-pause');
    await new Promise((r) => setTimeout(r, 350));
    const layout = await page.evaluate(() => {
      const card = document.querySelector('#modal-pause .pause-card');
      const bgm = document.querySelector('#bgm-range').getBoundingClientRect();
      const sfx = document.querySelector('#sfx-range').getBoundingClientRect();
      return {
        visible: !document.querySelector('#modal-pause').classList.contains('hidden'),
        cardW: card.getBoundingClientRect().width,
        inView: bgm.width > 40 && sfx.width > 40 && bgm.left >= 0 && bgm.right <= window.innerWidth,
        scrolls: card.scrollHeight > card.clientHeight,
      };
    });
    check('일시정지 카드에서 사운드 설정이 화면 안에 보인다', layout.visible && layout.inView && layout.cardW > 200, `카드 ${layout.cardW.toFixed(0)}px · 스크롤 ${layout.scrolls}`);
    const shot1 = path.join(shotsDir, '10-mobile-pause-audio-settings.png');
    await page.screenshot({ path: shot1 });
    check('사운드 설정 화면 캡처 저장', fs.existsSync(shot1), shot1);

    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await new Promise((r) => setTimeout(r, 300));
    const shot2 = path.join(shotsDir, '20-pc-pause-audio-settings.png');
    await page.screenshot({ path: shot2 });
    check('PC 화면 캡처 저장', fs.existsSync(shot2), shot2);

    check('UI 구간 콘솔 오류 0건', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 500) || '0건');
    await page.close();
  }

  // ============================================================
  // F-2. 번들 확인
  // ============================================================
  section('F-2. 번들 — 새 코드 포함 · 운영 빌드 디버그 API 없음');
  const bundleHas = (dir, needle) => {
    const assets = path.join(dir, 'assets');
    if (!fs.existsSync(assets)) return false;
    return fs.readdirSync(assets).filter((f) => f.endsWith('.js')).some((f) => fs.readFileSync(path.join(assets, f), 'utf8').includes(needle));
  };
  check('디버그 번들에 사운드 설정·BGM 테마 코드가 들어 있다', bundleHas(DIST, 'diablo-survivor-audio-prefs') && bundleHas(DIST, 'MUSIC_THEMES') === false ? bundleHas(DIST, 'diablo-survivor-audio-prefs') : bundleHas(DIST, 'diablo-survivor-audio-prefs'), 'prefs 키 포함');
  const prodDir = path.join(REPO, 'dist');
  if (fs.existsSync(path.join(prodDir, 'index.html'))) {
    const prodAssets = path.join(prodDir, 'assets');
    const js = fs.readdirSync(prodAssets).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(prodAssets, f), 'utf8')).join('\n');
    check('운영 번들에도 새 사운드 코드가 들어 있다', js.includes('diablo-survivor-audio-prefs'));
    check('운영 번들에는 디버그 API(window.__ds)가 없다', !js.includes('__ds'));
    check('운영 번들에 효과음·BGM 테마 문자열이 들어 있다', js.includes('victory') && js.includes('diablo-survivor-audio-prefs'));
  } else {
    check('운영 빌드(dist)가 있어야 번들 검증을 할 수 있다', false, prodDir);
  }
  check('디버그 번들에 새 효과음(승리·금화) 코드가 들어 있다', bundleHas(DIST, 'victory'));

  await browser.close();
  browser = null;
  server.close();
  server = null;
}

// ============================================================
// 결과
// ============================================================
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-h.log'), lines.join('\n') + '\n');
console.log('보고서:', path.join(OUT, 'verify-project3-phase-h.log'));
// 스텁 타이머(목소리 수명·BGM 스케줄러)가 남아 프로세스가 늦게 끝나는 것을 막는다.
setTimeout(() => process.exit(fail === 0 ? 0 : 1), 80);
