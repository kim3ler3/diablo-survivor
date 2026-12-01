// v2.5 진행도 상한 검증 — 최종 보스 처치 전에는 99%, 처치 성공에서만 100%
// 7가지 필수 시나리오를 로컬 dist에서 실측하고, 일시정지 미리보기·결과 화면·계정 정산(1% = 1금전)이
// 같은 값으로 맞는지 함께 확인한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v25-progress';
const PORT = 5356;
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v25-progress'],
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
const su = await js(() => window.__ds.ui.signup('progress1', '1234'));
check('정산 확인용 계정 생성', su.ok === true, JSON.stringify(su));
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
// 모든 보스를 처치 불가로 잠근다 — 처치가 필요한 곳은 debug.killBoss()로 실제 처치 경로를 탄다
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
const killBoss = () => js(() => window.__ds.game.debug.killBoss());
const hurtToDeath = () =>
  js(() => {
    const g = window.__ds.game;
    g.debug.godOff();
    g.player.invuln = 0;
    g.debug.hurt(999999);
  });
const pausePreview = async () => {
  await js(() => window.__ds.ui.pause());
  await sleep(150);
  const txt = await js(() => document.querySelector('#pause-stats').textContent.replace(/\s+/g, ' ').trim());
  await js(() => window.__ds.ui.resume());
  return txt;
};
const over = () =>
  js(() => ({
    kicker: document.querySelector('#over-kicker').textContent,
    title: document.querySelector('#over-title').textContent,
    sub: document.querySelector('#over-sub').textContent,
    reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ').trim(),
    hidden: document.querySelector('#over-reward').classList.contains('hidden'),
  }));

await lockBosses();

// ================= 1. 180초 전 사망 (90초 → 50%) =================
await newRun('sorceress');
let g0 = (await acct()).gold;
let s = await stepTo(90.2);
check('1 90초 진행도 = 50%', s.time >= 90 && s.time < 90.5 && s.pct === 50, `t=${s.time} pct=${s.pct}`);
const pv1 = await pausePreview();
check('1 일시정지 미리보기 = 진행도 50% · 나가면 +50금전', /진행도\s*50%\s*·\s*나가면 \+50금전/.test(pv1), pv1);
await hurtToDeath();
await step(0.1);
await sleep(200);
s = await snap();
let a1 = await acct();
const o1 = await over();
check('1 사망 정산 = 50% · +50금전', s.phase === 'dead' && s.pct === 50 && a1.gold - g0 === 50, `pct=${s.pct} goldDelta=${a1.gold - g0}`);
check('1 결과 창 표기 일치', o1.kicker === 'YOU DIED' && o1.reward.includes('+50 금전') && o1.reward.includes('진행도 50%'), o1.reward);
check('1 최종 보스 처치 상태 아님', s.finalBossDefeated === false, String(s.finalBossDefeated));
await shot('s1-die-90s-50pct');

// ================= 2. 180초 이후 최종 보스 대기 중 사망 (200초 → 99%) =================
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(60.6);
let s2 = await snap();
check('2 60초 보스 등장', !!s2.boss && s2.boss.id === 'andariel', JSON.stringify(s2.boss && s2.boss.id));
await stepTo(200.2);
s2 = await snap();
const q2 = s2.bossQueue;
check('2 200초 · 최종 보스가 대기열에 대기', q2.length === 2 && q2[0].id === 'duriel' && q2[1].id === 'diablo' && q2[1].isFinal === true, JSON.stringify(q2));
check('2 200초(180초 초과) 진행도 99% 상한', s2.time >= 200 && s2.pct === 99, `t=${s2.time} pct=${s2.pct}`);
check('2 최종 보스 미처치 상태값 false', s2.finalBossDefeated === false, String(s2.finalBossDefeated));
const pv2 = await pausePreview();
check('2 일시정지 미리보기 = 99% · +99금전', /진행도\s*99%\s*·\s*나가면 \+99금전/.test(pv2), pv2);
await shot('s2-pause-99-final-queued');
await hurtToDeath();
await step(0.1);
await sleep(200);
s2 = await snap();
a1 = await acct();
const o2 = await over();
check('2 대기 중 사망 정산 = 99% · +99금전', s2.phase === 'dead' && s2.pct === 99 && a1.gold - g0 === 99, `pct=${s2.pct} goldDelta=${a1.gold - g0}`);
check('2 결과 창 표기 일치', o2.kicker === 'YOU DIED' && o2.reward.includes('+99 금전') && o2.reward.includes('진행도 99%'), o2.reward);
check('2 계정 최고 진행도 99% 저장', a1.records.forest.easy.bestPct === 99, JSON.stringify(a1.records.forest.easy));
await shot('s2-die-queued-99pct');

// ================= 3. 최종 보스 전투 중 사망 (190초 → 99%) =================
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(60.6);
await killBoss();
await stepTo(120.6);
let s3 = await snap();
check('3 120초 보스 등장', !!s3.boss && s3.boss.id === 'duriel', JSON.stringify(s3.boss && s3.boss.id));
await killBoss();
await stepTo(180.6);
s3 = await snap();
check('3 180초 최종 보스 등장', !!s3.boss && s3.boss.id === 'diablo' && s3.finalBossDefeated === false, `boss=${s3.boss && s3.boss.id} final=${s3.finalBossDefeated}`);
check('3 최종 보스 표식 isFinal', (await js(() => window.__ds.game.boss.isFinal)) === true);
check('3 최종 보스 등장 직후 99% (100% 아님)', s3.pct === 99, `t=${s3.time} pct=${s3.pct}`);
await stepTo(190);
s3 = await snap();
check('3 190초 전투 중 99%', s3.time >= 190 && s3.pct === 99, `t=${s3.time} pct=${s3.pct}`);
await hurtToDeath();
await step(0.1);
await sleep(200);
s3 = await snap();
a1 = await acct();
const o3 = await over();
check('3 전투 중 사망 정산 = 99% · +99금전', s3.phase === 'dead' && s3.pct === 99 && a1.gold - g0 === 99, `pct=${s3.pct} goldDelta=${a1.gold - g0}`);
check('3 결과 창 표기 일치', o3.kicker === 'YOU DIED' && o3.reward.includes('+99 금전') && o3.reward.includes('진행도 99%'), o3.reward);
await shot('s3-die-final-combat-99pct');

// ================= 4. 최종 보스 처치 전 나가기 (210초 → 99%) =================
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(60.6);
await killBoss();
await stepTo(120.6);
await killBoss();
await stepTo(210.2);
let s4 = await snap();
check('4 210초 최종 보스 전투 중', !!s4.boss && s4.boss.id === 'diablo' && s4.time >= 210, `boss=${s4.boss && s4.boss.id} t=${s4.time}`);
check('4 나가기 직전 진행도 99%', s4.pct === 99, String(s4.pct));
const pv4 = await pausePreview();
check('4 일시정지 미리보기 = 99% · +99금전', /진행도\s*99%\s*·\s*나가면 \+99금전/.test(pv4), pv4);
const quitOk = await js(() => window.__ds.game.quitRun());
await sleep(250);
s4 = await snap();
a1 = await acct();
const o4 = await over();
check('4 나가기 처리 = 99% · +99금전', quitOk === true && s4.phase === 'quit' && s4.pct === 99 && a1.gold - g0 === 99, `ok=${quitOk} pct=${s4.pct} goldDelta=${a1.gold - g0}`);
check('4 결과 창 RETREAT 표기 일치', o4.kicker === 'RETREAT' && o4.reward.includes('+99 금전') && o4.reward.includes('진행도 99%'), o4.reward);
await shot('s4-quit-210s-99pct');

// ================= 5·6. 최종 보스 처치 성공 (185초 → 100%, 승리 정산) =================
await newRun('sorceress');
g0 = (await acct()).gold;
const runsBefore = (await acct()).runs;
await stepTo(60.6);
await killBoss();
await stepTo(120.6);
await killBoss();
await stepTo(180.6);
let s5 = await snap();
check('5 최종 보스 등장 후에도 99%', s5.boss && s5.boss.id === 'diablo' && s5.pct === 99, `boss=${s5.boss && s5.boss.id} pct=${s5.pct}`);
await stepTo(185);
s5 = await snap();
check('5 처치 직전 185초 99%', s5.time >= 185 && s5.pct === 99, `t=${s5.time} pct=${s5.pct}`);
await killBoss();
await step(0.2);
await sleep(250);
s5 = await snap();
let a6 = await acct();
const o5 = await over();
check('5 최종 보스 처치 = 승리 · 100%', s5.phase === 'victory' && s5.settled === true && s5.finalBossDefeated === true && s5.pct === 100, `phase=${s5.phase} final=${s5.finalBossDefeated} pct=${s5.pct}`);
// PROJECT 2 PHASE C — 진행도 100 + 최종 보스 60 + 최초 클리어 150 = 310
check('6 승리 정산 = +310금전(보스·최초 클리어 포함)', a6.gold - g0 === 310, `goldDelta=${a6.gold - g0}`);
check('6 결과 창 VICTORY · +310 금전 · 진행도 100%', o5.kicker === 'VICTORY' && o5.reward.includes('+310 금전') && o5.reward.includes('진행도 100%') && o5.reward.includes('최종 보스 처치'), o5.reward);
check('6 클리어 기록 저장', a6.records.forest.easy.cleared === true && a6.records.forest.easy.bestPct === 100 && a6.records.forest.easy.victories >= 1, JSON.stringify(a6.records.forest.easy));
check('6 한 판 정산 1회 기록', a6.runs === runsBefore + 1, `${runsBefore} → ${a6.runs}`);
await shot('s5-victory-100pct');

// ================= 7. 보스 대기열 지연 — 60·120 보스가 늦게 잡혀 최종 보스가 220초 이후 =================
await newRun('sorceress');
g0 = (await acct()).gold;
await stepTo(215.2);
let s7 = await snap();
check('7 215초 · 60초 보스 생존 + 대기열에 120초·최종 보스', s7.boss && s7.boss.id === 'andariel' && s7.bossQueue.length === 2 && s7.bossQueue[1].isFinal === true, `boss=${s7.boss && s7.boss.id} queue=${JSON.stringify(s7.bossQueue)}`);
check('7 지연 중 진행도 99%', s7.time >= 215 && s7.pct === 99, `t=${s7.time} pct=${s7.pct}`);
await killBoss();
await stepTo(218.8);
let s7b = await snap();
check('7 120초 보스가 늦게 등장', s7b.boss && s7b.boss.id === 'duriel' && s7b.bossQueue.length === 1 && s7b.bossQueue[0].isFinal === true, `boss=${s7b.boss && s7b.boss.id} queue=${JSON.stringify(s7b.bossQueue)}`);
check('7 늦은 120초 보스 전투 중 99%', s7b.pct === 99, `t=${s7b.time} pct=${s7b.pct}`);
await killBoss();
await stepTo(222.5);
let s7c = await snap();
check('7 최종 보스가 220초 이후 등장', !!s7c.boss && s7c.boss.id === 'diablo' && s7c.time > 220, `boss=${s7c.boss && s7c.boss.id} t=${s7c.time}`);
check('7 220초 이후 최종 보스 전투 중 99%', s7c.pct === 99 && s7c.finalBossDefeated === false, `t=${s7c.time} pct=${s7c.pct}`);
await stepTo(226);
s7c = await snap();
check('7 226초에도 처치 전 99% 유지', s7c.pct === 99, `t=${s7c.time} pct=${s7c.pct}`);
const pv7 = await pausePreview();
check('7 일시정지 미리보기 = 99% · +99금전', /진행도\s*99%\s*·\s*나가면 \+99금전/.test(pv7), pv7);
await shot('s7-delayed-final-99pct');
await killBoss();
await step(0.2);
await sleep(250);
s7 = await snap();
a1 = await acct();
const o7 = await over();
check('7 지연 흐름 처치 후 100%', s7.phase === 'victory' && s7.pct === 100 && s7.finalBossDefeated === true, `phase=${s7.phase} pct=${s7.pct}`);
// 이미 클리어한 전장이라 최초 클리어 보너스 없음 → 100 + 60 = 160
check('7 지연 흐름 승리 정산 +160금전(최초 클리어 없음)', a1.gold - g0 === 160 && o7.reward.includes('+160 금전') && o7.reward.includes('진행도 100%'), `goldDelta=${a1.gold - g0} / ${o7.reward}`);
check('7 지연 흐름 클리어 기록 저장', a1.records.forest.easy.cleared === true, JSON.stringify(a1.records.forest.easy));
await shot('s7-victory-100pct');

// ================= 추가: 180초 경계·재시작 초기화·다른 판 상한 =================
await newRun('amazon');
let sb = await snap();
check('추가 새 판 시작 = 0% · 처치 상태 false', sb.time === 0 && sb.pct === 0 && sb.finalBossDefeated === false, `t=${sb.time} pct=${sb.pct} final=${sb.finalBossDefeated}`);
await stepTo(179.9);
sb = await snap();
check('추가 179.9초 = 99% (계산값 99)', sb.pct === 99, `t=${sb.time} pct=${sb.pct}`);
await stepTo(180.05);
sb = await snap();
check('추가 180초 도달 = 100%가 아니라 99%', sb.time >= 180 && sb.pct === 99, `t=${sb.time} pct=${sb.pct}`);
const ok180 = await js(() => {
  const g = window.__ds.game;
  const keep = g.time;
  g.time = 180;
  const at180 = g.runProgress();
  g.time = 400;
  const at400 = g.runProgress();
  g.time = keep;
  return { at180, at400 };
});
check('추가 runProgress 직접 계산 — 180초 99 · 400초 99', ok180.at180 === 99 && ok180.at400 === 99, JSON.stringify(ok180));
const flagCheck = await js(() => {
  const g = window.__ds.game;
  const before = g.runProgress();
  g.finalBossDefeated = true;
  const after = g.runProgress();
  g.finalBossDefeated = false;
  return { before, after };
});
check('추가 finalBossDefeated 하나로만 100% 결정', flagCheck.before === 99 && flagCheck.after === 100, JSON.stringify(flagCheck));

// ---------- 마무리 ----------
const pageErrors = logs.filter((l) => l.startsWith('[pageerror]') || l.startsWith('[error]'));
check('콘솔 에러 없음', pageErrors.length === 0, pageErrors.slice(0, 4).join(' | '));

console.log('\n===== v2.5 진행도 99% 상한 검증 =====');
for (const a of asserts) console.log(a);
const fail = asserts.filter((a) => a.startsWith('FAIL')).length;
console.log(`\n총 ${asserts.length}개 체크 · PASS ${asserts.length - fail} · FAIL ${fail}`);
fs.writeFileSync(`${OUT}/result.log`, asserts.join('\n') + `\n\n총 ${asserts.length} · FAIL ${fail}\n` + `\n[console]\n${logs.join('\n')}\n`);
if (!KEEP) {
  await browser.close();
  server.close();
}
