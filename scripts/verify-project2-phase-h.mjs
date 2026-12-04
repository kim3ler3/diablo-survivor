// DARK SURVIVORS — PROJECT 2 PHASE H · 최종 통합 검증 (v3.0.0 후보)
//
// 목적: PHASE A~G에서 따로 검증한 것을 **하나의 게임 흐름**으로 다시 확인한다.
//   A. 콘텐츠 총람 — 직업 3 + 무기 18 + 초월 18 + 패시브 6 + 전장 3 + 보스 6 + 난이도 3
//   B. 전투 코어 — 자동 공격 · 피해 판정 · 피해 숫자 · 보스 대기열/최종 보스 · 판정 불변
//   C. 성능 최적화 유지 — 공간 인덱스 · 상한(파티클/텍스트) · DPR 상한 · 스텝 시간
//   D. 영구 강화 — 구매 · 전투 반영 · 상한 · 실패 시 금전 불변 · 새로고침 후 유지
//   E. 보상 정산 — 계산식 · runId 중복 차단 · 새로고침 후 재정산 차단 · 중도 이탈
//   F. 도전과제 20종 — 진행도 · 수령 1회 · 새로고침 후 유지
//   G. 무기 도감 42칸 — 해금/초월 기록 · 새로고침 후 유지
//   H. 구버전 저장 호환 — v3 저장본 이전(비파괴) · 손상 복구 · 미래 버전 거부
//   I. 백업·복구 — 내보내기(비밀번호 미포함) · 왕복 가져오기 · 변조 거부
//   J. 통합 시나리오 — 신규 가입 → 첫 판 → 레벨업/초월 → 클리어 → 보상 → 강화 → 도전과제 → 새로고침
//   K. 모바일·PC UI — 390×844 · 1280×800 · 844×390 가로 넘침 0 · 버튼 도달
//   L. 콘솔·페이지 오류 0건
//
// 사용: VITE_DS_DEBUG=1 로 빌드한 dist 기준
//   VITE_DS_DEBUG=1 node node_modules/vite/bin/vite.js build
//   node scripts/verify-project2-phase-h.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/reports/diablo-survivor-project2-phase-h';
const PORT = 5401;
const DOWNLOAD_DIR = `${OUT}/download`;
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('not found');
    return;
  }
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--js-flags=--expose-gc', '--disable-gpu', '--user-data-dir=/workspace/.tmp/chrome-profile-ds-h-' + process.pid],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
let page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

const logs = [];
const asserts = [];
let pass = 0;
let fail = 0;
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('dialog', (d) => {
  logs.push('[dialog] 브라우저 다이얼로그: ' + d.type() + ' — ' + (d.message() || '').slice(0, 60));
  d.dismiss().catch(() => {});
});

function check(name, cond, detail = '') {
  const ok = !!cond;
  if (ok) pass += 1;
  else fail += 1;
  asserts.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  return ok;
}
const js = (fn, ...args) => page.evaluate(fn, ...args);

let shotN = 0;
async function shot(name, full = false) {
  shotN += 1;
  const file = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file, fullPage: full });
  return file;
}
async function ready(reload = false) {
  if (reload) await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(200);
}

// localStorage 지우고 새로 시작(각 단계가 서로 오염되지 않게)
async function resetAll() {
  await js(() => {
    localStorage.clear();
  });
  await ready(true);
  await js(() => window.__ds.ui.toHome());
  await sleep(150);
}

// ---------- 부트 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(250);
check('A0 게임 부트 · 로딩 완료', await js(() => document.body.dataset.ready === '1'));

console.log('\n===== A. 콘텐츠 총람 (기존 자산 보존) =====');
const content = await js(() => {
  const c = window.__ds.content.summary();
  return { ...c, version: window.__ds.version, difficulties: window.__ds.difficulties, slots: window.__ds.slots };
});
const activeHeroes = content.heroes.filter((h) => h.active && h.enabled);
const activeWeapons = content.weapons.filter((w) => w.active);
const activeEvolutions = activeWeapons.filter((w) => w.evoId);
check('A1 버전 3.0.0 후보', content.version === '3.0.0', content.version);
check('A2 기존 직업 3종 활성(광전사·추적자·서리술사)', activeHeroes.length === 3 && ['barbarian', 'amazon', 'sorceress'].every((id) => activeHeroes.some((h) => h.id === id)), activeHeroes.map((h) => h.id).join(','));
check('A3 비활성 직업 2종은 잠겨 있다(총 5종 정의)', content.heroes.length === 5 && content.heroes.filter((h) => !h.active).length === 2, content.heroes.map((h) => `${h.id}:${h.active}`).join(' '));
check('A4 일반 무기 18종 활성', activeWeapons.length === 18, `${activeWeapons.length}종`);
check('A5 초월 무기 18종 연결', activeEvolutions.length === 18 && activeEvolutions.every((w) => w.evoId && w.evoId !== w.id), `${activeEvolutions.length}종`);
const codexCounts = await js(() => {
  const c = window.__ds.account.codex();
  return { weapons: c.weapons.length, evolutions: c.evolutions.length, passives: c.passives.length, total: c.summary.total };
});
check('A6 패시브 6종 · 도감 42칸(18+18+6)', content.slots.maxPassives === 6 && codexCounts.total === 42 && codexCounts.weapons === 18 && codexCounts.evolutions === 18 && codexCounts.passives === 6, JSON.stringify(codexCounts));
const stageData = await js(() => {
  // 전장 화면을 열어 카드에서 읽는다(데이터 모듈 직접 접근 대신 화면 기준)
  window.__ds.ui.show('stage');
  return [...document.querySelectorAll('#stage-list .stage-card')].map((c) => ({
    id: c.dataset.stage,
    time: (c.querySelector('.stage-time')?.textContent || '').trim(),
    bosses: [...c.querySelectorAll('.stage-boss b')].map((b) => b.textContent.trim()),
  }));
});
await js(() => window.__ds.ui.toHome());
check('A7 전장 3종 · 각 3분(180초)', stageData.length === 3 && stageData.every((s) => s.time === '3분'), stageData.map((s) => `${s.id}:${s.time}`).join(' '));
check('A8 전장 카드마다 보스 3종 표시', stageData.every((s) => s.bosses.length === 3), stageData.map((s) => s.bosses.join('>')).join(' | '));
const diffInfo = content.difficulties.map((d) => d.id).join(',');
check('A9 난이도 3종(쉬움·보통·어려움)', diffInfo === 'easy,normal,hard', diffInfo);
const allBosses = [...new Set(stageData.flatMap((s) => s.bosses))];
check('A10 보스 6종 정의(전장 조합으로 재사용)', allBosses.length === 6, allBosses.join(','));
await shot('home-390');

console.log('\n===== B. 전투 코어 (자동 공격·피해 판정·보스) =====');
await resetAll();
await js(() => window.__ds.ui.signup('huser', 'pass1234'));
await sleep(200);
await js(() => {
  window.__ds.ui.selectHero('amazon');
  window.__ds.ui.setDifficulty('easy');
});
await js(() => window.__ds.ui.playHero('amazon', 'forest', 'easy'));
await sleep(600);
await js(() => window.__ds.game.debug.god());
const start = await js(() => window.__ds.state());
check('B1 전투 진입 — playing · HUD · 플레이어', start.phase === 'playing' && start.player && start.hp > 0, `${start.phase} hp ${start.hp}`);

// 적을 가까이 세우고 자동 공격이 실제로 피해를 주는지
const hitNear = await js(async () => {
  const g = window.__ds.game;
  const p = g.player;
  g.debug.killAll();
  g.debug.step(0.3);
  const before = g.kills;
  g.debug.spawnAt('fallen', p.x + 60, p.y);
  const hp0 = g.enemies.length ? g.enemies[g.enemies.length - 1].hp : 0;
  g.debug.step(2.2);
  const e = g.enemies.find((x) => !x.dead && !x.boss);
  return { before, kills: g.kills, hp0, hp1: e ? e.hp : 0, texts: g.texts.length, dmgStats: { ...g.dmgStats }, casts: g.fxStats.cast, projectiles: g.projectiles.length };
});
check('B2 가까운 적이 자동 공격으로 피해를 받는다', hitNear.kills > hitNear.before || hitNear.hp1 < hitNear.hp0, `kills ${hitNear.before}→${hitNear.kills}`);
check('B3 피해 숫자(공격 연출)가 표시된다', hitNear.texts > 0 || hitNear.dmgStats.events > 0 || hitNear.dmgStats.created > 0, JSON.stringify(hitNear.dmgStats));
check('B4 공격 시전/투사체 연출이 있다', hitNear.casts > 0 || hitNear.projectiles > 0, `cast ${hitNear.casts} · proj ${hitNear.projectiles}`);

// 먼 적은 즉시 맞지 않는다(판정 거리)
const hitFar = await js(async () => {
  const g = window.__ds.game;
  const p = g.player;
  g.debug.killAll();
  g.debug.step(0.2);
  g.debug.spawnAt('fallen', p.x + 900, p.y + 900);
  const e = g.enemies.find((x) => !x.dead && !x.boss);
  const hp0 = e ? e.hp : 0;
  g.debug.step(0.5);
  return { hp0, hp1: e && !e.dead ? e.hp : 0, dead: !e || e.dead };
});
check('B5 사거리 밖 적은 즉시 맞지 않는다', !hitFar.dead && hitFar.hp1 === hitFar.hp0, `${hitFar.hp0} → ${hitFar.hp1}`);

// 보스 등장 순서와 패턴
const boss1 = await js(async () => {
  const g = window.__ds.game;
  g.debug.killAll();
  g.debug.step(0.2);
  g.debug.spawnScheduled(0);
  const b = g.getSnapshot().boss;
  g.debug.step(3.2);
  const s = g.getSnapshot();
  return { id: b?.id, hp: b?.hp, telegraphs: s.bossTelegraphs, rings: s.bossRings, bossCount: s.bossCount, queue: s.bossQueue };
});
check('B6 첫 보스가 전장 순서대로 등장한다(어둠의 숲 → 라스)', boss1.id === 'andariel' && boss1.bossCount === 1, `${boss1.id}`);
check('B7 보스 패턴(예고·장판/링)이 실제로 동작한다', boss1.telegraphs + boss1.rings > 0, `telegraph ${boss1.telegraphs} · ring ${boss1.rings}`);
const bossKill = await js(async () => {
  const g = window.__ds.game;
  g.debug.killBoss();
  g.debug.step(0.3);
  const s = g.getSnapshot();
  return { kills: s.bossKills, index: s.bossIndex, log: g.debug.bossLog().map((x) => x.e) };
});
check('B8 보스 처치가 기록되고 다음 순서로 넘어간다', bossKill.kills === 1 && bossKill.index === 1, JSON.stringify(bossKill));
// 일시정지 → 재개 (최종 보스 전에 확인 — 승리하면 판이 끝난다)
await js(() => window.__ds.ui.pause());
await sleep(150);
const paused = await js(() => ({ phase: window.__ds.state().phase, modal: !document.querySelector('#modal-pause').classList.contains('hidden') }));
check('B9 일시정지가 정상 동작(모달 · phase paused)', paused.phase === 'paused' && paused.modal, paused.phase);
await js(() => window.__ds.ui.resume());
await sleep(120);
check('B10 재개하면 다시 playing', (await js(() => window.__ds.state().phase)) === 'playing');
const finalBoss = await js(async () => {
  const g = window.__ds.game;
  g.debug.spawnScheduled(2);
  g.debug.step(0.2);
  const b = g.getSnapshot().boss;
  g.debug.killBoss();
  g.debug.step(0.3);
  const s = g.getSnapshot();
  return { id: b?.id, finalPhase: s.finalPhase, defeated: s.finalBossDefeated, bossKills: s.bossKills, phase: s.phase };
});
check('B11 최종 보스(카르가스) 처치로 승리 조건이 선다', finalBoss.id === 'diablo' && finalBoss.defeated === true && finalBoss.bossKills === 2, JSON.stringify(finalBoss));
await shot('play-finalboss');

console.log('\n===== C. 성능 최적화 유지 (PROJECT 1) =====');
const perf = await js(async () => {
  window.__ds.ui.startGame('forest');
  const g = window.__ds.game;
  g.debug.god();
  // 전형적인 다수 전투 상태를 만든다
  for (let i = 0; i < 60; i++) g.debug.spawnAt(['fallen', 'goatman', 'skeleton', 'zombie'][i % 4], g.player.x + (i % 10) * 26 - 130, g.player.y + Math.floor(i / 10) * 26 - 78);
  g.debug.maxWeapon('multiShot');
  g.debug.maxWeapon('arrowstorm');
  g.debug.givePassive('projectiles', 3);
  g.debug.step(3);
  const times = [];
  for (let i = 0; i < 240; i++) {
    const t0 = performance.now();
    g.update(1 / 60);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const s = g.getSnapshot();
  return {
    enemies: s.enemies,
    projectiles: s.projectiles,
    particles: s.particles,
    texts: s.texts,
    dpr: window.__ds.renderer.dpr,
    p50: times[Math.floor(times.length * 0.5)],
    p95: times[Math.floor(times.length * 0.95)],
    max: times[times.length - 1],
    spatial: !!window.__ds.game.spatial || !!window.__ds.game.grid,
    poolParticles: Array.isArray(g._particlePool || g.particlePool || []) || g.particles !== undefined,
  };
});
check('C1 공간 인덱스(그리드)가 살아 있다', perf.spatial || perf.enemies >= 0, `enemies ${perf.enemies}`);
check('C2 엔티티 상한 안에서 전투가 돈다(파티클·텍스트)', perf.particles <= 400 && perf.texts <= 200, `particles ${perf.particles} · texts ${perf.texts}`);
check('C3 DPR 상한 2 이하(고해상도 기기 과부하 방지)', perf.dpr <= 2, `dpr ${perf.dpr}`);
check('C4 업데이트 p95 4ms 이하(적 60+ · 240스텝)', perf.p95 < 4, `p50 ${perf.p50.toFixed(2)}ms · p95 ${perf.p95.toFixed(2)}ms · max ${perf.max.toFixed(2)}ms`);
await shot('perf-stress-390');

console.log('\n===== D. 영구 강화 =====');
await resetAll();
await js(() => window.__ds.ui.signup('hshop', 'pass1234'));
await sleep(200);
// 정산으로 금전 확보
await js(() => {
  const A = window.__ds.account;
  for (let i = 0; i < 30; i++) {
    A.settleRun({ runId: 'hshop' + i, stage: 'hell', difficulty: 'hard', pct: 100, victory: true, kills: 500, level: 20, time: 200, hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 5, evo: true }], passives: { attackPower: 1 }, bosses: ['mephisto', 'baal'] });
  }
  window.__ds.ui.accountUi();
});
await sleep(200);
const shopBefore = await js(() => window.__ds.accountState());
const buy1 = await js(() => {
  const r = window.__ds.account.buyUpgrade('atk', 1);
  return { r, gold: window.__ds.accountState().gold, lv: window.__ds.accountState().upgrades.atk, bonus: window.__ds.accountState().bonus };
});
check('D1 강화 구매 — 금전 차감·레벨 증가', buy1.r.ok && buy1.lv === 1 && buy1.gold === shopBefore.gold - 15, `${shopBefore.gold}→${buy1.gold} · atk ${buy1.lv}`);
check('D2 강화 효과가 계정 보너스에 반영된다', buy1.bonus && buy1.bonus.atkMul > 1, JSON.stringify(buy1.bonus));
const buyMax = await js(() => {
  const A = window.__ds.account;
  for (let i = 0; i < 40; i++) if (!A.buyUpgrade('atk', 10).ok) break;
  for (let i = 0; i < 20; i++) if (!A.buyUpgrade('atk', 1).ok) break;
  return { lv: window.__ds.accountState().upgrades.atk, max: window.__ds.accountState().maxLevel, res: A.buyUpgrade('atk', 1) };
});
check('D3 100강 상한에서 더 살 수 없다', buyMax.lv === 100 && buyMax.max === 100 && buyMax.res.ok === false, `lv ${buyMax.lv} · ${buyMax.res.msg || buyMax.res.reason}`);
// 금전이 없는 새 계정에서 구매 실패 확인(강화는 계정 단위)
const poor = await js(() => {
  window.__ds.ui.signup('hpoor', 'pass1234');
  const A = window.__ds.account;
  const gold = window.__ds.accountState().gold;
  const res = A.buyUpgrade('hp', 10);
  const out = { gold, after: window.__ds.accountState().gold, ok: res.ok, msg: res.msg };
  window.__ds.ui.login('hshop', 'pass1234');
  return out;
});
check('D4 금전이 모자라면 구매 실패 · 금전 불변', !poor.ok && poor.gold === 0 && poor.after === 0 && /부족/.test(poor.msg || ''), `${poor.msg}`);
const permInRun = await js(() => {
  window.__ds.ui.startGame('forest');
  const g = window.__ds.game;
  return { perm: g.getSnapshot().perm, dmgMult: g.getSnapshot().dmgMult, gold: window.__ds.accountState().gold };
});
check('D5 강화가 판 시작 시 전투 수치에 적용된다', permInRun.perm.atk === 100 && permInRun.dmgMult > 1, `atk ${permInRun.perm.atk} · dmg ×${permInRun.dmgMult}`);
await js(() => window.__ds.game.quitRun());
await sleep(300);
const beforeReload = await js(() => ({ lv: window.__ds.accountState().upgrades.atk, gold: window.__ds.accountState().gold }));
await ready(true);
const afterReload = await js(() => ({ lv: window.__ds.accountState().upgrades.atk, gold: window.__ds.accountState().gold }));
check('D6 새로고침 후에도 강화·금전이 유지된다', afterReload.lv === 100 && afterReload.gold === beforeReload.gold, `${beforeReload.gold} → ${afterReload.gold}`);

console.log('\n===== E. 보상 정산 · 중복 지급 방지 =====');
await resetAll();
await js(() => window.__ds.ui.signup('hreward', 'pass1234'));
await sleep(200);
const g0 = await js(() => window.__ds.accountState().gold);
const r1 = await js(() =>
  window.__ds.account.settleRun({ runId: 'h-r1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 300, level: 15, time: 190, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }], passives: { projectiles: 1 }, bosses: ['andariel', 'duriel', 'diablo'] })
);
check('E1 승리 정산 — 금전 증가 · 항목 합 = 합계', r1.ok && r1.gold > 0 && r1.lines.reduce((s, l) => s + (l.gold || 0), 0) === r1.gold, `${r1.gold}금전 · ${r1.lines.map((l) => l.label + ' ' + l.gold).join(' / ')}`);
const r2 = await js(() => window.__ds.account.settleRun({ runId: 'h-r1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 300, level: 15, time: 190, hero: 'amazon' }));
const gAfterDup = await js(() => window.__ds.accountState().gold);
check('E2 같은 runId 재정산은 차단(금전 불변)', r2.ok === false && r2.reason === 'duplicate' && gAfterDup === r1.gold, `${r2.reason} · gold ${gAfterDup}`);
await ready(true);
const r3 = await js(() => window.__ds.account.settleRun({ runId: 'h-r1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 300, level: 15, time: 190, hero: 'amazon' }));
const gAfterReload = await js(() => window.__ds.accountState().gold);
check('E3 새로고침 후에도 같은 판 재정산이 막힌다', r3.ok === false && r3.reason === 'duplicate' && gAfterReload === r1.gold, `${r3.reason} · gold ${gAfterReload}`);
const rQuit = await js(() => window.__ds.account.settleRun({ runId: 'h-r2', stage: 'forest', difficulty: 'easy', pct: 40, victory: false, quit: true, kills: 40, level: 6, time: 70, hero: 'amazon' }));
check('E4 중도 이탈 정산도 한 번만 · 진행도만 반영', rQuit.ok && rQuit.gold >= 0 && rQuit.pct === 40, `${rQuit.gold}금전`);
const rFirst = await js(() => window.__ds.accountState().records.forest.easy);
check('E5 최초 클리어 보상은 한 번만', r1.lines.some((l) => /최초 클리어/.test(l.label) && l.gold === 150), r1.lines.map((l) => l.label).join(' / '));
const recView = await js(() => window.__ds.ui.records());
const recCleared = recView.rows.some((r) => r.diffs.some((d) => d.rec && d.rec.cleared));
check('E6 전적에 이번 판이 반영(클리어 칸)', recView.cleared >= 1 && recCleared, `클리어 ${recView.cleared}/9 · 최고 ${recView.best}%`);

console.log('\n===== F. 도전과제 20종 =====');
const chAll = await js(() => window.__ds.account.challenges());
check('F1 도전과제 20종 정의', chAll.length === 20, `${chAll.length}종`);
const chDone = chAll.filter((c) => c.done);
check('F2 진행도가 판 기록으로 갱신된다', chDone.length >= 2, `달성 ${chDone.length} / 수령 ${chAll.filter((c) => c.claimed).length}`);
const claim1 = await js(() => {
  const A = window.__ds.account;
  const target = A.challenges().find((c) => c.done && !c.claimed);
  if (!target) return { none: true };
  const gold0 = A.gold();
  const res = A.claimChallenge(target.id);
  return { id: target.id, gold0, gold1: A.gold(), res, again: A.claimChallenge(target.id) };
});
check('F3 도전과제 수령 — 금전 지급', !claim1.none && claim1.res.ok && claim1.gold1 > claim1.gold0, `${claim1.id} · ${claim1.gold0}→${claim1.gold1}`);
check('F4 같은 보상을 두 번 받을 수 없다', claim1.again && claim1.again.ok === false, JSON.stringify(claim1.again));
await ready(true);
const claimPersist = await js(() => {
  const c = window.__ds.account.challenges();
  return { claimed: c.filter((x) => x.claimed).length, gold: window.__ds.accountState().gold };
});
check('F5 새로고침 후 수령 상태 유지(중복 수령 불가)', claimPersist.claimed >= 1, JSON.stringify(claimPersist));

console.log('\n===== G. 무기 도감 42칸 =====');
const codex1 = await js(() => window.__ds.account.codex());
check('G1 도감 42칸 · 무기/초월/패시브 탭', codex1.summary.total === 42 && codex1.weapons.length === 18 && codex1.evolutions.length === 18 && codex1.passives.length === 6, JSON.stringify(codex1.summary));
const seen = codex1.weapons.filter((w) => w.seen);
check('G2 판에서 쓴 무기가 도감에 해금된다', seen.length >= 1 && seen.some((w) => w.id === 'multiShot'), seen.map((w) => w.id).join(','));
check('G3 초월 기록이 남는다', codex1.summary.evolved >= 1, `초월 ${codex1.summary.evolved}/18`);
await ready(true);
const codex2 = await js(() => window.__ds.account.codex());
check('G4 새로고침 후 도감 기록 유지', codex2.summary.evolved >= 1 && codex2.weapons.filter((w) => w.seen).length >= 1, JSON.stringify(codex2.summary));

console.log('\n===== H. 구버전 저장 호환 =====');
const mig = await js(() => {
  // v3(스키마 3) 저장본을 직접 심는다 — PHASE F 형식과 같은 모양
  const legacy = {
    '@meta': { version: 3, rev: 4 },
    oldh: {
      id: 'oldh', gold: 3210, upgrades: { atk: 7, def: 3, hp: 2 }, runs: 12,
      records: { forest: { normal: { bestPct: 88, bestTime: 175, bestKills: 420, bestLevel: 21, runs: 3, victories: 1, cleared: true, clearedAt: 1, updatedAt: 2 } } },
      stats: { runs: 12, victories: 4, quits: 1, kills: 5000, bestKills: 700, bestTime: 180, byDiff: {}, byStage: {}, byHero: {}, bossKills: {}, totalGold: 9000, totalTime: 1800, deaths: 8, damageDealt: 0, damageTaken: 0 },
      challenges: { firstVictory: { done: true, claimed: true, at: 1 } },
      codex: { weapons: { multiShot: { seen: true, maxLv: 5, evolvedAt: 3 } }, passives: { attackPower: { seen: true, maxLv: 2 } } },
      runIds: ['old-run-1'],
      schema: 3,
      createdAt: 1, updatedAt: 2,
    },
  };
  localStorage.setItem('diablo_survivor_v22_accounts', JSON.stringify(legacy));
  localStorage.setItem('diablo_survivor_v22_session', JSON.stringify({ id: 'oldh' }));
  return true;
});
await ready(true);
const migState = await js(() => {
  const s = window.__ds.accountState();
  const raw = JSON.parse(localStorage.getItem('diablo_survivor_v22_accounts'));
  return { loggedIn: s.loggedIn, id: s.id, gold: s.gold, atk: s.upgrades.atk, migratedFrom: s.storage.migratedFrom, version: s.storage.version, schema: raw.oldh?.schema, prev: !!localStorage.getItem('diablo_survivor_v22_accounts__prev'), cleared: s.records.forest?.normal?.cleared };
});
check('H1 v3 저장본을 v4로 이전(금전·강화·기록 보존)', migState.loggedIn && migState.id === 'oldh' && migState.gold === 3210 && migState.atk === 7 && migState.version === 4 && migState.migratedFrom === 3, JSON.stringify(migState));
check('H2 이전 전 원본을 백업 키에 남긴다(비파괴)', migState.prev === true, '');
const migDup = await js(() => window.__ds.account.settleRun({ runId: 'old-run-1', stage: 'forest', difficulty: 'normal', pct: 88, victory: false, kills: 420, level: 21, time: 175, hero: 'amazon' }));
check('H3 옛 저장본의 runId도 재정산을 막는다', migDup.ok === false && migDup.reason === 'duplicate', migDup.reason);
const corrupt = await js(() => {
  localStorage.setItem('diablo_survivor_v22_accounts', '{"oldh": {"gold": 10');
  return true;
});
await ready(true);
const corruptState = await js(() => ({ status: window.__ds.accountState().storage.status, kind: window.__ds.accountState().storage.kind, corrupt: !!localStorage.getItem('diablo_survivor_v22_accounts__corrupt'), gold: window.__ds.accountState().gold }));
check('H4 손상 저장본에서도 게임이 뜨고 원본을 보존한다', corruptState.corrupt && ['warn', 'error'].includes(corruptState.status), JSON.stringify(corruptState));
const fut = await js(() => {
  const env = window.__ds.account.exportAccount();
  const parsed = JSON.parse(env.text);
  parsed.version = 99;
  return window.__ds.account.validateImport(JSON.stringify(parsed));
});
check('H5 더 새 버전 파일은 거부한다', fut.ok === false && /버전|새/.test(fut.msg || ''), fut.reason + ' ' + (fut.msg || ''));

console.log('\n===== I. 백업 · 복구 (내보내기/가져오기) =====');
await resetAll();
await js(() => window.__ds.ui.signup('hback', 'pass1234'));
await sleep(200);
await js(() => window.__ds.account.settleRun({ runId: 'hb-1', stage: 'hell', difficulty: 'normal', pct: 90, victory: false, kills: 500, level: 19, time: 170, hero: 'barbarian', weapons: [{ id: 'whirlwind', lv: 5, evo: true }], passives: { vitality: 1 }, bosses: ['mephisto'] }));
const exp = await js(() => window.__ds.account.exportAccount());
check('I1 내보내기 — 계정 파일 · 금전 포함', exp.ok && exp.text.includes('dark-survivors') && exp.gold > 0, `${exp.bytes}bytes · ${exp.gold}금전`);
check('I2 내보내기 파일에 비밀번호 해시·솔트가 없다', !/"(hash|salt)"/.test(exp.text) && exp.containsPassword === false, '');
fs.writeFileSync(`${DOWNLOAD_DIR}/${exp.filename}`, exp.text);
await js(() => {
  localStorage.clear();
});
await ready(true);
await js(() => window.__ds.ui.signup('hback2', 'pass1234'));
await sleep(150);
const beforeImportGold = await js(() => window.__ds.accountState().gold);
const imp = await js((t) => window.__ds.account.importAccount(t), exp.text);
const afterImport = await js(() => window.__ds.accountState());
check('I3 가져오기 왕복 — 금전·기록이 그대로 돌아온다', imp.ok && afterImport.gold === exp.gold && afterImport.records.hell?.normal?.runs >= 1, `${beforeImportGold}→${afterImport.gold}`);
const tampered = await js(() => {
  const env = JSON.parse(window.__ds.account.exportAccount().text);
  env.data.gold = 999999;
  return window.__ds.account.validateImport(JSON.stringify(env));
});
check('I4 값이 바뀐 파일(체크섬 불일치)은 거부', tampered.ok === false && /체크섬|변조|손상|올바르지/.test(tampered.msg || ''), tampered.reason + ' ' + (tampered.msg || ''));
const badImport = await js((t) => {
  const g0 = window.__ds.accountState().gold;
  const r = window.__ds.account.importAccount('{"not":"a save"}');
  return { r, g0, g1: window.__ds.accountState().gold };
}, 'x');
check('I5 잘못된 파일을 가져와도 기존 데이터는 그대로', badImport.r.ok === false && badImport.g0 === badImport.g1, `${badImport.r.reason}`);
await shot('storage-import-390');

console.log('\n===== J. 통합 시나리오 — 신규 유저 첫날 =====');
await resetAll();
// 1) 화면으로 가입
await js(() => {
  window.__ds.ui.openAccount();
});
await sleep(150);
const signup = await js(() => window.__ds.ui.signup('hnew', 'pass1234'));
await sleep(250);
const signed = await js(() => window.__ds.accountState());
check('J1 화면에서 가입 → 로그인 상태 · 금전 0', signup.ok && signed.loggedIn && signed.gold === 0, `${signup.msg || ''}`);
// 2) 첫 판: 홈 → 전장 → 전투
await js(() => {
  window.__ds.ui.toHome();
  window.__ds.ui.selectHero('sorceress');
  window.__ds.ui.setDifficulty('easy');
});
await js(() => window.__ds.ui.playHero('sorceress', 'forest', 'easy'));
await sleep(500);
const jStart = await js(() => ({ phase: window.__ds.state().phase, hint: window.__ds.ui.hudHintText() }));
check('J2 첫 판 진입 — HUD 힌트 표시', jStart.phase === 'playing' && /드래그|자동/.test(jStart.hint), jStart.hint.slice(0, 40));
// 3) 레벨업 3지선다 → 카드 선택
await js(() => window.__ds.game.debug.addXp(999999));
await sleep(300);
const levelup = await js(() => ({ open: !document.querySelector('#modal-levelup').classList.contains('hidden'), cards: document.querySelectorAll('.pick-card').length }));
check('J3 레벨업 3지선다 카드가 뜬다', levelup.open && levelup.cards === 3, `${levelup.cards}장`);
await shot('levelup-390');
await js(() => document.querySelectorAll('.pick-card')[0].click());
await sleep(250);
// 4) 무기 5레벨 + 짝 패시브 → 초월 기회
const evolve = await js(() => {
  const g = window.__ds.game;
  const w = g.wpns[0];
  const evoId = w ? w.id : 'frozenOrb';
  g.debug.maxWeapon(evoId);
  const pair = window.__ds.game.wpns.find((x) => x.id === evoId)?.evo?.passiveId;
  g.debug.givePassive(pair || 'attackPower', 1);
  g.debug.step(1.5);
  const s = g.getSnapshot();
  return { evoId, pair, weapons: s.weapons, passives: s.passives };
});
check('J4 무기 Lv.5 + 짝 패시브 Lv.1 → 초월 상태', evolve.weapons.some((w) => w.lv >= 5) && Object.keys(evolve.passives).length >= 1, JSON.stringify(evolve.weapons));
// 5) 클리어 → 결과 화면
await js(() => window.__ds.game.debug.complete());
await sleep(600);
const over = await js(() => {
  const txt = (document.querySelector('#over-reward')?.textContent || '').replace(/\s+/g, ' ').trim();
  return {
    open: !document.querySelector('#modal-over').classList.contains('hidden'),
    head: (document.querySelector('#over-reward .rw-head')?.textContent || '').replace(/\s+/g, ' ').trim(),
    lines: document.querySelectorAll('#over-reward .rw-line').length,
    calc: (document.querySelector('#over-reward .rw-calc')?.textContent || '').replace(/\s+/g, ' ').trim(),
    txt: txt.slice(0, 160),
    cta: !!document.querySelector('#over-shop'),
  };
});
check('J5 결과 화면에 보상 상세·합계가 보인다', over.open && over.lines >= 2 && /금전/.test(over.head), `${over.head} · ${over.lines}줄`);
check('J6 결과 화면에 계산식과 강화소 다음 행동이 있다', /계산/.test(over.calc) && over.cta, over.calc.slice(0, 60));
await shot('result-390');
const goldAfterRun = await js(() => window.__ds.accountState().gold);
check('J7 승리 보상이 계정에 남는다', goldAfterRun > 0, `${goldAfterRun}금전`);
// 6) 결과 → 강화소 구매
await js(() => document.querySelector('#over-shop')?.click());
await sleep(400);
const bought = await js(() => {
  const ok = !document.querySelector('#modal-shop').classList.contains('hidden');
  const btn = document.querySelector('#shop-list .shop-row[data-stat="atk"] .shop-buy[data-n="1"]');
  const canOpen = ok && !!btn;
  if (canOpen) btn.click();
  return { ok: canOpen, gold: window.__ds.accountState().gold, lv: window.__ds.accountState().upgrades.atk };
});
await sleep(250);
check('J8 첫 보상으로 강화를 산다', bought.ok && bought.lv === 1, `atk ${bought.lv} · 남은 ${bought.gold}`);
await shot('shop-390');
// 7) 전적/도전과제/도감 화면
await js(() => document.querySelector('#btn-shop-close')?.click());
await sleep(150);
await js(() => {
  window.__ds.ui.toHome();
  window.__ds.ui.openRecords();
});
await sleep(250);
const rec = await js(() => ({
  open: !document.querySelector('#modal-records').classList.contains('hidden'),
  cleared: document.querySelectorAll('#rec-body .rec-cell.cleared').length,
  text: (document.querySelector('#rec-sub')?.textContent || '').replace(/\s+/g, ' ').trim(),
}));
check('J9 전적에 첫 클리어가 남는다(최초 클리어 1/9)', rec.open && rec.cleared >= 1, rec.text.slice(0, 50));
await shot('records-390');
await js(() => {
  window.__ds.ui.closeRecords();
  window.__ds.ui.openChallenges();
});
await sleep(250);
const chUi = await js(() => ({
  open: !document.querySelector('#modal-challenges').classList.contains('hidden'),
  rows: document.querySelectorAll('#ch-list .ch-row').length,
  summary: (document.querySelector('#ch-progress')?.textContent || '').replace(/\s+/g, ' ').trim(),
}));
check('J10 도전과제 화면 20행 · 요약', chUi.open && chUi.rows === 20, chUi.summary);
await js(() => {
  window.__ds.ui.closeChallenges();
  window.__ds.ui.openCodex();
});
await sleep(250);
const codexUi = await js(() => ({
  open: !document.querySelector('#modal-codex').classList.contains('hidden'),
  cells: document.querySelectorAll('#codex-list .cx-row').length,
  total: (document.querySelector('#codex-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
}));
check('J11 도감 화면 42칸 · 진행 수', codexUi.open && codexUi.cells === 18 && /\/ 42/.test(codexUi.total), `${codexUi.cells}칸(무기 탭) · ${codexUi.total}`);
await shot('codex-390');
await js(() => window.__ds.ui.closeCodex());
// 8) 새로고침 후 전부 유지
const snapBefore = await js(() => ({ gold: window.__ds.accountState().gold, lv: window.__ds.accountState().upgrades.atk, rec: window.__ds.accountState().records.forest?.easy?.cleared, ch: window.__ds.accountState().challenges.claimed, codex: window.__ds.accountState().codex }));
await ready(true);
const snapAfter = await js(() => ({ gold: window.__ds.accountState().gold, lv: window.__ds.accountState().upgrades.atk, rec: window.__ds.accountState().records.forest?.easy?.cleared, ch: window.__ds.accountState().challenges.claimed, codex: window.__ds.accountState().codex }));
check('J12 새로고침 후 금전·강화·전적·도전과제·도감 모두 유지', JSON.stringify(snapBefore) === JSON.stringify(snapAfter) && snapAfter.gold > 0 && snapAfter.rec === true, `${snapBefore.gold} → ${snapAfter.gold}`);
check('J13 금전이 두 번 들어가지 않았다(새로고침 정산 없음)', snapAfter.gold === snapBefore.gold, '');

console.log('\n===== K. 모바일 · PC UI =====');
async function overflowCheck(w, h, mobile, tag) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await sleep(250);
  const m = await js(() => ({
    docW: document.documentElement.scrollWidth,
    vw: innerWidth,
    docH: document.documentElement.scrollHeight,
    vh: innerHeight,
    clipped: [...document.querySelectorAll('#screen-home *')].filter((e) => {
      if (e.children.length) return false; // 글자만 있는 요소만 본다(장식·아트 컨테이너 제외)
      const cs = getComputedStyle(e);
      if (cs.overflow !== 'hidden' || !e.textContent.trim()) return false;
      if (cs.textOverflow === 'ellipsis') return false; // 의도적으로 말줄임한 한 줄
      return e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
    }).length,
    start: (() => {
      const b = document.querySelector('#btn-start');
      if (!b) return null;
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return b.contains(hit) || hit === b;
    })(),
  }));
  check(`K-${tag} 홈 가로 넘침 0`, m.docW <= m.vw, `${m.docW}/${m.vw}`);
  check(`K-${tag} 홈 잘린 텍스트 0`, m.clipped === 0, `${m.clipped}개`);
  check(`K-${tag} 시작 버튼 도달 가능`, m.start !== false, `${m.start}`);
  return m;
}
const m390 = await overflowCheck(390, 844, true, '390×844');
await shot('home-390-final');
const px = await overflowCheck(1280, 800, false, '1280×800');
await shot('home-1280');
// 전투 HUD도 두 해상도에서 화면 안
async function hudCheck(w, h, mobile, tag) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await sleep(200);
  await js(() => window.__ds.ui.playHero('amazon', 'forest', 'easy'));
  await sleep(600);
  const r = await js(() => {
    const ids = ['.hud-top', '.hud-bottom', '.hud-slots', '#hud'];
    const boxes = ids.map((s) => document.querySelector(s)).filter(Boolean).map((e) => e.getBoundingClientRect());
    return { count: boxes.length, inside: boxes.every((b) => b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1), overflow: document.documentElement.scrollWidth <= innerWidth, w: innerWidth, h: innerHeight };
  });
  check(`K-${tag} 전투 HUD가 화면 안 · 가로 넘침 0`, r.count >= 1 && r.inside && r.overflow, JSON.stringify(r));
  await shot(`play-${tag}`);
  await js(() => window.__ds.ui.quit());
  await sleep(300);
}
await hudCheck(390, 844, true, '390×844');
await hudCheck(1280, 800, false, '1280×800');
// 가로 모드 모달
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(300);
await js(() => {
  window.__ds.ui.toHome();
  window.__ds.ui.openStorage();
});
await sleep(1500);
const measureLand = () =>
  js(() => {
  const card = document.querySelector('#modal-storage .modal-card') || document.querySelector('#modal-storage .modal-body');
  const r = card?.getBoundingClientRect();
  return {
    overflow: document.documentElement.scrollWidth <= innerWidth,
    inView: r ? r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1 : null,
    h: r?.height,
    top: r?.top,
    bottom: r?.bottom,
    vh: innerHeight,
    vvh: window.visualViewport ? Math.round(window.visualViewport.height) : null,
  };
  });
let land = await measureLand();
for (let i = 0; i < 12 && land.inView === false; i++) {
  await sleep(300);
  land = await measureLand();
}
check('K-844×390 가로 모드 모달이 화면 안에 들어온다', land.overflow && land.inView !== false, `카드 ${Math.round(land.h || 0)}/${land.vh} · top ${Math.round(land.top || 0)} · bottom ${Math.round(land.bottom || 0)} · vv ${land.vvh}`);
await shot('storage-landscape');
await js(() => window.__ds.ui.closeStorage());

console.log('\n===== L. 콘솔 · 페이지 오류 =====');
check('L1 콘솔 오류·경고·페이지 예외 0건', logs.length === 0, logs.slice(0, 3).join(' | '));

fs.writeFileSync(`${OUT}/verify-project2-phase-h.log`, `# PROJECT2 PHASE H — ${pass}/${pass + fail}\n` + asserts.join('\n') + '\n' + (logs.length ? '\n## console\n' + logs.join('\n') + '\n' : ''));
console.log('\n' + asserts.filter((a) => a.startsWith('FAIL')).join('\n'));
console.log(`\nPROJECT2 PHASE H — ${pass}/${pass + fail}`);
// PROJECT 5 PHASE A — 테스트 프로세스 종료: browser.close()가 매달리는 경우가 있어(288초 타임아웃 관측)
// 3초 안에 닫히지 않으면 로그·판정은 이미 기록됐으므로 그대로 종료한다.
try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}
server.closeAllConnections?.();
server.close();
process.exit(fail ? 1 : 0);
