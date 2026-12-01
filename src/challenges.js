// 디아블로 서바이버 — PROJECT 2 PHASE C · 도전과제 20종
//
// 조건은 "계정에 저장된 사실"만 본다(기록 records · 누적 통계 stats · 도감 codex · 강화 upgrades).
// 한 판이 끝날 때 evaluateChallenges()가 전체를 다시 검사하므로, 조건을 만족하면 그 판에서 달성으로 기록된다.
// 보상은 자동 지급이 아니라 "수령" 버튼으로 받는다 — 계정에 claimed 상태가 남고, 두 번 받을 수 없다.
//
// 새 계정과 기존 계정 모두에 같은 규칙이 적용된다. 기존 계정은 다음 판을 끝낼 때 그때까지의 기록으로
// 달성 판정을 한 번 받는다(이미 깬 전장·난이도가 소급 적용된다).

export const CHALLENGES = [
  {
    id: 'firstVictory',
    name: '첫 승리',
    desc: '최종 보스를 처음으로 쓰러뜨린다',
    gold: 100,
    check: (a) => a.stats.victories >= 1,
  progress: (a) => [a.stats.victories, 1],
  },
  {
    id: 'clearForest',
    name: '어둠의 숲 정복',
    desc: '어둠의 숲을 아무 난이도로 클리어',
    gold: 80,
    check: (a) => clearedStage(a, 'forest'),
  progress: (a) => [clearedStage(a, 'forest') ? 1 : 0, 1],
  },
  {
    id: 'clearHell',
    name: '지옥 성채 정복',
    desc: '지옥 성채를 아무 난이도로 클리어',
    gold: 120,
    check: (a) => clearedStage(a, 'hell'),
  progress: (a) => [clearedStage(a, 'hell') ? 1 : 0, 1],
  },
  {
    id: 'clearCow',
    name: '카우 목초지 정복',
    desc: '카우 목초지를 아무 난이도로 클리어',
    gold: 150,
    check: (a) => clearedStage(a, 'cow'),
  progress: (a) => [clearedStage(a, 'cow') ? 1 : 0, 1],
  },
  {
    id: 'allStages',
    name: '세 전장의 지배자',
    desc: '어둠의 숲 · 지옥 성채 · 카우 목초지를 모두 클리어',
    gold: 250,
    check: (a) => clearedStage(a, 'forest') && clearedStage(a, 'hell') && clearedStage(a, 'cow'),
  progress: (a) => [STAGE_IDS.filter((s) => clearedStage(a, s)).length, 3],
  },
  {
    id: 'clearHard',
    name: '지옥의 심장을 넘어',
    desc: '어려움 난이도에서 아무 전장이나 클리어',
    gold: 200,
    check: (a) => STAGE_IDS.some((s) => cleared(a, s, 'hard')),
  progress: (a) => [STAGE_IDS.some((s) => cleared(a, s, 'hard')) ? 1 : 0, 1],
  },
  {
    id: 'clearHardAll',
    name: '어려움 전장 정복',
    desc: '어려움 난이도에서 세 전장을 모두 클리어',
    gold: 350,
    check: (a) => STAGE_IDS.every((s) => cleared(a, s, 'hard')),
  progress: (a) => [STAGE_IDS.filter((s) => cleared(a, s, 'hard')).length, 3],
  },
  {
    id: 'heroAmazon',
    name: '바람의 사냥꾼',
    desc: '아마존으로 클리어',
    gold: 100,
    check: (a) => heroVictories(a, 'amazon') >= 1,
  progress: (a) => [heroVictories(a, 'amazon'), 1],
  },
  {
    id: 'heroSorceress',
    name: '얼음의 현자',
    desc: '소서리스로 클리어',
    gold: 100,
    check: (a) => heroVictories(a, 'sorceress') >= 1,
  progress: (a) => [heroVictories(a, 'sorceress'), 1],
  },
  {
    id: 'heroBarbarian',
    name: '분노의 전사',
    desc: '바바리안으로 클리어',
    gold: 100,
    check: (a) => heroVictories(a, 'barbarian') >= 1,
  progress: (a) => [heroVictories(a, 'barbarian'), 1],
  },
  {
    id: 'allHeroes',
    name: '세 영웅의 길',
    desc: '세 직업 모두 한 번씩 클리어',
    gold: 250,
    check: (a) => HERO_IDS.every((h) => heroVictories(a, h) >= 1),
  progress: (a) => [HERO_IDS.filter((h) => heroVictories(a, h) >= 1).length, 3],
  },
  {
    id: 'evolveThree',
    name: '삼중 초월',
    desc: '한 판에서 무기 3종을 모두 초월하고 클리어',
    gold: 150,
    check: (a) => a.stats.threeEvoWins >= 1,
  progress: (a) => [a.stats.threeEvoWins, 1],
  },
  {
    id: 'codexAllWeapons',
    name: '무기 수집가',
    desc: '무기 18종을 모두 한 번 이상 사용',
    gold: 200,
    check: (a) => WEAPON_IDS.every((id) => weaponSeen(a, id)),
  progress: (a) => [WEAPON_IDS.filter((id) => weaponSeen(a, id)).length, 18],
  },
  {
    id: 'codexAllEvolutions',
    name: '초월의 대가',
    desc: '초월 무기 18종을 모두 한 번 이상 달성',
    gold: 400,
    check: (a) => WEAPON_IDS.every((id) => weaponEvolved(a, id)),
  progress: (a) => [WEAPON_IDS.filter((id) => weaponEvolved(a, id)).length, 18],
  },
  {
    id: 'kill500',
    name: '학살자',
    desc: '한 판에서 500마리 처치',
    gold: 120,
    check: (a) => a.stats.bestKills >= 500,
  progress: (a) => [Math.min(a.stats.bestKills, 500), 500],
  },
  {
    id: 'kill1000',
    name: '지옥의 학살',
    desc: '한 판에서 1,000마리 처치',
    gold: 250,
    check: (a) => a.stats.bestKills >= 1000,
  progress: (a) => [Math.min(a.stats.bestKills, 1000), 1000],
  },
  {
    id: 'bossDiablo',
    name: '공포의 군주 격파',
    desc: '디아블로를 처음으로 처치',
    gold: 120,
    check: (a) => !!a.stats.bosses.diablo,
  progress: (a) => [a.stats.bosses.diablo ? 1 : 0, 1],
  },
  {
    id: 'bossCowKing',
    name: '목초지의 폭군 격파',
    desc: '카우 킹을 처음으로 처치',
    gold: 120,
    check: (a) => !!a.stats.bosses.cowKing,
  progress: (a) => [a.stats.bosses.cowKing ? 1 : 0, 1],
  },
  {
    id: 'bossAll',
    name: '여섯 군주 사냥',
    desc: '등장하는 보스 6종을 모두 한 번씩 처치',
    gold: 300,
    check: (a) => BOSS_IDS.every((b) => !!a.stats.bosses[b]),
  progress: (a) => [BOSS_IDS.filter((b) => !!a.stats.bosses[b]).length, 6],
  },
  {
    id: 'zeroUpgradeWin',
    name: '맨몸의 승리',
    desc: '영구 강화 0강(공·방·체 합계 0)으로 클리어',
    gold: 200,
    check: (a) => a.stats.zeroUpgradeWins >= 1,
  progress: (a) => [a.stats.zeroUpgradeWins, 1],
  },
];

const STAGE_IDS = ['forest', 'hell', 'cow'];
const HERO_IDS = ['amazon', 'sorceress', 'barbarian'];
const BOSS_IDS = ['andariel', 'duriel', 'diablo', 'mephisto', 'baal', 'cowKing'];
const WEAPON_IDS = [
  'multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer',
  'frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm',
  'whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp',
];

export const CHALLENGE_IDS = CHALLENGES.map((c) => c.id);
export const CHALLENGE_TOTAL_GOLD = CHALLENGES.reduce((s, c) => s + c.gold, 0);
export const challengeById = (id) => CHALLENGES.find((c) => c.id === id) || null;

// ---------- 조건 조회 도우미 ----------
export function cleared(acc, stageId, diffId) {
  const r = acc && acc.records && acc.records[stageId] && acc.records[stageId][diffId];
  return !!(r && r.cleared);
}
export function clearedStage(acc, stageId) {
  const byDiff = acc && acc.records && acc.records[stageId];
  if (!byDiff) return false;
  return Object.values(byDiff).some((r) => r && r.cleared);
}
export function heroVictories(acc, heroId) {
  const h = acc && acc.stats && acc.stats.byHero && acc.stats.byHero[heroId];
  return h ? h.victories || 0 : 0;
}
export function weaponSeen(acc, id) {
  const w = acc && acc.codex && acc.codex.weapons && acc.codex.weapons[id];
  return !!(w && w.seen);
}
export function weaponEvolved(acc, id) {
  const w = acc && acc.codex && acc.codex.weapons && acc.codex.weapons[id];
  return !!(w && w.evolvedAt);
}

/**
 * 아직 달성하지 않은 도전과제 중 조건을 만족한 것을 달성으로 기록한다.
 * @returns {Array<{id,name,desc,gold}>} 이번에 새로 달성한 목록 (보상은 수령 대기)
 */
export function evaluateChallenges(acc, now = Date.now()) {
  const out = [];
  if (!acc.challenges || typeof acc.challenges !== 'object') acc.challenges = {};
  for (const c of CHALLENGES) {
    const st = acc.challenges[c.id];
    // 진행도는 달성 여부와 무관하게 매번 갱신해 계정에 남긴다("347 / 500")
    const prog = progressOf(c, acc);
    if (st && st.done) {
      st.progress = { cur: prog.cur, goal: prog.goal };
      continue;
    }
    let ok = false;
    try {
      ok = !!c.check(acc);
    } catch (e) {
      ok = false; // 저장 데이터가 깨져 있어도 정산을 멈추지 않는다
    }
    if (!ok) {
      if (!st) acc.challenges[c.id] = { done: false, doneAt: 0, claimed: false, claimedAt: 0, progress: prog };
      else st.progress = prog;
      continue;
    }
    acc.challenges[c.id] = { done: true, doneAt: now, claimed: false, claimedAt: 0, progress: { cur: prog.goal, goal: prog.goal } };
    out.push({ id: c.id, name: c.name, desc: c.desc, gold: c.gold });
  }
  return out;
}

/** 한 항목의 진행도 {cur, goal} — 조건 함수가 없으면 0/1 */
export function progressOf(c, acc) {
  let v = [0, 1];
  try {
    if (typeof c.progress === 'function') v = c.progress(acc);
  } catch (e) {
    v = [0, 1];
  }
  const goal = Math.max(1, Math.floor(Number(v[1]) || 1));
  const cur = Math.max(0, Math.min(goal, Math.floor(Number(v[0]) || 0)));
  return { cur, goal };
}

/** 화면용 — 20종 전체의 상태(미달성/달성·수령 대기/수령 완료) */
export function challengeView(acc) {
  const st = (acc && acc.challenges) || {};
  return CHALLENGES.map((c) => {
    const s = st[c.id] || {};
    const stored = s.progress || (s.done ? { cur: 1, goal: 1 } : progressOf(c, acc));
    return {
      id: c.id,
      name: c.name,
      desc: c.desc,
      gold: c.gold,
      done: !!s.done,
      claimed: !!s.claimed,
      doneAt: Number(s.doneAt) || 0,
      claimedAt: Number(s.claimedAt) || 0,
      progress: { cur: Math.max(0, Number(stored.cur) || 0), goal: Math.max(1, Number(stored.goal) || 1) },
    };
  });
}

/** 수령 대기 중인 도전과제 목록 */
export function pendingChallenges(acc) {
  return challengeView(acc).filter((c) => c.done && !c.claimed);
}
