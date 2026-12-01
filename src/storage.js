// 디아블로 서바이버 — PROJECT 2 PHASE F · 저장 계층 (버전 · 백업 · 용량 오류 · 체크섬)
//
// 이 모듈은 "브라우저에 무엇을 어떻게 남기는가"만 담당한다. 계정 내용의 의미(금전·강화·기록·도전과제·도감)는
// account.js가 정규화하고, 여기서는 그 결과를 안전하게 읽고 쓰는 도구만 제공한다.
//
// 설계 원칙
//  · 저장 데이터는 지우지 않는다. 손상된 원본·직전 정상본을 각각 다른 키에 남겨 두고, 읽기는 "가장 나은 것"을 고른다.
//  · 저장 형식에는 버전(v4)과 리비전(rev)이 있고, 구버전(v2.2~v2.10.0) 데이터는 읽을 때 그 자리에서 올린다(비파괴).
//  · 저장 실패(QuotaExceededError 등)는 조용히 삼키지 않는다. 실패 종류·시각·안내 문구를 health()로 돌려주고,
//    화면은 그 값을 구독해 사용자에게 알린다.
//  · 여러 탭이 같은 저장소를 쓴다. 각 쓰기는 리비전을 올리고, 읽기 직전에 디스크의 최신 리비전을 확인한다.
//    (충돌 정책은 account.js가 계정 단위 최신 리비전 우선으로 처리한다.)
//
// ⚠ 보안 한계(코드로 주장하지 않는 것)
//  · localStorage는 브라우저 안의 클라이언트 저장소다. 서버 인증이 없고, 사용자가 직접 고칠 수 있다.
//    여기서 만드는 체크섬은 "전송 중 깨짐·오타·엉뚱한 파일"을 잡는 무결성 확인일 뿐, 서명이나 위조 방지가 아니다.
//  · 따라서 이 게임의 로컬 계정은 서버 계정과 같은 보안성을 갖지 않는다. 온라인 인증·치트 방지를 구현했다고 보지 않는다.

// ---------- 상수 ----------
/** 저장 스키마 버전. 4 = PHASE F(내보내기/가져오기 · 저장 health · 계정 리비전) */
export const DATA_VERSION = 4;

export const KEYS = {
  accounts: 'diablo_survivor_v22_accounts',
  session: 'diablo_survivor_v22_session',
  /** 직전 정상 저장본(손상 시 폴백) */
  prev: 'diablo_survivor_v22_accounts__prev',
  /** 손상된 원본(사용자가 직접 꺼내 볼 수 있게 보존) */
  corrupt: 'diablo_survivor_v22_accounts__corrupt',
};

/**
 * 저장 맵 안에서 버전·리비전을 담는 예약 키.
 * 아이디 규칙(`^[A-Za-z0-9가-힣_]{2,12}$`)에 쓸 수 없는 문자(@)를 넣어 실제 계정과 절대 겹치지 않게 한다.
 */
export const META_KEY = '@meta';

export const FORMAT = 'dark-survivors-save';
const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2MB — 정상 계정 저장은 수십 KB다
const RECOVERY_KEEP = 10;

// ---------- 저장소 접근 ----------
let backendOverride = null;

/** 테스트용 — localStorage 대체물을 끼운다(null이면 전역 localStorage) */
export function setBackend(b) {
  backendOverride = b || null;
}

function backend() {
  if (backendOverride) return backendOverride;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    return null;
  }
}

/** 저장 예외 → 실패 종류. 화면 안내 문구를 이 종류로 고른다. */
export function classifyStorageError(e) {
  const name = e && e.name ? String(e.name) : '';
  const code = e && typeof e.code === 'number' ? e.code : 0;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) {
    return { kind: 'quota', name, detail: '저장 공간이 가득 찼습니다.' };
  }
  if (name === 'SecurityError') return { kind: 'security', name, detail: '브라우저가 저장소 사용을 막았습니다.' };
  if (name === 'TypeError' || name === 'ReferenceError') return { kind: 'unavailable', name, detail: '저장소를 사용할 수 없습니다.' };
  return { kind: 'unknown', name, detail: (e && e.message) || '알 수 없는 저장 오류' };
}

// ---------- health (저장 상태 · 복구/실패 알림) ----------
const GUIDE = {
  quota: '진행도를 내보내기한 뒤 브라우저 저장 공간을 비우면 다시 저장됩니다.',
  security: '시크릿 모드이거나 사이트 저장이 차단되어 있으면 진행도가 저장되지 않습니다.',
  unavailable: '브라우저 저장소를 쓸 수 없는 환경입니다. 진행도가 저장되지 않습니다.',
  unknown: '잠시 뒤 다시 시도해 주세요. 계속되면 브라우저 저장 공간을 확인해 주세요.',
};

const TITLE = {
  quota: '저장 공간이 가득 찼어요',
  security: '브라우저가 저장을 막고 있어요',
  unavailable: '저장소를 사용할 수 없어요',
  unknown: '저장하지 못했어요',
};

function emptyHealth() {
  return {
    version: DATA_VERSION,
    status: 'ok', // ok | warn | error
    kind: '',
    notice: '',
    guide: '',
    at: 0,
    lastError: '',
    failures: 0,
    quotaHits: 0,
    conflicts: 0,
    syncs: 0,
    recoveries: [],
    lastWriteAt: 0,
    lastBackupAt: 0,
  };
}

let healthState = emptyHealth();
const healthListeners = new Set();

export function health() {
  return { ...healthState, recoveries: healthState.recoveries.slice() };
}

export function subscribeHealth(fn) {
  healthListeners.add(fn);
  return () => healthListeners.delete(fn);
}

export function resetHealth() {
  healthState = emptyHealth();
  notifyHealth();
}

function notifyHealth() {
  const snap = health();
  for (const fn of healthListeners) {
    try {
      fn(snap);
    } catch (e) {
      /* 화면 갱신 실패가 저장을 멈추지 않게 한다 */
    }
  }
}

function setHealth(patch) {
  healthState = { ...healthState, ...patch };
  notifyHealth();
}

/**
 * 복구 사실을 기록한다. kind: 'corrupt-json' | 'missing-fields' | 'out-of-range' | 'backup-restore' |
 * 'corrupt-reset' | 'future-version'
 */
export function recordRecovery(kind, detail = {}) {
  const entry = { kind, at: Date.now(), ...detail };
  const list = [entry, ...healthState.recoveries].slice(0, RECOVERY_KEEP);
  const patch = { recoveries: list, at: entry.at };
  if (kind === 'corrupt-json' || kind === 'corrupt-reset' || kind === 'backup-restore') {
    patch.status = 'warn';
    patch.kind = kind;
    patch.notice = '저장 데이터가 손상되어 안전하게 복구했어요. 원본은 따로 보관했습니다.';
    patch.guide = '진행도가 일부 사라졌다면 계정 데이터 내보내기로 백업해 두세요.';
  } else if (kind === 'migrated' || kind === 'migrated-saved') {
    patch.status = 'warn';
    patch.kind = 'migrated';
    patch.notice = `이전 버전 저장 데이터를 새 형식(v${DATA_VERSION})으로 옮겼어요. 원본은 백업해 두었습니다.`;
    patch.guide = '계정 데이터 내보내기로 한 번 더 백업해 두면 안전합니다.';
  } else if (kind === 'future-version') {
    patch.status = 'warn';
    patch.kind = kind;
    patch.notice = '더 새 버전이 저장한 데이터예요. 덮어쓰지 않도록 저장을 잠시 멈췄습니다.';
    patch.guide = '페이지를 새로고침하면 최신 버전으로 열립니다.';
  } else {
    patch.status = healthState.status === 'error' ? 'error' : 'warn';
    patch.kind = kind;
    patch.notice = '저장 데이터 일부가 비정상이라 안전한 값으로 정리했어요.';
  }
  setHealth(patch);
  return entry;
}

/** 저장 실패를 기록한다. 반환값은 화면에 그대로 보여 줄 수 있는 안내. */
export function recordWriteFailure(classified) {
  const kind = (classified && classified.kind) || 'unknown';
  const at = Date.now();
  setHealth({
    status: 'error',
    kind,
    at,
    lastError: (() => {
      try {
        return JSON.stringify({ name: classified && classified.name, detail: classified && classified.detail }).slice(0, 200);
      } catch (e) {
        return '';
      }
    })(),
    failures: healthState.failures + 1,
    quotaHits: healthState.quotaHits + (kind === 'quota' ? 1 : 0),
    notice: TITLE[kind] || TITLE.unknown,
    guide: GUIDE[kind] || GUIDE.unknown,
  });
  return { ok: false, kind, notice: healthState.notice, guide: healthState.guide };
}

/** 저장 실패 뒤 정리(압축)로 다시 성공했을 때 */
export function recordWriteRecovered() {
  setHealth({
    status: 'warn',
    kind: 'compacted',
    notice: '저장 공간이 부족해 오래된 판 기록 일부를 정리하고 저장했어요.',
    guide: '계정 데이터 내보내기로 백업해 두면 안전합니다.',
  });
}

export function recordConflict(note = '') {
  setHealth({
    status: healthState.status === 'error' ? 'error' : 'warn',
    kind: 'conflict',
    notice: '다른 탭과 동시에 저장되어 이 탭의 변경을 기준으로 정리했어요.',
    guide: note || '여러 탭에서 동시에 플레이하면 마지막에 정리한 탭의 진행도가 남습니다.',
    conflicts: healthState.conflicts + 1,
    at: Date.now(),
  });
}

export function recordSync() {
  setHealth({ syncs: healthState.syncs + 1 });
}

// ---------- 읽기/쓰기 ----------
export function safeGet(key) {
  const b = backend();
  if (!b) {
    const fail = recordWriteFailure({ kind: 'unavailable', name: 'NoBackend' });
    return { ok: false, raw: null, kind: fail.kind };
  }
  try {
    const raw = b.getItem(key);
    return { ok: true, raw: raw === undefined ? null : raw, kind: '' };
  } catch (e) {
    const c = classifyStorageError(e);
    recordWriteFailure(c);
    return { ok: false, raw: null, kind: c.kind };
  }
}

export function peekRaw(key) {
  const b = backend();
  if (!b) return null;
  try {
    return b.getItem(key);
  } catch (e) {
    return null;
  }
}

export function safeSet(key, value) {
  const b = backend();
  if (!b) {
    const fail = recordWriteFailure({ kind: 'unavailable', name: 'NoBackend' });
    return { ok: false, kind: fail.kind };
  }
  const text = String(value);
  try {
    b.setItem(key, text);
    healthState.lastWriteAt = Date.now();
    return { ok: true, bytes: text.length };
  } catch (e) {
    const c = classifyStorageError(e);
    recordWriteFailure(c);
    return { ok: false, kind: c.kind, name: c.name, detail: c.detail };
  }
}

export function safeRemove(key) {
  const b = backend();
  if (!b) return false;
  try {
    b.removeItem(key);
    return true;
  } catch (e) {
    return false;
  }
}

/** JSON 파싱 — 실패를 예외가 아니라 값으로 돌려준다. */
export function safeParse(text) {
  if (typeof text !== 'string' || !text) return { ok: false, error: 'empty', value: null };
  try {
    const value = JSON.parse(text);
    return { ok: true, value, error: '' };
  } catch (e) {
    return { ok: false, error: 'parse', value: null, message: (e && e.message) || '' };
  }
}

// ---------- 백업 스냅샷 ----------
/**
 * 직전 정상 저장본을 남긴다. 매 쓰기마다 하면 저장 공간을 두 배로 쓰므로 30초에 한 번만 갱신한다.
 * 강제(force)는 스키마 이전·가져오기 직전처럼 "되돌릴 지점"이 꼭 필요한 순간에 쓴다.
 */
export function snapshotRaw(raw, { force = false, key = KEYS.prev } = {}) {
  if (typeof raw !== 'string' || !raw) return { ok: false, reason: 'empty' };
  const now = Date.now();
  if (!force && now - healthState.lastBackupAt < 30000) return { ok: false, reason: 'throttled' };
  if (raw.length > 1024 * 1024) return { ok: false, reason: 'too-large' };
  const res = safeSet(key, JSON.stringify({ at: now, version: DATA_VERSION, bytes: raw.length, raw }));
  if (res.ok) setHealth({ lastBackupAt: now });
  return res.ok ? { ok: true, at: now, bytes: raw.length } : { ok: false, reason: res.kind };
}

/** 손상된 원본을 별도 키에 보존한다(최대 1MB). 덮어쓰지 않고 첫 손상본을 남긴다. */
export function preserveCorrupt(raw) {
  if (typeof raw !== 'string' || !raw) return false;
  if (raw.length > 1024 * 1024) return false;
  if (peekRaw(KEYS.corrupt)) return false;
  return safeSet(KEYS.corrupt, JSON.stringify({ at: Date.now(), bytes: raw.length, raw })).ok;
}

export function readSnapshot(key = KEYS.prev) {
  const res = safeGet(key);
  if (!res.ok || !res.raw) return null;
  const parsed = safeParse(res.raw);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null;
  const raw = parsed.value.raw;
  if (typeof raw !== 'string' || !raw) return null;
  return { at: Number(parsed.value.at) || 0, raw, version: Number(parsed.value.version) || 0 };
}

// ---------- 내보내기 / 가져오기 ----------
/** 키 순서에 흔들리지 않는 문자열화 — 체크섬이 같은 내용에 항상 같은 값을 내게 한다. */
export function stableStringify(value) {
  const walk = (v) => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) return 'null';
      return JSON.stringify(v);
    }
    if (Array.isArray(v)) return `[${v.map(walk).join(',')}]`;
    const keys = Object.keys(v).sort();
    const parts = [];
    for (const k of keys) {
      if (v[k] === undefined || typeof v[k] === 'function') continue;
      parts.push(`${JSON.stringify(k)}:${walk(v[k])}`);
    }
    return `{${parts.join(',')}}`;
  };
  return walk(value);
}

/** FNV-1a 32bit — 무결성 확인용(서명 아님). 8자리 16진수. */
export function checksumOf(value) {
  const text = typeof value === 'string' ? value : stableStringify(value);
  let h = 0x811c9dc5;
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    for (let i = 0; i < bytes.length; i += 1) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  } else {
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * 내보내기 봉투를 만든다.
 * @param {object} data 계정 진행도(비밀번호 해시·솔트는 절대 넣지 않는다)
 */
export function exportEnvelope(data, meta = {}) {
  const body = {
    format: FORMAT,
    kind: meta.kind || 'account',
    app: 'dark-survivors',
    version: DATA_VERSION,
    exportedAt: new Date(meta.now || Date.now()).toISOString(),
    checksumAlgo: 'fnv1a32',
    checksum: checksumOf(data),
    note: '비밀번호는 포함되지 않습니다. 진행도만 담깁니다.',
    data,
  };
  const text = JSON.stringify(body, null, 2);
  return { text, object: body, checksum: body.checksum, bytes: text.length };
}

/**
 * 가져오기 파일을 읽고 봉투 수준만 검증한다(값 검증은 account.js).
 * @returns {{ok:boolean, reason:string, msg:string, data?:object, version?:number, kind?:string}}
 */
export function readImport(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'type', msg: '파일 내용을 읽지 못했어요.' };
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, reason: 'empty', msg: '파일이 비어 있어요.' };
  if (trimmed.length > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large', msg: '파일이 너무 커요(2MB 이하만 가능).' };
  const parsed = safeParse(trimmed);
  if (!parsed.ok) return { ok: false, reason: 'parse', msg: 'JSON 형식이 아니에요(파일이 깨졌거나 다른 파일).' };
  const v = parsed.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, reason: 'shape', msg: '내보내기 파일 형식이 아니에요.' };
  if (v.format !== FORMAT) return { ok: false, reason: 'format', msg: '디아블로 서바이버 내보내기 파일이 아니에요.' };
  const version = Number(v.version);
  if (!Number.isInteger(version) || version < 1) return { ok: false, reason: 'version', msg: '버전 정보가 없어요.' };
  if (version > DATA_VERSION) {
    return { ok: false, reason: 'future', msg: `더 새 버전(v${version})에서 만든 파일이에요. 이 버전(v${DATA_VERSION})에서는 읽을 수 없습니다.` };
  }
  if (typeof v.checksum !== 'string' || !/^[0-9a-f]{8}$/.test(v.checksum)) {
    return { ok: false, reason: 'checksum', msg: '체크섬이 없어 무결성을 확인할 수 없어요.' };
  }
  if (!v.data || typeof v.data !== 'object' || Array.isArray(v.data)) return { ok: false, reason: 'data', msg: '진행도 데이터가 없어요.' };
  const actual = checksumOf(v.data);
  if (actual !== v.checksum) {
    return { ok: false, reason: 'checksum', msg: '파일이 손상되었거나 일부가 바뀌었어요(체크섬 불일치). 기존 데이터는 그대로입니다.' };
  }
  return { ok: true, reason: '', msg: '', data: v.data, version, kind: String(v.kind || 'account'), exportedAt: String(v.exportedAt || '') };
}

/** 손상 원본을 사용자가 꺼내 볼 수 있게 돌려준다(디버그·지원용) */
export function corruptSnapshot() {
  const res = safeGet(KEYS.corrupt);
  if (!res.ok || !res.raw) return null;
  const parsed = safeParse(res.raw);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null;
  return { at: Number(parsed.value.at) || 0, bytes: Number(parsed.value.bytes) || 0, raw: String(parsed.value.raw || '') };
}
