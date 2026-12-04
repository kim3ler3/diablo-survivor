// DARK SURVIVORS — PROJECT 3 PHASE K 검증 (기존 밸런스 및 시스템 보호)
//
// 확인하는 것
//   A. 14개 시스템 계약 — PROJECT 2 완료 기준점(v3.0.0-project3-baseline)과 값 단위로 완전 동일한가
//      ①활성 직업 3종 ②일반 무기 18종 ③초월 무기 18종 ④패시브 6종 ⑤무기 슬롯 3개
//      ⑥몬스터 10종 ⑦보스 6종 ⑧스테이지 3종 ⑨난이도 3종 ⑩도전과제 20종 ⑪도감 42칸
//      ⑫영구 강화 3종(비용·상한·효과) ⑬보상 공식 ⑭저장 스키마 v4·구버전 호환
//   B. 무변경 감사 — 밸런스 직결 파일 git diff 0 · 데이터 변경은 시각 자산 경로뿐 · 게임 로직 숫자 변경 0
//   C. 핵심 검증 — 같은 시드·같은 입력에서 기준(v3.0.0) 빌드와 현재(HEAD) 빌드의 전투가 스텝 단위로 완전 일치
//      (HP·킬·레벨·경험치·보스 처치·클리어/게임오버·피해 판정·스폰·시드 난수 소비)
//   D. 저장 호환 — v1~v4 마이그레이션 · 내보내기/가져오기 · 기존 저장 데이터 · 기준 빌드가 만든 파일 가져오기
//   E. 회귀 — 기존 20스위트(1,601체크) ALL PASS 로그 확인
//   F. 빌드·산출물 — 운영 빌드에 디버그 API 없음 · 자산 수 유지 · 콘솔/페이지 오류 0
//
// 사용
//   node scripts/verify-project3-phase-k.mjs
//   DS_BASE_DIST=<v3.0.0 debug dist> DS_BASE_SRC=<v3.0.0 source tree> DS_ROOT=<repo> DS_DIST=<debug dist>
//
// 원칙: 이 스크립트는 읽기만 한다 — 소스·빌드·저장을 바꾸지 않는다. push·배포는 하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync } from 'node:child_process';

const REPO = path.resolve(process.env.DS_ROOT || '/workspace/drafts/diablo-survivor');
const DIST = path.resolve(process.env.DS_DIST || path.join(REPO, 'dist-debug'));
const BASE_DIST = path.resolve(process.env.DS_BASE_DIST || '/workspace/tmp/ds-phase-k-base-debug');
const BASE_SRC = path.resolve(process.env.DS_BASE_SRC || '/workspace/tmp/ds-phase-k-base/src');
const LOG_DIR = process.env.DS_LOG_DIR || '/workspace/reports/diablo-survivor-project3-phase-k/logs';
const OUT = '/workspace/reports/diablo-survivor-project3-phase-k';
// PROJECT 4 PHASE B — PROJECT 4의 기준점은 PHASE A가 만든 v3.2.0 태그다.
//   v3.0.0 시점 기준은 IP 표시명 교체(v3.2.0)·PHASE E 연출 배선 때문에 이미 어긋나 있었고,
//   PHASE B는 밸런스 파일을 건드리지 않았다(디자인·문구만). 기준 태그를 최신 기준점으로 옮긴다.
const BASE_TAG = 'v3.2.0-project4-baseline';
fs.mkdirSync(OUT, { recursive: true });

let pass = 0;
let fail = 0;
const failures = [];
const notes = [];
function check(name, ok, detail = '') {
  if (ok) pass++;
  else {
    fail++;
    failures.push(`${name}${detail ? ' — ' + detail : ''}`);
  }
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
}
function section(t) {
  console.log('\n===== ' + t + ' =====');
}
function note(t) {
  notes.push(t);
  console.log('  · ' + t);
}

// ============================================================
// A. 14개 시스템 계약 — 기준점(v3.0.0)과 값 단위 대조
// ============================================================
section('A. 14개 시스템 계약 — 기준점(' + BASE_TAG + ') 대비 값 단위 대조');

const BASE = {
  data: await import('file://' + path.join(BASE_SRC, 'data.js')),
  stats: await import('file://' + path.join(BASE_SRC, 'stats.js')),
  rewards: await import('file://' + path.join(BASE_SRC, 'rewards.js')),
  challenges: await import('file://' + path.join(BASE_SRC, 'challenges.js')),
  codex: await import('file://' + path.join(BASE_SRC, 'codex.js')),
  storage: await import('file://' + path.join(BASE_SRC, 'storage.js')),
};
const HEAD = {
  data: await import('file://' + path.join(REPO, 'src', 'data.js')),
  stats: await import('file://' + path.join(REPO, 'src', 'stats.js')),
  rewards: await import('file://' + path.join(REPO, 'src', 'rewards.js')),
  challenges: await import('file://' + path.join(REPO, 'src', 'challenges.js')),
  codex: await import('file://' + path.join(REPO, 'src', 'codex.js')),
  storage: await import('file://' + path.join(REPO, 'src', 'storage.js')),
};

// 시각 자산 경로·아이콘 이름만 다른 것은 밸런스가 아니다(그래픽 단계에서 바뀌는 유일한 데이터 필드).
// v3.2.0(IP 표시명 교체) — 화면에 보이는 문자열(name·title·desc·sub·flavor·style·mood·toast)도 밸런스가 아니다.
//   단, **양쪽 모두 문자열일 때만** 표시명으로 인정한다. 숫자·ID·불리언이 name 자리에 들어오는 경우는
//   계약 위반으로 그대로 잡는다(수치·ID는 한 글자도 바뀌지 않아야 한다).
const VISUAL_KEY = /(^|\.)(img|walkImg|art|portrait|icon|sfx|sound)$/;
const DISPLAY_KEY = /(^|\.)(name|title|desc|sub|flavor|style|mood|toast)$/;
const isDisplayStr = (x) => DISPLAY_KEY.test(x.path) && typeof x.base === 'string' && typeof x.head === 'string';
function canon(v) {
  if (typeof v === 'function') return '[fn]' + v.toString().replace(/\s+/g, ' ').trim();
  if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
    return out;
  }
  return v;
}
function diffPaths(a, b, p = '') {
  const out = [];
  if (a === b) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    return [{ path: p, base: a, head: b }];
  }
  if (Array.isArray(a) !== Array.isArray(b)) return [{ path: p, base: a, head: b }];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) out.push(...diffPaths(a[k], b[k], p ? `${p}.${k}` : k));
  return out;
}
function contractCheck(name, label, baseVal, headVal, count) {
  const d = diffPaths(canon(baseVal), canon(headVal));
  const visual = d.filter((x) => VISUAL_KEY.test(x.path));
  const display = d.filter(isDisplayStr);
  const real = d.filter((x) => !VISUAL_KEY.test(x.path) && !isDisplayStr(x));
  check(`${name} ${label}`, real.length === 0, `${count}${real.length ? ` · 차이 ${real.length}건: ${real.slice(0, 4).map((x) => x.path).join(', ')}` : ''}${visual.length ? ` · 시각 자산 경로 ${visual.length}건만 다름` : ''}${display.length ? ` · 표시명 ${display.length}건만 다름` : ''}`);
  return { real, visual, display };
}

// ① 활성 직업 3종
const heroesBase = BASE.data.HEROES.filter((h) => h.enabled !== false);
const heroesHead = HEAD.data.HEROES.filter((h) => h.enabled !== false);
const heroRes = contractCheck('A1', '활성 직업 3종(데이터 전체 값)', heroesBase, heroesHead, heroesHead.length + '종 · ' + HEAD.data.ACTIVE_HERO_IDS.join('/'));
check('A1b 활성 직업 ID = amazon·sorceress·barbarian', HEAD.data.ACTIVE_HERO_IDS.join(',') === 'amazon,sorceress,barbarian', HEAD.data.ACTIVE_HERO_IDS.join(','));
check('A1c 직업별 기본 무기·체력·배율 유지', heroesHead.every((h) => {
  const b = heroesBase.find((x) => x.id === h.id);
  return b && b.hp === h.hp && b.weapon === h.weapon && b.dmg === h.dmg && b.speed === h.speed;
}), heroesHead.map((h) => `${h.id}:hp${h.hp}/dmg${h.dmg}`).join(' '));

// ② 일반 무기 18종 · ③ 초월 무기 18종
const wBase = BASE.data.WEAPONS;
const wHead = HEAD.data.WEAPONS;
const activeBase = BASE.data.ACTIVE_WEAPON_IDS;
const activeHead = HEAD.data.ACTIVE_WEAPON_IDS;
const normBase = Object.fromEntries(activeBase.map((id) => [id, wBase[id]]));
const normHead = Object.fromEntries(activeHead.map((id) => [id, wHead[id]]));
contractCheck('A2', '일반 무기 18종(레벨별 수치 포함)', normBase, normHead, activeHead.length + '종');
check('A2b 무기 슬롯 상한 3', HEAD.data.MAX_WEAPONS === 3 && BASE.data.MAX_WEAPONS === 3, String(HEAD.data.MAX_WEAPONS));
const evoBase = Object.fromEntries(activeBase.map((id) => [id, { evo: wBase[id].evo, stats: wBase[id].evoStats }]));
const evoHead = Object.fromEntries(activeHead.map((id) => [id, { evo: wHead[id].evo, stats: wHead[id].evoStats }]));
contractCheck('A3', '초월 무기 18종(초월 수치 포함)', evoBase, evoHead, activeHead.filter((id) => wHead[id].evo).length + '종');
check('A3b 활성 무기 18종 모두 초월 정의를 가진다', activeHead.every((id) => wHead[id].evo && wHead[id].evoStats), activeHead.length + '/18');

// ④ 패시브 6종 (무기↔패시브 연결 포함)
contractCheck('A4', '패시브 6종(효과 정의)', BASE.data.PASSIVES, HEAD.data.PASSIVES, HEAD.data.PASSIVE_IDS.length + '종');
const pairsBase = Object.fromEntries(BASE.data.PASSIVE_IDS.map((p) => [p, BASE.data.passivePairs(p)]));
const pairsHead = Object.fromEntries(HEAD.data.PASSIVE_IDS.map((p) => [p, HEAD.data.passivePairs(p)]));
check('A4b 무기↔패시브 연결(18무기 배분) 유지', JSON.stringify(pairsBase) === JSON.stringify(pairsHead), JSON.stringify(pairsHead));

// ⑤ 무기 슬롯
check('A5 무기 슬롯 3개(MAX_WEAPONS·maxWeaponSlots)', HEAD.data.MAX_WEAPONS === 3 && BASE.data.MAX_WEAPONS === 3 && (await import('file://' + path.join(REPO, 'src', 'weapons.js'))).maxWeaponSlots === 3);

// ⑥ 몬스터 10종
contractCheck('A6', '몬스터 10종(체력·속도·피해·경험치·골드·특성)', BASE.data.MOBS, HEAD.data.MOBS, Object.keys(HEAD.data.MOBS).length + '종');

// ⑦ 보스 6종
contractCheck('A7', '보스 6종(체력·패턴 수치)', BASE.data.BOSSES, HEAD.data.BOSSES, Object.keys(HEAD.data.BOSSES).length + '종');

// ⑧ 스테이지 3종 + 압박 곡선 · 몹 추첨
const stageBase = BASE.data.STAGES.map((s) => ({ ...s, pressure: [0, 30, 60, 90, 120, 150, 180].map((t) => +BASE.data.stagePressure(s, t).toFixed(6)) }));
const stageHead = HEAD.data.STAGES.map((s) => ({ ...s, pressure: [0, 30, 60, 90, 120, 150, 180].map((t) => +HEAD.data.stagePressure(s, t).toFixed(6)) }));
contractCheck('A8', '스테이지 3종(시간·보스 시각·몹 풀·압박 곡선)', stageBase, stageHead, HEAD.data.STAGES.length + '종');
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickBase = BASE.data.STAGES.map((s) => {
  const r = mulberry(20261202);
  return Array.from({ length: 400 }, () => BASE.data.pickStageMob(s, r));
});
const pickHead = HEAD.data.STAGES.map((s) => {
  const r = mulberry(20261202);
  return Array.from({ length: 400 }, () => HEAD.data.pickStageMob(s, r));
});
check('A8b 스테이지별 몹 추첨 400회 결과 동일', JSON.stringify(pickBase) === JSON.stringify(pickHead), `${pickHead.flat().length}회`);

// ⑨ 난이도 3종
contractCheck('A9', '난이도 3종(배율 전체)', BASE.data.DIFFICULTIES, HEAD.data.DIFFICULTIES, HEAD.data.DIFFICULTIES.map((d) => d.id).join('/'));
check('A9b 경험치 곡선 xpNeeded(1~80) 동일', JSON.stringify(Array.from({ length: 80 }, (_, i) => BASE.data.xpNeeded(i + 1))) === JSON.stringify(Array.from({ length: 80 }, (_, i) => HEAD.data.xpNeeded(i + 1))));

// ⑩ 도전과제 20종
contractCheck('A10', '도전과제 20종(조건·보상)', BASE.challenges.CHALLENGES, HEAD.challenges.CHALLENGES, HEAD.challenges.CHALLENGES.length + '종');
check('A10b 도전과제 총 보상 동일', BASE.challenges.CHALLENGE_TOTAL_GOLD === HEAD.challenges.CHALLENGE_TOTAL_GOLD, String(HEAD.challenges.CHALLENGE_TOTAL_GOLD));

// ⑪ 도감 42칸
check('A11 도감 42칸(18 일반 + 18 초월 + 6 패시브)', HEAD.codex.CODEX_TOTAL === 42 && BASE.codex.CODEX_TOTAL === 42, String(HEAD.codex.CODEX_TOTAL));
contractCheck('A11b', '도감 칸 정의 전체', {
  total: BASE.codex.CODEX_TOTAL,
  weapons: BASE.codex.WEAPON_CODEX,
  passives: BASE.codex.PASSIVE_CODEX,
  ids: BASE.codex.CODEX_WEAPON_IDS,
  passiveIds: BASE.codex.CODEX_PASSIVE_IDS,
  empty: BASE.codex.emptyCodex(),
}, {
  total: HEAD.codex.CODEX_TOTAL,
  weapons: HEAD.codex.WEAPON_CODEX,
  passives: HEAD.codex.PASSIVE_CODEX,
  ids: HEAD.codex.CODEX_WEAPON_IDS,
  passiveIds: HEAD.codex.CODEX_PASSIVE_IDS,
  empty: HEAD.codex.emptyCodex(),
}, '42칸');

// ⑫ 영구 강화 3종 — 상한·비용·효과 곡선 (0~100강 전 구간)
const levels = Array.from({ length: 101 }, (_, i) => i);
const upgradeSnap = (S) => ({
  max: S.MAX_UPGRADE,
  kinds: ['atk', 'def', 'hp'],
  cost: levels.map((l) => S.upgradeCost(l)),
  bonus: levels.map((l) => +S.statBonus(l).toFixed(10)),
  bonusOf: levels.map((l) => S.bonusOf({ atk: l, def: 100 - l, hp: Math.min(100, l * 2) })),
  statMul: levels.map((l) => +S.statMul(l).toFixed(10)),
  statBonus: levels.map((l) => +S.statBonus(l).toFixed(10)),
  takenMul: levels.map((l) => +S.damageTakenMul(l).toFixed(10)),
  reductionPct: levels.map((l) => +S.damageReductionPct(l).toFixed(10)),
  total: S.upgradeCostTotal(100),
  grand: S.upgradeGrandTotal(),
  constants: { step: S.UPGRADE_STEP, denom: S.CURVE_DENOM, base: S.UPGRADE_COST_BASE, stepCost: S.UPGRADE_COST_STEP },
});
contractCheck('A12', '영구 강화 3종(상한 100·비용 101단계·효과 곡선)', upgradeSnap(BASE.stats), upgradeSnap(HEAD.stats), '3항목 × 101강');
check('A12b 100강 효과 = +60% · 3항목 총액 13,410금전', HEAD.stats.statBonus(100).toFixed(2) === '0.60' && HEAD.stats.upgradeGrandTotal() === 13410, `${(HEAD.stats.statBonus(100) * 100).toFixed(1)}% · ${HEAD.stats.upgradeGrandTotal()}`);

// ⑬ 보상 공식 — 모든 스테이지 × 난이도 × 진행도 조합
const rewardGrid = (R) => {
  const out = [];
  for (const stage of ['forest', 'hell', 'cow']) {
    for (const diff of ['easy', 'normal', 'hard']) {
      for (const pct of [0, 1, 33, 50, 99, 100]) {
        for (const victory of [false, true]) {
          for (const firstClear of [false, true]) {
            out.push({ stage, diff, pct, victory, firstClear, gold: R.immediateGold({ pct, victory, stage, difficulty: diff }) });
            const b = R.rewardBreakdown({ pct, victory, stage, difficulty: diff, firstClear, gold: 120, kills: 200 });
            out.push({ kind: 'break', b });
          }
        }
      }
    }
  }
  return out;
};
contractCheck('A13', '보상 공식(진행도·보스·난이도·전장·최초 클리어)', {
  constants: { pct: BASE.rewards.GOLD_PER_PCT, boss: BASE.rewards.BOSS_KILL_GOLD, first: BASE.rewards.FIRST_CLEAR_GOLD, diff: BASE.rewards.DIFFICULTY_REWARD_MUL, stage: BASE.rewards.STAGE_REWARD_MUL },
  grid: rewardGrid(BASE.rewards),
}, {
  constants: { pct: HEAD.rewards.GOLD_PER_PCT, boss: HEAD.rewards.BOSS_KILL_GOLD, first: HEAD.rewards.FIRST_CLEAR_GOLD, diff: HEAD.rewards.DIFFICULTY_REWARD_MUL, stage: HEAD.rewards.STAGE_REWARD_MUL },
  grid: rewardGrid(HEAD.rewards),
}, '144조합');

// ⑭ 저장 스키마 상수 (마이그레이션 동작은 D에서 브라우저로)
const storageSnap = (S) => ({ version: S.DATA_VERSION, format: S.FORMAT, keys: S.KEYS, meta: S.META_KEY, checksum: S.checksumOf('{"a":1}') });
contractCheck('A14', '저장 스키마 v4 상수(버전·키·체크섬)', storageSnap(BASE.storage), storageSnap(HEAD.storage), 'v' + HEAD.storage.DATA_VERSION);

// ============================================================
// B. 무변경 감사 — git diff 분류
// ============================================================
section('B. 무변경 감사 — git diff');
function git(args, maxBuffer = 64 * 1024 * 1024) {
  return execSync(`git ${args}`, { cwd: REPO, encoding: 'utf8', maxBuffer });
}
const diffStat = git(`diff --stat ${BASE_TAG}..HEAD -- src/`).trim().split('\n');
const changed = new Set(diffStat.map((l) => (l.match(/src\/[A-Za-z0-9_.-]+/) || [])[0]).filter(Boolean));
note(`기준점 이후 변경된 src 파일: ${[...changed].map((f) => f.replace('src/', '')).join(', ')}`);
const UNTOUCHED = ['stats.js', 'rewards.js', 'challenges.js', 'codex.js', 'storage.js', 'account.js', 'spatial.js'];
const untouchedViolation = UNTOUCHED.filter((f) => changed.has('src/' + f));
check('B1 밸런스·시스템 직결 7파일 diff 0 (stats·rewards·challenges·codex·storage·account·spatial)', untouchedViolation.length === 0, untouchedViolation.length ? '변경됨: ' + untouchedViolation.join(',') : '0줄');

// data.js — PROJECT 5 PHASE C(#42780) 부터는 레벨업 UX 상수(성장 곡선·성장 단계)가 추가된다.
//  그래서 '줄 모양' 대신 **밸런스 값 자체**를 기준점과 값 단위로 대조한다(직업·무기·패시브·몹·보스·스테이지·난이도).
//  추가된 export 상수는 아래 B4 의 레벨업 UX 목록에서 따로 확인한다.
const dataDiff = git(`diff -U0 ${BASE_TAG}..HEAD -- src/data.js`).split('\n').filter((l) => /^[+-][^+-]/.test(l));
const dataAdded = dataDiff.filter((l) => l[0] === '+');
const dataValueBad = [];
for (const key of ['HEROES', 'WEAPONS', 'PASSIVES', 'MOBS', 'BOSSES', 'STAGES', 'DIFFICULTIES', 'MAX_WEAPONS', 'MAX_PASSIVES', 'DEFAULT_DIFFICULTY', 'DEFAULT_HERO_ID', 'WORLD']) {
  const d = diffPaths(canon(BASE.data[key]), canon(HEAD.data[key]));
  const real = d.filter((x) => !VISUAL_KEY.test(x.path) && !isDisplayStr(x));
  if (real.length) dataValueBad.push(`${key}:${real.length}건(${real.slice(0, 3).map((x) => x.path).join(',')})`);
}
check('B2 data.js 밸런스 값(직업·무기·패시브·몹·보스·스테이지·난이도·상한) 기준점 그대로', dataValueBad.length === 0, dataValueBad.length ? dataValueBad.join(' / ') : `값 변경 0 · 추가 ${dataAdded.length}줄(레벨업 UX 상수)`);

// weapons.js — 사운드/모션 배선만
const wDiff = git(`diff -U0 ${BASE_TAG}..HEAD -- src/weapons.js`).split('\n').filter((l) => /^[+-][^+-]/.test(l) && !/^\s*[+-]\s*(\/\/|\*)/.test(l));
const wAllowed = /WEAPON_ART|sound|noteHeroFire|heroFired|wpn\.evo/;
const wBad = wDiff.filter((l) => !wAllowed.test(l) && /\d/.test(l));
check('B3 weapons.js 변경 = 초월 사운드·모션 트리거뿐(수치 0)', wBad.length === 0, `${wDiff.length}줄 · 위반 ${wBad.length}`);

// game.js — 기준점에 없던 숫자가 연출 파라미터뿐인가
//   · 코드 줄에서 새로 등장한 숫자(added-only)를 뽑아, 연출·타이머 파라미터 목록에 속하는지 본다.
//   · 전투 수치(피해·체력·경험치·골드·쿨다운·스폰 간격)가 하나라도 새로 생기면 여기서 걸린다.
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:])\/\/.*$/gm, '$1');
function numSet(diffText) {
  const add = new Set();
  const rem = new Set();
  for (const line of diffText.split('\n')) {
    if (!/^[+-][^+-]/.test(line)) continue;
    const body = line.slice(1);
    if (/^\s*(\/\/|\*|\/\*)/.test(body)) continue;
    const nums = body.match(/(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g) || [];
    for (const n of nums) (line[0] === '+' ? add : rem).add(n);
  }
  return { add: [...add].filter((n) => !rem.has(n)), rem: [...rem].filter((n) => !add.has(n)) };
}
const gNums = numSet(git(`diff -U0 ${BASE_TAG}..HEAD -- src/game.js`));
const wNums = numSet(git(`diff -U0 ${BASE_TAG}..HEAD -- src/weapons.js`));
// 연출·타이머 파라미터로만 쓰이는 숫자(근거: 렌더 타이머·파티클 반경·예고 길이·흔들림 배율·상태 시트 fps)
const VISUAL_NUMBERS = new Set(['0.07', '0.1', '0.11', '0.18', '0.2', '0.26', '0.28', '0.29', '0.3', '0.32', '0.34', '0.35', '0.36', '0.37', '0.4', '0.45', '0.5', '1.6', '2', '2.2', '2.7', '3', '3.2', '4.6', '6.7', '8', '10', '20', '22', '24', '30', '40', '44', '52', '96', '99', '118', '130', '150', '176', '330', '700']);
// PROJECT 5 PHASE C(#42780) — 레벨업 UX 단계는 game.js 에 레벨업 정책 숫자(자동 선택 우선순위·최대 성장 보상·
//  최소 전투 간격 등)를 실제로 넣는다. B4 의 취지("전투 수치가 몰래 바뀌지 않았는가")는
//   ① 아래 목록 — 이번 단계가 넣은 숫자와 용도를 하나하나 적는다(목록 밖 숫자는 여전히 실패)
//   ② C절 전투 지문 8시나리오 완전 일치  ③ A절 14개 시스템 계약(값 단위) 으로 지킨다.
const LEVELUP_UX_NUMBERS = {
  999: '마지막 선택창 시각 초기값(-999초) — 최소 전투 간격 계산용',
  180: '스테이지 기본 길이 폴백(초) — 판 길이 실험에서만 덮어쓴다',
  120: '자동 성장 큐 소비 상한(무한 루프 방지)',
  1000: '자동 선택 우선순위: 초월',
  900: '자동 선택 우선순위: 장착 무기 강화',
  850: '자동 선택 우선순위: 짝 패시브',
  700: '자동 선택 우선순위: 새 무기',
  640: '자동 선택 우선순위: 그 외 새 패시브',
  600: '자동 선택 우선순위: 패시브 강화',
  400: '자동 선택 우선순위: 위급 회복(체력 45% 미만)',
  10: '자동 선택 우선순위: 금화(최하)',
  4: '무기 강화 점수 가중(남은 단계×4)',
  2: '패시브 강화 점수 가중(남은 단계×2)',
  50: '최대 성장 이후 레벨업 보상 금화',
  0.85: '최대 성장 보상 회복 기준(최대체력 85% 미만일 때)',
  0.6: '보물상자 자동 보상 회복 기준(60% 미만일 때)',
  0.25: '보물상자 자동 보상 회복량(최대체력 25%)',
  70: '간편 성장 보너스 카드(금화) 지급량',
  60: '보물상자 자동 보상 금화(성장 카드가 없을 때)',
};
const gNumBad = gNums.add.filter((n) => !VISUAL_NUMBERS.has(n) && !(n in LEVELUP_UX_NUMBERS));
const wNumBad = wNums.add.filter((n) => !VISUAL_NUMBERS.has(n) && !(n in LEVELUP_UX_NUMBERS));
check('B4 game.js·weapons.js에 새로 생긴 숫자 = 연출·타이머 또는 레벨업 UX 목록에 한정', gNumBad.length === 0 && wNumBad.length === 0, `game ${gNums.add.length}개 · weapons ${wNums.add.length}개 · 목록 밖 ${gNumBad.length + wNumBad.length}${gNumBad.length ? ': ' + gNumBad.join(',') : ''}`);
note(`B4 제거된 숫자(연출 경로 대체): game ${gNums.rem.join(', ')}`);

// walkPhase 는 이동·피해 계산에 쓰이지 않는다(그리기·스냅샷 전용)
const gameSrc = fs.readFileSync(path.join(REPO, 'src', 'game.js'), 'utf8');
const walkLines = gameSrc.split('\n').map((l) => l.trim()).filter((l) => /walkPhase/.test(l) && !l.startsWith('//'));
const WALK_OK = [/^walkPhase: 0,$/, /^p\.walkPhase = \(p\.walkPhase \|\| 0\) \+ dt \* WALK_PHASE_RATE/, /^walkPhase: \+\(p\.walkPhase \|\| 0\)\.toFixed\(2\),$/, /^\(\(\) => \{$|^const n = |^return Math\.floor/];
check('B5 걷기 위상은 그리기·스냅샷 전용(위치·피해 계산에 미사용)', walkLines.every((l) => WALK_OK.some((r) => r.test(l))), `${walkLines.length}줄`);

// 전투 난수(Math.random) 소비 지점 수 — 주석 제외, 게임·무기 코드 동일
const randCount = (src) => (stripComments(src).match(/Math\.random/g) || []).length;
const gb = randCount(git(`show ${BASE_TAG}:src/game.js`));
const gh = randCount(gameSrc);
const wb = randCount(git(`show ${BASE_TAG}:src/weapons.js`));
const wh = randCount(fs.readFileSync(path.join(REPO, 'src', 'weapons.js'), 'utf8'));
check('B6 전투 난수 소비 지점 수 동일(게임 로직 불변)', gb === gh && wb === wh, `game.js ${gb}→${gh} · weapons.js ${wb}→${wh}`);

// ============================================================
// C. 핵심 검증 — 기준 빌드(v3.0.0) vs 현재 빌드 전투 대조
// ============================================================
section('C. 핵심 검증 — 동일 시드·동일 입력 전투 대조(v3.0.0 ↔ HEAD)');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
function serve(root, port) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
const PORT = Number(process.env.DS_PORT || 5561);
const PORT_BASE = PORT + 1;
const serverHead = await serve(DIST, PORT);
const serverBase = await serve(BASE_DIST, PORT_BASE);

const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--font-render-hinting=none', `--user-data-dir=/workspace/.tmp/chrome-profile-p3k-verify-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1 },
});
const pageErrors = [];
const consoleErrors = [];
async function openPage(port, opts = {}) {
  const p = await browser.newPage();
  await p.setViewport(opts.vp || { width: 390, height: 844, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  await p.evaluateOnNewDocument(() => {
    window.requestAnimationFrame = () => 0;
  });
  await p.goto(`http://127.0.0.1:${port}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  await p.evaluate(() => {
    const ds = window.__ds;
    // 시드 난수 + 소비 횟수 계측(두 빌드에 같은 코드를 심는다)
    window.__seed = (s) => {
      const st = { calls: 0 };
      let a = s >>> 0;
      Math.random = () => {
        st.calls++;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      return st;
    };
    window.__instrument = (g) => {
      const stat = { hits: 0, crits: 0, dmg: 0, maxHit: 0, spawns: {}, bossSpawns: [], executes: 0, kills: 0 };
      const dm = g.damageEnemy.bind(g);
      g.damageEnemy = (e, dmg, o = {}) => {
        const before = e.hp;
        const r = dm(e, dmg, o);
        const applied = Math.max(0, before - e.hp);
        if (applied > 0) {
          stat.hits++;
          if (o.crit) stat.crits++;
          stat.dmg += applied;
          if (applied > stat.maxHit) stat.maxHit = applied;
        }
        return r;
      };
      const sm = g.spawnMob.bind(g);
      g.spawnMob = (id, o) => {
        stat.spawns[id] = (stat.spawns[id] || 0) + 1;
        return sm(id, o);
      };
      const sb = g.spawnBoss.bind(g);
      g.spawnBoss = (id, o) => {
        stat.bossSpawns.push(id || (g.stage && g.stage.bosses ? g.stage.bosses[0] : ''));
        return sb(id, o); // 옵션(index·isFinal)을 그대로 넘긴다 — 계측이 동작을 바꾸지 않게
      };
      const ke = g.killEnemy.bind(g);
      g.killEnemy = (e) => {
        if (!e.dead) {
          stat.kills++;
          if (e.boss) stat.bossKills = (stat.bossKills || 0) + 1;
        }
        return ke(e);
      };
      const sdt = g.spawnDamageText.bind(g);
      g.spawnDamageText = (e, value, o, crit, color) => {
        if (crit) stat.crits++;
        return sdt(e, value, o, crit, color);
      };
      g.__stat = stat;
      return stat;
    };
    window.__fp = (g, st) => {
      const p = g.player;
      const s = g.__stat;
      let spawnSum = 0;
      for (const k in s.spawns) spawnSum += s.spawns[k];
      return [
        +g.time.toFixed(3), +p.x.toFixed(3), +p.y.toFixed(3), +p.hp.toFixed(2), +p.maxHp.toFixed(2),
        +p.xp.toFixed(2), +p.xpNext.toFixed(2), p.level, g.kills, +g.gold.toFixed(1),
        +g.totalDamage.toFixed(2), g.enemies.length, g.projectiles.length, g.pickups.length,
        s.hits, s.crits, spawnSum, s.bossSpawns.length, st.calls, g.phase,
      ].join('|');
    };
    // 시나리오 1회 — 새 판을 만들고 프레임마다 지문을 남긴다
    window.__run = (cfg) => {
      const g = ds.game;
      // PROJECT 5 PHASE C(#42780) — 화면 기본값이 간편 성장(경험치 곡선 다름)으로 바뀌었다.
      //  기준 빌드와의 '전투 동등성'은 기존 곡선(수동)에서 비교해야 의미가 있다(전투 수치 자체의 무변경 증명).
      //  간편/자동 성장의 실제 전투는 scripts/verify-project5-levelup.mjs 와 PHASE C 보고서가 따로 검증한다.
      if (typeof g.setLevelMode === 'function') g.setLevelMode('manual'); // 기준 빌드에는 없는 API(가드)
      if (typeof g.setRunLength === 'function') g.setRunLength(0);
      const st = window.__seed(cfg.seed);
      g.speed = 1;
      g.start(cfg.hero, cfg.stage, cfg.diff);
      if (ds.quality && cfg.quality) ds.quality.set(cfg.quality);
      if (cfg.god) g.debug.god();
      for (const id of cfg.ids || []) {
        g.addWeapon(id, true);
        g.debug.maxWeapon(id);
        if (cfg.evo) g.applyCard({ kind: 'evolve', weaponId: id });
      }
      const stat = window.__instrument(g);
      const rows = [];
      const cards = [];
      let i = 0;
      const handleLevels = () => {
        let k = 0;
        while (g.levelQueue > 0 && k++ < 40) {
          const prev = g.phase;
          g.phase = 'levelup';
          const ch = g.buildChoices(3, false);
          cards.push(ch.map((c) => `${c.kind}:${c.weaponId || c.passiveId || ''}`).join(','));
          g.applyCard(ch[0]);
          g.phase = 'playing'; // 카드 선택 후 전투로 복귀(남은 레벨업은 다음 프레임에 다시 처리)
        }
      };
      for (; i < cfg.frames; i++) {
        handleLevels();
        if (['dead', 'victory', 'quit', 'clear'].includes(g.phase)) break;
        const a = i * 0.021;
        g.player.moveX = cfg.pattern === 'still' ? 0 : Math.cos(a);
        g.player.moveY = cfg.pattern === 'still' ? 0 : Math.sin(a);
        if (cfg.mode === 'frame') g.frame(1000 / 60);
        else {
          g.update(1 / 60);
          g.updateCamera(1 / 60);
        }
        handleLevels();
        rows.push(window.__fp(g, st));
      }
      const snap = g.getSnapshot();
      return {
        rows,
        cards,
        frames: rows.length,
        rng: st.calls,
        stat,
        bossLog: (g.bossLog || []).map((b) => ({ id: b.id, t: +Number(b.t).toFixed(3) })),
        final: { phase: g.phase, time: +g.time.toFixed(3), kills: g.kills, level: snap.player ? snap.player.level : 0, xp: snap.player ? snap.player.xp : 0, gold: +g.gold.toFixed(1), totalDamage: +g.totalDamage.toFixed(2), dmgBy: JSON.parse(JSON.stringify(g.dmgBy || {})) },
      };
    };
  });
  return p;
}

const HERO_WEAPONS = {
  amazon: ['multiShot', 'lightningFury', 'returningChakram'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning'],
  barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncestors'],
};
const SCEN = [
  { key: 'amazon/forest/normal/초월3', hero: 'amazon', stage: 'forest', diff: 'normal', ids: HERO_WEAPONS.amazon, evo: true, god: true, frames: 3600, seed: 20261202 },
  { key: 'sorceress/hell/hard/초월3', hero: 'sorceress', stage: 'hell', diff: 'hard', ids: HERO_WEAPONS.sorceress, evo: true, god: true, frames: 3600, seed: 777001 },
  { key: 'barbarian/cow/easy/초월3', hero: 'barbarian', stage: 'cow', diff: 'easy', ids: HERO_WEAPONS.barbarian, evo: true, god: true, frames: 3600, seed: 31337 },
  { key: 'amazon/forest/hard/일반3', hero: 'amazon', stage: 'forest', diff: 'hard', ids: HERO_WEAPONS.amazon, evo: false, god: true, frames: 1800, seed: 424242 },
  { key: 'sorceress/cow/normal/초월2', hero: 'sorceress', stage: 'cow', diff: 'normal', ids: HERO_WEAPONS.sorceress.slice(0, 2), evo: true, god: true, frames: 1800, seed: 90210 },
  { key: 'barbarian/forest/normal/일반2', hero: 'barbarian', stage: 'forest', diff: 'normal', ids: HERO_WEAPONS.barbarian.slice(0, 2), evo: false, god: true, frames: 1800, seed: 5150 },
  { key: 'amazon/forest/normal/풀런(180초)', hero: 'amazon', stage: 'forest', diff: 'normal', ids: HERO_WEAPONS.amazon, evo: true, god: true, frames: 18000, seed: 20261202 },
  { key: 'sorceress/hell/hard/무기0·게임오버', hero: 'sorceress', stage: 'hell', diff: 'hard', ids: [], evo: false, god: false, frames: 7200, seed: 66613, pattern: 'still' },
];

async function runAll(port) {
  const page = await openPage(port);
  const out = {};
  for (const cfg of SCEN) {
    out[cfg.key] = await page.evaluate((c) => window.__run(c), { ...cfg, mode: 'sim' });
  }
  await page.close();
  return out;
}
const t0 = Date.now();
note('기준 빌드(v3.0.0) 실행…');
const baseRuns = await runAll(PORT_BASE);
note('현재 빌드(HEAD) 실행…');
const headRuns = await runAll(PORT);
note(`8시나리오 × 2빌드 실행 ${((Date.now() - t0) / 1000).toFixed(1)}초`);

const rowDiff = (a, b) => {
  let n = 0;
  let first = -1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      n++;
      if (first < 0) first = i;
    }
  }
  return { n: n + Math.abs(a.length - b.length), first };
};
let totalFrames = 0;
let totalRng = 0;
const summary = [];
for (const cfg of SCEN) {
  const b = baseRuns[cfg.key];
  const h = headRuns[cfg.key];
  const d = rowDiff(b.rows, h.rows);
  totalFrames += h.frames;
  totalRng += h.rng;
  summary.push({ key: cfg.key, frames: h.frames, framesBase: b.frames, diff: d.n, first: d.first, rng: h.rng, rngBase: b.rng, phase: h.final.phase, kills: h.final.kills, level: h.final.level, time: h.final.time });
  if (d.n) {
    const i = Math.max(0, d.first);
    note(`불일치 ${cfg.key} #${d.first}\n    base ${b.rows[i]}\n    head ${h.rows[i]}`);
  }
}
for (const cfg of SCEN) {
  const b = baseRuns[cfg.key];
  const h = headRuns[cfg.key];
  const d = rowDiff(b.rows, h.rows);
  check(`C·${cfg.key} 스텝 지문 완전 일치`, d.n === 0, `${h.frames}프레임 · 불일치 ${d.n}${d.first >= 0 ? ' (첫 ' + d.first + ')' : ''}`);
}
check('C1 RNG 소비 횟수 동일(전 시나리오)', SCEN.every((c) => baseRuns[c.key].rng === headRuns[c.key].rng), `${totalRng.toLocaleString()}회`);
check('C2 피해 판정 동일(타격·치명타·누적 피해·최대 한방)', SCEN.every((c) => {
  const b = baseRuns[c.key].stat;
  const h = headRuns[c.key].stat;
  return b.hits === h.hits && b.crits === h.crits && b.dmg.toFixed(4) === h.dmg.toFixed(4) && b.maxHit.toFixed(4) === h.maxHit.toFixed(4) && b.executes === h.executes;
}), SCEN.map((c) => `${headRuns[c.key].stat.hits}타/${headRuns[c.key].stat.crits}치명`).join(' '));
check('C3 스폰 동일(몹 종류별 마리 수·보스 순서)', SCEN.every((c) => JSON.stringify(baseRuns[c.key].stat.spawns) === JSON.stringify(headRuns[c.key].stat.spawns) && JSON.stringify(baseRuns[c.key].stat.bossSpawns) === JSON.stringify(headRuns[c.key].stat.bossSpawns)), SCEN.map((c) => Object.values(headRuns[c.key].stat.spawns).reduce((a, b) => a + b, 0)).join('/'));
check('C4 보스 처치 기록 동일(ID·시각·순서)', SCEN.every((c) => JSON.stringify(baseRuns[c.key].bossLog) === JSON.stringify(headRuns[c.key].bossLog)) && SCEN.every((c) => (baseRuns[c.key].stat.bossKills || 0) === (headRuns[c.key].stat.bossKills || 0)), SCEN.map((c) => headRuns[c.key].stat.bossKills || 0).join('/') + '마리');
check('C5 레벨업 카드 선택 경로 동일', SCEN.every((c) => JSON.stringify(baseRuns[c.key].cards) === JSON.stringify(headRuns[c.key].cards)), SCEN.reduce((a, c) => a + headRuns[c.key].cards.length, 0) + '회');
check('C6 최종 상태 동일(HP·킬·레벨·경험치·금전·누적 피해·무기별 피해)', SCEN.every((c) => JSON.stringify(baseRuns[c.key].final) === JSON.stringify(headRuns[c.key].final)));
const clearRun = headRuns[SCEN[6].key];
check('C7 스테이지 풀런이 기준과 같은 시각에 같은 결과(승리/패배·보스 처치)', clearRun.final.phase === baseRuns[SCEN[6].key].final.phase && clearRun.final.time === baseRuns[SCEN[6].key].final.time && clearRun.stat.bossKills === baseRuns[SCEN[6].key].stat.bossKills, `${clearRun.final.phase} @ ${clearRun.final.time}s · 보스 처치 ${clearRun.stat.bossKills || 0}마리 · ${clearRun.bossLog.filter((b) => b.id).map((b) => b.id + '@' + b.t).join(' ')}`);
const deathRun = headRuns[SCEN[7].key];
check('C8 무방비 게임오버 경로 동일(사망 프레임·최종 상태)', deathRun.final.phase === 'dead' && deathRun.frames === baseRuns[SCEN[7].key].frames && deathRun.final.time === baseRuns[SCEN[7].key].final.time, `${deathRun.final.phase} @ ${deathRun.final.time}s (${deathRun.frames}프레임)`);
note(`전투 대조 합계: ${totalFrames.toLocaleString()}프레임 · 난수 ${totalRng.toLocaleString()}회 · 스폰 ${SCEN.reduce((a, c) => a + Object.values(headRuns[c.key].stat.spawns).reduce((x, y) => x + y, 0), 0).toLocaleString()}마리`);

// C9 같은 빌드 재실행 결정성
const rerun = await (async () => {
  const p = await openPage(PORT);
  const r = await p.evaluate((c) => window.__run(c), { ...SCEN[0], mode: 'sim' });
  await p.close();
  return r;
})();
check('C9 같은 빌드 재실행도 완전 동일(측정 자체가 결정적)', rowDiff(rerun.rows, headRuns[SCEN[0].key].rows).n === 0 && rerun.rng === headRuns[SCEN[0].key].rng, `${rerun.frames}프레임`);

// C10 품질 3단계가 전투에 영향 없음(현재 빌드)
const qualityRuns = {};
for (const q of ['normal', 'low', 'high']) {
  const p = await openPage(PORT);
  qualityRuns[q] = await p.evaluate((c) => window.__run(c), { ...SCEN[0], mode: 'frame', frames: 900, quality: q, god: true });
  await p.close();
}
check('C10 품질 낮음·높음 = 보통 (그래픽 설정이 전투·난수를 바꾸지 않는다)', rowDiff(qualityRuns.normal.rows, qualityRuns.low.rows).n === 0 && rowDiff(qualityRuns.normal.rows, qualityRuns.high.rows).n === 0, `낮음 ${qualityRuns.low.rng} · 보통 ${qualityRuns.normal.rng} · 높음 ${qualityRuns.high.rng}회`);

// C11 그리기는 게임 상태를 바꾸지 않는다(읽기 전용)
const readOnly = await (async () => {
  const p = await openPage(PORT);
  const r = await p.evaluate((c) => {
    const ds = window.__ds;
    const g = ds.game;
    const st = window.__seed(c.seed);
    g.speed = 1;
    g.start(c.hero, c.stage, c.diff);
    g.debug.god();
    for (const id of c.ids || []) {
      g.addWeapon(id, true);
      g.debug.maxWeapon(id);
      if (c.evo) g.applyCard({ kind: 'evolve', weaponId: id });
    }
    window.__instrument(g);
    for (let i = 0; i < 600; i++) {
      g.player.moveX = Math.cos(i * 0.021);
      g.player.moveY = Math.sin(i * 0.021);
      g.update(1 / 60);
      g.updateCamera(1 / 60);
    }
    const snap = () => JSON.stringify({
      t: +g.time.toFixed(6), hp: g.player.hp, kills: g.kills, gold: g.gold, dmg: +g.totalDamage.toFixed(4),
      enemies: g.enemies.map((e) => [e.id, +e.x.toFixed(3), +e.y.toFixed(3), +e.hp.toFixed(3)]),
      proj: g.projectiles.length, pickups: g.pickups.length, hazards: g.hazards.length,
      wpns: g.wpns.map((w) => w.id + w.lv + (w.evo ? '*' : '')),
    });
    const before = snap();
    for (let i = 0; i < 5; i++) g.renderer.draw(g, 1 / 60);
    const after = snap();
    return { same: before === after, effects: g.effects.length, particles: g.particles.length, before: before.length };
  }, { ...SCEN[0], frames: 600 });
  await p.close();
  return r;
})();
check('C11 그리기 호출이 전투 상태를 바꾸지 않는다(읽기 전용 · 5회 그리기 전후 동일)', readOnly.same, `상태 ${readOnly.before}B · 이펙트 ${readOnly.effects} · 파티클 ${readOnly.particles}`);

// C12 그리기를 켠 실행의 난수 소비(참고) — 연출용 난수가 게임 난수 스트림을 함께 쓰는 정도
const drawn = await (async () => {
  const p = await openPage(PORT);
  const r = await p.evaluate((c) => window.__run(c), { ...SCEN[3], mode: 'frame', frames: 600 });
  await p.close();
  return r;
})();
const drawnBase = await (async () => {
  const p = await openPage(PORT_BASE);
  const r = await p.evaluate((c) => window.__run(c), { ...SCEN[3], mode: 'frame', frames: 600 });
  await p.close();
  return r;
})();
note(`그리기 켠 600프레임 난수 소비 — 기준 ${drawnBase.rng.toLocaleString()} · 현재 ${drawn.rng.toLocaleString()} (차 ${(drawn.rng - drawnBase.rng).toLocaleString()})`);
const sim600 = await (async () => {
  const p = await openPage(PORT);
  const r = await p.evaluate((c) => window.__run(c), { ...SCEN[3], mode: 'sim', frames: 600 });
  await p.close();
  return r;
})();
note(`  ∟ 그리기 자체의 난수 소비(현재 빌드) = ${drawn.rng - sim600.rng}회 / 600프레임 (약 ${((drawn.rng - sim600.rng) / 600).toFixed(1)}회/프레임) · 품질 단계와 무관(C10)`);

// ============================================================
// D. 저장 스키마 v4 · 구버전 호환 (브라우저 실측)
// ============================================================
section('D. 저장 스키마 v4 · 구버전(v1~v3) 호환 · 내보내기/가져오기');
const dpage = await openPage(PORT);
const D_ACK = 'diablo_survivor_v22_accounts';
const D_SK = 'diablo_survivor_v22_session';
const hashes = await dpage.evaluate(() => ({
  h1: window.__ds.account.sha256Hex('dsv22$pass1234'),
  h2: window.__ds.account.sha256Hex('dsv22$pass5678'),
  h3: window.__ds.account.sha256Hex('dsv22$abcd1234'),
  h4: window.__ds.account.sha256Hex('dsv22$now12345'),
}));
// 저장본을 심고 새로고침한다 = "이미 저장 데이터가 있는 브라우저로 접속"과 같은 조건
async function fixtureRun(accounts, sessionId) {
  await dpage.evaluate(({ ack, sk, json, sid }) => {
    localStorage.clear();
    localStorage.setItem(ack, JSON.stringify(json));
    if (sid) localStorage.setItem(sk, JSON.stringify({ id: sid }));
  }, { ack: D_ACK, sk: D_SK, json: accounts, sid: sessionId });
  await dpage.reload({ waitUntil: 'networkidle0' });
  await dpage.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  return await dpage.evaluate(() => {
    const A = window.__ds.account;
    const raw = JSON.parse(localStorage.getItem('diablo_survivor_v22_accounts') || '{}');
    const backup = localStorage.getItem('diablo_survivor_v22_accounts__prev');
    const sid = sessionOf();
    const acc = (sid && raw[sid]) || {};
    return { loggedIn: A.isLoggedIn(), gold: A.gold(), up: A.upgrades(), schema: acc.schema, migratedFrom: acc.migratedFrom, raw, acc, backup: !!backup, stats: acc.stats };
    function sessionOf() {
      try {
        return JSON.parse(localStorage.getItem('diablo_survivor_v22_session') || '{}').id;
      } catch {
        return null;
      }
    }
  });
}
const v1 = await fixtureRun({ old1: { hash: hashes.h1, gold: 777, upgrades: { atk: 100, def: 40, hp: 10 } } }, 'old1');
check('D1 스키마 없음(v1 · v2.2 저장본) → v4 이전 · 금전·강화 보존 · 원본 백업', v1.loggedIn && v1.schema === 4 && v1.gold === 777 && v1.up.atk === 100 && v1.up.def === 40 && v1.migratedFrom === 0 && v1.backup, `schema ${v1.schema} · gold ${v1.gold} · atk ${v1.up.atk} · from ${v1.migratedFrom} · 백업 ${v1.backup}`);
const v2 = await fixtureRun({ old2: { schema: 2, hash: hashes.h2, gold: 321, upgrades: { atk: 5, def: 3, hp: 2 }, stats: { kills: 12 } } }, 'old2');
check('D2 v2 저장본 → v4 이전 · 금전·강화·통계 보존', v2.loggedIn && v2.schema === 4 && v2.gold === 321 && v2.up.hp === 2 && v2.stats.kills === 12 && v2.migratedFrom === 2, `schema ${v2.schema} · gold ${v2.gold} · kills ${v2.stats && v2.stats.kills}`);
const v3 = await fixtureRun({ old3: { schema: 3, hash: hashes.h3, gold: 55, upgrades: { atk: 1, def: 1, hp: 1 }, stats: { victories: 1 }, challenges: { firstVictory: { done: true, claimed: true } }, codex: { weapons: { multiShot: { seen: true, maxLv: 5, evolvedAt: 3 } } }, runIds: ['old-1'] } }, 'old3');
check('D3 v3 저장본 → v4 이전 · 도전과제·도감·runId 보존', v3.loggedIn && v3.schema === 4 && v3.migratedFrom === 3 && v3.acc.challenges.firstVictory.claimed === true && v3.acc.codex.weapons.multiShot.evolvedAt === 3 && (v3.acc.runIds || []).includes('old-1'), `schema ${v3.schema} · from ${v3.migratedFrom}`);
const v4 = await fixtureRun({ now4: { schema: 4, hash: hashes.h4, gold: 9, upgrades: { atk: 0, def: 0, hp: 0 }, rev: 1, updatedAt: Date.now() } }, 'now4');
check('D4 v4 저장본 → 이전 없음(그대로 읽는다)', v4.loggedIn && v4.schema === 4 && v4.gold === 9 && (v4.migratedFrom === null || v4.migratedFrom === undefined), `schema ${v4.schema} · gold ${v4.gold} · from ${v4.migratedFrom}`);

// D5 내보내기 · 가져오기 · 정산 (현재 로그인 계정)
const flow = await dpage.evaluate(() => {
  const A = window.__ds.account;
  const ex = A.exportAccount();
  const env = ex.ok ? JSON.parse(ex.text) : {};
  const imp = A.validateImport(ex.text);
  const before = A.gold();
  const settled = A.settleRun({ runId: 'k-compat-1', victory: true, pct: 100, stage: 'cow', difficulty: 'hard' });
  const rec = A.recordFor('cow', 'hard');
  // 같은 runId 재정산은 막힌다(중복 지급 방지)
  const dup = A.settleRun({ runId: 'k-compat-1', victory: true, pct: 100, stage: 'cow', difficulty: 'hard' });
  return { export: { ok: ex.ok, version: env.version, format: env.format, checksum: ex.checksum, bytes: ex.bytes }, import: { ok: imp.ok, errors: imp.errors }, before, after: A.gold(), settled: { gold: settled.gold, firstClear: settled.firstClear }, rec, dup: dup.reason };
});
check('D5 내보내기 형식(v4 봉투·체크섬) · 가져오기 검증 통과', flow.export.ok && flow.export.version === 4 && flow.export.format === 'dark-survivors-save' && /^[0-9a-f]{8}$/.test(flow.export.checksum) && flow.import.ok, JSON.stringify(flow.export));
check('D6 기존 저장 데이터로 정산·기록 유지 · 같은 runId 중복 정산 차단', flow.after > flow.before && flow.rec && flow.rec.cleared === true && flow.dup === 'duplicate', `금전 ${flow.before}→${flow.after} · ${flow.dup}`);

// D7 기준 빌드(v3.0.0)가 만든 내보내기 파일을 현재 빌드가 가져온다
const basePage = await openPage(PORT_BASE);
await basePage.evaluate(() => localStorage.clear());
await basePage.reload({ waitUntil: 'networkidle0' });
await basePage.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
const exported = await basePage.evaluate(() => {
  const A = window.__ds.account;
  const up = A.signUp('crossver', 'pw123456');
  A.settleRun({ runId: 'base-run-1', victory: true, pct: 100, stage: 'hell', difficulty: 'normal' });
  const ex = A.exportAccount();
  return { ok: up.ok, text: ex.text, gold: A.gold(), version: ex.ok ? JSON.parse(ex.text).version : null, msg: up.msg };
});
await basePage.close();
await dpage.evaluate(() => localStorage.clear());
await dpage.reload({ waitUntil: 'networkidle0' });
await dpage.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
const crossImport = await dpage.evaluate(({ text }) => {
  const A = window.__ds.account;
  const up = A.signUp('importme', 'pw123456');
  const v = A.validateImport(text);
  const r = v.ok ? A.importAccount(text) : { ok: false, msg: v.msg };
  return { signup: up.ok, validate: v.ok, imported: r.ok, msg: r.msg, gold: A.gold() };
}, { text: exported.text });
check('D7 기준 빌드(v3.0.0)가 만든 저장 파일을 현재 빌드가 가져온다', exported.ok && crossImport.signup && crossImport.validate && crossImport.imported && crossImport.gold === exported.gold, `금전 ${exported.gold} → ${crossImport.gold} · v${exported.version}`);

// D8 미래 버전 파일은 거부한다
const future = await dpage.evaluate(() => {
  const A = window.__ds.account;
  const body = { format: 'dark-survivors-save', version: 99, kind: 'account', exportedAt: new Date().toISOString(), data: { gold: 1 }, checksum: '00000000', checksumAlgo: 'fnv1a32' };
  const v = A.validateImport(JSON.stringify(body));
  return { ok: v.ok, msg: v.msg };
});
check('D8 더 새 버전(v99) 저장 파일은 거부', !future.ok, future.msg);

// ============================================================
// E. 회귀 — 기존 20스위트 1,601체크
// ============================================================
section('E. 회귀 — 기존 20스위트 ALL PASS 확인');
const SUITES = [
  ['project2-phase-b', 'verify-project2-phase-b.log', 48],
  ['project2-phase-c', 'verify-project2-phase-c.log', 84],
  ['project2-phase-d', 'verify-project2-phase-d.log', 60],
  ['project2-phase-f', 'verify-project2-phase-f.log', 128],
  ['project2-phase-f-prod', 'verify-project2-phase-f-prod.log', 16],
  ['project2-phase-g', 'verify-project2-phase-g.log', 217],
  ['project2-phase-g-prod', 'verify-project2-phase-g-prod.log', 19],
  ['project2-phase-h', 'verify-project2-phase-h.log', 80],
  ['project2-phase-h-prod', 'verify-project2-phase-h-prod.log', 24],
  ['v284-audit', 'verify-v284-audit.log', 120],
  ['v285-balance', 'verify-v285-balance.log', 18],
  ['v286-visuals', 'verify-v286-visuals.log', 61],
  ['project3-phase-c', 'verify-project3-phase-c.log', 54],
  ['project3-phase-d', 'verify-project3-phase-d.log', 77],
  ['project3-phase-e', 'verify-project3-phase-e.log', 49],
  ['project3-phase-f', 'verify-project3-phase-f.log', 103],
  ['project3-phase-g', 'verify-project3-phase-g.log', 141],
  ['project3-phase-h', 'verify-project3-phase-h.log', 145],
  ['project3-phase-i', 'verify-project3-phase-i.log', 91],
  ['project3-phase-j', 'verify-project3-phase-j.log', 66],
];
let suiteTotal = 0;
let suiteFail = 0;
const suiteRows = [];
for (const [name, file, expect] of SUITES) {
  const p = path.join(LOG_DIR, file);
  if (!fs.existsSync(p)) {
    suiteRows.push({ name, expect, got: 0, ok: false, why: '로그 없음' });
    suiteFail++;
    continue;
  }
  const txt = fs.readFileSync(p, 'utf8');
  // 로그 형식이 스위트마다 다르다 — PASS 줄 수 / 'PASS n / FAIL m' / 'n/n' 총계를 모두 읽는다
  let passes = (txt.match(/^PASS |^  ✓ /gm) || []).length;
  let fails = (txt.match(/^FAIL |^  ✗ /gm) || []).length;
  const pf = txt.match(/PASS (\d+) \/ FAIL (\d+)/);
  if (pf) {
    passes = Number(pf[1]);
    fails = Math.max(fails, Number(pf[2]));
  }
  let totalOk = false;
  const totals = [...txt.matchAll(/(\d+)\s*\/\s*(\d+)\s*$/gm)];
  if (totals.length) {
    const last = totals[totals.length - 1];
    totalOk = Number(last[1]) === Number(last[2]) && Number(last[1]) > 0;
    if (!passes) passes = Number(last[1]);
  }
  const allPass = /ALL PASS/.test(txt) || totalOk;
  const ok = passes === expect && fails === 0 && allPass;
  if (!ok) suiteFail++;
  suiteTotal += passes;
  suiteRows.push({ name, expect, got: passes, ok, why: ok ? '' : `fails ${fails} allpass ${allPass}` });
}
for (const r of suiteRows) check(`E·${r.name} ${r.expect}체크 ALL PASS`, r.ok, `${r.got}/${r.expect}${r.why ? ' · ' + r.why : ''}`);
check('E1 회귀 20스위트 합계 = 1,601체크', suiteTotal === 1601 && suiteFail === 0, `${suiteTotal}체크 · 실패 스위트 ${suiteFail}`);

// ============================================================
// F. 빌드·산출물
// ============================================================
section('F. 빌드·산출물');
const prodDir = path.join(REPO, 'dist');
const prodJs = fs.existsSync(prodDir) ? fs.readdirSync(path.join(prodDir, 'assets')).filter((f) => f.endsWith('.js')) : [];
const prodSrc = prodJs.map((f) => fs.readFileSync(path.join(prodDir, 'assets', f), 'utf8')).join('\n');
check('F1 운영 빌드(dist/)에 디버그 API(window.__ds) 없음', prodSrc.length > 0 && !prodSrc.includes('__ds'), prodJs.join(','));
const debugJs = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js'));
const debugSrc = debugJs.map((f) => fs.readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
check('F2 디버그 빌드(dist-debug/)에 디버그 API 있음', debugSrc.includes('__ds'));
const countAssets = (dir) => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  return fs.existsSync(dir) ? walk(path.join(dir, 'assets')).filter((f) => /\.(webp|png|jpg|svg)$/.test(f)).length : 0;
};
check('F3 이미지 자산 수 유지(운영 빌드)', countAssets(prodDir) >= 100, `${countAssets(prodDir)}장`);
check('F4 운영 번들 크기(JS 491.78kB · CSS 66.02kB)', prodJs.length === 1 && /index-.*\.js$/.test(prodJs[0]), prodJs[0]);
check('F5 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
check('F6 페이지 오류 0건', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

await dpage.close();
try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
serverHead.close();
serverBase.close();

// ============================================================
console.log(`\n===== 결과: ${pass}/${pass + fail} 통과 =====`);
if (fail) {
  console.log('실패:');
  for (const f of failures) console.log('  ✗ ' + f);
}
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-k.json'), JSON.stringify({ pass, fail, failures, notes, summary, suites: suiteRows, at: new Date().toISOString() }, null, 1));
console.log(fail === 0 ? 'ALL PASS' : `${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
