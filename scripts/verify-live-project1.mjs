// DARK SURVIVORS — PROJECT 1 · PHASE G 라이브 검증 (v2.9.0)
//
// 배포된 라이브 URL을 실제 브라우저(PC 1280×800 / 모바일 390×844)로 열어
//  1) 최신 번들(2.9.0)이 실제로 올라와 있는가
//  2) 홈(직업 3 · 난이도 3 · 스테이지 3)이 정상인가
//  3) 실제 클릭 owing로 전투에 들어가 HUD 9칸이 그려지는가
//  4) 일시정지 설정에서 피해표시 3모드가 실제로 전환·저장되는가
//  5) 콘솔 오류·페이지 오류·실패 요청 0건인가
// 를 확인하고 스크린샷을 남긴다.
//
// 사용: node scripts/verify-live-project1.mjs [--url https://...] [--out 폴더]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIVE = arg('url', process.env.DS_URL || 'https://kim3ler3.github.io/diablo-survivor/');
const OUT = arg('out', '/workspace/browser/diablo-survivor-project1-live');
const EXPECT_VERSION = '2.9.0'; // 라이브는 배포된 버전을 본다(로컬 전용 작업에서는 갱신하지 않는다)
fs.mkdirSync(OUT, { recursive: true });

// 로컬 dist가 있으면 번들 지문을 비교해 '최신 번들이 실제로 배포됐는지' 확인한다
let localAsset = null;
try {
  const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
  localAsset = (html.match(/assets\/index-[\w-]+\.js/) || [])[0] || null;
} catch (e) { /* dist 없으면 이 항목만 생략 */ }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jobs = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  jobs.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== '' ? ' — ' + detail : ''}`);
  console.log(jobs[jobs.length - 1]);
  if (!ok) process.exitCode = 1;
}

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio'],
  headless: 'shell',
});

let shotN = 0;
async function shot(page, name) {
  shotN++;
  const p = path.join(OUT, `${String(shotN).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: p });
  console.log('SHOT', p);
  return p;
}

async function runViewport({ label, w, h, mobile }) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText || ''}`));
  const js = (fn, ...a) => page.evaluate(fn, ...a);

  await page.goto(LIVE, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await js(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(400);

  const ver = await js(() => window.__ds.version);
  check(`[${label}] 라이브 버전 = ${EXPECT_VERSION}`, ver === EXPECT_VERSION, String(ver));
  const liveAsset = await js(() => [...document.querySelectorAll('script[type=module], link[rel=stylesheet]')].map((e) => e.getAttribute('src') || e.getAttribute('href')).filter(Boolean).join(' · '));
  check(`[${label}] 최신 번들 반영(로컬 dist와 동일 해시)`, !localAsset || String(liveAsset).includes(localAsset.replace('assets/', '')), `${localAsset || '-'} / ${liveAsset}`);

  // ---------- 홈 ----------
  const home = await js(() => {
    const heroes = [...document.querySelectorAll('#hero-list .hero-card')].map((el) => ({ id: el.dataset.hero, sel: el.classList.contains('sel'), name: el.querySelector('.hero-card-name')?.textContent }));
    const diffs = [...document.querySelectorAll('#diff-btns .diff-btn, #diff-btns button')].map((el) => el.dataset.diff || el.textContent.trim());
    const start = document.querySelector('#btn-start');
    return {
      heroes, diffs,
      startLabel: start ? start.textContent.trim() : null,
      startVisible: start ? start.offsetParent !== null : false,
      homeHidden: document.querySelector('#screen-home').classList.contains('hidden'),
      account: document.querySelector('#acct-name')?.textContent || '',
    };
  });
  check(`[${label}] 홈 — 활성 직업 3종만 표시`, home.heroes.length === 3 && home.heroes.every((x) => ['amazon', 'sorceress', 'barbarian'].includes(x.id)), home.heroes.map((x) => x.id).join(','));
  check(`[${label}] 홈 — 난이도 3종`, home.diffs.length === 3, home.diffs.join(','));
  check(`[${label}] 홈 — 시작 버튼 표시`, home.startVisible && !!home.startLabel, `${home.startLabel}`);
  const p1 = await shot(page, `home-${label}`);

  // ---------- 실제 클릭으로 전투 진입 ----------
  await js(() => { document.querySelector('#hero-list .hero-card[data-hero="sorceress"]').click(); });
  await js(() => { document.querySelector('#btn-start').click(); });
  await sleep(500);
  const stageScreen = await js(() => ({
    stageHidden: document.querySelector('#screen-stage').classList.contains('hidden'),
    cards: [...document.querySelectorAll('#stage-list .stage-card')].map((el) => el.dataset.stage),
  }));
  check(`[${label}] 스테이지 선택 화면 — 3종`, !stageScreen.stageHidden && stageScreen.cards.length === 3, stageScreen.cards.join(','));
  await js(() => { document.querySelector('#stage-list .stage-card[data-stage="forest"]').click(); });
  await page.waitForFunction(() => window.__ds && window.__ds.game.time > 2, { timeout: 20000 });
  await sleep(300);
  // HUD 9칸을 실제로 채워 그려지는지 본다 — 무기 3 + 패시브 6
  await js(() => {
    const g = window.__ds.game;
    const ds = window.__ds;
    for (const id of ds.heroSkills(window.__ds.game.hero.id).map((w) => w.id).slice(0, 3)) g.debug.maxWeapon(id);
    for (const p of ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles']) g.debug.givePassive(p, 1);
    if (ds.ui.setSpeed) ds.ui.setSpeed(1);
  });
  await sleep(500);

  const battle = await js(() => {
    const g = window.__ds.game;
    const slots = window.__ds.hudSlots();
    const hud = document.querySelector('#hud');
    return {
      phase: g.phase, time: +g.time.toFixed(1),
      hudVisible: hud && !hud.classList.contains('hidden'),
      slots,
      hudHp: document.querySelector('#hud-hp-txt')?.textContent,
      timer: document.querySelector('#hud-timer')?.textContent,
      stageName: document.querySelector('#hud-stage-name')?.textContent,
      diffBadge: document.querySelector('#hud-diff-badge')?.textContent,
      canvasSize: [document.querySelector('#game').width, document.querySelector('#game').height],
      enemies: g.enemies.length, weapons: g.wpns.length,
    };
  });
  check(`[${label}] 전투 진입 — 게임이 실제로 진행 중`, (battle.phase === 'playing' || battle.phase === 'levelup') && battle.time > 2, `${battle.phase} t=${battle.time}`);
  check(`[${label}] HUD 표시 — 스테이지·난이도·타이머`, battle.hudVisible && battle.stageName === '어둠의 숲' && battle.diffBadge === '쉬움', `${battle.stageName} · ${battle.diffBadge} · ${battle.timer}`);
  check(`[${label}] HUD 슬롯 9칸(무기 3 + 패시브 6) — 실제로 그려짐`, battle.slots && battle.slots.count === 9 && battle.slots.max === 9 && battle.slots.items.length === 9 && battle.slots.weapons === 3 && battle.slots.passives === 6, JSON.stringify({ count: battle.slots?.count, max: battle.slots?.max, w: battle.slots?.weapons, p: battle.slots?.passives, items: battle.slots?.items?.length }));
  const p2 = await shot(page, `battle-${label}`);

  // ---------- 일시정지 · 피해표시 3모드 ----------
  await js(() => { const b = document.querySelector('#btn-pause'); if (b) b.click(); });
  await sleep(500);
  const pause = await js(() => ({
    open: !document.querySelector('#modal-pause').classList.contains('hidden'),
    modes: [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].map((el) => ({ mode: el.dataset.mode, text: el.textContent.trim(), on: el.classList.contains('on') || el.getAttribute('aria-pressed') === 'true' })),
    desc: document.querySelector('#dmg-mode-desc')?.textContent || '',
    phase: window.__ds.game.phase,
  }));
  check(`[${label}] 일시정지 화면 열림`, pause.open && pause.phase === 'paused', `${pause.phase}`);
  check(`[${label}] 피해표시 3모드 버튼(전체·간략·끄기)`, pause.modes.length === 3 && pause.modes.map((m) => m.mode).join(',') === 'full,brief,off', pause.modes.map((m) => `${m.mode}:${m.text}`).join(' / '));

  const toggles = [];
  for (const mode of ['off', 'full', 'brief']) {
    await js((m) => { document.querySelector(`#dmg-mode-btns .dmg-mode-btn[data-mode="${m}"]`).click(); }, mode);
    await sleep(220);
    toggles.push(await js(() => ({ mode: window.__ds.game.dmgMode, stored: localStorage.getItem('diablo-survivor-dmg-mode'), on: [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].find((el) => el.classList.contains('on'))?.dataset.mode, desc: document.querySelector('#dmg-mode-desc')?.textContent })));
  }
  check(`[${label}] 피해표시 3모드가 실제로 전환·저장된다`, toggles[0].mode === 'off' && toggles[1].mode === 'full' && toggles[2].mode === 'brief' && String(toggles[2].stored).includes('brief') && toggles.every((t) => !t.on || t.on === t.mode), toggles.map((t) => `${t.mode}${t.on ? '(선택)' : ''}`).join('→'));
  const p3 = await shot(page, `pause-settings-${label}`);

  await js(() => { document.querySelector('#btn-resume, #pause-resume, .pause-resume')?.click(); document.querySelector('#modal-pause').classList.contains('hidden') ? null : document.querySelector('#btn-pause').click(); });
  await sleep(400);

  check(`[${label}] 콘솔 오류·페이지 오류·실패 요청 0건`, logs.length === 0, logs.slice(0, 3).join(' | ') || '0건');

  const out = { label, viewport: `${w}x${h}`, version: ver, battle, pause: pause.modes, shots: [p1, p2, p3], logs };
  await page.close();
  return out;
}

const results = [];
results.push(await runViewport({ label: 'pc-1280x800', w: 1280, h: 800, mobile: false }));
results.push(await runViewport({ label: 'mobile-390x844', w: 390, h: 844, mobile: true }));

await browser.close();

const summary = `\n결과: ${process.exitCode ? 'FAIL 있음' : 'ALL PASS'} — PASS ${jobs.filter((j) => j.startsWith('PASS')).length} / FAIL ${jobs.filter((j) => j.startsWith('FAIL')).length}`;
console.log(summary);
fs.writeFileSync(path.join(OUT, 'verify-live-project1.log'), `URL: ${LIVE}\n` + jobs.join('\n') + '\n' + summary + '\n');
fs.writeFileSync(path.join(OUT, 'verify-live-project1.json'), JSON.stringify({ url: LIVE, results, checks: jobs }, null, 2));
console.log('로그: ' + path.join(OUT, 'verify-live-project1.log'));
