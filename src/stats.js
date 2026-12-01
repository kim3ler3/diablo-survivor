// 디아블로 서바이버 — PROJECT 2 PHASE B · 영구 강화 수치·비용 곡선 (단일 기준)
//
// 이 파일은 "영구 강화 1강이 얼마의 효과를 내는가"와 "그 강화가 얼마인가"를 한 곳에서만 정한다.
// 계정(account.js)과 전투(game.js)가 같은 함수를 쓰므로, 화면에 적힌 수치와 실제 전투 수치가 어긋나지 않는다.
//
// 설계 (PHASE A 감사 결과 반영):
//  · 1강 효과는 초반에 그대로 +1%로 체감되고, 단계가 오를수록 줄어든다(수확 체감).
//      보너스(lv) = 0.01 × lv × (1 − lv/250)   → 0강 +0% · 25강 +22.5% · 50강 +40% · 75강 +52.5% · 100강 +60%
//      (기존: 100강 = +100%. 50~100강에서 승률이 100%가 되던 구간을 눌러, 만강에서도 전승이 되지 않게 한다)
//  · 비용은 단계마다 조금씩 오른다(15금전 → 74금전). 초반에는 한 판 보상으로 여러 강을 살 수 있고,
//    후반에는 한 강이 비싸진다. 3항목 300강을 모두 채우는 총액은 13,410금전(실측 판당 190.6금전 기준 ≈ 3.6시간)이다.
//  · 이미 강화한 계정의 단계 값(upgrades.atk/def/hp)은 그대로 쓴다 — 저장 데이터는 바뀌지 않는다.
//    0~25강 구간의 효과는 기존과 거의 같고(25강 +22.5% vs 기존 +25%), 압축은 50강 이후에 집중된다.

export const MAX_UPGRADE = 100; // 항목별 최대 강화 단계
export const UPGRADE_STEP = 0.01; // 1강당 기본 계수(초반 기울기)
// 감쇠 분모 — 보너스(lv) = UPGRADE_STEP × lv × (1 − lv/CURVE_DENOM)
// 250 = 100강에서 정확히 +60%가 되는 값(100 × 0.01 × (1 − 100/250) = 0.6)
export const CURVE_DENOM = MAX_UPGRADE * 2.5;
// 비용 — 1강 = 15금전, 단계마다 +0.6금전(반올림). 0→100강 합계 4,470금전, 3항목 13,410금전
export const UPGRADE_COST_BASE = 15;
export const UPGRADE_COST_STEP = 0.6;
/** 하위 호환 별칭 — v2.2부터 쓰던 이름(1강 비용) */
export const UPGRADE_COST = UPGRADE_COST_BASE;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clampLevel = (level) => clamp(Math.floor(Number(level) || 0), 0, MAX_UPGRADE);

/** 영구 강화 1단계의 보너스 비율(0.01 = 1%). atk·hp는 피해/체력 배율, def는 피해 경감의 분모로 쓰인다. */
export function statBonus(level) {
  const lv = clampLevel(level);
  return (UPGRADE_STEP * lv * (CURVE_DENOM - lv)) / CURVE_DENOM;
}

/** 공격력·체력 배율: 1 + 보너스 (100강 = ×1.60) */
export function statMul(level) {
  return 1 + statBonus(level);
}

/** 방어력: 받는 피해 = 피해 × damageTakenMul (100강 = ×0.625 = 37.5% 경감) */
export function damageTakenMul(level) {
  return 1 / statMul(level);
}

/** 방어력 표시용 피해 경감률(%) */
export function damageReductionPct(level) {
  return (1 - damageTakenMul(level)) * 100;
}

/** 다음 1강을 사는 데 드는 금전 — level(현재 단계)에서 level+1로 */
export function upgradeCost(level) {
  const lv = clampLevel(level);
  if (lv >= MAX_UPGRADE) return 0;
  return Math.round(UPGRADE_COST_BASE + UPGRADE_COST_STEP * lv);
}

/** from단계에서 count강을 한 번에 살 때의 총 비용(상한을 넘는 요청은 상한까지만 계산) */
export function upgradeCostTotal(from, count) {
  const start = clampLevel(from);
  const n = Math.max(0, Math.min(Math.floor(Number(count) || 0), MAX_UPGRADE - start));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += upgradeCost(start + i);
  return sum;
}

/** 0강 → maxLevel까지 한 항목을 채우는 총 비용 */
export function upgradeTotalCost(maxLevel = MAX_UPGRADE) {
  return upgradeCostTotal(0, maxLevel);
}

/** 세 항목(공·방·체)을 모두 maxLevel까지 채우는 총 비용 */
export function upgradeGrandTotal(maxLevel = MAX_UPGRADE) {
  return upgradeTotalCost(maxLevel) * 3;
}

/** 다음 1강이 주는 보너스 증가분(비율). 화면의 "다음 강화 +x%" 표시용 */
export function stepGain(level) {
  const lv = clampLevel(level);
  if (lv >= MAX_UPGRADE) return 0;
  return statBonus(lv + 1) - statBonus(lv);
}

/** 영구 강화 3항목의 합계 단계(0~300) — "0강 클리어" 같은 판정에 쓴다 */
export function totalLevels(upgrades) {
  const u = upgrades || {};
  return clampLevel(u.atk) + clampLevel(u.def) + clampLevel(u.hp);
}

/** 강화 단계 → 전투에 쓰는 배율 묶음 */
export function bonusOf(upgrades) {
  const up = upgrades || {};
  return {
    atkLv: clampLevel(up.atk),
    defLv: clampLevel(up.def),
    hpLv: clampLevel(up.hp),
    atkMul: statMul(up.atk),
    hpMul: statMul(up.hp),
    defMul: damageTakenMul(up.def),
    defReductionPct: damageReductionPct(up.def),
  };
}
