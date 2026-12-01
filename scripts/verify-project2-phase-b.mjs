// DARK SURVIVORS — PROJECT 2 PHASE B 검증 (영구 성장 곡선 · 비용 곡선 · 계정 호환 · 전투 반영)
//
// Node에서 게임 코드를 직접 돌려(DOM·오디오 스텁) 확인한다.
//   A. 성장 곡선 — 0/25/50/75/100강의 실제 보너스, 단조 증가, 1강 증분 체감(수확 체감)
//   B. 비용 곡선 — 단계별 비용 15→65, 총액 4,000/12,000금전, 단조 증가
//   C. 계정 — 가입·구매·상한·금전 부족·100강 총액, v2.2 저장 포맷 호환(강화 단계·금전·기록 보존)
//   D. 전투 반영 — Game.permBonus와 계정 곡선이 같은 값, 받는 피해·최대 체력·공격 배율 실측
//   E. 무기 선택 보존 — 영구 강화가 한 판 카드 성장(분노 5픽 +50%)을 압도하지 않는다
//
// 사용: node scripts/verify-project2-phase-b.mjs
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const anode = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: param() });
globalThis.AudioContext = class {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.destination = anode(); this.state = 'running'; }
  createGain() { return anode(); }
  createBuffer(c, l) { return { getChannelData: () => new Float32Array(l) }; }
  createBufferSource() { const n = anode(); n.buffer = null; n.playbackRate = param(); n.start = () => {}; n.stop = () => {}; return n; }
  createOscillator() { const n = anode(); n.start = () => {}; n.stop = () => {}; return n; }
  createBiquadFilter() { return anode(); }
  createWaveShaper() { return anode(); }
  createConvolver() { return anode(); }
  createDynamicsCompressor() { return anode(); }
  createStereoPanner() { return anode(); }
  createDelay() { return anode(); }
  createAnalyser() { return anode(); }
  resume() {}
};
// 실제로 값을 기억하는 localStorage 스텁(계정 저장/복원을 그대로 검사한다)
const memory = {};
globalThis.localStorage = {
  getItem: (k) => (k in memory ? memory[k] : null),
  setItem: (k, v) => { memory[k] = String(v); },
  removeItem: (k) => { delete memory[k]; },
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { Game } = await import(path.join(ROOT, 'src/game.js'));
const Account = await import(path.join(ROOT, 'src/account.js'));
const S = await import(path.join(ROOT, 'src/stats.js'));

let pass = 0;
let fail = 0;
const lines = [];
function check(name, cond, detail = '') {
  if (cond) pass++; else fail++;
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ---------- A. 성장 곡선 ----------
const LV = [0, 25, 50, 75, 100];
const bonus = LV.map((lv) => S.statBonus(lv));
check('A1 0강 보너스 0%', near(bonus[0], 0), `${bonus[0]}`);
check('A2 25강 +22.5%', near(bonus[1], 0.225, 1e-12), `${(bonus[1] * 100).toFixed(4)}%`);
check('A3 50강 +40.0%', near(bonus[2], 0.4, 1e-12), `${(bonus[2] * 100).toFixed(4)}%`);
check('A4 75강 +52.5%', near(bonus[3], 0.525, 1e-12), `${(bonus[3] * 100).toFixed(4)}%`);
check('A5 100강 +60.0% (기존 +100%에서 압축)', near(bonus[4], 0.6, 1e-12), `${(bonus[4] * 100).toFixed(4)}%`);
check('A6 100강이 기존(×2.0)보다 낮다', S.statMul(100) < 2, `×${S.statMul(100).toFixed(3)}`);

let mono = true;
for (let lv = 1; lv <= S.MAX_UPGRADE; lv++) if (S.statBonus(lv) <= S.statBonus(lv - 1)) mono = false;
check('A7 1~100강 단조 증가', mono);

const gains = [];
for (let lv = 0; lv < 100; lv++) gains.push(S.statBonus(lv + 1) - S.statBonus(lv));
let dec = true;
for (let i = 1; i < gains.length; i++) if (gains[i] > gains[i - 1] + 1e-15) dec = false;
check('A8 1강 증분이 단조 감소(수확 체감)', dec, `첫 ${(gains[0] * 100).toFixed(2)}% → 마지막 ${(gains[99] * 100).toFixed(2)}%`);
check('A9 초반 1강 ≈ +1.00%', Math.abs(gains[0] - 0.01) < 0.0001, `${(gains[0] * 100).toFixed(3)}%`);
check('A10 100강 근처 1강 ≈ +0.20%', Math.abs(gains[99] - 0.002) < 0.0005, `${(gains[99] * 100).toFixed(3)}%`);
check('A11 초반이 후반보다 큰 증분(체감 확인)', gains[0] > gains[99] * 3, `${(gains[0] / gains[99]).toFixed(2)}배`);

check('A12 방어 100강 피해 ×0.625 (경감 37.5%)', near(S.damageTakenMul(100), 0.625) && near(S.damageReductionPct(100), 37.5), `×${S.damageTakenMul(100).toFixed(4)} · ${S.damageReductionPct(100).toFixed(2)}%`);
check('A13 방어 0강 피해 ×1.000', near(S.damageTakenMul(0), 1));
check('A14 공·체·방이 같은 곡선을 쓴다', near(S.bonusOf({ atk: 50, def: 50, hp: 50 }).atkMul, S.bonusOf({ atk: 50, def: 50, hp: 50 }).hpMul) && near(S.bonusOf({ def: 50 }).defMul, S.damageTakenMul(50)));
check('A15 상한 초과 입력은 100강으로 클램프', near(S.statBonus(130), S.statBonus(100)) && S.clampLevel(-5) === 0);

// ---------- B. 비용 곡선 ----------
check('B1 0→1강 15금전', S.upgradeCost(0) === 15, `${S.upgradeCost(0)}`);
check('B2 99→100강 74금전', S.upgradeCost(99) === 74, `${S.upgradeCost(99)}`);
let costMono = true;
for (let lv = 1; lv <= 99; lv++) if (S.upgradeCost(lv) < S.upgradeCost(lv - 1)) costMono = false;
check('B3 비용 단조 증가(후반이 비싸다)', costMono);
check('B4 항목 100강 총액 4,470금전', S.upgradeTotalCost() === 4470, `${S.upgradeTotalCost()}`);
check('B5 3항목 300강 총액 13,410금전', S.upgradeGrandTotal() === 13410, `${S.upgradeGrandTotal()}`);
const sum10 = Array.from({ length: 10 }, (_, i) => S.upgradeCost(i)).reduce((a, b) => a + b, 0);
check('B6 0→10강 묶음 비용이 개별 합과 같다', S.upgradeCostTotal(0, 10) === sum10, `${S.upgradeCostTotal(0, 10)} vs ${sum10}`);
check('B7 상한을 넘는 묶음 구매는 상한까지만 계산', S.upgradeCostTotal(95, 10) === S.upgradeCostTotal(95, 5), `${S.upgradeCostTotal(95, 10)}`);

// ---------- C. 계정 ----------
Account._internal.reset();
Account.signUp('phaseb', '1234');
const accRaw = Account._internal.current();
check('C1 계정 저장 스키마 v4(PHASE F — v3 저장본은 읽을 때 자동 이전)', accRaw.schema === 4 && accRaw.stats && accRaw.codex && accRaw.challenges, `schema ${accRaw.schema}`);

const poor = Account.buyUpgrade('atk', 1);
check('C2 금전 0으로 구매 차단', !poor.ok && poor.reason === 'gold', JSON.stringify(poor).slice(0, 90));

// 금전을 넣고 단계별 비용을 그대로 지불하는지
accRaw.gold = 500;
Account.settleRun({ runId: 'seed-1', stage: 'forest', difficulty: 'easy', pct: 0, victory: false }); // 저장 경로 태우기
const startGold = Account.state().gold;
const b1 = Account.buyUpgrade('atk', 1);
check('C3 1강 구매 15금전', b1.ok && b1.spent === 15 && b1.level === 1, `spent ${b1.spent} lv ${b1.level}`);
const b2 = Account.buyUpgrade('atk', 1);
check('C4 2강 구매 16금전(비용 상승)', b2.ok && b2.spent === 16 && b2.level === 2, `spent ${b2.spent}`);
check('C5 금전이 정확히 차감', Account.state().gold === startGold - 15 - 16, `${Account.state().gold} (기대 ${startGold - 31})`);

Account._internal.current().gold = 20000;
const toMax = Account.buyUpgrade('def', 100);
const upsAfter = Account.upgrades();
check('C6 100강까지 묶음 구매', toMax.ok && upsAfter.def === 100, `def ${upsAfter.def} spent ${toMax.spent}`);
check('C7 100강 총액 4,470금전', toMax.spent === 4470, `${toMax.spent}`);
const over = Account.buyUpgrade('def', 1);
check('C8 100강 초과 구매 차단', !over.ok && over.reason === 'max', JSON.stringify(over).slice(0, 80));
const partial = Account.buyUpgrade('hp', 200);
check('C9 상한을 넘는 요청은 남은 만큼만(100강)', partial.ok && Account.upgrades().hp === 100, `hp ${Account.upgrades().hp}`);

// v2.2 저장 포맷 호환 — 예전 계정(강화 100/40/10, 금전 777, 기록 포함)을 그대로 읽는다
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
const store = JSON.parse(memory[Account._internal.keys.ACCOUNTS_KEY]);
store.olduser = legacy.olduser;
memory[Account._internal.keys.ACCOUNTS_KEY] = JSON.stringify(store);
Account.signOut();
Account._internal.reload(); // 새로고침 — 저장소에서 다시 읽어 정규화한다
const back = Account.signIn('olduser', 'pass1234');
const st = Account.state();
check('C10 구버전 계정 로그인', back.ok, back.msg);
check('C11 강화 단계 보존(100/40/10)', st.upgrades.atk === 100 && st.upgrades.def === 40 && st.upgrades.hp === 10, JSON.stringify(st.upgrades));
check('C12 금전 보존(777)', st.gold === 777, `${st.gold}`);
check('C13 기록 보존 + 통계 소급 복원', st.records.forest.easy.cleared && st.stats.victories === 6 && st.stats.runs === 12, `victories ${st.stats.victories} runs ${st.stats.runs}`);
check('C14 100강 계정의 새 보너스 ×1.60', near(st.bonus.atkMul, 1.6), `×${st.bonus.atkMul}`);
check('C15 구버전 기록으로 도전과제 소급 달성', (() => {
  const before = Account.challenges().filter((c) => c.done).length;
  Account.settleRun({ runId: 'legacy-1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 10, level: 5, time: 200, hero: 'amazon' });
  const after = Account.challenges().filter((c) => c.done).length;
  return after > before;
})(), `달성 ${Account.challenges().filter((c) => c.done).length}/20`);

// ---------- D. 전투 반영 ----------
function newGame(perm) {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.hooks = {};
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.setPermanent(perm || { atk: 0, def: 0, hp: 0 });
  g.start('amazon', 'forest', 'easy');
  return g;
}
Account.signOut();
const g0 = newGame({ atk: 0, def: 0, hp: 0 });
const g100 = newGame({ atk: 100, def: 100, hp: 100 });
const pb0 = g0.permBonus();
const pb100 = g100.permBonus();
check('D1 0강: 공 ×1.00 · 체 ×1.00 · 피해 ×1.000', near(pb0.atkMul, 1) && near(pb0.hpMul, 1) && near(pb0.defMul, 1), JSON.stringify(pb0));
check('D2 100강: 공 ×1.60 · 체 ×1.60 · 피해 ×0.625', near(pb100.atkMul, 1.6) && near(pb100.hpMul, 1.6) && near(pb100.defMul, 0.625), JSON.stringify(pb100));
check('D3 Game 곡선 = 계정 곡선(단일 기준)', [0, 25, 50, 75, 100].every((lv) => null === null && newGame({ atk: lv, def: lv, hp: lv }).permBonus().atkMul === Account.statMul(lv)));
const hp0 = g0.player.maxHp;
const hp100 = g100.player.maxHp;
check('D4 체력 100강 → 최대 체력 ×1.60', Math.abs(hp100 / hp0 - 1.6) < 0.02, `${hp0} → ${hp100}`);
const d0 = g0.debug.hurtTake(100);
const d100 = g100.debug.hurtTake(100);
check('D5 방어 100강 → 받는 피해 정확히 ×0.625', Math.abs(d100 - 62.5) < 0.01, `100 → ${d100}`);
check('D6 0강 피해는 그대로', Math.abs(d0 - 100) < 0.01, `${d0}`);
check('D7 공격 배율이 실제 피해에 반영', Math.abs(g100.player.dmgMult / g0.player.dmgMult - 1.6) < 0.001, `${g0.player.dmgMult.toFixed(3)} → ${g100.player.dmgMult.toFixed(3)}`);
check('D8 0~100강 사이 25강 실측(+22.5%)', (() => {
  const g25 = newGame({ atk: 25, def: 25, hp: 25 });
  return Math.abs(g25.permBonus().atkMul - 1.225) < 1e-12;
})());

// ---------- E. 무기 선택 가치 보존 ----------
const cardGrowth = 0.5; // 분노 5픽 = +50%
check('E1 만강 성장(+60%)이 한 판 카드 성장(분노 5픽 +50%)을 크게 앞서지 않는다', S.statBonus(100) <= 0.6 && S.statBonus(100) / cardGrowth <= 1.25, `${(S.statBonus(100) * 100).toFixed(0)}% vs ${(cardGrowth * 100).toFixed(0)}%`);
check('E2 50강(+40%)은 분노 5픽(+50%)보다 작다', S.statBonus(50) < cardGrowth, `${(S.statBonus(50) * 100).toFixed(0)}%`);
check('E3 25강(+22.5%)은 카드 2픽(+20%) 수준', Math.abs(S.statBonus(25) - 0.2) < 0.05, `${(S.statBonus(25) * 100).toFixed(1)}%`);

// ---------- 결과 ----------
const suite = `PROJECT2 PHASE B — ${pass}/${pass + fail}`;
fs.mkdirSync('/workspace/reports/ds-project2', { recursive: true });
fs.writeFileSync('/workspace/reports/ds-project2/verify-phase-b.log', `# ${suite}\n` + lines.join('\n') + '\n');
console.log(`\n${suite}`);
// 이 환경의 게임 코드는 오디오 노드 등 열린 핸들 때문에 스스로 종료하지 않는다 — 결과를 남기고 명시적으로 끝낸다
process.exit(fail ? 1 : 0);
