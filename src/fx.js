// 디아블로 서바이버 — v2.8.6 PHASE E: 전투 연출 정의(단일 기준)
//
// 이 파일은 **그리기와 소리만** 정의한다. 피해량·쿨다운·판정 반경 같은 전투 수치는
// data.js(무기 수치)와 weapons.js/game.js(판정)에만 있고 여기서는 읽지도 바꾸지도 않는다.
//
// 쓰는 곳
//  · weapons.js — 공격 순간의 '시전 연출(game.castFx)'과 무기별 효과음 이름(SFX_SPEC)
//  · game.js    — 피격 순간의 '타격 표식(game.damageEnemy)' · 화면 흔들림 상한(FX.shakeMax)
//  · render.js  — 무기별 실루엣/궤적/임팩트, 일반↔초월 층(EVO_LAYER), 상태 표시, 보스 전조, 예산(FX)
//  · scripts/verify-v286-visuals.mjs — 18종 실루엣·음향·판정일치·가독성 검증의 기대값

// ---------- 화면 예산 (가독성) ----------
// "스킬 이펙트가 시야를 가리지 않는다"를 숫자로 고정한다. render.js는 이 값을 넘길 수 없다.
export const FX = {
  shakeMax: 18, // 화면 흔들림 상한(px) — 기존 최대 26에서 낮춰 '짧고 강한' 강타감만 남긴다
  shakeMinGap: 0.05, // 더 약한 흔들림이 같은 프레임에 겹칠 때 세지 않는 기준(초)
  effectBudget: 120, // 한 프레임에 그리는 이펙트 개체 수 상한
  effectAlphaMax: 0.62, // 이펙트 한 겹의 최대 불투명도
  centerGuardRadius: 64, // 플레이어 중심 시야 보호 반경(px)
  centerGuardAlpha: 0.3, // 중심을 덮는 큰(반경>110) 이펙트의 최대 불투명도
  hazardBudget: 36,
  enemyBulletMax: 160,
  hitMarkPerSec: 30, // 타격 표식 초당 상한
  particleBudget: 220,
  textEdge: 70,
};

// ---------- 진영 색 (플레이어 공격 vs 적 공격) ----------
// 플레이어 공격 = 밝은 심(흰색) + 무기 색 테두리 + 청록 보조선(ALLY)
// 적 공격 = 검붉은 심 + 적색 테두리 + 경고 줄무늬(ENEMY). 무기 테마색은 안쪽에만 남긴다.
export const ALLY_STYLE = {
  core: '#fffaf0',
  rim: '#9fe8ff',
  accent: 'rgba(159,232,255,0.85)',
  rimAlpha: 0.5,
  marker: 'chevron', // 플레이어 공격 지면 표시 = 점선 + 안쪽 화살표
};
export const ENEMY_STYLE = {
  core: '#180207',
  rim: '#ff3b5c',
  hatch: 'rgba(255,59,92,0.55)',
  hatchDark: 'rgba(24,2,7,0.72)',
  glow: '#ff2a44',
  label: '#ffd6dc',
  marker: 'hatch', // 적 공격 지면 표시 = 경고 줄무늬
};

// ---------- 상태이상 표시 ----------
// 빙결은 기절과 다른 상태다(멈춤 + 얼음). 예전에는 둘 다 e.stun 하나로만 표시돼 구분이 안 됐다.
export const STATUS_FX = {
  freeze: { icon: 'flake', color: '#bfefff', shell: 'rgba(150,220,255,0.34)', label: '빙결' },
  stun: { icon: 'swirl', color: '#ffd36b', shell: 'rgba(255,211,107,0.14)', label: '기절' },
  slow: { icon: 'chevron', color: '#7fb8ff', shell: 'rgba(120,180,255,0.12)', label: '둔화' },
};

// ---------- 초월 층 ----------
// 일반 공격과 초월 공격의 차이를 '한 겹 더'로 통일한다. 모든 무기가 같은 규칙을 쓰므로
// 어떤 무기를 초월했는지가 화면에서 같은 문법으로 읽힌다.
export const EVO_LAYER = {
  sizeMul: 1.16, // 투사체/이펙트 크기
  trailMul: 1.7, // 잔상 길이
  ringCount: 2, // 바깥 고리 겹 수(일반 0)
  alphaBoost: 1.18,
  aura: 'rgba(255,255,240,0.5)',
  rune: true, // 작은 룬 표식
};

// ---------- 무기별 연출 정체성 (활성 18종) ----------
// silhouette: 화면에서 한눈에 갈리는 실루엣 키(18종 전부 다르다 — 검증 스크립트가 강제)
// cast: 시전 순간 플레이어 옆에 나타나는 짧은 표식
// impact: 적중 순간 적 위에 남는 표식(무기 계열별로 다르게)
// family: 효과음 동시 발음 제한의 묶음(같은 계열이 겹칠 때 소리가 뭉개지지 않게)
export const WEAPON_FX = {
  // ===== 아마존 =====
  multiShot: {
    id: 'multiShot',
    silhouette: 'fan',
    cast: 'fanFlash',
    castLife: 0.2,
    impact: 'arrowHit',
    trail: 'thin',
    family: 'bow',
    sfx: 'bowFan',
    color: '#9be08a',
  },
  lightningFury: {
    id: 'lightningFury',
    silhouette: 'javelin',
    cast: 'spearGlint',
    castLife: 0.22,
    impact: 'boltSplit',
    trail: 'long',
    family: 'storm',
    sfx: 'javelinSplit',
    color: '#c9b6ff',
  },
  returningChakram: {
    id: 'returningChakram',
    silhouette: 'disc',
    cast: 'reelSpin',
    castLife: 0.26,
    impact: 'sliceHit',
    trail: 'arc',
    family: 'thrown',
    sfx: 'chakram',
    color: '#7fe6d0',
  },
  shardburst: {
    id: 'shardburst',
    silhouette: 'shards',
    cast: 'chargePop',
    castLife: 0.22,
    impact: 'shardHit',
    trail: 'spark',
    family: 'fire',
    sfx: 'shardBlast',
    color: '#ffd06a',
  },
  arrowstorm: {
    id: 'arrowstorm',
    silhouette: 'rain',
    cast: 'rainCall',
    castLife: 0.34,
    impact: 'arrowHit',
    trail: 'none',
    family: 'bow',
    sfx: 'arrowRain',
    color: '#b9e0ff',
  },
  piercer: {
    id: 'piercer',
    silhouette: 'lance',
    cast: 'lanceCharge',
    castLife: 0.2,
    impact: 'pierceHit',
    trail: 'lance',
    family: 'bow',
    sfx: 'pierceShot',
    color: '#ffe9a0',
  },
  // ===== 소서리스 =====
  frozenOrb: {
    id: 'frozenOrb',
    silhouette: 'orb',
    cast: 'orbCharge',
    castLife: 0.24,
    impact: 'frostHit',
    trail: 'orb',
    family: 'frost',
    sfx: 'orbLaunch',
    color: '#8fd8ff',
  },
  blizzard: {
    id: 'blizzard',
    silhouette: 'field',
    cast: 'stormCall',
    castLife: 0.32,
    impact: 'frostHit',
    trail: 'none',
    family: 'frost',
    sfx: 'blizzardField',
    color: '#b9e8ff',
  },
  chainLightning: {
    id: 'chainLightning',
    silhouette: 'chain',
    cast: 'chainCall',
    castLife: 0.24,
    impact: 'boltSplit',
    trail: 'none',
    family: 'storm',
    sfx: 'chainZap',
    color: '#b9a6ff',
  },
  meteor: {
    id: 'meteor',
    silhouette: 'meteor',
    cast: 'meteorCall',
    castLife: 0.3,
    impact: 'burnHit',
    trail: 'none',
    family: 'fire',
    sfx: 'meteorCall',
    color: '#ff8a52',
  },
  frostburst: {
    id: 'frostburst',
    silhouette: 'nova',
    cast: 'burstCall',
    castLife: 0.26,
    impact: 'frostHit',
    trail: 'none',
    family: 'frost',
    sfx: 'frostburst',
    color: '#a8e4ff',
  },
  emberWyrm: {
    id: 'emberWyrm',
    silhouette: 'turret',
    cast: 'turretCall',
    castLife: 0.3,
    impact: 'burnHit',
    trail: 'none',
    family: 'summon',
    sfx: 'hydra',
    color: '#ffb066',
  },
  // ===== 바바리안 =====
  whirlwind: {
    id: 'whirlwind',
    silhouette: 'band',
    cast: 'whirlStart',
    castLife: 0.22,
    impact: 'sliceHit',
    trail: 'none',
    family: 'blade',
    sfx: 'whirlBlade',
    color: '#ffa04d',
  },
  doubleThrow: {
    id: 'doubleThrow',
    silhouette: 'axes',
    cast: 'twinTwirl',
    castLife: 0.2,
    impact: 'axeHit',
    trail: 'arc',
    family: 'thrown',
    sfx: 'twinAxe',
    color: '#ffc06a',
  },
  hammerOfAncients: {
    id: 'hammerOfAncients',
    silhouette: 'hammerArc',
    cast: 'hammerLift',
    castLife: 0.24,
    impact: 'hammerHit',
    trail: 'none',
    family: 'blade',
    sfx: 'maulArc',
    color: '#ffb35c',
  },
  seismicSlam: {
    id: 'seismicSlam',
    silhouette: 'groundLine',
    cast: 'groundLift',
    castLife: 0.26,
    impact: 'quakeHit',
    trail: 'none',
    family: 'ground',
    sfx: 'earthLine',
    color: '#c9965a',
  },
  decisiveStrike: {
    id: 'decisiveStrike',
    silhouette: 'thrust',
    cast: 'thrustLunge',
    castLife: 0.18,
    impact: 'cleaveHit',
    trail: 'none',
    family: 'blade',
    sfx: 'decisiveThrust',
    color: '#ff6a4a',
  },
  groundStomp: {
    id: 'groundStomp',
    silhouette: 'stomp',
    cast: 'stompKick',
    castLife: 0.2,
    impact: 'quakeHit',
    trail: 'none',
    family: 'ground',
    sfx: 'stompKick',
    color: '#ffab6b',
  },
};

export const WEAPON_FX_IDS = Object.keys(WEAPON_FX);
export const weaponFx = (id) => WEAPON_FX[id] || null;

// ---------- 효과음 정의 ----------
// layers: noise(대역 노이즈) / osc(음정) / click(짧은 타격). 값이 다르면 같은 계열이라도 소리가 다르다.
//   noise: { type:'noise', band:[시작Hz, 끝Hz], q, dur, gain, rate }
//   osc  : { type:'osc', wave, f:[시작Hz, 끝Hz], dur, gain, detune, lp:[a,b] }
export const SFX_SPEC = {
  // 아마존
  bowFan: { family: 'bow', cd: 75, layers: [{ type: 'noise', band: [2900, 950], q: 1.7, dur: 0.12, gain: 0.13, rate: 1.9 }, { type: 'osc', wave: 'triangle', f: [1180, 620], dur: 0.06, gain: 0.04 }] },
  javelinSplit: { family: 'storm', cd: 130, layers: [{ type: 'osc', wave: 'sawtooth', f: [640, 180], dur: 0.16, gain: 0.1, lp: [2400, 700] }, { type: 'noise', band: [3800, 1400], q: 3, dur: 0.18, gain: 0.12, rate: 2.2 }] },
  chakram: { family: 'thrown', cd: 110, layers: [{ type: 'noise', band: [4200, 1900], q: 3.2, dur: 0.16, gain: 0.11, rate: 2.4 }, { type: 'osc', wave: 'triangle', f: [1480, 900], dur: 0.14, gain: 0.07 }] },
  shardBlast: { family: 'fire', cd: 120, layers: [{ type: 'noise', band: [1600, 500], q: 1.2, dur: 0.16, gain: 0.13, rate: 1.3 }, { type: 'osc', wave: 'square', f: [420, 120], dur: 0.1, gain: 0.06 }] },
  arrowRain: { family: 'bow', cd: 220, layers: [{ type: 'noise', band: [3200, 1100], q: 0.9, dur: 0.4, gain: 0.1, rate: 1.4 }, { type: 'osc', wave: 'square', f: [760, 320], dur: 0.05, gain: 0.045 }] },
  pierceShot: { family: 'bow', cd: 140, layers: [{ type: 'noise', band: [3600, 1200], q: 2.6, dur: 0.22, gain: 0.12, rate: 2.6 }, { type: 'osc', wave: 'sawtooth', f: [1900, 700], dur: 0.1, gain: 0.05 }] },
  // 소서리스
  orbLaunch: { family: 'frost', cd: 120, layers: [{ type: 'osc', wave: 'sine', f: [920, 1480], dur: 0.2, gain: 0.1 }, { type: 'noise', band: [2200, 5200], q: 1.1, dur: 0.16, gain: 0.07, rate: 1.6 }] },
  blizzardField: { family: 'frost', cd: 320, layers: [{ type: 'noise', band: [4200, 1800], q: 0.8, dur: 0.34, gain: 0.08, rate: 1.2 }, { type: 'osc', wave: 'sine', f: [1320, 640], dur: 0.3, gain: 0.05 }] },
  chainZap: { family: 'storm', cd: 100, layers: [{ type: 'noise', band: [5600, 1600], q: 4, dur: 0.14, gain: 0.13, rate: 2.8 }, { type: 'osc', wave: 'square', f: [2400, 900], dur: 0.07, gain: 0.04 }] },
  meteorCall: { family: 'fire', cd: 160, layers: [{ type: 'osc', wave: 'sine', f: [120, 34], dur: 0.5, gain: 0.24 }, { type: 'noise', band: [800, 160], q: 0.9, dur: 0.45, gain: 0.13, rate: 0.9 }] },
  frostburst: { family: 'frost', cd: 150, layers: [{ type: 'noise', band: [1500, 5200], q: 1.4, dur: 0.3, gain: 0.13, rate: 1.7 }, { type: 'osc', wave: 'triangle', f: [2400, 1180], dur: 0.12, gain: 0.05 }] },
  hydra: { family: 'summon', cd: 160, layers: [{ type: 'osc', wave: 'sawtooth', f: [430, 150], dur: 0.3, gain: 0.1, lp: [1500, 600] }, { type: 'noise', band: [900, 700], q: 1.2, dur: 0.26, gain: 0.07, rate: 0.8 }] },
  // 바바리안
  whirlBlade: { family: 'blade', cd: 190, layers: [{ type: 'noise', band: [2400, 1200], q: 1.7, dur: 0.16, gain: 0.07, rate: 1.5 }, { type: 'osc', wave: 'sawtooth', f: [420, 260], dur: 0.12, gain: 0.04 }] },
  twinAxe: { family: 'thrown', cd: 110, layers: [{ type: 'noise', band: [1800, 620], q: 1.4, dur: 0.14, gain: 0.12, rate: 1.3 }, { type: 'osc', wave: 'triangle', f: [560, 300], dur: 0.1, gain: 0.06 }] },
  maulArc: { family: 'blade', cd: 150, layers: [{ type: 'osc', wave: 'square', f: [230, 72], dur: 0.2, gain: 0.2, lp: [1400, 420] }, { type: 'noise', band: [1100, 300], q: 1.1, dur: 0.16, gain: 0.12, rate: 1.0 }] },
  earthLine: { family: 'ground', cd: 170, layers: [{ type: 'osc', wave: 'sine', f: [86, 30], dur: 0.42, gain: 0.24 }, { type: 'noise', band: [520, 150], q: 0.8, dur: 0.34, gain: 0.12, rate: 0.7 }] },
  decisiveThrust: { family: 'blade', cd: 140, layers: [{ type: 'noise', band: [5200, 2200], q: 3.4, dur: 0.12, gain: 0.13, rate: 2.9 }, { type: 'osc', wave: 'square', f: [1500, 420], dur: 0.08, gain: 0.05 }] },
  stompKick: { family: 'ground', cd: 180, layers: [{ type: 'osc', wave: 'sine', f: [96, 40], dur: 0.3, gain: 0.26 }, { type: 'noise', band: [700, 240], q: 0.9, dur: 0.22, gain: 0.14, rate: 0.8 }] },
};

// ---------- PHASE F — 전투 피드백 효과음 ----------
// 기존 효과음(hit/crit/kill/levelup)은 그대로 두고, '강한 공격·처형·정예/보스 처치'만 새로 만든다.
// 무기 계열(family)을 두지 않으므로 계열 동시 발음 상한 구조(SFX_FAMILY_MAX)는 변하지 않는다.
Object.assign(SFX_SPEC, {
  heavyImpact: { cd: 95, layers: [{ type: 'osc', wave: 'sine', f: [150, 44], dur: 0.24, gain: 0.24 }, { type: 'noise', band: [1900, 420], q: 1.5, dur: 0.16, gain: 0.14, rate: 1.2 }] },
  executeSlash: { cd: 150, layers: [{ type: 'noise', band: [6200, 1900], q: 3.8, dur: 0.16, gain: 0.16, rate: 2.8 }, { type: 'osc', wave: 'sawtooth', f: [880, 110], dur: 0.22, gain: 0.1, lp: [3200, 600] }] },
  eliteDown: { cd: 220, layers: [{ type: 'osc', wave: 'sine', f: [118, 32], dur: 0.42, gain: 0.22 }, { type: 'noise', band: [760, 200], q: 0.9, dur: 0.3, gain: 0.14, rate: 0.9 }, { type: 'osc', wave: 'triangle', f: [420, 210], dur: 0.18, gain: 0.06 }] },
  bossDown: { cd: 600, layers: [{ type: 'osc', wave: 'sawtooth', f: [92, 24], dur: 0.85, gain: 0.26, lp: [1200, 200] }, { type: 'noise', band: [520, 90], q: 0.7, dur: 0.9, gain: 0.18, rate: 0.6 }, { type: 'osc', wave: 'sine', f: [232, 58], dur: 0.55, gain: 0.12 }] },
});

// 계열별 동시 발음 상한 — 같은 계열이 여럿 터지면 소리가 뭉개지므로 동시에 이 수까지만 낸다.
export const SFX_FAMILY_MAX = { bow: 2, thrown: 2, blade: 2, ground: 2, fire: 2, frost: 2, storm: 2, summon: 1 };
// 전체 동시 발음·초당 발음 상한(모든 계열 합계)
export const SFX_GLOBAL = { maxVoices: 22, windowMs: 120, maxPerWindow: 9 };

/** 무기 → 효과음 이름 (검증·디버그용) */
export const weaponSfx = (id) => (WEAPON_FX[id] ? WEAPON_FX[id].sfx : null);

// =====================================================================================
// PROJECT 3 PHASE E — 무기 아트 레이어 (일반 18 + 초월 18)
// -------------------------------------------------------------------------------------
// 이 블록은 **그리기 사양**만 담는다. 무기 수치·판정·발사 수는 data.js/weapons.js 에만 있고
// 여기서는 읽지도 바꾸지도 않는다. render.js 가 이 사양을 그대로 해석해 그린다.
//
//  · sigil  : 무기 표식(시전·투사체 뒤에 깔리는 문양). 14개 도형 × 반복/회전/눈금 조합.
//  · trail  : 궤적 레이어 배열. 레이어 1개 = 1겹. 초월은 **항상 2겹 이상**(고유 궤적 + 잔상).
//  · evo    : 초월 전용 — 다른 sigil·trail·잔상 수(echo)·고리 수(rings)·지면 레이어(hazard)·효과음.
//  · fam    : 같은 직업 안에서도 실루엣이 갈리는 시각 계열(검증이 직업별 6종 서로 다름을 강제).
//  · hueShift: 아트디렉션 §6 '초월 = 계열색 12° 시프트' 고정값(검증 대상).
// 가독성 예산: 레이어 알파는 FX.effectAlphaMax(0.62)보다 낮은 0.45 를 상한으로 쓴다.
// =====================================================================================
export const ART_LAYER_ALPHA_MAX = 0.45;
export const ART_HUE_SHIFT = 12;

export const WEAPON_ART = {
  // ===================== 🏹 아마존 — 빠른 투사체 · 관통 궤적 · 파편 · 낙하 =====================
  multiShot: {
    fam: 'fan', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'chevron', n: 3, r0: 5, r1: 18, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'fan', len: 28, w: 2.4, a: 0.32, n: 3, spread: 0.4 }],
    impactExtra: { shape: 'chevron', r: 9, a: 0.4 },
    evo: {
      sigil: { shape: 'chevron', n: 9, r0: 9, r1: 26, spin: 0.9, ticks: 9, ring: 0, glyphScale: 1.34, tickLen: 0.12 },
      trail: [{ k: 'fan', len: 54, w: 2.0, a: 0.4, n: 5, spread: 0.95 }, { k: 'spiral', len: 40, w: 1.3, a: 0.26, n: 2, twist: 2.6 }],
      echo: 3, rings: 2, sound: 'bowFanEvo',
    },
  },
  lightningFury: {
    fam: 'bolt', element: 'storm', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'bolt', n: 2, r0: 4, r1: 22, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'bolt', len: 34, w: 2.4, a: 0.34, seg: 4, amp: 7 }],
    impactExtra: { shape: 'bolt', r: 10, a: 0.42 },
    evo: {
      sigil: { shape: 'bolt', n: 6, r0: 8, r1: 30, spin: 1.4, ticks: 12, ring: 0, glyphScale: 1.26, tickLen: 0.18 },
      trail: [{ k: 'bolt', len: 70, w: 2.2, a: 0.42, seg: 7, amp: 12 }, { k: 'ring', len: 26, w: 1.2, a: 0.24, n: 3, gap: 14 }],
      echo: 2, rings: 2, sound: 'javelinSplitEvo',
    },
  },
  returningChakram: {
    fam: 'disc', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'ring', n: 0, r0: 10, r1: 16, spin: 3, ticks: 6, ring: 0 },
    trail: [{ k: 'arc', len: 30, w: 2.2, a: 0.3, n: 2, sweep: 1.5 }],
    impactExtra: { shape: 'ring', r: 8, a: 0.36 },
    evo: {
      sigil: { shape: 'ring', n: 8, r0: 12, r1: 28, spin: 4.4, ticks: 16, ring: 1, ringScale: 1.18, glyphScale: 1.44, tickLen: 0.10 },
      trail: [{ k: 'arc', len: 52, w: 2.4, a: 0.4, n: 3, sweep: 2.2 }, { k: 'twin', len: 36, w: 1.2, a: 0.24, gap: 9 }],
      echo: 4, rings: 2, sound: 'chakramEvo',
    },
  },
  shardburst: {
    fam: 'shards', element: 'fire', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'wedge', n: 4, r0: 6, r1: 16, spin: 0.6, ticks: 0, ring: 0 },
    trail: [{ k: 'shard', len: 22, w: 2.0, a: 0.3, n: 3 }],
    impactExtra: { shape: 'star', r: 9, a: 0.4 },
    evo: {
      sigil: { shape: 'star', n: 10, r0: 8, r1: 24, spin: 1.8, ticks: 10, ring: 0, glyphScale: 1.30, tickLen: 0.22 },
      trail: [{ k: 'shard', len: 40, w: 2.2, a: 0.38, n: 6 }, { k: 'smoke', len: 28, w: 1.4, a: 0.2, n: 3 }],
      echo: 3, rings: 2, sound: 'shardBlastEvo',
    },
  },
  arrowstorm: {
    fam: 'rain', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'ring', n: 6, r0: 12, r1: 20, spin: 0.4, ticks: 6, ring: 0 },
    trail: [{ k: 'rain', len: 26, w: 1.8, a: 0.28, n: 3 }],
    impactExtra: { shape: 'ring', r: 10, a: 0.34 },
    evo: {
      sigil: { shape: 'ring', n: 12, r0: 16, r1: 34, spin: 1.1, ticks: 18, ring: 1, ringScale: 1.36, glyphScale: 1.38, tickLen: 0.12 },
      trail: [{ k: 'rain', len: 44, w: 2.2, a: 0.36, n: 6 }, { k: 'ring', len: 30, w: 1.2, a: 0.22, n: 2, gap: 22 }],
      echo: 2, rings: 2, hazard: 'requiem', sound: 'arrowRainEvo',
    },
  },
  piercer: {
    fam: 'lance', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'wedge', n: 1, r0: 0, r1: 26, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'lance', len: 40, w: 2.6, a: 0.36 }],
    impactExtra: { shape: 'wedge', r: 11, a: 0.44 },
    evo: {
      sigil: { shape: 'wedge', n: 3, r0: 0, r1: 38, spin: 0, ticks: 8, ring: 0, glyphScale: 1.48, tickLen: 0.18 },
      trail: [{ k: 'lance', len: 86, w: 3.0, a: 0.44 }, { k: 'spiral', len: 48, w: 1.2, a: 0.22, n: 2, twist: 1.6 }],
      echo: 4, rings: 2, sound: 'pierceShotEvo',
    },
  },

  // ===================== ❄️ 소서리스 — 냉기 · 번개 · 화염 · 소환 =====================
  frozenOrb: {
    fam: 'orb', element: 'frost', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'ring', n: 3, r0: 9, r1: 17, spin: 1.2, ticks: 0, ring: 0 },
    trail: [{ k: 'flake', len: 22, w: 1.8, a: 0.26, n: 3 }],
    impactExtra: { shape: 'flake', r: 9, a: 0.4 },
    evo: {
      sigil: { shape: 'flake', n: 8, r0: 10, r1: 26, spin: 1.6, ticks: 12, ring: 1, ringScale: 1.09, glyphScale: 1.34, tickLen: 0.10 },
      trail: [{ k: 'flake', len: 38, w: 2.0, a: 0.36, n: 6 }, { k: 'ring', len: 24, w: 1.1, a: 0.2, n: 2, gap: 12 }],
      echo: 3, rings: 2, sound: 'orbLaunchEvo',
    },
  },
  blizzard: {
    fam: 'snow', element: 'frost', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'spiral', n: 4, r0: 8, r1: 24, spin: 0.8, ticks: 0, ring: 0 },
    trail: [{ k: 'smoke', len: 20, w: 1.6, a: 0.22, n: 2 }],
    impactExtra: { shape: 'flake', r: 8, a: 0.34 },
    evo: {
      sigil: { shape: 'spiral', n: 8, r0: 12, r1: 34, spin: 1.9, ticks: 16, ring: 0, glyphScale: 1.26, tickLen: 0.22 },
      trail: [{ k: 'spiral', len: 40, w: 1.8, a: 0.3, n: 3, twist: 3.4 }, { k: 'flake', len: 26, w: 1.2, a: 0.2, n: 4 }],
      echo: 2, rings: 2, hazard: 'whiteout', sound: 'blizzardFieldEvo',
    },
  },
  chainLightning: {
    fam: 'chain', element: 'storm', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'knot', n: 4, r0: 6, r1: 18, spin: 0.4, ticks: 0, ring: 0 },
    trail: [{ k: 'bolt', len: 26, w: 2.0, a: 0.3, seg: 3, amp: 5 }],
    impactExtra: { shape: 'bolt', r: 9, a: 0.4 },
    evo: {
      sigil: { shape: 'knot', n: 8, r0: 10, r1: 30, spin: 1.6, ticks: 14, ring: 0, glyphScale: 1.44, tickLen: 0.12 },
      trail: [{ k: 'bolt', len: 48, w: 2.2, a: 0.4, seg: 6, amp: 10 }, { k: 'ring', len: 22, w: 1.0, a: 0.2, n: 2, gap: 9 }],
      echo: 2, rings: 2, sound: 'chainZapEvo',
    },
  },
  meteor: {
    fam: 'comet', element: 'fire', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'arc', n: 3, r0: 10, r1: 20, spin: 0.5, ticks: 0, ring: 0 },
    trail: [{ k: 'smoke', len: 30, w: 2.4, a: 0.3, n: 3 }],
    impactExtra: { shape: 'arc', r: 12, a: 0.42 },
    evo: {
      sigil: { shape: 'arc', n: 9, r0: 12, r1: 34, spin: 1.2, ticks: 9, ring: 0, glyphScale: 1.30, tickLen: 0.18 },
      trail: [{ k: 'smoke', len: 56, w: 2.6, a: 0.36, n: 5 }, { k: 'comet', len: 40, w: 1.6, a: 0.26 }],
      echo: 3, rings: 2, hazard: 'pillar', sound: 'meteorCallEvo',
    },
  },
  frostburst: {
    fam: 'nova', element: 'frost', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'star', n: 6, r0: 8, r1: 22, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'ring', len: 18, w: 1.6, a: 0.22, n: 2, gap: 10 }],
    impactExtra: { shape: 'star', r: 10, a: 0.4 },
    evo: {
      sigil: { shape: 'star', n: 12, r0: 12, r1: 32, spin: 0.6, ticks: 12, ring: 1, ringScale: 1.00, glyphScale: 1.38, tickLen: 0.10 },
      trail: [{ k: 'ring', len: 34, w: 1.8, a: 0.3, n: 4, gap: 12 }, { k: 'flake', len: 22, w: 1.1, a: 0.18, n: 3 }],
      echo: 2, rings: 2, hazard: 'glacier', sound: 'frostburstEvo',
    },
  },
  emberWyrm: {
    fam: 'triad', element: 'summon', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'triad', n: 3, r0: 6, r1: 20, spin: 0.2, ticks: 0, ring: 0 },
    trail: [{ k: 'smoke', len: 22, w: 2.0, a: 0.24, n: 2 }],
    impactExtra: { shape: 'triad', r: 9, a: 0.38 },
    evo: {
      sigil: { shape: 'triad', n: 6, r0: 9, r1: 28, spin: 0.7, ticks: 10, ring: 0, glyphScale: 1.48, tickLen: 0.22 },
      trail: [{ k: 'smoke', len: 34, w: 2.2, a: 0.3, n: 4 }, { k: 'shard', len: 20, w: 1.2, a: 0.18, n: 3 }],
      echo: 2, rings: 2, hazard: 'scales', sound: 'hydraEvo',
    },
  },

  // ===================== 🪓 바바리안 — 강한 타격 · 회전 궤적 · 지면 균열 · 충격파 =====================
  whirlwind: {
    fam: 'whirl', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'arc', n: 2, r0: 14, r1: 34, spin: 2.6, ticks: 0, ring: 0 },
    trail: [{ k: 'arc', len: 24, w: 2.6, a: 0.26, n: 2, sweep: 1.2 }],
    impactExtra: { shape: 'arc', r: 10, a: 0.4 },
    evo: {
      sigil: { shape: 'arc', n: 3, r0: 18, r1: 44, spin: 2.2, ticks: 8, ring: 1, ringScale: 1.18, glyphScale: 1.34, tickLen: 0.12 },
      trail: [{ k: 'twin', len: 40, w: 2.4, a: 0.34, gap: 14 }, { k: 'arc', len: 30, w: 1.4, a: 0.22, n: 2, sweep: 1.8 }],
      echo: 2, rings: 2, hazard: 'blades', sound: 'whirlBladeEvo',
    },
  },
  doubleThrow: {
    fam: 'twinAxe', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'axe', n: 2, r0: 8, r1: 22, spin: 0.4, ticks: 0, ring: 0 },
    trail: [{ k: 'twin', len: 26, w: 2.0, a: 0.3, gap: 6 }],
    impactExtra: { shape: 'axe', r: 10, a: 0.42 },
    evo: {
      sigil: { shape: 'axe', n: 4, r0: 10, r1: 32, spin: 1.2, ticks: 8, ring: 0, glyphScale: 1.26, tickLen: 0.18 },
      trail: [{ k: 'twin', len: 46, w: 2.2, a: 0.4, gap: 10 }, { k: 'spiral', len: 34, w: 1.2, a: 0.22, n: 2, twist: 5.0 }],
      echo: 3, rings: 2, sound: 'twinAxeEvo',
    },
  },
  hammerOfAncients: {
    fam: 'hammer', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'hammer', n: 1, r0: 0, r1: 24, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'ribbon', len: 26, w: 3.4, a: 0.3 }],
    impactExtra: { shape: 'hammer', r: 12, a: 0.44 },
    evo: {
      sigil: { shape: 'hammer', n: 3, r0: 0, r1: 34, spin: 0, ticks: 6, ring: 0, glyphScale: 1.44, tickLen: 0.10 },
      trail: [{ k: 'ribbon', len: 44, w: 4.0, a: 0.4 }, { k: 'dust', len: 30, w: 1.8, a: 0.22, n: 4 }],
      echo: 2, rings: 2, sound: 'maulArcEvo',
    },
  },
  seismicSlam: {
    fam: 'fissure', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'fissure', n: 5, r0: 6, r1: 24, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'crack', len: 22, w: 1.8, a: 0.26, n: 3 }],
    impactExtra: { shape: 'fissure', r: 11, a: 0.4 },
    evo: {
      sigil: { shape: 'fissure', n: 9, r0: 8, r1: 36, spin: 0, ticks: 12, ring: 0, glyphScale: 1.30, tickLen: 0.22 },
      trail: [{ k: 'crack', len: 44, w: 2.2, a: 0.36, n: 6 }, { k: 'dust', len: 28, w: 1.6, a: 0.22, n: 3 }],
      echo: 2, rings: 2, sound: 'earthLineEvo',
    },
  },
  decisiveStrike: {
    fam: 'thrust', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'wedge', n: 2, r0: 4, r1: 28, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'lance', len: 22, w: 2.2, a: 0.3 }],
    impactExtra: { shape: 'wedge', r: 12, a: 0.44 },
    evo: {
      sigil: { shape: 'wedge', n: 5, r0: 4, r1: 40, spin: 0, ticks: 10, ring: 1, ringScale: 1.09, glyphScale: 1.38, tickLen: 0.12 },
      trail: [{ k: 'lance', len: 52, w: 2.6, a: 0.42 }, { k: 'ribbon', len: 32, w: 1.6, a: 0.22 }],
      echo: 3, rings: 2, sound: 'decisiveThrustEvo',
    },
  },
  groundStomp: {
    fam: 'stomp', element: 'none', hueShift: ART_HUE_SHIFT,
    sigil: { shape: 'stomp', n: 2, r0: 10, r1: 24, spin: 0, ticks: 0, ring: 0 },
    trail: [{ k: 'dust', len: 18, w: 1.6, a: 0.24, n: 3 }],
    impactExtra: { shape: 'stomp', r: 10, a: 0.4 },
    evo: {
      sigil: { shape: 'stomp', n: 6, r0: 12, r1: 36, spin: 0, ticks: 12, ring: 0, glyphScale: 1.48, tickLen: 0.18 },
      trail: [{ k: 'ring', len: 30, w: 2.0, a: 0.3, n: 3, gap: 14 }, { k: 'dust', len: 24, w: 1.4, a: 0.2, n: 4 }],
      echo: 2, rings: 2, sound: 'stompKickEvo',
    },
  },
};

export const WEAPON_ART_IDS = Object.keys(WEAPON_ART);
export const weaponArt = (id) => WEAPON_ART[id] || null;
/** 초월 효과음 이름(일반 이름 + Evo) — weapons.js 가 wpn.evo 일 때 이 이름을 쓴다 */
export const evoSfxName = (id) => (WEAPON_ART[id] ? WEAPON_ART[id].evo.sound : null);

// ---------- 초월 효과음 합성 정의 ----------
// 일반 무기와 '다른 소리'여야 한다(브리프 §4). 기존 WebAudio 합성기(SFX_SPEC.layers)를 그대로 쓰므로
// 구조·게이트(계열 동시 발음·전체 창 상한)는 변하지 않는다. base 레이어를 살짝 올리고,
// 저역 타격(무게) + 고역 잔향(초월의 '한 겹')을 더한다.
for (const [id, art] of Object.entries(WEAPON_ART)) {
  const base = SFX_SPEC[WEAPON_FX[id].sfx];
  if (!base || !art.evo || !art.evo.sound) continue;
  const lifted = base.layers.map((L) => (
    L.type === 'noise'
      ? { ...L, band: [Math.round(L.band[0] * 1.06), Math.round(L.band[1] * 1.06)], gain: +(L.gain * 0.9).toFixed(4) }
      : { ...L, f: [Math.round(L.f[0] * 0.97), Math.round(L.f[1] * 0.94)], gain: +(L.gain * 0.9).toFixed(4) }
  ));
  SFX_SPEC[art.evo.sound] = {
    family: base.family,
    cd: Math.max(60, Math.round(base.cd * 0.92)),
    layers: [
      ...lifted,
      { type: 'osc', wave: 'sine', f: [168, 52], dur: 0.22, gain: 0.11 },
      { type: 'noise', band: [5600, 1200], q: 3.4, dur: 0.2, gain: 0.06, rate: 2.4 },
    ],
  };
}
export const EVO_SFX_IDS = Object.values(WEAPON_ART).map((a) => a.evo.sound);

// =====================================================================================
// PROJECT 3 PHASE F — 전투 피드백(타격감) 사양
// -------------------------------------------------------------------------------------
// "맞았다 / 강하게 맞았다 / 결정타다 / 죽었다 / 컸다"가 **한눈에 갈리도록** 이벤트 9종의
// 연출 강도를 한 표에 고정한다. 이 표는 그리기·소리·흔들림의 세기만 담는다.
//   · 피해량·확률·쿨다운·판정은 data.js / weapons.js / game.js 에만 있다(이 표는 읽지 않는다).
//   · 시뮬레이션을 멈추는 히트스톱은 쓰지 않는다(브리프 §3). 강조는 '짧은 감속 없는' 섬광·파편·링·셰이크로만.
//   · 흔들림 세기는 사용자 설정(0~100%)이 곱해진 뒤 적용된다 → shake 값은 '최대치'다.
//   · 모든 값은 FX.effectAlphaMax(0.62)와 FX.shakeMax(18) 안에서만 쓴다.
//
// tier: 체감 강도 순위(1 일반 → 6 보스 처치). 검증이 이 순서와 수치 단조성을 확인한다.
export const FEEDBACK_KINDS = ['hit', 'bossHit', 'heavy', 'crit', 'execute', 'kill', 'eliteKill', 'bossKill', 'levelUp'];

export const HIT_FEEDBACK = {
  // 1) 일반 피격 — 아주 짧은 점섬광 + 작은 링. 연속 타격에서도 리듬만 남긴다.
  hit: {
    id: 'hit', label: '일반 피격', tier: 1, color: '#fff1d6',
    flash: { a: 0.30, dur: 0.07, tint: '#fff3d6' },
    shards: { n: 1, speed: [80, 160], len: 5, r: 1.8, colors: ['#ffe9b0', '#d8c9a8'] },
    ripple: { r: 20, a: 0.32, life: 0.12, width: 1.8 },
    shock: null, swing: 0, pop: 0, screen: null,
    shake: { amp: 0.7, dur: 0.07 }, sound: 'hit',
  },
  // 2) 보스 피격 — 보랏빛 섬광 + 두꺼운 링. '단단한 것을 때렸다'는 감각.
  bossHit: {
    id: 'bossHit', label: '보스 피격', tier: 2, color: '#c9a6ff',
    flash: { a: 0.38, dur: 0.09, tint: '#d8c0ff' },
    shards: { n: 2, speed: [90, 190], len: 6, r: 2.0, colors: ['#e6d8ff', '#b9a6e0', '#cfc4b4'] },
    ripple: { r: 34, a: 0.36, life: 0.14, width: 2.4 },
    shock: null, swing: 0, pop: 0, screen: null,
    shake: { amp: 1.6, dur: 0.09 }, sound: 'slam',
  },
  // 3) 강한 공격 — 금속 파편 + 지면 충격 + 공격 잔상. '무게'가 실린 한 방.
  heavy: {
    id: 'heavy', label: '강한 공격', tier: 3, color: '#ffd08a',
    flash: { a: 0.48, dur: 0.11, tint: '#ffd9a0' },
    shards: { n: 4, speed: [120, 300], len: 7, r: 2.4, colors: ['#ffd9a0', '#c9c2b4', '#e7decb'] },
    ripple: { r: 36, a: 0.36, life: 0.14, width: 2.4 },
    shock: null,
    swing: 2, pop: 0.06, screen: null,
    shake: { amp: 3.0, dur: 0.12 }, sound: 'heavyImpact',
  },
  // 4) 치명타 — 금빛 섬광 + 큰 링 + 화면 가장자리 미세한 금빛.
  crit: {
    id: 'crit', label: '치명타', tier: 4, color: '#ffe36b',
    flash: { a: 0.60, dur: 0.13, tint: '#ffe36b' },
    shards: { n: 6, speed: [150, 360], len: 9, r: 2.8, colors: ['#ffd66a', '#fff1c4', '#c9c2b4'] },
    ripple: { r: 58, a: 0.42, life: 0.20, width: 3.0 },
    shock: { r: 98, a: 0.42, life: 0.26, ticks: 12 },
    swing: 3, pop: 0.075, screen: { a: 0.03, life: 0.16, color: '#ffd23f' },
    shake: { amp: 4.2, dur: 0.14 }, sound: 'crit',
  },
  // 5) 처형 — 한 번 꺼지는 암전 + 세로 칼날(기존 executeFlash) + 흰 파편.
  execute: {
    id: 'execute', label: '처형', tier: 5, color: '#fff4e0',
    flash: { a: 0.52, dur: 0.16, tint: '#ffd6a0' },
    shards: { n: 8, speed: [160, 380], len: 10, r: 2.8, colors: ['#fff4e0', '#e7decb', '#c9a15a'] },
    ripple: { r: 42, a: 0.42, life: 0.18, width: 2.6 },
    shock: { r: 112, a: 0.46, life: 0.28, ticks: 14 },
    swing: 2, pop: 0.05, screen: { a: 0.03, life: 0.2, color: '#ffe7c4' },
    shake: { amp: 5.0, dur: 0.18 }, sound: 'executeSlash',
  },
  // 6) 몬스터 사망 — 사망 파편(금속·뼈·재)이 낮게 튄다. 흔들림은 거의 없음(연속 처치에서 어지럽지 않게).
  kill: {
    id: 'kill', label: '몬스터 사망', tier: 2, color: '#b07a4a',
    flash: null,
    shards: { n: 8, speed: [90, 240], len: 8, r: 2.2, colors: ['#c9c2b4', '#e7decb', '#8c8378', '#ff7a3a'] },
    ripple: null, shock: null, swing: 0, pop: 0, screen: null,
    shake: { amp: 1.0, dur: 0.08 }, sound: 'kill',
  },
  // 7) 정예 처치 — 사망 파편 + 지면 충격 링 + 금빛 화면.
  eliteKill: {
    id: 'eliteKill', label: '정예 처치', tier: 4, color: '#ffd06a',
    flash: null,
    shards: { n: 14, speed: [140, 340], len: 11, r: 2.8, colors: ['#ffd06a', '#c9c2b4', '#e7decb', '#ff7a3a'] },
    ripple: null, shock: { r: 110, a: 0.50, life: 0.36, ticks: 12 }, swing: 0, pop: 0, screen: { a: 0.03, life: 0.24, color: '#ffd06a' },
    shake: { amp: 5.5, dur: 0.22 }, sound: 'eliteDown',
  },
  // 8) 보스 처치 — 화면이 한 번 붉게 밝아지고 큰 지면 충격 + 많은 파편. (히트스톱 없음)
  bossKill: {
    id: 'bossKill', label: '보스 처치', tier: 6, color: '#ff7a4a',
    flash: null,
    shards: { n: 26, speed: [180, 460], len: 14, r: 3.6, colors: ['#ff7a4a', '#ffd06a', '#c9c2b4', '#e7decb', '#8c8378'] },
    ripple: null, shock: { r: 260, a: 0.55, life: 0.6, ticks: 18 }, swing: 0, pop: 0, screen: { a: 0.075, life: 0.5, color: '#ff5a3a' },
    shake: { amp: 14, dur: 0.5 }, sound: 'bossDown',
  },
  // 9) 레벨업 — 금빛 지면 충격 + 위로 솟는 파편 + 화면 금빛.
  levelUp: {
    id: 'levelUp', label: '레벨업', tier: 5, color: '#ffe28a',
    flash: null,
    shards: { n: 16, speed: [80, 220], len: 12, r: 2.6, colors: ['#ffe28a', '#fff6cf', '#d9a441'] },
    ripple: null, shock: { r: 90, a: 0.46, life: 0.5, ticks: 14 }, swing: 0, pop: 0, screen: { a: 0.055, life: 0.4, color: '#ffe28a' },
    shake: { amp: 3.5, dur: 0.22 }, sound: 'levelup',
  },
};

/** 이벤트 사양 조회 */
export const feedbackSpec = (kind) => HIT_FEEDBACK[kind] || null;

/**
 * 한 번의 피해가 어떤 피드백인가 — 규칙은 한 곳에만 둔다(검증·문서가 같은 함수를 쓴다).
 *   보스의 '일반 피해'는 보스 피격, 그 외는 치명타 > 강한 공격 > 일반 순.
 *   (보스에게 들어간 치명타는 치명타로 — 더 강한 연출이 이긴다.)
 */
export function classifyHitEvent({ crit = false, heavy = false, boss = false } = {}) {
  if (crit) return 'crit';
  if (heavy) return 'heavy';
  if (boss) return 'bossHit';
  return 'hit';
}

/** 이벤트 구분 서명 — 두 이벤트가 '같은 연출'로 보이지 않는지 검증에 쓴다 */
export function feedbackSignature(spec) {
  if (!spec) return null;
  return [
    spec.flash ? spec.flash.a : 0,
    spec.shards ? spec.shards.n : 0,
    spec.ripple ? spec.ripple.r : 0,
    spec.shock ? spec.shock.r : 0,
    spec.swing || 0,
    spec.screen ? spec.screen.a : 0,
    spec.pop || 0,
    spec.shake.amp,
    spec.sound,
  ].join('|');
}

// ---------- 화면 흔들림 설정 (사용자 조절 · localStorage 저장) ----------
// 0% = 완전히 끄기. 값은 실제 셰이크 진폭에 곱해진다(그리기 코드는 cam.shake 하나만 본다).
export const FX_PREF_KEY = 'diablo-survivor-fx-prefs';
export const FX_PREF_DEFAULT = Object.freeze({ shakePct: 100 });
export const FX_SHAKE_PRESETS = Object.freeze([
  { pct: 0, label: '끄기' },
  { pct: 35, label: '약하게' },
  { pct: 70, label: '보통' },
  { pct: 100, label: '기본' },
]);

export function normalizeFxPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const n = Number(src.shakePct);
  const pct = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : FX_PREF_DEFAULT.shakePct;
  return { shakePct: pct };
}

export function readFxPrefs(store = globalThis.localStorage) {
  try {
    const raw = store && store.getItem ? store.getItem(FX_PREF_KEY) : null;
    if (!raw) return { ...FX_PREF_DEFAULT };
    return normalizeFxPrefs(JSON.parse(raw));
  } catch {
    return { ...FX_PREF_DEFAULT };
  }
}

export function writeFxPrefs(patch, store = globalThis.localStorage) {
  const next = normalizeFxPrefs({ ...readFxPrefs(store), ...(patch && typeof patch === 'object' ? patch : {}) });
  try {
    if (store && store.setItem) store.setItem(FX_PREF_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/** 설정 → 실제 셰이크 배율(0~1) */
export const fxShakeScale = (prefs) => normalizeFxPrefs(prefs).shakePct / 100;

// ---------- 연출 전용 난수 ----------
// 게임 난수(Math.random: 치명타·드랍·스폰)와 **분리**한다. 연출이 몇 개의 파편을 굴리든
// 피해·확률의 난수 순서가 바뀌지 않는다(피해 판정 불변의 근거).
let FX_SEED = 0x9e3779b9;
export function reseedFxRand(seed = 0x9e3779b9) {
  FX_SEED = (seed >>> 0) || 0x9e3779b9;
}
export function fxRand() {
  let x = FX_SEED;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  FX_SEED = x;
  return x / 4294967296;
}
export const fxRandRange = (a, b) => a + fxRand() * (b - a);
