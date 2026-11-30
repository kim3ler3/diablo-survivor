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

// 계열별 동시 발음 상한 — 같은 계열이 여럿 터지면 소리가 뭉개지므로 동시에 이 수까지만 낸다.
export const SFX_FAMILY_MAX = { bow: 2, thrown: 2, blade: 2, ground: 2, fire: 2, frost: 2, storm: 2, summon: 1 };
// 전체 동시 발음·초당 발음 상한(모든 계열 합계)
export const SFX_GLOBAL = { maxVoices: 22, windowMs: 120, maxPerWindow: 9 };

/** 무기 → 효과음 이름 (검증·디버그용) */
export const weaponSfx = (id) => (WEAPON_FX[id] ? WEAPON_FX[id].sfx : null);
