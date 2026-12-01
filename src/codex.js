// 디아블로 서바이버 — PROJECT 2 PHASE C · 무기 도감 데이터/기록
//
// 도감은 "무엇을 써 봤고 무엇을 초월시켰는가"를 계정에 남긴다.
//   · 활성 일반 무기 18종 + 그 초월 18종 + 패시브 6종 = 42칸
//   · 각 칸은 공격 방식(style) · 역할(role) · 초월 조건(condition)을 정적으로 설명하고,
//     획득/최고 레벨/초월 기록(seen · maxLv · evolvedAt)은 계정 데이터에서 온다.
//   · 아직 못 만난 칸은 화면에서 "미발견"으로 가려 보여 준다(이름·설명 숨김).
//
// 기록은 판이 정산될 때 그 판의 무기·패시브 구성으로 한 번에 갱신한다(프레임마다 쓰지 않는다).

import { WEAPONS, PASSIVES } from './data.js';

// 역할·공격 방식 (감사 보고서의 무기 실측 역할 분류를 그대로 옮겼다)
export const WEAPON_CODEX = {
  multiShot: { style: '전방 부채꼴 다중 관통', role: '사방을 향한 광역 견제', tag: '광역' },
  lightningFury: { style: '직선 자벨린 + 착탄 분열 번개', role: '화면 밖까지 닿는 장거리 견제', tag: '견제' },
  returningChakram: { style: '왕복 투척(복귀 추가타)', role: '일직선 다수 관통', tag: '관통' },
  shardburst: { style: '명중 폭발 + 사방 파편', role: '군집 폭발 정리', tag: '폭발' },
  arrowstorm: { style: '지정 지역 화살비', role: '밀집 지역 지속 광역', tag: '지속' },
  piercer: { style: '직선 단일 고피해 관통', role: '보스 단일 화력', tag: '단일' },
  frozenOrb: { style: '관통 얼음 구체 + 파편', role: '다수 관통 · 둔화', tag: '광역' },
  blizzard: { style: '지정 지역 냉기 장판', role: '광역 둔화 · 지속 피해', tag: '지속' },
  chainLightning: { style: '연쇄 번개', role: '다수 연쇄 견제', tag: '연쇄' },
  meteor: { style: '지연 낙하 폭발', role: '광역 폭딜', tag: '폭발' },
  frostburst: { style: '자기 중심 즉발 폭발', role: '붙은 적을 얼리는 근접 생존기', tag: '생존' },
  emberWyrm: { style: '설치형 자동 포탑', role: '지속 단일 화력', tag: '소환' },
  whirlwind: { style: '자기 중심 회전 근접', role: '근접 광역', tag: '광역' },
  doubleThrow: { style: '왕복 쌍도끼', role: '근접~중거리 다수', tag: '투척' },
  hammerOfAncients: { style: '전방 3연타 강타', role: '근접 단일 폭딜', tag: '단일' },
  seismicSlam: { style: '전방 순차 지면 폭발', role: '중거리 광역', tag: '광역' },
  decisiveStrike: { style: '좁은 부채 집중 타격 + 처형', role: '근접 단일 처형', tag: '단일' },
  groundStomp: { style: '자기 중심 충격파', role: '기절·넉백으로 버티는 근접 생존기', tag: '생존' },
};

export const PASSIVE_CODEX = {
  attackPower: { style: '모든 피해량 +10% / Lv', role: '한 방이 큰 무기와 시너지', tag: '공격' },
  attackSpeed: { style: '재사용 대기 −8% / Lv', role: '쿨다운으로 dps가 정해지는 무기', tag: '속도' },
  moveSpeed: { style: '이동속도 +6% / Lv', role: '사거리 안으로 들어가야 하는 무기', tag: '기동' },
  magnet: { style: '보석 흡수 +18% / Lv', role: '화면 밖에서 처치하는 무기', tag: '수급' },
  vitality: { style: '최대체력 +22 · 재생 / Lv', role: '붙어서 싸우는 근접 무기', tag: '생존' },
  projectiles: { style: '투사체·타격 +1 / Lv', role: '개수 필드가 있는 무기', tag: '연사' },
};

export const CODEX_WEAPON_IDS = Object.keys(WEAPON_CODEX).filter((id) => WEAPONS[id]);
export const CODEX_PASSIVE_IDS = Object.keys(PASSIVES);
export const CODEX_TOTAL = CODEX_WEAPON_IDS.length * 2 + CODEX_PASSIVE_IDS.length; // 18 + 18 + 6 = 42

/** 빈 도감 */
export function emptyCodex() {
  return { weapons: {}, passives: {} };
}

const n0 = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** 저장된 도감을 안전한 형태로 정규화(모르는 id는 버린다) */
export function normalizeCodex(raw) {
  const out = emptyCodex();
  const w = raw && typeof raw.weapons === 'object' && raw.weapons ? raw.weapons : {};
  for (const id of CODEX_WEAPON_IDS) {
    const e = w[id];
    if (!e || typeof e !== 'object' || !e.seen) continue;
    out.weapons[id] = {
      seen: true,
      seenAt: n0(e.seenAt),
      maxLv: Math.min(5, n0(e.maxLv) || 1),
      maxAt: n0(e.maxAt),
      evolvedAt: n0(e.evolvedAt),
    };
  }
  const p = raw && typeof raw.passives === 'object' && raw.passives ? raw.passives : {};
  for (const id of CODEX_PASSIVE_IDS) {
    const e = p[id];
    if (!e || typeof e !== 'object' || !e.seen) continue;
    out.passives[id] = { seen: true, seenAt: n0(e.seenAt), lv: Math.min(5, n0(e.lv) || 1) };
  }
  return out;
}

/**
 * 한 판의 무기·패시브 구성으로 도감을 갱신한다.
 * @param {object} codex normalize된 도감(직접 수정된다)
 * @param {{weapons?:Array<{id:string,lv:number,evo:boolean}>, passives?:Record<string,number>}} run
 * @returns {{weapons:string[], evolutions:string[], passives:string[], maxed:string[]}} 새로 발견/달성한 항목
 */
export function recordRun(codex, run = {}, now = Date.now()) {
  const news = { weapons: [], evolutions: [], passives: [], maxed: [] };
  if (!codex) return news;
  if (!codex.weapons) codex.weapons = {};
  if (!codex.passives) codex.passives = {};
  for (const w of run.weapons || []) {
    const id = w && w.id;
    if (!WEAPONS[id] || !WEAPON_CODEX[id]) continue;
    const lv = Math.min(5, Math.max(1, Math.floor(Number(w.lv) || 1)));
    const cur = codex.weapons[id];
    if (!cur) {
      codex.weapons[id] = { seen: true, seenAt: now, maxLv: lv, maxAt: now, evolvedAt: 0 };
      news.weapons.push(id);
    } else if (lv > cur.maxLv) {
      cur.maxLv = lv;
      cur.maxAt = now;
    }
    if (lv >= 5 && !news.maxed.includes(id) && codex.weapons[id].maxLv >= 5) news.maxed.push(id);
    if (w.evo && !codex.weapons[id].evolvedAt) {
      codex.weapons[id].evolvedAt = now;
      news.evolutions.push(id);
    }
  }
  for (const [id, lvRaw] of Object.entries(run.passives || {})) {
    if (!PASSIVES[id] || !PASSIVE_CODEX[id]) continue;
    const lv = Math.min(5, Math.max(1, Math.floor(Number(lvRaw) || 0)));
    if (lv <= 0) continue;
    const cur = codex.passives[id];
    if (!cur) {
      codex.passives[id] = { seen: true, seenAt: now, lv };
      news.passives.push(id);
    } else if (lv > cur.lv) cur.lv = lv;
  }
  return news;
}

/** 도감 진행도 요약 */
export function codexSummary(codex) {
  const c = codex || emptyCodex();
  const weaponsSeen = CODEX_WEAPON_IDS.filter((id) => c.weapons && c.weapons[id] && c.weapons[id].seen).length;
  const evolved = CODEX_WEAPON_IDS.filter((id) => c.weapons && c.weapons[id] && c.weapons[id].evolvedAt).length;
  const passivesSeen = CODEX_PASSIVE_IDS.filter((id) => c.passives && c.passives[id] && c.passives[id].seen).length;
  return {
    weaponsSeen,
    weaponsTotal: CODEX_WEAPON_IDS.length,
    evolved,
    evolvedTotal: CODEX_WEAPON_IDS.length,
    passivesSeen,
    passivesTotal: CODEX_PASSIVE_IDS.length,
    discovered: weaponsSeen + evolved + passivesSeen,
    total: CODEX_TOTAL,
  };
}

/** 화면용 — 무기 18칸(일반 + 초월)과 패시브 6칸. 미발견은 seen:false로 가려서 넘긴다. */
export function codexView(codex) {
  const c = codex || emptyCodex();
  const weapons = CODEX_WEAPON_IDS.map((id) => {
    const def = WEAPONS[id];
    const rec = (c.weapons && c.weapons[id]) || null;
    const meta = WEAPON_CODEX[id];
    const seen = !!(rec && rec.seen);
    return {
      id,
      kind: 'weapon',
      seen,
      name: seen ? def.name : '???',
      style: seen ? meta.style : '',
      role: seen ? meta.role : '',
      tag: seen ? meta.tag : '',
      color: def.color,
      icon: def.icon,
      maxLv: rec ? rec.maxLv : 0,
      evolved: !!(rec && rec.evolvedAt),
      evoId: def.evo.id,
      evoName: def.evo.name,
      evoColor: def.evo.color,
      // 미발견 무기는 초월 조건도 감춰 이름이 새지 않게 한다
      condition: seen ? `${def.name} Lv.5 + ${PASSIVES[def.passive].name} Lv.1` : '무기를 획득하면 공개',
      conditionSeen: seen,
    };
  });
  const evolutions = CODEX_WEAPON_IDS.map((id) => {
    const def = WEAPONS[id];
    const rec = (c.weapons && c.weapons[id]) || null;
    const done = !!(rec && rec.evolvedAt);
    return {
      id: def.evo.id,
      weaponId: id,
      kind: 'evolution',
      seen: done,
      name: done ? def.evo.name : '???',
      style: done ? def.evo.flavor : '',
      role: WEAPON_CODEX[id].role,
      baseName: def.name,
      color: def.evo.color,
      icon: def.icon,
      done,
      condition: done ? `${def.name} Lv.5 + ${PASSIVES[def.passive].name} Lv.1` : '미달성 — 무기 Lv.5 + 짝 패시브 Lv.1',
      evolvedAt: rec ? rec.evolvedAt : 0,
    };
  });
  const passives = CODEX_PASSIVE_IDS.map((id) => {
    const def = PASSIVES[id];
    const rec = (c.passives && c.passives[id]) || null;
    const seen = !!(rec && rec.seen);
    const meta = PASSIVE_CODEX[id];
    return {
      id,
      kind: 'passive',
      seen,
      name: seen ? def.name : '???',
      style: seen ? meta.style : '',
      role: seen ? meta.role : '',
      tag: seen ? meta.tag : '',
      color: def.color,
      icon: def.icon,
      lv: rec ? rec.lv : 0,
      pairs: CODEX_WEAPON_IDS.filter((w) => WEAPONS[w].passive === id).map((w) => WEAPONS[w].name),
    };
  });
  return { weapons, evolutions, passives, summary: codexSummary(c) };
}
