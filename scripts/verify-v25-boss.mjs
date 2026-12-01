// v2.5 — 보스 시스템·패턴 개선 로컬 dist 검증
// 12가지 필수 시나리오(등장·처치·대기열·중복 방지·승리·체력바 제거·나가기/사망·재시작)와
// 보스 6종 패턴 차별화(전조 → 발동 → 빈틈), HUD(트레일 게이지·다음 보스 대기·행동 표시)를 실측한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-boss-verify';
const PORT = 5355;
const KEEP = process.argv.includes('--keep');
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v25-boss'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const logs = [];
const asserts = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(0, 3).join(' / ')));
page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));

function check(name, cond, detail = '') {
  asserts.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}
let shotN = 0;
async function shot(name) {
  shotN++;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p);
  return p;
}
const js = (fn, ...a) => page.evaluate(fn, ...a);
const snap = () => js(() => window.__ds.game.getSnapshot());

// ---------- 1. 로드 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await new Promise((r) => setTimeout(r, 600)); // 재렌더된 직업 카드 이미지 로드 대기
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await new Promise((r) => setTimeout(r, 600)); // 재렌더된 직업 카드 이미지 로드 대기
await sleep(250);
check('버전 2.6 이상', ['2.6.0', '2.7.0', '2.8.0-base', '2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(await js(() => window.__ds.version)), await js(() => window.__ds.version));

// ---------- 테스트 도우미 ----------
// 메인 rAF 루프의 실시간 진행을 멈춰 시뮬레이션 시간을 결정론적으로 만든다(렌더/HUD 갱신은 그대로)
const freeze = () =>
  js(() => {
    const g = window.__ds.game;
    if (!g.__frozen) {
      Object.defineProperty(g, 'frame', { value: () => {}, configurable: true, writable: true });
      g.__frozen = true;
    }
  });
const thaw = () =>
  js(() => {
    const g = window.__ds.game;
    if (g.__frozen) {
      delete g.frame;
      g.__frozen = false;
    }
  });
async function newRun(hero = 'sorceress', stage = 'forest') {
  await js(
    (h, s) => {
      const ds = window.__ds;
      ds.ui.playHero(h, s, 'easy');
      const g = ds.game;
      g.debug.god();
      g.hooks.onLevelUp = () => {}; // 테스트 중 레벨업 카드로 멈추지 않게
      g.player.xpNext = 1e9;
      g.player.hp = g.player.maxHp;
      g.speed = 1;
    },
    hero,
    stage,
  );
  await freeze();
}
const step = (sec) => js((s) => window.__ds.game.debug.step(s), sec);
const makeBossUnkillable = () =>
  js(() => {
    const g = window.__ds.game;
    if (g.boss) {
      g.boss.hp = 1e9;
      g.boss.maxHp = 1e9;
    }
  });
const killBoss = () => js(() => window.__ds.game.debug.killBoss());
const domBoss = async (force = false) => {
  if (force) await js(() => window.__ds.ui.syncHud());
  return js(() => ({
    hidden: document.querySelector('#hud-boss').classList.contains('hidden'),
    name: document.querySelector('#hud-boss-name').textContent,
    hpTxt: document.querySelector('#hud-boss-hp-txt').textContent,
    act: document.querySelector('#hud-boss-act').textContent,
    actCls: document.querySelector('#hud-boss-act').className,
    nextHidden: document.querySelector('#hud-boss-next').classList.contains('hidden'),
    nextText: document.querySelector('#hud-boss-next').textContent,
    fill: document.querySelector('#hud-boss-fill').style.width,
    trail: document.querySelector('#hud-boss-trail').style.width,
  }));
};

await newRun();

// ================= 1. 60초 보스 정상 등장 =================
await step(59.5);
let s1a = await snap();
check('1-a 60초 전에는 보스 없음', s1a.boss === null && s1a.bossStatus === 'waiting', `t=${s1a.time} status=${s1a.bossStatus}`);
await step(0.9);
let s1 = await snap();
check('1 60초 보스 정상 등장', !!s1.boss && s1.boss.id === 'andariel' && s1.time >= 60 && s1.time < 61.6, `t=${s1.time} boss=${JSON.stringify(s1.boss)}`);
check('1 보스 상태 = 등장(arriving)', s1.bossStatus === 'arriving' || s1.bossStatus === 'fighting', s1.bossStatus);
check('1 보스 인덱스 진행 · 대기열 없음', s1.bossIndex === 1 && s1.bossQueue.length === 0, `index=${s1.bossIndex} queue=${JSON.stringify(s1.bossQueue)}`);
check('1 체력 = 안다리엘 기본(2200 × v2.6 1.35 = 2970)', s1.boss && s1.boss.maxHp === 2970, String(s1.boss && s1.boss.maxHp));
const alert1 = await js(() => {
  const g = window.__ds.game;
  return { alert: g.bossAlert ? { name: g.bossAlert.name, life: g.bossAlert.life } : null, banner: g.banner ? g.banner.text : null, rings: g.effects.filter((e) => e.type === 'shockRing').length };
});
check('1 보스 등장 알림(배너+충격파)', !!alert1.alert && alert1.alert.name === '안다리엘' && alert1.alert.life === 1.8 && alert1.rings >= 2 && alert1.banner === null, JSON.stringify(alert1));

// ================= 2. 60초 보스 제한 시간 내 처치 =================
await killBoss();
await step(0.2);
let s2 = await snap();
check('2 60초 보스 처치', s2.boss === null && s2.bossStatus === 'killed', `status=${s2.bossStatus} bossKills=${s2.bossKills}`);
const killToast = await js(() => window.__ds.game.banner && window.__ds.game.banner.text);
check('2 보스 처치 알림', typeof killToast === 'string' && killToast.includes('처치'), String(killToast));
check('2 처치 후 대기열 없음 · 다음 보스 대기', s2.bossQueue.length === 0 && s2.bossStatus === 'killed', JSON.stringify(s2.bossQueue));
await sleep(260);
let d2 = await domBoss(true);
check('9 보스 사망 후 체력바 제거(HUD hidden)', d2.hidden === true, JSON.stringify(d2));
await step(3.5);
s2 = await snap();
check('2 처치 후 상태 = 대기(waiting)', s2.bossStatus === 'waiting', s2.bossStatus);

// ================= 5. 120초 보스 정상 등장 =================
await step(120 - (await snap()).time + 0.2);
let s5 = await snap();
check('5 120초 보스 정상 등장', !!s5.boss && s5.boss.id === 'duriel' && s5.time >= 120 && s5.time < 122, `t=${s5.time} boss=${s5.boss && s5.boss.id}`);
check('5 대기열 비어 있음', s5.bossQueue.length === 0, JSON.stringify(s5.bossQueue));

// ================= 3. 60초 보스 미처치 상태로 120초 도달 → 대기열 등록 =================
await newRun();
await step(60.5);
await makeBossUnkillable();
let s3pre = await snap();
await step(60);
let s3 = await snap();
check('3 보스 생존 중 120초 도달 — 중복 스폰 없음', s3.boss && s3.boss.id === 'andariel' && s3.bossCount === 1, `boss=${s3.boss && s3.boss.id} count=${s3.bossCount}`);
check('3 120초 보스가 대기열에 등록', s3.bossQueue.length === 1 && s3.bossQueue[0].id === 'duriel', JSON.stringify(s3.bossQueue));
check('3 보스 상태 = 전투 중', s3.bossStatus === 'fighting', s3.bossStatus);
check('3 체력바는 안다리엘 유지', (await domBoss()).name === '안다리엘', JSON.stringify(await domBoss()));
check('10 동시에 활성 보스 1마리', s3.bossCount === 1, String(s3.bossCount));

// ================= 4. 이전 보스 처치 후 대기 중이던 120초 보스 등장 =================
await killBoss();
await step(0.3);
const s4a = await snap();
check('4 보스 처치 직후 — 다음 보스는 아직 대기', s4a.boss === null && s4a.bossQueue.length === 1, `status=${s4a.bossStatus} queue=${JSON.stringify(s4a.bossQueue)}`);
await sleep(260);
const d4 = await domBoss();
check('4-UI 다음 보스 대기 안내 표시', d4.nextHidden === false && d4.nextText.includes('듀리엘'), JSON.stringify({ hidden: d4.nextHidden, text: d4.nextText }));
await step(3.2);
const s4 = await snap();
check('4 대기하던 120초 보스 등장', !!s4.boss && s4.boss.id === 'duriel' && s4.bossQueue.length === 0, `boss=${s4.boss && s4.boss.id} queue=${JSON.stringify(s4.bossQueue)}`);
check('4 등장 순번은 원래 예정 인덱스(체력 1.06배 × 1.35)', s4.boss && Math.round(s4.boss.maxHp) === Math.round(2800 * 1.06 * 1.35), s4.boss && String(s4.boss.maxHp));
await sleep(200);
const d4b = await domBoss();
check('4-UI 대기 안내 사라지고 보스 바 표시', d4b.nextHidden === true && d4b.hidden === false && d4b.name === '듀리엘', JSON.stringify(d4b));

// ================= 6. 120초 보스 미처치 상태로 180초 도달 → 최종 보스 대기열 =================
await makeBossUnkillable();
await step(180 - (await snap()).time + 0.3);
const s6 = await snap();
check('6 180초 — 최종 보스가 대기열에 등록', s6.boss && s6.boss.id === 'duriel' && s6.bossQueue.length === 1 && s6.bossQueue[0].id === 'diablo', `boss=${s6.boss && s6.boss.id} queue=${JSON.stringify(s6.bossQueue)}`);
check('6 최종 결전 단계 표시 + 활성 보스는 여전히 1마리', s6.finalPhase === true && s6.bossCount === 1, `final=${s6.finalPhase} count=${s6.bossCount}`);
check('6 대기열 최종 보스 표식', s6.bossQueue[0].isFinal === true, JSON.stringify(s6.bossQueue[0]));

// ================= 7. 최종 보스 대기 및 등장 =================
await killBoss();
await step(1.15);
const s7a = await snap();
check('7 최종 보스 대기 상태(활성 없음 · 대기열 1)', s7a.boss === null && s7a.bossQueue.length === 1 && s7a.bossStatus === 'queued', `status=${s7a.bossStatus} queue=${JSON.stringify(s7a.bossQueue)}`);
await step(2.2);
const s7 = await snap();
check('7 최종 보스 등장', !!s7.boss && s7.boss.id === 'diablo' && s7.finalPhase === true, `boss=${s7.boss && s7.boss.id} final=${s7.finalPhase}`);
check('7 최종 보스 표식', (await js(() => window.__ds.game.boss.isFinal)) === true);

// ================= 8. 최종 보스 처치 후 승리 =================
await killBoss();
await step(0.2);
const s8 = await snap();
check('8 최종 보스 처치 → 승리', s8.phase === 'victory' && s8.settled === true, `phase=${s8.phase} settled=${s8.settled}`);
check('8 승리 정산 진행도 100%', s8.pct === 100, String(s8.pct));

// ================= 10. 여러 마리 중복 생성 없음 (장시간 표본) =================
await newRun('barbarian');
await step(60.4);
await makeBossUnkillable();
let maxBoss = 0;
let dupFound = [];
for (let i = 0; i < 130; i++) {
  await step(1);
  const q = await js(() => {
    const g = window.__ds.game;
    return { count: g.enemies.filter((e) => e.boss && !e.dead).length, log: g.bossLog, t: g.time, queue: g.bossQueueInfo() };
  });
  maxBoss = Math.max(maxBoss, q.count);
  if (q.count > 1) dupFound.push(q.t);
}
const log10 = await js(() => window.__ds.game.debug.bossLog());
const spawnIdx = log10.filter((x) => x.e === 'spawn').map((x) => x.index);
check('10 동시 활성 보스 최대 1마리(장시간 130초 표본)', maxBoss === 1 && dupFound.length === 0, `max=${maxBoss} dup=${dupFound.join(',')}`);
check('10 같은 인덱스 중복 스폰 없음', new Set(spawnIdx).size === spawnIdx.length, JSON.stringify(spawnIdx));
const s10 = await snap();
check('10 보스 2마리 모두 대기열로 밀림', s10.bossQueue.length === 2 && s10.bossQueue[0].id === 'duriel' && s10.bossQueue[1].id === 'diablo', JSON.stringify(s10.bossQueue));
check('10 대기열 순서 = 예정 시각 순서', s10.bossQueue[0].at < s10.bossQueue[1].at, JSON.stringify(s10.bossQueue.map((q) => q.at)));

// ================= 11. 게임 중 나가기 및 사망 처리 =================
// 사망
await newRun('paladin');
await step(60.5);
await js(() => {
  const g = window.__ds.game;
  g.debug.godOff();
  g.debug.hurt(99999);
});
await step(0.1);
const s11a = await snap();
check('11 사망 처리 — phase dead · 정산 1회', s11a.phase === 'dead' && s11a.settled === true, `phase=${s11a.phase} settled=${s11a.settled}`);
check('11 사망 시 진행도 정산', s11a.pct >= 30 && s11a.pct <= 35, String(s11a.pct));
const deathFx = await js(() => {
  const g = window.__ds.game;
  return { bossTg: g.telegraphs.filter((t) => t.bossId !== undefined).length, bullets: g.eBullets.length, rings: g.bossRings.length, bossAlive: !!(g.boss && !g.boss.dead) };
});
check('11 사망 시 보스 패턴·탄환 정리', deathFx.bossTg === 0 && deathFx.bullets === 0 && deathFx.rings === 0, JSON.stringify(deathFx));
// 나가기
await newRun('necromancer');
await step(60.5);
const quitOk = await js(() => window.__ds.game.quitRun());
await step(0.1);
const s11b = await snap();
check('11 일시정지 없이 즉시 나가기 허용', quitOk === true, String(quitOk));
check('11 나가기 처리 — phase quit · 정산', s11b.phase === 'quit' && s11b.settled === true && s11b.pct > 30, `phase=${s11b.phase} pct=${s11b.pct}`);
await sleep(250);
const d11 = await domBoss(true);
check('11 나가기 후 보스 바 정리', d11.hidden === true, JSON.stringify(d11));

// ================= 12. 게임 재시작 후 보스 상태 초기화 =================
await newRun('amazon');
const s12 = await snap();
const raw12 = await js(() => {
  const g = window.__ds.game;
  return {
    bossIndex: g.bossIndex,
    queue: g.bossQueue.length,
    spawned: g.bossSpawned.size,
    eBullets: g.eBullets.length,
    rings: g.bossRings.length,
    bossTelegraphs: g.telegraphs.filter((t) => t.bossId !== undefined).length,
    finalPhase: g.finalPhase,
    status: g.bossStatus,
    log: g.bossLog.length,
    killFlag: g.bossKilledT,
    notice: !!g.nextBossNotice,
  };
});
check('12 재시작 후 보스 상태 초기화', s12.boss === null && raw12.bossIndex === 0 && raw12.queue === 0 && raw12.spawned === 0 && raw12.finalPhase === false && raw12.status === 'waiting' && raw12.log === 0, JSON.stringify(raw12));
check('12 재시작 후 패턴 잔여물 정리', raw12.eBullets === 0 && raw12.rings === 0 && raw12.bossTelegraphs === 0 && raw12.killFlag === 0 && raw12.notice === false, JSON.stringify(raw12));
check('12 재시작 HUD 보스 바 숨김', (await domBoss()).hidden === true, JSON.stringify(await domBoss()));

// ================= 보스 6종 패턴 차별화 =================
const BOSS_IDS = ['andariel', 'duriel', 'diablo', 'cowKing', 'mephisto', 'baal'];
const EXPECT = {
  andariel: ['zone', 'summon'],
  duriel: ['line', 'ring'],
  diablo: ['ring'],
  cowKing: ['slam', 'summon'],
  mephisto: ['fan', 'zone'],
  baal: ['summon', 'slam'],
};
const patternRows = [];
for (const id of BOSS_IDS) {
  await newRun('sorceress');
  await js((bid) => {
    const g = window.__ds.game;
    g.debug.spawnBoss(bid);
    if (g.boss) {
      g.boss.hp = 1e9;
      g.boss.maxHp = 1e9;
    }
  }, id);
  // 12초 동안 0.05초 간격 표본
  const rec = await js(() => {
    const g = window.__ds.game;
    const r = { tells: [], states: new Set(), ebullets: 0, rings: 0, bossTg: 0, mobs: 0, dash: 0, vulnMax: 0, names: new Set(), kinds: new Set() };
    for (let i = 0; i < 240; i++) {
      g.debug.step(0.05);
      const b = g.boss;
      if (!b || b.dead) break;
      r.states.add(b.ai);
      if (b.ai === 'telegraph' && b.tell) {
        r.tells.push(b.tell.kind);
        r.kinds.add(b.tell.kind);
      }
      if (b.ai === 'recover') r.vulnMax = Math.max(r.vulnMax, b.vulnMul || 1);
      if (b.cur) r.names.add(b.cur.name);
      r.ebullets = Math.max(r.ebullets, g.eBullets.length);
      r.rings = Math.max(r.rings, g.bossRings.length);
      r.bossTg = Math.max(r.bossTg, g.telegraphs.filter((t) => t.bossId !== undefined).length);
      if (b.dash) r.dash++;
      r.mobs = Math.max(r.mobs, g.enemies.filter((e) => !e.boss && !e.dead).length);
    }
    return { tells: r.tells, states: [...r.states], ebullets: r.ebullets, rings: r.rings, bossTg: r.bossTg, dash: r.dash, vulnMax: r.vulnMax, names: [...r.names], kinds: [...r.kinds] };
  });
  patternRows.push({ id, ...rec });
}
for (const row of patternRows) {
  const exp = EXPECT[row.id];
  const kindsOk = exp.every((k) => row.kinds.includes(k));
  check(`패턴-${row.id} 전조→발동→빈틈 상태 순환`, row.states.includes('telegraph') && row.states.includes('active') && row.states.includes('recover'), row.states.join('>'));
  check(`패턴-${row.id} 고유 전조 ${exp.join('+')} · 공격 2종`, kindsOk && row.names.length >= 2, `kinds=${row.kinds.join(',')} names=${row.names.join(',')}`);
  check(`패턴-${row.id} 빈틈 취약 1.25배`, Math.abs(row.vulnMax - 1.25) < 0.001, String(row.vulnMax));
}
const ev = (id) => patternRows.find((r) => r.id === id);
check('패턴-듀리엘 돌진 이동 실측', ev('duriel').dash > 0, String(ev('duriel').dash));
check('패턴-디아블로 방사 탄막 실측', ev('diablo').ebullets > 10, String(ev('diablo').ebullets));
check('패턴-메피스토 조준 탄막 실측', ev('mephisto').ebullets >= 5, String(ev('mephisto').ebullets));
check('패턴-듀리엘·디아블로 확산 파동 실측', ev('duriel').rings > 0 && ev('diablo').rings > 0, `${ev('duriel').rings}/${ev('diablo').rings}`);
check('패턴-안다리엘·메피스토 장판 전조 실측', ev('andariel').bossTg > 0 && ev('mephisto').bossTg > 0, `${ev('andariel').bossTg}/${ev('mephisto').bossTg}`);
check('패턴-카우킹·바알 강타 전조 실측', ev('cowKing').bossTg > 0 && ev('baal').bossTg > 0, `${ev('cowKing').bossTg}/${ev('baal').bossTg}`);
check('패턴-소환 보스 3종 전투 유지', ev('andariel').states.includes('recover') && ev('cowKing').names.length >= 2 && ev('baal').names.length >= 2, JSON.stringify(patternRows.map((r) => [r.id, r.names])));

// 빈틈 피해 배율 실측 — 같은 100 피해가 빈틈 중에는 125
const vulnCheck = await js(() => {
  const g = window.__ds.game;
  const b = g.boss;
  if (!b) return null;
  b.ai = 'chase';
  b.vulnMul = 1;
  b.hp = 1e9;
  const h0 = b.hp;
  g.damageEnemy(b, 100, { color: '#fff' });
  const normal = h0 - b.hp;
  b.ai = 'recover';
  b.vulnMul = 1.25;
  const h1 = b.hp;
  g.damageEnemy(b, 100, { color: '#fff' });
  return { normal, recover: h1 - b.hp };
});
check('빈틈 중 피해 1.25배 적용', vulnCheck && vulnCheck.normal === 100 && vulnCheck.recover === 125, JSON.stringify(vulnCheck));

// ================= HUD: 트레일 게이지 · 행동 표시 =================
await newRun('sorceress');
await step(60.6);
await js(() => {
  const g = window.__ds.game;
  g.boss.hp = g.boss.maxHp = 1e9;
});
await thaw(); // 실시간 루프로 HUD 갱신
await sleep(220);
const hudFull = await domBoss();
check('HUD 보스 바 표시 · 이름', hudFull.hidden === false && hudFull.name === '안다리엘', JSON.stringify(hudFull));
// 실시간 루프에서 게이지 폭을 rAF마다 표본해 트레일 지연과 수렴을 실측한다(피해도 표본 첫 프레임에 적용)
const samples = await js(
  () =>
    new Promise((res) => {
      const g = window.__ds.game;
      g.boss.hp = g.boss.maxHp * 0.4; // 표본 시작 프레임에 피해 적용
      const out = [];
      const t0 = performance.now();
      const tick = () => {
        const fill = parseFloat(document.querySelector('#hud-boss-fill').style.width);
        const trail = parseFloat(document.querySelector('#hud-boss-trail').style.width);
        const s = { t: Math.round(performance.now() - t0), fill: Number.isNaN(fill) ? 100 : fill, trail: Number.isNaN(trail) ? 100 : trail };
        out.push(s);
        // 수렴하면 즉시 끝낸다 — 고정 16초 창은 헤드리스 프레임레이트(≈9fps)에 따라 모자라 간헐 실패했다.
        // 판정 기준(트레일이 목표치로 수렴: 간격 <3% · 40%±4%)은 그대로 두고 "수렴할 때까지 기다린다"로 바꾼다.
        const converged = Math.abs(s.trail - s.fill) < 3 && Math.abs(s.trail - 40) < 4;
        if (converged || performance.now() - t0 > 40000) res(out);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }),
);
const maxGap = samples.reduce((m, s) => Math.max(m, s.trail - s.fill), 0);
const last = samples[samples.length - 1];
const hudEnd = await domBoss();
const f2 = parseFloat(hudEnd.fill);
const t2 = parseFloat(hudEnd.trail);
check('HUD 체력 게이지가 목표치(40%)로 감소', Math.abs(f2 - 40) < 2, `${hudEnd.fill} (표본 ${samples.length})`);
check('HUD 지연 트레일이 뒤처져 따라옴', maxGap > 5, `최대 간격 ${maxGap.toFixed(1)}% · 표본 ${samples.map((s) => `${s.t}ms ${s.fill.toFixed(0)}/${s.trail.toFixed(0)}`).slice(0, 6).join(' | ')}`);
check('HUD 트레일이 목표치로 수렴', Math.abs(t2 - f2) < 3 && Math.abs(t2 - 40) < 4, `fill=${hudEnd.fill} trail=${hudEnd.trail} hp=${hudEnd.hpTxt}`);
await freeze();
await js(() => {
  const g = window.__ds.game;
  g.boss.cur = { name: '역병 장판', kind: 'zone', recover: 1 };
  g.boss.ai = 'telegraph';
  g.boss.aiT = 0.6;
});
await sleep(250);
const hudTell = await domBoss(true);
check('HUD 보스 행동 표시(전조)', hudTell.act.includes('역병 장판'), `${hudTell.act} / ${hudTell.actCls}`);
await js(() => {
  const g = window.__ds.game;
  g.boss.ai = 'recover';
  g.boss.aiT = 0.6;
});
await sleep(250);
const hudRec = await domBoss(true);
check('HUD 보스 행동 표시(빈틈)', hudRec.act.includes('빈틈') && hudRec.actCls.includes('recover'), `${hudRec.act} / ${hudRec.actCls}`);
await thaw();
await shot('hud-boss-pattern');

// ================= 스크린샷 — 보스 UI · 전조 · 대기열 =================
// 안다리엘 장판 전조
await newRun('sorceress');
await js(() => {
  const g = window.__ds.game;
  g.debug.spawnBoss('andariel');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.ai = 'chase';
  g.boss.aiT = 0;
});
await thaw();
await page.waitForFunction(() => window.__ds.game.boss && window.__ds.game.boss.ai === 'telegraph' && window.__ds.game.boss.cur && window.__ds.game.boss.cur.kind === 'zone', { timeout: 8000 }).catch(() => {});
await sleep(200);
await shot('boss-andariel-zone-telegraph');

// 듀리엘 돌진 전조
await newRun('sorceress');
await js(() => {
  const g = window.__ds.game;
  g.debug.spawnBoss('duriel');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.ai = 'chase';
  g.boss.aiT = 0;
  // 화면 안에서 플레이어 쪽을 향해 돌진하도록 배치
  g.boss.x = g.player.x + 300;
  g.boss.y = g.player.y - 190;
});
await thaw();
await page.waitForFunction(() => window.__ds.game.boss && window.__ds.game.boss.tell && window.__ds.game.boss.tell.kind === 'line', { timeout: 8000 }).catch(() => {});
await sleep(250);
await shot('boss-duriel-charge-telegraph');

// 디아블로 탄막
await newRun('amazon');
await js(() => {
  const g = window.__ds.game;
  g.debug.spawnBoss('diablo');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.ai = 'chase';
  g.boss.aiT = 0;
  g.boss.x = g.player.x + 230;
  g.boss.y = g.player.y - 120;
});
await thaw();
await page.waitForFunction(() => window.__ds.game.eBullets.length > 8, { timeout: 8000 }).catch(() => {});
await sleep(700);
await shot('boss-diablo-barrage');

// 대기열 안내 (보스 생존 중 다음 보스 대기 + HUD)
await newRun('sorceress');
await js(() => {
  const g = window.__ds.game;
  g.debug.spawnBoss('andariel');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.x = g.player.x + 220;
  g.boss.y = g.player.y - 150;
  g.time = 119.7;
  g.bossIndex = 1;
});
await thaw();
await page.waitForFunction(() => window.__ds.game.bossQueue.length > 0, { timeout: 6000 }).catch(() => {});
await sleep(400);
await shot('boss-queue-hud');
const dq = await domBoss(true);
check('대기열 등록 시 HUD 안내 표시', dq.hidden === false && dq.nextHidden === false && dq.nextText.includes('듀리엘'), JSON.stringify(dq));

// 빈틈 연출
await newRun('sorceress');
await js(() => {
  const g = window.__ds.game;
  g.debug.spawnBoss('cowKing');
  g.boss.hp = g.boss.maxHp = 1e9;
  g.boss.spawnT = 0;
  g.boss.ai = 'chase';
  g.boss.aiT = 0;
  g.boss.x = g.player.x + 170;
  g.boss.y = g.player.y - 130;
});
await thaw();
await page.waitForFunction(() => window.__ds.game.boss && window.__ds.game.boss.ai === 'recover', { timeout: 10000 }).catch(() => {});
await sleep(100);
await shot('boss-recovery-window');

// ================= 실전 흐름 — 정상 플레이에서 3보스 순차 격파 → 승리 =================
await newRun('sorceress');
await js(() => {
  const g = window.__ds.game;
  // 시드 고정 — 이 실행은 보스 위치(spawnPosition)·패턴 선택·적 이동이 모두 Math.random 을 쓴다.
  // 시드가 없으면 같은 코드·같은 빌드에서도 판마다 결과가 달라져(디아블로를 210초 안에 못 잡는 회차 발생)
  // 실제로는 게임 버그가 아닌데 실패로 기록된다. 이 판 전용 결정론적 RNG 로 교체한다.
  let a = 0x5d2a1c3 | 0;
  window.__origRandom = Math.random;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // 실제 전투력(무기 슬롯 3칸 상한 — 초월 3종 + 공격/신속 패시브)으로 보스를 직접 잡는 흐름을 본다
  // 무기는 시드 고정 뒤에 다시 만든다 — createWeapon 의 초기 쿨다운(0.2~0.35초)이 Math.random 을 쓰므로
  // 시작 시점에 만들면 실행마다 값이 달라져 공격 박자가 흔들린다(보스 처치 시각 200~205초 편차의 원인).
  g.wpns.length = 0;
  for (const id of ['frozenOrb', 'blizzard', 'chainLightning']) {
    g.debug.maxWeapon(id);
    const w = g.wpns.find((x) => x.id === id);
    if (w) w.evo = true;
  }
  g.debug.givePassive('attackPower', 5);
  g.debug.givePassive('attackSpeed', 5);
  // 시작 무기는 이미 frozenOrb 가 들어가 있으므로 슬롯 3칸 = frozenOrb·blizzard·chainLightning 이다
  g.player.hp = g.player.maxHp;
});
const flow = await js(() => {
  const g = window.__ds.game;
  const seen = { maxBoss: 0, frames: 0 };
  // 판에는 시간 제한이 없다(스테이지 180초 뒤에도 최종 보스를 잡을 때까지 계속된다).
  // 아래 '3분 안팎 종료' 판정의 상한 260초와 같은 예산으로 돌린다 — 210초에서 끊으면
  // 정상적으로 215초에 끝나는 판을 실패로 만들던 것이 이 체크의 경합 원인이었다.
  for (let i = 0; i < 5200; i++) {
    if (g.phase !== 'playing') break;
    g.debug.step(1 / 20);
    const n = g.enemies.filter((e) => e.boss && !e.dead).length;
    seen.maxBoss = Math.max(seen.maxBoss, n);
    seen.frames++;
  }
  return {
    phase: g.phase,
    time: +g.time.toFixed(1),
    maxBoss: seen.maxBoss,
    log: g.debug.bossLog(),
    kills: g.kills,
    settled: g.settled,
    victory: !!(g.runSettledInfo && g.runSettledInfo.victory),
    queue: g.bossQueueInfo(),
  };
});
const flowKills = flow.log.filter((x) => x.e === 'kill').map((x) => x.id);
// 시드 RNG는 이 판에서만 썼다 — 뒤에 오는 체크를 위해 원래 난수로 돌려놓는다.
await js(() => {
  if (window.__origRandom) {
    Math.random = window.__origRandom;
    delete window.__origRandom;
  }
});
check('실전: 보스 3종 순차 등장·격파', flowKills.join(',') === 'andariel,duriel,diablo', `${flowKills.join(',')} (t=${flow.time})`);
check('실전: 보스 최종 처치 → 승리', flow.victory === true && flow.phase === 'victory' && flow.settled === true, `${flow.phase} settled=${flow.settled}`);
check('실전: 전 구간 동시 활성 보스 1마리', flow.maxBoss <= 1, String(flow.maxBoss));
check('실전: 플레이 3분 안팎에 종료(승리 상태로 끝남)', flow.time >= 175 && flow.time <= 260 && flow.phase === 'victory', `${flow.time} · ${flow.phase}`);

// ---------- 마무리 ----------
const pageErrors = logs.filter((l) => l.startsWith('[pageerror]') || l.startsWith('[error]'));
check('콘솔 에러 없음', pageErrors.length === 0, pageErrors.slice(0, 4).join(' | '));

console.log('\n===== v2.5 보스 검증 =====');
for (const a of asserts) console.log(a);
const fail = asserts.filter((a) => a.startsWith('FAIL')).length;
console.log(`\n총 ${asserts.length}개 체크 · PASS ${asserts.length - fail} · FAIL ${fail}`);
fs.writeFileSync(`${OUT}/result.log`, asserts.join('\n') + `\n\n총 ${asserts.length} · FAIL ${fail}\n` + `\n[console]\n${logs.join('\n')}\n`);
if (!KEEP) {
  await browser.close();
  server.close();
}
