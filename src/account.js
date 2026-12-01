// 디아블로 서바이버 — 계정 · 영구 금전 · 영구 강화 · 기록 저장 (PROJECT 2 PHASE B)
// 계정별로 localStorage에 저장한다. 비밀번호는 SHA-256 해시로만 보관하고 원문은 어디에도 남기지 않는다.
//
// 규칙:
//  · 한 판 진행도 1% = 영구 금전 1금전 (최대 100금전) — 클리어·패배·중도 나가기 모두 지급
//  · 영구 강화 = 공격력 · 방어력 · 체력 각 100강. 1강 효과는 초반 +1%에서 점점 줄어 100강 +60%(수확 체감).
//    비용은 단계마다 오른다(15 → 74금전). 저장된 강화 단계·금전·기록은 그대로 호환된다.

const ACCOUNTS_KEY = 'diablo_survivor_v22_accounts';
const SESSION_KEY = 'diablo_survivor_v22_session';

// PROJECT 2 PHASE B — 강화 곡선·비용 곡선은 stats.js 한 곳에서만 정한다(전투도 같은 함수를 쓴다).
//   보너스(lv) = 0.01 × lv × (1 − lv/250)  → 25강 +22.5% · 50강 +40% · 100강 +60%
//   비용(lv)   = 15 + 0.6 × lv            → 0→100강 4,470금전(항목), 3항목 13,410금전
import {
  MAX_UPGRADE,
  UPGRADE_STEP,
  UPGRADE_COST,
  statBonus,
  statMul,
  damageTakenMul,
  damageReductionPct,
  upgradeCost,
  upgradeCostTotal,
  upgradeTotalCost,
  upgradeGrandTotal,
  stepGain,
  totalLevels,
  bonusOf,
} from './stats.js';

// v2.2부터 이 모듈에서 가져다 쓰던 이름을 그대로 다시 내보낸다.
export {
  MAX_UPGRADE,
  UPGRADE_STEP,
  UPGRADE_COST,
  statBonus,
  statMul,
  damageTakenMul,
  damageReductionPct,
  upgradeCost,
  upgradeCostTotal,
  upgradeTotalCost,
  upgradeGrandTotal,
  stepGain,
  totalLevels,
};

export const GOLD_PER_PCT = 1; // 진행도 1% = 1금전(한 판 보상 규칙은 PHASE C에서 확장)

export const STAT_ORDER = ['atk', 'def', 'hp'];
export const STATS = {
  atk: { id: 'atk', name: '공격력', short: '공', color: '#ff9a5c', what: '가하는 모든 피해 +1% / 강' },
  def: { id: 'def', name: '방어력', short: '방', color: '#7fc8ff', what: '받는 피해 감소 / 강' },
  hp: { id: 'hp', name: '체력', short: '체', color: '#7dff9b', what: '최대 체력 +1% / 강' },
};

export const ID_RULE = /^[A-Za-z0-9가-힣_]{2,12}$/;
const clampNum = (v, a, b) => (v < a ? a : v > b ? b : v);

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

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

let accountsCache = null;
let currentId = null;
const listeners = new Set();

function normalize(acc) {
  const up = emptyUpgrades();
  const raw = acc && typeof acc.upgrades === 'object' && acc.upgrades ? acc.upgrades : {};
  for (const k of STAT_ORDER) {
    const n = Math.floor(Number(raw[k]) || 0);
    up[k] = clampNum(Number.isFinite(n) ? n : 0, 0, MAX_UPGRADE);
  }
  const gold = Math.floor(Number(acc && acc.gold) || 0);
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
        cleared: !!r.cleared,
        clearedAt: Number(r.clearedAt) || 0,
        updatedAt: Number(r.updatedAt) || 0,
      };
    }
    if (Object.keys(out).length) records[stageId] = out;
  }
  return {
    id: String(acc && acc.id ? acc.id : ''),
    hash: String((acc && acc.hash) || ''),
    gold: Number.isFinite(gold) && gold > 0 ? gold : 0,
    upgrades: up,
    runs: Math.max(0, Math.floor(Number(acc && acc.runs) || 0)),
    records,
    createdAt: Number(acc && acc.createdAt) || Date.now(),
    updatedAt: Number(acc && acc.updatedAt) || Date.now(),
  };
}

function loadAccounts() {
  if (accountsCache) return accountsCache;
  const raw = readJSON(ACCOUNTS_KEY, {});
  accountsCache = {};
  for (const [id, acc] of Object.entries(raw)) {
    if (!acc || typeof acc !== 'object') continue;
    accountsCache[id] = normalize({ ...acc, id });
  }
  return accountsCache;
}

function persist() {
  return writeJSON(ACCOUNTS_KEY, loadAccounts());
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
  if (currentId) writeJSON(SESSION_KEY, { id: currentId });
  else {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* 저장소를 못 쓰는 환경이면 세션만 끊는다 */
    }
  }
  emit();
}

// ---------- 공개 API ----------
export function state() {
  const acc = current();
  const up = acc ? acc.upgrades : emptyUpgrades();
  return {
    loggedIn: !!acc,
    id: acc ? acc.id : null,
    gold: acc ? acc.gold : 0,
    runs: acc ? acc.runs : 0,
    upgrades: { ...up },
    bonus: bonusOf(up),
    records: acc ? JSON.parse(JSON.stringify(acc.records)) : {},
    cost: upgradeCost(up.atk),
    // 다음 1강 비용은 항목마다 다르다
    nextCost: { atk: upgradeCost(up.atk), def: upgradeCost(up.def), hp: upgradeCost(up.hp) },
    totalLevels: totalLevels(up),
    totalMaxLevels: MAX_UPGRADE * STAT_ORDER.length,
    upgradeTotalCost: upgradeTotalCost(MAX_UPGRADE),
    upgradeGrandTotal: upgradeGrandTotal(MAX_UPGRADE),
    maxLevel: MAX_UPGRADE,
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function init() {
  const sess = readJSON(SESSION_KEY, null);
  const accounts = loadAccounts();
  if (sess && sess.id && accounts[sess.id]) currentId = sess.id;
  else currentId = null;
  return state();
}

function validate(id, pw) {
  const uid = String(id || '').trim();
  if (!ID_RULE.test(uid)) return { ok: false, msg: '아이디는 한글·영문·숫자 2~12자로 입력해 주세요.' };
  if (String(pw || '').length < 4) return { ok: false, msg: '비밀번호는 4자 이상이어야 해요.' };
  return { ok: true, id: uid, pw: String(pw) };
}

export function signUp(id, pw) {
  const v = validate(id, pw);
  if (!v.ok) return { ok: false, msg: v.msg };
  const accounts = loadAccounts();
  if (accounts[v.id]) return { ok: false, msg: '이미 있는 아이디예요. 로그인해 주세요.' };
  accounts[v.id] = normalize({
    id: v.id,
    hash: sha256Hex(`dsv22$${v.pw}`),
    gold: 0,
    upgrades: emptyUpgrades(),
    runs: 0,
    records: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  if (!persist()) return { ok: false, msg: '이 브라우저에는 저장할 수 없어요. 저장 공간을 확인해 주세요.' };
  setSession(v.id);
  return { ok: true, id: v.id, msg: `${v.id} 계정을 만들었어요.` };
}

export function signIn(id, pw) {
  const v = validate(id, pw);
  if (!v.ok) return { ok: false, msg: v.msg };
  const accounts = loadAccounts();
  const acc = accounts[v.id];
  if (!acc) return { ok: false, msg: '없는 아이디예요. 회원가입부터 해 주세요.' };
  if (acc.hash !== sha256Hex(`dsv22$${v.pw}`)) return { ok: false, msg: '비밀번호가 맞지 않아요.' };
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

/** 영구 강화 구매 — 비용은 stats.js 곡선(단계마다 오른다). 항목별 최대 100강 */
export function buyUpgrade(type, count = 1) {
  if (!STAT_ORDER.includes(type)) return { ok: false, reason: 'type', msg: '없는 강화 항목이에요.' };
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', msg: '로그인하면 영구 강화를 할 수 있어요.' };
  const want = Math.max(1, Math.floor(Number(count) || 1));
  const lv = acc.upgrades[type] || 0;
  if (lv >= MAX_UPGRADE) return { ok: false, reason: 'max', msg: `이미 ${MAX_UPGRADE}강(MAX)이에요.`, level: lv, gold: acc.gold };
  const room = MAX_UPGRADE - lv;
  // 요청한 강화 수를 한 번에 살 수 있을 때만 구매한다(부분 구매로 금전이 새지 않게)
  const n = Math.min(want, room);
  const cost = upgradeCostTotal(lv, n);
  if (acc.gold < cost) {
    return {
      ok: false,
      reason: 'gold',
      msg: `금전이 ${(cost - acc.gold).toLocaleString('ko-KR')} 부족해요. (${n}강 ${cost.toLocaleString('ko-KR')}금전 필요)`,
      level: lv,
      gold: acc.gold,
    };
  }
  acc.gold -= cost;
  acc.upgrades[type] = lv + n;
  acc.updatedAt = Date.now();
  if (!persist()) return { ok: false, reason: 'storage', msg: '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', level: lv, gold: acc.gold + cost };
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
 * 한 판 정산 — 진행도 1%당 1금전 지급 + 계정 기록 갱신.
 * 클리어(100%)·패배·중도 나가기 모두 이 함수 하나로 정산한다.
 */
export function settleRun({ stage: stageId, difficulty, pct, victory = false, kills = 0, level = 1, time = 0 }) {
  const clamped = clampNum(Math.floor(Number(pct) || 0), 0, 100);
  const acc = current();
  if (!acc) return { ok: false, reason: 'login', pct: clamped, gold: 0, totalGold: 0 };
  const sid = String(stageId || 'forest');
  const did = String(difficulty || 'easy');
  const gained = clamped * GOLD_PER_PCT;
  acc.gold += gained;
  acc.runs += 1;
  const byDiff = acc.records[sid] || (acc.records[sid] = {});
  const rec = byDiff[did] || (byDiff[did] = { bestPct: 0, bestTime: 0, bestKills: 0, bestLevel: 0, runs: 0, victories: 0, cleared: false, clearedAt: 0, updatedAt: 0 });
  const prevBest = rec.bestPct || 0;
  rec.runs += 1;
  rec.bestPct = Math.max(prevBest, clamped);
  rec.bestTime = Math.max(rec.bestTime || 0, Math.floor(Number(time) || 0));
  rec.bestKills = Math.max(rec.bestKills || 0, Math.floor(Number(kills) || 0));
  rec.bestLevel = Math.max(rec.bestLevel || 0, Math.floor(Number(level) || 0));
  if (victory) {
    rec.victories += 1;
    rec.cleared = true;
    rec.clearedAt = Date.now();
  }
  rec.updatedAt = Date.now();
  acc.updatedAt = Date.now();
  persist();
  emit();
  return {
    ok: true,
    pct: clamped,
    gold: gained,
    totalGold: acc.gold,
    best: rec.bestPct,
    isBest: clamped > prevBest,
    victory: !!victory,
    cleared: !!rec.cleared,
    stage: sid,
    difficulty: did,
  };
}

/** 테스트·검증용 — 계정 데이터 접근 (앱 UI는 이걸 쓰지 않는다) */
export const _internal = {
  keys: { ACCOUNTS_KEY, SESSION_KEY },
  raw: () => loadAccounts(),
  current: () => current(),
  // 테스트 전용 — 저장소를 다시 읽는다(새로고침과 같은 효과)
  reload: () => {
    accountsCache = null;
    return loadAccounts();
  },
  reset: () => {
    accountsCache = null;
    currentId = null;
    try {
      localStorage.removeItem(ACCOUNTS_KEY);
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* 저장소를 못 쓰면 메모리만 초기화 */
    }
    emit();
  },
};
