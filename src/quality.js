// 디아블로 서바이버 — PROJECT 3 PHASE J: 그래픽 품질 설정(낮음 · 보통 · 높음)
//
// 이 파일은 **그리기 예산만** 정한다. 피해량·판정·스폰·난이도·타이머는 여기에 없다.
//   · render.js 는 이 값을 읽어 '무엇을 얼마나 그릴지'만 바꾼다.
//   · game.js / weapons.js / fx.js / data.js 는 이 모듈을 import 하지 않는다(전투 시뮬레이션 무관).
//   · Math.random 소비 순서도 바뀌지 않는다 → 같은 시드·같은 입력이면 세 단계의 전투 결과가 완전히 동일하다.
//     (검증: scripts/verify-project3-phase-j.mjs  D절 — 스텝 단위 상태 지문 대조)
//
// 값의 의미
//   particles    그리는 파티클 비율(1 = 전부, 0.3 = 3개 중 1개)
//   gemGlow      보석 뒤 광채(lighter 블릿)
//   gemSprite    보석 몸통을 프리렌더 스프라이트(아틀라스)로 그린다
//   gemSparkle   보석 위 반짝임(높음 전용)
//   pickupGlow   상자·고기·자석·폭탄의 glow/shadowBlur 계열
//   shadowBlur   캔버스 shadowBlur 사용 여부(소프트웨어 래스터에서 가장 비싼 축)
//   shadows      캐릭터·적 발밑 그림자
//   effectBudget 한 프레임에 그리는 이펙트 개체 수 상한(FX.effectBudget 를 넘을 수 없다)
//   effectLowFrac 저우선 이펙트(spark·dust)의 추가 상한 비율
//   explosionCap 한 프레임 폭발 겹 수
//   textCap      한 프레임에 그리는 피해 숫자 상한
//   textGlow     치명타·보스 숫자의 그라디언트/그림자 광채
//   ambient      배경 부유물 그리기 비율
//   ambientMirror 배경 부유물을 한 겹 더(높음)
//   mist/grade/lightPools/screenFx  후처리 레이어 on/off
//   markers      화면 밖 정예·보스 방향 표시
//   groundDetails 납작 바닥 디테일 밀도
//   dust         발밑 먼지 그리기 비율
//   trails       투사체 잔상 길이 비율
//   extraHalo    보석·상자 뒤 한 겹 더 큰 광휘(높음)

import { FX } from './fx.js';

export const QUALITY_KEY = 'diablo-survivor-quality';
export const QUALITY_LEVELS = ['low', 'normal', 'high'];
export const QUALITY_DEFAULT = 'normal';

export const QUALITY_INFO = {
  low: {
    id: 'low',
    name: '낮음',
    tag: '모바일 성능 우선',
    desc: '파티클·광채·후처리를 크게 줄인다',
    short: '성능',
  },
  normal: {
    id: 'normal',
    name: '보통',
    tag: '기본 · 균형',
    desc: 'PHASE B~I 연출 그대로 · 기본값',
    short: '기본',
  },
  high: {
    id: 'high',
    name: '높음',
    tag: '시각 효과 우선',
    desc: '보석 반짝임·광휘를 한 겹 더',
    short: '효과',
  },
};

const common = {
  particles: 1,
  gemGlow: true,
  gemSprite: true,
  gemSparkle: false,
  pickupGlow: true,
  shadowBlur: true,
  shadows: true,
  effectBudget: FX.effectBudget,
  effectLowFrac: 0.7,
  explosionCap: 3,
  textCap: 120,
  textGlow: true,
  ambient: 1,
  ambientMirror: false,
  mist: true,
  grade: true,
  lightPools: true,
  screenFx: true,
  markers: true,
  groundDetails: 1,
  dust: 1,
  trails: 1,
  extraHalo: false,
  // 투사체 장식(궤적 아트·표식·초월 광휘) — 본체·판정과 무관한 그리기 전용
  projectileArt: 1,
  projectileSigil: true,
  evoFlare: true,
};

export const QUALITY_PROFILE = {
  low: {
    ...common,
    id: 'low',
    particles: 0.34, // 3개 중 1개꼴
    gemGlow: false,
    pickupGlow: false,
    shadowBlur: false,
    shadows: false,
    effectBudget: Math.round(FX.effectBudget * 0.37), // 44
    effectLowFrac: 0.6,
    explosionCap: 2,
    textCap: 48,
    textGlow: false,
    ambient: 0.34,
    mist: false,
    grade: false,
    lightPools: false,
    screenFx: false,
    markers: false,
    groundDetails: 0.5,
    dust: 0.5,
    trails: 0.55,
    // 탄이 수백 개인 후반전에서 가장 비싼 축 — 절반만, 표식·초월 광휘는 생략
    projectileArt: 0.5,
    projectileSigil: false,
    evoFlare: false,
  },
  normal: {
    ...common,
    id: 'normal',
  },
  high: {
    ...common,
    id: 'high',
    gemSparkle: true,
    ambientMirror: true,
    trails: 1.15,
    extraHalo: true,
    textCap: 160,
  },
};

export function normalizeQuality(v) {
  return QUALITY_LEVELS.includes(v) ? v : QUALITY_DEFAULT;
}

// 저장된 품질을 읽는다(없거나 깨졌으면 기본 '보통').
export function readQuality(storage) {
  try {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return QUALITY_DEFAULT;
    return normalizeQuality(st.getItem(QUALITY_KEY));
  } catch {
    return QUALITY_DEFAULT;
  }
}

// 품질을 저장한다. 저장 실패(시크릿 모드·쿼터)는 조용히 무시하고 현재 세션 값은 유지한다.
export function writeQuality(level, storage) {
  const v = normalizeQuality(level);
  try {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (st) st.setItem(QUALITY_KEY, v);
  } catch {}
  return v;
}

export function profileFor(level) {
  return QUALITY_PROFILE[normalizeQuality(level)];
}

// 파티클 스트라이드 — 1이면 전부, 3이면 3개 중 1개만 그린다(그리는 개수만 줄고 시뮬레이션은 그대로).
export function strideFor(frac) {
  if (!(frac > 0)) return 0;
  if (frac >= 0.999) return 1;
  return Math.max(1, Math.round(1 / frac));
}
