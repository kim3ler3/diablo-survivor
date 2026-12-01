// 디아블로 서바이버 v2.0 — 로컬 dist headless 검증 (2배 줌아웃·핀치 줌·직업별 고유 스킬 분리)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v2-2026-11-29';
const PORT = 5346;
fs.mkdirSync(OUT, { recursive: true });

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v2'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});

const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const cdp = await page.target().createCDPSession();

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

const state = () => page.evaluate(() => window.__ds?.state?.() || null);
const phase = () => page.evaluate(() => window.__ds.game.phase);

async function ensurePlaying(maxClicks = 12) {
  let i = 0;
  while ((await phase()) === 'levelup' && i < maxClicks) {
    await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
    await sleep(120);
    i++;
  }
  if ((await phase()) === 'paused') await page.evaluate(() => document.querySelector('#btn-resume')?.click());
}

async function advance(seconds, maxClicks = 40) {
  const st0 = await state();
  if (!st0 || st0.time === undefined) return;
  const target = st0.time + seconds;
  let guard = 0;
  while (guard++ < 400) {
    const ph = await phase();
    if (ph === 'levelup') {
      const n = await page.evaluate(() => document.querySelectorAll('.pick-card').length);
      if (n > 0) await page.evaluate(() => document.querySelector('.pick-card').click());
      await sleep(90);
      continue;
    }
    if (ph !== 'playing') break;
    const cur = await state();
    if (cur.time >= target) break;
    await page.evaluate((c) => window.__ds.game.debug.step(c), Math.min(1.6, target - cur.time));
    await sleep(20);
  }
}

async function layoutReport(label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const targets = [
      '#app', '#game', '#hud', '.hud-xp', '.hud-top', '.hud-buttons', '.hud-slots', '.hud-zoom', '.hud-bottom', '.hud-boss',
      '#screen-home', '.home-wrap', '.hero-list', '.hero-detail', '.home-foot', '#screen-stage', '.stage-wrap', '.stage-list',
      '#modal-levelup .modal-card', '#modal-pause .modal-card', '#modal-over .modal-card',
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
      vw, vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      canvasW: document.querySelector('#game').getBoundingClientRect().width,
      canvasH: document.querySelector('#game').getBoundingClientRect().height,
      bad,
    };
  });
  check(`${label} 문서 가로 넘침 없음`, r.scrollW <= r.vw + 1, `scrollWidth ${r.scrollW} / vw ${r.vw}`);
  check(`${label} 문서 세로 넘침 없음`, r.scrollH <= r.vh + 1, `scrollHeight ${r.scrollH} / vh ${r.vh}`);
  check(`${label} 캔버스가 화면을 정확히 채움`, Math.abs(r.canvasW - r.vw) <= 1 && Math.abs(r.canvasH - r.vh) <= 1, `${r.canvasW}x${r.canvasH}`);
  check(`${label} UI 요소 뷰포트 잘림 0px`, r.bad.length === 0, r.bad.join(' | '));
  return r;
}

async function startHero(heroId, stage = 'forest') {
  await page.evaluate(
    (h, s) => {
      window.__ds.game.phase = 'menu';
      window.__ds.ui.startGame(s);
      // startGame 은 현재 선택된 영웅을 쓴다 — 선택 상태를 바꿔 다시 시작
      window.__ds.game.phase = 'menu';
      window.__ds.game.start(h, s);
    },
    heroId,
    stage
  );
  await sleep(220);
}

// ---------- 1. 로드 & 홈 ----------
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await page.waitForFunction(() => [...document.querySelectorAll('.hero-card-img')].every((i) => i.complete && i.naturalWidth > 200), { timeout: 5000 }).catch(() => {}); // 재렌더된 직업 카드 이미지 로드 대기
check('버전 2.x 이상(3.0.0 후보 포함)', /^(2|3)\.\d+\.\d+(-[0-9a-z.]+)?$/.test(await page.evaluate(() => window.__ds.version)), await page.evaluate(() => window.__ds.version));
check('홈 화면 표시', await page.evaluate(() => !document.querySelector('#screen-home').classList.contains('hidden')));
const heroCount = await page.evaluate(() => document.querySelectorAll('.hero-card').length);
check('영웅 5종 카드', heroCount === 5, `카드 ${heroCount}개`);
const heroImgsOk = await page.evaluate(() => [...document.querySelectorAll('.hero-card-img')].every((i) => i.complete && i.naturalWidth > 200));
check('영웅 일러스트 5장 로드', heroImgsOk);
const heroNames = await page.evaluate(() => [...document.querySelectorAll('.hero-card-name')].map((e) => e.textContent));
check('영웅 이름 5직업', ['아마존', '소서리스', '바바리안', '팔라딘', '네크로맨서'].every((n) => heroNames.includes(n)), heroNames.join(','));
await sleep(300);
await shot('home-390x844');

// ---------- 2. 영웅 카드의 고유 스킬 4종 표시 ----------
const expected = {
  amazon: ['멀티플 샷', '라이트닝 퓨리', '회전 표창', '확산탄', '화살비', '관통 사격'],
  sorceress: ['프로즌 오브', '블리자드', '체인 라이트닝', '메테오', '파열', '히드라'],
  barbarian: ['휠윈드', '더블 스로우', '선조의 망치', '대지 강타', '결정타', '발 구르기'],
  paladin: ['블레시드 해머', '피스트 오브 더 헤븐스', '홀리 볼트', '홀리 쇼크'],
  necromancer: ['본 스피어', '포이즌 노바', '시체 폭발', '티스'],
};
const expectedEvo = {
  amazon: ['윈드포스 폭풍', '타이탄의 복수', '귀환하는 칼날', '파쇄 폭풍', '하늘의 장송곡', '종말의 화살'],
  sorceress: ['영원한 겨울', '절대영도', '폭풍의 군주', '탈 라샤의 분노', '빙하의 파열', '쌍둥이 비늘'],
  barbarian: ['불멸왕의 선풍', '쌍둥이 회오리', '세 영웅의 심판', '갈라진 대지', '최후의 일격', '지진의 발'],
  paladin: ['천상의 심판', '천벌', '구원의 빛', '정의의 오라'],
  necromancer: ['뼈의 폭풍', '맹독의 바다', '죽음의 연쇄', '심연의 송곳니'],
};
for (const [heroId, names] of Object.entries(expected)) {
  await page.evaluate((h) => document.querySelector(`.hero-card[data-hero="${h}"]`).click(), heroId);
  await sleep(120);
  const shown = await page.evaluate(() => [...document.querySelectorAll('#hero-detail .hd-skill b')].map((e) => e.textContent));
  const arsenal = await page.evaluate(() => [...document.querySelectorAll('#home-arsenal .arsenal-chip b')].map((e) => e.textContent));
  check(`${heroId} 카드에 고유 스킬 ${names.length}종 표시`, names.every((n) => shown.includes(n)) && shown.length === names.length, shown.join(' · '));
  check(`${heroId} 홈에 초월 진화 ${expectedEvo[heroId].length}종 안내`, expectedEvo[heroId].every((n) => arsenal.includes(n)) && arsenal.length === expectedEvo[heroId].length, arsenal.join(' · '));
}
await shot('home-select-necromancer');

check('타 직업 스킬 풀 분리(총 30종 · 아마존 6종)', (await page.evaluate(() => window.__ds.heroSkills('amazon').length)) === 6);

// ---------- 3. 게임 시작 + 기본 줌 0.5 ----------
await page.evaluate(() => document.querySelector('.hero-card[data-hero="amazon"]').click());
await page.evaluate(() => document.querySelector('#btn-start').click());
await sleep(250);
await page.click('.stage-card[data-stage="forest"]');
await sleep(500);
let st = await state();
check('게임 시작 — phase playing', st.phase === 'playing', JSON.stringify({ phase: st.phase, hero: st.hero }));
check('아마존 시작 스킬 = 멀티플 샷', st.weapons[0]?.id === 'multiShot', JSON.stringify(st.weapons));
check('기본 줌 0.5 (기존 대비 시야 2배)', Math.abs(st.zoom - 0.5) < 0.001 && Math.abs(st.zoomTarget - 0.5) < 0.001, `zoom ${st.zoom} / target ${st.zoomTarget}`);
const vw = await page.evaluate(() => window.innerWidth);
const vh = await page.evaluate(() => window.innerHeight);
check('시야 크기 = 화면/줌 (2배 넓어짐)', Math.abs(st.view.w - vw / 0.5) <= 2 && Math.abs(st.view.h - vh / 0.5) <= 2, JSON.stringify(st.view));
const zoomTxt = await page.evaluate(() => document.querySelector('#hud-zoom-val').textContent);
check('HUD 줌 배율 표시(50%)', zoomTxt === '50%', zoomTxt);await sleep(700);
await shot('game-start-zoom50');

// 화면에 보이는 적 수(줌아웃 효과 확인용): 같은 시간 진행 시 시야 안 적이 더 많아야 한다
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  // 스폰·가시성만 보는 검사 — 무기를 잠시 비워 화력 상향(v2.6)의 영향을 없앤다
  const wpns = g.wpns;
  g.wpns = [];
  g.debug.step(8);
  g.wpns = wpns;
});
const visAt05 = await page.evaluate(() => {
  const g = window.__ds.game;
  const vw2 = g.viewW / 2;
  const vh2 = g.viewH / 2;
  return g.enemies.filter((e) => Math.abs(e.x - g.player.x) < vw2 && Math.abs(e.y - g.player.y) < vh2).length;
});
check('줌아웃 상태에서 화면 안에 적이 보임', visAt05 > 3, `시야 내 적 ${visAt05}`);

// ---------- 4. HUD 줌 버튼 ----------
const z0 = await page.evaluate(() => window.__ds.zoom.target());
await page.click('#btn-zoom-in');
await sleep(200);
const zIn = await page.evaluate(() => window.__ds.zoom.target());
check('HUD + 버튼 = 줌인', zIn > z0 + 0.05, `${z0} → ${zIn}`);
await page.click('#btn-zoom-out');
await page.click('#btn-zoom-out');
await sleep(250);
const zOut = await page.evaluate(() => window.__ds.zoom.target());
check('HUD − 버튼 = 줌아웃', zOut < zIn - 0.1, `${zIn} → ${zOut}`);
check('줌 하한 0.35', (await page.evaluate(() => { window.__ds.zoom.set(0.05); return window.__ds.zoom.target(); })) === 0.35);
check('줌 상한 1.15', (await page.evaluate(() => { window.__ds.zoom.set(9); return window.__ds.zoom.target(); })) === 1.15);
await page.evaluate(() => window.__ds.zoom.set(0.5));
const zoomLabelOk = await page
  .waitForFunction(() => document.querySelector('#hud-zoom-val').textContent === '50%', { timeout: 2500 })
  .then(() => true)
  .catch(() => false);
const zoomTxt2 = await page.evaluate(() => document.querySelector('#hud-zoom-val').textContent);
check('HUD 배율 갱신', zoomLabelOk && zoomTxt2 === '50%', zoomTxt2);

// ---------- 5. 마우스 휠 줌 ----------
const zWheel0 = await page.evaluate(() => window.__ds.zoom.target());
await page.mouse.move(200, 500);
await page.mouse.wheel({ deltaY: -240 });
await sleep(200);
const zWheel1 = await page.evaluate(() => window.__ds.zoom.target());
check('PC 마우스 휠 줌', zWheel1 > zWheel0, `${zWheel0} → ${zWheel1}`);
await page.mouse.wheel({ deltaY: 480 });
await sleep(200);
check('휠 반대 방향 줌아웃', (await page.evaluate(() => window.__ds.zoom.target())) < zWheel1);

// ---------- 6. 두 손가락 핀치 줌 + 조이스틱 오작동 방지 ----------
await page.evaluate(() => window.__ds.zoom.set(0.5));
await sleep(150);
const pinchStart = await page.evaluate(() => window.__ds.zoom.target());
await cdp.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [
    { x: 150, y: 520, id: 1 },
    { x: 240, y: 520, id: 2 },
  ],
});
await sleep(60);
const joyVisibleInPinch = await page.evaluate(() => !document.querySelector('#joystick').classList.contains('hidden'));
for (let i = 1; i <= 5; i++) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: 150 - i * 22, y: 520, id: 1 },
      { x: 240 + i * 22, y: 520, id: 2 },
    ],
  });
  await sleep(40);
}
const pinchSpread = await page.evaluate(() => window.__ds.zoom.target());
await shot('pinch-zoom-out');
for (let i = 1; i <= 8; i++) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: 40 + i * 18, y: 520, id: 1 },
      { x: 350 - i * 18, y: 520, id: 2 },
    ],
  });
  await sleep(35);
}
const pinchPinch = await page.evaluate(() => window.__ds.zoom.target());
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(200);
const joyHiddenAfterPinch = await page.evaluate(() => document.querySelector('#joystick').classList.contains('hidden'));
check('두 손가락 핀치로 줌아웃', pinchSpread > pinchStart + 0.1, `${pinchStart} → ${pinchSpread}`);
check('두 손가락 핀치로 줌인', pinchPinch < pinchSpread - 0.1, `${pinchSpread} → ${pinchPinch}`);
check('핀치 중 가상 조이스틱 오작동 없음', !joyVisibleInPinch && joyHiddenAfterPinch);
await page.evaluate(() => window.__ds.zoom.set(0.5));
await sleep(200);

// ---------- 7. 스폰 거리가 줌에 연동 ----------
const spawnGap = await page.evaluate(() => {
  const g = window.__ds.game;
  const p = g.player;
  const hw = g.viewW / 2;
  const hh = g.viewH / 2;
  let outside = 0;
  let sumWide = 0;
  for (let i = 0; i < 40; i++) {
    const pos = g.spawnPosition(70);
    if (Math.abs(pos.x - p.x) > hw * 0.99 || Math.abs(pos.y - p.y) > hh * 0.99) outside++;
    sumWide += Math.hypot(pos.x - p.x, pos.y - p.y);
  }
  g.setZoom(1.15);
  g.zoom = 1.15;
  g.viewW = g.w / 1.15;
  g.viewH = g.h / 1.15;
  let sumNear = 0;
  const hw2 = g.viewW / 2;
  const hh2 = g.viewH / 2;
  let outsideNear = 0;
  for (let i = 0; i < 40; i++) {
    const pos = g.spawnPosition(70);
    if (Math.abs(pos.x - p.x) > hw2 * 0.99 || Math.abs(pos.y - p.y) > hh2 * 0.99) outsideNear++;
    sumNear += Math.hypot(pos.x - p.x, pos.y - p.y);
  }
  g.setZoom(0.5);
  g.zoom = 0.5;
  g.viewW = g.w / 0.5;
  g.viewH = g.h / 0.5;
  return { outside, outsideNear, avgWide: sumWide / 40, avgNear: sumNear / 40, hw: Math.round(hw), hh: Math.round(hh) };
});
check('스폰이 화면 사각형 바깥(줌 0.5)', spawnGap.outside === 40, JSON.stringify(spawnGap));
check('스폰이 화면 사각형 바깥(줌 1.15)', spawnGap.outsideNear === 40, JSON.stringify(spawnGap));
check('줌아웃 시 스폰 거리 확대', spawnGap.avgWide > spawnGap.avgNear * 1.8, `${Math.round(spawnGap.avgWide)}px vs ${Math.round(spawnGap.avgNear)}px`);

// ---------- 8. 직업별 카드 풀 완전 분리 ----------
const poolReport = await page.evaluate(() => {
  const out = {};
  for (const h of ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer']) {
    const g = window.__ds.game;
    g.phase = 'menu';
    g.start(h, 'forest');
    g.debug.god();
    const ids = new Set();
    const evoIds = new Set();
    for (let i = 0; i < 120; i++) {
      for (const c of g.buildChoices(3)) {
        if (c.kind === 'weaponNew' || c.kind === 'weaponUp') ids.add(c.id);
        if (c.kind === 'evolve') evoIds.add(c.weaponId);
      }
    }
    // 4스킬 모두 Lv.5 + 패시브 1 → 초월 카드까지 수집
    for (const w of g.wpns) {
      w.lv = 5;
      w.evo = false;
    }
    for (const id of ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles']) g.debug.givePassive(id, 1);
    // v2.8 — 무기 슬롯이 3칸이라 4종을 동시에 보유할 수 없다. 스킬 하나씩만 보유한 상태로
    // Lv.5 + 짝 패시브 Lv.1(위에서 6종 모두 지급)을 만들어 초월 카드가 뜨는지 확인한다.
    for (const id of window.__ds.heroSkills(h).map((x) => x.id)) {
      g.wpns.length = 0;
      g.addWeapon(id, true);
      for (const w of g.wpns) {
        w.lv = 5;
        w.evo = false;
      }
      for (let i = 0; i < 40; i++) {
        for (const c of g.buildChoices(3)) if (c.kind === 'evolve') evoIds.add(c.weaponId);
      }
    }
    out[h] = {
      ids: [...ids].sort(),
      evo: [...evoIds].sort(),
      own: window.__ds.heroSkills(h).map((x) => x.id),
      allSkills: Object.keys(window.__ds.game.constructor ? {} : {}),
    };
  }
  return out;
});
const OWNER = {
  amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'],
  barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'],
  paladin: ['blessedHammer', 'fistOfHeavens', 'holyBolt', 'holyShock'],
  necromancer: ['boneSpear', 'poisonNova', 'corpseExplosion', 'teeth'],
};
for (const [heroId, own] of Object.entries(OWNER)) {
  const rep = poolReport[heroId];
  const foreign = rep.ids.filter((id) => !own.includes(id));
  check(`${heroId} 카드에 타 직업 스킬 0건`, foreign.length === 0, foreign.join(','));
  check(`${heroId} 고유 스킬 ${own.length}종 모두 카드에 등장`, own.every((id) => rep.ids.includes(id)), rep.ids.join(','));
  check(`${heroId} 초월 진화 ${own.length}종 카드 등장`, own.every((id) => rep.evo.includes(id)), rep.evo.join(','));
}

// ---------- 9. 20개 스킬 실제 발동·피해 ----------
const skillReport = await page.evaluate(() => {
  const res = {};
  const heroes = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer'];
  for (const h of heroes) {
    const own = window.__ds.heroSkills(h).map((x) => x.id);
    for (const id of own) {
      const g = window.__ds.game;
      g.phase = 'menu';
      g.start(h, 'forest');
      g.debug.god();
      g.player.xpNext = 1e9;
      g.wpns.length = 0;
      g.addWeapon(id, true);
      g.passives = {};
      for (const w of g.wpns) w.lv = 5;
      // 적을 코앞에 다수 배치
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.spawnMob('fallen', { x: g.player.x + Math.cos(a) * (60 + (i % 4) * 28), y: g.player.y + Math.sin(a) * (60 + (i % 4) * 28) });
      }
      const before = g.kills;
      g.phase = 'playing';
      for (let t = 0; t < 3.2; t += 1 / 60) {
        if (g.phase !== 'playing') break;
        g.update(1 / 60);
      }
      const lv5 = { kills: g.kills - before, projectiles: g.projectiles.length, effects: g.effects.length, hazards: g.hazards.length };
      // 초월 상태로 한 번 더
      for (const w of g.wpns) {
        w.evo = true;
        w.lv = 5;
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.spawnMob('fallen', { x: g.player.x + Math.cos(a) * (70 + (i % 3) * 30), y: g.player.y + Math.sin(a) * (70 + (i % 3) * 30) });
      }
      const before2 = g.kills;
      for (let t = 0; t < 3.2; t += 1 / 60) {
        if (g.phase !== 'playing') break;
        g.update(1 / 60);
      }
      res[id] = { lv5, evo: { kills: g.kills - before2, projectiles: g.projectiles.length }, evoFlag: g.wpns[0]?.evo };
    }
  }
  return res;
});
for (const [id, r] of Object.entries(skillReport)) {
  check(`스킬 발동·피해 ${id}`, r.lv5.kills > 0, JSON.stringify(r.lv5));
  check(`초월 발동·피해 ${id}`, r.evo.kills > 0 && r.evoFlag === true, JSON.stringify(r.evo));
}

// ---------- 10. 전투 자동 진행 · 보스 · 승리 ----------
await page.evaluate(() => {
  const g = window.__ds.game;
  g.phase = 'menu';
  g.start('amazon', 'forest');
  g.player.xpNext = 8;
  g.debug.god();
});
await advance(20);
st = await state();
check('자동 공격으로 적 처치', st.kills > 15, `처치 ${st.kills}`);
check('레벨업/보석 획득', st.level > 1 || st.xp > 0, `레벨 ${st.level} · xp ${st.xp}`);
// v2.8.2 — 아마존 활성 6종(가이드·이몰레이션은 비활성). 무기 풀은 6종이므로 카드도 그 안에서만 나온다.
check('레벨업마다 아마존 스킬만', st.weapons.every((w) => ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'].includes(w.id)), JSON.stringify(st.weapons.map((w) => w.id)));
await shot('combat-amazon');

await page.evaluate(() => window.__ds.game.debug.setTime(57));
await advance(4);
const warnShown = await page
  .waitForFunction(() => !document.querySelector('#hud-boss-warn').classList.contains('hidden'), { timeout: 3000 })
  .then(() => true)
  .catch(() => false);
check('보스 접근 경고', warnShown);
await advance(3);
st = await state();
check('1분에 보스 등장', !!st.boss, JSON.stringify(st.boss));
await shot('boss-fight');

await page.evaluate(() => {
  const g = window.__ds.game;
  g.wpns.forEach((w, i) => {
    w.lv = 5;
    if (i === 0) w.evo = true;
  });
  g.debug.god();
});
await advance(3);
await shot('amazon-evolved');

await page.evaluate(() => {
  const g = window.__ds.game;
  g.finalPhase = true;
  g.bossIndex = 3;
  g.debug.spawnBoss('diablo');
  g.debug.god();
});
await sleep(500);
await page.evaluate(() => {
  const g = window.__ds.game;
  if (g.boss) g.damageEnemy(g.boss, 999999, { color: '#fff' });
});
await sleep(700);
st = await state();
check('최종 보스 처치 → 승리', st.phase === 'victory', st.phase);
await shot('victory');

// ---------- 11. 다른 직업 플레이 화면(스킬 이펙트) ----------
await page.evaluate(() => {
  window.__ds.ui.toHome();
});
for (const [heroId, stage] of [
  ['sorceress', 'hell'],
  ['barbarian', 'cow'],
  ['paladin', 'forest'],
  ['necromancer', 'hell'],
]) {
  await page.evaluate(
    (h, s) => {
      window.__ds.ui.playHero(h, s);
      const g = window.__ds.game;
      g.debug.god();
      g.player.xpNext = 1e9;
      for (const id of window.__ds.heroSkills(h).map((x) => x.id)) g.addWeapon(id, true);
      g.wpns.forEach((w) => (w.lv = 5));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.spawnMob('goatman', { x: g.player.x + Math.cos(a) * (90 + (i % 4) * 35), y: g.player.y + Math.sin(a) * (90 + (i % 4) * 35) });
      }
      for (let t = 0; t < 3; t += 1 / 60) g.update(1 / 60);
    },
    heroId,
    stage
  );
  await sleep(500);
  await shot(`play-${heroId}`);
}
// 네크로맨서 시체 폭발용 킬 유도
await page.evaluate(() => {
  const g = window.__ds.game;
  for (let i = 0; i < 40; i++) {
    g.spawnMob('fallen', { x: g.player.x + (Math.random() - 0.5) * 240, y: g.player.y + (Math.random() - 0.5) * 240 });
  }
  for (let t = 0; t < 5; t += 1 / 60) g.update(1 / 60);
});
await sleep(400);
await shot('play-necromancer-corpse');

// ---------- 12. 레이아웃 390×844 ----------
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await page.evaluate(() => window.__ds.ui.show('home'));
await sleep(300);
await layoutReport('390×844 홈');
await shot('layout-home-390');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(250);
await layoutReport('390×844 스테이지');
await shot('layout-stage-390');
await page.evaluate(() => {
  window.__ds.ui.startGame('hell');
  const g = window.__ds.game;
  g.debug.god();
  g.phase = 'levelup';
  window.__ds.ui.openCards(false);
});
await sleep(400);
await layoutReport('390×844 레벨업 카드');
await shot('layout-cards-390');
await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
await sleep(300);
await layoutReport('390×844 플레이 HUD');
await shot('layout-play-390');

// ---------- 13. 768×700 ----------
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(500);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await layoutReport('768×700 홈');
await shot('layout-home-768x700');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(300);
await layoutReport('768×700 스테이지');
await shot('layout-stage-768x700');
await page.evaluate(() => {
  const g = window.__ds.game;
  g.phase = 'menu';
  g.start('paladin', 'cow');
  g.debug.god();
  g.player.xpNext = 1e9;
  g.debug.step(6);
});
await sleep(700);
await layoutReport('768×700 플레이');
await shot('layout-play-768x700');

// ---------- 14. 콘솔 ----------
const errs = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]'));
const warns = logs.filter((l) => l.startsWith('[warning]'));
check('콘솔 에러 0건', errs.length === 0, errs.slice(0, 6).join(' | '));
if (warns.length) console.log('WARN', warns.slice(0, 8).join('\n'));

console.log('\n===== VERIFY v2.0 RESULTS =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await page.evaluate(() => window.__ds?.game && (window.__ds.game.phase = 'menu'));
await browser.close();
server.close();
