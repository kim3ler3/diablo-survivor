// DARK SURVIVORS — PROJECT 2 PHASE C 검증 (보상 구조 · 중복 방지 · 도전과제 20종 · 무기 도감)
//
// Node에서 게임·계정 코드를 직접 돌려(DOM·오디오 스텁) 확인한다.
//   A. 보상 내역 — 기본/보스/난이도/전장/최초 클리어가 항목별로 계산되고 합계가 일치
//   B. 중복 방지 — 같은 runId 재정산 차단(새로고침 뒤에도), 최초 클리어 1회 제한, 중도 나가기는 배율 없음
//   C. 도전과제 — 20종 조건 판정 · 달성 저장 · 수령 1회 · 중복 수령 차단 · 수령 후 저장 유지
//   D. 무기 도감 — 18+18+6=42칸, 최초 획득/최고 레벨/초월 기록, 미발견 가림, 반복 판에서 중복 알림 없음
//   E. 게임 연결 — runId 발급, 실제 판 정산(승리·중도 나가기), settled 가드
//
// 사용: node scripts/verify-project2-phase-c.mjs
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
const memory = {};
globalThis.localStorage = {
  getItem: (k) => (k in memory ? memory[k] : null),
  setItem: (k, v) => { memory[k] = String(v); },
  removeItem: (k) => { delete memory[k]; },
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { Game } = await import(path.join(ROOT, 'src/game.js'));
const Account = await import(path.join(ROOT, 'src/account.js'));
const R = await import(path.join(ROOT, 'src/rewards.js'));
const CH = await import(path.join(ROOT, 'src/challenges.js'));
const CX = await import(path.join(ROOT, 'src/codex.js'));
const data = await import(path.join(ROOT, 'src/data.js'));

let pass = 0;
let fail = 0;
const lines = [];
function check(name, cond, detail = '') {
  if (cond) pass++; else fail++;
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
}

// ---------- A. 보상 내역 ----------
const easyWin = R.rewardBreakdown({ pct: 100, victory: true, difficulty: 'easy', stage: 'forest', firstClear: false });
check('A1 쉬움·숲 승리 = 100 + 보스 60', easyWin.gold === 160 && easyWin.base === 100 && easyWin.boss === 60, `${easyWin.gold}`);
check('A2 난이도·전장 배율 1이면 추가 항목 없음', easyWin.difficultyBonus === 0 && easyWin.stageBonus === 0 && easyWin.lines.length === 2);
const hardCow = R.rewardBreakdown({ pct: 100, victory: true, difficulty: 'hard', stage: 'cow', firstClear: false });
check('A3 어려움·카우 승리 = (100+60)×1.6×1.3', hardCow.gold === Math.round(160 * 1.6 * 1.3), `${hardCow.gold}`);
check('A4 항목 합 = 합계', hardCow.lines.reduce((s, l) => s + l.gold, 0) === hardCow.gold, hardCow.lines.map((l) => `${l.kind}:${l.gold}`).join(' '));
check('A5 난이도 보너스 = 소계×0.6', hardCow.difficultyBonus === 96, `${hardCow.difficultyBonus}`);
check('A6 전장 보너스 = 차액', hardCow.stageBonus === hardCow.gold - 160 - 96, `${hardCow.stageBonus}`);
const order = ['easy', 'normal', 'hard'].map((d) => R.rewardBreakdown({ pct: 90, victory: true, difficulty: d, stage: 'forest' }).gold);
check('A7 난이도가 높을수록 보상이 크다(쉬움<보통<어려움)', order[0] < order[1] && order[1] < order[2], order.join(' < '));
const stageOrder = ['forest', 'hell', 'cow'].map((s) => R.rewardBreakdown({ pct: 90, victory: true, difficulty: 'normal', stage: s }).gold);
check('A8 전장이 어려울수록 보상이 크다', stageOrder[0] < stageOrder[1] && stageOrder[1] < stageOrder[2], stageOrder.join(' < '));
const win100 = R.rewardBreakdown({ pct: 100, victory: true, difficulty: 'easy', stage: 'forest' });
const lose99 = R.rewardBreakdown({ pct: 99, victory: false, difficulty: 'easy', stage: 'forest' });
const win90 = R.rewardBreakdown({ pct: 90, victory: true, difficulty: 'easy', stage: 'forest' });
check('A9 99% 패배(99) < 90% 승리(150)', lose99.gold === 99 && win90.gold === 150, `${lose99.gold} vs ${win90.gold}`);
check('A10 진행도 차이 외에 보스 보상이 승리를 만든다', win100.gold - lose99.gold === 61, `${win100.gold - lose99.gold}`);
const quitHard = R.rewardBreakdown({ pct: 90, quit: true, difficulty: 'hard', stage: 'cow' });
check('A11 중도 나가기 = 진행도만(배율·보스 없음)', quitHard.gold === 90 && quitHard.difficultyMul === 1 && quitHard.stageMul === 1 && quitHard.boss === 0, `${quitHard.gold}`);
check('A12 중도 나가기가 죽는 것보다 이득이 아니다', quitHard.gold <= R.rewardBreakdown({ pct: 90, difficulty: 'hard', stage: 'cow' }).gold, `${quitHard.gold} ≤ ${R.rewardBreakdown({ pct: 90, difficulty: 'hard', stage: 'cow' }).gold}`);
const first = R.rewardBreakdown({ pct: 100, victory: true, difficulty: 'easy', stage: 'forest', firstClear: true });
check('A13 최초 클리어 보너스 +150', first.gold === 310 && first.firstClear === 150, `${first.gold}`);
check('A14 최초 클리어는 승리에만', R.rewardBreakdown({ pct: 100, quit: true, firstClear: true }).firstClear === 0);
check('A15 진행도 0 클리어 불가(0%는 0금전)', R.rewardBreakdown({ pct: 0 }).gold === 0);

// ---------- B. 중복 방지 (계정) ----------
Account._internal.reset();
Account.signUp('phasec', '1234');
const s0 = Account.state().gold;
const runA = Account.settleRun({ runId: 'r-100', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 120, level: 18, time: 200, hero: 'amazon' });
check('B1 첫 정산 성공', runA.ok && runA.gold === 310, `${runA.gold}`);
const goldAfterA = Account.state().gold;
const runA2 = Account.settleRun({ runId: 'r-100', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 120, level: 18, time: 200, hero: 'amazon' });
check('B2 같은 runId 재정산 차단', !runA2.ok && runA2.reason === 'duplicate' && runA2.gold === 0, JSON.stringify(runA2).slice(0, 90));
check('B3 중복 정산은 금전을 늘리지 않는다', Account.state().gold === goldAfterA, `${goldAfterA}`);
Account._internal.reload();
const runA3 = Account.settleRun({ runId: 'r-100', stage: 'forest', difficulty: 'easy', pct: 100, victory: true });
check('B4 새로고침(저장소 재로드) 뒤에도 중복 차단', !runA3.ok && runA3.reason === 'duplicate', JSON.stringify(runA3).slice(0, 80));
const runB = Account.settleRun({ runId: 'r-101', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 200, level: 20, time: 210, hero: 'amazon' });
check('B5 다른 runId는 정상 정산', runB.ok && runB.gold > 0, `${runB.gold}`);
check('B6 최초 클리어 보너스는 1회만', runA.firstClear === true && runB.firstClear === false && runB.gold === 160, `첫 ${runA.gold} / 다음 ${runB.gold}`);
const runC = Account.settleRun({ runId: 'r-102', stage: 'hell', difficulty: 'hard', pct: 90, victory: false, kills: 90, level: 14, time: 165, hero: 'amazon' });
check('B7 패배도 진행도 보상 지급(난이도·전장 배율 포함)', runC.ok && runC.gold === Math.round(90 * 1.6 * 1.15), `${runC.gold} (90×1.6×1.15)`);
const runD = Account.settleRun({ runId: 'r-103', stage: 'cow', difficulty: 'hard', pct: 95, quit: true });
check('B8 중도 나가기 정산 = 진행도만', runD.ok && runD.gold === 95 && runD.quit === true, `${runD.gold}`);
const runE = Account.settleRun({ stage: 'cow', difficulty: 'easy', pct: 50 });
check('B9 runId 없는 정산도 동작(구 API 호환)', runE.ok && runE.gold === Math.round(50 * 1.3), `${runE.gold} (50×1.3)`);

// ---------- C. 도전과제 ----------
check('C1 도전과제 20종(15~20 범위)', CH.CHALLENGES.length >= 15 && CH.CHALLENGES.length <= 20, `${CH.CHALLENGES.length}`);
check('C2 도전과제 id 중복 없음', new Set(CH.CHALLENGES.map((c) => c.id)).size === CH.CHALLENGES.length);
check('C3 보상 금전 합계 3,660', CH.CHALLENGE_TOTAL_GOLD === 3660, `${CH.CHALLENGE_TOTAL_GOLD}`);

// 조건별 시나리오 — 필요한 상태만 심고 evaluate 한 번으로 판정
function scenario(name, mutate, expectId) {
  Account._internal.reset();
  Account.signUp('sc', '1234');
  const acc = Account._internal.current();
  mutate(acc);
  const done = CH.evaluateChallenges(acc).map((c) => c.id);
  check(`C4 ${name}`, done.includes(expectId), `달성 ${done.join(',') || '-'}`);
}
scenario('첫 승리', (a) => { a.stats.victories = 1; }, 'firstVictory');
scenario('숲 클리어', (a) => { a.records.forest = { easy: { cleared: true } }; }, 'clearForest');
scenario('지옥 클리어', (a) => { a.records.hell = { normal: { cleared: true } }; }, 'clearHell');
scenario('카우 클리어', (a) => { a.records.cow = { hard: { cleared: true } }; }, 'clearCow');
scenario('세 전장 클리어', (a) => { a.records = { forest: { easy: { cleared: true } }, hell: { easy: { cleared: true } }, cow: { easy: { cleared: true } } }; }, 'allStages');
scenario('어려움 클리어', (a) => { a.records.hell = { hard: { cleared: true } }; }, 'clearHard');
scenario('어려움 세 전장', (a) => { a.records = { forest: { hard: { cleared: true } }, hell: { hard: { cleared: true } }, cow: { hard: { cleared: true } } }; }, 'clearHardAll');
scenario('아마존 클리어', (a) => { a.stats.byHero.amazon.victories = 1; }, 'heroAmazon');
scenario('소서리스 클리어', (a) => { a.stats.byHero.sorceress.victories = 1; }, 'heroSorceress');
scenario('바바리안 클리어', (a) => { a.stats.byHero.barbarian.victories = 1; }, 'heroBarbarian');
scenario('세 직업 클리어', (a) => { for (const h of ['amazon', 'sorceress', 'barbarian']) a.stats.byHero[h].victories = 1; }, 'allHeroes');
scenario('삼중 초월 클리어', (a) => { a.stats.threeEvoWins = 1; }, 'evolveThree');
scenario('무기 18종 수집', (a) => { for (const id of CX.CODEX_WEAPON_IDS) a.codex.weapons[id] = { seen: true, maxLv: 1 }; }, 'codexAllWeapons');
scenario('초월 18종', (a) => { for (const id of CX.CODEX_WEAPON_IDS) a.codex.weapons[id] = { seen: true, maxLv: 5, evolvedAt: 1 }; }, 'codexAllEvolutions');
scenario('500 처치', (a) => { a.stats.bestKills = 500; }, 'kill500');
scenario('1,000 처치', (a) => { a.stats.bestKills = 1000; }, 'kill1000');
scenario('디아블로 격파', (a) => { a.stats.bosses.diablo = 1; }, 'bossDiablo');
scenario('카우 킹 격파', (a) => { a.stats.bosses.cowKing = 1; }, 'bossCowKing');
scenario('보스 6종 격파', (a) => { for (const b of ['andariel', 'duriel', 'diablo', 'mephisto', 'baal', 'cowKing']) a.stats.bosses[b] = 1; }, 'bossAll');
scenario('0강 클리어', (a) => { a.stats.zeroUpgradeWins = 1; }, 'zeroUpgradeWin');

// 미달성은 달성되지 않는다
Account._internal.reset();
Account.signUp('neg', '1234');
const none = CH.evaluateChallenges(Account._internal.current());
check('C5 아무 기록 없으면 0개 달성', none.length === 0, `${none.length}`);
const lockedClaim = Account.claimChallenge('firstVictory');
check('C6 미달성 보상 수령 차단', !lockedClaim.ok && lockedClaim.reason === 'locked', JSON.stringify(lockedClaim).slice(0, 80));

// 실제 정산으로 달성 → 수령 → 중복 수령 차단
Account._internal.reset();
Account.signUp('claim', '1234');
const settleWin = Account.settleRun({ runId: 'c-1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 900, level: 30, time: 220, hero: 'amazon', perm: { atk: 0, def: 0, hp: 0 }, weapons: [{ id: 'multiShot', lv: 5, evo: true }, { id: 'piercer', lv: 5, evo: true }, { id: 'arrowstorm', lv: 5, evo: true }], bosses: ['andariel', 'duriel', 'diablo'], passives: { projectiles: 1, attackPower: 1, magnet: 1 } });
const doneIds = settleWin.challenges.map((c) => c.id);
check('C7 승리 한 판으로 여러 도전과제 달성 기록', doneIds.length >= 5, doneIds.join(','));
const goldBeforeClaim = Account.state().gold;
const claim1 = Account.claimChallenge('firstVictory');
check('C8 보상 수령 성공(+100)', claim1.ok && claim1.gold === 100 && Account.state().gold === goldBeforeClaim + 100, `${claim1.gold}`);
const claim2 = Account.claimChallenge('firstVictory');
check('C9 같은 보상 재수령 차단', !claim2.ok && claim2.reason === 'claimed' && Account.state().gold === goldBeforeClaim + 100, JSON.stringify(claim2).slice(0, 80));
Account._internal.reload();
const claim3 = Account.claimChallenge('firstVictory');
check('C10 새로고침 뒤에도 재수령 차단', !claim3.ok && claim3.reason === 'claimed', JSON.stringify(claim3).slice(0, 70));
const viewAfter = Account.challenges().find((c) => c.id === 'firstVictory');
check('C11 수령 상태가 계정에 저장', viewAfter.done && viewAfter.claimed && viewAfter.claimedAt > 0, JSON.stringify(viewAfter));
const allRes = Account.claimAllChallenges();
const pendingLeft = Account.challenges().filter((c) => c.done && !c.claimed).length;
check('C12 남은 보상 모두 수령', allRes.ok && pendingLeft === 0, `${allRes.count}건 ${allRes.gold}금전`);
const allRes2 = Account.claimAllChallenges();
check('C13 모두 수령 뒤 재수령 차단', !allRes2.ok && allRes2.reason === 'none');
const before = Account.state().gold;
const unknown = Account.claimChallenge('no-such');
check('C14 없는 도전과제 차단', !unknown.ok && unknown.reason === 'unknown' && Account.state().gold === before);

// 진행도 — 계정에 저장되고 판마다 늘어난다
Account._internal.reset();
Account.signUp('prog', '1234');
Account.settleRun({ runId: 'pg-1', stage: 'forest', difficulty: 'easy', pct: 40, victory: false, kills: 320, level: 8, time: 90, hero: 'amazon' });
const pg1 = Account.challenges().find((c) => c.id === 'kill500').progress;
check('C15 진행도가 계정에 저장된다(처치 320 / 500)', pg1.cur === 320 && pg1.goal === 500, JSON.stringify(pg1));
Account.settleRun({ runId: 'pg-2', stage: 'forest', difficulty: 'easy', pct: 40, victory: false, kills: 410, level: 9, time: 95, hero: 'amazon' });
const pg2 = Account.challenges().find((c) => c.id === 'kill500').progress;
check('C16 다음 판에서 진행도가 갱신된다(410 / 500)', pg2.cur === 410 && pg2.goal === 500, JSON.stringify(pg2));
Account._internal.reload();
const pg3 = Account.challenges().find((c) => c.id === 'kill500').progress;
check('C17 새로고침 뒤에도 진행도가 유지된다', pg3.cur === 410 && pg3.goal === 500, JSON.stringify(pg3));
const pgWeapon = Account.challenges().find((c) => c.id === 'codexAllEvolutions').progress;
check('C18 초월 진행도는 18칸 기준', pgWeapon.goal === 18, JSON.stringify(pgWeapon));

// ---------- D. 무기 도감 ----------
check('D1 도감 칸 = 18 + 18 + 6 = 42', CX.CODEX_TOTAL === 42 && CX.CODEX_WEAPON_IDS.length === 18 && CX.CODEX_PASSIVE_IDS.length === 6, `${CX.CODEX_TOTAL}`);
const activeWeapons = data.ACTIVE_WEAPON_IDS;
check('D2 활성 무기 18종과 도감 대상이 일치', activeWeapons.length === 18 && activeWeapons.every((id) => CX.CODEX_WEAPON_IDS.includes(id)), `${activeWeapons.length}`);
check('D3 패시브 6종 모두 도감에 있다', data.PASSIVE_IDS.every((id) => CX.CODEX_PASSIVE_IDS.includes(id)));

Account._internal.reset();
Account.signUp('codex', '1234');
const cx0 = Account.codex();
check('D4 새 계정은 전부 미발견(이름 가림)', cx0.summary.discovered === 0 && cx0.weapons.every((w) => w.seen === false && w.name === '???'), `${cx0.summary.discovered}/42`);
const r1 = Account.settleRun({ runId: 'x-1', stage: 'forest', difficulty: 'easy', pct: 60, kills: 40, level: 10, time: 120, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 3, evo: false }, { id: 'piercer', lv: 5, evo: false }], passives: { projectiles: 2 } });
check('D5 첫 판에서 무기 2종·패시브 1종 기록', r1.codexNews.weapons.length === 2 && r1.codexNews.passives.length === 1, JSON.stringify(r1.codexNews));
const cx1 = Account.codex();
const ms = cx1.weapons.find((w) => w.id === 'multiShot');
const pc = cx1.weapons.find((w) => w.id === 'piercer');
check('D6 최고 레벨 기록(Lv.3 / Lv.5)', ms.maxLv === 3 && pc.maxLv === 5, `${ms.maxLv} / ${pc.maxLv}`);
check('D7 획득 무기는 이름·역할·공격 방식 표시', ms.seen && ms.name === '멀티플 샷' && ms.style.length > 0 && ms.role.length > 0, `${ms.name} · ${ms.style}`);
check('D8 초월 조건 문구', ms.condition.includes('Lv.5') && ms.condition.includes('연사'), ms.condition);
check('D9 미획득 무기는 여전히 가려진다', cx1.weapons.find((w) => w.id === 'meteor').seen === false);
const r2 = Account.settleRun({ runId: 'x-2', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 100, level: 20, time: 200, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }], passives: { projectiles: 5 } });
check('D10 같은 무기 재등장은 새 발견이 아니다', r2.codexNews.weapons.length === 0 && r2.codexNews.evolutions.length === 1, JSON.stringify(r2.codexNews));
const cx2 = Account.codex();
check('D11 최고 레벨이 5로 갱신', cx2.weapons.find((w) => w.id === 'multiShot').maxLv === 5);
check('D12 초월 기록(초월 완료, 초월 칸 달성)', cx2.weapons.find((w) => w.id === 'multiShot').evolved === true && cx2.evolutions.find((e) => e.weaponId === 'multiShot').done === true);
check('D13 미달성 초월은 가려진다', cx2.evolutions.find((e) => e.weaponId === 'meteor').done === false && cx2.evolutions.find((e) => e.weaponId === 'meteor').name === '???');
Account._internal.reload();
const cx3 = Account.codex();
check('D14 도감이 저장·복원된다', cx3.summary.weaponsSeen === 2 && cx3.summary.evolved === 1 && cx3.summary.passivesSeen === 1, JSON.stringify(cx3.summary));
check('D15 패시브 최고 레벨 기록(Lv.5)', cx3.passives.find((p) => p.id === 'projectiles').lv === 5);

// ---------- E. 게임 연결 ----------
function newGame() {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.hooks = {};
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.start('amazon', 'forest', 'easy');
  return g;
}
const g1 = newGame();
const g2 = newGame();
check('E1 판마다 runId가 다르다', !!g1.runId && !!g2.runId && g1.runId !== g2.runId, `${g1.runId} / ${g2.runId}`);
g1.debug.spawnBoss('andariel');
g1.debug.killBoss();
check('E2 보스 처치가 판 정보에 남는다', g1.runInfo('dead').bosses.includes('andariel'), JSON.stringify(g1.runInfo('dead').bosses));

Account._internal.reset();
Account.signUp('play', '1234');
g1.debug.complete();
const info = g1.runSettledInfo;
const settled = Account.settleRun({ ...info, stage: info.stage.id, difficulty: info.difficulty.id, hero: info.hero.id });
check('E3 실제 승리 판 정산에 보스 보상 포함', settled.ok && settled.boss === 60 && settled.victory === true && settled.lines.some((l) => l.kind === 'boss'), settled.lines.map((l) => `${l.kind}:${l.gold}`).join(' '));
check('E4 실제 판 runId가 정산에 쓰인다', settled.runId === g1.runId && info.runId === g1.runId, `${settled.runId}`);
const dupInfo = Account.settleRun({ ...info, stage: info.stage.id, difficulty: info.difficulty.id, hero: info.hero.id });
check('E5 같은 판 정보 재정산 차단', !dupInfo.ok && dupInfo.reason === 'duplicate');
check('E6 endRun은 한 번만(settled 가드)', g1.endRun(true) === false && g1.settled === true);

Account._internal.reset();
Account.signUp('quit', '1234');
const gq = newGame();
gq.debug.setTime(150);
const quitOk = gq.quitRun();
const qinfo = gq.runSettledInfo;
const qsettle = Account.settleRun({ ...qinfo, stage: qinfo.stage.id, difficulty: qinfo.difficulty.id, hero: qinfo.hero.id });
check('E7 중도 나가기 정산은 진행도만', quitOk && qsettle.quit === true && qsettle.gold === 83, `${qsettle.gold} (150/180 = 83%)`);
check('E8 중도 나가기 뒤 다시 나갈 수 없다', gq.quitRun() === false);

// ---------- 결과 ----------
const suite = `PROJECT2 PHASE C — ${pass}/${pass + fail}`;
globalThis.console.log(`\n${suite}`);
import('node:fs').then((fs) => {
  fs.mkdirSync('/workspace/reports/ds-project2', { recursive: true });
  fs.writeFileSync('/workspace/reports/ds-project2/verify-phase-c.log', `# ${suite}\n` + lines.join('\n') + '\n');
  process.exit(fail ? 1 : 0);
});
