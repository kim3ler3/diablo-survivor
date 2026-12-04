// DARK SURVIVORS — PROJECT 1 · PHASE G 통합 최종 검증 (v2.9.0)
//
// PHASE A~F 전체를 한 번에 관통하는 통합 검증. 브리프의 전수 항목을 그대로 검사한다.
//   A. 콘텐츠 계약 — 직업 3종 · 일반 18종 & 초월 18종 · 패시브 6종(3/3/3/3/3/3) ·
//      직업별 10조합(총 30) · 스테이지 3 · 난이도 3 · 보스 6종 패턴 · 슬롯 3+HUD 9
//   B. 보스 대기열 & 패턴 — 예정 시각·대기열·처치 후 승계·전조→발동→빈틈·즉발 피해 없음
//   C. 최종 보스 & 진행도 — 처치 전 99% 상한(전 구간 스캔) / 처치 시 100% / 실제 시간 기록
//   D. 실제 플레이 — 3직업 봇 생존(180초 초과 포함) · 배속 일관성 · 영구강화
//   E. 보상 & 저장 데이터 호환 — v2.2 계정 포맷 · 1% = 1금전 · 영구강화 100강 · 구버전 선택값
//   F. 30조합 전투 스모크 — 직업별 10조합 × 12초, 크래시 0 · 피해/처치 기록
//   G. PHASE D/E/F 회귀 — 밸런스 사양표 · 공간 인덱스 전수 일치 · 업데이트 시간 예산
//   H. 빌드 — dist 산출물 · 버전 2.9.0 · 번들 크기
//
// 사용: node scripts/verify-project1.mjs            (전체)
//       node scripts/verify-project1.mjs --fast     (F 30조합·D 장기 생존 축약)
import fs from 'node:fs';
import path from 'node:path';

// ---------- DOM/오디오/저장소 스텁 ----------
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
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
  setItem: (k, v) => { store.set(String(k), String(v)); },
  removeItem: (k) => { store.delete(String(k)); },
  clear: () => store.clear(),
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FAST = process.argv.includes('--fast');
const data = await import(path.join(ROOT, 'src/data.js'));
const { Game } = await import(path.join(ROOT, 'src/game.js'));
const { createWeapon } = await import(path.join(ROOT, 'src/weapons.js'));
const account = await import(path.join(ROOT, 'src/account.js'));
const { EnemyGrid } = await import(path.join(ROOT, 'src/spatial.js'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
const VERSION = '3.3.0';

const W = data.WEAPONS;
let pass = 0;
let fail = 0;
const rows = [];
const failures = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (ok) pass++; else { fail++; failures.push(name); }
  const line = `${ok ? 'PASS' : 'FAIL'} ${name}${detail !== '' ? ' — ' + detail : ''}`;
  rows.push(line);
  console.log(line);
}
function section(t) { console.log(`\n===== ${t} =====`); rows.push(`\n## ${t}`); }
function note(t) { console.log(`  · ${t}`); }

// 고정 난수 — 같은 실행이면 같은 전투
const mulberry32 = (a) => function () {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let rngState = 20261201;
function gameRng() {
  rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
Math.random = gameRng;

const newGame = () => {
  const g = new Game({ draw() {} }, {});
  g.setViewport(390, 844);
  g.spawnParticle = () => {};
  g.setDamageMode('off');
  g.setPermanent({ atk: 0, def: 0, hp: 0 });
  g.hooks.onLevelUp = () => {};
  return g;
};
const combosFor = (heroId) => {
  const ws = data.weaponsFor(heroId);
  const start = data.HEROES.find((h) => h.id === heroId).weapon;
  const rest = ws.filter((id) => id !== start);
  const out = [];
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) out.push([start, rest[i], rest[j]]);
  return out;
};

// =====================================================================
section('A. 콘텐츠 계약');
{
  const heroes = data.ACTIVE_HERO_IDS.slice().sort();
  check('활성 직업 정확히 3종 (amazon·sorceress·barbarian)', heroes.join(',') === 'amazon,barbarian,sorceress', heroes.join(','));
  const off = data.HEROES.filter((h) => h.enabled === false).map((h) => h.id).sort();
  check('비활성 2직업(성기사·강령술사) 데이터 보존 · enabled=false', off.join(',') === 'necromancer,paladin', off.join(','));
  check('비활성 직업은 새 판을 시작할 수 없다(활성 목록에서 제외)', !data.isHeroEnabled('paladin') && !data.isHeroEnabled('necromancer') && data.resolveHeroId('paladin') !== 'paladin', data.resolveHeroId('paladin'));

  const perHero = data.ACTIVE_HERO_IDS.map((h) => `${h}:${data.weaponsFor(h).length}`);
  check('일반 무기 18종 — 직업별 6종', data.ACTIVE_WEAPON_IDS.length === 18 && data.ACTIVE_HERO_IDS.every((h) => data.weaponsFor(h).length === 6), perHero.join(' '));

  const evoBad = data.ACTIVE_WEAPON_IDS.filter((id) => !W[id].evo || !W[id].evo.name || !W[id].evoStats || W[id].evo.name === W[id].name);
  check('초월 무기 18종 — 이름·성능(evoStats)이 모두 정의', evoBad.length === 0, evoBad.join(',') || '18/18');
  const lv5 = data.ACTIVE_WEAPON_IDS.filter((id) => !(Number(W[id].levels?.[4]?.dmg) > 0));
  check('18종 모두 Lv.5 수치 정의(밸런스 계산 가능)', lv5.length === 0, lv5.join(',') || '18/18');

  const counts = {};
  for (const id of data.ACTIVE_WEAPON_IDS) counts[W[id].passive] = (counts[W[id].passive] || 0) + 1;
  const pc = data.PASSIVE_IDS.map((p) => counts[p] || 0);
  check('패시브 6종 · 활성 18종과 정확히 3/3/3/3/3/3', data.PASSIVE_IDS.length === 6 && pc.every((v) => v === 3) && pc.reduce((a, b) => a + b, 0) === 18, data.PASSIVE_IDS.map((p) => `${data.PASSIVES[p].name}:${counts[p] || 0}`).join(' · '));
  check('초월 조건 = 무기 Lv.5 + 짝 패시브 Lv.1 (연결 하나로만 판정)', data.ACTIVE_WEAPON_IDS.every((id) => typeof W[id].passive === 'string' && data.PASSIVES[W[id].passive]));

  const all = [];
  for (const h of data.ACTIVE_HERO_IDS) all.push(...combosFor(h).map((c) => [h, ...c]));
  const uniq = new Set(all.map((c) => c.join('|')));
  check('직업별 10조합(C(5,2)) × 3직업 = 30조합 · 중복 없음', all.length === 30 && uniq.size === 30 && data.ACTIVE_HERO_IDS.every((h) => combosFor(h).length === 10), `${all.length}조합 / 고유 ${uniq.size}`);
  check('모든 조합이 3무기(시작 무기 포함) · 서로 다른 무기', all.every((c) => new Set(c.slice(1)).size === 3 && c[1] !== c[2] && c[2] !== c[3]));

  check('무기 3슬롯 + 패시브 6 = HUD 9칸', data.MAX_WEAPONS === 3 && data.MAX_PASSIVES === 6 && data.MAX_WEAPONS + data.MAX_PASSIVES === 9, `${data.MAX_WEAPONS}+${data.MAX_PASSIVES}`);

  check('스테이지 3종 · 180초 · 보스 3마리(60/120/180초) · 최종 보스 = 마지막', data.STAGES.length === 3 && data.STAGES.every((s) => s.duration === 180 && s.bosses.length === 3 && s.bossAt.join(',') === '60,120,180' && s.final === s.bosses[2]), data.STAGES.map((s) => `${s.id}:${s.bosses.join('>')}`).join(' / '));

  const d = data.DIFFICULTIES;
  const mono = (k) => d.every((x, i) => i === 0 || x[k] >= d[i - 1][k]);
  check('난이도 3종 — hp·dmg·spawn·gold 배율이 쉬움→보통→어려움 단조 증가', d.length === 3 && ['hpMul', 'dmgMul', 'spawnMul', 'goldMul'].every(mono) && d[0].hpMul === 1 && d[2].hpMul > d[1].hpMul, d.map((x) => `${x.id} hp×${x.hpMul} dmg×${x.dmgMul} spawn×${x.spawnMul} gold×${x.goldMul}`).join(' / '));

  const bosses = Object.values(data.BOSSES);
  const patBad = bosses.filter((b) => !b.pattern || !Array.isArray(b.pattern.attacks) || b.pattern.attacks.length < 2 || b.pattern.attacks.some((a) => !(a.warn > 0) || a.active === undefined || a.recover === undefined));
  check('보스 6종 — 각 2개 이상 패턴, 모두 전조(warn)·발동(active)·빈틈(recover) 보유', bosses.length === 6 && patBad.length === 0, patBad.map((b) => b.id).join(',') || bosses.map((b) => `${b.id}(${b.style})`).join(' · '));
}

// =====================================================================
section('B. 보스 대기열 & 패턴');
{
  const queueOk = data.STAGES.every((s) => {
    const g = newGame();
    g.start('barbarian', s.id, 'easy');
    const log = [];
    g.debug.spawnScheduled(0);
    log.push(g.boss && g.boss.typeId);
    g.debug.killBoss();
    g.debug.step(0.1);
    g.debug.spawnScheduled(1);
    log.push(g.boss && g.boss.typeId);
    return log.join('>') === s.bosses.slice(0, 2).join('>');
  });
  check('스테이지별 보스 등장 순서가 데이터와 일치', queueOk, data.STAGES.map((s) => `${s.id}:${s.bosses.join('>')}`).join(' / '));

  // 60초 보스 생존 상태로 120초 도달 → 대기열 등록, 중복 스폰 없음
  const g = newGame();
  g.start('sorceress', 'forest', 'easy');
  g.debug.god();
  g.debug.step(60.5);
  const b1 = g.boss;
  if (b1) { b1.hp = 1e9; b1.maxHp = 1e9; }
  g.debug.step(60);
  check('보스 생존 중 120초 도달 — 중복 스폰 없음(활성 보스 1마리)', g.boss && b1 && g.boss.id === b1.id && g.boss.typeId === 'andariel', `boss=${g.boss && g.boss.typeId} count=${g.bossCount}`);
  check('120초 보스가 대기열에 등록(벨로그)', g.bossQueue.length === 1 && g.bossQueue[0].id === 'duriel', JSON.stringify(g.bossQueueInfo()));
  g.debug.killBoss();
  g.debug.step(0.3);
  check('처치 직후 — 다음 보스는 아직 대기', !g.boss && g.bossQueue.length === 1, `${g.bossStatus} queue=${g.bossQueue.length}`);
  g.debug.step(3.5);
  check('대기하던 보스가 처치 후 등장(승계)', !!g.boss && g.boss.typeId === 'duriel' && g.bossQueue.length === 0, `boss=${g.boss && g.boss.typeId}`);

  // 6종 보스 패턴 — 전조 후 발동, 2종 공격 모두 1회 이상
  const bosses = Object.values(data.BOSSES);
  const patRows = [];
  let patFail = 0;
  for (const def of bosses) {
    const p = newGame();
    p.start('barbarian', 'forest', 'easy');
    p.debug.god();
    p.spawnBoss(def.id);
    const b = p.boss;
    if (b) b.aiT = 0.2;
    const fired = [];
    const telegraphSeen = [];
    const origBegin = p.beginBossAttack.bind(p);
    p.beginBossAttack = (bb, atk) => {
      const before = { tell: !!bb.tell, tg: p.telegraphs.length, ring: p.bossRings.length };
      const r = origBegin(bb, atk);
      telegraphSeen.push({ kind: atk.kind, warn: atk.warn, after: { tell: !!bb.tell, tg: p.telegraphs.length, ring: p.bossRings.length }, before });
      return r;
    };
    const origFire = p.fireBossAttack.bind(p);
    p.fireBossAttack = (bb) => {
      const cur = bb.cur ? bb.cur.kind : null;
      const snap = { eb: p.eBullets.length, hz: p.hazards.length, en: p.enemies.length, ring: p.bossRings.length, dash: !!bb.dash };
      const r = origFire(bb);
      fired.push({ kind: cur, count: bb.cur ? bb.cur.count || 0 : 0, before: snap, after: { eb: p.eBullets.length, hz: p.hazards.length, en: p.enemies.length, ring: p.bossRings.length, dash: !!bb.dash } });
      return r;
    };
    for (let i = 0; i < 60 * 26; i++) {
      if (p.phase !== 'playing') break;
      p.player.moveX = Math.cos(i / 90); p.player.moveY = Math.sin(i / 90);
      p.update(1 / 60);
    }
    // 공격 종류별로 '실제로 무엇이 생겼는가'를 확인한다
    //  charge=돌진 상태, barrage/volley=적 탄환, nova=확산 고리, summon=몹, zone/slam=전조 원(피해는 전조 발동 시)
    const evidence = (f) => {
      switch (f.kind) {
        case 'charge': return f.after.dash;
        case 'barrage':
        case 'volley': return f.after.eb - f.before.eb >= Math.max(1, f.count);
        case 'nova': return f.after.ring > f.before.ring;
        case 'summon': return f.after.en - f.before.en >= Math.max(1, f.count);
        case 'zone':
        case 'slam': return true; // 전조 원이 begin 단계에서 깔린다(아래 tells 검사)
        default: return true;
      }
    };
    const kinds = new Set(fired.map((f) => f.kind));
    const want = new Set(def.pattern.attacks.map((a) => a.kind));
    const effects = fired.every(evidence);
    // PHASE D — 전조와 발동을 순서대로 짝지어 검사한다.
    //   (기존: telegraphSeen.length === fired.length) 측정 구간(26초)이 끝나는 순간 '전조 중인' 공격이 하나 남을 수 있어
    //   길이 동등 비교는 컷오프 위상에 따라 흔들렸다. 이제 발동한 공격마다 그 직전 전조가 있었는지를 짝으로 확인하고,
    //   미완료 전조는 최대 1개까지만 허용한다(2개 이상이면 전조만 쌓이고 발동이 없다는 뜻이므로 실패).
    const tells = telegraphSeen.length - fired.length <= 1 && fired.every((f, i) => {
      const t = telegraphSeen[i];
      return !!t && t.kind === f.kind && t.warn > 0 && t.after.tell && (t.kind === 'zone' || t.kind === 'slam' ? t.after.tg > t.before.tg : true);
    });
    const ok = [...want].every((k) => kinds.has(k)) && fired.length >= 2 && effects && tells;
    if (!ok) patFail++;
    patRows.push(`${def.id}:${[...kinds].join('+')}(${fired.length}회)${ok ? '' : '✗'}`);
  }
  check('6종 보스 — 전조(warn>0·표식) 후 2종 패턴이 실제 효과(탄환·장판·소환·돌진·확산)를 냄', patFail === 0, patRows.join(' · '));

  // 최종 보스 처치 → 대기열 비움 · 100%
  const f = newGame();
  f.start('barbarian', 'cow', 'easy');
  f.debug.god();
  f.debug.spawnScheduled(2);
  f.debug.step(0.5);
  check('최종 보스(모르그) 등장 · finalPhase', !!f.boss && f.boss.typeId === 'cowKing' && f.finalPhase && f.finalBossId === 'cowKing', `${f.boss && f.boss.typeId}`);
  f.debug.killBoss();
  f.debug.step(0.3);
  check('최종 보스 처치 → finalBossDefeated · 대기열 비움 · 진행도 100%', f.finalBossDefeated && f.bossQueue.length === 0 && f.runProgress() === 100, `pct=${f.runProgress()} status=${f.bossStatus}`);
}

// =====================================================================
section('C. 최종 보스 처치 · 진행도 100% (처치 전 99% 상한)');
{
  // 0~200초 전 구간 스캔: 최종 보스 등장 전에는 100%가 나오지 않는다
  const g = newGame();
  g.start('amazon', 'forest', 'easy');
  g.debug.god();
  const pcts = [];
  let over = 0;
  for (let i = 0; i < 60 * 200; i++) {
    g.update(1 / 60);
    const pct = g.runProgress();
    pcts.push(pct);
    if (!g.finalBossDefeated && pct > 99) over++;
  }
  const maxPct = Math.max(...pcts);
  check('180초 초과 생존(200초) — 처치 전 진행도 최대 99%', over === 0 && maxPct === 99 && g.time > 180, `time=${g.time.toFixed(1)} max=${maxPct}% 위반=${over}`);
  check('200초 동안 100%는 한 번도 나오지 않는다', pcts.every((v) => v <= 99), `최대 ${maxPct}%`);

  // 예정대로 60/120/180초 보스를 모두 잡아 최종 보스까지 진행
  const f = newGame();
  f.start('amazon', 'forest', 'easy');
  f.debug.god();
  f.debug.step(61);
  const first = f.boss && f.boss.typeId;
  f.debug.killBoss(); f.debug.step(0.3);
  f.debug.step(60);
  const second = f.boss && f.boss.typeId;
  f.debug.killBoss(); f.debug.step(0.3);
  f.debug.step(60);
  check('60·120·180초 보스가 예정대로 순서 등장(라스→벨로그→카르가스)', first === 'andariel' && second === 'duriel' && f.boss && f.boss.typeId === 'diablo', `${first}>${second}>${f.boss && f.boss.typeId} @${f.time.toFixed(1)}초`);
  check('최종 보스는 180초에 등장하고 그 전에는 100%가 없다', f.finalPhase && f.finalBossId === 'diablo' && f.runProgress() <= 99, `t=${f.time.toFixed(1)} pct=${f.runProgress()}%`);

  // 실제 처치 → 100%
  f.debug.killBoss();
  f.debug.step(0.2);
  check('최종 보스 실제 처치 후 진행도 100%', f.finalBossDefeated && f.runProgress() === 100, `pct=${f.runProgress()}% · t=${f.time.toFixed(1)}`);

  // 실제 시간은 stage.duration(180)으로 자르지 않는다
  const info = f.runSettledInfo || f.runInfo('victory');
  check('결과 기록의 실제 플레이 시간이 180초를 넘는다(자르지 않음)', info.time > 180 && info.rawTime > 180 && info.time === info.rawTime, `time=${info.time.toFixed(1)} raw=${info.rawTime.toFixed(1)}`);
  check('결과 기록에 무기·패시브·진행도·DPS가 함께 남는다', Array.isArray(info.weapons) && info.weapons.length >= 1 && info.passives && info.pct === 100 && info.dps >= 0, `weapons=${info.weapons.length} pct=${info.pct} dps=${info.dps}`);

  // 중도 나가기 / 사망도 99% 이하
  const q = newGame();
  q.start('sorceress', 'hell', 'normal');
  q.debug.god();
  q.debug.step(150);
  q.debug.quit();
  const qi = q.runSettledInfo || q.runInfo('quit');
  check('중도 나가기 진행도 ≤ 99% (보스 처치 전)', qi.pct <= 99 && qi.quit === true, `pct=${qi.pct} time=${qi.time.toFixed(1)}`);
  const dead = newGame();
  dead.start('barbarian', 'forest', 'easy');
  dead.debug.step(30);
  dead.debug.hurt(1e9);
  dead.debug.step(0.2);
  const di = dead.runSettledInfo || dead.runInfo('dead');
  check('사망 진행도 ≤ 99% · 사망 시간 기록', di.pct <= 99 && di.victory === false && di.time >= 29.5, `pct=${di.pct} time=${di.time.toFixed(1)} phase=${dead.phase}`);
}

// =====================================================================
section('D. 실제 플레이 (180초 초과 생존 · 배속 · 영구강화)');
{
  // 카이팅 봇 — 실제 스폰·보스가 도는 판을 무적 없이 플레이
  function botRun(hero, diff, seed, maxSec = 240) {
    rngState = seed;
    const g = new Game({ draw() {} }, {});
    g.setViewport(390, 844);
    g.spawnParticle = () => {};
    g.setDamageMode('off');
    g.setPermanent({ atk: 0, def: 0, hp: 0 });
    g.start(hero, 'forest', diff);
    const R = g.hero.weapon === 'whirlwind' ? 96 : 300;
    const botRng = mulberry32(seed ^ 0x9e3779b9);
    const orbit = botRng() < 0.5 ? -1 : 1;
    let picks = 0;
    while ((g.phase === 'playing' || g.phase === 'levelup') && g.time < maxSec) {
      while (g.levelQueue > 0 && picks++ < 160) {
        const ch = g.buildChoices(3, false);
        const score = (c) => (c.kind === 'evolve' ? 1000 : c.kind === 'weaponUp' && c.id === g.hero.weapon ? 910 : c.kind === 'weaponNew' ? 700 : c.kind === 'weaponUp' ? 500 : c.kind === 'heal' ? (g.player.hp / g.player.maxHp < 0.45 ? 450 : 60) : c.kind === 'passiveUp' ? 200 : 100);
        const card = ch.reduce((best, c) => (score(c) > score(best) ? c : best), ch[0]);
        g.phase = 'levelup';
        g.applyCard(card);
      }
      if (g.phase !== 'playing') break;
      const p = g.player;
      let fx = 0; let fy = 0;
      if (p.x < 300) fx += 1.2; if (p.x > 2500) fx -= 1.2;
      if (p.y < 300) fy += 1.2; if (p.y > 1900) fy -= 1.2;
      let nd = 1e9; let nx = 0; let ny = 0;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < nd) { nd = d; nx = e.x - p.x; ny = e.y - p.y; }
      }
      if (nd < 1e8) {
        const ux = nx / (nd || 1); const uy = ny / (nd || 1);
        if (nd < R * 0.85) { fx -= ux * 1.7; fy -= uy * 1.7; }
        else if (nd > R * 1.45) { fx += ux * 0.9; fy += uy * 0.9; }
        fx += -uy * orbit * 0.9; fy += ux * orbit * 0.9;
      }
      for (const hz of g.hazards) {
        if (hz.friendly) continue;
        const dx = p.x - hz.x; const dy = p.y - hz.y; const d = Math.hypot(dx, dy) || 1;
        if (d < hz.r + 40) { fx += (dx / d) * 2.2; fy += (dy / d) * 2.2; }
      }
      p.moveX = fx; p.moveY = fy;
      g.update(1 / 60);
    }
    return { hero, end: g.finalBossDefeated ? 'victory' : g.phase === 'dead' ? 'dead' : 'timeout', t: g.time, lv: g.player.level, kills: g.kills, pct: g.runProgress(), info: g.runSettledInfo };
  }
  const runs = [];
  for (const [i, hero] of ['amazon', 'sorceress', 'barbarian'].entries()) runs.push(botRun(hero, 'easy', 4242 + i * 97, FAST ? 200 : 240));
  const maxT = Math.max(...runs.map((r) => r.t));
  note(runs.map((r) => `${r.hero} ${r.end} ${r.t.toFixed(1)}초 Lv${r.lv} ${r.kills}처치 ${r.pct}%`).join(' · '));
  check('3직업 실제 생존 플레이 — 3판 모두 90초 이상 진행', runs.every((r) => r.t >= 90 && r.kills > 0), runs.map((r) => Math.round(r.t)).join('/'));
  check('180초 초과 생존 1판 이상 · 그 판의 결과에 실제 시간이 남는다', runs.some((r) => r.t > 180) && runs.filter((r) => r.t > 180).every((r) => !r.info || r.info.time > 180), `최장 ${maxT.toFixed(1)}초`);

  // 배속 — 게임 시간 ×3
  // 실제 프레임 루프와 같은 방식 — 3배속은 한 프레임에 3스텝을 돌린다
  // 같은 조건의 고정 표적 링에서 1배속/3배속 비교 — 표적 수가 일정해야 시간당 피해가 비교된다
  function speedRun(speed) {
    rngState = 999;
    const g = newGame();
    g.start('amazon', 'forest', 'easy');
    g.debug.god();
    g.player.xpNext = 1e9;
    let eid = 50000;
    const put = () => {
      g.enemies.length = 0;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.enemies.push({
          id: eid++, typeId: 'fallen', def: data.MOBS.fallen, x: g.player.x + Math.cos(a) * 170, y: g.player.y + Math.sin(a) * 170,
          r: 16, size: 44, hp: 1e9, maxHp: 1e9, speed: 0, dmg: 0, xp: 0, gold: 0, elite: false, boss: false, flash: 0, atkT: 1e9,
          slowT: 0, slow: 0, stun: 0, knockX: 0, knockY: 0, angle: 0, bob: 0, spawnT: 0, dead: false,
        });
      }
    };
    put();
    for (let i = 0; i < 60 * 20; i++) {
      if (g.phase !== 'playing') break;
      if (g.enemies.length !== 6) put();
      for (let k = 0; k < speed; k++) { if (g.phase !== 'playing') break; g.update(1 / 60); }
    }
    return { t: g.time, dmg: g.totalDamage };
  }
  const r1 = speedRun(1);
  const r3 = speedRun(3);
  check('1배속 vs 3배속 — 같은 실제 시간에 게임 시간 3배', Math.abs(r3.t / r1.t - 3) < 0.15 && Math.abs(r3.dmg / Math.max(1, r1.dmg) / 3 - 1) < 0.2, `시간 ×${(r3.t / r1.t).toFixed(2)} · 초당 피해 편차 ${((r3.dmg / r1.dmg / 3 - 1) * 100).toFixed(1)}%`);

  // 영구강화 0/50/100
  const perms = [0, 50, 100].map((lv) => {
    const g = newGame();
    g.setPermanent({ atk: lv, def: lv, hp: lv });
    g.start('sorceress', 'forest', 'easy');
    return { lv, atk: g.permBonus().atkMul, maxHp: g.player.maxHp, defRed: g.permBonus().defReductionPct };
  });
    // PROJECT 2 PHASE B — 곡선: 0강 ×1.00 / 50강 ×1.40 / 100강 ×1.60(수확 체감)
  check('영구강화 0·50·100강이 공격력·체력·방어에 반영(100강 = ×1.60)', perms[0].atk === 1 && Math.abs(perms[1].atk - 1.4) < 1e-9 && Math.abs(perms[2].atk - 1.6) < 1e-9 && perms[2].maxHp > perms[1].maxHp && perms[2].maxHp > perms[0].maxHp && perms[2].defRed > perms[1].defRed, perms.map((p) => `${p.lv}강 atk×${p.atk.toFixed(2)} hp ${Math.round(p.maxHp)} 감소 ${p.defRed.toFixed(0)}%`).join(' / '));
}

// =====================================================================
section('E. 보상 & 기존 저장 데이터 호환');
{
  // v2.2 초기 포맷(records·runs 없음, upgrades 일부 누락) 로드
  const legacy = {
    olduser: { hash: 'deadbeef', gold: 120, upgrades: { atk: 7 } },
    legacy2: { hash: 'cafe', gold: '88', upgrades: { atk: 300, def: -4, hp: 12 }, records: { forest: { easy: { bestPct: 77, bestKills: 900 } } } },
  };
  store.clear();
  store.set('diablo_survivor_v22_accounts', JSON.stringify(legacy));
  store.set('diablo_survivor_v22_session', JSON.stringify({ id: 'olduser' }));
  account._internal.reset();
  store.set('diablo_survivor_v22_accounts', JSON.stringify(legacy));
  store.set('diablo_survivor_v22_session', JSON.stringify({ id: 'olduser' }));
  const st0 = account.init();
  check('v2.2 계정 포맷(필드 누락) 그대로 로드 — 로그인 유지 · 업그레이드 정규화', st0.loggedIn === true && st0.id === 'olduser' && st0.gold === 120 && st0.upgrades.atk === 7 && st0.upgrades.def === 0 && st0.upgrades.hp === 0, JSON.stringify(st0.upgrades));
  const raw = account._internal.raw();
  check('범위 밖 값(강화 300·-4)은 상한/하한으로 정규화', raw.legacy2.upgrades.atk === 100 && raw.legacy2.upgrades.def === 0 && raw.legacy2.upgrades.hp === 12 && raw.legacy2.records.forest.easy.bestPct === 77, JSON.stringify(raw.legacy2.upgrades));

  const s1 = account.settleRun({ stage: 'forest', difficulty: 'easy', pct: 99, kills: 1200, level: 24, time: 195 });
  check('정산 — 진행도 1% = 1금전 (99% → +99)', s1.ok && s1.gold === 99 && s1.totalGold === 219, `+${s1.gold} → ${s1.totalGold}`);
  check('정산 기록 — 실제 시간(195초)·처치·레벨이 기록에 남는다', account.recordFor('forest', 'easy').bestTime === 195 && account.recordFor('forest', 'easy').bestKills === 1200, JSON.stringify(account.recordFor('forest', 'easy')));
  const s2 = account.settleRun({ stage: 'hell', difficulty: 'hard', pct: 100, victory: true, kills: 3000, level: 30, time: 260 });
    // PROJECT 2 PHASE C — (진행도 100 + 보스 60) × 어려움 1.6 × 지옥 1.15 = 294, + 최초 클리어 150 = 444
  check('100% 승리 정산 — +444금전(보스·난이도·전장·최초 클리어) · cleared 표시', s2.gold === 444 && s2.cleared === true && s2.victory === true && s2.boss === 60 && s2.firstClear === true, JSON.stringify({ gold: s2.gold, lines: s2.lines }));
  check('bestPct 100 은 진행도 상한을 넘지 않는다', account.recordFor('hell', 'hard').bestPct === 100);

  account._internal.reset();
  store.clear();
  store.set('diablo_survivor_v22_accounts', JSON.stringify({ u: { hash: 'h', gold: 10000, upgrades: { atk: 0 } } }));
  store.set('diablo_survivor_v22_session', JSON.stringify({ id: 'u' }));
  account.init();
  const buy = account.buyUpgrade('atk', 3);
  const buy2 = account.buyUpgrade('atk', 200);
  const ups = account.upgrades();
    // PROJECT 2 PHASE B — 비용 곡선: 0→3강 15+16+16=47, 3→100강 3,953 (총 4,000)
  check('영구강화 — 비용 곡선(0→3강 47금전 · 만강 4,470금전) · 상한 · 초과 구매 차단', buy.ok && buy.spent === 47 && buy2.ok && buy2.added === 97 && ups.atk === 100 && account.state().gold === 10000 - 4470, `${JSON.stringify(buy)} · atk=${ups.atk} gold=${account.state().gold}`);
  check('100강 = 공격 ×1.60 · 피해 ×0.625(37.5% 경감)', Math.abs(account.statMul(100) - 1.6) < 1e-9 && Math.abs(account.damageTakenMul(100) - 0.625) < 1e-9);

  // 구버전 선택값 (비활성 직업 / 피해표시 모드)
  store.clear();
  store.set('diablo-survivor-hero', JSON.stringify('paladin'));
  store.set('diablo-survivor-dmg-mode', JSON.stringify('brief'));
  store.set('diablo-survivor-best', JSON.stringify({ pct: 88, kills: 500, time: 170, level: 22 }));
  check('구버전 저장값(비활성 직업 paladin)이 남아 있어도 활성 직업으로 fallback', data.resolveHeroId('paladin') === data.DEFAULT_HERO_ID && data.resolveHeroId('necromancer') === data.DEFAULT_HERO_ID, data.resolveHeroId('paladin'));
  check('피해표시 3모드(전체·간략·끄기)가 저장 키와 함께 유지', mainSrc.includes("'diablo-survivor-dmg-mode'") && ["'full'", "'brief'", "'off'"].every((m) => mainSrc.includes(m)), 'full/brief/off');
  const best = JSON.parse(store.get('diablo-survivor-best'));
  check('최고 기록 저장 포맷(pct·kills·time·level)이 읽히고 값이 보존', best.pct === 88 && best.time === 170 && best.level === 22);
  const g = newGame();
  g.start('barbarian', 'forest', 'easy');
  check('게임이 저장된 선택값과 무관하게 정상 시작', g.phase === 'playing' && !!g.player && g.wpns.length >= 1, g.phase);
}

// =====================================================================
section('F. 30조합 전투 스모크');
{
  const rowsC = [];
  let bad = 0;
  for (const hero of data.ACTIVE_HERO_IDS) {
    for (const combo of combosFor(hero)) {
      rngState = 7000 + rowsC.length;
      try {
        const g = new Game({ draw() {} }, {});
        g.setViewport(390, 844);
        g.spawnParticle = () => {};
        g.setDamageMode('brief');
        g.setPermanent({ atk: 0, def: 0, hp: 0 });
        g.start(hero, 'forest', 'easy');
        g.hooks.onLevelUp = () => {};
        g.player.xpNext = 1e9;
        g.debug.god();
        g.wpns.length = 0;
        for (const id of combo) {
          const w = createWeapon(id);
          w.lv = 5;
          g.wpns.push(w);
        }
        g.applyPassiveStats();
        const secs = FAST ? 6 : 12;
        for (let i = 0; i < 60 * secs; i++) {
          if (g.phase !== 'playing') break;
          g.player.moveX = Math.cos(i / 70); g.player.moveY = Math.sin(i / 70);
          g.update(1 / 60);
        }
        const okCombo = g.wpns.length === 3 && g.totalDamage > 0 && g.kills > 0;
        if (!okCombo) bad++;
        rowsC.push(`${hero}:${combo.join('+')}=${Math.round(g.totalDamage)}dmg/${g.kills}k${okCombo ? '' : '✗'}`);
      } catch (e) {
        bad++;
        rowsC.push(`${hero}:${combo.join('+')}=ERROR ${e.message}`);
      }
    }
  }
  check('30조합 전부 예외 없이 전투 진행 · 피해와 처치 기록', bad === 0, `30조합 중 실패 ${bad} · 예: ${rowsC[0]} / ${rowsC[rowsC.length - 1]}`);
  check('조합마다 무기 정확히 3슬롯 장착', rowsC.every((r) => !r.includes('✗')));
  note(rowsC.slice(0, 6).join(' · ') + ' …');
}

// =====================================================================
section('G. PHASE D/E/F 회귀');
{
  // PHASE D 밸런스 사양표 (v2.8.5에서 확정된 수치)
  const spec =
    W.meteor.evoStats.dmg === 160 && W.meteor.evoStats.burn === 3.1 && W.meteor.levels[4].dmg === 112 &&
    W.doubleThrow.evoStats.returnDmgMul === 0.65 && W.doubleThrow.evoStats.cd === 0.34 && W.doubleThrow.levels[4].dmg === 28 &&
    W.whirlwind.evoStats.hitCd === 0.18 && W.whirlwind.evoStats.band === 40 && W.whirlwind.levels[4].dmg === 32 &&
    W.returningChakram.levels[4].dmg === 38 && W.returningChakram.evoStats.dmg === 54 &&
    W.chainLightning.levels[4].dmg === 48 && W.chainLightning.evoStats.dmg === 78 &&
    W.frostburst.levels[4].dmg === 72 && W.frostburst.evoStats.dmg === 118 &&
    W.emberWyrm.levels[4].dmg === 44 && W.emberWyrm.evoStats.dmg === 66 &&
    W.hammerOfAncients.levels[4].dmg === 104 && W.hammerOfAncients.evoStats.dmg === 132 &&
    W.seismicSlam.levels[4].dmg === 60 && W.seismicSlam.evoStats.radius === 94 && W.seismicSlam.evoStats.crackDps === 22 &&
    W.groundStomp.levels[4].dmg === 24 && W.groundStomp.evoStats.dmg === 38;
  check('PHASE D 확정 밸런스 10종 수치 그대로', spec);
  const untouched = { multiShot: [33, 46], lightningFury: [52, 86], frozenOrb: [30, 44], blizzard: [22, 30], piercer: [156, 252], arrowstorm: [25, 38], shardburst: [64, 96], decisiveStrike: [168, 232] };
  check('PHASE D 대상이 아닌 8종 수치도 그대로', Object.entries(untouched).every(([id, [a, b]]) => W[id].levels[4].dmg === a && W[id].evoStats.dmg === b), Object.keys(untouched).join(','));

  // PHASE F 공간 인덱스 = 전수 검사
  const g = newGame();
  g.start('sorceress', 'forest', 'easy');
  g.debug.god();
  for (let i = 0; i < 60 * 40; i++) g.update(1 / 60);
  const grid = new EnemyGrid(2800, 2200, 64);
  grid.build(g.enemies);
  const out = [];
  let miss = 0; let total = 0;
  const rnd = mulberry32(31337);
  let candSum = 0; let queries = 0;
  for (let q = 0; q < 80; q++) {
    const x = rnd() * 2800; const y = rnd() * 2200; const r = 40 + rnd() * 220;
    grid.query(x, y, r + grid.maxR + 4, out);
    const cand = out.map((e) => e.id);
    const all = g.enemies.filter((e) => !e.dead && Math.hypot(e.x - x, e.y - y) <= r + (e.r || 0) + 4).map((e) => e.id);
    const set = new Set(cand);
    for (const id of all) if (!set.has(id)) miss++;
    total += all.length;
    candSum += cand.length; queries++;
  }
  check('공간 인덱스 후보가 닿는 적을 하나도 놓치지 않는다(80회 질의)', miss === 0, `누락 ${miss} / 대상 ${total}`);
  check('그리드 후보가 전수(적 전체)보다 훨씬 적다', candSum / queries < g.enemies.length * 0.35, `질의당 평균 ${(candSum / queries).toFixed(1)}기 / 적 ${g.enemies.length}기`);

  const fpPath = path.join(ROOT, 'scripts/v287-fingerprint.json');
  check('PHASE F 전투 지문 파일 보존(기준 대조 자료)', fs.existsSync(fpPath), fs.existsSync(fpPath) ? 'scripts/v287-fingerprint.json' : '없음');

  // 업데이트 예산 — 적 240기 밀집 장면에서 JS 업데이트 p50
  const heavy = newGame();
  heavy.setViewport(1280, 800);
  heavy.start('sorceress', 'forest', 'easy');
  heavy.debug.god();
  heavy.player.xpNext = 1e9;
  heavy.wpns.length = 0;
  for (const id of ['blizzard', 'meteor', 'frostburst']) { const w = createWeapon(id); w.lv = 5; w.evo = true; heavy.wpns.push(w); }
  const hr = mulberry32(4242);
  for (let i = 0; i < 240; i++) {
    const a = hr() * Math.PI * 2; const d = 120 + hr() * 520;
    const e = heavy.debug.spawnAt('fallen', heavy.player.x + Math.cos(a) * d, heavy.player.y + Math.sin(a) * d);
    if (e) { e.hp = 1e9; e.maxHp = 1e9; }
  }
  for (let i = 0; i < 60 * 5; i++) heavy.update(1 / 60); // 무기가 돌아 탄·장판이 깔린 상태로
  const times = [];
  for (let i = 0; i < 240; i++) {
    const t0 = performance.now();
    heavy.update(1 / 60);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)];
  const p95 = times[Math.floor(times.length * 0.95)];
  check('전투 업데이트 p50 3ms 이하(적 240기 밀집 · 소프트웨어 렌더)', p50 < 3 && heavy.enemies.length >= 200, `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms · 적 ${heavy.enemies.length} · 투사체 ${heavy.projectiles.length} · 장판 ${heavy.hazards.length}`);
}

// =====================================================================
section('H. 빌드 · 버전');
{
  // PROJECT 5 PHASE A — package.json 버전은 3.3.0, main.js의 __ds.version은 디버그 API 계약값(3.0.0)으로 유지한다.
  check(`버전 ${VERSION} (package.json) · main.js 디버그 API 계약값`, pkg.version === VERSION && /version: '3\.\d+\.\d+'/.test(mainSrc), `${pkg.version}`);
  const dist = path.join(ROOT, 'dist');
  const idx = path.join(dist, 'index.html');
  const hasDist = fs.existsSync(idx);
  let assetOk = false; let sizes = '';
  if (hasDist) {
    const html = fs.readFileSync(idx, 'utf8');
    const js = (html.match(/assets\/index-[\w-]+\.js/) || [])[0];
    const css = (html.match(/assets\/index-[\w-]+\.css/) || [])[0];
    assetOk = !!js && !!css && fs.existsSync(path.join(dist, js)) && fs.existsSync(path.join(dist, css));
    if (assetOk) sizes = `js ${(fs.statSync(path.join(dist, js)).size / 1024).toFixed(1)}kB · css ${(fs.statSync(path.join(dist, css)).size / 1024).toFixed(1)}kB`;
  }
  check('dist 산출물 존재 · index.html이 최신 번들을 가리킨다', hasDist && assetOk, sizes || 'dist 없음');
  check('번들 크기 예산(JS 400kB 이하)', assetOk && fs.statSync(path.join(dist, (fs.readFileSync(idx, 'utf8').match(/assets\/index-[\w-]+\.js/) || [])[0])).size < 400 * 1024, sizes);
}

// =====================================================================
const summary = `\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`;
console.log(summary);
if (fail) console.log('실패: ' + failures.join(' | '));
process.exitCode = fail === 0 ? 0 : 1;
try {
  const out = process.env.DS_OUT || '/workspace/reports/ds-project1';
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'verify-project1.log'), rows.join('\n') + '\n' + summary + '\n');
  console.log('로그: ' + path.join(out, 'verify-project1.log'));
} catch (e) { /* 로그 실패는 검증 결과에 영향 없음 */ }
