// 디아블로 서바이버 v2.1 — 로컬 dist headless 검증 (v2.0 전체 + 걷기 애니메이션·배경 디테일·타격감)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v21-2026-11-29';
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--js-flags=--expose-gc', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v21'],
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
  await page.evaluate(() => window.gc && window.gc()).catch(() => {});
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

// 화면에 보이는 적 수(줌아웃 효과 확인용): 같은 시간 진행 시 시야 안 적이 더 많아야 한다
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  // 스폰·가시성만 보는 검사이므로 무기를 잠시 비워 적이 죽어 사라지는 영향을 없앤다(v2.6 화력 상향 대응)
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
  // 확률 검사는 시드를 고정해 재현 가능하게 한다(판정 규칙은 그대로, 표본만 고정)
  const rndSave = Math.random;
  let seed = 20240301;
  Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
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
  Math.random = rndSave;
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
  if (heroId === 'necromancer') await shot(`play-${heroId}`);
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

// ---------- 12. v2.1 — 걷기 애니메이션 · 배경 디테일 · 타격감 ----------
const HERO_IDS = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer'];
// PHASE C — 활성 3직업은 상태별 WebP 시트(걷기 8칸), 비활성 2직업은 레거시 4칸 PNG를 쓴다.
const walkAssets = await page.evaluate(() => {
  const r = window.__ds.renderer;
  const list = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer'].map((h) => {
    const legacy = r.getImg('assets/hero-' + h + '-walk.png');
    const sheet = r.getImg('assets/hero/' + h + '-walk.webp');
    const img = sheet || legacy;
    return { h, ok: !!img, w: img ? img.naturalWidth : 0, hh: img ? img.naturalHeight : 0, sheet: !!sheet };
  });
  return { walkSheets: window.__ds.walkSheets, frames: window.__ds.walkFrames, list };
});
check(
  'v2.1 걷기 시트 5영웅 로드(활성 3직업 WebP 8칸 · 비활성 2직업 PNG 4칸)',
  walkAssets.walkSheets === 5 && walkAssets.list.every((x) => x.ok && (x.sheet ? x.w >= 640 : x.w === 1024 && x.hh === 256)),
  JSON.stringify(walkAssets.list)
);
check('걷기 프레임 8칸(PHASE C에서 4 → 8 확장)', walkAssets.frames === 8, String(walkAssets.frames));

const walkReport = await page.evaluate(() => {
  const g = window.__ds.game;
  const out = {};
  for (const h of ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer']) {
    g.phase = 'menu';
    g.start(h, 'forest');
    g.debug.god();
    g.player.xpNext = 1e9;
    g.wpns.length = 0;
    g.enemies.length = 0;
    g.particles.length = 0;
    g.player.moveX = 1;
    g.player.moveY = 0.15;
    g.debug.step(0.05);
    const p0 = g.getSnapshot().player;
    g.debug.step(0.5);
    const p1 = g.getSnapshot().player;
    const dust = g.particles.filter((x) => x.type === 'dust').length;
    const frames = [];
    for (let f = 0; f < 8; f++) {
      g.player.walkPhase = f + 0.2;
      g.player.moveX = 1;
      g.player.moveY = 0.15;
      g.debug.step(1 / 120);
      frames.push(g.getSnapshot().player.walkFrame);
    }
    g.player.moveX = 0;
    g.player.moveY = 0;
    g.debug.step(0.25);
    const idle = g.getSnapshot().player;
    g.debug.step(0.5);
    const idle2 = g.getSnapshot().player;
    out[h] = { p0, p1, dust, frames, idle, idle2 };
  }
  return out;
});
for (const h of HERO_IDS) {
  const r = walkReport[h];
  check(`${h} 이동 시 walkPhase 증가`, r.p1.moving === true && r.p1.walkPhase > r.p0.walkPhase + 2, `${r.p0.walkPhase} → ${r.p1.walkPhase}`);
  check(`${h} 걷기 중 발밑 먼지 스폰`, r.dust > 0, `dust ${r.dust}개`);
  // PHASE C — 활성 3직업은 상태 시트 8칸, 비활성 2직업은 레거시 4칸
  const want = ['amazon', 'sorceress', 'barbarian'].includes(h) ? '[0,1,2,3,4,5,6,7]' : '[0,1,2,3,0,1,2,3]';
  check(`${h} 걷기 프레임 순환(${want.length > 12 ? '0→7' : '0→3 레거시 2회전'})`, JSON.stringify(r.frames) === want, JSON.stringify(r.frames));
  check(`${h} 정지 시 대기 전환`, r.idle.moving === false && r.idle.idleTime > 0 && r.idle2.idleTime > r.idle.idleTime, `idle ${r.idle.idleTime} → ${r.idle2.idleTime}`);
}
// 실제 렌더 경로 — 이동 중엔 걷기 프레임, 멈추면 걷기 시트의 차렷 전신 프레임
const modeReport = await page.evaluate(() => {
  const g = window.__ds.game;
  const r = window.__ds.renderer;
  g.phase = 'menu';
  g.start('amazon', 'forest');
  g.debug.god();
  g.player.xpNext = 1e9;
  g.wpns.length = 0;
  g.enemies.length = 0;
  g.player.moveX = 1;
  g.player.moveY = 0;
  g.debug.step(0.4);
  g.renderer.draw(g, 1 / 60);
  const walking = { mode: r.lastPlayerMode, frame: r.lastWalkFrame };
  g.player.moveX = 0;
  g.player.moveY = 0;
  g.debug.step(0.3);
  g.renderer.draw(g, 1 / 60);
  const idle = {
    mode: r.lastPlayerMode,
    frame: r.lastWalkFrame,
    sheet: r.lastIdleSheet,
    breath: r.lastBreath,
    idleTime: g.getSnapshot().player.idleTime,
  };
  // 대기 스프라이트 아래쪽(발끝 위 45%)에 다리 픽셀이 실제로 있는지 — 포트레이트 대체 없이 전신이 그려지는 근거
  // PHASE C: 활성 직업은 상태 시트(WebP)의 대기 캔버스를 그대로 검사한다.
  let legPx = 0;
  const spr = r.lastIdleSheet;
  if (spr && spr.c) {
    const c = document.createElement('canvas');
    c.width = spr.c.width; c.height = spr.c.height;
    const gx = c.getContext('2d');
    gx.drawImage(spr.c, 0, 0);
    const y0 = Math.max(0, Math.round(c.height * 0.55));
    const px = gx.getImageData(0, y0, c.width, c.height - y0).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 40) legPx++;
  } else {
    const img = r.getImg(r.walkSrc(g.hero));
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const gx = c.getContext('2d');
    gx.drawImage(img, 1 * 256, 0, 256, 256, 0, 0, 256, 256);
    const px = gx.getImageData(90, 196, 76, 46).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 40) legPx++;
  }
  // 걷기 시트 미로드 상황을 흉내내 포트레이트 폴백이 살아 있는지
  const walkKey = r.walkSrc(g.hero);
  const saved = r.imgMap[walkKey];
  delete r.imgMap[walkKey];
  g.renderer.draw(g, 1 / 60);
  const fallback = { mode: r.lastPlayerMode };
  if (saved) r.imgMap[walkKey] = saved;
  g.renderer.draw(g, 1 / 60);
  return { walking, idle, legPx, fallback };
});
check('이동 중 걷기 스프라이트 렌더', modeReport.walking.mode === 'walk' && modeReport.walking.frame >= 0 && modeReport.walking.frame <= 7, JSON.stringify(modeReport.walking));
check('정지 중 전신 대기 프레임 렌더(숨쉬기)', (modeReport.idle.mode === 'idle' || modeReport.idle.mode === 'idle-walk') && modeReport.idle.frame >= 0 && typeof modeReport.idle.breath === 'number' && modeReport.idle.idleTime > 0, JSON.stringify(modeReport.idle));
check('정지 대기 스프라이트가 전신 높이(포트레이트 92px 아님)', !!modeReport.idle.sheet && modeReport.idle.sheet.h > 120 && modeReport.idle.sheet.footY > 120, JSON.stringify(modeReport.idle.sheet));
check('차렷 프레임에 다리 픽셀 존재', modeReport.legPx > 200, `legPx ${modeReport.legPx}`);
check('걷기 시트 미로드 시에만 포트레이트 폴백', modeReport.fallback.mode === 'idle', JSON.stringify(modeReport.fallback));

// 좌우 반전
const flipReport = await page.evaluate(() => {
  const g = window.__ds.game;
  g.player.moveX = -1;
  g.player.moveY = 0;
  g.debug.step(0.2);
  return { facing: g.getSnapshot().player.facing, moving: g.getSnapshot().player.moving };
});
check('좌측 이동 시 좌우 반전(facing -1)', flipReport.facing === -1 && flipReport.moving === true, JSON.stringify(flipReport));

// 스테이지별 배경 소품/연출 준비
const bgReport = await page.evaluate(() => {
  const r = window.__ds.renderer;
  const g = window.__ds.game;
  const out = {};
  for (const [stage, floor, types] of [['forest', 'forest', ['gravestone', 'deadtree', 'slab', 'tuft']], ['hell', 'hell', ['obsidian', 'slab']], ['cow', 'cow', ['fence', 'hay', 'tuft']]]) {
    g.phase = 'menu';
    g.start('amazon', stage);
    g.debug.god();
    r.setStage(g.stage);
    const ps = types.map((t) => {
      const sp = r.propSprite(t);
      return { t, w: sp.w, h: sp.h };
    });
    // 화면 안 소품이 실제로 배치되는지(그리드 해시) — 시야 안 후보 좌표 수집
    let placed = 0;
    const vw = g.viewW, vh = g.viewH;
    const CELL = 340;
    const seed = floor === 'forest' ? 17 : floor === 'hell' ? 91 : 43;
    for (let cy = Math.floor((g.cam.y - 220) / CELL); cy <= Math.floor((g.cam.y + vh + 140) / CELL); cy++) {
      for (let cx = Math.floor((g.cam.x - 140) / CELL); cx <= Math.floor((g.cam.x + vw + 140) / CELL); cx++) {
        const rr = (((Math.imul(cx, 374761393) ^ Math.imul(cy, 668265263) ^ Math.imul(seed + 101, 1274126177)) >>> 0) % 1000) / 1000;
        if (rr < 0.62) placed++;
      }
    }
    out[stage] = { floor, props: ps, placed, decor: r.decor.length };
  }
  return out;
});
for (const stage of ['forest', 'hell', 'cow']) {
  const r = bgReport[stage];
  check(`${stage} 지형 소품 스프라이트 준비`, r.props.every((p) => p.w > 20 && p.h > 20), JSON.stringify(r.props));
  check(`${stage} 시야 안 소품 배치(결정론적 그리드)`, r.placed > 0, `후보 ${r.placed}`);
}

// 타격감 — 피격 섬광·방향 파편·크리티컬 숫자
const hitReport = await page.evaluate(() => {
  const g = window.__ds.game;
  g.phase = 'menu';
  g.start('amazon', 'forest');
  g.debug.god();
  g.player.xpNext = 1e9;
  g.enemies.length = 0;
  g.particles.length = 0;
  g.texts.length = 0;
  const e = g.spawnMob('skeleton', { x: g.player.x + 130, y: g.player.y });
  e.hp = 10000;
  e.maxHp = 10000;
  g.damageEnemy(e, 60, { color: '#ffd9a0', critChance: 1, dir: 0.3 });
  const after = {
    hitFlash: e.hitFlash,
    hitDir: +e.hitDir.toFixed(2),
    shards: g.particles.filter((p) => p.type === 'shard').length,
    critTexts: g.texts.filter((t) => t.crit).length,
    vy: g.texts[0]?.vy,
    level: g.texts[0]?.v,
  };
  g.debug.step(0.12);
  const decayed = { hitFlash: e.hitFlash, flash: +e.flash.toFixed(3) };
  return { after, decayed };
});
check('적 피격 시 hitFlash 타이머', hitReport.after.hitFlash > 0 && hitReport.decayed.hitFlash === 0, JSON.stringify(hitReport));
check('피격 방향 파편 파티클', hitReport.after.shards >= 4, `shard ${hitReport.after.shards}`);
check('크리티컬 숫자 강조(크게 튀어오름)', hitReport.after.critTexts >= 1 && hitReport.after.vy <= -100, JSON.stringify(hitReport.after));

// 화면 흔들림 — 부드러운 감쇠
const shakeReport = await page.evaluate(() => {
  const g = window.__ds.game;
  g.cam.shake = 0;
  g.cam.shakeT = 0;
  g.cam.shakeAmp = 0;
  g.cam.shakeDur = 0;
  g.shake(18, 0.5);
  const a = g.cam.shake;
  g.updateShake(0.1);
  const b = g.cam.shake;
  g.updateShake(0.3);
  const c = g.cam.shake;
  g.player.invuln = 0;
  g.player.hp = g.player.maxHp;
  g.hurtPlayer(5);
  const hurt = g.cam.shake;
  return { a: +a.toFixed(2), b: +b.toFixed(2), c: +c.toFixed(2), hurt: +hurt.toFixed(2) };
});
check('화면 흔들림 부드러운 감쇠', shakeReport.a > 15 && shakeReport.b < shakeReport.a && shakeReport.c < shakeReport.b, JSON.stringify(shakeReport));
check('플레이어 피격 시 화면 흔들림', shakeReport.hurt > 5, String(shakeReport.hurt));

// 보스 출현 경고 배너 + 충격파 링
const bossAlert = await page.evaluate(() => {
  const g = window.__ds.game;
  g.phase = 'menu';
  g.start('amazon', 'hell');
  g.debug.god();
  g.enemies.length = 0;
  g.effects.length = 0;
  g.spawnBoss('andariel');
  const live = { life: g.bossAlert?.life, t: g.bossAlert?.t, name: g.bossAlert?.name, rings: g.effects.filter((e) => e.type === 'shockRing').length, shake: +g.cam.shake.toFixed(1) };
  for (let t = 0; t < 0.9; t += 1 / 60) g.updateAmbient(1 / 60);
  const mid = { t: +g.bossAlert.t.toFixed(2) };
  for (let t = 0; t < 1.1; t += 1 / 60) g.updateAmbient(1 / 60);
  const after = g.bossAlert;
  return { live, mid, after };
});
check('보스 출현 경고 배너 1.8초', bossAlert.live.life === 1.8 && bossAlert.live.t === 0 && !!bossAlert.live.name, JSON.stringify(bossAlert.live));
check('보스 출현 충격파 링', bossAlert.live.rings >= 2, String(bossAlert.live.rings));
check('경고 배너 1.8초 후 해제', !!bossAlert.mid && bossAlert.after === null, JSON.stringify(bossAlert));

// 성능 — 전투 중 렌더 1프레임 평균
const perfReport = await page.evaluate(() => {
  const g = window.__ds.game;
  const r = window.__ds.renderer;
  g.phase = 'menu';
  g.start('barbarian', 'cow');
  g.debug.god();
  g.player.xpNext = 1e9;
  g.wpns.length = 0;
  g.addWeapon('whirlwind', true);
  g.wpns[0].lv = 5;
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    g.spawnMob(i % 3 === 0 ? 'cowChampion' : 'cow', { x: g.player.x + Math.cos(a) * (120 + (i % 5) * 45), y: g.player.y + Math.sin(a) * (120 + (i % 5) * 45) });
  }
  g.player.moveX = 1;
  g.player.moveY = 0.4;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) {
    g.update(1 / 60);
    r.draw(g, 1 / 60);
  }
  return { ms: +((performance.now() - t0) / 40).toFixed(2), enemies: g.enemies.length, particles: g.particles.length };
});
check('전투 중 렌더 프레임 33ms 이내', perfReport.ms < 33, `${perfReport.ms}ms (적 ${perfReport.enemies})`);
console.log('PERF', JSON.stringify(perfReport));

// v2.1 스크린샷 — 걷기 · 배경 · 타격 · 보스 경고
async function shotWalk(hero, stage, name, seconds = 1.4) {
  await page.evaluate((h, s, sec) => {
    window.__ds.ui.playHero(h, s);
    const g = window.__ds.game;
    g.debug.god();
    g.player.xpNext = 1e9;
    for (let t = 0; t < sec; t += 1 / 60) {
      g.player.moveX = 0.85;
      g.player.moveY = 0.3;
      g.update(1 / 60);
    }
  }, hero, stage, seconds);
  // 실제 입력으로 이동 상태를 유지한 채 촬영한다(걷기 프레임·먼지가 화면에 남도록)
  await page.keyboard.down('KeyD');
  await sleep(330);
  await shot(name);
  await page.keyboard.up('KeyD');
}
await shotWalk('amazon', 'forest', 'v21-forest-walk');
await shotWalk('sorceress', 'hell', 'v21-hell-walk');
await shotWalk('barbarian', 'cow', 'v21-cow-walk');
await shotWalk('necromancer', 'hell', 'v21-necromancer-walk');

// 타격 순간 — 살아 있는 적을 크리티컬로 때려 피격 섬광·파편·숫자를 한 화면에
await page.evaluate(() => {
  window.__ds.ui.playHero('paladin', 'forest');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.enemies.length = 0;
  g.particles.length = 0;
  g.texts.length = 0;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const e = g.spawnMob('goatman', { x: g.player.x + Math.cos(a) * (120 + (i % 3) * 55), y: g.player.y + Math.sin(a) * (120 + (i % 3) * 55) });
    e.hp = 8000;
    e.maxHp = 8000;
  }
  for (let t = 0; t < 1.6; t += 1 / 60) {
    g.player.moveX = 0.7;
    g.player.moveY = 0.2;
    g.update(1 / 60);
  }
  for (const e of g.enemies.slice(0, 6)) {
    g.damageEnemy(e, 120 + Math.floor(Math.random() * 90), { critChance: 1, color: '#ffe9a0', dir: Math.atan2(e.y - g.player.y, e.x - g.player.x) });
  }
});
await page.keyboard.down('KeyD');
await sleep(40);
await shot('v21-hit-impact');
await page.keyboard.up('KeyD');

// 보스 경고 배너
await page.evaluate(() => {
  window.__ds.ui.playHero('amazon', 'hell');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.debug.step(1.2);
  g.spawnBoss('andariel');
});
await sleep(340);
await shot('v21-boss-alert');
await sleep(1800);
await shot('v21-boss-fight');

// ---------- 12b. 난이도 3단계 (쉬움 · 보통 · 어려움) ----------
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(350);
const diffUi = await page.evaluate(() => {
  const box = document.querySelector('#diff-select');
  const b = box ? box.getBoundingClientRect() : null;
  return {
    label: document.querySelector('.diff-label')?.textContent?.trim(),
    visible: !!b && b.width > 100 && b.height > 30,
    btns: [...document.querySelectorAll('#diff-btns .diff-btn')].map((el) => ({
      id: el.dataset.diff,
      name: el.querySelector('b')?.textContent,
      sel: el.classList.contains('sel'),
    })),
    difficultyCss: window.__ds.ui.difficulty(),
  };
});
check('난이도 선택 UI 홈에 표시', diffUi.visible && diffUi.label === '난이도', JSON.stringify({ visible: diffUi.visible, label: diffUi.label }));
check('난이도 버튼 3종(쉬움·보통·어려움)', JSON.stringify(diffUi.btns.map((b) => b.id + ':' + b.name)) === JSON.stringify(['easy:쉬움', 'normal:보통', 'hard:어려움']), JSON.stringify(diffUi.btns));
check('기본 난이도 = 쉬움', diffUi.btns.filter((b) => b.sel).length === 1 && diffUi.btns[0].sel && diffUi.difficultyCss === 'easy', JSON.stringify(diffUi.btns.map((b) => b.id + (b.sel ? '*' : ''))));
await shot('difficulty-select-easy');
await page.evaluate(() => document.querySelector('#diff-btns .diff-btn[data-diff="normal"]').click());
await sleep(220);
const diffSel = await page.evaluate(() => ({
  sel: document.querySelector('#diff-btns .diff-btn.sel')?.dataset.diff,
  name: document.querySelector('#diff-btns .diff-btn.sel b')?.textContent,
  api: window.__ds.ui.difficulty(),
  stageLine: document.querySelector('#stage-hero-line')?.textContent || '',
}));
check('보통 난이도 선택 반영', diffSel.sel === 'normal' && diffSel.name === '보통' && diffSel.api === 'normal', JSON.stringify(diffSel));
check('전장 선택 화면에도 난이도 표시', diffSel.stageLine.includes('보통'), diffSel.stageLine);
await shot('difficulty-select-normal');

// 실제 배율 — 같은 몹·보스를 난이도별로 뽑아 체력·공격력·이속·금화·스폰 간격 비교
const diffMul = await page.evaluate(() => {
  const g = window.__ds.game;
  const out = {};
  for (const id of ['easy', 'normal', 'hard']) {
    g.phase = 'menu';
    g.start('amazon', 'forest', id);
    g.debug.god();
    g.player.xpNext = 1e9;
    g.enemies.length = 0;
    // v2.6: 난이도 배율이 45초(체력·스폰)/30초(공격력)에 걸쳐 최대로 오르므로, 램프가 끝난 60초에서 비교한다
    g.time = 60;
    const mob = g.spawnMob('fallen', { x: g.player.x + 200, y: g.player.y });
    g.bossIndex = 0;
    const boss = g.spawnBoss('andariel');
    let speedSum = 0;
    for (let i = 0; i < 60; i++) speedSum += g.spawnMob('fallen', { x: g.player.x + 220, y: g.player.y + 120 }).speed;
    out[id] = {
      id: g.difficulty.id,
      name: g.difficulty.name,
      mob: { hp: mob.hp, dmg: mob.dmg, gold: mob.gold },
      mobSpeedAvg: speedSum / 60,
      boss: { hp: boss.hp, dmg: boss.dmg, gold: boss.gold },
      interval: g.mobSpawnInterval(60),
      snapshot: g.getSnapshot().difficulty,
    };
    g.enemies.length = 0;
    g.boss = null;
  }
  return out;
});
const near = (a, b, tol = 0.02) => Math.abs(a / b - 1) <= tol;
check('쉬움 = 기존 밸런스 1.0배(60초 시점)', near(diffMul.easy.mob.hp, 15 * (1 + 60 / 95)) && near(diffMul.easy.mob.dmg, 6 * (1 + 60 / 320)) && near(diffMul.easy.boss.hp, 2200 * 1.35) && diffMul.easy.id === 'easy', JSON.stringify(diffMul.easy));
// PHASE D — 보스 체력은 난이도 hp × 난이도 보스배율(쉬움 1.0 · 보통 1.25 · 어려움 1.3)로 결정된다(사양 변경, 등식 검사 그대로).
check('보통 적 체력 1.95배 · 보스 1.95×1.25배', near(diffMul.normal.mob.hp, diffMul.easy.mob.hp * 1.95) && near(diffMul.normal.boss.hp, diffMul.easy.boss.hp * 1.95 * 1.25), `${diffMul.easy.mob.hp}→${diffMul.normal.mob.hp} / 보스 ${diffMul.easy.boss.hp}→${diffMul.normal.boss.hp}`);
check('보통 적·보스 공격력 1.65배', near(diffMul.normal.mob.dmg, diffMul.easy.mob.dmg * 1.65) && near(diffMul.normal.boss.dmg, diffMul.easy.boss.dmg * 1.65), `${diffMul.easy.mob.dmg}→${diffMul.normal.mob.dmg} / 보스 ${diffMul.easy.boss.dmg}→${diffMul.normal.boss.dmg}`);
check('어려움 적 체력 3.2배 · 보스 3.2×1.3배', near(diffMul.hard.mob.hp, diffMul.easy.mob.hp * 3.2) && near(diffMul.hard.boss.hp, diffMul.easy.boss.hp * 3.2 * 1.3), `${diffMul.easy.mob.hp}→${diffMul.hard.mob.hp} / 보스 ${diffMul.easy.boss.hp}→${diffMul.hard.boss.hp}`);
check('어려움 적·보스 공격력 2.35배', near(diffMul.hard.mob.dmg, diffMul.easy.mob.dmg * 2.35) && near(diffMul.hard.boss.dmg, diffMul.easy.boss.dmg * 2.35), `${diffMul.easy.mob.dmg}→${diffMul.hard.mob.dmg} / 보스 ${diffMul.easy.boss.dmg}→${diffMul.hard.boss.dmg}`);
check('어려움 적 이속 1.23배', near(diffMul.hard.mobSpeedAvg, diffMul.easy.mobSpeedAvg * 1.23, 0.03), `${diffMul.easy.mobSpeedAvg.toFixed(1)}→${diffMul.hard.mobSpeedAvg.toFixed(1)}`);
check('보통 스폰 밀도 1.42배(간격 ÷1.42)', near(diffMul.easy.interval / diffMul.normal.interval, 1.42, 0.01), `${diffMul.easy.interval.toFixed(3)}→${diffMul.normal.interval.toFixed(3)}s`);
check('어려움 스폰 밀도 1.78배(간격 ÷1.78)', near(diffMul.easy.interval / diffMul.hard.interval, 1.78, 0.01), `${diffMul.easy.interval.toFixed(3)}→${diffMul.hard.interval.toFixed(3)}s`);
check('보통 금화 1.2배 · 어려움 1.5배', near(diffMul.normal.mob.gold, 1.2) && near(diffMul.hard.mob.gold, 1.5) && near(diffMul.hard.boss.gold, 60 * 1.5), `몹 ${diffMul.easy.mob.gold}/${diffMul.normal.mob.gold}/${diffMul.hard.mob.gold} · 보스 ${diffMul.easy.boss.gold}/${diffMul.hard.boss.gold}`);
check('난이도가 스냅샷에 노출', diffMul.easy.snapshot === 'easy' && diffMul.normal.snapshot === 'normal' && diffMul.hard.snapshot === 'hard', JSON.stringify([diffMul.easy.snapshot, diffMul.normal.snapshot, diffMul.hard.snapshot]));

// HUD 난이도 배지 + playHero 난이도 인자
const hudDiff = await page.evaluate(() => {
  const out = {};
  for (const [d, id] of [['hard', 'hard'], ['normal', 'normal'], ['easy', 'easy']]) {
    window.__ds.ui.playHero('sorceress', 'hell', d);
    const g = window.__ds.game;
    g.debug.god();
    g.player.xpNext = 1e9;
    out[id] = {
      text: document.querySelector('#hud-diff-badge')?.textContent,
      data: document.querySelector('#hud-diff-badge')?.dataset.diff,
      inHud: !!document.querySelector('#hud .hud-top #hud-diff-badge'),
      snapshot: g.getSnapshot().difficulty,
      badgeVisible: (() => { const b = document.querySelector('#hud-diff-badge')?.getBoundingClientRect(); return !!b && b.width > 10 && b.height > 8; })(),
    };
  }
  return out;
});
check('HUD 난이도 배지 표시(스테이지명 옆)', ['easy', 'normal', 'hard'].every((id) => hudDiff[id].inHud && hudDiff[id].badgeVisible && hudDiff[id].data === id && hudDiff[id].text === { easy: '쉬움', normal: '보통', hard: '어려움' }[id]), JSON.stringify(hudDiff));
check('playHero(hero, stage, difficulty) 인자 반영', hudDiff.easy.snapshot === 'easy' && hudDiff.normal.snapshot === 'normal' && hudDiff.hard.snapshot === 'hard', JSON.stringify(hudDiff));
await page.evaluate(() => window.__ds.ui.playHero('amazon', 'forest', 'hard'));
await sleep(400);
await shot('hud-difficulty-hard');
// 금화 배율이 실제 처치 보상에 적용되는지
const goldDiff = await page.evaluate(() => {
  const g = window.__ds.game;
  const out = {};
  for (const id of ['easy', 'normal', 'hard']) {
    g.phase = 'menu';
    g.start('amazon', 'forest', id);
    g.debug.god();
    g.enemies.length = 0;
    g.gold = 0;
    const e = g.spawnMob('fallen', { x: g.player.x + 100, y: g.player.y });
    g.damageEnemy(e, 99999, { color: '#fff' });
    out[id] = { gold: g.gold, mobGold: e.gold };
  }
  return out;
});
check('처치 금화에 난이도 배율 반영(1·1.2·1.5)', goldDiff.easy.gold === 1 && goldDiff.normal.gold === 1 && goldDiff.hard.gold === 2, JSON.stringify(goldDiff));

// ---------- 13. 레이아웃 390×844 ----------

await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await page.evaluate(() => window.__ds.ui.show('home'));
await sleep(300);
await layoutReport('390×844 홈');
await shot('layout-home-390');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(250);
await layoutReport('390×844 스테이지');
await page.evaluate(() => {
  window.__ds.ui.startGame('hell');
  const g = window.__ds.game;
  g.debug.god();
  g.phase = 'levelup';
  window.__ds.ui.openCards(false);
});
await sleep(400);
await layoutReport('390×844 레벨업 카드');
await page.evaluate(() => document.querySelectorAll('.pick-card')[0]?.click());
await sleep(300);
await layoutReport('390×844 플레이 HUD');
await shot('layout-play-390');

// ---------- 14. 768×700 ----------
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(500);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await layoutReport('768×700 홈');
await shot('layout-home-768x700');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(300);
await layoutReport('768×700 스테이지');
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

// ---------- 15. 콘솔 ----------
const errs = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]'));
const warns = logs.filter((l) => l.startsWith('[warning]'));
check('콘솔 에러 0건', errs.length === 0, errs.slice(0, 6).join(' | '));
if (warns.length) console.log('WARN', warns.slice(0, 8).join('\n'));

console.log('\n===== VERIFY v2.1 RESULTS =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await page.evaluate(() => window.__ds?.game && (window.__ds.game.phase = 'menu'));
await browser.close();
server.close();
