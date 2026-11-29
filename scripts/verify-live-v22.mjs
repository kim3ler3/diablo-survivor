// 디아블로 서바이버 v2.2 — 라이브(GitHub Pages) 검증
// https://kim3ler3.github.io/diablo-survivor/ 를 직접 열어 체력바·3배속·계정·정산·영구강화를 확인한다.
import fs from 'node:fs';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const LIVE = process.env.DS_URL || 'https://kim3ler3.github.io/diablo-survivor/';
const OUT = '/workspace/browser/diablo-survivor-v22-live-2026-11-29';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v22-live'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});

const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

const logs = [];
const asserts = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));

function check(name, cond, detail = '') {
  asserts.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}

let shotN = 0;
async function shot(name) {
  shotN++;
  const p = `${OUT}/live-${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p);
  return p;
}

const js = (fn, ...args) => page.evaluate(fn, ...args);
const acct = () => js(() => window.__ds?.accountState?.() || null);
const phase = () => js(() => window.__ds.game.phase);

async function ensurePlaying(maxClicks = 14) {
  let i = 0;
  while ((await phase()) === 'levelup' && i < maxClicks) {
    await js(() => document.querySelectorAll('.pick-card')[0]?.click());
    await sleep(120);
    i++;
  }
  if ((await phase()) === 'paused') await js(() => document.querySelector('#btn-resume')?.click());
}

async function advance(seconds) {
  const st0 = await js(() => window.__ds.state());
  const target = st0.time + seconds;
  let guard = 0;
  while (guard++ < 300) {
    const ph = await phase();
    if (ph === 'levelup') {
      await js(() => document.querySelector('.pick-card')?.click());
      await sleep(90);
      continue;
    }
    if (ph !== 'playing') break;
    const cur = await js(() => window.__ds.state());
    if (cur.time >= target) break;
    await js((c) => window.__ds.game.debug.step(c), Math.min(1.5, target - cur.time));
    await sleep(20);
  }
}

const t0 = Date.now();
await page.goto(LIVE, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await sleep(400);

check('라이브 버전 2.2.0', (await js(() => window.__ds.version)) === '2.2.0', await js(() => window.__ds.version));
check('라이브 홈 · 계정 바(GUEST)', await js(() => document.querySelector('#acct-badge').textContent === 'GUEST'));
check('영웅 5종 · 이미지 로드', await js(() => [...document.querySelectorAll('.hero-card-img')].every((i) => i.complete && i.naturalWidth > 200)));
await shot('home-390x844');

// 회원가입 → 게스트 → 로그인
const up = await js(() => window.__ds.ui.signup('live22', 'abcd'));
check('라이브 회원가입', up.ok && up.id === 'live22', JSON.stringify(up));
check('가입 후 ACCOUNT 배지 · 강화소 버튼', await js(() => document.querySelector('#acct-badge').textContent === 'ACCOUNT' && !document.querySelector('#btn-shop').classList.contains('hidden')));
await js(() => window.__ds.ui.logout());
check('로그아웃 → 게스트', (await acct()).loggedIn === false);
const login = await js(() => window.__ds.ui.login('live22', 'abcd'));
check('라이브 로그인', login.ok && (await acct()).id === 'live22');

// 플레이: HP 바 · 발밑 바 · 배속
await js(() => {
  window.__ds.ui.setDifficulty('easy');
  window.__ds.ui.selectHero('amazon');
  window.__ds.ui.startGame('forest');
});
await sleep(500);
await ensurePlaying();
await js(() => window.__ds.ui.syncHud());
const hud = await js(() => ({
  text: document.querySelector('#hud-hp-txt').textContent,
  w: parseFloat(document.querySelector('#hud-hp-fill').style.width),
  state: document.querySelector('#hud-hp').dataset.state,
  foot: window.__ds.renderer.lastHpBar,
}));
check('라이브 HUD 체력바 · 수치', /^HP \d+ \/ \d+$/.test(hud.text) && hud.w === 100 && hud.state === 'high', `${hud.text} ${hud.w}%`);
check('라이브 발밑 체력바 그려짐', !!hud.foot && hud.foot.pct === 100, JSON.stringify(hud.foot));
const speeds = [];
for (let i = 0; i < 4; i++) {
  speeds.push((await js(() => window.__ds.game.speed)));
  await js(() => document.querySelector('#btn-speed').click());
  await js(() => window.__ds.ui.syncHud());
  await sleep(70);
}
check('라이브 배속 순환 1 → 1.5 → 2 → 3', speeds.join(',') === '1,1.5,2,3', speeds.join(','));
check('3x 표기', (await js(() => document.querySelector('#btn-speed').textContent)) === '1x' && (await js(() => window.__ds.game.speed)) === 1);
await js(() => window.__ds.ui.setSpeed(3));
await sleep(150);
await shot('play-3x-hpbar-390x844');
await js(() => window.__ds.ui.setSpeed(1));
await advance(45);
await ensurePlaying();
await shot('play-390x844');

// 중도 나가기 정산
const st = await js(() => window.__ds.state());
const pct = st.pct;
await js(() => document.querySelector('#btn-pause').click());
await sleep(180);
await js(() => document.querySelector('#btn-quit').click());
await sleep(350);
const a1 = await acct();
const over = await js(() => ({ kicker: document.querySelector('#over-kicker').textContent, reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ') }));
check('라이브 중도 나가기 정산', a1.gold === pct && over.reward.includes(`+${pct} 금전`), `pct ${pct} gold ${a1.gold} · ${over.reward}`);
check('라이브 RETREAT 결과 창', over.kicker === 'RETREAT');
await shot('over-quit-reward-390x844');

// 두 판째 — 1강(50금전)을 살 수 있게 금전을 더 모은다
await js(() => document.querySelector('#btn-retry').click());
await sleep(400);
await ensurePlaying();
await js(() => window.__ds.game.debug.god());
await advance(45);
await ensurePlaying();
await js(() => document.querySelector('#btn-pause').click());
await sleep(180);
await js(() => document.querySelector('#btn-quit').click());
await sleep(350);
const goldBefore = (await acct()).gold;
check('두 판 정산 누적', goldBefore >= 50, `gold ${goldBefore}`);

// 강화소 구매
const shopOk = await js(() => window.__ds.ui.openShop());
check('라이브 강화소 열림', shopOk && (await js(() => !document.querySelector('#modal-shop').classList.contains('hidden'))));
const buy = await js(() => window.__ds.ui.buyFromShop('atk', 1));
check('라이브 공격력 +1강 (50금전)', buy.ok && buy.level === 1 && buy.gold === goldBefore - 50, JSON.stringify(buy));
await sleep(200);
await shot('shop-390x844');
await js(() => window.__ds.ui.closeShop());

// 강화 반영 확인
await js(() => window.__ds.ui.toHome());
await js(() => {
  window.__ds.game.phase = 'menu';
  window.__ds.ui.startGame('forest');
});
await sleep(400);
await ensurePlaying();
const st2 = await js(() => window.__ds.state());
check('라이브 강화가 전투에 반영(dmgMult)', Math.abs(st2.dmgMult - 1.01) < 1e-6, `dmgMult ${st2.dmgMult}`);

// 768×700 (폴드 펼친 화면)
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(600);
await js(() => window.__ds.ui.toHome());
await sleep(400);
await shot('home-768x700');
await js(() => {
  window.__ds.game.phase = 'menu';
  window.__ds.ui.startGame('forest');
});
await sleep(500);
await ensurePlaying();
await js(() => window.__ds.ui.syncHud());
await sleep(300);
await shot('play-768x700');
const hud768 = await js(() => ({ text: document.querySelector('#hud-hp-txt').textContent, w: document.querySelector('#hud-hp').getBoundingClientRect().width }));
check('768×700 HUD 체력바', /^HP \d+ \/ \d+$/.test(hud768.text) && hud768.w <= 421, `${hud768.text} / ${Math.round(hud768.w)}px`);

// 세션 복원
await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await sleep(300);
check('라이브 새로고침 후 로그인·금전 유지', (await acct()).id === 'live22' && (await acct()).gold === goldBefore - 50, JSON.stringify((await acct()).gold));

// ---------- 14. 연속 플레이 gemCount (2번째 판에서 보석이 1개로 뭉치지 않는지) ----------
// 2단계 수정(gemCount 초기화)이 라이브 배포본에서도 적용됐는지 확인한다.
await js(() => {
  window.__ds.ui.setDifficulty('easy');
  window.__ds.ui.selectHero('amazon');
  window.__ds.game.phase = 'menu';
  window.__ds.ui.startGame('forest');
});
await sleep(500);
await ensurePlaying();
await js(() => window.__ds.game.debug.god());
const liveRun1 = await js(() => {
  const g = window.__ds.game;
  g.phase = 'paused';
  for (let iy = 0; iy < 5; iy++) for (let ix = 0; ix < 6; ix++) g.dropGem(205 + ix * 260, 205 + iy * 270, 5);
  const out = { gemCount: g.gemCount, gems: g.pickups.filter((x) => x.type === 'gem').length };
  g.phase = 'playing';
  return out;
});
check('라이브 1번째 판 보석 30개 개별 생성', liveRun1.gemCount === 30 && liveRun1.gems === 30, JSON.stringify(liveRun1));
const liveEnd1 = await js(() => {
  window.__ds.game.debug.quit();
  return { gemCount: window.__ds.game.gemCount, gems: window.__ds.game.pickups.filter((x) => x.type === 'gem').length };
});
check('라이브 1번째 판 종료 시 gemCount = 남은 보석 수', liveEnd1.gemCount === liveEnd1.gems, JSON.stringify(liveEnd1));
await sleep(350);
await js(() => document.querySelector('#btn-retry').click());
await sleep(450);
await ensurePlaying();
await js(() => window.__ds.game.debug.god());
const liveRun2 = await js(() => {
  const g = window.__ds.game;
  const startCount = g.gemCount;
  const startGems = g.pickups.filter((x) => x.type === 'gem').length;
  g.phase = 'paused';
  for (const [x, y] of [
    [620, 520],
    [920, 520],
    [1220, 520],
  ])
    g.dropGem(x, y, 3);
  const gems = g.pickups.filter((x) => x.type === 'gem');
  const out = { startCount, startGems, gemCount: g.gemCount, gems: gems.length, xps: gems.map((x) => x.xp) };
  g.phase = 'playing';
  return out;
});
check('라이브 2번째 판 시작 gemCount = 0', liveRun2.startCount === 0 && liveRun2.startGems === 0, JSON.stringify(liveRun2));
check('라이브 2번째 판 보석 3개 개별 드롭(1개 병합 아님)', liveRun2.gemCount === 3 && liveRun2.gems === 3 && liveRun2.xps.every((v) => v === 3), JSON.stringify(liveRun2));
const liveXp = await js(() => {
  const g = window.__ds.game;
  g.player.xp = 0;
  g.player.xpNext = 1000;
  const t = g.pickups.filter((x) => x.type === 'gem')[0];
  const gain = t.xp;
  g.player.x = t.x;
  g.player.y = t.y;
  g.debug.step(0.25);
  return { gain, xp: g.player.xp, gems: g.pickups.filter((x) => x.type === 'gem').length, gemCount: g.gemCount };
});
check('라이브 2번째 판 경험치 획득 정상', liveXp.xp === liveXp.gain && liveXp.gems === 2 && liveXp.gemCount === 2, JSON.stringify(liveXp));
await shot('live-gems-run2');

const errs = logs.filter((l) => (l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]')) && !l.includes('net::ERR_ABORTED'));
check('라이브 콘솔 에러 0건', errs.length === 0, errs.slice(0, 5).join(' | '));

console.log('\n===== VERIFY v2.2 라이브 =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await browser.close();
