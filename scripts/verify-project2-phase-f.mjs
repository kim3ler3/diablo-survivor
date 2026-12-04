// DARK SURVIVORS — PROJECT 2 PHASE F 검증 (저장·계정 안정성 및 보안 정비)
//
// Node에서 계정·저장 코드를 직접 돌려(DOM 없이) 확인한다.
//   A. 스키마 v4 · 구버전(v2.2~v2.10.0) 이전 — 비파괴 · 원본 백업
//   B. 손상 저장 복구 — JSON 파싱 실패 · 백업 폴백 · 음수/NaN/타입 · 필수 필드 누락
//   C. 저장 실패(Quota·Security) 감지와 안내, 실패 시 메모리 되돌리기
//   D. 금전·도전과제·도감·최초 클리어 중복 지급 방지, 강화 중복 청구 방지
//   E. 여러 탭 — 리비전 흡수 · storage 이벤트 · 계정 단위 최신 우선
//   F. 도전과제 20종 · 도감 42칸 무결성
//   G. 내보내기/가져오기 — 체크섬 · 화이트리스트 · 범위 검증 · 실패 시 기존 데이터 보호
//   H. 보안 — 평문 비밀번호 없음 · 솔트+반복 해시 · 구 해시 승격 · 프로토타입 오염 방어
//   I. 화면/번들 계약 — 저장 안내 · 백업 UI · 디버그 API 게이트 · 보안 한계 주석
//
// 사용: node scripts/verify-project2-phase-f.mjs

import path from 'node:path';
import fs from 'node:fs';

const memory = {};
let failMode = null; // null | 'quota' | 'security' | 'once'
const realSet = (k, v) => {
  memory[String(k)] = String(v);
};
globalThis.localStorage = {
  getItem: (k) => (String(k) in memory ? memory[String(k)] : null),
  setItem: (k, v) => {
    if (failMode && String(k).includes('diablo_survivor_v22_accounts')) {
      if (failMode === 'once') {
        failMode = null;
        const e = new Error('quota once');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      if (failMode === 'quota') {
        const e = new Error('quota');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      if (failMode === 'security') {
        const e = new Error('blocked');
        e.name = 'SecurityError';
        throw e;
      }
    }
    realSet(k, v);
  },
  removeItem: (k) => {
    delete memory[String(k)];
  },
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const Account = await import(path.join(ROOT, 'src/account.js'));
const Storage = await import(path.join(ROOT, 'src/storage.js'));
const CH = await import(path.join(ROOT, 'src/challenges.js'));
const CX = await import(path.join(ROOT, 'src/codex.js'));

const ACCOUNTS_KEY = 'diablo_survivor_v22_accounts';
const SESSION_KEY = 'diablo_survivor_v22_session';
const META = '@meta';

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) pass += 1;
  else {
    fail += 1;
    failures.push(name);
  }
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const rawStore = () => JSON.parse(memory[ACCOUNTS_KEY]);
const reset = () => {
  failMode = null;
  Account._internal.reset();
};
const settle = (extra = {}) =>
  Account.settleRun({ stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 120, level: 18, time: 180, hero: 'amazon', ...extra });

const A = {};
const B = {};
const C = {};
const D = {};
const E = {};
const F = {};
const G = {};
const H = {};
const I = {};

// =====================================================================
console.log('\n===== A. 스키마 v4 · 구버전 이전 =====');
{
  reset();
  Account.signUp('newbie', 'pass1234');
  const acc = Account._internal.current();
  const doc = rawStore();
  A.schema = acc.schema === 4 && doc[META] && doc[META].version === 4;
  check('A1 새 계정은 스키마 v4 · 저장 메타에 버전·리비전', A.schema && doc[META].rev >= 1, `schema ${acc.schema} meta ${JSON.stringify(doc[META])}`);
  check('A2 계정 리비전이 함께 저장된다', Number(acc.rev) >= 1, `rev ${acc.rev}`);
  check('A3 저장 메타 키는 계정 아이디로 쓸 수 없다(@ 예약)', Account.raw === undefined && Object.keys(doc).includes(META) && !/^[A-Za-z0-9가-힣_]{2,12}$/.test(META));

  // v2.2 포맷(스키마 없음 · 통계/도전과제/도감 없음)
  reset();
  const legacy = {
    olduser: {
      hash: Account.sha256Hex('dsv22$pass1234'),
      gold: 777,
      upgrades: { atk: 100, def: 40, hp: 10 },
      runs: 12,
      records: {
        forest: { easy: { bestPct: 100, bestTime: 210, bestKills: 640, bestLevel: 31, runs: 8, victories: 6, cleared: true, clearedAt: 1, updatedAt: 1 } },
        hell: { hard: { bestPct: 82, bestTime: 160, bestKills: 300, bestLevel: 24, runs: 4, victories: 0, cleared: false, clearedAt: 0, updatedAt: 1 } },
      },
      createdAt: 1,
      updatedAt: 1,
    },
  };
  memory[ACCOUNTS_KEY] = JSON.stringify(legacy);
  memory[SESSION_KEY] = JSON.stringify({ id: 'olduser' });
  const st = Account.init();
  A.legacyState = st;
  const doc2 = rawStore();
  check('A4 v2.2 저장본을 읽고 로그인 유지 · 금전·강화 보존', st.loggedIn && st.gold === 777 && st.upgrades.atk === 100 && st.upgrades.def === 40 && st.upgrades.hp === 10, JSON.stringify({ gold: st.gold, up: st.upgrades }));
  check('A5 이전 후 계정 스키마 v4 · 원본 버전 기록(migratedFrom 0)', doc2.olduser.schema === 4 && doc2.olduser.migratedFrom === 0, `schema ${doc2.olduser.schema} from ${doc2.olduser.migratedFrom}`);
  check('A6 저장 메타 버전 v4 · 리비전 기록', doc2[META].version === 4 && doc2[META].rev >= 1, JSON.stringify(doc2[META]));
  check('A7 이전한 사실이 상태로 보고된다', ['migrated', 'migrated-saved'].includes(Account.storageHealth().kind) || Account.storageHealth().recoveries.some((r) => r.kind === 'migrated'), JSON.stringify(Account.storageHealth().recoveries.slice(0, 2)));
  check('A8 기록·통계 소급 복원(승리 6 · 판 12)', st.records.forest.easy.cleared && st.stats.victories === 6 && st.stats.runs === 12, `victories ${st.stats.victories} runs ${st.stats.runs}`);
  const backup = memory['diablo_survivor_v22_accounts__prev'] ? JSON.parse(memory['diablo_survivor_v22_accounts__prev']) : null;
  A.backup = backup;
  check('A9 이전 전 원본이 백업으로 남는다(비파괴)', !!backup && backup.raw.includes('olduser') && backup.raw.includes('777'), backup ? `${backup.bytes}B` : 'none');
  const backupAcc = backup ? JSON.parse(backup.raw).olduser : null;
  check('A10 백업 원본은 이전 전 값 그대로(강화 100/40/10 · 금전 777)', !!backupAcc && backupAcc.upgrades.atk === 100 && backupAcc.gold === 777, backupAcc ? JSON.stringify(backupAcc.upgrades) : 'none');
  check('A11 이전 후에도 저장 키에 계정이 남아 있다(삭제 없음)', !!rawStore().olduser);
  const li = Account.signIn('olduser', 'pass1234');
  check('A12 이전한 계정으로 로그인 · 구 해시 승격', li.ok && Account._internal.current().hashV === 2 && !!Account._internal.current().salt, `hashV ${Account._internal.current().hashV}`);
  const run = settle({ runId: 'after-migrate' });
  check('A13 이전 후 정산이 정상 동작', run.ok && run.totalGold > 777 && rawStore()[META].version === 4, `+${run.gold}`);

  // v3(스키마 3) 저장본
  reset();
  const v3 = {
    [META]: { version: 3, rev: 9, savedAt: 1 },
    v3user: {
      schema: 3,
      hash: Account.sha256Hex('dsv22$abcd1234'),
      gold: 1234,
      upgrades: { atk: 5, def: 6, hp: 7 },
      runs: 3,
      records: {},
      stats: { runs: 3, victories: 1, quits: 0, kills: 300, bestKills: 300, bestTime: 150, maxEvoInRun: 2, threeEvoWins: 0, zeroUpgradeWins: 0, goldEarned: 1234, bosses: { diablo: 1 }, byHero: { amazon: { runs: 3, victories: 1 } } },
      challenges: { firstVictory: { done: true, doneAt: 5, claimed: true, claimedAt: 6, progress: { cur: 1, goal: 1 } } },
      codex: { weapons: { multiShot: { seen: true, seenAt: 1, maxLv: 5, maxAt: 2, evolvedAt: 3 } }, passives: { attackPower: { seen: true, seenAt: 1, lv: 3 } } },
      runIds: ['old-1'],
      createdAt: 1,
      updatedAt: 1,
    },
  };
  memory[ACCOUNTS_KEY] = JSON.stringify(v3);
  memory[SESSION_KEY] = JSON.stringify({ id: 'v3user' });
  const st3 = Account.init();
  const doc3 = rawStore().v3user;
  check('A14 v3 저장본 이전 — 스키마 4 · migratedFrom 3', doc3.schema === 4 && doc3.migratedFrom === 3, `schema ${doc3.schema} from ${doc3.migratedFrom}`);
  check('A15 v3의 통계·도전과제·도감·runId 보존', st3.stats.victories === 1 && doc3.challenges.firstVictory.claimed && doc3.codex.weapons.multiShot.evolvedAt === 3 && doc3.runIds.includes('old-1'), JSON.stringify({ ch: doc3.challenges.firstVictory, co: Object.keys(doc3.codex.weapons) }));
  check('A16 v3 이전 후 같은 runId 재정산 차단', settle({ runId: 'old-1' }).reason === 'duplicate');
  check('A17 저장 메타 리비전이 이전 뒤 증가한다', rawStore()[META].rev > 9, `rev ${rawStore()[META].rev}`);
}

// =====================================================================
console.log('\n===== B. 손상 저장 복구 =====');
{
  reset();
  Account.signUp('corrupt1', 'pass1234');
  settle({ runId: 'c-1' });
  const goodRaw = memory[ACCOUNTS_KEY];
  // 정상 스냅샷을 강제로 남긴다(30초 스로틀 우회)
  Storage.snapshotRaw(goodRaw, { force: true });
  memory[ACCOUNTS_KEY] = '{"corrupt1": {"gold": 10';
  Account._internal.reload();
  const h = Account.storageHealth();
  B.corrupt = h;
  check('B1 JSON 파싱 실패 → 안전 복구 + 손상 원본 보존', h.status !== 'ok' && !!memory['diablo_survivor_v22_accounts__corrupt'], `${h.kind}`);
  check('B2 직전 정상 스냅샷으로 폴백(계정·금전 복구)', h.kind === 'backup-restore' && Account.state().loggedIn && Account.state().gold === 310, `kind ${h.kind} gold ${Account.state().gold}`);
  check('B3 복구 사실이 상태에 남는다', h.recoveries.some((r) => r.kind === 'backup-restore'), h.recoveries.slice(0, 2).map((r) => r.kind).join(','));
  check('B4 손상 원본은 지워지지 않는다', String(memory['diablo_survivor_v22_accounts__corrupt']).includes('corrupt1'));

  // 스냅샷도 없을 때
  reset();
  Account.signUp('corrupt2', 'pass1234');
  memory[ACCOUNTS_KEY] = 'not json at all';
  Account._internal.reload();
  const h2 = Account.storageHealth();
  check('B5 스냅샷이 없어도 손상 원본 보존 + 빈 계정으로 시작', h2.kind === 'corrupt-reset' && !!memory['diablo_survivor_v22_accounts__corrupt'], h2.kind);
  check('B6 복구 후 새 계정을 만들 수 있다', Account.signUp('corrupt2', 'pass1234').ok && Account.state().loggedIn);

  // 배열/문자열
  reset();
  memory[ACCOUNTS_KEY] = '[1,2,3]';
  Account._internal.reload();
  check('B7 배열 저장값도 손상으로 처리', Account.storageHealth().kind === 'corrupt-reset');

  // 값 정리
  reset();
  memory[ACCOUNTS_KEY] = JSON.stringify({
    [META]: { version: 3, rev: 1 },
    dirty: {
      schema: 3,
      hash: 'x',
      gold: -500,
      upgrades: { atk: 300, def: -40, hp: '99' },
      runs: -3,
      records: { forest: { easy: { bestPct: 250, bestTime: -5, bestKills: 'abc', runs: -1, victories: 1, cleared: 'yes', clearedAt: 0, updatedAt: 0 } } },
      stats: { runs: -9, victories: 'NaN', kills: NaN },
      challenges: { firstVictory: { done: true, claimed: true }, nope: { done: true } },
      codex: { weapons: { multiShot: { seen: true, maxLv: 99 }, ghost: { seen: true } }, passives: { attackPower: { seen: true, lv: 9 } } },
      runIds: ['ok-1', 'ok-1', 12345, ''],
    },
  });
  Account._internal.reload();
  const d = Account._internal.raw().dirty;
  check('B8 음수 금전 → 0', d.gold === 0, `${d.gold}`);
  check('B9 강화 범위 정리(300→100 · −40→0 · "99"→99)', d.upgrades.atk === 100 && d.upgrades.def === 0 && d.upgrades.hp === 99, JSON.stringify(d.upgrades));
  check('B10 음수 판 수 → 0', d.runs === 0, `${d.runs}`);
  check('B11 bestPct 250 → 100 · 음수 시간 → 0 · 문자열 처치 → 0', d.records.forest.easy.bestPct === 100 && d.records.forest.easy.bestTime === 0 && d.records.forest.easy.bestKills === 0, JSON.stringify(d.records.forest.easy));
  check('B12 cleared 문자열 → boolean', d.records.forest.easy.cleared === false);
  check('B13 알 수 없는 도전과제·도감 id 제거', !d.challenges.nope && !d.codex.weapons.ghost && Object.keys(d.codex.weapons).includes('multiShot'), JSON.stringify(Object.keys(d.codex.weapons)));
  check('B14 도감 최고 레벨 상한(5)', d.codex.weapons.multiShot.maxLv === 5 && d.codex.passives.attackPower.lv === 5);
  check('B15 runIds 중복·비문자 정리', d.runIds.length === 1 && d.runIds[0] === 'ok-1', JSON.stringify(d.runIds));
  check('B16 값 정리 사실이 복구 내역에 남는다', Account.storageHealth().recoveries.some((r) => r.kind === 'out-of-range'), Account.storageHealth().recoveries.map((r) => r.kind).join(','));

  // 필수 필드 누락
  reset();
  memory[ACCOUNTS_KEY] = JSON.stringify({ bare: { hash: Account.sha256Hex('dsv22$bare1234'), gold: 100 } });
  Account._internal.reload();
  const bareLogin = Account.signIn('bare', 'bare1234');
  const bare = Account._internal.current();
  check('B17 필수 필드 누락 → 기본값으로 채움(통계·도전과제·도감·기록)', bareLogin.ok && !!bare.stats && !!bare.challenges && !!bare.codex && !!bare.records && bare.upgrades.atk === 0, JSON.stringify(bare ? Object.keys(bare).slice(0, 8) : null));
}

// =====================================================================
console.log('\n===== C. 저장 실패 감지 · 안내 =====');
{
  reset();
  failMode = 'quota';
  const su = Account.signUp('noSave', 'pass1234');
  C.signup = su;
  check('C1 저장 불가 시 가입 거부(reason storage)', !su.ok && su.reason === 'storage', su.msg || '');
  check('C2 실패한 계정이 메모리에 남지 않는다', !Account._internal.raw().noSave);
  const h = Account.storageHealth();
  check('C3 QuotaExceededError 감지 · 상태 error · 안내 문구', h.status === 'error' && h.kind === 'quota' && h.quota === true && h.failures >= 1 && h.notice.length > 0 && h.guide.length > 0, `${h.status}/${h.kind} "${h.notice}"`);
  failMode = null;

  reset();
  Account.signUp('saver', 'pass1234');
  settle({ runId: 'save-1' });
  const goldBefore = Account.state().gold;
  const lvBefore = Account.upgrades().atk;
  failMode = 'quota';
  const buy = Account.buyUpgrade('atk', 1);
  check('C4 저장 실패한 강화는 적용되지 않는다(금전·단계 그대로)', !buy.ok && buy.reason === 'storage' && Account.state().gold === goldBefore && Account.upgrades().atk === lvBefore, `gold ${Account.state().gold} lv ${Account.upgrades().atk}`);
  const settleQ = settle({ runId: 'save-q' });
  check('C5 저장 실패한 정산은 보상을 주지 않는다', !settleQ.ok && settleQ.reason === 'storage' && Account.state().gold === goldBefore, `${settleQ.reason} gold ${Account.state().gold}`);
  check('C6 실패한 runId는 등록되지 않아 나중에 정상 정산된다', !Account._internal.current().runIds.includes('save-q'), Account._internal.current().runIds.join(','));
  failMode = null;
  const retry = settle({ runId: 'save-q' });
  check('C7 저장이 회복되면 같은 runId로 정산 성공', retry.ok && retry.gold > 0, `+${retry.gold}`);

  reset();
  Account.signUp('claimq', 'pass1234');
  settle({ runId: 'cq-1' });
  const goldC = Account.state().gold;
  failMode = 'quota';
  const pending = Account.challenges().filter((c) => c.done && !c.claimed);
  const claimQ = pending.length ? Account.claimChallenge(pending[0].id) : { ok: false, reason: 'none' };
  check('C8 저장 실패한 도전과제 수령은 수령 상태로 남지 않는다', !claimQ.ok && Account.state().gold === goldC && Account.challenges().filter((c) => c.claimed).length === 0, `${claimQ.reason} gold ${Account.state().gold}`);
  failMode = null;

  reset();
  Account.signUp('sec', 'pass1234');
  settle({ runId: 'sec-seed' });
  failMode = 'security';
  const buySec = Account.buyUpgrade('atk', 1);
  check('C9 SecurityError도 실패로 감지(차단된 저장소)', !buySec.ok && buySec.reason === 'storage' && Account.storageHealth().kind === 'security' && Account.storageHealth().status === 'error', `${buySec.reason} / ${Account.storageHealth().kind}`);
  failMode = null;

  // 공간 부족 → 압축 후 성공
  reset();
  Account.signUp('compact', 'pass1234');
  for (let i = 0; i < 12; i += 1) settle({ runId: `cm-${i}` });
  Storage.snapshotRaw(memory[ACCOUNTS_KEY], { force: true });
  failMode = 'once';
  const buyOnce = Account.buyUpgrade('atk', 1);
  check('C10 첫 저장 실패 후 정리(백업·오래된 runId)하고 재시도해 성공', buyOnce.ok && Account.storageHealth().kind === 'compacted', `${buyOnce.reason || 'ok'} / ${Account.storageHealth().kind}`);
  check('C11 압축은 진행도를 지우지 않는다(강화 단계 유지)', Account.upgrades().atk >= 1);
  check('C12 압축 후에도 백업 스냅샷은 다시 만들 수 있다', Storage.snapshotRaw(memory[ACCOUNTS_KEY], { force: true }).ok);
}

// =====================================================================
console.log('\n===== D. 중복 지급 · 중복 청구 방지 =====');
{
  reset();
  Account.signUp('dupe', 'pass1234');
  const r1 = settle({ runId: 'run-1' });
  const g1 = Account.state().gold;
  const r2 = settle({ runId: 'run-1' });
  check('D1 같은 runId 두 번째 정산 차단 · 금전 1회만', r1.ok && !r2.ok && r2.reason === 'duplicate' && Account.state().gold === g1, `${g1} → ${Account.state().gold}`);
  Account.signOut();
  Account._internal.reload();
  Account.signIn('dupe', 'pass1234');
  const r3 = settle({ runId: 'run-1' });
  check('D2 새로고침(재읽기) 후에도 같은 runId 차단', !r3.ok && r3.reason === 'duplicate' && Account.state().gold === g1);

  const runsBefore = Account.state().stats.runs;
  for (let i = 2; i <= 46; i += 1) settle({ runId: `run-${i}` });
  check('D3 runId 40개 보관 · 최근 것은 계속 차단', Account._internal.current().runIds.length === 40 && settle({ runId: 'run-46' }).reason === 'duplicate', `${Account._internal.current().runIds.length}개`);
  const v1 = settle({ runId: 'victory-1', victory: true, pct: 100, stage: 'cow', difficulty: 'hard' });
  const gV1 = Account.state().gold;
  const v2 = settle({ runId: 'victory-2', victory: true, pct: 100, stage: 'cow', difficulty: 'hard' });
  check('D4 최초 클리어 보상은 한 번만', v1.firstClear === true && v2.firstClear === false && v2.firstClearGold === 0 && Account.state().gold - gV1 === v2.gold, `first ${v1.gold} / second ${v2.gold}`);
  check('D5 승리·판 수 통계가 두 번 모두 반영된다', Account.state().stats.runs === runsBefore + 47, `${Account.state().stats.runs}`);

  const pend = Account.challenges().filter((c) => c.done && !c.claimed);
  check('D6 도전과제 20종 중 달성분이 수령 대기로 남는다', pend.length > 0, `${pend.length}건`);
  const claimed = Account.claimChallenge(pend[0].id);
  const goldClaim = Account.state().gold;
  const again = Account.claimChallenge(pend[0].id);
  check('D7 도전과제 보상 두 번 수령 차단', claimed.ok && !again.ok && again.reason === 'claimed' && Account.state().gold === goldClaim, `${goldClaim}`);
  const all1 = Account.claimAllChallenges();
  const all2 = Account.claimAllChallenges();
  check('D8 일괄 수령 뒤 다시 수령 불가', (all1.ok || all1.reason === 'none') && (!all2.ok) && Account.challenges().every((c) => !c.done || c.claimed), `${all1.reason || all1.count} → ${all2.reason}`);

  // 강화 토큰
  reset();
  Account.signUp('token', 'pass1234');
  Account._internal.current().gold = 10000;
  settle({ runId: 'tk-seed', stage: 'hell', difficulty: 'easy', pct: 0 });
  const g0 = Account.state().gold;
  const b1 = Account.buyUpgrade('atk', 1, { token: 'tok-1' });
  const b2 = Account.buyUpgrade('atk', 1, { token: 'tok-1' });
  check('D9 같은 강화 토큰 재사용은 한 번만 차감', b1.ok && b2.duplicate === true && Account.state().gold === g0 - b1.spent && Account.upgrades().atk === 1, `${g0} → ${Account.state().gold} (spent ${b1.spent})`);
  const b3 = Account.buyUpgrade('atk', 1, { token: 'tok-2' });
  check('D10 새 토큰은 정상 구매', b3.ok && Account.upgrades().atk === 2, `lv ${Account.upgrades().atk}`);
  const bad = Account.buyUpgrade('atk', Number.NaN);
  check('D11 잘못된 수량(NaN)은 1강으로 보정', bad.ok && bad.added === 1, `added ${bad.added}`);
  const inf = Account.buyUpgrade('atk', Infinity);
  check('D12 무한/비정상 수량은 1강으로 보정(방어)', inf.ok && inf.added === 1, `added ${inf.added}`);

  // 판 계정 불일치
  reset();
  Account.signUp('owner', 'pass1234');
  const wrong = settle({ runId: 'other-acc', accountId: 'someoneelse' });
  check('D13 판을 시작한 계정과 다르면 정산 거부', !wrong.ok && wrong.reason === 'account-changed' && Account.state().gold === 0, wrong.reason);
  const right = settle({ runId: 'own-acc', accountId: 'owner' });
  check('D14 같은 계정이면 정상 정산', right.ok && right.gold > 0, `+${right.gold}`);
  check('D15 도감 최초 발견은 한 번만 알린다', (() => {
    const w = [{ id: 'multiShot', lv: 5, evo: true }];
    const a1 = settle({ runId: 'codex-1', weapons: w });
    const a2 = settle({ runId: 'codex-2', weapons: w });
    return a1.codexNews.weapons.length === 1 && a1.codexNews.evolutions.length === 1 && a2.codexNews.weapons.length === 0 && a2.codexNews.evolutions.length === 0;
  })());
}

// =====================================================================
console.log('\n===== E. 여러 탭 =====');
{
  reset();
  Account.signUp('tabuser', 'pass1234');
  settle({ runId: 'tab-1' });
  const doc = rawStore();
  const revBefore = doc[META].rev;
  // 다른 탭이 더 새 리비전으로 저장
  doc[META].rev += 1;
  doc.tabuser.gold = 5000;
  doc.tabuser.upgrades.def = 7;
  doc.tabuser.rev = (doc.tabuser.rev || 0) + 1;
  doc.tabuser.updatedAt = Date.now() + 1000;
  memory[ACCOUNTS_KEY] = JSON.stringify(doc);
  const buy = Account.buyUpgrade('def', 1);
  check('E1 쓰기 직전에 다른 탭의 최신 리비전을 흡수한다', buy.ok && buy.level === 8, `level ${buy.level}`);
  check('E2 다른 탭의 금전 위에 이번 변경이 얹힌다(덮어쓰지 않음)', buy.gold === 5000 - buy.spent, `${buy.gold} = 5000 − ${buy.spent}`);
  check('E3 저장 리비전이 증가한다', rawStore()[META].rev > revBefore + 1, `${revBefore} → ${rawStore()[META].rev}`);

  const goldNow = Account.state().gold;
  const doc2 = rawStore();
  doc2[META].rev += 1;
  doc2.tabuser.gold = goldNow + 250;
  doc2.tabuser.rev += 1;
  doc2.tabuser.updatedAt = Date.now() + 2000;
  memory[ACCOUNTS_KEY] = JSON.stringify(doc2);
  const run = settle({ runId: 'tab-2' });
  check('E4 다른 탭의 금전 + 이번 판 보상이 함께 남는다', run.ok && Account.state().gold === goldNow + 250 + run.gold, `${Account.state().gold} = ${goldNow} + 250 + ${run.gold}`);

  // 다른 탭이 추가한 계정은 유지
  const doc3 = rawStore();
  doc3[META].rev += 1;
  doc3.other = { schema: 4, hash: 'h', gold: 42, upgrades: { atk: 1, def: 0, hp: 0 }, rev: 1, updatedAt: Date.now() };
  memory[ACCOUNTS_KEY] = JSON.stringify(doc3);
  settle({ runId: 'tab-3' });
  check('E5 다른 탭이 만든 계정을 지우지 않는다', !!rawStore().other && rawStore().other.gold === 42, JSON.stringify(Object.keys(rawStore())));

  // 오래된 리비전은 최신을 덮지 않는다 — 이 탭이 더 새 상태를 들고 있을 때
  const latestGold = Account.state().gold;
  const latestRev = rawStore()[META].rev;
  const doc4 = rawStore();
  doc4[META].rev = Math.max(0, latestRev - 1);
  doc4.tabuser.gold = 1;
  doc4.tabuser.rev = 1;
  doc4.tabuser.updatedAt = 1;
  memory[ACCOUNTS_KEY] = JSON.stringify(doc4);
  const staleBuy = Account.buyUpgrade('hp', 1);
  check('E6 오래된 리비전의 저장이 최신 상태를 덮지 않는다', !staleBuy.ok || Account.state().gold === latestGold - staleBuy.spent, `gold ${Account.state().gold} (기대 ${latestGold - (staleBuy.spent || 0)})`);

  // storage 이벤트
  reset();
  Account.signUp('eventer', 'pass1234');
  settle({ runId: 'ev-1' });
  const handlers = [];
  globalThis.window = {
    addEventListener: (t, fn) => {
      if (t === 'storage') handlers.push(fn);
    },
    removeEventListener: (t, fn) => {
      const i = handlers.indexOf(fn);
      if (i >= 0) handlers.splice(i, 1);
    },
  };
  const off = Account.attachStorageSync();
  check('E7 storage 이벤트 리스너 등록', handlers.length === 1);
  const docE = rawStore();
  docE[META].rev += 1;
  docE.eventer.gold = 999;
  docE.eventer.rev += 1;
  docE.eventer.updatedAt = Date.now() + 500;
  memory[ACCOUNTS_KEY] = JSON.stringify(docE);
  handlers.forEach((fn) => fn({ key: ACCOUNTS_KEY }));
  check('E8 다른 탭 저장 이벤트 → 화면 상태(금전)가 따라온다', Account.state().gold === 999, `${Account.state().gold}`);
  memory[SESSION_KEY] = JSON.stringify({ id: 'eventer' });
  handlers.forEach((fn) => fn({ key: SESSION_KEY }));
  check('E9 세션 이벤트도 따라간다(로그인 유지)', Account.state().loggedIn && Account.state().id === 'eventer');
  off();
  check('E10 해제 함수가 리스너를 제거한다', handlers.length === 0);
  delete globalThis.window;
}

// =====================================================================
console.log('\n===== F. 도전과제 · 도감 무결성 =====');
{
  check('F1 도전과제 20종 · id 중복 없음', CH.CHALLENGES.length === 20 && new Set(CH.CHALLENGES.map((c) => c.id)).size === 20, `${CH.CHALLENGES.length}종`);
  check('F2 무기 도감 42칸(무기 18 · 초월 18 · 패시브 6)', CX.CODEX_TOTAL === 42 && CX.CODEX_WEAPON_IDS.length === 18 && CX.CODEX_PASSIVE_IDS.length === 6, `${CX.CODEX_TOTAL}칸`);
  reset();
  Account.signUp('integrity', 'pass1234');
  const weapons = CX.CODEX_WEAPON_IDS.slice(0, 18).map((id) => ({ id, lv: 5, evo: true }));
  const passives = Object.fromEntries(CX.CODEX_PASSIVE_IDS.map((id) => [id, 5]));
  const rw = settle({ runId: 'in-1', victory: true, weapons, passives });
  const sum = Account.state().codex;
  check('F3 한 판으로 무기 18·초월 18·패시브 6 기록', sum.weaponsSeen === 18 && sum.evolved === 18 && sum.passivesSeen === 6 && sum.discovered === 42, JSON.stringify(sum));
  check('F4 도감이 저장되고 다시 읽어도 42칸 유지', (Account._internal.reload(), Account.state().codex.discovered === 42), `${Account.state().codex.discovered}`);
  const doneIds = Account.challenges().filter((c) => c.done).map((c) => c.id);
  check('F5 도전과제 달성 상태가 저장·복원된다', doneIds.includes('firstVictory') && doneIds.includes('codexAllWeapons') && doneIds.includes('codexAllEvolutions') && doneIds.includes('heroAmazon'), `${doneIds.length}/20 (${doneIds.join(',')})`);
  check('F6 진행도가 목표를 넘지 않는다', Account.challenges().every((c) => c.progress.cur <= c.progress.goal), 'ok');

  // 내보내기 → 가져오기 후 정합
  const ex = Account.exportAccount();
  reset();
  Account.signUp('copy', 'pass1234');
  const im = Account.importAccount(ex.text);
  check('F7 내보내기/가져오기 후 도감 42칸·도전과제 20종 유지', im.ok && Account.state().codex.discovered === 42 && Account.challenges().length === 20, `${im.ok ? Account.state().codex.discovered : im.reason}`);
}

// =====================================================================
console.log('\n===== G. 내보내기 / 가져오기 =====');
{
  reset();
  Account.signUp('exporter', 'pass1234');
  settle({ runId: 'ex-1', victory: true });
  Account.buyUpgrade('atk', 2);
  const ex = Account.exportAccount();
  const body = JSON.parse(ex.text);
  G.export = ex;
  check('G1 내보내기 형식(봉투 · 버전 · 체크섬)', ex.ok && body.format === 'dark-survivors-save' && body.version === 4 && /^[0-9a-f]{8}$/.test(body.checksum) && body.checksumAlgo === 'fnv1a32', `${body.checksum}`);
  check('G2 비밀번호 해시·솔트가 파일에 없다', !ex.text.includes('"hash"') && !ex.text.includes('"salt"') && !ex.text.includes('"hashV"') && ex.containsPassword === false);
  check('G3 평문 비밀번호도 없다', !ex.text.includes('pass1234'));
  check('G4 파일 이름에 계정·날짜', /^dark-survivors-exporter-\d{8}\.json$/.test(ex.filename), ex.filename);
  const v = Account.validateImport(ex.text);
  check('G5 정상 파일 검증 통과 + 요약', v.ok && v.summary.gold === Account.state().gold && v.summary.upgrades.atk === 2, JSON.stringify(v.summary));
  check('G6 체크섬이 데이터와 일치', body.checksum === Storage.checksumOf(body.data));

  const tamper = (mut) => {
    const o = JSON.parse(ex.text);
    mut(o.data);
    o.checksum = Storage.checksumOf(o.data);
    return JSON.stringify(o);
  };
  check('G7 체크섬 변조 감지', (() => {
    const o = JSON.parse(ex.text);
    o.data.gold += 1000;
    return Account.validateImport(JSON.stringify(o)).reason === 'checksum';
  })());
  check('G8 음수 금전 거부', Account.validateImport(tamper((d) => { d.gold = -1; })).errors.some((e) => e.path === 'gold'));
  check('G9 과도한 금전 거부', Account.validateImport(tamper((d) => { d.gold = 9_999_999_999; })).errors.some((e) => e.path === 'gold'));
  check('G10 강화 상한 초과 거부', Account.validateImport(tamper((d) => { d.upgrades.atk = 101; })).errors.some((e) => e.path === 'upgrades.atk'));
  check('G11 진행도 100 초과 거부', Account.validateImport(tamper((d) => { d.records.forest.easy.bestPct = 200; })).errors.some((e) => e.path.includes('bestPct')));
  check('G12 알 수 없는 키 거부', Account.validateImport(tamper((d) => { d.cheat = true; })).errors.some((e) => e.path === 'cheat'));
  check('G13 알 수 없는 전장/난이도 거부', Account.validateImport(tamper((d) => { d.records.moon = { easy: d.records.forest.easy }; })).errors.some((e) => e.path.startsWith('records.moon')));
  check('G14 알 수 없는 도전과제/도감 id 거부', (() => {
    const a = Account.validateImport(tamper((d) => { d.challenges.hack = { done: true, claimed: false, doneAt: 0, claimedAt: 0 }; }));
    const b = Account.validateImport(tamper((d) => { d.codex.weapons.hack = { seen: true, seenAt: 0, maxLv: 5, maxAt: 0, evolvedAt: 0 }; }));
    return a.errors.some((e) => e.path.startsWith('challenges.hack')) && b.errors.some((e) => e.path.startsWith('codex.weapons.hack'));
  })());
  check('G15 달성하지 않은 보상을 수령 상태로 둘 수 없다', Account.validateImport(tamper((d) => { d.challenges.firstVictory = { done: false, claimed: true, doneAt: 0, claimedAt: 0 }; })).errors.length > 0);
  check('G16 runIds 41개 거부', Account.validateImport(tamper((d) => { d.runIds = Array.from({ length: 41 }, (_, i) => `r-${i}`); })).errors.some((e) => e.path === 'runIds'));
  check('G17 미래 버전 파일 거부', (() => {
    const o = JSON.parse(ex.text);
    o.version = 99;
    return Account.validateImport(JSON.stringify(o)).reason === 'future';
  })());
  check('G18 JSON이 아닌 파일 거부', Account.validateImport('hello').reason === 'parse');
  check('G19 빈 파일 거부', Account.validateImport('   ').reason === 'empty');
  check('G20 2MB 초과 거부', Account.validateImport('{"format":"x","pad":"' + 'a'.repeat(2 * 1024 * 1024 + 10) + '"}').reason === 'too-large');
  check('G21 내보내기 파일이 아닌 JSON 거부', Account.validateImport('{"a":1}').reason === 'format');

  // 검증 실패 시 기존 데이터 보호
  const before = { gold: Account.state().gold, up: Account.upgrades(), runs: Account.state().runs };
  const bad = Account.importAccount(tamper((d) => { d.gold = -1; }));
  const after = { gold: Account.state().gold, up: Account.upgrades(), runs: Account.state().runs };
  check('G22 검증 실패한 가져오기는 기존 데이터를 바꾸지 않는다', !bad.ok && JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));

  // 정상 가져오기 — 신원 유지, 진행도 교체
  const snapshot = JSON.parse(ex.text).data;
  const identBefore = Account._internal.current().hash;
  const imp = Account.importAccount(ex.text);
  const cur = Account._internal.current();
  check('G23 정상 가져오기 — 진행도 교체', imp.ok && cur.gold === snapshot.gold && cur.upgrades.atk === snapshot.upgrades.atk, `${imp.msg || imp.reason}`);
  check('G24 가져오기는 아이디·비밀번호를 그대로 둔다', cur.id === 'exporter' && cur.hash === identBefore && Account.state().loggedIn);
  check('G25 가져온 뒤에도 로그인·정산이 정상', (() => {
    Account.signOut();
    const ok = Account.signIn('exporter', 'pass1234').ok;
    const r = settle({ runId: 'after-import' });
    return ok && r.ok;
  })());

  // 저장 실패 시 가져오기 취소
  const goldKeep = Account.state().gold;
  failMode = 'quota';
  const impQ = Account.importAccount(ex.text);
  failMode = null;
  check('G26 가져오기 저장 실패 시 기존 데이터 유지', !impQ.ok && impQ.reason === 'storage' && Account.state().gold === goldKeep, `${impQ.reason} gold ${Account.state().gold}`);
}

// =====================================================================
console.log('\n===== H. 보안 =====');
{
  reset();
  Account.signUp('secure1', 'pass1234');
  const raw = memory[ACCOUNTS_KEY];
  const acc = Account._internal.current();
  H.acc = acc;
  check('H1 저장소 어디에도 평문 비밀번호가 없다', !raw.includes('pass1234'));
  check('H2 해시 64hex · 솔트 32hex · hashV 2 · 반복 ≥ 1000', /^[0-9a-f]{64}$/.test(acc.hash) && /^[0-9a-f]{32}$/.test(acc.salt) && acc.hashV === 2 && acc.hashRounds >= 1000, `rounds ${acc.hashRounds}`);
  check('H3 같은 비밀번호라도 계정마다 해시가 다르다(솔트)', (() => {
    Account.signOut();
    Account.signUp('secure2', 'pass1234');
    const b = Account._internal.current();
    return b.hash !== acc.hash && b.salt !== acc.salt;
  })());
  check('H4 잘못된 비밀번호 거부', !Account.signIn('secure1', 'wrongpw').ok && Account.signIn('secure1', 'pass1234').ok);
  check('H5 state()에 해시·솔트가 노출되지 않는다', (() => {
    const s = Account.state();
    const j = JSON.stringify(s);
    return !j.includes(acc.hash) && !j.includes(acc.salt) && s.hash === undefined && s.salt === undefined;
  })());
  check('H6 해시는 상태에 남지만 로그인 없이는 접근할 수 없다', (() => {
    Account.signOut();
    const s = Account.state();
    return s.loggedIn === false && !JSON.stringify(s).includes(acc.hash);
  })());

  // 구 해시 승격
  reset();
  memory[ACCOUNTS_KEY] = JSON.stringify({ old: { hash: Account.sha256Hex('dsv22$legacy99'), gold: 10, upgrades: { atk: 0, def: 0, hp: 0 } } });
  Account._internal.reload();
  const oldLogin = Account.signIn('old', 'legacy99');
  check('H7 구(솔트 없는) 해시도 로그인되고 새 형식으로 승격', oldLogin.ok && Account._internal.current().hashV === 2 && /^[0-9a-f]{32}$/.test(Account._internal.current().salt));

  // 프로토타입 오염
  reset();
  const protoPollution = JSON.stringify({
    __proto__: { polluted: true },
    constructor: { polluted: true },
    evil: { hash: Account.sha256Hex('dsv22$whatever-pw'), gold: 5, upgrades: { atk: 0, def: 0, hp: 0 }, __proto__: { x: 1 } },
  });
  memory[ACCOUNTS_KEY] = protoPollution;
  Account._internal.reload();
  check('H8 __proto__/constructor 키는 계정으로 등록되지 않는다', !Account._internal.raw().__proto__ && !Object.keys(Account._internal.raw()).includes('constructor') && Account._internal.raw().evil !== undefined, JSON.stringify(Object.keys(Account._internal.raw())));
  check('H9 Object.prototype이 오염되지 않는다', ({}).polluted === undefined && ({}).x === undefined);
  check('H10 아이디에 쓸 수 없는 문자 거부', !Account.signUp('bad id!', 'pass1234').ok && !Account.signUp('@meta', 'pass1234').ok);
  check('H11 빈/짧은 비밀번호 거부', !Account.signUp('shortpw', '123').ok);
  check('H12 계정 데이터에 알 수 없는 필드가 있어도 정산이 정상', (() => {
    const d = rawStore();
    d.evil = { ...d.evil, hacked: { deep: true }, gold: 100 };
    memory[ACCOUNTS_KEY] = JSON.stringify(d);
    Account._internal.reload();
    const ok = Account.signIn('evil', 'whatever-pw').ok;
    return ok && Account.state().gold === 100;
  })());
}

// =====================================================================
console.log('\n===== I. 화면 · 번들 계약 =====');
{
  const indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  const accountSrc = fs.readFileSync(path.join(ROOT, 'src/account.js'), 'utf8');
  const storageSrc = fs.readFileSync(path.join(ROOT, 'src/storage.js'), 'utf8');
  check('I1 저장 안내 요소가 홈에 있다', indexSrc.includes('id="storage-notice"') && indexSrc.includes('role="status"'));
  check('I2 계정 모달에 내보내기/가져오기 UI', indexSrc.includes('id="btn-export"') && indexSrc.includes('id="btn-import"') && indexSrc.includes('id="file-import"'));
  check('I3 내보내기 안내에 "비밀번호는 포함되지 않는다"', indexSrc.includes('비밀번호는 포함되지 않는다'));
  check('I4 디버그 API는 개발/플래그 빌드에서만 만든다', mainSrc.includes("import.meta.env.DEV") && mainSrc.includes("VITE_DS_DEBUG") && /if \(DEBUG_API\) window\.__ds = \{/.test(mainSrc));
  check('I5 테스트 전용 콘텐츠(testMode)도 게이트 안에 있다', /testMode: \(on = true\) => \{\s*if \(!DEBUG_API\)/.test(mainSrc));
  check('I6 정산에 판 시작 계정을 넘긴다', mainSrc.includes('accountId: runAccountId') && mainSrc.includes('runAccountId = Account.state().id'));
  check('I7 저장 상태를 화면이 구독한다', mainSrc.includes('Account.subscribeHealth(') && mainSrc.includes('renderStorageNotice'));
  check('I8 storage 이벤트 동기화를 부트에서 연결', mainSrc.includes('Account.attachStorageSync()'));
  check('I9 보안 한계가 코드 주석에 명시되어 있다', accountSrc.includes('로컬 계정(localStorage)은 서버 인증 계정이 아니다') && accountSrc.includes('치트 방지'));
  check('I10 저장 계층도 체크섬의 한계를 명시한다', storageSrc.includes('서명이나 위조 방지가 아니다'));
  check('I11 README에 PHASE F 변경점', fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').includes('PROJECT 2 PHASE F'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  // PROJECT 5 PHASE A — package.json 버전을 3.3.0으로 통일(이전 기대값 3.0.0). 검증 항목의 성격(스크립트 등록)은 그대로다.
  check('I12 버전 3.3.0 · 검증 스크립트 등록', pkg.version === '3.3.0' && pkg.scripts['verify:project2:f'] && pkg.scripts['verify:project2:f:prod'], pkg.version);
}

// =====================================================================
console.log('');
if (fail) {
  console.log(`실패 ${fail}건:`);
  for (const f of failures) console.log(' - ' + f);
}
console.log(`PROJECT2 PHASE F — ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
