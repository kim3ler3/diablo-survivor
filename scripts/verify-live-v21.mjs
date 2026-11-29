// 디아블로 서바이버 v2.1 — 라이브(GitHub Pages) headless Chromium 검증 (v2.0 + 걷기·배경·타격감)
// https://kim3ler3.github.io/diablo-survivor/ 를 직접 열어 줌·직업별 고유 스킬 분리·레이아웃을 검사한다.
import fs from 'node:fs';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const LIVE = process.env.DS_URL || 'https://kim3ler3.github.io/diablo-survivor/';
const OUT = '/workspace/browser/diablo-survivor-v21-2026-11-29';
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v21-live'],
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
async function shot(name) {
  shotN++;
  const p = `${OUT}/live-${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p);
  return p;
}

const state = () => page.evaluate(() => window.__ds?.state?.() || null);
const phase = () => page.evaluate(() => window.__ds.game.phase);

async function advance(seconds, maxClicks = 40) {
  // 카드 팝업에 막히지 않고 목표 게임 시간까지 실제로 진행시킨다.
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
      vw,
      vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      canvasW: document.querySelector('#game').getBoundingClientRect().width,
      canvasH: document.querySelector('#game').getBoundingClientRect().height,
      bad,
    };
  });
  check(`${label} 가로 넘침 없음`, r.scrollW <= r.vw + 1, `${r.scrollW}/${r.vw}`);
  check(`${label} 세로 넘침 없음`, r.scrollH <= r.vh + 1, `${r.scrollH}/${r.vh}`);
  check(`${label} 캔버스가 화면을 채움`, Math.abs(r.canvasW - r.vw) <= 1 && Math.abs(r.canvasH - r.vh) <= 1, `${r.canvasW}x${r.canvasH}`);
  check(`${label} UI 잘림 0px`, r.bad.length === 0, r.bad.join(' | '));
  return r;
}

// ---------- 1. 로드 & 홈 ----------
const t0 = Date.now();
await page.goto(LIVE, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
check('라이브 v2.1.0', (await page.evaluate(() => window.__ds.version)) === '2.1.0', await page.evaluate(() => window.__ds.version));
check('홈 화면 표시', await page.evaluate(() => !document.querySelector('#screen-home').classList.contains('hidden')));
check('영웅 5종 카드', (await page.evaluate(() => document.querySelectorAll('.hero-card').length)) === 5);
const heroImgsOk = await page.evaluate(() => [...document.querySelectorAll('.hero-card-img')].every((i) => i.complete && i.naturalWidth > 200));
check('영웅 일러스트 로드', heroImgsOk);
await sleep(300);
await shot('home-390x844');

// ---------- 2. 영웅별 고유 스킬 4종 카드 ----------
const SKILLS = {
  amazon: ['멀티플 샷', '라이트닝 퓨리', '가이드 애로우', '이몰레이션 애로우'],
  sorceress: ['프로즌 오브', '블리자드', '체인 라이트닝', '메테오'],
  barbarian: ['휠윈드', '더블 스로우', '프렌지', '워 크라이'],
  paladin: ['블레시드 해머', '피스트 오브 더 헤븐스', '홀리 볼트', '홀리 쇼크'],
  necromancer: ['본 스피어', '포이즌 노바', '시체 폭발', '티스'],
};
for (const [heroId, names] of Object.entries(SKILLS)) {
  await page.evaluate((h) => document.querySelector(`.hero-card[data-hero="${h}"]`).click(), heroId);
  await sleep(120);
  const shown = await page.evaluate(() => [...document.querySelectorAll('#hero-detail .hd-skill b')].map((e) => e.textContent));
  check(`${heroId} 고유 스킬 4종 표시`, names.every((n) => shown.includes(n)) && shown.length === 4, shown.join(' · '));
}
await shot('home-skills');

// ---------- 3. 게임 시작 + 기본 줌 0.5 ----------
await page.evaluate(() => {
  window.__ds.ui.playHero('amazon', 'forest');
});
await sleep(600);
let st = await state();
check('게임 시작(phase playing)', st.phase === 'playing', st.phase);
check('아마존 시작 스킬 = 멀티플 샷', st.weapons[0]?.id === 'multiShot', JSON.stringify(st.weapons));
check('기본 줌 0.5', Math.abs(st.zoom - 0.5) < 0.002 && Math.abs(st.zoomTarget - 0.5) < 0.002, `${st.zoom} / ${st.zoomTarget}`);
const vw = await page.evaluate(() => window.innerWidth);
const vh = await page.evaluate(() => window.innerHeight);
check('시야 = 화면÷0.5 (2배 넓음)', Math.abs(st.view.w - vw / 0.5) <= 2 && Math.abs(st.view.h - vh / 0.5) <= 2, JSON.stringify(st.view));
check('HUD 줌 50% 표시', (await page.evaluate(() => document.querySelector('#hud-zoom-val').textContent)) === '50%');
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.debug.step(7);
});
await sleep(400);
await shot('play-zoom50');

// ---------- 4. 줌 조절(버튼·휠·핀치) ----------
check('HUD + 버튼 줌인', await page.evaluate(async () => {
  const z0 = window.__ds.zoom.target();
  document.querySelector('#btn-zoom-in').click();
  await new Promise((r) => setTimeout(r, 60));
  return window.__ds.zoom.target() > z0;
}));
check('HUD − 버튼 줌아웃', await page.evaluate(async () => {
  const z0 = window.__ds.zoom.target();
  document.querySelector('#btn-zoom-out').click();
  await new Promise((r) => setTimeout(r, 60));
  return window.__ds.zoom.target() < z0;
}));
check('줌 범위 0.35~1.15', await page.evaluate(() => {
  window.__ds.zoom.set(0.01);
  const lo = window.__ds.zoom.target();
  window.__ds.zoom.set(9);
  const hi = window.__ds.zoom.target();
  const ok = Math.abs(lo - 0.35) < 0.001 && Math.abs(hi - 1.15) < 0.001;
  window.__ds.zoom.set(0.5);
  return ok;
}));
const zWheel0 = await page.evaluate(() => window.__ds.zoom.target());
await page.mouse.move(200, 500);
await page.mouse.wheel({ deltaY: -240 });
await sleep(180);
check('PC 마우스 휠 줌', (await page.evaluate(() => window.__ds.zoom.target())) > zWheel0);

await page.evaluate(() => window.__ds.zoom.set(0.5));
await sleep(120);
const pinchStart = await page.evaluate(() => window.__ds.zoom.target());
await cdp.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [
    { x: 150, y: 520, id: 1 },
    { x: 240, y: 520, id: 2 },
  ],
});
await sleep(60);
const joyDuringPinch = await page.evaluate(() => !document.querySelector('#joystick').classList.contains('hidden'));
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
const pinchWide = await page.evaluate(() => window.__ds.zoom.target());
await shot('pinch-zoom');
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(150);
check('두 손가락 핀치로 줌 조절', pinchWide > pinchStart + 0.1, `${pinchStart} → ${pinchWide}`);
check('핀치 중 조이스틱 오작동 없음', !joyDuringPinch);
check('HUD 배율 갱신(50%)', await page.evaluate(async () => {
  window.__ds.zoom.set(0.5);
  for (let i = 0; i < 30; i++) {
    if (document.querySelector('#hud-zoom-val').textContent === '50%') return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}), await page.evaluate(() => document.querySelector('#hud-zoom-val').textContent));

// ---------- 5. 스폰 거리 줌 연동 ----------
const spawnRep = await page.evaluate(() => {
  const g = window.__ds.game;
  const p = g.player;
  const hw = g.viewW / 2;
  const hh = g.viewH / 2;
  let outside = 0;
  for (let i = 0; i < 30; i++) {
    const pos = g.spawnPosition(70);
    if (Math.abs(pos.x - p.x) > hw * 0.99 || Math.abs(pos.y - p.y) > hh * 0.99) outside++;
  }
  return { outside, hw: Math.round(hw), hh: Math.round(hh) };
});
check('스폰이 화면 사각형 밖(줌 연동)', spawnRep.outside === 30, JSON.stringify(spawnRep));

// ---------- 6. 직업별 카드 풀 완전 분리 ----------
const OWNER = {
  amazon: ['multiShot', 'lightningFury', 'guidedArrow', 'immolationArrow'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor'],
  barbarian: ['whirlwind', 'doubleThrow', 'frenzy', 'warCry'],
  paladin: ['blessedHammer', 'fistOfHeavens', 'holyBolt', 'holyShock'],
  necromancer: ['boneSpear', 'poisonNova', 'corpseExplosion', 'teeth'],
};
const pool = await page.evaluate((owner) => {
  const out = {};
  for (const h of Object.keys(owner)) {
    const g = window.__ds.game;
    g.phase = 'menu';
    g.start(h, 'forest');
    g.debug.god();
    const ids = new Set();
    const evo = new Set();
    for (let i = 0; i < 100; i++) {
      for (const c of g.buildChoices(3)) {
        if (c.kind === 'weaponNew' || c.kind === 'weaponUp') ids.add(c.id);
        if (c.kind === 'evolve') evo.add(c.weaponId);
      }
    }
    for (const id of window.__ds.heroSkills(h).map((x) => x.id)) {
      if (!g.wpns.find((w) => w.id === id)) g.addWeapon(id, true);
      const w = g.wpns.find((x) => x.id === id);
      w.lv = 5;
      w.evo = false;
    }
    for (const id of ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles']) g.debug.givePassive(id, 1);
    for (let i = 0; i < 50; i++) {
      for (const c of g.buildChoices(3)) if (c.kind === 'evolve') evo.add(c.weaponId);
    }
    out[h] = { ids: [...ids].sort(), evo: [...evo].sort(), own: window.__ds.heroSkills(h).map((x) => x.id) };
  }
  return out;
}, OWNER);
for (const [heroId, own] of Object.entries(OWNER)) {
  const rep = pool[heroId];
  const foreign = rep.ids.filter((id) => !own.includes(id));
  check(`${heroId} 타 직업 스킬 0건`, foreign.length === 0, foreign.join(','));
  check(`${heroId} 고유 스킬 4종 등장`, own.every((id) => rep.ids.includes(id)), rep.ids.join(','));
  check(`${heroId} 초월 4종 등장`, own.every((id) => rep.evo.includes(id)), rep.evo.join(','));
}

// ---------- 7. 레벨업 3지선다 UI가 직업 스킬만 ----------
async function levelupCards(heroId) {
  const rep = await page.evaluate((h) => {
    window.__ds.ui.playHero(h, 'forest');
    const g = window.__ds.game;
    g.debug.god();
    g.player.xp = 0;
    g.player.xpNext = 6;
    g.levelQueue = 0;
    g.phase = 'playing';
    g.debug.addXp(8);
    return {
      phase: g.phase,
      cards: [...document.querySelectorAll('.pick-card')].map((el) => ({
        title: el.querySelector('.pick-title')?.textContent || '',
        sub: el.querySelector('.pick-sub')?.textContent || '',
      })),
    };
  }, heroId);
  await sleep(250);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.pick-card')].map((el) => ({
    title: el.querySelector('.pick-title')?.textContent || '',
    sub: el.querySelector('.pick-sub')?.textContent || '',
  })));
  return { phase: rep.phase, cards };
}
for (const heroId of ['amazon', 'necromancer', 'paladin']) {
  const res = await levelupCards(heroId);
  const names = res.cards.map((c) => c.title);
  const skillNames = Object.values(SKILLS).flat();
  const foreignNames = names.filter((n) => skillNames.includes(n) && !SKILLS[heroId].includes(n));
  check(`${heroId} 레벨업 카드 팝업(3장)`, res.phase === 'levelup' && res.cards.length === 3, `${res.phase} / ${res.cards.length}장`);
  check(`${heroId} 레벨업 카드에 타 직업 스킬 0건`, foreignNames.length === 0, foreignNames.join(','));
  if (heroId === 'amazon') await shot('levelup-amazon');
  if (heroId === 'necromancer') await shot('levelup-necromancer');
  await page.evaluate(() => {
    let i = 0;
    while (window.__ds.game.phase === 'levelup' && i++ < 6) document.querySelectorAll('.pick-card')[0]?.click();
  });
}

// ---------- 8. 전투 · 보스 · 승리 ----------
await page.evaluate(() => {
  window.__ds.ui.playHero('sorceress', 'hell');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 8;
});
await advance(24);
st = await state();
check('자동 공격으로 적 처치', st.kills > 15, `처치 ${st.kills}`);
check('레벨업 진행', st.level > 1 || st.xp > 0, `레벨 ${st.level} xp ${st.xp}`);
await shot('combat-sorceress');
await page.evaluate(() => window.__ds.game.debug.setTime(57));
await advance(4);
const warn = await page.waitForFunction(() => !document.querySelector('#hud-boss-warn').classList.contains('hidden'), { timeout: 4000 }).then(() => true).catch(() => false);
check('보스 접근 경고', warn);
let bossOk = false;
for (let i = 0; i < 14 && !bossOk; i++) {
  await advance(1.6);
  st = await state();
  bossOk = !!st.boss;
  if (!bossOk) await sleep(120);
}
check('1분 보스 등장', bossOk, JSON.stringify(st.boss));
await shot('boss-fight');
await page.evaluate(() => {
  const g = window.__ds.game;
  g.finalPhase = true;
  g.bossIndex = 3;
  g.debug.spawnBoss('diablo');
  g.debug.god();
});
await sleep(400);
await page.evaluate(() => {
  const g = window.__ds.game;
  if (g.boss) g.damageEnemy(g.boss, 999999, { color: '#fff' });
});
await sleep(600);
check('최종 보스 처치 → 승리', (await phase()) === 'victory', await phase());
await shot('victory');

// ---------- 8.5 v2.1 걷기 · 배경 · 타격감 ----------
const liveWalk = await page.evaluate(() => {
  const r = window.__ds.renderer;
  const g = window.__ds.game;
  const sheets = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer'].map((h) => {
    const img = r.getImg('assets/hero-' + h + '-walk.png');
    return { h, w: img ? img.naturalWidth : 0, hh: img ? img.naturalHeight : 0 };
  });
  g.phase = 'menu';
  g.start('necromancer', 'cow');
  g.debug.god();
  g.player.xpNext = 1e9;
  g.wpns.length = 0;
  g.enemies.length = 0;
  g.particles.length = 0;
  g.player.moveX = 1;
  g.player.moveY = 0.2;
  g.debug.step(0.6);
  const st = g.getSnapshot().player;
  const dust = g.particles.filter((x) => x.type === 'dust').length;
  const frames = [];
  for (let f = 0; f < 4; f++) {
    g.player.walkPhase = f + 0.2;
    g.player.moveX = 1;
    g.debug.step(1 / 120);
    frames.push(g.getSnapshot().player.walkFrame);
  }
  g.player.moveX = 0;
  g.player.moveY = 0;
  g.phase = 'playing';
  g.debug.step(0.35);
  const idle = Object.assign(g.getSnapshot().player, { phase: g.phase });
  r.draw(g, 1 / 60);
  const idleMode = r.lastPlayerMode;
  const idleFrame = r.lastWalkFrame;
  const idleSheet = r.lastIdleSheet;
  g.player.moveX = 1;
  g.debug.step(0.2);
  r.draw(g, 1 / 60);
  const walkMode = { mode: r.lastPlayerMode, frame: r.lastWalkFrame };
  // 타격
  const e = g.spawnMob('zombie', { x: g.player.x + 120, y: g.player.y });
  e.hp = 9000;
  e.maxHp = 9000;
  g.particles.length = 0;
  g.damageEnemy(e, 70, { critChance: 1, dir: 0 });
  const hit = { hitFlash: e.hitFlash, shards: g.particles.filter((x) => x.type === 'shard').length, crit: g.texts.filter((t) => t.crit).length };
  // 화면 흔들림
  g.cam.shake = 0; g.cam.shakeT = 0; g.cam.shakeAmp = 0; g.cam.shakeDur = 0;
  g.shake(18, 0.5);
  const s0 = g.cam.shake;
  g.updateShake(0.15);
  const s1 = g.cam.shake;
  // 보스 경고
  g.enemies.length = 0;
  g.effects.length = 0;
  g.spawnBoss('andariel');
  const alert = { life: g.bossAlert?.life, name: g.bossAlert?.name, rings: g.effects.filter((x) => x.type === 'shockRing').length };
  return { walkSheets: window.__ds.walkSheets, sheets, st, dust, frames, idle, idleMode, idleFrame, idleSheet, walkMode, hit, shake: { s0, s1 }, alert };
});
check('v2.1 걷기 시트 5종(1024×256)', liveWalk.walkSheets === 5 && liveWalk.sheets.every((x) => x.w === 1024 && x.hh === 256), JSON.stringify(liveWalk.sheets));
check('v2.1 이동 시 걷기·먼지·4프레임', liveWalk.st.moving === true && liveWalk.dust > 0 && JSON.stringify(liveWalk.frames) === '[0,1,2,3]', JSON.stringify({ dust: liveWalk.dust, frames: liveWalk.frames }));
check('v2.1 정지 시 전신 차렷 프레임 대기', liveWalk.idle.moving === false && liveWalk.idle.idleTime > 0 && liveWalk.idleMode === 'idle-walk' && liveWalk.idleFrame === 1 && !!liveWalk.idleSheet && liveWalk.idleSheet.h > 120, JSON.stringify({ mode: liveWalk.idleMode, frame: liveWalk.idleFrame, sheet: liveWalk.idleSheet, idle: liveWalk.idle, phase: liveWalk.idle.phase }));
check('v2.1 걷기 스프라이트 렌더', liveWalk.walkMode.mode === 'walk' && liveWalk.walkMode.frame >= 0, JSON.stringify(liveWalk.walkMode));
check('v2.1 피격 섬광·파편·크리티컬', liveWalk.hit.hitFlash > 0 && liveWalk.hit.shards >= 4 && liveWalk.hit.crit >= 1, JSON.stringify(liveWalk.hit));
check('v2.1 화면 흔들림 감쇠', liveWalk.shake.s0 > 15 && liveWalk.shake.s1 < liveWalk.shake.s0, JSON.stringify(liveWalk.shake));
check('v2.1 보스 경고 배너·충격파', liveWalk.alert.life === 1.8 && !!liveWalk.alert.name && liveWalk.alert.rings >= 2, JSON.stringify(liveWalk.alert));

// 라이브 스크린샷 — 걷기 · 타격 · 보스 경고
await page.evaluate(() => {
  window.__ds.ui.playHero('amazon', 'forest');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  for (let t = 0; t < 1.6; t += 1 / 60) { g.player.moveX = 0.85; g.player.moveY = 0.3; g.update(1 / 60); }
});
await page.keyboard.down('KeyD');
await sleep(330);
await shot('v21-forest-walk');
await page.keyboard.up('KeyD');
await page.evaluate(() => {
  window.__ds.ui.playHero('sorceress', 'hell');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  for (let t = 0; t < 1.6; t += 1 / 60) { g.player.moveX = 0.85; g.player.moveY = 0.3; g.update(1 / 60); }
});
await page.keyboard.down('KeyD');
await sleep(330);
await shot('v21-hell-walk');
await page.keyboard.up('KeyD');
await page.evaluate(() => {
  window.__ds.ui.playHero('barbarian', 'cow');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  for (let t = 0; t < 1.4; t += 1 / 60) { g.player.moveX = 0.85; g.player.moveY = 0.3; g.update(1 / 60); }
});
await page.keyboard.down('KeyD');
await sleep(330);
await shot('v21-cow-walk');
await page.keyboard.up('KeyD');
await page.evaluate(() => {
  window.__ds.ui.playHero('necromancer', 'hell');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.enemies.length = 0;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const e = g.spawnMob('zombie', { x: g.player.x + Math.cos(a) * (120 + (i % 3) * 40), y: g.player.y + Math.sin(a) * (120 + (i % 3) * 40) });
    e.hp = 8000;
    e.maxHp = 8000;
  }
  for (let t = 0; t < 1.4; t += 1 / 60) { g.player.moveX = 0.6; g.player.moveY = 0.2; g.update(1 / 60); }
  for (const e of g.enemies.slice(0, 6)) g.damageEnemy(e, 150, { critChance: 1, dir: Math.atan2(e.y - g.player.y, e.x - g.player.x) });
});
await page.keyboard.down('KeyD');
await sleep(40);
await shot('v21-hit-impact');
await page.keyboard.up('KeyD');
await page.evaluate(() => {
  window.__ds.ui.playHero('amazon', 'hell');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.enemies.length = 0;
  g.effects.length = 0;
  g.spawnBoss('andariel');
});
await sleep(340);
await shot('v21-boss-alert');
await sleep(1700);
await shot('v21-boss-fight');

// 라이브 정지 상태 — 걷다 멈췄을 때 다리가 사라지지 않고 전신 차렷 프레임으로 서는지
await page.evaluate(() => {
  window.__ds.ui.playHero('amazon', 'forest');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.enemies.length = 0;
  g.effects.length = 0;
  for (let t = 0; t < 1.2; t += 1 / 60) {
    g.player.moveX = 0.8;
    g.player.moveY = 0.25;
    g.update(1 / 60);
  }
  g.player.moveX = 0;
  g.player.moveY = 0;
  for (let t = 0; t < 0.7; t += 1 / 60) g.update(1 / 60);
});
await sleep(450);
const idleShot = await page.evaluate(() => {
  const r = window.__ds.renderer;
  const g = window.__ds.game;
  return { mode: r.lastPlayerMode, frame: r.lastWalkFrame, sheet: r.lastIdleSheet, moving: g.getSnapshot().player.moving };
});
await page.screenshot({ path: `${OUT}/live-idle-fullbody.png` });
console.log('SHOT', `${OUT}/live-idle-fullbody.png`, JSON.stringify(idleShot));
check('라이브 정지 스크린샷 — 전신 차렷 대기', idleShot.moving === false && idleShot.mode === 'idle-walk' && idleShot.frame === 1 && !!idleShot.sheet && idleShot.sheet.h > 120, JSON.stringify(idleShot));

// ---------- 난이도 3단계 (라이브) ----------
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(350);
const liveDiffUi = await page.evaluate(() => ({
  btns: [...document.querySelectorAll('#diff-btns .diff-btn')].map((el) => ({ id: el.dataset.diff, name: el.querySelector('b')?.textContent, sel: el.classList.contains('sel') })),
  homeShown: !document.querySelector('#screen-home').classList.contains('hidden'),
}));
check('라이브 난이도 버튼 3종·기본 쉬움', liveDiffUi.homeShown && liveDiffUi.btns.length === 3 && liveDiffUi.btns[0].sel && JSON.stringify(liveDiffUi.btns.map((b) => b.id)) === '["easy","normal","hard"]', JSON.stringify(liveDiffUi.btns));
await page.evaluate(() => document.querySelector('#diff-btns .diff-btn[data-diff="normal"]').click());
await sleep(250);
await page.screenshot({ path: `${OUT}/live-difficulty.png` });
console.log('SHOT', `${OUT}/live-difficulty.png`);
const liveDiffMul = await page.evaluate(() => {
  const g = window.__ds.game;
  const out = {};
  for (const id of ['easy', 'normal', 'hard']) {
    g.phase = 'menu';
    g.start('amazon', 'forest', id);
    g.debug.god();
    g.enemies.length = 0;
    const mob = g.spawnMob('fallen', { x: g.player.x + 180, y: g.player.y });
    g.bossIndex = 0;
    const boss = g.spawnBoss('andariel');
    out[id] = { mobHp: mob.hp, mobDmg: mob.dmg, bossHp: boss.hp, bossDmg: boss.dmg, interval: g.mobSpawnInterval(30) };
    g.enemies.length = 0;
    g.boss = null;
  }
  return out;
});
const lnear = (a, b, tol = 0.02) => Math.abs(a / b - 1) <= tol;
check('라이브 보통/어려움 체력·공격력 배율', lnear(liveDiffMul.normal.mobHp, liveDiffMul.easy.mobHp * 1.5) && lnear(liveDiffMul.normal.mobDmg, liveDiffMul.easy.mobDmg * 1.3) && lnear(liveDiffMul.hard.mobHp, liveDiffMul.easy.mobHp * 2.4) && lnear(liveDiffMul.hard.mobDmg, liveDiffMul.easy.mobDmg * 1.7) && lnear(liveDiffMul.hard.bossHp, liveDiffMul.easy.bossHp * 2.4), JSON.stringify(liveDiffMul));
check('라이브 난이도 스폰 밀도 배율', lnear(liveDiffMul.easy.interval / liveDiffMul.normal.interval, 1.25, 0.01) && lnear(liveDiffMul.easy.interval / liveDiffMul.hard.interval, 1.5, 0.01), JSON.stringify({ easy: liveDiffMul.easy.interval, normal: liveDiffMul.normal.interval, hard: liveDiffMul.hard.interval }));
const liveHudBadge = await page.evaluate(() => {
  window.__ds.ui.playHero('barbarian', 'cow', 'hard');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  return { text: document.querySelector('#hud-diff-badge')?.textContent, data: document.querySelector('#hud-diff-badge')?.dataset.diff, snapshot: g.getSnapshot().difficulty, visible: (() => { const b = document.querySelector('#hud-diff-badge')?.getBoundingClientRect(); return !!b && b.width > 10; })() };
});
check('라이브 HUD 난이도 배지(어려움)', liveHudBadge.text === '어려움' && liveHudBadge.data === 'hard' && liveHudBadge.snapshot === 'hard' && liveHudBadge.visible, JSON.stringify(liveHudBadge));
await sleep(350);
await page.screenshot({ path: `${OUT}/live-hud-difficulty.png` });
console.log('SHOT', `${OUT}/live-hud-difficulty.png`);

// ---------- 9. 레이아웃 ----------
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(400);
await layoutReport('390×844 홈');
await shot('layout-home-390');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(250);
await layoutReport('390×844 스테이지');
await page.evaluate(() => {
  window.__ds.ui.playHero('barbarian', 'cow');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.debug.step(4);
});
await sleep(600);
await layoutReport('390×844 플레이');
await shot('layout-play-390');

await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await sleep(600);
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(500);
await layoutReport('768×700 홈');
await shot('layout-home-768x700');
await page.evaluate(() => window.__ds.ui.show('stage'));
await sleep(300);
await layoutReport('768×700 스테이지');
await page.evaluate(() => {
  window.__ds.ui.playHero('paladin', 'forest');
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9;
  g.debug.step(5);
});
await sleep(700);
await layoutReport('768×700 플레이');
await shot('layout-play-768x700');

// ---------- 10. 콘솔 ----------
const errs = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]'));
const warns = logs.filter((l) => l.startsWith('[warning]'));
check('콘솔 에러 0건', errs.length === 0, errs.slice(0, 6).join(' | '));
if (warns.length) console.log('WARN', warns.slice(0, 8).join('\n'));

console.log('\n===== LIVE VERIFY v2.1 RESULTS =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await page.evaluate(() => window.__ds?.game && (window.__ds.game.phase = 'menu'));
await browser.close();
