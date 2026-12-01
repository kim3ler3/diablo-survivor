// v2.5 실제 생존 시간 표시 검증 — 결과 화면·일시정지·기록 저장이 stage.duration(180초)에
// 잘리지 않고 실제 생존 시간(this.time)을 그대로 쓰는지 7가지 시나리오로 실측한다.
// 진행도 99% 상한(runProgress)·보상(1% = 1금전)·타이머는 그대로인지 함께 확인한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-time';
const PORT = 5361;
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v25-time'],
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
const acct = () => js(() => window.__ds.accountState());

// ---------- 로드 · 계정 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(250);
check('버전 2.6 이상', ['2.6.0', '2.7.0', '2.8.0-base', '2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(await js(() => window.__ds.version)), await js(() => window.__ds.version));
const su = await js(() => window.__ds.ui.signup('timecheck1', '1234'));
check('실측용 계정 생성', su.ok === true, JSON.stringify(su));
await js(() => window.__ds.ui.toHome());

// ---------- 테스트 도우미 ----------
const freeze = () =>
  js(() => {
    const g = window.__ds.game;
    if (!g.__frozen) {
      Object.defineProperty(g, 'frame', { value: () => {}, configurable: true, writable: true });
      g.__frozen = true;
    }
  });
const lockBosses = () =>
  js(() => {
    const g = window.__ds.game;
    if (g.__bossLocked) return;
    const orig = g.spawnBoss.bind(g);
    g.spawnBoss = (id, opts) => {
      const b = orig(id, opts);
      if (b) {
        b.hp = 1e9;
        b.maxHp = 1e9;
      }
      return b;
    };
    g.__bossLocked = true;
  });
async function newRun(hero = 'sorceress', stage = 'forest') {
  await js(
    (h, s) => {
      const ds = window.__ds;
      localStorage.removeItem('diablo-survivor-best'); // 판마다 게스트 기록을 비워 그 판의 값만 보이게
      ds.ui.toHome();
      ds.ui.playHero(h, s, 'easy');
      const g = ds.game;
      g.debug.god();
      g.hooks.onLevelUp = () => {};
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
async function stepTo(target) {
  let guard = 0;
  while (guard++ < 60) {
    const s = await snap();
    if (s.time >= target - 0.001 || s.phase !== 'playing') return s;
    await step(Math.min(20, target - s.time));
  }
  return snap();
}
const setTime = (t) => js((v) => window.__ds.game.debug.setTime(v), t);
const killBoss = () => js(() => window.__ds.game.debug.killBoss());
const hurtToDeath = () =>
  js(() => {
    const g = window.__ds.game;
    g.debug.godOff();
    g.player.invuln = 0;
    g.debug.hurt(999999);
  });
const pauseText = async () => {
  await js(() => window.__ds.ui.pause());
  await sleep(150);
  const txt = await js(() => document.querySelector('#pause-stats').textContent.replace(/\s+/g, ' ').trim());
  await js(() => window.__ds.ui.resume());
  return txt;
};
const over = () =>
  js(() => ({
    kicker: document.querySelector('#over-kicker').textContent,
    sub: document.querySelector('#over-sub').textContent.replace(/\s+/g, ' ').trim(),
    stats: document.querySelector('#over-stats').textContent.replace(/\s+/g, ' ').trim(),
    reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ').trim(),
  }));
const guestRecord = () =>
  js(() => {
    try {
      return JSON.parse(localStorage.getItem('diablo-survivor-best') || 'null');
    } catch {
      return null;
    }
  });
const surviveOf = (t) => {
  const hit = t.match(/생존(?: 시간)?\s*(\d\d:\d\d)/);
  return hit ? hit[1] : null;
};
/** 결과 화면(부제·통계 그리드)·게스트 기록·계정 기록에서 읽은 생존 시간을 한 번에 모은다 */
async function readTimeViews() {
  const o = await over();
  const subHit = o.sub.match(/(\d\d:\d\d)/);
  return {
    sub: subHit ? subHit[1] : null,
    stats: surviveOf(o.stats),
    record: (await guestRecord())?.time || null,
    acc: (await acct()).records.forest.easy.bestTime,
    rawSub: o.sub,
    over: o,
  };
}

await lockBosses();

// ============ 1. 90초 사망 → 01:30 · 50% · +50금전 ============
await newRun('sorceress');
const timers0 = await js(() => ({
  duration: window.__ds.game.stage.duration,
  bossAt: window.__ds.game.stage.bossAt.slice(),
}));
check('게임 타이머 정의 불변 (duration 180 · 보스 60/120/180)', timers0.duration === 180 && JSON.stringify(timers0.bossAt) === '[60,120,180]', JSON.stringify(timers0));
let g0 = (await acct()).gold;
let s = await stepTo(90.2);
await setTime(90);
const pv1 = await pauseText();
check('1 일시정지 생존 시간 = 01:30', /생존\s*01:30/.test(pv1), pv1);
await hurtToDeath();
await sleep(200);
s = await snap();
let a = await acct();
let v = await readTimeViews();
check('1 결과 화면 생존 시간 = 01:30', v.sub === '01:30' && v.stats === '01:30', `sub="${v.rawSub}" stats="${v.stats}" ${v.over.stats}`);
check('1 게스트 기록 저장 = 01:30', v.record === '01:30', String(v.record));
check('1 계정 최고 생존 시간 = 90초', v.acc === 90, String(v.acc));
check('1 진행도 50% · +50금전', s.phase === 'dead' && s.pct === 50 && a.gold - g0 === 50, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('1 결과 창 YOU DIED · +50 금전 · 진행도 50%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+50 금전') && v.over.reward.includes('진행도 50%'), v.over.reward);
await shot('s1-90s-0130');

// ============ 2. 180초 사망 → 03:00 · 99% · +99금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(180.2);
await setTime(180);
const pv2 = await pauseText();
check('2 일시정지 생존 시간 = 03:00', /생존\s*03:00/.test(pv2), pv2);
await hurtToDeath();
await sleep(200);
s = await snap();
a = await acct();
v = await readTimeViews();
check('2 결과 화면 생존 시간 = 03:00', v.sub === '03:00' && v.stats === '03:00', `sub="${v.rawSub}" stats="${v.stats}"`);
check('2 게스트 기록 저장 = 03:00', v.record === '03:00', String(v.record));
check('2 계정 최고 생존 시간 = 180초', v.acc === 180, String(v.acc));
check('2 진행도 99% · +99금전', s.phase === 'dead' && s.pct === 99 && a.gold - g0 === 99, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('2 결과 창 YOU DIED · +99 금전 · 진행도 99%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+99 금전') && v.over.reward.includes('진행도 99%'), v.over.reward);
await shot('s2-180s-0300');

// ============ 3. 200초 사망 → 03:20 · 99% · +99금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(200.2);
await setTime(200);
const pv3 = await pauseText();
check('3 일시정지 생존 시간 = 03:20', /생존\s*03:20/.test(pv3), pv3);
await hurtToDeath();
await sleep(200);
s = await snap();
a = await acct();
v = await readTimeViews();
check('3 결과 화면 생존 시간 = 03:20 (180초에 잘리지 않음)', v.sub === '03:20' && v.stats === '03:20', `sub="${v.rawSub}" stats="${v.stats}"`);
check('3 게스트 기록 저장 = 03:20', v.record === '03:20', String(v.record));
check('3 계정 최고 생존 시간 = 200초', v.acc === 200, String(v.acc));
check('3 진행도 99% · +99금전', s.phase === 'dead' && s.pct === 99 && a.gold - g0 === 99, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('3 결과 창 YOU DIED · +99 금전 · 진행도 99%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+99 금전') && v.over.reward.includes('진행도 99%'), v.over.reward);
await shot('s3-200s-0320');

// ============ 4. 222초 사망 → 03:42 · 99% · +99금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(222.2);
await setTime(222);
const pv4 = await pauseText();
check('4 일시정지 생존 시간 = 03:42', /생존\s*03:42/.test(pv4), pv4);
await hurtToDeath();
await sleep(200);
s = await snap();
a = await acct();
v = await readTimeViews();
check('4 결과 화면 생존 시간 = 03:42', v.sub === '03:42' && v.stats === '03:42', `sub="${v.rawSub}" stats="${v.stats}"`);
check('4 게스트 기록 저장 = 03:42', v.record === '03:42', String(v.record));
check('4 계정 최고 생존 시간 = 222초', v.acc === 222, String(v.acc));
check('4 진행도 99% · +99금전', s.phase === 'dead' && s.pct === 99 && a.gold - g0 === 99, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('4 결과 창 YOU DIED · +99 금전 · 진행도 99%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+99 금전') && v.over.reward.includes('진행도 99%'), v.over.reward);
await shot('s4-222s-0342');

// ============ 5. 최종 보스 대기 중 사망 (200초) → 03:20 · 99% · +99금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(200.2);
s = await snap();
check('5 200초 · 전투 보스 생존 + 최종 보스 대기열', !!s.boss && s.bossQueue.some((q) => q.isFinal) && s.finalBossDefeated === false, `boss=${s.boss && s.boss.id} queue=${JSON.stringify(s.bossQueue)}`);
await setTime(200);
const pv5 = await pauseText();
check('5 일시정지 생존 시간 = 03:20', /생존\s*03:20/.test(pv5), pv5);
await hurtToDeath();
await sleep(200);
s = await snap();
a = await acct();
v = await readTimeViews();
check('5 결과 화면 생존 시간 = 03:20', v.sub === '03:20' && v.stats === '03:20', `sub="${v.rawSub}" stats="${v.stats}"`);
check('5 게스트 기록 저장 = 03:20', v.record === '03:20', String(v.record));
check('5 계정 최고 생존 시간 = 222초 유지 (200초는 갱신값 아님)', v.acc === 222, String(v.acc));
check('5 진행도 99% · +99금전', s.phase === 'dead' && s.pct === 99 && a.gold - g0 === 99, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('5 결과 창 YOU DIED · +99 금전 · 진행도 99%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+99 금전') && v.over.reward.includes('진행도 99%'), v.over.reward);
await shot('s5-queued-die-200s-0320');

// ============ 6. 최종 보스 전투 중 사망 (205초) → 03:25 · 99% · +99금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(60.6);
await killBoss();
await stepTo(120.6);
await killBoss();
await stepTo(205.2);
s = await snap();
check('6 205초 · 최종 보스(diablo) 전투 중 · 미처치', s.boss && s.boss.id === 'diablo' && s.finalBossDefeated === false, `boss=${s.boss && s.boss.id} final=${s.finalBossDefeated}`);
await setTime(205);
const pv6 = await pauseText();
check('6 일시정지 생존 시간 = 03:25', /생존\s*03:25/.test(pv6), pv6);
await hurtToDeath();
await sleep(200);
s = await snap();
a = await acct();
v = await readTimeViews();
check('6 결과 화면 생존 시간 = 03:25', v.sub === '03:25' && v.stats === '03:25', `sub="${v.rawSub}" stats="${v.stats}"`);
check('6 게스트 기록 저장 = 03:25', v.record === '03:25', String(v.record));
check('6 계정 최고 생존 시간 = 222초 유지 (205초는 갱신값 아님)', v.acc === 222, String(v.acc));
check('6 진행도 99% · +99금전', s.phase === 'dead' && s.pct === 99 && a.gold - g0 === 99, `phase=${s.phase} pct=${s.pct} goldDelta=${a.gold - g0}`);
check('6 결과 창 YOU DIED · +99 금전 · 진행도 99%', v.over.kicker === 'YOU DIED' && v.over.reward.includes('+99 금전') && v.over.reward.includes('진행도 99%'), v.over.reward);
await shot('s6-final-combat-die-205s-0325');

// ============ 7. 최종 보스 처치 승리 (185초) → 03:05 · 100% · +100금전 ============
await newRun('sorceress');
g0 = (await acct()).gold;
const runsBefore = (await acct()).runs;
await js(() => localStorage.removeItem('diablo-survivor-best'));
await stepTo(60.6);
await killBoss();
await stepTo(120.6);
await killBoss();
await stepTo(185.2);
s = await snap();
check('7 185초 · 최종 보스 전투 중 · 미처치', s.boss && s.boss.id === 'diablo' && s.finalBossDefeated === false, `boss=${s.boss && s.boss.id}`);
await setTime(185);
await killBoss();
await sleep(250);
s = await snap();
a = await acct();
v = await readTimeViews();
check('7 승리 상태 · 100%', s.phase === 'victory' && s.finalBossDefeated === true && s.pct === 100, `phase=${s.phase} final=${s.finalBossDefeated} pct=${s.pct}`);
check('7 결과 화면 생존 시간 = 03:05 (통계 그리드)', v.stats === '03:05', `sub="${v.rawSub}" stats="${v.stats}"`);
check('7 승리 부제는 시간 대신 100% 달성 문구 (기존 문구 유지)', v.sub === null && /진행도 100% 달성/.test(v.rawSub), v.rawSub);
check('7 게스트 기록 저장 = 03:05', v.record === '03:05', String(v.record));
check('7 계정 최고 생존 시간 = 222초 유지', v.acc === 222, String(v.acc));
// PROJECT 2 PHASE C — 진행도 100 + 보스 60 + 최초 클리어 150 = 310
check('7 승리 정산 +310금전', a.gold - g0 === 310, `goldDelta=${a.gold - g0}`);
check('7 결과 창 VICTORY · +310 금전 · 진행도 100%', v.over.kicker === 'VICTORY' && v.over.reward.includes('+310 금전') && v.over.reward.includes('진행도 100%'), v.over.reward);
check('7 클리어 기록 · 한 판 1회 정산', a.records.forest.easy.cleared === true && a.runs === runsBefore + 1, `cleared=${a.records.forest.easy.cleared} runs=${runsBefore}→${a.runs}`);
await shot('s7-victory-185s-0305');

// ============ 추가: 표시 규칙·경계 회귀 ============
await newRun('amazon');
await stepTo(200.2);
const frac = await js(() => {
  const g = window.__ds.game;
  const t = g.time;
  const info = g.runInfo('dead');
  return { t: +t.toFixed(3), infoTime: +info.time.toFixed(3), infoPct: info.pct };
});
check('추가 runInfo가 시간을 자르지 않음 (200.2초 → 200.2)', frac.infoTime === frac.t && frac.infoTime > 180, JSON.stringify(frac));
const clampedCheck = await js(() => {
  const g = window.__ds.game;
  const keep = g.time;
  g.time = 400;
  const info = g.runInfo('dead');
  const pct = g.runProgress();
  const snapTime = g.getSnapshot().time;
  g.time = keep;
  return { time: info.time, rawTime: info.rawTime, pct, snapTime };
});
check('추가 400초에서도 runInfo.time = 400 · rawTime = 400', clampedCheck.time === 400 && clampedCheck.rawTime === 400, JSON.stringify(clampedCheck));
check('추가 400초에서도 진행도 상한 99% 유지', clampedCheck.pct === 99, String(clampedCheck.pct));
await js(() => window.__ds.ui.pause());
await sleep(120);
const ceilPause = await js(() => document.querySelector('#pause-stats').textContent.replace(/\s+/g, ' ').trim());
await js(() => window.__ds.ui.resume());
check('추가 표시 규칙: 200.2초 → 03:21 (fmtTime 초 올림, 기존 규칙 그대로)', /생존\s*03:21/.test(ceilPause), ceilPause);
await js(() => window.__ds.ui.quit());
await sleep(200);
const hudFinal = await js(() => document.querySelector('#hud-timer').textContent);
check('추가 HUD 타이머 문구 불변', hudFinal === '최종 결전' || /^\d\d:\d\d$/.test(hudFinal), hudFinal);
await js(() => window.__ds.ui.toHome());

// ---------- 마무리 ----------
const pageErrors = logs.filter((l) => l.startsWith('[pageerror]') || l.startsWith('[error]'));
check('콘솔 에러 없음', pageErrors.length === 0, pageErrors.slice(0, 4).join(' | '));

console.log('\n===== v2.5 실제 생존 시간 표시 검증 =====');
for (const a of asserts) console.log(a);
const fail = asserts.filter((a) => a.startsWith('FAIL')).length;
console.log(`\n총 ${asserts.length}개 체크 · PASS ${asserts.length - fail} · FAIL ${fail}`);
fs.writeFileSync(`${OUT}/result.log`, asserts.join('\n') + `\n\n총 ${asserts.length} · FAIL ${fail}\n` + `\n[console]\n${logs.join('\n')}\n`);
if (!KEEP) {
  await browser.close();
  server.close();
}
