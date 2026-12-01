// 디아블로 서바이버 — 계정 · 영구 금전 · 영구 강화 · 기록 · 도전과제 · 도감 저장
// 계정별로 localStorage에 저장한다. 비밀번호는 솔트 + 반복 SHA-256 해시로만 보관하고 원문은 어디에도 남기지 않는다.
//
// 규칙
//  · 한 판 보상은 진행도 + 최종 보스 처치 + 난이도·전장 배율 + 최초 클리어 보너스로 계산한다(rewards.js).
//    중도 나가기는 진행도만 받는다. 정산은 runId당 한 번뿐이다(중복 지급 방지).
//  · 영구 강화 = 공격력·방어력·체력 각 100강. 1강 효과와 비용은 stats.js 곡선을 따른다(수확 체감).
//  · 도전과제 = 20종. 달성은 자동 기록, 보상은 "수령"으로만 들어오고 두 번 받을 수 없다.
//  · 무기 도감 = 무기 18 · 초월 18 · 패시브 6. 판이 끝날 때 그 판의 구성으로 기록한다.
//
// ── PROJECT 2 PHASE F (저장·계정 안정성) ─────────────────────────────────────────
//  · 저장 스키마 v4. v2.2~v2.10.0 저장본(스키마 없음·v3)은 읽을 때 그 자리에서 올리고,
//    올리기 전 원본은 storage.js가 별도 키에 백업한다(비파괴).
//  · 손상(JSON 파싱 실패·필수 필드 누락·음수/NaN/비정상 타입)은 안전한 기본값으로 복구하고,
//    복구 사실을 state().storage / storageHealth()로 돌려준다. 원본·직전 정상본은 지우지 않는다.
//  · 저장 실패(QuotaExceededError 등)는 숨기지 않고 알린다. 실패하면 메모리 변경을 되돌려
//    "화면에는 보이지만 저장되지 않은 보상"이 생기지 않게 한다.
//  · 여러 탭: 쓰기 직전에 디스크 리비전을 확인해 최신 상태 위에 변경을 얹고,
//    `storage` 이벤트로 다른 탭의 저장을 따라간다(계정 단위 최신 리비전 우선).
//  · 내보내기/가져오기: JSON + 체크섬. 가져오기는 화이트리스트·타입·범위를 전부 검사하고,
//    검증에 실패하면 기존 데이터를 한 글자도 건드리지 않는다.
//
// ⚠ 보안 한계 — 이 코드가 보장하지 않는 것
//  · 로컬 계정(localStorage)은 서버 인증 계정이 아니다. 브라우저 저장소는 사용자가 직접 열어 고칠 수 있으므로
//    완전한 치트 방지·안전한 온라인 인증을 구현했다고 주장하지 않는다.
//  · 해시에 솔트와 반복을 넣은 것은 "저장 파일을 얻은 사람이 비밀번호를 바로 알아내지 못하게" 하는 완화책이며,
//    오프라인 무차별 대입을 막는 암호학적 보장(예: Argon2)은 아니다. 비밀번호 원문은 저장·전송·표시하지 않는다.
//  · 내보내기 파일에는 비밀번호 해시·솔트를 넣지 않는다(진행도만). 가져오기는 로그인한 계정의 진행도를 바꾼다.

import {
  MAX_UPGRADE,
  UPGRADE_STEP,
  UPGRADE_COST,
  UPGRADE_COST_BASE,
  statBonus,
  statMul,
  damageTakenMul,
  damageReductionPct,
  upgradeCost,
  upgradeCostTotal,
  upgradeTotalCost,
  upgradeGrandTotal,
  stepGain,
  bonusOf,
  totalLevels,
  clampLevel,
} from './stats.js';
import { rewardBreakdown, GOLD_PER_PCT } from './rewards.js';
import { CHALLENGES, CHALLENGE_TOTAL_GOLD, challengeById, evaluateChallenges, challengeView, pendingChallenges } from './challenges.js';
import { emptyCodex, normalizeCodex, recordRun, codexSummary, codexView, CODEX_WEAPON_IDS, CODEX_PASSIVE_IDS } from './codex.js';
import * as Storage from './storage.js';

// 곡선·비용은 stats.js가 단일 기준이다. v2.2부터 이 모듈에서 가져다 쓰던 이름을 그대로 다시 내보낸다.
export {
  MAX_UPGRADE,
  UPGRADE_STEP,
  UPGRADE_COST,
  UPGRADE_COST_BASE,
  statBonus,
  statMul,
  damageTakenMul,
  damageReductionPct,
  upgradeCost,
  upgradeCostTotal,
  upgradeTotalCost,
  upgradeGrandTotal,
  stepGain,
  bonusOf,
  totalLevels,
  GOLD_PER_PCT,
};

const ACCOUNTS_KEY = Storage.KEYS.accounts;
const SESSION_KEY = Storage.KEYS.session;
const SCHEMA = Storage.DATA_VERSION; // 4 = PHASE F (버전 이전 · 저장 health · 계정 리비전 · 내보내기/가져오기)
const RUN_ID_KEEP = 40; // 중복 정산 방지용 runId 보관 개수
const MAX_GOLD = 1_000_000_000; // 저장값 상한 — 조작·오류로 들어온 과도한 수치를 잘라 낸다
const PASSWORD_ROUNDS = 6000; // 솔트 위 반복 SHA-256 (약 80ms — 로그인 체감을 해치지 않는 선)
const SALT_HEX = 16; // 16바이트 솔트(32자 hex)

export const STAT_ORDER = ['atk', 'def', 'hp'];
export const STATS = {
  atk: { id: 'atk', name: '공격력', short: '공', color: '#ff9a5c', what: '가하는 모든 피해 증가 / 강' },
  def: { id: 'def', name: '방어력', short: '방', color: '#7fc8ff', what: '받는 피해 감소 / 강' },
  hp: { id: 'hp', name: '체력', short: '체', color: '#7dff9b', what: '최대 체력 증가 / 강' },
};

const HERO_IDS = ['amazon', 'sorceress', 'barbarian'];
const STAGE_IDS = ['forest', 'hell', 'cow'];
const DIFF_IDS = ['easy', 'normal', 'hard'];
const BOSS_IDS = ['andariel', 'duriel', 'diablo', 'mephisto', 'baal', 'cowKing'];

export const ID_RULE = /^[A-Za-z0-9가-힣_]{2,12}$/;
const clampNum = (v, a, b) => (v < a ? a : v > b ? b : v);
const n0 = (v) => Math.max(0, Math.floor(Number(v) || 0));

// ---------- SHA-256 (FIPS 180-4) — 외부 라이브러리 없이 순수 JS ----------
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const len = bytes.length;
  const blocks = Math.ceil((len + 9) / 64);
  const buf = new Uint8Array(blocks * 64);
  buf.set(bytes);
  buf[len] = 0x80;
  const bits = len * 8;
  const hi = Math.floor(bits / 0x100000000);
  const lo = bits >>> 0;
  const end = blocks * 64;
  buf[end - 8] = (hi >>> 24) & 0xff;
  buf[end - 7] = (hi >>> 16) & 0xff;
  buf[end - 6] = (hi >>> 8) & 0xff;
  buf[end - 5] = hi & 0xff;
  buf[end - 4] = (lo >>> 24) & 0xff;
  buf[end - 3] = (lo >>> 16) & 0xff;
  buf[end - 2] = (lo >>> 8) & 0xff;
  buf[end - 1] = lo & 0xff;

  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  for (let b = 0; b < blocks; b += 1) {
    const off = b * 64;
    for (let i = 0; i < 16; i += 1) {
      w[i] = (buf[off + i * 4] << 24) | (buf[off + i * 4 + 1] << 16) | (buf[off + i * 4 + 2] << 8) | buf[off + i * 4 + 3];
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0];
    let bb = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = bb;
      bb = a;
      a = (t1 + t2) >>> 0;
    }
    H = [
      (H[0] + a) >>> 0,
      (H[1] + bb) >>> 0,
      (H[2] + c) >>> 0,
      (H[3] + d) >>> 0,
      (H[4] + e) >>> 0,
      (H[5] + f) >>> 0,
      (H[6] + g) >>> 0,
      (H[7] + h) >>> 0,
    ];
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------- 저장소 ----------
const emptyUpgrades = () => Object.fromEntries(STAT_ORDER.map((k) => [k, 0]));

// 저장 키는 storage.js가 단일 기준이다. 세션은 작은 객체 하나라 별도 래퍼를 둔다.
function readSession() {
  const res = Storage.safeGet(SESSION_KEY);
  if (!res.ok || !res.raw) return null;
  const parsed = Storage.safeParse(res.raw);
  return parsed.ok && parsed.value && typeof parsed.value === 'object' ? parsed.value : null;
}

function writeSession(value) {
  return Storage.safeSet(SESSION_KEY, JSON.stringify(value)).ok;
}

/** 계정 아이디로 쓸 수 있는 키인가 — 프로토타입 오염 키와 예약 키를 막는다. */
const RESERVED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
function isSafeKey(id) {
  if (typeof id !== 'string' || !id || id.length > 64) return false;
  if (RESERVED_KEYS.has(id)) return false;
  if (id.startsWith('@')) return false; // 저장 메타(@meta) 예약
  return /^[A-Za-z0-9가-힣_.-]+$/.test(id);
}

/** 저장된 계정이 어느 스키마에서 왔는가. 스키마 필드가 없으면 v2.2~v2.8.7(PHASE C 이전) = 0. */
function schemaOf(raw) {
  const s = Math.floor(Number(raw && raw.schema) || 0);
  return s > 0 ? s : 0;
}

/** 변경 표시 — 저장할 때 리비전을 올려 다른 탭·병합 정책이 "누가 최신인지" 알 수 있게 한다. */
function touch(acc) {
  if (acc) acc.updatedAt = Date.now();
}

let accountsCache = null; // Object.create(null) — 저장소에서 온 키가 프로토타입을 건드리지 못하게
let cacheRev = 0; // 저장 메타의 리비전(마지막으로 읽거나 쓴 값)
let cacheVersion = 0; // 읽은 저장본의 스키마 버전
let migratedFrom = null; // 이번에 올린 원본 버전(없으면 null)
let futureVersion = false; // 더 새 버전이 쓴 데이터 — 덮어쓰기를 막는다
let lastSettle = null; // { at, runId } — 마지막 정산 진단용
let currentId = null;
const listeners = new Set();

// PHASE F — 강화 중복 청구 방지
const BUY_TOKEN_MS = 4000;
const recentBuys = new Map(); // token → { at, result }
let buyLock = false;

/** runId 정규화 — 저장소에 들어가는 문자열이라 길이·문자 집합을 제한한다. */
function normalizeRunId(raw) {
  const s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (!s) return '';
  return /^[A-Za-z0-9._:-]{1,64}$/.test(s) ? s : '';
}

/** 더 새 버전이 쓴 데이터는 덮어쓰지 않는다 — 쓰기 계열 함수가 같은 문구로 거절한다. */
function versionBlock() {
  if (!futureVersion) return null;
  return {
    ok: false,
    reason: 'version',
    msg: '더 새 버전이 저장한 데이터라 덮어쓰지 않았어요. 페이지를 새로고침하면 최신 버전으로 열립니다.',
  };
}

const emptyStats = () => ({
  runs: 0,
  victories: 0,
  quits: 0,
  kills: 0,
  bestKills: 0,
  bestTime: 0,
  maxEvoInRun: 0,
  threeEvoWins: 0,
  zeroUpgradeWins: 0,
  goldEarned: 0,
  bosses: {},
  byHero: Object.fromEntries(HERO_IDS.map((h) => [h, { runs: 0, victories: 0 }])),
  byDiff: Object.fromEntries(DIFF_IDS.map((d) => [d, { runs: 0, victories: 0 }])),
  byStage: Object.fromEntries(STAGE_IDS.map((s) => [s, { runs: 0, victories: 0 }])),
});

function normalizeStats(raw) {
  const out = emptyStats();
  const r = raw && typeof raw === 'object' ? raw : {};
  for (const k of ['runs', 'victories', 'quits', 'kills', 'bestKills', 'bestTime', 'maxEvoInRun', 'threeEvoWins', 'zeroUpgradeWins', 'goldEarned']) {
    out[k] = n0(r[k]);
  }
  if (r.bosses && typeof r.bosses === 'object') {
    for (const b of BOSS_IDS) if (r.bosses[b]) out.bosses[b] = n0(r.bosses[b]) || 1;
  }
  for (const group of ['byHero', 'byDiff', 'byStage']) {
    const src = r[group] && typeof r[group] === 'object' ? r[group] : {};
    for (const key of Object.keys(out[group])) {
      const v = src[key] || {};
      out[group][key] = { runs: n0(v.runs), victories: n0(v.victories) };
    }
  }
  return out;
}

/** 저장된 계정 → 정규화된 계정. v2.2 포맷(강화·금전·기록)은 그대로 흡수한다. */
function normalize(acc, report = null) {
  const issue = (what) => {
    if (report && Array.isArray(report.issues)) report.issues.push(what);
  };
  const up = emptyUpgrades();
  const raw = acc && typeof acc.upgrades === 'object' && acc.upgrades ? acc.upgrades : {};
  for (const k of STAT_ORDER) {
    const n = Math.floor(Number(raw[k]) || 0);
    const level = clampLevel(Number.isFinite(n) ? n : 0);
    if (!Number.isFinite(n) || n !== level) issue(`upgrades.${k}`);
    up[k] = level;
  }
  const rawGold = Number(acc && acc.gold);
  const gold = Math.floor(Number.isFinite(rawGold) ? rawGold : 0);
  if (!Number.isFinite(rawGold) || gold < 0 || gold > MAX_GOLD) issue('gold');
  // 스테이지/난이도별 기록
  const records = {};
  const rawRec = acc && typeof acc.records === 'object' && acc.records ? acc.records : {};
  for (const [stageId, byDiff] of Object.entries(rawRec)) {
    if (!byDiff || typeof byDiff !== 'object') continue;
    const out = {};
    for (const [diffId, r] of Object.entries(byDiff)) {
      if (!r || typeof r !== 'object') continue;
      out[diffId] = {
        bestPct: clampNum(Math.floor(Number(r.bestPct) || 0), 0, 100),
        bestTime: Math.max(0, Math.floor(Number(r.bestTime) || 0)),
        bestKills: Math.max(0, Math.floor(Number(r.bestKills) || 0)),
        bestLevel: Math.max(0, Math.floor(Number(r.bestLevel) || 0)),
        runs: Math.max(0, Math.floor(Number(r.runs) || 0)),
        victories: Math.max(0, Math.floor(Number(r.victories) || 0)),
        cleared: r.cleared === true,
        clearedAt: Number(r.clearedAt) || 0,
        updatedAt: Number(r.updatedAt) || 0,
      };
      const pctRaw = Number(r.bestPct);
      if (!Number.isFinite(pctRaw) || pctRaw < 0 || pctRaw > 100) issue(`records.${stageId}.${diffId}.bestPct`);
      if (Number(r.bestTime) < 0 || Number(r.runs) < 0 || Number(r.victories) < 0) issue(`records.${stageId}.${diffId}`);
    }
    if (Object.keys(out).length) records[stageId] = out;
  }

  // 누적 통계 — v2.2 계정에는 없으므로 기록에서 복원한다(이미 깬 전장·난이도가 소급 적용된다)
  const hasStats = !!(acc && acc.stats && typeof acc.stats === 'object');
  const stats = normalizeStats(acc && acc.stats);
  if (!hasStats) {
    let runs = 0;
    let victories = 0;
    for (const [stageId, byDiff] of Object.entries(records)) {
      for (const [diffId, r] of Object.entries(byDiff)) {
        runs += r.runs;
        victories += r.victories;
        if (stats.byStage[stageId]) stats.byStage[stageId].runs += r.runs;
        if (stats.byDiff[diffId]) stats.byDiff[diffId].runs += r.runs;
        if (r.cleared) {
          if (stats.byStage[stageId]) stats.byStage[stageId].victories += Math.max(1, r.victories);
          if (stats.byDiff[diffId]) stats.byDiff[diffId].victories += Math.max(1, r.victories);
        }
      }
    }
    stats.runs = Math.max(stats.runs, runs);
    stats.victories = Math.max(stats.victories, victories);
  }

  const challenges = {};
  const rawCh = acc && acc.challenges && typeof acc.challenges === 'object' ? acc.challenges : {};
  for (const c of CHALLENGES) {
    const s = rawCh[c.id];
    if (!s || typeof s !== 'object') continue;
    // 진행도("347 / 500")도 함께 저장한다 — 미달성 항목도 다음 판 표시에 쓴다
    const prog =
      s.progress && typeof s.progress === 'object'
        ? { cur: n0(s.progress.cur), goal: Math.max(1, n0(s.progress.goal) || 1) }
        : null;
    if (!s.done) {
      if (prog) challenges[c.id] = { done: false, doneAt: 0, claimed: false, claimedAt: 0, progress: prog };
      continue;
    }
    challenges[c.id] = { done: true, doneAt: n0(s.doneAt), claimed: !!s.claimed, claimedAt: n0(s.claimedAt), progress: prog || { cur: 1, goal: 1 } };
  }

  const runIds = Array.isArray(acc && acc.runIds)
    ? [...new Set(acc.runIds.filter((x) => typeof x === 'string' && x && x.length <= 64))].slice(-RUN_ID_KEEP)
    : [];
  if (Array.isArray(acc && acc.runIds) && acc.runIds.length !== runIds.length) issue('runIds');

  const fromSchema = schemaOf(acc);
  const migratedFromStored = Number.isFinite(Number(acc && acc.migratedFrom)) ? Math.floor(Number(acc.migratedFrom)) : null;
  const migratedFromValue = migratedFromStored !== null ? migratedFromStored : fromSchema < SCHEMA ? fromSchema : null;

  return {
    id: String(acc && acc.id ? acc.id : ''),
    hash: String((acc && acc.hash) || ''),
    salt: String((acc && acc.salt) || ''),
    hashV: Math.max(1, Math.floor(Number(acc && acc.hashV) || 1)),
    hashRounds: Math.max(1, Math.floor(Number(acc && acc.hashRounds) || 1)),
    gold: gold > 0 ? Math.min(gold, MAX_GOLD) : 0,
    upgrades: up,
    runs: Math.max(0, Math.floor(Number(acc && acc.runs) || 0)),
    records,
    stats,
    challenges,
    codex: normalizeCodex(acc && acc.codex),
    runIds,
    schema: SCHEMA,
    rev: Math.max(0, Math.floor(Number(acc && acc.rev) || 0)),
    revAt: Math.max(0, Number(acc && acc.revAt) || 0),
    migratedFrom: migratedFromValue,
    migratedAt: migratedFromValue !== null ? Number((acc && acc.migratedAt) || 0) || null : null,
    createdAt: Number(acc && acc.createdAt) || Date.now(),
    updatedAt: Number(acc && acc.updatedAt) || Date.now(),
  };
}

/**
 * 저장소 → 계정 캐시. 손상·구버전·미래버전 저장을 모두 여기서 흡수한다.
 * 원본은 지우지 않는다 — 손상 원본·직전 정상본은 storage.js가 다른 키에 보관한다.
 */
function loadAccounts() {
  if (accountsCache) return accountsCache;
  const cache = Object.create(null);
  accountsCache = cache;
  cacheRev = 0;
  cacheVersion = 0;
  migratedFrom = null;
  futureVersion = false;

  const res = Storage.safeGet(ACCOUNTS_KEY);
  let payload = null;
  if (res.ok && res.raw) {
    const parsed = Storage.safeParse(res.raw);
    if (parsed.ok && parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value)) {
      payload = parsed.value;
    } else {
      // JSON이 깨졌다: 원본 보존 → 직전 정상 스냅샷으로 폴백 → 그것도 없으면 빈 계정으로 시작
      Storage.preserveCorrupt(res.raw);
      const snap = Storage.readSnapshot();
      if (snap) {
        const again = Storage.safeParse(snap.raw);
        if (again.ok && again.value && typeof again.value === 'object' && !Array.isArray(again.value)) {
          payload = again.value;
          Storage.recordRecovery('backup-restore', { bytes: snap.raw.length, snapshotAt: snap.at });
        }
      }
      if (!payload) {
        payload = {};
        Storage.recordRecovery('corrupt-reset', { bytes: res.raw.length });
      }
    }
  }

  const meta = payload && payload[Storage.META_KEY] && typeof payload[Storage.META_KEY] === 'object' ? payload[Storage.META_KEY] : null;
  if (meta) {
    cacheRev = Math.max(0, Math.floor(Number(meta.rev) || 0));
    cacheVersion = Math.max(0, Math.floor(Number(meta.version) || 0));
    if (cacheVersion > SCHEMA) {
      futureVersion = true;
      Storage.recordRecovery('future-version', { from: cacheVersion });
    } else if (cacheVersion > 0 && cacheVersion < SCHEMA) {
      migratedFrom = cacheVersion;
    }
  }

  let migrated = 0;
  let repaired = 0;
  const report = { issues: [] };
  for (const [id, rawAcc] of Object.entries(payload || {})) {
    if (id === Storage.META_KEY) continue;
    if (!isSafeKey(id)) continue;
    if (!rawAcc || typeof rawAcc !== 'object' || Array.isArray(rawAcc)) continue;
    if (schemaOf(rawAcc) < SCHEMA) migrated += 1;
    report.issues.length = 0;
    cache[id] = normalize({ ...rawAcc, id }, report);
    if (report.issues.length) repaired += 1;
  }
  if (!meta && Object.keys(cache).length) migratedFrom = 0;

  if (migrated) Storage.recordRecovery('migrated', { from: migratedFrom === null ? 0 : migratedFrom, to: SCHEMA, accounts: migrated });
  if (repaired) Storage.recordRecovery('out-of-range', { accounts: repaired });
  return cache;
}

/** 저장 공간이 가득 찼을 때 — 다시 만들 수 있는 것부터 줄인다(계정 진행도는 건드리지 않는다). */
function compactForQuota() {
  let changed = false;
  if (Storage.peekRaw(Storage.KEYS.prev)) {
    if (Storage.safeRemove(Storage.KEYS.prev)) changed = true;
  }
  if (Storage.peekRaw(Storage.KEYS.corrupt)) {
    if (Storage.safeRemove(Storage.KEYS.corrupt)) changed = true;
  }
  for (const acc of Object.values(accountsCache || {})) {
    if (Array.isArray(acc.runIds) && acc.runIds.length > 8) {
      acc.runIds = acc.runIds.slice(-8);
      changed = true;
    }
  }
  return changed;
}

/**
 * 저장. 성공하면 저장 리비전을 올리고 직전 정상본을 백업한다.
 * 실패하면 false — 호출한 쪽이 메모리 변경을 되돌린다(보이지만 저장되지 않은 보상 방지).
 */
function persist(opts = {}) {
  if (!accountsCache) loadAccounts();
  if (futureVersion && !opts.force) {
    Storage.recordRecovery('future-version', { from: cacheVersion });
    return false;
  }
  const prevRaw = Storage.peekRaw(ACCOUNTS_KEY);
  const rev = cacheRev + 1;
  const wasMigrated = migratedFrom !== null;
  if (wasMigrated) {
    const now = Date.now();
    for (const acc of Object.values(accountsCache)) {
      if (acc.migratedFrom !== null && acc.migratedFrom !== undefined && !acc.migratedAt) acc.migratedAt = now;
    }
  }
  const build = () => {
    // 이번 쓰기에서 바뀐 계정만 리비전을 올린다(다른 탭 병합의 기준).
    for (const acc of Object.values(accountsCache)) {
      const at = Number(acc.updatedAt) || 0;
      if (at > (Number(acc.revAt) || 0)) {
        acc.rev = ((Math.floor(Number(acc.rev) || 0) + 1) >>> 0);
        acc.revAt = at;
      }
    }
    const payload = Object.create(null);
    payload[Storage.META_KEY] = { version: SCHEMA, rev, savedAt: Date.now(), app: 'dark-survivors' };
    for (const id of Object.keys(accountsCache)) payload[id] = accountsCache[id];
    return JSON.stringify(payload);
  };
  let text = build();
  let res = Storage.safeSet(ACCOUNTS_KEY, text);
  let compacted = false;
  if (!res.ok && compactForQuota()) {
    text = build();
    res = Storage.safeSet(ACCOUNTS_KEY, text);
    compacted = res.ok;
  }
  if (!res.ok) return false;
  cacheRev = rev;
  cacheVersion = SCHEMA;
  if (compacted) Storage.recordWriteRecovered();
  if (prevRaw && prevRaw !== text) Storage.snapshotRaw(prevRaw, { force: wasMigrated || !!opts.force });
  if (wasMigrated) migratedFrom = null;
  return true;
}

/** 저장 실패·충돌 뒤 메모리를 디스크 기준으로 되돌린다. */
function discardMemory() {
  accountsCache = null;
  cacheRev = 0;
  cacheVersion = 0;
  loadAccounts();
  if (currentId && !accountsCache[currentId]) currentId = null;
  return accountsCache;
}

/** 다른 탭이 더 새 리비전을 저장했는가 — 쓰기 직전에 호출한다. */
function refreshFromDisk() {
  if (!accountsCache) {
    loadAccounts();
    return false;
  }
  const res = Storage.safeGet(ACCOUNTS_KEY);
  if (!res.ok || !res.raw) return false;
  const parsed = Storage.safeParse(res.raw);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return false;
  const meta = parsed.value[Storage.META_KEY];
  const diskRev = meta && typeof meta === 'object' ? Math.max(0, Math.floor(Number(meta.rev) || 0)) : 0;
  if (diskRev <= cacheRev) return false;
  mergeFromDisk(parsed.value, diskRev);
  Storage.recordSync();
  emit();
  return true;
}

/**
 * 다른 탭의 저장을 흡수한다. 같은 계정이 양쪽에 있으면 **계정 단위 최신 리비전**이 이긴다
 * (필드별 max를 쓰면 구매로 줄어든 금전이 되살아나므로 쓰지 않는다).
 */
function mergeFromDisk(payload, diskRev) {
  const next = Object.create(null);
  for (const [id, rawAcc] of Object.entries(payload || {})) {
    if (id === Storage.META_KEY || !isSafeKey(id)) continue;
    if (!rawAcc || typeof rawAcc !== 'object' || Array.isArray(rawAcc)) continue;
    next[id] = normalize({ ...rawAcc, id });
  }
  for (const [id, acc] of Object.entries(next)) {
    const mine = accountsCache[id];
    if (!mine) {
      accountsCache[id] = acc;
      continue;
    }
    const mineRev = Math.floor(Number(mine.rev) || 0);
    const theirRev = Math.floor(Number(acc.rev) || 0);
    if (theirRev > mineRev) accountsCache[id] = acc;
    else if (theirRev === mineRev && Number(acc.updatedAt) > Number(mine.updatedAt)) accountsCache[id] = acc;
  }
  cacheRev = Math.max(cacheRev, diskRev);
}

/** 저장 이벤트 동기화 — main.js가 부트에서 한 번 호출한다. 테스트·Node 환경에서는 무해하다. */
export function attachStorageSync() {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {};
  const onStorage = (e) => {
    const key = e && e.key;
    if (key && key !== ACCOUNTS_KEY && key !== SESSION_KEY) return;
    if (!key) return; // clear() 등 전체 삭제는 무시하지 않고 아래에서 다시 읽는다
    if (!accountsCache) loadAccounts();
    refreshFromDisk();
    if (key === SESSION_KEY) {
      const sess = readSession();
      const nextId = sess && sess.id && accountsCache[sess.id] ? String(sess.id) : null;
      if (nextId !== currentId) {
        currentId = nextId;
        emit();
      }
    } else {
      emit();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

function current() {
  if (!currentId) return null;
  return loadAccounts()[currentId] || null;
}

function emit() {
  const s = state();
  for (const fn of listeners) {
    try {
      fn(s);
    } catch (e) {
      /* 화면 갱신 실패가 게임을 멈추지 않게 한다 */
    }
  }
}

function setSession(id) {
  currentId = id && loadAccounts()[id] ? id : null;
  if (currentId) writeSession({ id: currentId });
  else Storage.safeRemove(SESSION_KEY);
  emit();
}

// ---------- 공개 API ----------
export function state() {
  const acc = current();
  const up = acc ? acc.upgrades : emptyUpgrades();
  const view = acc ? challengeView(acc) : [];
  return {
    loggedIn: !!acc,
    id: acc ? acc.id : null,
    gold: acc ? acc.gold : 0,
    runs: acc ? acc.runs : 0,
    upgrades: { ...up },
    bonus: bonusOf(up),
    records: acc ? JSON.parse(JSON.stringify(acc.records)) : {},
    stats: acc ? JSON.parse(JSON.stringify(acc.stats)) : emptyStats(),
    cost: upgradeCost(up.atk),
    // 다음 1강 비용은 항목마다 다르다
    nextCost: { atk: upgradeCost(up.atk), def: upgradeCost(up.def), hp: upgradeCost(up.hp) },
    totalLevels: totalLevels(up),
    totalMaxLevels: MAX_UPGRADE * STAT_ORDER.length,
    upgradeTotalCost: upgradeTotalCost(MAX_UPGRADE),
    upgradeGrandTotal: upgradeGrandTotal(MAX_UPGRADE),
    maxLevel: MAX_UPGRADE,
    challenges: {
      total: CHALLENGES.length,
      done: view.filter((c) => c.done).length,
      claimed: view.filter((c) => c.claimed).length,
      pending: view.filter((c) => c.done && !c.claimed).length,
      pendingGold: view.filter((c) => c.done && !c.claimed).reduce((s, c) => s + c.gold, 0),
      totalGold: CHALLENGE_TOTAL_GOLD,
    },
    codex: acc ? codexSummary(acc.codex) : codexSummary(emptyCodex()),
    // PHASE F — 저장 상태(복구·실패·버전)를 화면이 함께 본다
    storage: storageView(),
  };
}

/** 화면·검증용 저장 상태. 복구/실패가 있으면 status가 'warn'/'error'가 된다. */
function storageView() {
  const h = Storage.health();
  return {
    version: SCHEMA,
    rev: cacheRev,
    status: h.status,
    kind: h.kind,
    notice: h.notice,
    guide: h.guide,
    quota: h.quotaHits > 0,
    failures: h.failures,
    conflicts: h.conflicts,
    syncs: h.syncs,
    recoveries: h.recoveries,
    backupAt: h.lastBackupAt,
    futureVersion,
    migratedFrom: (current() && current().migratedFrom) ?? null,
  };
}

/** 저장 상태 단독 조회(내보내기 화면·검증용) */
export function storageHealth() {
  return { ...storageView(), guide: Storage.health().guide, lastError: Storage.health().lastError, at: Storage.health().at };
}

export function subscribeHealth(fn) {
  return Storage.subscribeHealth(fn);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function init() {
  const sess = readSession();
  const accounts = loadAccounts();
  if (sess && sess.id && accounts[String(sess.id)]) currentId = String(sess.id);
  else currentId = null;
  // 구버전 저장본을 올렸다면 원본을 백업하고 새 형식으로 한 번 저장한다(원본 보존은 storage.js가 한다).
  if (migratedFrom !== null && Object.keys(accounts).length) {
    const from = migratedFrom;
    if (persist({ force: false })) Storage.recordRecovery('migrated-saved', { from, to: SCHEMA });
  }
  return state();
}

function validate(id, pw) {
  const uid = String(id || '').trim();
  if (!ID_RULE.test(uid)) return { ok: false, msg: '아이디는 한글·영문·숫자 2~12자로 입력해 주세요.' };
  if (!isSafeKey(uid)) return { ok: false, msg: '아이디에 쓸 수 없는 문자가 있어요.' };
  if (String(pw || '').length < 4) return { ok: false, msg: '비밀번호는 4자 이상이어야 해요.' };
  return { ok: true, id: uid, pw: String(pw) };
}

// ---------- 비밀번호 (솔트 + 반복 SHA-256) ----------
// 한계: 클라이언트 저장이라 서버 인증이 아니다. 반복 해시는 저장 파일을 얻은 사람의 무차별 대입을 늦출 뿐,
//       브라우저 저장소를 직접 고치는 것 자체를 막지는 못한다(치트 방지 아님).
const HEX64 = /^[0-9a-f]{64}$/;

function randomSalt() {
  const bytes = new Uint8Array(SALT_HEX);
  const c = typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function' ? crypto : null;
  if (c) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** salt + 반복 SHA-256. 환경이 같으면 항상 같은 값이나온다(검증·테스트 가능). */
export function derivePasswordHash(pw, salt, rounds = PASSWORD_ROUNDS) {
  let h = sha256Hex(`${salt}$${String(pw)}`);
  for (let i = 1; i < rounds; i += 1) h = sha256Hex(h);
  return h;
}

function passwordRecord(pw, salt = randomSalt(), rounds = PASSWORD_ROUNDS) {
  return { hash: derivePasswordHash(pw, salt, rounds), salt, hashV: 2, hashRounds: rounds };
}

/** 길이까지 비교 시간이 일정하도록 — 문자열 비교의 조기 종료를 피한다(로컬 완화책). */
function safeEqual(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

function verifyPassword(acc, pw) {
  const stored = String((acc && acc.hash) || '');
  if (!stored) return false;
  if (acc.hashV === 2 && acc.salt && HEX64.test(stored)) {
    const rounds = Math.max(1, Math.floor(Number(acc.hashRounds) || PASSWORD_ROUNDS));
    return safeEqual(stored, derivePasswordHash(String(pw), String(acc.salt), rounds));
  }
  // v2.2~v2.10.0 저장본: 솔트 없는 단일 SHA-256 — 로그인에 성공하면 signIn이 새 형식으로 올린다.
  return safeEqual(stored, sha256Hex(`dsv22$${String(pw)}`));
}

export function signUp(id, pw) {
  const v = validate(id, pw);
  if (!v.ok) return { ok: false, msg: v.msg };
  loadAccounts();
  refreshFromDisk();
  const accounts = loadAccounts();
  if (accounts[v.id]) return { ok: false, msg: '이미 있는 아이디예요. 로그인해 주세요.' };
  const blocked = versionBlock();
  if (blocked) return blocked;
  const created = normalize({
    id: v.id,
    ...passwordRecord(v.pw),
    gold: 0,
    upgrades: emptyUpgrades(),
    runs: 0,
    records: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  accounts[v.id] = created;
  if (!persist()) {
    delete accounts[v.id];
    return { ok: false, reason: 'storage', msg: '이 브라우저에는 저장할 수 없어요. 저장 공간을 확인해 주세요.' };
  }
  setSession(v.id);
  return { ok: true, id: v.id, msg: `${v.id} 계정을 만들었어요.` };
}

export function signIn(id, pw) {
  const v = validate(id, pw);
  if (!v.ok) return { ok: false, msg: v.msg };
  loadAccounts();
  refreshFromDisk();
  const accounts = loadAccounts();
  const acc = accounts[v.id];
  if (!acc) return { ok: false, msg: '없는 아이디예요. 회원가입부터 해 주세요.' };
  if (!verifyPassword(acc, v.pw)) return { ok: false, msg: '비밀번호가 맞지 않아요.' };
  // 구 해시(솔트 없음) → 새 형식으로 승격. 저장에 실패해도 로그인 자체는 유지한다.
  if (acc.hashV !== 2 || !acc.salt) {
    Object.assign(acc, passwordRecord(v.pw));
    touch(acc);
    if (!persist()) discardMemory();
  }
  setSession(v.id);
  return { ok: true, id: v.id, msg: `${v.id}님, 어서 오세요.` };
}

export function signOut() {
  setSession(null);
  return { ok: true };
}

export function isLoggedIn() {
  return !!current();
}

export function gold() {
  const acc = current();
  return acc ? acc.gold : 0;
}

export function upgrades() {
  const acc = current();
  return acc ? { ...acc.upgrades } : emptyUpgrades();
}

export function upgradeLevel(type) {
  const acc = current();
  return acc ? acc.upgrades[type] || 0 : 0;
}

/**
 * 영구 강화 구매 — 비용은 stats.js 곡선(단계마다 오른다).
 * count강을 한 번에 살 수 있는 금전이 있을 때만 산다(부분 구매로 금전이 새지 않게).
 *
 * PHASE F — 중복 청구 방지
 *  · opts.token: 같은 토큰으로 4초 안에 다시 부르면 저장된 결과를 그대로 돌려준다(이중 클릭·이벤트 중복).
 *  · buyLock: 처리 중 재진입을 막는다(싱크 이벤트가 두 번 들어와도 두 번 차감하지 않는다).
 *  · 저장에 실패하면 금전·단계를 되돌리고 reason:'storage'를 돌려준다.
 */
export function buyUpgrade(type, count = 1, opts = {}) {
  if (!STAT_ORDER.includes(type)) return { ok: false, reason: 'type', msg: '없는 강화 항목이에요.' };
  const token = typeof opts.token === 'string' && opts.token ? opts.token.slice(0, 64) : '';
  if (token) {
    const hit = recentBuys.get(token);
    if (hit && Date.now() - hit.at < BUY_TOKEN_MS) return { ...hit.result, duplicate: true };
  }
  if (buyLock) return { ok: false, reason: 'busy', msg: '강화 처리 중이에요. 잠시만 기다려 주세요.' };
  buyLock = true;
  let result;
  try {
    result = doBuy(type, count);
  } finally {
    buyLock = false;
  }
  if (token && result) {
    recentBuys.set(token, { at: Date.now(), result });
    if (recentBuys.size > 32) {
      const oldest = [...recentBuys.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) recentBuys.delete(oldest[0]);
    }
  }
  return result;
}

function doBuy(type, count) {
  loadAccounts();
  refreshFromDisk();
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인하면 영구 강화를 할 수 있어요.' };
  const blocked = versionBlock();
  if (blocked) return { ...blocked, level: acc.upgrades[type] || 0, gold: acc.gold };
  const rawWant = Math.floor(Number(count));
  const want = Number.isFinite(rawWant) && rawWant > 0 ? rawWant : 1;
  const lv = acc.upgrades[type] || 0;
  if (lv >= MAX_UPGRADE) return { ok: false, reason: 'max', msg: `이미 ${MAX_UPGRADE}강(MAX)이에요.`, level: lv, gold: acc.gold };
  const room = MAX_UPGRADE - lv;
  const n = Math.min(want, room);
  const cost = upgradeCostTotal(lv, n);
  if (acc.gold < cost) {
    return {
      ok: false,
      reason: 'gold',
      msg: `금전이 ${(cost - acc.gold).toLocaleString('ko-KR')} 부족해요. (${n}강 ${cost.toLocaleString('ko-KR')}금전 필요)`,
      level: lv,
      gold: acc.gold,
      cost,
    };
  }
  acc.gold -= cost;
  acc.upgrades[type] = lv + n;
  touch(acc);
  if (!persist()) {
    // 저장에 실패했으면 화면에만 적용된 상태를 남기지 않는다 — 디스크 기준으로 되돌린다.
    discardMemory();
    return { ok: false, reason: 'storage', msg: '저장하지 못해 강화를 적용하지 않았어요. 잠시 뒤 다시 시도해 주세요.', level: lv, gold: acc.gold + cost };
  }
  emit();
  const reachedMax = acc.upgrades[type] >= MAX_UPGRADE;
  return {
    ok: true,
    type,
    added: n,
    level: acc.upgrades[type],
    gold: acc.gold,
    spent: cost,
    reachedMax,
    nextCost: upgradeCost(acc.upgrades[type]),
    msg: reachedMax
      ? `${STATS[type].name} ${MAX_UPGRADE}강 MAX 달성!`
      : `${STATS[type].name} +${n}강 (Lv.${acc.upgrades[type]}) — ${cost}금전 사용`,
  };
}

/** 스테이지·난이도별 최고 기록 */
export function recordFor(stageId, difficultyId) {
  const acc = current();
  if (!acc) return null;
  const r = acc.records[stageId] && acc.records[stageId][difficultyId];
  return r ? { ...r } : null;
}

/** 전체 스테이지에서 가장 좋은 기록 (홈 표시용) */
export function bestOverall() {
  const acc = current();
  if (!acc) return null;
  let best = null;
  for (const byDiff of Object.values(acc.records)) {
    for (const r of Object.values(byDiff)) {
      if (!best || r.bestPct > best.bestPct || (r.bestPct === best.bestPct && r.bestKills > best.bestKills)) best = r;
    }
  }
  return best ? { ...best } : null;
}

/**
 * 한 판 정산 — 보상 내역 계산 + 계정 기록·통계·도감·도전과제 갱신.
 * 어느 경로(승리·패배·중도 나가기)든 이 함수 하나로 정산하며, 같은 runId로는 두 번 지급하지 않는다.
 */
export function settleRun(input = {}) {
  const clamped = clampNum(Math.floor(Number(input.pct) || 0), 0, 100);
  const sid = String(input.stage || 'forest');
  const did = String(input.difficulty || 'easy');
  loadAccounts();
  const refreshed = refreshFromDisk(); // 다른 탭이 먼저 저장했으면 그 위에 얹는다
  let acc = current();
  if (!acc) return { ok: false, reason: 'login', pct: clamped, gold: 0, totalGold: 0, lines: [] };
  // 이 판을 시작한 계정과 지금 로그인한 계정이 다르면(다른 탭에서 계정 전환) 보상을 주지 않는다.
  if (input.accountId !== undefined && input.accountId !== null && String(input.accountId) !== acc.id) {
    return { ok: false, reason: 'account-changed', pct: clamped, gold: 0, totalGold: acc.gold, lines: [] };
  }
  const blocked = versionBlock();
  if (blocked) return { ...blocked, pct: clamped, gold: 0, totalGold: acc.gold, lines: [] };

  const runId = normalizeRunId(input.runId);
  if (runId && acc.runIds.includes(runId)) {
    return { ok: false, reason: 'duplicate', runId, pct: clamped, gold: 0, totalGold: acc.gold, lines: [] };
  }

  const victory = !!input.victory;
  const quit = !!input.quit;
  const kills = Math.max(0, Math.min(10_000_000, Math.floor(Number(input.kills) || 0)));
  const level = Math.max(0, Math.min(10_000, Math.floor(Number(input.level) || 0)));
  const timeSec = Math.max(0, Math.min(86_400, Math.floor(Number(input.time) || 0)));
  const hero = HERO_IDS.includes(String(input.hero)) ? String(input.hero) : null;

  // runId가 없는 호출(구 API·검증·직접 호출)은 중복 판정을 하지 않는다.
  // 게임은 한 판마다 runId를 만들어 넘기므로(game.runInfo), 실제 중복 정산은 아래 runId 검사가 막는다.

  const byDiff = acc.records[sid] || (acc.records[sid] = {});
  const rec =
    byDiff[did] ||
    (byDiff[did] = { bestPct: 0, bestTime: 0, bestKills: 0, bestLevel: 0, runs: 0, victories: 0, cleared: false, clearedAt: 0, updatedAt: 0 });
  const prevBest = rec.bestPct || 0;
  const firstClear = victory && !rec.cleared;

  const reward = rewardBreakdown({ pct: clamped, victory, quit, difficulty: did, stage: sid, firstClear });

  // ---- 기록 ----
  rec.runs += 1;
  rec.bestPct = Math.max(prevBest, clamped);
  rec.bestTime = Math.max(rec.bestTime || 0, timeSec);
  rec.bestKills = Math.max(rec.bestKills || 0, kills);
  rec.bestLevel = Math.max(rec.bestLevel || 0, level);
  if (victory) {
    rec.victories += 1;
    rec.cleared = true;
    rec.clearedAt = Date.now();
  }
  rec.updatedAt = Date.now();

  // ---- 누적 통계 ----
  const st = acc.stats;
  st.runs += 1;
  if (victory) st.victories += 1;
  if (quit) st.quits += 1;
  st.kills += kills;
  st.bestKills = Math.max(st.bestKills, kills);
  st.bestTime = Math.max(st.bestTime, timeSec);
  if (st.byDiff[did]) {
    st.byDiff[did].runs += 1;
    if (victory) st.byDiff[did].victories += 1;
  }
  if (st.byStage[sid]) {
    st.byStage[sid].runs += 1;
    if (victory) st.byStage[sid].victories += 1;
  }
  if (hero && st.byHero[hero]) {
    st.byHero[hero].runs += 1;
    if (victory) st.byHero[hero].victories += 1;
  }
  const weapons = Array.isArray(input.weapons) ? input.weapons : [];
  const evoCount = weapons.filter((w) => w && w.evo).length;
  st.maxEvoInRun = Math.max(st.maxEvoInRun, evoCount);
  if (victory && evoCount >= 3) st.threeEvoWins += 1;
  const perm = input.perm || acc.upgrades;
  if (victory && totalLevels(perm) === 0) st.zeroUpgradeWins += 1;
  const bosses = Array.isArray(input.bosses) ? input.bosses : [];
  for (const b of bosses) if (BOSS_IDS.includes(String(b))) st.bosses[String(b)] = (st.bosses[String(b)] || 0) + 1;

  // ---- 도감 ----
  const codexNews = recordRun(acc.codex, { weapons, passives: input.passives || {} });

  // ---- 금전 ----
  acc.gold += reward.gold;
  acc.runs += 1;
  st.goldEarned += reward.gold;
  touch(acc);
  if (runId) {
    acc.runIds.push(runId);
    if (acc.runIds.length > RUN_ID_KEEP) acc.runIds.splice(0, acc.runIds.length - RUN_ID_KEEP);
  }

  // ---- 도전과제 (달성만 기록, 보상은 수령) ----
  const newChallenges = evaluateChallenges(acc);
  const pendingGold = pendingChallenges(acc).reduce((s, c) => s + c.gold, 0);

  if (!persist()) {
    // 저장 실패 — 화면에만 남는 보상을 만들지 않는다. 디스크 기준으로 되돌리고 실패를 알린다.
    discardMemory();
    acc = current();
    return {
      ok: false,
      reason: 'storage',
      pct: clamped,
      gold: 0,
      totalGold: acc ? acc.gold : 0,
      lines: [],
      msg: '저장하지 못해 이 판의 보상을 남기지 못했어요. 저장 공간을 확인해 주세요.',
    };
  }
  lastSettle = { at: Date.now(), runId };
  emit();

  return {
    ok: true,
    runId,
    pct: clamped,
    victory,
    quit,
    stage: sid,
    difficulty: did,
    hero,
    gold: reward.gold,
    totalGold: acc.gold,
    lines: reward.lines,
    base: reward.base,
    boss: reward.boss,
    difficultyBonus: reward.difficultyBonus,
    stageBonus: reward.stageBonus,
    firstClearGold: reward.firstClear,
    multiplier: reward.multiplier,
    difficultyMul: reward.difficultyMul,
    stageMul: reward.stageMul,
    best: rec.bestPct,
    isBest: clamped > prevBest,
    cleared: !!rec.cleared,
    firstClear,
    challenges: newChallenges,
    challengeGold: newChallenges.reduce((s, c) => s + c.gold, 0),
    challengePendingGold: pendingGold,
    codexNews,
    synced: refreshed,
    stats: { runs: st.runs, victories: st.victories, bestKills: st.bestKills, maxEvoInRun: st.maxEvoInRun },
  };
}

// ---------- 도전과제 ----------
export function challenges() {
  const acc = current();
  return challengeView(acc || { challenges: {} });
}

/** 도전과제 보상 수령 — 달성했고 아직 받지 않은 것만. 두 번 받을 수 없다. */
export function claimChallenge(id) {
  loadAccounts();
  refreshFromDisk();
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인한 계정에만 보상을 받을 수 있어요.' };
  const ch = challengeById(String(id));
  if (!ch) return { ok: false, reason: 'unknown', msg: '없는 도전과제예요.' };
  const st = acc.challenges[ch.id];
  if (!st || !st.done) return { ok: false, reason: 'locked', msg: '아직 달성하지 못했어요.' };
  if (st.claimed) return { ok: false, reason: 'claimed', msg: '이미 보상을 받았어요.' };
  const blocked = versionBlock();
  if (blocked) return blocked;
  st.claimed = true;
  st.claimedAt = Date.now();
  acc.gold += ch.gold;
  touch(acc);
  if (!persist()) {
    discardMemory();
    return { ok: false, reason: 'storage', msg: '저장하지 못해 보상을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
  }
  emit();
  return { ok: true, id: ch.id, name: ch.name, gold: ch.gold, claimed: true, totalGold: acc.gold, msg: `${ch.name} 보상 ${ch.gold}금전을 받았어요.` };
}

/** 수령 대기 중인 도전과제 보상을 모두 받는다 */
export function claimAllChallenges() {
  loadAccounts();
  refreshFromDisk();
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인한 계정에만 보상을 받을 수 있어요.', gold: 0, count: 0 };
  const pending = pendingChallenges(acc);
  if (!pending.length) return { ok: false, reason: 'none', msg: '받을 보상이 없어요.', gold: 0, count: 0 };
  const blocked = versionBlock();
  if (blocked) return { ...blocked, gold: 0, count: 0 };
  let gain = 0;
  for (const c of pending) {
    acc.challenges[c.id].claimed = true;
    acc.challenges[c.id].claimedAt = Date.now();
    gain += c.gold;
  }
  acc.gold += gain;
  touch(acc);
  if (!persist()) {
    discardMemory();
    return { ok: false, reason: 'storage', msg: '저장하지 못해 보상을 받지 못했어요.', gold: 0, count: 0 };
  }
  emit();
  return { ok: true, gold: gain, count: pending.length, totalGold: acc.gold, msg: `도전과제 ${pending.length}개 보상 ${gain}금전을 받았어요.` };
}

// ---------- 내보내기 / 가져오기 ----------
// 내보내기에는 진행도만 담고 **비밀번호 해시·솔트는 담지 않는다**. 가져오기는 로그인한 계정의
// 신원(아이디·비밀번호)을 그대로 두고 진행도만 바꾼다. 검증에 실패하면 기존 데이터를 건드리지 않는다.
const EXPORT_FIELDS = ['id', 'gold', 'upgrades', 'runs', 'records', 'stats', 'challenges', 'codex', 'runIds', 'schema', 'createdAt', 'updatedAt'];
const STAT_NUMERIC = [
  'runs', 'victories', 'quits', 'kills', 'bestKills', 'bestTime', 'maxEvoInRun', 'threeEvoWins', 'zeroUpgradeWins', 'goldEarned',
];
const MAX_COUNT = 1_000_000_000;
const MAX_TIME = 1_000_000;
const RECORD_FIELDS = ['bestPct', 'bestTime', 'bestKills', 'bestLevel', 'runs', 'victories', 'cleared', 'clearedAt', 'updatedAt'];

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function validateImportedAccount(data, version) {
  const errors = [];
  const push = (path, msg) => {
    if (errors.length < 24) errors.push({ path, msg });
  };
  if (!isPlainObject(data)) {
    push('data', '진행도가 객체가 아닙니다.');
    return errors;
  }
  for (const k of Object.keys(data)) if (!EXPORT_FIELDS.includes(k)) push(k, '알 수 없는 항목입니다.');
  if (typeof data.id !== 'string' || !ID_RULE.test(data.id)) push('id', '아이디 형식이 아닙니다.');
  if (!isInt(data.gold, 0, MAX_GOLD)) push('gold', `금전은 0~${MAX_GOLD} 정수여야 합니다.`);
  if (!isInt(data.runs, 0, MAX_COUNT)) push('runs', '판 수가 범위를 벗어났습니다.');
  if (data.schema !== undefined && !isInt(data.schema, 1, Storage.DATA_VERSION)) push('schema', '스키마 버전이 범위를 벗어났습니다.');
  for (const k of ['createdAt', 'updatedAt']) if (data[k] !== undefined && !isInt(data[k], 0, 8_640_000_000_000_000)) push(k, '시각 값이 올바르지 않습니다.');

  // 강화
  if (!isPlainObject(data.upgrades)) push('upgrades', '강화 정보가 없습니다.');
  else {
    for (const k of Object.keys(data.upgrades)) if (!STAT_ORDER.includes(k)) push(`upgrades.${k}`, '알 수 없는 강화 항목입니다.');
    for (const k of STAT_ORDER) if (!isInt(data.upgrades[k], 0, MAX_UPGRADE)) push(`upgrades.${k}`, `0~${MAX_UPGRADE} 정수여야 합니다.`);
  }

  // 기록
  if (!isPlainObject(data.records)) push('records', '기록이 없습니다.');
  else {
    for (const [stageId, byDiff] of Object.entries(data.records)) {
      if (!STAGE_IDS.includes(stageId)) {
        push(`records.${stageId}`, '알 수 없는 전장입니다.');
        continue;
      }
      if (!isPlainObject(byDiff)) {
        push(`records.${stageId}`, '난이도 기록이 객체가 아닙니다.');
        continue;
      }
      for (const [diffId, rec] of Object.entries(byDiff)) {
        if (!DIFF_IDS.includes(diffId)) {
          push(`records.${stageId}.${diffId}`, '알 수 없는 난이도입니다.');
          continue;
        }
        if (!isPlainObject(rec)) {
          push(`records.${stageId}.${diffId}`, '기록 값이 객체가 아닙니다.');
          continue;
        }
        for (const k of Object.keys(rec)) if (!RECORD_FIELDS.includes(k)) push(`records.${stageId}.${diffId}.${k}`, '알 수 없는 기록 항목입니다.');
        if (!isInt(rec.bestPct, 0, 100)) push(`records.${stageId}.${diffId}.bestPct`, '0~100이어야 합니다.');
        if (!isInt(rec.bestTime, 0, MAX_TIME)) push(`records.${stageId}.${diffId}.bestTime`, '시간 범위가 잘못되었습니다.');
        for (const k of ['bestKills', 'bestLevel', 'runs', 'victories']) if (!isInt(rec[k], 0, MAX_COUNT)) push(`records.${stageId}.${diffId}.${k}`, '음수·비정상 값입니다.');
        if (typeof rec.cleared !== 'boolean') push(`records.${stageId}.${diffId}.cleared`, 'true/false여야 합니다.');
        for (const k of ['clearedAt', 'updatedAt']) if (!isInt(rec[k], 0, 8_640_000_000_000_000)) push(`records.${stageId}.${diffId}.${k}`, '시각 값이 잘못되었습니다.');
      }
    }
  }

  // 누적 통계
  if (!isPlainObject(data.stats)) push('stats', '통계가 없습니다.');
  else {
    const st = data.stats;
    for (const k of Object.keys(st)) if (!STAT_NUMERIC.includes(k) && !['bosses', 'byHero', 'byDiff', 'byStage'].includes(k)) push(`stats.${k}`, '알 수 없는 통계 항목입니다.');
    for (const k of STAT_NUMERIC) if (!isInt(st[k], 0, k === 'bestTime' ? MAX_TIME : MAX_COUNT)) push(`stats.${k}`, '음수·비정상 값입니다.');
    if (!isPlainObject(st.bosses)) push('stats.bosses', '보스 기록이 객체가 아닙니다.');
    else for (const [b, n] of Object.entries(st.bosses)) {
      if (!BOSS_IDS.includes(b)) push(`stats.bosses.${b}`, '알 수 없는 보스입니다.');
      else if (!isInt(n, 0, MAX_COUNT)) push(`stats.bosses.${b}`, '음수·비정상 값입니다.');
    }
    const groups = [['byHero', HERO_IDS], ['byDiff', DIFF_IDS], ['byStage', STAGE_IDS]];
    for (const [g, ids] of groups) {
      if (!isPlainObject(st[g])) {
        push(`stats.${g}`, '객체가 아닙니다.');
        continue;
      }
      for (const [k, v] of Object.entries(st[g])) {
        if (!ids.includes(k)) push(`stats.${g}.${k}`, '알 수 없는 항목입니다.');
        else if (!isPlainObject(v) || !isInt(v.runs, 0, MAX_COUNT) || !isInt(v.victories, 0, MAX_COUNT)) push(`stats.${g}.${k}`, '판·승리 값이 잘못되었습니다.');
      }
    }
  }

  // 도전과제 20종
  if (!isPlainObject(data.challenges)) push('challenges', '도전과제가 없습니다.');
  else for (const [id, c] of Object.entries(data.challenges)) {
    if (!CHALLENGES.some((x) => x.id === id)) {
      push(`challenges.${id}`, '알 수 없는 도전과제입니다.');
      continue;
    }
    if (!isPlainObject(c)) {
      push(`challenges.${id}`, '값이 객체가 아닙니다.');
      continue;
    }
    for (const k of Object.keys(c)) if (!['done', 'doneAt', 'claimed', 'claimedAt', 'progress'].includes(k)) push(`challenges.${id}.${k}`, '알 수 없는 항목입니다.');
    if (typeof c.done !== 'boolean' || typeof c.claimed !== 'boolean') push(`challenges.${id}`, 'done/claimed은 true/false여야 합니다.');
    if (c.claimed === true && c.done !== true) push(`challenges.${id}`, '달성하지 않은 보상을 수령 상태로 둘 수 없습니다.');
    if (!isInt(c.doneAt, 0, 8_640_000_000_000_000) || !isInt(c.claimedAt, 0, 8_640_000_000_000_000)) push(`challenges.${id}`, '시각 값이 잘못되었습니다.');
    if (c.progress !== undefined) {
      if (!isPlainObject(c.progress) || !isInt(c.progress.cur, 0, MAX_COUNT) || !isInt(c.progress.goal, 1, MAX_COUNT)) push(`challenges.${id}.progress`, '진행도가 잘못되었습니다.');
      else if (c.progress.cur > c.progress.goal) push(`challenges.${id}.progress`, '진행도가 목표보다 큽니다.');
    }
  }

  // 도감 42칸
  if (!isPlainObject(data.codex)) push('codex', '도감이 없습니다.');
  else {
    if (!isPlainObject(data.codex.weapons)) push('codex.weapons', '무기 도감이 객체가 아닙니다.');
    else for (const [id, e] of Object.entries(data.codex.weapons)) {
      if (!CODEX_WEAPON_IDS.includes(id)) {
        push(`codex.weapons.${id}`, '알 수 없는 무기입니다.');
        continue;
      }
      if (!isPlainObject(e)) {
        push(`codex.weapons.${id}`, '값이 객체가 아닙니다.');
        continue;
      }
      for (const k of Object.keys(e)) if (!['seen', 'seenAt', 'maxLv', 'maxAt', 'evolvedAt'].includes(k)) push(`codex.weapons.${id}.${k}`, '알 수 없는 항목입니다.');
      if (e.seen !== true) push(`codex.weapons.${id}.seen`, '기록은 seen=true만 허용합니다.');
      if (!isInt(e.maxLv, 1, 5)) push(`codex.weapons.${id}.maxLv`, '1~5여야 합니다.');
      for (const k of ['seenAt', 'maxAt', 'evolvedAt']) if (!isInt(e[k], 0, 8_640_000_000_000_000)) push(`codex.weapons.${id}.${k}`, '시각 값이 잘못되었습니다.');
    }
    if (!isPlainObject(data.codex.passives)) push('codex.passives', '패시브 도감이 객체가 아닙니다.');
    else for (const [id, e] of Object.entries(data.codex.passives)) {
      if (!CODEX_PASSIVE_IDS.includes(id)) {
        push(`codex.passives.${id}`, '알 수 없는 패시브입니다.');
        continue;
      }
      if (!isPlainObject(e)) {
        push(`codex.passives.${id}`, '값이 객체가 아닙니다.');
        continue;
      }
      for (const k of Object.keys(e)) if (!['seen', 'seenAt', 'lv'].includes(k)) push(`codex.passives.${id}.${k}`, '알 수 없는 항목입니다.');
      if (e.seen !== true) push(`codex.passives.${id}.seen`, '기록은 seen=true만 허용합니다.');
      if (!isInt(e.lv, 1, 5)) push(`codex.passives.${id}.lv`, '1~5여야 합니다.');
      if (!isInt(e.seenAt, 0, 8_640_000_000_000_000)) push(`codex.passives.${id}.seenAt`, '시각 값이 잘못되었습니다.');
    }
  }

  // 정산 식별자
  if (data.runIds !== undefined) {
    if (!Array.isArray(data.runIds) || data.runIds.length > RUN_ID_KEEP) push('runIds', `최대 ${RUN_ID_KEEP}개까지입니다.`);
    else for (const r of data.runIds) if (typeof r !== 'string' || !r || r.length > 64) push('runIds', '식별자 형식이 잘못되었습니다.');
  }
  if (version && data.schema && data.schema > version) push('schema', '파일 버전보다 큰 스키마입니다.');
  return errors;
}

/** 파일을 검증만 한다(적용하지 않음) — 화면에서 미리 보여 주고 확인받을 때 쓴다. */
export function validateImport(text) {
  const read = Storage.readImport(text);
  if (!read.ok) return { ok: false, reason: read.reason, msg: read.msg, errors: [] };
  if (read.kind !== 'account') return { ok: false, reason: 'kind', msg: '계정 진행도 파일이 아니에요.', errors: [] };
  const errors = validateImportedAccount(read.data, read.version);
  if (errors.length) {
    return {
      ok: false,
      reason: 'invalid',
      msg: `파일 값이 올바르지 않아 가져오지 않았어요 (${errors.length}건). 기존 데이터는 그대로입니다.`,
      errors,
    };
  }
  const data = read.data;
  const pendingCh = Object.entries(data.challenges || {}).filter(([, c]) => c.done && !c.claimed).length;
  return {
    ok: true,
    reason: '',
    msg: '',
    version: read.version,
    exportedAt: read.exportedAt,
    summary: {
      id: data.id,
      gold: data.gold,
      upgrades: data.upgrades,
      runs: data.runs,
      cleared: STAGE_IDS.filter((s) => isPlainObject(data.records[s]) && Object.values(data.records[s]).some((r) => r.cleared)).length,
      challengesDone: Object.values(data.challenges || {}).filter((c) => c.done).length,
      challengesPending: pendingCh,
      codexWeapons: Object.keys(data.codex.weapons || {}).length,
      codexEvolved: Object.values(data.codex.weapons || {}).filter((e) => e.evolvedAt > 0).length,
      codexPassives: Object.keys(data.codex.passives || {}).length,
    },
    data,
  };
}

/** 현재 계정 진행도를 내보낸다(비밀번호 정보 제외). */
export function exportAccount() {
  loadAccounts();
  refreshFromDisk();
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인한 계정만 내보낼 수 있어요.' };
  const data = {
    id: acc.id,
    gold: acc.gold,
    upgrades: { ...acc.upgrades },
    runs: acc.runs,
    records: JSON.parse(JSON.stringify(acc.records)),
    stats: JSON.parse(JSON.stringify(acc.stats)),
    challenges: JSON.parse(JSON.stringify(acc.challenges)),
    codex: JSON.parse(JSON.stringify(acc.codex)),
    runIds: acc.runIds.slice(-RUN_ID_KEEP),
    schema: SCHEMA,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
  const env = Storage.exportEnvelope(data, { kind: 'account' });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return {
    ok: true,
    text: env.text,
    filename: `dark-survivors-${acc.id}-${stamp}.json`,
    checksum: env.checksum,
    bytes: env.bytes,
    containsPassword: false,
    gold: acc.gold,
    data,
  };
}

/**
 * 진행도를 가져온다. 신원(아이디·비밀번호·세션)은 현재 계정 것을 유지하고 진행도만 교체한다.
 * 검증 실패·저장 실패 시 기존 데이터는 그대로다(쓰기는 단 한 번, 실패하면 메모리를 디스크로 되돌린다).
 */
export function importAccount(text) {
  const checked = validateImport(text);
  if (!checked.ok) return checked;
  loadAccounts();
  refreshFromDisk();
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인한 계정에만 가져올 수 있어요.', errors: [] };
  if (futureVersion) return { ok: false, reason: 'future', msg: '더 새 버전의 저장 데이터가 있어 가져올 수 없어요. 페이지를 새로고침해 주세요.', errors: [] };
  const data = checked.data;
  const candidate = normalize({
    ...acc,
    ...data,
    id: acc.id,
    hash: acc.hash,
    salt: acc.salt,
    hashV: acc.hashV,
    hashRounds: acc.hashRounds,
    createdAt: acc.createdAt,
    schema: SCHEMA,
    migratedFrom: acc.migratedFrom,
    migratedAt: acc.migratedAt,
  });
  touch(candidate);
  accountsCache[acc.id] = candidate;
  if (!persist()) {
    discardMemory();
    return { ok: false, reason: 'storage', msg: '저장하지 못해 가져오기를 취소했어요. 기존 데이터는 그대로입니다.', errors: [] };
  }
  emit();
  return {
    ok: true,
    msg: `${checked.summary.id}의 진행도를 가져왔어요 — 금전 ${candidate.gold.toLocaleString('ko-KR')} · 기록 ${Object.keys(candidate.records).length}전장.`,
    gold: candidate.gold,
    upgrades: { ...candidate.upgrades },
    summary: checked.summary,
  };
}

// ---------- 무기 도감 ----------
export function codex() {
  const acc = current();
  return codexView(acc ? acc.codex : emptyCodex());
}

/** 테스트·검증용 — 계정 데이터 접근 (앱 UI는 이걸 쓰지 않는다) */
export const _internal = {
  keys: { ACCOUNTS_KEY, SESSION_KEY },
  raw: () => loadAccounts(),
  current: () => current(),
  // 테스트 전용 — 저장소를 다시 읽는다(새로고침과 같은 효과). 저장 데이터는 건드리지 않는다.
  reload: () => {
    accountsCache = null;
    cacheRev = 0;
    cacheVersion = 0;
    migratedFrom = null;
    futureVersion = false;
    lastSettle = null;
    return loadAccounts();
  },
  normalize,
  schema: SCHEMA,
  storage: Storage,
  health: () => Storage.health(),
  revision: () => cacheRev,
  reset: () => {
    accountsCache = null;
    currentId = null;
    cacheRev = 0;
    cacheVersion = 0;
    migratedFrom = null;
    futureVersion = false;
    lastSettle = null;
    recentBuys.clear();
    buyLock = false;
    Storage.safeRemove(ACCOUNTS_KEY);
    Storage.safeRemove(SESSION_KEY);
    Storage.safeRemove(Storage.KEYS.prev);
    Storage.safeRemove(Storage.KEYS.corrupt);
    Storage.resetHealth();
    emit();
  },
};
