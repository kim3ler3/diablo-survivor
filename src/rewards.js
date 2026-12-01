// 디아블로 서바이버 — PROJECT 2 PHASE C · 한 판 보상 구조
//
// 보상은 "왜 받았는가"가 남도록 항목별로 계산한다(결과 화면이 이 내역을 그대로 보여 준다).
//
//  1) 기본 진행도   진행도 1% = 1금전 (기존 규칙 유지, 최대 100)
//  2) 최종 보스 처치 승리했을 때만 +60금전
//  3) 난이도 배율   쉬움 ×1.0 · 보통 ×1.25 · 어려움 ×1.6   (1)+2)에 적용
//  4) 전장 배율     어둠의 숲 ×1.0 · 지옥 성채 ×1.15 · 카우 목초지 ×1.3  (1)+2)에 적용
//  5) 최초 클리어   그 전장×난이도를 처음 깼을 때만 +150금전
//  6) 도전과제      조건 달성 시 계정에 적립 → 도전과제 화면에서 수령(중복 수령 불가)
//
// 중도 나가기(quit)는 1)만 받는다 — 배율·보스 보상이 없어, "죽는 것"보다 이득이 되지 않는다.
// (반복 재접속·중도 나가기로 보상을 부풀리는 경로를 막는 규칙이다. 정산 자체는 runId로 1회만.)

export const GOLD_PER_PCT = 1; // 진행도 1% = 1금전 (v2.2 규칙 유지)
export const BOSS_KILL_GOLD = 60; // 최종 보스 처치 보상
export const FIRST_CLEAR_GOLD = 150; // 전장×난이도 최초 클리어 보너스
export const DIFFICULTY_REWARD_MUL = { easy: 1.0, normal: 1.25, hard: 1.6 };
export const STAGE_REWARD_MUL = { forest: 1.0, hell: 1.15, cow: 1.3 };

const clampPct = (v) => Math.max(0, Math.min(100, Math.floor(Number(v) || 0)));

export const rewardMulOf = (difficultyId, stageId) => ({
  difficulty: DIFFICULTY_REWARD_MUL[difficultyId] ?? 1,
  stage: STAGE_REWARD_MUL[stageId] ?? 1,
});

/**
 * 한 판 보상을 항목별로 계산한다.
 * @param {{pct:number, victory?:boolean, quit?:boolean, difficulty?:string, stage?:string, firstClear?:boolean}} run
 * @returns {{lines:Array<{kind:string,label:string,gold:number}>, base:number, boss:number,
 *            difficultyBonus:number, stageBonus:number, firstClear:number, subtotal:number,
 *            multiplier:number, difficultyMul:number, stageMul:number, gold:number,
 *            pct:number, victory:boolean, quit:boolean}}
 */
export function rewardBreakdown(run = {}) {
  const pct = clampPct(run.pct);
  const victory = !!run.victory;
  const quit = !!run.quit;
  const stage = String(run.stage || 'forest');
  const difficulty = String(run.difficulty || 'easy');

  const base = pct * GOLD_PER_PCT;
  // 중도 나가기: 진행도만. 배율·보스 보상 없음
  const boss = victory && !quit ? BOSS_KILL_GOLD : 0;
  const subtotal = base + boss;

  const { difficulty: dm, stage: sm } = quit ? { difficulty: 1, stage: 1 } : rewardMulOf(difficulty, stage);
  const scaled = Math.round(subtotal * dm * sm);
  // 합계가 정확히 맞도록 난이도 보너스를 먼저 계산하고, 전장 보너스는 차액으로 둔다
  const difficultyBonus = Math.round(subtotal * (dm - 1));
  const stageBonus = scaled - subtotal - difficultyBonus;
  const firstClear = victory && !quit && run.firstClear ? FIRST_CLEAR_GOLD : 0;

  const lines = [];
  lines.push({ kind: 'base', label: `진행도 ${pct}%`, gold: base });
  if (boss) lines.push({ kind: 'boss', label: '최종 보스 처치', gold: boss });
  if (difficultyBonus) lines.push({ kind: 'difficulty', label: `난이도 ×${dm}`, gold: difficultyBonus });
  if (stageBonus) lines.push({ kind: 'stage', label: `전장 ×${sm}`, gold: stageBonus });
  if (firstClear) lines.push({ kind: 'firstClear', label: '최초 클리어 보너스', gold: firstClear });

  return {
    lines,
    pct,
    victory,
    quit,
    stage,
    difficulty,
    base,
    boss,
    difficultyBonus,
    stageBonus,
    firstClear,
    subtotal,
    difficultyMul: dm,
    stageMul: sm,
    multiplier: +(dm * sm).toFixed(4),
    gold: scaled + firstClear,
  };
}

/** 도전과제 보상까지 포함한 "이번 정산에서 계정에 실제로 들어오는 금전" (도전과제는 수령 전이므로 제외) */
export const immediateGold = (breakdown) => (breakdown ? breakdown.gold : 0);
