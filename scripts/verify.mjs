// 디아블로 서바이버 — 로컬 headless Chromium 검증 하네스
// 390x844(모바일) / 768x700(갤럭시 Z 폴드 펼침) 두 뷰포트에서 게임플레이 전 기능과 레이아웃을 검사한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-2026-11-29';
const PORT = 5341;
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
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
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    'content-length': buf.length,
  });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 이미 추출된 headless Chromium 을 직접 사용한다(/tmp 여유 부족 회피)
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo'],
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
async function shot(name, full = false) {
  shotN++;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p, fullPage: full });
  console.log('SHOT', p);
  return p;
}

async function state() {
  return page.evaluate(() => window.__ds?.state?.() || null);
}

async function advance(seconds, maxClicks = 30) {
  let left = seconds;
  let guard = 0;
  while (left > 0 && guard++ < 200) {
    const chunk = Math.min(5, left);
    await page.evaluate((c) => {
      const g = window.__ds.game;
      if (g.phase === 'playing') g.debug.step(c);
    }, chunk);
    left -= chunk;
    let phase = await page.evaluate(() => window.__ds.game.phase);
    let clicks = 0;
    while (phase === 'levelup' && clicks < maxClicks) {
      const n = await page.evaluate(() => document.querySelectorAll('.pick-card').length);
      if (n > 0) {
        await page.evaluate(() => document.querySelector('.pick-card').click());
      }
      await sleep(140);
      phase = await page.evaluate(() => window.__ds.game.phase);
      clicks++;
    }
    await sleep(16);
  }
}

async function ensurePlaying(maxClicks = 10) {
  let i = 0;
  while ((await page.evaluate(() => window.__ds.game.phase)) === 'levelup' && i < maxClicks) {
    await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
    await sleep(180);
    i++;
  }
  const ph = await page.evaluate(() => window.__ds.game.phase);
  if (ph === 'paused') await page.evaluate(() => document.querySelector('#btn-resume')?.click());
  return ph;
}

async function clickBtn(sel) {
  try {
    await page.click(sel);
  } catch {
    await page.evaluate((s) => document.querySelector(s)?.click(), sel);
  }
}

async function layoutReport(label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const targets = [
      '#app',
      '#game',
      '#hud',
      '.hud-xp',
      '.hud-top',
      '.hud-buttons',
      '.hud-slots',
      '.hud-bottom',
      '.hud-boss',
      '#screen-home',
      '.home-wrap',
      '.hero-list',
      '.hero-detail',
      '.home-foot',
      '#screen-stage',
      '.stage-wrap',
      '.stage-list',
      '#modal-levelup .modal-card',
      '#modal-pause .modal-card',
      '#modal-over .modal-card',
    ];
    const bad = [];
    for (const sel of targets) {
      const el = document.querySelector(sel);
      if (!el) continue;
      if (el.classList?.contains('hidden')) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) continue;
      if (b.left < -1 || b.top < -1 || b.right > vw + 1 || b.bottom > vh + 1) {
        bad.push(`${sel} => ${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)} / vp ${vw}x${vh}`);
      }
    }
    return {
      vw,
      vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      bodyScrollW: document.body.scrollWidth,
      bodyScrollH: document.body.scrollHeight,
      canvasW: document.querySelector('#game').getBoundingClientRect().width,
      canvasH: document.querySelector('#game').getBoundingClientRect().height,
      dpr: window.devicePixelRatio,
      bad,
    };
  });
  check(`${label} 문서 가로 넘침 없음`, r.scrollW <= r.vw + 1, `scrollWidth ${r.scrollW} / vw ${r.vw}`);
  check(`${label} 문서 세로 넘침 없음`, r.scrollH <= r.vh + 1, `scrollHeight ${r.scrollH} / vh ${r.vh}`);
  check(`${label} 캔버스가 화면을 정확히 채움`, Math.abs(r.canvasW - r.vw) <= 1 && Math.abs(r.canvasH - r.vh) <= 1, `${r.canvasW}x${r.canvasH}`);
  check(`${label} UI 요소 뷰포트 잘림 0px`, r.bad.length === 0, r.bad.join(' | '));
  return r;
}

// ---------- 1. 로드 & 홈 ----------
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
check('로딩 완료 후 홈 화면 표시', await page.evaluate(() => !document.querySelector('#screen-home').classList.contains('hidden')));
const heroCount = await page.evaluate(() => document.querySelectorAll('.hero-card').length);
check('홈에 영웅 5종 카드', heroCount === 5, `카드 ${heroCount}개`);
const heroImgsOk = await page.evaluate(() =>
  [...document.querySelectorAll('.hero-card-img')].every((i) => i.complete && i.naturalWidth > 200)
);
check('영웅 일러스트 5장 로드', heroImgsOk);
await sleep(350);
await shot('home-390x844');

// 영웅 선택
await page.click('.hero-card[data-hero="sorceress"]');
await sleep(200);
const selName = await page.evaluate(() => document.querySelector('.hd-name')?.childNodes[0]?.textContent?.trim());
check('소서리스 선택 시 상세 정보 갱신', selName === '소서리스', String(selName));
await shot('home-select-sorceress');

// ---------- 2. 스테이지 선택 ----------
await page.click('#btn-start');
await sleep(350);
const stageCount = await page.evaluate(() => document.querySelectorAll('.stage-card').length);
check('스테이지 3종 표시', stageCount === 3, `카드 ${stageCount}개`);
await shot('stage-select');

await page.click('.stage-card[data-stage="forest"]');
await sleep(600);
let st = await state();
check('게임 시작 — phase playing', st.phase === 'playing', JSON.stringify({ phase: st.phase, hero: st.hero, stage: st.stage }));
check('HUD 표시', await page.evaluate(() => !document.querySelector('#hud').classList.contains('hidden')));
check('시작 무기 = 프로즌 오브', st.weapons[0]?.id === 'frozenOrb', JSON.stringify(st.weapons));
const hudTime = await page.evaluate(() => document.querySelector('#hud-timer').textContent);
check('제한시간 타이머 표시', /^\d\d:\d\d$/.test(hudTime), hudTime);
await sleep(900);
await shot('game-start');

// ---------- 3. 조이스틱 이동 ----------
const before = st.player;
await page.mouse.move(240, 640);
await page.mouse.down();
await sleep(60);
const joyVisible = await page.evaluate(() => !document.querySelector('#joystick').classList.contains('hidden'));
check('터치 드래그 시 가상 조이스틱 표시', joyVisible);
for (let i = 1; i <= 6; i++) {
  await page.mouse.move(240 + i * 12, 640 - i * 4);
  await sleep(35);
}
const joyKnob = await page.evaluate(() => document.querySelector('.joystick-knob').style.transform);
check('조이스틱 노브가 드래그를 따라감', /translate/.test(joyKnob), joyKnob);
await shot('joystick-drag');
await sleep(700);
await page.mouse.up();
await sleep(120);
st = await state();
const movedJoy = Math.hypot(st.player.x - before.x, st.player.y - before.y);
check('조이스틱으로 캐릭터 이동', movedJoy > 30, `이동 ${Math.round(movedJoy)}px`);
const joyHidden = await page.evaluate(() => document.querySelector('#joystick').classList.contains('hidden'));
check('손을 떼면 조이스틱 사라짐', joyHidden);

// ---------- 4. 키보드 이동 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.levelQueue = 0;
  g.player.xpNext = 1e9; // 테스트 중 카드 팝업으로 인한 일시정지 방지
  g.phase = 'playing';
});
const kb0 = (await state()).player;
await page.keyboard.down('KeyD');
const mv = await page
  .waitForFunction(() => window.__ds.game.player.moveX > 0.99, { timeout: 4000 })
  .then(() => true)
  .catch(() => false);
await page.evaluate(() => window.__ds.game.debug.step(0.5));
await page.keyboard.up('KeyD');
await sleep(120);
const kb1 = (await state()).player;
check('WASD 키보드 입력 반영', mv, `moveX ${await page.evaluate(() => window.__ds.game.player.moveX)}`);
check('WASD 키보드 이동', kb1.x - kb0.x > 40, `x ${kb0.x} → ${kb1.x}`);

// ---------- 5. 자동 공격 · 처치 · 보석 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.player.xpNext = 8;
  g.player.xp = 0;
  g.levelQueue = 0;
  g.phase = 'playing';
  g.debug.god();
});
await advance(18);
st = await state();
check('자동 공격으로 적 처치', st.kills > 12, `처치 ${st.kills}`);
check('경험치 보석 획득(자석 흡수)', st.xp > 0 || st.level > 1, `xp ${st.xp} lv ${st.level}`);
check('몬스터 다수 스폰', st.enemies > 5, `적 ${st.enemies}`);
check('레벨업 누적', st.level > 1, `레벨 ${st.level}`);
await shot('combat-auto-attack');

// ---------- 6. 레벨업 3지선다 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.player.xp = 0;
  g.player.xpNext = 10;
  g.levelQueue = 0;
  g.debug.addXp(12);
});
await sleep(300);
const modalUp = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
check('레벨업 시 카드 팝업', modalUp);
const cardCount = await page.evaluate(() => document.querySelectorAll('.pick-card').length);
check('카드 3지선다', cardCount === 3, `카드 ${cardCount}장`);
const pausedDuringCard = await page.evaluate(() => window.__ds.game.phase);
check('카드 선택 중 일시정지', pausedDuringCard === 'levelup', pausedDuringCard);
await shot('levelup-cards');
const beforePick = await state();
await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
await sleep(300);
let clicks = 0;
while ((await page.evaluate(() => window.__ds.game.phase)) === 'levelup' && clicks < 6) {
  await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
  await sleep(220);
  clicks++;
}
st = await state();
const grew =
  st.weapons.length > beforePick.weapons.length ||
  st.weapons.some((w, i) => beforePick.weapons[i] && w.lv > beforePick.weapons[i].lv) ||
  Object.keys(st.passives).length > Object.keys(beforePick.passives).length ||
  Object.values(st.passives).some((v, i) => v > (Object.values(beforePick.passives)[i] || 0));
check('카드 선택 반영(무기/패시브 성장)', grew, JSON.stringify({ w: st.weapons, p: st.passives }));
check('카드 닫히면 전투 재개', st.phase === 'playing', st.phase);

// ---------- 7. 진화(초월) ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.maxWeapon('multiArrow');
  g.debug.givePassive('projectiles', 1);
});
const hasEvo = await page.evaluate(() => window.__ds.game.debug.choices(true).some((c) => c.kind === 'evolve'));
check('무기 Lv.5 + 짝꿍 패시브 Lv.1 → 초월 카드 등장', hasEvo);
await page.evaluate(() => {
  const g = window.__ds.game;
  const c = g.debug.choices(true).find((x) => x.kind === 'evolve');
  if (c) {
    g.phase = 'levelup';
    g.debug.choose(c);
  }
});
await sleep(400);
st = await state();
const evoW = st.weapons.find((w) => w.id === 'multiArrow');
check('초월 무기 각성', !!evoW?.evo, JSON.stringify(evoW));
await shot('evolved-weapon');

// ---------- 8. 보스 등장 · 경고 · HP바 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.setTime(57);
});
await advance(4);
const warnShown = await page
  .waitForFunction(() => !document.querySelector('#hud-boss-warn').classList.contains('hidden'), { timeout: 3000 })
  .then(() => true)
  .catch(() => false);
check('보스 접근 경고 표시', warnShown);
await shot('boss-warning');
await advance(3);
st = await state();
check('1분에 보스 등장', !!st.boss, JSON.stringify(st.boss));
const bossBar = await page
  .waitForFunction(() => !document.querySelector('#hud-boss').classList.contains('hidden'), { timeout: 3000 })
  .then(() => true)
  .catch(() => false);
check('보스 HP 바 표시', bossBar);
await page.evaluate(() => window.__ds.game.debug.god());
await advance(4);
await shot('boss-fight');

// ---------- 9. 배속 · 음소거 · 일시정지 ----------
await ensurePlaying();
// UI 토글 테스트 동안 레벨업 팝업이 끼어들지 않도록 경험치를 잠시 잠근다
await page.evaluate(() => {
  const g = window.__ds.game;
  g.levelQueue = 0;
  g.player.xpNext = 1e9;
  g.phase = 'playing';
});
await sleep(300);
await clickBtn('#btn-speed');
const speedOk = await page
  .waitForFunction(() => document.querySelector('#hud-speed-chip').textContent === '2x', { timeout: 3000 })
  .then(() => true)
  .catch(() => false);
st = await state();
check('배속 2x 토글', st.speed === 2, `speed ${st.speed}`);
const chip = await page.evaluate(() => document.querySelector('#hud-speed-chip').textContent);
check('배속 표시 갱신', speedOk && chip === '2x', chip);
await clickBtn('#btn-speed');
await sleep(150);
st = await state();
check('배속 1x 복귀', st.speed === 1, `speed ${st.speed}`);

// 음소거 기준 상태를 명시적으로 만든 뒤 토글한다
await page.evaluate(() => {
  window.__ds.audio.setMuted(false);
});
await ensurePlaying();
await sleep(150);
const muteBefore = await page.evaluate(() => document.querySelector('#btn-mute').textContent);
await clickBtn('#btn-mute');
await sleep(300);
const muteTxt = await page.evaluate(() => document.querySelector('#btn-mute').textContent);
const mutedStore = await page.evaluate(() => localStorage.getItem('diablo-survivor-muted'));
check('음소거 토글', muteTxt === '✕' && mutedStore === '1', `${muteBefore} → ${muteTxt} / store ${mutedStore}`);
await ensurePlaying();
await clickBtn('#btn-mute');
await sleep(300);
const muteBack = await page.evaluate(() => document.querySelector('#btn-mute').textContent);
const backStore = await page.evaluate(() => localStorage.getItem('diablo-survivor-muted'));
check('음소거 재토글', muteBack === muteBefore && backStore === '0', `${muteTxt} → ${muteBack} / store ${backStore}`);

await ensurePlaying();
await sleep(200);
await clickBtn('#btn-pause');
await sleep(300);
st = await state();
const pauseModal = await page.evaluate(() => !document.querySelector('#modal-pause').classList.contains('hidden'));
check('일시정지 모달', st.phase === 'paused' && pauseModal, st.phase);
await shot('pause');
await clickBtn('#btn-resume');
await sleep(250);
st = await state();
check('계속하기로 복귀', st.phase === 'playing', st.phase);

// ---------- 10. 보물상자 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.player.xpNext = 10;
  g.player.xp = 0;
  g.levelQueue = 0;
  g.phase = 'playing';
});
await page.evaluate(() => window.__ds.game.debug.spawnChest());
await page.evaluate(() => window.__ds.game.debug.step(0.4));
await sleep(300);
const chestPhase = await page.evaluate(() => window.__ds.game.phase);
check('보물상자 획득 → 카드 팝업', chestPhase === 'levelup', chestPhase);
if (chestPhase === 'levelup') {
  await shot('treasure-chest-cards');
  let cc = 0;
  while ((await page.evaluate(() => window.__ds.game.phase)) === 'levelup' && cc < 6) {
    await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
    await sleep(200);
    cc++;
  }
}

// ---------- 11. 최종 보스 · 승리 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.finalPhase = true;
  g.bossIndex = 3;
  g.debug.spawnBoss('diablo');
  g.debug.god();
});
await sleep(500);
await advance(2);
await page.evaluate(() => {
  const g = window.__ds.game;
  if (g.boss) g.damageEnemy(g.boss, 999999, { color: '#fff' });
});
await sleep(700);
st = await state();
const winModal = await page.evaluate(() => !document.querySelector('#modal-over').classList.contains('hidden'));
const overTitle = await page.evaluate(() => document.querySelector('#over-title').textContent);
check('최종 보스 처치 → 승리', st.phase === 'victory' && winModal, `${st.phase} / ${overTitle}`);
await shot('victory');

// ---------- 12. 사망 & 재도전 ----------
await page.click('#btn-retry');
await sleep(500);
await page.evaluate(() => window.__ds.game.debug.hurt(99999));
await sleep(500);
st = await state();
const deadTitle = await page.evaluate(() => document.querySelector('#over-title').textContent);
check('체력 0 → 사망 화면', st.phase === 'dead', `${st.phase} / ${deadTitle}`);
await shot('game-over');

// ---------- 13. 레이아웃 390x844 ----------
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await page.evaluate(() => window.__ds.ui.show('home'));
await sleep(300);
const lay390 = await layoutReport('390×844 홈');
check('390×844 홈 높이 여유', lay390.vh >= 800);
await shot('layout-home-390');

await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(250);
await layoutReport('390×844 스테이지');
await shot('layout-stage-390');

// 카드 모달 레이아웃
await page.evaluate(() => {
  window.__ds.ui.startGame('hell');
  const g = window.__ds.game;
  g.phase = 'levelup';
  window.__ds.ui.openCards(false);
});
await sleep(400);
await layoutReport('390×844 레벨업 카드');
await shot('layout-cards-390');
await page.evaluate(() => {
  document.querySelectorAll('.pick-card')[0]?.click();
});

// ---------- 14. 768×700 (폴드 펼침) ----------
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(500);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
const lay768home = await layoutReport('768×700 홈');
check('768×700 캔버스 리사이즈 반영', Math.abs(lay768home.vw - 768) <= 1);
await shot('layout-home-768x700');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(300);
await layoutReport('768×700 스테이지');
await shot('layout-stage-768x700');
await page.evaluate(() => window.__ds.ui.startGame('cow'));
await sleep(900);
await layoutReport('768×700 플레이');
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.debug.setTime(40);
});
await advance(4);
await page.evaluate(() => window.__ds.game.debug.spawnBoss('cowKing'));
await sleep(700);
await layoutReport('768×700 보스전');
await shot('layout-play-768x700');

// ---------- 15. 콘솔 ----------
const errs = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]'));
const warns = logs.filter((l) => l.startsWith('[warning]'));
check('콘솔 에러 0건', errs.length === 0, errs.slice(0, 6).join(' | '));
if (warns.length) console.log('WARN', warns.slice(0, 8).join('\n'));

console.log('\n===== VERIFY RESULTS =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await page.evaluate(() => window.__ds?.game && (window.__ds.game.phase = 'menu'));
await browser.close();
server.close();
