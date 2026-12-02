// 디아블로 서바이버 — PHASE H: 효과음 확장 정의 (합성 파라미터만)
//
// 이 파일은 **소리 데이터와 정책**만 담는다. 피해량·쿨다운·판정·확률과는 아무 관계가 없다.
//  · CLASS_LAYERS : 직업별 기본 공격의 '몸통' — 바바리안(철퇴·도끼의 무게) · 아마존(시위·투창의 바람) · 소서리스(영창의 울림)
//  · ELEMENT_LAYERS : 속성별 특성 — 화염(폭발·연소) · 냉기(얼음 파쇄·냉기 파동) · 번개(방전·천둥)
//  · WEAPON_IMPACT : 무기 18종의 '한 방' 트랜지언트(공격음에 한 겹으로 섞인다)
//  · EXTRA_SFX : 새 효과음(승리 등) — 기존 fx.js/SFX_SPEC 은 건드리지 않는다(PHASE E/F 회귀 보존)
//  · SFX_POLICY / voiceDecision : 동시 발음 제한과 우선순위(플레이어·보스·초월 > 일반 몹 피격)
//  · 음량 정규화: 한 효과음의 합성 피크 합이 SFX_CEILING 을 넘지 않도록 audio.js 가 자동으로 스케일한다.
//
// 검증: scripts/verify-project3-phase-h.mjs A~C절
import { WEAPON_FX, WEAPON_ART } from './fx.js';

// ---------- 음량 상한 ----------
// 한 번의 효과음이 마스터 리미터에 들어가기 전 가질 수 있는 '레이어 게인 합' 상한.
// (레이어가 아무리 많아도 이 값을 넘지 않게 audio.js 가 정규화한다)
export const SFX_CEILING = 0.62;

// ---------- 동시 발음 정책 ----------
export const SFX_POLICY = Object.freeze({
  lowVoices: 6, // 일반 몹 피격·사망·보석 같은 잦은 소리
  midVoices: 12, // 플레이어 무기·스킬
  highVoices: 24, // 보스·레벨업·초월·승패
  hardVoices: 28, // 어떤 경우에도 넘지 않는 절대 상한
  stealFade: 0.035, // 우선순위 높은 소리가 밀려올 때 밀려나는 소리를 줄이는 시간(초)
  tailGuard: 0.06, // 목소리 수명 뒤 여유(초)
});

export const SFX_PRIORITY = Object.freeze({ low: 1, mid: 2, high: 3 });

// 우선순위 표 — 이름 규칙으로 정한다(데이터가 늘어도 빠뜨리지 않게).
const HIGH_NAMES = new Set([
  'boss', 'bossDown', 'eliteDown', 'levelup', 'evolve', 'victory', 'die', 'chest', 'warn', 'hurt',
]);
const LOW_NAMES = new Set(['hit', 'kill', 'gem', 'gold', 'click']);

/** 효과음 이름 → 우선순위(1 낮음 / 2 보통 / 3 높음). 초월 효과음(*Evo)은 항상 높음 */
export function sfxPriority(name) {
  if (typeof name !== 'string') return SFX_PRIORITY.mid;
  if (name.endsWith('Evo')) return SFX_PRIORITY.high;
  if (HIGH_NAMES.has(name)) return SFX_PRIORITY.high;
  if (LOW_NAMES.has(name)) return SFX_PRIORITY.low;
  return SFX_PRIORITY.mid;
}

/**
 * 목소리 정책(순수 함수) — 지금 목소리 목록에서 이 우선순위의 소리를 어떻게 할지 정한다.
 * 반환: { action: 'play' | 'steal' | 'block', steal: 목소리 인덱스(-1 이면 없음) }
 *  · 상한 미만 → play
 *  · 상한 도달 + 높은 우선순위 → 더 낮은 우선순위의 가장 오래된 목소리를 밀어내고(steal) 재생
 *  · 상한 도달 + 보통/낮은 우선순위 → block
 */
export function voiceDecision(priority, active) {
  const p = Math.max(1, Math.min(3, priority | 0 || 2));
  const list = Array.isArray(active) ? active : [];
  const n = list.length;
  const cap = p >= 3 ? SFX_POLICY.highVoices : p === 2 ? SFX_POLICY.midVoices : SFX_POLICY.lowVoices;
  if (n < cap) return { action: 'play', steal: -1 };
  if (p >= 3) {
    let idx = -1;
    for (let i = 0; i < list.length; i++) {
      if ((list[i].priority | 0) < 3) { idx = i; break; }
    }
    if (idx >= 0) return { action: 'steal', steal: idx };
    if (n < SFX_POLICY.hardVoices) return { action: 'play', steal: -1 };
  }
  return { action: 'block', steal: -1 };
}

// ---------- 무기 → 직업 ----------
export const WEAPON_CLASS = Object.freeze({
  amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'],
  barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'],
});

export const CLASS_OF_WEAPON = (() => {
  const m = {};
  for (const [cls, ids] of Object.entries(WEAPON_CLASS)) for (const id of ids) m[id] = cls;
  return Object.freeze(m);
})();

export const CLASS_LABELS = Object.freeze({ amazon: '아마존', sorceress: '소서리스', barbarian: '바바리안' });

// ---------- 레이어 도우미 ----------
const N = (band, dur, gain, q = 1.2, rate = 1) => ({ type: 'noise', band, dur, gain, q, rate });
const O = (wave, f, dur, gain, lp = null) => ({ type: 'osc', wave, f, dur, gain, ...(lp ? { lp } : {}) });

// ---------- 직업별 기본 공격 '몸통' ----------
// 무기 18종은 각자 고유한 시전음(SFX_SPEC)을 갖고 있고, 여기에 직업의 몸통 레이어가 한 겹 더해진다.
//  · 바바리안: 낮게 깔리는 육중한 몸 + 거친 흙/쇳가루 → 철퇴·도끼의 무게
//  · 아마존: 시위가 튕기는 고역 + 공기를 가르는 바람 → 활·투창의 속도
//  · 소서리스: 두 성분의 낮은 울림(포먼트) + 숨결 → 마법 영창
export const CLASS_LAYERS = Object.freeze({
  barbarian: [
    O('triangle', [148, 46], 0.2, 0.085, [1200, 320]),
    N([760, 180], 0.13, 0.06, 1.0, 0.9),
  ],
  amazon: [
    N([5200, 2200], 0.09, 0.05, 3.0, 2.6),
    O('sine', [1760, 1080], 0.06, 0.026),
  ],
  sorceress: [
    O('sine', [392, 523], 0.2, 0.034),
    O('sine', [784, 1046], 0.16, 0.02),
    N([1500, 2500], 0.16, 0.022, 0.9, 1.2),
  ],
});

// ---------- 속성별 특성 ----------
// 화염: 낮은 폭발 + 마른 연소(불티) / 냉기: 얼음 파쇄(고역 파편) + 냉기 파동(하강음) / 번개: 방전(아주 짧은 고역) + 천둥(지연된 저역)
export const ELEMENT_LAYERS = Object.freeze({
  fire: [
    O('sine', [96, 36], 0.3, 0.1),
    N([920, 170], 0.28, 0.075, 0.7, 0.85),
    N([3400, 1500], 0.2, 0.04, 2.2, 2.4),
  ],
  frost: [
    N([5400, 2100], 0.18, 0.07, 4.0, 2.8),
    O('triangle', [2640, 1420], 0.1, 0.036),
    O('sine', [700, 330], 0.32, 0.045),
  ],
  storm: [
    N([7200, 2600], 0.075, 0.08, 5.0, 3.0),
    O('square', [2500, 760], 0.06, 0.03, [5200, 1800]),
    { ...N([420, 90], 0.5, 0.05, 0.6, 0.5), at: 0.05 },
  ],
});

/** 무기 예술의 element('summon' 은 화염 소환으로 본다) */
export function weaponElement(id) {
  const el = WEAPON_ART[id] ? WEAPON_ART[id].element : 'none';
  if (el === 'summon') return 'fire';
  return ELEMENT_LAYERS[el] ? el : null;
}

// ---------- 무기 18종 트랜지언트 ----------
// 시전음 위에 얹히는 아주 짧은 '한 방'의 결. 18종이 서로 다른 대역·감쇠를 쓴다.
export const WEAPON_IMPACT = Object.freeze({
  multiShot: [N([2400, 1200], 0.035, 0.03, 2.4, 2.0)],
  lightningFury: [N([6200, 2400], 0.05, 0.045, 4.0, 3.0), O('sawtooth', [1800, 600], 0.05, 0.018)],
  returningChakram: [O('triangle', [1680, 1520], 0.16, 0.03), N([4800, 3000], 0.05, 0.025, 6, 2.2)],
  shardburst: [O('triangle', [3200, 2100], 0.07, 0.028), N([6000, 3600], 0.06, 0.03, 5, 2.6)],
  arrowstorm: [N([3600, 800], 0.18, 0.03, 2.0, 1.4)],
  piercer: [O('sine', [220, 90], 0.12, 0.05), N([1800, 600], 0.06, 0.03, 2.0, 1.8)],
  frozenOrb: [O('sine', [2960, 2400], 0.09, 0.024), N([5000, 3200], 0.06, 0.026, 5, 1.8)],
  blizzard: [N([5200, 2600], 0.22, 0.028, 1.2, 1.1)],
  chainLightning: [N([8000, 3000], 0.04, 0.036, 6, 3.2)],
  meteor: [O('sine', [72, 30], 0.34, 0.09), N([700, 120], 0.3, 0.05, 0.7, 0.7)],
  frostburst: [N([6400, 3000], 0.14, 0.035, 3.4, 2.4)],
  emberWyrm: [N([1200, 420], 0.1, 0.03, 1.4, 1.0), O('triangle', [320, 210], 0.09, 0.02)],
  whirlwind: [N([2600, 900], 0.16, 0.03, 2.2, 1.6)],
  doubleThrow: [O('triangle', [420, 240], 0.1, 0.036), N([1500, 700], 0.07, 0.03, 1.6, 1.2)],
  hammerOfAncients: [O('sine', [120, 44], 0.2, 0.075), N([1100, 300], 0.12, 0.04, 1.0, 0.9)],
  seismicSlam: [O('sine', [66, 28], 0.38, 0.09), N([480, 140], 0.28, 0.05, 0.8, 0.6)],
  decisiveStrike: [N([6800, 2600], 0.08, 0.04, 4.2, 3.0), O('sawtooth', [1200, 260], 0.09, 0.025)],
  groundStomp: [O('sine', [80, 34], 0.24, 0.085), N([620, 200], 0.16, 0.045, 0.9, 0.7)],
});

// ---------- 이름 → 소유 무기 ----------
const OWNER = new Map();
for (const [id, fxx] of Object.entries(WEAPON_FX)) OWNER.set(fxx.sfx, { id, evo: false });
for (const [id, art] of Object.entries(WEAPON_ART)) if (art.evo && art.evo.sound) OWNER.set(art.evo.sound, { id, evo: true });

export const SFX_OWNER = OWNER;

/**
 * 효과음 이름에 얹을 추가 레이어(직업 몸통 + 속성 특성 + 무기 트랜지언트).
 * 무기 효과음이 아니면 빈 배열 — 일반 효과음은 자기 합성 정의만 쓴다.
 */
const EXTRA_CACHE = new Map();
export function sfxExtras(name) {
  const hit = EXTRA_CACHE.get(name);
  if (hit) return hit;
  const own = OWNER.get(name);
  if (!own) {
    const empty = { layers: [], cls: null, element: null, weapon: null, evo: false };
    EXTRA_CACHE.set(name, empty);
    return empty;
  }
  const cls = CLASS_OF_WEAPON[own.id] || null;
  const element = weaponElement(own.id);
  const layers = [];
  if (cls && CLASS_LAYERS[cls]) {
    const mul = own.evo ? 0.9 : 0.7;
    for (const L of CLASS_LAYERS[cls]) layers.push({ ...L, gain: +(L.gain * mul).toFixed(4) });
  }
  if (element && ELEMENT_LAYERS[element]) {
    const mul = own.evo ? 1.0 : 0.72;
    for (const L of ELEMENT_LAYERS[element]) layers.push({ ...L, gain: +(L.gain * mul).toFixed(4) });
  }
  if (WEAPON_IMPACT[own.id]) {
    for (const L of WEAPON_IMPACT[own.id]) layers.push({ ...L, gain: +(L.gain * (own.evo ? 1.1 : 1)).toFixed(4) });
  }
  const out = { layers, cls, element, weapon: own.id, evo: own.evo };
  EXTRA_CACHE.set(name, out);
  return out;
}

// ---------- 새 효과음 ----------
// 기존 fx.js 의 SFX_SPEC 을 수정하지 않고 PHASE H 이름만 따로 둔다.
// layers 의 `at` 은 시작 시각(초) 오프셋 — 여러 음을 순서대로 쌓아 화음을 만든다.
const chord = (freqs, at0, gap, dur, gain, wave = 'triangle') =>
  freqs.map((f, i) => ({ type: 'osc', wave, f: [f, f * 0.995], dur, gain, at: at0 + i * gap }));

export const EXTRA_SFX = Object.freeze({
  // 승리 — 세 번 오르는 화음 + 멀리 퍼지는 종 + 낮은 울림
  victory: {
    cd: 2000,
    gain: 1,
    layers: [
      ...chord([261.6, 329.6, 392.0], 0, 0.14, 0.9, 0.07),
      ...chord([329.6, 415.3, 493.9], 0.42, 0.14, 1.0, 0.065),
      ...chord([392.0, 493.9, 587.3, 784.0], 0.9, 0.12, 1.5, 0.06),
      { type: 'osc', wave: 'sine', f: [130.8, 130.2], dur: 1.8, gain: 0.1, at: 0.9 },
      { type: 'noise', band: [6200, 3200], q: 2.4, dur: 1.2, gain: 0.035, rate: 1.1, at: 0.9 },
    ],
  },
  // 금화 줍기 — 금속 3성분이 아주 짧게 부딪힌다
  gold: {
    cd: 80,
    layers: [
      O('sine', [2637, 2610], 0.09, 0.05),
      O('sine', [3951, 3900], 0.07, 0.03),
      O('triangle', [5274, 5200], 0.05, 0.018),
      N([7200, 5200], 0.03, 0.012, 6, 2.4),
    ],
  },
  // 몹 사망(재) — 기존 kill 과 다른 결(바스러지는 재). _sfx_kill 이 변형으로 골라 쓴다
  killAsh: {
    cd: 45,
    layers: [N([1800, 300], 0.26, 0.075, 0.8, 0.7), O('sine', [180, 70], 0.14, 0.04)],
  },
});

// ---------- 방법 기반 효과음의 목소리 길이(초) ----------
// (합성 정의가 있는 이름은 레이어에서 계산한다 — audio.js)
export const SFX_DUR = Object.freeze({
  shoot: 0.2, hammer: 0.26, slam: 0.34, quake: 0.55, chakram: 0.22, arrowRain: 0.46,
  frostburst: 0.5, hydra: 0.44, hydraSpit: 0.2,
  freeze: 0.48, bolt: 0.24, spear: 0.3, meteor: 0.8,
  hit: 0.16, crit: 0.16, kill: 0.2, gem: 0.16, heal: 0.5, magnet: 0.6, bomb: 0.8,
  levelup: 1.1, evolve: 1.5, chest: 1.5, boss: 2.1, hurt: 0.26, die: 1.7, click: 0.1,
  warn: 1.1, victory: 2.4, gold: 0.3,
});

/** 합성 정의(layers)의 음량 합 — 정규화 전 피크 추정 */
export function layerGainSum(layers) {
  let s = 0;
  for (const L of layers || []) s += (L.gain || 0);
  return s;
}
