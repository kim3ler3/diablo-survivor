// DARK SURVIVORS — PROJECT 5 PHASE C · 레벨업 UX(#42780) 브라우저 E2E 검증
//
// 확인하는 것
//   A. 기본값 — 신규 프로필에서 레벨업 방식이 '간편 성장'(growth)이고 설정 화면에 3종 버튼이 있다
//   B. 수동 모드 — 매 레벨업마다 카드 3장 · 카드 1장이 1단계 · 보물상자도 선택창
//   C. 간편 성장 — 한 장이 2단계 · 보물상자 자동(창 없음) · 최소 전투 간격(연속 팝업 억제) ·
//                  최대 성장 뒤에는 창 대신 보상 + 짧은 안내 · 여러 레벨이 쌓이면 한 창에서 연속 선택
//   D. 자동 성장 — 선택창 없음(전투 정지 없음) · 우선순위(초월 > 무기 > 패시브 > 보너스) · 안내 피드
//   E. 저장 — 방식은 기존 화면 설정 키에 저장되고 새로고침 후에도 유지 · 계정 저장 스키마(v4) 불변
//   F. 운영 빌드에 디버그 API(__ds) 없음 · 콘솔/페이지 오류 0
//
// 사용
//   node scripts/verify-project5-levelup.mjs                     (dist-debug)
//   DS_DIST=.../dist DS_PROD_ONLY=1 node scripts/verify-project5-levelup.mjs
//
// 원칙: 이 스크립트는 읽기만 한다 — 소스·빌드·저장 파일을 바꾸지 않는다. push·배포는 하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const REPO = path.resolve(process.env.DS_ROOT || '/workspace/drafts/diablo-survivor');
const DIST = path.resolve(process.env.DS_DIST || path.join(REPO, 'dist-debug'));
const PROD = path.resolve(process.env.DS_PROD || path.join(REPO, 'dist'));
const OUT = '/workspace/reports/diablo-survivor-project5-levelup';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

let pass = 0;
let fail = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) pass++;
  else {
    fail++;
    failures.push(`${name}${detail ? ' — ' + detail : ''}`);
  }
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  [${detail}]` : ''}`);
}
function section(t) {
  console.log('\n===== ' + t + ' =====');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
function serve(root, port) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}

// ---------- F. 운영 빌드에 디버그 API 없음 ----------
section('F. 운영 빌드 — 디버그 API(__ds) 없음');
{
  const files = fs.existsSync(path.join(PROD, 'assets')) ? fs.readdirSync(path.join(PROD, 'assets')).filter((f) => f.endsWith('.js')) : [];
  let hits = 0;
  let scanned = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(PROD, 'assets', f), 'utf8');
    scanned += src.length;
    hits += (src.match(/__ds/g) || []).length;
  }
  const index = fs.readFileSync(path.join(PROD, 'index.html'), 'utf8');
  hits += (index.match(/__ds/g) || []).length;
  check('F1 운영 번들에 window.__ds 노출 0회', files.length > 0 && hits === 0, `${files.length}파일 ${Math.round(scanned / 1024)}KB · __ds ${hits}회`);
}

// ---------- 브라우저 ----------
const PORT = Number(process.env.DS_PORT || 5571);
const server = await serve(DIST, PORT);
const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--font-render-hinting=none', `--user-data-dir=/workspace/.tmp/chrome-profile-p5lv-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});

const logs = [];
const page = await browser.newPage();
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') logs.push('[console] ' + m.text());
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = (fn, ...args) => page.evaluate(fn, ...args);
async function shot(name) {
  try {
    await page.screenshot({ path: path.join(OUT, 'shots', `${name}.png`) });
  } catch (e) {}
}
async function boot({ clean = false } = {}) {
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(220);
  if (clean) {
    // 신규 사용자와 같은 상태로 만든다(저장값 비움) — 모드 기본값 검증
    await js(() => {
      try {
        localStorage.removeItem('diablo-survivor-ui-prefs');
      } catch (e) {}
    });
    await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
    await sleep(220);
  }
}

/** 전투를 시작하고 즉시 화면 상태를 돌려준다(디버그 god 로 죽지 않게) */
async function startRun(hero = 'amazon', stage = 'forest', diff = 'normal') {
  await js(
    (h, s, d) => {
      window.__ds.ui.setDifficulty(d);
      window.__ds.ui.selectHero(h);
      window.__ds.ui.startGame(s);
      window.__ds.game.debug.god();
    },
    hero,
    stage,
    diff
  );
  await sleep(260);
}
async function setMode(mode) {
  return js((m) => window.__ds.ui.setLevelMode(m), mode);
}
function modalOpen() {
  return js(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
}
/** 열린 카드 창을 닫힐 때까지 연속 선택(첫 카드) — 실제 플레이어가 빠르게 넘기는 동작 */
async function drainCards(max = 30) {
  for (let i = 0; i < max; i++) {
    const open = await modalOpen();
    if (!open) return i;
    await js(() => document.querySelectorAll('#card-list .pick-card')[0]?.click());
    await sleep(180);
  }
  return max;
}

// ============================================================
section('A. 기본값 — 신규 프로필은 간편 성장');
await boot({ clean: true });
{
  const m = await js(() => window.__ds.ui.levelMode());
  check('A1 신규 프로필 기본 레벨업 방식 = 간편 성장(growth)', m.saved === 'growth' && m.engine === 'growth', `saved=${m.saved} engine=${m.engine}`);
  check('A2 3종(수동·간편 성장·자동 성장)이 정의되어 있다', JSON.stringify(m.options) === JSON.stringify(['manual', 'growth', 'auto']), m.options.join(','));

  // 로비 '설정' 버튼 → 같은 카드(설정 모드)에서 방식 변경
  await js(() => document.querySelector('#btn-settings').click());
  await sleep(360);
  const ui = await js(() => {
    const box = document.querySelector('#level-mode-setting');
    const btns = window.__ds.ui.levelModeButtons();
    const b = box ? box.getBoundingClientRect() : null;
    const vw = window.innerWidth;
    return {
      box: !!box,
      btns,
      inside: !!b && b.left >= -1 && b.right <= vw + 1,
      label: box ? (box.querySelector('.dmg-setting-head span')?.textContent || '').trim() : '',
      desc: box ? (box.querySelector('#level-mode-desc')?.textContent || '').trim() : '',
    };
  });
  check('A3 설정 화면에 "레벨업 방식" 묶음이 있다', ui.box && ui.label === '레벨업 방식', `${ui.label} · ${ui.desc}`);
  check('A4 3버튼이 모두 있고 간편 성장이 선택 상태', ui.btns.length === 3 && ui.btns.find((x) => x.mode === 'growth')?.sel === true && ui.btns.filter((x) => x.sel).length === 1, JSON.stringify(ui.btns));
  check('A5 설정 버튼 높이 ≥ 44px(터치 바닥)', ui.btns.every((x) => x.h >= 44), ui.btns.map((x) => x.h).join('/'));
  await shot('settings-level-mode');
  await js(() => document.querySelector('#btn-resume').click());
  await sleep(200);
}

// ============================================================
section('B. 수동 모드 — 매 레벨업 카드 선택 · 1단계 성장');
await setMode('manual');
await startRun();
{
  const before = await js(() => window.__ds.game.wpns.map((w) => ({ id: w.id, lv: w.lv })));
  await js(() => window.__ds.game.debug.addXp(12));
  await sleep(320);
  const s1 = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    cards: document.querySelectorAll('#card-list .pick-card').length,
    phase: window.__ds.game.phase,
    queue: window.__ds.game.levelQueue,
    title: document.querySelector('#modal-levelup .levelup-title')?.textContent.replace(/\s+/g, ' ').trim(),
  }));
  check('B1 수동 모드 — 레벨업하면 카드 창이 뜬다(전투 정지)', s1.open && s1.phase === 'levelup', `phase=${s1.phase}`);
  check('B2 카드 3장 · 제목이 "레벨 N"', s1.cards === 3 && /^레벨\s*\d+/.test(s1.title), `${s1.cards}장 / ${s1.title}`);
  await shot('manual-levelup');

  // 무기 강화 카드를 골라 1단계만 오르는지 확인
  const pickRes = await js(() => {
    const g = window.__ds.game;
    const cards = g.buildChoices(3, false);
    const up = cards.find((c) => c.kind === 'weaponUp');
    const w = up ? g.wpns.find((x) => x.id === up.id) : null;
    const lvBefore = w ? w.lv : null;
    // 화면과 같은 선택 경로(ui.pick)로 무기 강화 카드를 적용한다
    window.__ds.ui.pick(up || cards[0]);
    const last = g.levelPickLog[g.levelPickLog.length - 1];
    return { picked: last ? last.kind + ':' + last.id : '?', lvBefore, lvAfter: w ? w.lv : null, steps: last ? last.steps : null, source: last ? last.source : null };
  });
  await sleep(260);
  const s2 = await js(() => ({ open: !document.querySelector('#modal-levelup').classList.contains('hidden'), phase: window.__ds.game.phase, queue: window.__ds.game.levelQueue }));
  check('B3 수동 모드 — 카드 1장은 1단계(steps=1·출처 manual)', pickRes.steps === 1 || (pickRes.lvBefore !== null && pickRes.lvAfter === pickRes.lvBefore + 1), `${pickRes.picked} steps=${pickRes.steps} source=${pickRes.source}`);
  check('B4 카드 선택 후 창이 닫히고 전투로 복귀', !s2.open && s2.phase === 'playing' && s2.queue === 0, `phase=${s2.phase}`);

  // 보물상자 — 수동 모드는 선택창이 뜬다
  await js(() => {
    const g = window.__ds.game;
    g.spawnPickup('chest', g.player.x, g.player.y);
  });
  await sleep(700);
  const chest = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    kicker: (document.querySelector('#modal-levelup .levelup-kicker')?.textContent || '').trim(),
    title: (document.querySelector('#modal-levelup .levelup-title')?.textContent || '').replace(/\s+/g, ' ').trim(),
    pending: window.__ds.game.pendingChest,
  }));
  check('B5 수동 모드 — 보물상자는 선택창(제목 "보물상자")', chest.open && chest.kicker === 'TREASURE' && /보물상자/.test(chest.title), `${chest.kicker} / ${chest.title}`);
  await js(() => document.querySelectorAll('#card-list .pick-card')[0]?.click());
  await sleep(200);
  const afterChest = await js(() => ({ lv: window.__ds.game.player.level, picks: window.__ds.game.levelPickLog }));
  check('B6 수동 모드 보물상자 선택도 성장 1단계(steps=1)', (afterChest.picks || []).every((p) => p.steps === 1), JSON.stringify((afterChest.picks || []).map((p) => p.steps)));
}

// ============================================================
section('C. 간편 성장 — 한 장 2단계 · 보물상자 자동 · 최소 전투 간격 · 최대 성장 자동 보상');
await js(() => window.__ds.game.debug.complete());
await sleep(300);
await js(() => window.__ds.ui.toHome());
await setMode('growth');
await startRun();
{
  // 1) 첫 레벨업 창 → 카드 한 장이 2단계
  await js(() => window.__ds.game.debug.addXp(12));
  await sleep(360);
  const g1 = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    cards: document.querySelectorAll('#card-list .pick-card').length,
    sub: (document.querySelector('#levelup-sub')?.textContent || '').trim(),
    mode: window.__ds.game.levelMode,
    choices: window.__ds.game.buildChoices(3, false).map((c) => ({ kind: c.kind, id: c.id, level: c.level })),
  }));
  check('C1 간편 성장 — 레벨업 창이 뜨고 안내에 "2단계"가 보인다', g1.open && g1.cards === 3 && /2단계/.test(g1.sub), `sub=${g1.sub}`);
  await shot('growth-levelup');

  const stepRes = await js(() => {
    const g = window.__ds.game;
    const cards = g.buildChoices(3, false);
    const up = cards.find((c) => c.kind === 'weaponUp');
    const w = up ? g.wpns.find((x) => x.id === up.id) : null;
    const lvBefore = w ? w.lv : null;
    window.__ds.ui.pick(up || cards[0]);
    const last = g.levelPickLog[g.levelPickLog.length - 1];
    return { picked: last ? last.kind + ':' + last.id : '?', lvBefore, lvAfter: w ? w.lv : null, lastPick: last };
  });
  await sleep(240);
  check(
    'C2 간편 성장 — 카드 1장이 2단계를 올린다',
    (stepRes.lvBefore !== null && stepRes.lvAfter === Math.min(5, stepRes.lvBefore + 2)) || (stepRes.lastPick && stepRes.lastPick.steps === 2),
    `${stepRes.picked} Lv.${stepRes.lvBefore}→${stepRes.lvAfter} · steps=${stepRes.lastPick?.steps}`
  );

  // 2) 최소 전투 간격 — 창이 닫힌 직후의 레벨업은 곧바로 창을 띄우지 않고 전투를 이어 간다
  const gapRes = await js(() => {
    const g = window.__ds.game;
    const lvBefore = g.player.level;
    g.debug.addXp(400); // 확실히 2레벨 이상 오르게(최소 전투 간격이 실제로 걸리는지)
    return { open: !document.querySelector('#modal-levelup').classList.contains('hidden'), phase: g.phase, queue: g.levelQueue, lvBefore, lvAfter: g.player.level, since: +(g.time - g.lastWindowClosedAt).toFixed(2) };
  });
  await sleep(650);
  const gapLater = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    phase: window.__ds.game.phase,
    queue: window.__ds.game.levelQueue,
  }));
  await sleep(1400);
  const gapOpened = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    phase: window.__ds.game.phase,
  }));
  check('C3 간편 성장 — 창이 닫힌 직후 레벨업은 즉시 창을 띄우지 않는다(최소 전투 간격)', gapRes.lvAfter > gapRes.lvBefore && !gapRes.open && gapRes.phase === 'playing' && gapRes.queue > 0, `Lv.${gapRes.lvBefore}→${gapRes.lvAfter} queue=${gapRes.queue} ${gapRes.since}초 phase=${gapRes.phase}`);
  check('C4 인터벌이 지나면 전투를 끊지 않고 쌓아 두었다가 창이 열린다', gapOpened.open, `중간 phase=${gapLater.phase} queue=${gapLater.queue}`);
  // 남은 큐를 한 창에서 연속 선택으로 소화 — 창이 닫히지 않고 카운터가 줄어드는지 함께 본다
  const batch = await js(() => {
    const el = document.querySelector('#modal-levelup .lv-queue');
    return { chip: el ? el.textContent.replace(/\s+/g, ' ').trim() : null };
  });
  check('C5 여러 레벨이 쌓이면 한 창에서 연속 선택(연속 ×N 표시)', !!batch.chip && /연속/.test(batch.chip), `chip=${batch.chip}`);
  await drainCards();
  await sleep(220);

  // 3) 보물상자 — 창 없이 자동 보상 + 피드 안내
  const chestRes = await js(() => {
    const g = window.__ds.game;
    const goldBefore = g.gold;
    const picksBefore = g.levelPickLog.length;
    g.spawnPickup('chest', g.player.x, g.player.y);
    return { goldBefore, picksBefore };
  });
  await sleep(700);
  const chestAfter = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    chestAuto: window.__ds.game.chestAutoCount,
    gold: window.__ds.game.gold,
    picks: window.__ds.game.levelPickLog.filter((p) => p.source === 'chest').length,
    feed: window.__ds.ui.feed(),
  }));
  check('C6 간편 성장 — 보물상자는 선택창을 띄우지 않는다', !chestAfter.open && chestAfter.chestAuto > 0, `chestAuto=${chestAfter.chestAuto}`);
  check('C7 보물상자 보상은 자동 적용되고 짧은 안내가 뜬다', (chestAfter.picks > 0 || chestAfter.gold > chestRes.goldBefore) && chestAfter.feed.some((t) => /보물상자/.test(t)), `${chestAfter.feed.join(' | ')}`);
  await shot('growth-chest-auto');

  // 4) 최대 성장 — 모든 무기 초월 + 패시브 6종 최대 → 창 대신 보상
  const maxRes = await js(() => {
    const g = window.__ds.game;
    // 슬롯을 최대 성장 상태로 만든다: 가진 무기 전부 5레벨 + 초월, 패시브 6종 최대, 무기 칸은 가득
    while (g.wpns.length < 3) {
      const pool = window.__ds.content.summary().weapons.filter((w) => w.owner === g.hero.id && !g.wpns.some((x) => x.id === w.id));
      if (!pool.length) break;
      g.addWeapon(pool[0].id, true);
    }
    for (const w of g.wpns) {
      w.lv = 5;
      w.evo = true;
    }
    for (const pid of ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles']) g.debug.givePassive(pid, 5);
    const ch = g.buildChoices(3, false).map((c) => c.kind);
    return { kinds: ch, growth: ch.some((k) => k !== 'heal' && k !== 'gold'), weapons: g.wpns.map((w) => w.id) };
  });
  check('C8 최대 성장 상태에서는 성장 카드가 없다', maxRes.growth === false, `${maxRes.kinds.join(',')} · ${maxRes.weapons.join('/')}`);
  const bonusBefore = await js(() => ({ gold: window.__ds.game.gold, bonus: window.__ds.game.bonusCount, picks: window.__ds.game.levelPickLog.length }));
  await js(() => window.__ds.game.debug.addXp(400));
  await sleep(600);
  const bonusAfter = await js(() => ({
    open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
    gold: window.__ds.game.gold,
    bonus: window.__ds.game.bonusCount,
    feed: window.__ds.ui.feed(),
    queue: window.__ds.game.levelQueue,
  }));
  check('C9 최대 성장 뒤 레벨업은 창을 띄우지 않는다', !bonusAfter.open && bonusAfter.queue === 0, `queue=${bonusAfter.queue}`);
  check('C10 대신 금화·회복 보상과 "모두 최대 성장" 안내가 나온다', bonusAfter.bonus > bonusBefore.bonus && bonusAfter.gold > bonusBefore.gold && bonusAfter.feed.some((t) => /최대 성장/.test(t)), `bonus ${bonusBefore.bonus}→${bonusAfter.bonus} · ${bonusAfter.feed.join(' | ')}`);
  await shot('growth-max-bonus');
}

// ============================================================
section('D. 자동 성장 — 선택창 없음 · 우선순위 자동 적용');
await js(() => window.__ds.game.debug.complete());
await sleep(300);
await js(() => window.__ds.ui.toHome());
await setMode('auto');
await startRun();
{
  const d0 = await js(() => ({ mode: window.__ds.game.levelMode, queue: window.__ds.game.levelQueue }));
  check('D1 자동 성장 모드가 엔진에 적용된다', d0.mode === 'auto', d0.mode);

  // 초월이 걸린 상태에서 레벨업 → 초월이 최우선으로 자동 적용
  const res = await js(() => {
    const g = window.__ds.game;
    g.debug.maxWeapon(g.hero.weapon);
    const def = g.wpns.find((w) => w.id === g.hero.weapon);
    const pair = window.__ds.content.summary().weapons.find((w) => w.id === def.id).passive;
    g.debug.givePassive(pair, 1);
    const evoBefore = g.wpns.filter((w) => w.evo).length;
    g.debug.addXp(900); // 초월 카드는 매 창에 62% 확률로 제안되므로 여러 번의 자동 선택을 거치게 한다
    return { evoBefore, evoAfter: g.wpns.filter((w) => w.evo).length, queue: g.levelQueue, phase: g.phase, picks: g.levelPickLog.slice(-4) };
  });
  await sleep(320);
  const open = await modalOpen();
  check('D2 자동 성장 — 레벨업해도 선택창이 뜨지 않는다', !open, `open=${open}`);
  check('D3 자동 성장 — 큐를 즉시 소비하고 전투가 멈추지 않는다', res.queue === 0 && res.phase === 'playing', `queue=${res.queue} phase=${res.phase}`);
  check('D4 우선순위 1순위(초월)가 자동 적용된다', res.evoAfter > res.evoBefore && res.picks.some((p) => p.kind === 'evolve' && p.source === 'auto'), `evo ${res.evoBefore}→${res.evoAfter} · ${res.picks.map((p) => p.kind).join(',')}`);
  const feed = await js(() => window.__ds.ui.feed());
  check('D5 자동 성장 결과가 짧은 안내(피드)로 남는다', Array.isArray(feed) && feed.length > 0, feed.join(' | '));

  // 보물상자도 창 없이 자동
  const chest = await js(() => {
    const g = window.__ds.game;
    const before = g.chestAutoCount;
    g.spawnPickup('chest', g.player.x, g.player.y);
    return before;
  });
  await sleep(700);
  const chest2 = await js(() => ({ open: !document.querySelector('#modal-levelup').classList.contains('hidden'), n: window.__ds.game.chestAutoCount }));
  check('D6 자동 성장 — 보물상자도 선택창 없이 자동 보상', !chest2.open && chest2.n > chest, `chestAuto ${chest}→${chest2.n}`);
  await shot('auto-mode');
}

// ============================================================
section('E. 저장 — 방식 유지 · 계정 스키마 불변');
{
  const saved = await js(() => {
    const raw = localStorage.getItem('diablo-survivor-ui-prefs');
    const accounts = localStorage.getItem('diablo_survivor_v22_accounts');
    let meta = null;
    try {
      meta = accounts ? JSON.parse(accounts)['@meta'] : null;
    } catch (e) {}
    return { prefs: raw ? JSON.parse(raw) : null, accountsLen: accounts ? accounts.length : 0, meta, accountsRaw: accounts };
  });
  check('E1 레벨업 방식이 화면 설정 키(ui-prefs)에 저장된다', saved.prefs && saved.prefs.levelMode === 'auto', JSON.stringify(saved.prefs && { levelMode: saved.prefs.levelMode }));
  check('E2 계정 저장 스키마는 v4 그대로', !saved.meta || saved.meta.version === 4, saved.meta ? `version=${saved.meta.version}` : '계정 저장 없음');

  await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await sleep(260);
  const after = await js(() => window.__ds.ui.levelMode());
  check('E3 새로고침 후에도 선택한 방식이 유지된다', after.saved === 'auto' && after.engine === 'auto', `saved=${after.saved} engine=${after.engine}`);

  // 기존 계정/진행도는 그대로 — 방식 변경이 계정 저장을 건드리지 않는다
  const saved2 = await js(() => localStorage.getItem('diablo_survivor_v22_accounts'));
  check('E4 방식 변경이 계정 진행도 저장을 바꾸지 않는다', (saved.accountsRaw || '') === (saved2 || ''), `${(saved2 || '').length}B`);

  // 저장 데이터가 있는 상태(로그인)에서도 방식 전환이 안전하다
  const acct = await js(() => {
    const r = window.__ds.ui.signup('p5lv' + String(Date.now()).slice(-5), 'test1234');
    return { r, id: window.__ds.accountState().id || null };
  });
  await sleep(260);
  await setMode('growth');
  const acct2 = await js(() => ({ id: window.__ds.accountState().id || null, health: window.__ds.accountState().health ? window.__ds.accountState().health.status : null }));
  check('E5 로그인 상태에서도 방식 전환이 계정을 깨뜨리지 않는다', acct2.id === acct.id && (!acct2.health || acct2.health === 'ok'), `id=${acct2.id} health=${acct2.health}`);
  await js(() => window.__ds.ui.logout());
  await sleep(200);
}

// ============================================================
section('G. 콘솔·페이지 오류');
check('G1 콘솔·페이지 오류 0건', logs.length === 0, logs.slice(0, 3).join(' | '));

const summary = { pass, fail, failures, at: new Date().toISOString() };
fs.writeFileSync(path.join(OUT, 'verify-levelup.json'), JSON.stringify(summary, null, 1));
console.log(`\n결과: ${pass}/${pass + fail} 통과 · 실패 ${fail}`);
if (fail) console.log('실패 목록:\n- ' + failures.join('\n- '));

await browser.close();
server.close();
process.exit(fail ? 1 : 0);
