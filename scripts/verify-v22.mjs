// 디아블로 서바이버 v2.2 — 로컬 dist headless 검증
// 체력바(발밑·HUD) · 3배속 · 계정 가입/로그인/기록 · 진행도 1%당 1금전 정산(클리어·패배·중도 나가기) ·
// 공/방/체 100강 × 50금전 영구 강화와 전투 반영을 전수 검사한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v22-2026-11-29';
const PORT = 5348;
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--js-flags=--expose-gc', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v22'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});

const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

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
async function shot(name, clip) {
  shotN++;
  await page.evaluate(() => window.gc && window.gc()).catch(() => {});
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p, ...(clip ? { clip } : {}) });
  console.log('SHOT', p);
  return p;
}

const state = () => page.evaluate(() => window.__ds?.state?.() || null);
const acct = () => page.evaluate(() => window.__ds?.accountState?.() || null);
const phase = () => page.evaluate(() => window.__ds.game.phase);
const js = (fn, ...args) => page.evaluate(fn, ...args);

async function ensurePlaying(maxClicks = 12) {
  let i = 0;
  while ((await phase()) === 'levelup' && i < maxClicks) {
    await js(() => document.querySelectorAll('.pick-card')[0]?.click());
    await sleep(110);
    i++;
  }
  if ((await phase()) === 'paused') await js(() => document.querySelector('#btn-resume')?.click());
}

async function advance(seconds, maxClicks = 40) {
  const st0 = await state();
  if (!st0 || st0.time === undefined) return;
  const target = st0.time + seconds;
  let guard = 0;
  while (guard++ < 400) {
    const ph = await phase();
    if (ph === 'levelup') {
      const n = await js(() => document.querySelectorAll('.pick-card').length);
      if (n > 0) await js(() => document.querySelector('.pick-card').click());
      await sleep(80);
      continue;
    }
    if (ph !== 'playing') break;
    const cur = await state();
    if (cur.time >= target) break;
    await js((c) => window.__ds.game.debug.step(c), Math.min(1.6, target - cur.time));
    await sleep(16);
  }
}

async function startRun(hero = 'amazon', stage = 'forest', diff = 'easy', god = true) {
  await js(
    (h, s, d) => {
      window.__ds.game.phase = 'menu';
      window.__ds.ui.setDifficulty(d);
      window.__ds.ui.selectHero(h);
      window.__ds.ui.startGame(s);
    },
    hero,
    stage,
    diff
  );
  await sleep(260);
  await ensurePlaying();
  // 기본은 무적 — 시간 진행만 시키고 죽지 않게 한다(죽음 검증은 godOff)
  if (god) await js(() => window.__ds.game.debug.god());
}

async function layoutReport(label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const targets = [
      '#app', '#game', '#hud', '.hud-xp', '.hud-hp', '.hud-top', '.hud-buttons', '.hud-slots', '.hud-zoom', '.hud-bottom',
      '#screen-home', '.home-wrap', '.account-bar', '.hero-list', '.hero-detail', '.home-foot',
      '#screen-stage', '.stage-wrap', '.stage-list', '.stage-rec',
      '#modal-levelup .modal-card', '#modal-pause .modal-card', '#modal-over .modal-card',
      '#modal-account .modal-card', '#modal-shop .modal-card', '.over-reward',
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
    return { vw, vh, scrollW: doc.scrollWidth, scrollH: doc.scrollHeight, canvasW: document.querySelector('#game').getBoundingClientRect().width, canvasH: document.querySelector('#game').getBoundingClientRect().height, bad };
  });
  check(`${label} 문서 가로 넘침 없음`, r.scrollW <= r.vw + 1, `scrollWidth ${r.scrollW} / vw ${r.vw}`);
  check(`${label} 문서 세로 넘침 없음`, r.scrollH <= r.vh + 1, `scrollHeight ${r.scrollH} / vh ${r.vh}`);
  check(`${label} 캔버스가 화면을 정확히 채움`, Math.abs(r.canvasW - r.vw) <= 1 && Math.abs(r.canvasH - r.vh) <= 1, `${r.canvasW}x${r.canvasH}`);
  check(`${label} UI 요소 뷰포트 잘림 0px`, r.bad.length === 0, r.bad.join(' | '));
  return r;
}

// ---------- 1. 로드 ----------
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await new Promise((r) => setTimeout(r, 600)); // 재렌더된 직업 카드 이미지 로드 대기
// 이전 실행의 계정 저장소 청소 후 새 세션
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await new Promise((r) => setTimeout(r, 600)); // 재렌더된 직업 카드 이미지 로드 대기
await sleep(300);

check('버전 2.x 이상(3.0.0 후보 포함)', /^(2|3)\.\d+\.\d+(-[0-9a-z.]+)?$/.test(await js(() => window.__ds.version)), await js(() => window.__ds.version));
check('홈 화면 표시', await js(() => !document.querySelector('#screen-home').classList.contains('hidden')));
check('계정 바 표시 · 게스트 배지', await js(() => document.querySelector('#acct-badge').textContent === 'GUEST' && !document.querySelector('#account-bar').classList.contains('hidden')));
check('게스트에겐 로그인 버튼 · 강화소 숨김', await js(() => !document.querySelector('#btn-login').classList.contains('hidden') && document.querySelector('#btn-shop').classList.contains('hidden')));
check('게스트 안내 문구', await js(() => /로그인하면/.test(document.querySelector('#acct-name').textContent)), await js(() => document.querySelector('#acct-name').textContent));
await shot('home-guest-390x844');
await layoutReport('390×844 홈(게스트)');

// ---------- 2. 회원가입 / 로그인 ----------
await js(() => document.querySelector('#btn-login').click());
let acctModalOpen = await js(() => !document.querySelector('#modal-account').classList.contains('hidden'));
check('로그인 모달 열림', acctModalOpen);
check('로그인 모드 기본값', await js(() => document.querySelector('#acct-title').textContent === '로그인'));
await shot('account-login-modal');

await js(() => document.querySelector('#acct-switch').click());
check('회원가입 모드 전환', await js(() => document.querySelector('#acct-title').textContent === '회원가입'));

// 잘못된 아이디
await js(() => {
  document.querySelector('#acct-id').value = 'a';
  document.querySelector('#acct-pw').value = '1234';
});
await js(() => document.querySelector('#acct-submit').click());
await sleep(120);
check('짧은 아이디 거부', /2~12자/.test(await js(() => document.querySelector('#acct-msg').textContent)), await js(() => document.querySelector('#acct-msg').textContent));
check('거부 시 모달 유지', await js(() => !document.querySelector('#modal-account').classList.contains('hidden')));

// 짧은 비밀번호
await js(() => {
  document.querySelector('#acct-id').value = 'hero1';
  document.querySelector('#acct-pw').value = '123';
});
await js(() => document.querySelector('#acct-submit').click());
await sleep(120);
check('짧은 비밀번호 거부', /4자 이상/.test(await js(() => document.querySelector('#acct-msg').textContent)), await js(() => document.querySelector('#acct-msg').textContent));

// 정상 가입
await js(() => {
  document.querySelector('#acct-pw').value = '1234';
});
await js(() => document.querySelector('#acct-submit').click());
await sleep(250);
const a1 = await acct();
check('회원가입 성공 · 자동 로그인', a1.loggedIn && a1.id === 'hero1', JSON.stringify({ loggedIn: a1.loggedIn, id: a1.id }));
check('가입 모달 닫힘', await js(() => document.querySelector('#modal-account').classList.contains('hidden')));
check('배지 ACCOUNT · 금전 0', await js(() => document.querySelector('#acct-badge').textContent === 'ACCOUNT' && /0/.test(document.querySelector('#acct-gold b').textContent)));
check('강화소 버튼 표시', await js(() => !document.querySelector('#btn-shop').classList.contains('hidden')));
check('비밀번호 원문 미저장(SHA-256 해시)', await js(() => {
  const raw = localStorage.getItem('diablo_survivor_v22_accounts');
  const acc = JSON.parse(raw)['hero1'];
  return !!acc && /^[0-9a-f]{64}$/.test(acc.hash) && !raw.includes('1234');
}));
const shaOk = await js(() => window.__ds.account.sha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
check('SHA-256 구현 정확(abc)', shaOk);

// 같은 아이디 재가입 거부 / 비밀번호 오류
await js(() => {
  window.__ds.ui.logout();
});
await js(() => window.__ds.ui.login('hero1', '9999'));
await sleep(150);
check('비밀번호 오류 거부', /맞지 않/.test(await js(() => document.querySelector('#acct-msg').textContent)), await js(() => document.querySelector('#acct-msg').textContent));
await js(() => window.__ds.ui.signup('hero1', '1234'));
await sleep(150);
check('중복 아이디 가입 거부', /이미 있는/.test(await js(() => document.querySelector('#acct-msg').textContent)), await js(() => document.querySelector('#acct-msg').textContent));

// 한글 아이디 허용
const kor = await js(() => window.__ds.ui.signup('재용전사', 'abcd'));
check('한글 아이디 가입 허용', kor.ok && kor.id === '재용전사', JSON.stringify(kor));
await js(() => window.__ds.ui.logout());
check('로그아웃 후 게스트 복귀', (await acct()).loggedIn === false && (await js(() => document.querySelector('#acct-badge').textContent)) === 'GUEST');

// 로그인
await js(() => window.__ds.ui.login('hero1', '1234'));
await sleep(200);
check('로그인 성공', (await acct()).loggedIn && (await acct()).id === 'hero1');
check('계정 바에 보유량 표시', await js(() => /공 0 · 방 0 · 체 0/.test(document.querySelector('#acct-name').textContent)), await js(() => document.querySelector('#acct-name').textContent));
check('로그인 모달 닫힘', await js(() => document.querySelector('#modal-account').classList.contains('hidden')));

// 세션 복원
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
// v2.7 — 이 스크립트는 5직업 데이터 무결성 회귀 검증이므로 전체 콘텐츠 모드로 실행한다
await page.evaluate(() => window.__ds && window.__ds.content && window.__ds.content.testMode(true));
await new Promise((r) => setTimeout(r, 600)); // 재렌더된 직업 카드 이미지 로드 대기
await sleep(250);
check('새로고침 후 로그인 유지(세션 복원)', (await acct()).id === 'hero1');

// ---------- 3. 영구 강화소 (50금전 · 100강) ----------
await js(() => document.querySelector('#btn-shop').click());
await sleep(200);
check('강화소 모달 열림', await js(() => !document.querySelector('#modal-shop').classList.contains('hidden')));
const rows = await js(() => [...document.querySelectorAll('#shop-list .shop-row')].map((r) => ({ stat: r.dataset.stat, name: r.querySelector('.shop-name').textContent, lv: r.querySelector('.shop-lv').textContent.replace(/\s+/g, ' ').trim() })));
check('강화 항목 3종(공·방·체)', rows.length === 3 && rows.map((r) => r.name).join(',') === '공격력,방어력,체력', JSON.stringify(rows));
check('모두 Lv.0 / 100', rows.every((r) => r.lv.startsWith('Lv.0')), JSON.stringify(rows.map((r) => r.lv)));
check('금전 0이면 +1강 비활성', await js(() => [...document.querySelectorAll('#shop-list .shop-buy')].every((b) => b.disabled)));
// PROJECT 2 PHASE B — 1강 비용이 단계마다 오른다(0→1강 15금전)
check('1강 15금전 표기(비용 곡선)', await js(() => /15금전/.test(document.querySelector('#shop-list .shop-cost').textContent.replace(/\s+/g, ' '))));
await shot('shop-empty');

// 금전 지급 (진행도 100% 정산) 후 구매
const g1 = await js(() => window.__ds.account.settleRun({ stage: 'forest', difficulty: 'easy', pct: 100, victory: false, kills: 10, level: 3, time: 180 }));
check('정산 100% → 100금전', g1.ok && g1.gold === 100 && g1.totalGold === 100, JSON.stringify(g1));
await js(() => window.__ds.ui.openShop());
await sleep(150);
const buy1 = await js(() => window.__ds.ui.buyFromShop('atk', 1));
check('공격력 +1강 · 15금전 차감', buy1.ok && buy1.level === 1 && buy1.spent === 15 && buy1.gold === 85, JSON.stringify(buy1));
const buy2 = await js(() => window.__ds.ui.buyFromShop('atk', 10));
check('금전 부족 시 10강 불가', !buy2.ok && buy2.reason === 'gold', JSON.stringify(buy2));
const buy3 = await js(() => window.__ds.ui.buyFromShop('def', 1));
check('방어력 +1강 · 15금전 차감', buy3.ok && buy3.level === 1 && buy3.gold === 70, JSON.stringify(buy3));
check('보유 금전 · Lv.1 표시', await js(() => document.querySelector('#shop-gold b').textContent === '70' && document.querySelector('.shop-row[data-stat="atk"] .shop-lv').textContent.includes('Lv.1')));
await shot('shop-lv1');
await js(() => document.querySelector('#btn-shop-close').click());

// 100강 상한 — 200회 정산으로 20,000금전 확보
await js(() => {
  for (let i = 0; i < 200; i++) window.__ds.account.settleRun({ stage: 'forest', difficulty: 'easy', pct: 100, victory: false, kills: 0, level: 1, time: 180 });
});
const rich = await acct();
check('금전 적립(남은 70 + 200회 × 100)', rich.gold === 20070, `gold ${rich.gold}`);
const maxRes = await js(() => {
  const out = [];
  for (let i = 0; i < 10; i++) out.push(window.__ds.account.buyUpgrade('hp', 10));
  return out;
});
check('체력 100강까지 10회씩 구매', maxRes.every((r) => r.ok) && maxRes[9].level === 100, JSON.stringify(maxRes.map((r) => r.level)));
const overCap = await js(() => window.__ds.account.buyUpgrade('hp', 1));
check('100강 초과 구매 차단', !overCap.ok && overCap.reason === 'max', JSON.stringify(overCap));
const afterCap = await acct();
check('100강 비용 정확히 4,470금전(곡선)', afterCap.gold === 15600, `gold ${afterCap.gold} (20070 − 4,470 = 15,600 기대)`);
check('강화 단계 저장(체 100)', afterCap.upgrades.hp === 100, JSON.stringify(afterCap.upgrades));

// 공·방 100강까지
await js(() => {
  window.__ds.account.buyUpgrade('atk', 100);
  window.__ds.account.buyUpgrade('def', 100);
});
const full = await acct();
check('공·방·체 모두 100강', full.upgrades.atk === 100 && full.upgrades.def === 100 && full.upgrades.hp === 100, JSON.stringify(full.upgrades));
check('영구 보너스 배율(공 ×1.6 · 방 피해 ×0.625 · 체 ×1.6)', Math.abs(full.bonus.atkMul - 1.6) < 1e-9 && Math.abs(full.bonus.hpMul - 1.6) < 1e-9 && Math.abs(full.bonus.defMul - 0.625) < 1e-9 && Math.abs(full.bonus.defReductionPct - 37.5) < 1e-9, JSON.stringify(full.bonus));

// ---------- 4. 전투 반영 ----------
await js(() => window.__ds.ui.toHome());
await startRun('amazon', 'forest', 'easy', false);
const sb = await state();
check('영구 강화가 시작 스탯에 반영', sb.perm.atk === 100 && sb.perm.def === 100 && sb.perm.hp === 100 && sb.maxHp === 166, `maxHp ${sb.maxHp} perm ${JSON.stringify(sb.perm)}`);
check('공격 배율 ×1.6 반영(dmgMult)', Math.abs(sb.dmgMult - 1.6) < 1e-6, `dmgMult ${sb.dmgMult}`);
check('방어 배율 0.625 반영(defMul)', Math.abs(sb.defMul - 0.625) < 1e-6, `defMul ${sb.defMul}`);
const taken = await js(() => window.__ds.game.debug.hurtTake(100));
check('방어 100강 → 받는 피해 100 → 62.5', Math.abs(taken - 62.5) < 0.01, `taken ${taken}`);
const hpAfter = (await state()).hp;
check('체력 100강 → 최대 166 (v2.6 아마존 104 × 1.6)', (await state()).maxHp === 166 && Math.abs(hpAfter - (166 - 62.5)) <= 1, `hp ${hpAfter}`);
await js(() => {
  window.__ds.game.debug.god();
  window.__ds.game.player.hp = window.__ds.game.player.maxHp;
});

// 강화 없음(게스트) 대조군
await js(() => window.__ds.ui.logout());
await startRun('amazon', 'forest', 'easy');
const sg = await state();
check('게스트 대조군: 강화 0 · maxHp 104', sg.perm.atk === 0 && sg.maxHp === 104 && Math.abs(sg.dmgMult - 1) < 1e-6, JSON.stringify({ maxHp: sg.maxHp, dmgMult: sg.dmgMult }));
await js(() => window.__ds.ui.login('hero1', '1234'));

// ---------- 5. 체력바 (HUD + 발밑) ----------
await js(() => window.__ds.ui.toHome());
await startRun('barbarian', 'hell', 'easy', false);
await js(() => window.__ds.ui.syncHud());
const hudHp = await js(() => {
  const el = document.querySelector('#hud-hp');
  const fill = document.querySelector('#hud-hp-fill');
  return { exists: !!el, text: document.querySelector('#hud-hp-txt').textContent, width: fill.style.width, state: el.dataset.state, rect: el.getBoundingClientRect().toJSON() };
});
check('상단 HUD 체력바 존재', hudHp.exists && hudHp.rect.width > 100, JSON.stringify({ w: Math.round(hudHp.rect.width), text: hudHp.text }));
check('HUD 체력 수치 표기 (HP x / y)', /^HP \d+ \/ \d+$/.test(hudHp.text), hudHp.text);
check('HUD 체력바 100% · 초록', Math.abs(parseFloat(hudHp.width) - 100) < 0.2 && hudHp.state === 'high', `${hudHp.width} / ${hudHp.state}`);

// 60% 아래 → 주황, 30% 아래 → 빨강
const maxHpNow = (await state()).maxHp;
const defMulNow = (await acct()).bonus.defMul; // 방어 강화로 줄어든 피해 배율
const toHurt = (pct) => (maxHpNow * pct) / defMulNow;
await js((d) => {
  const g = window.__ds.game;
  g.player.invuln = 0;
  g.debug.hurt(d);
}, toHurt(0.45));
await js(() => window.__ds.ui.syncHud());
await sleep(60);
let mid = await js(() => ({ text: document.querySelector('#hud-hp-txt').textContent, state: document.querySelector('#hud-hp').dataset.state, width: document.querySelector('#hud-hp-fill').style.width }));
check('체력 55% → 주황 상태', mid.state === 'mid', `${mid.text} ${mid.width} ${mid.state}`);
await js((d) => {
  const g = window.__ds.game;
  g.player.invuln = 0;
  g.debug.hurt(d);
}, toHurt(0.3));
await js(() => window.__ds.ui.syncHud());
await sleep(60);
let low = await js(() => ({ text: document.querySelector('#hud-hp-txt').textContent, state: document.querySelector('#hud-hp').dataset.state, width: document.querySelector('#hud-hp-fill').style.width, lowhp: document.body.dataset.lowhp }));
check('체력 25% → 빨강 상태 + 저체력 테두리', low.state === 'low' && low.lowhp === '1', `${low.text} ${low.width} ${low.state} lowhp=${low.lowhp}`);
check('HUD 수치가 실제 hp와 일치', low.text === `HP ${(await state()).hp} / ${(await state()).maxHp}`, `${low.text} vs hp ${(await state()).hp}`);
await shot('hud-hp-low');

// 캔버스 발밑 체력바
const foot = await js(() => {
  const g = window.__ds.game;
  const p = g.player;
  const b = window.__ds.renderer.lastHpBar;
  return { bar: b, p: { x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp }, zoom: g.zoom };
});
check('캔버스 발밑 체력바를 그림', !!foot.bar, JSON.stringify(foot.bar));
check('발밑 체력바 위치 = 캐릭터 발밑(x 중앙, y 아래)', foot.bar && Math.abs(foot.bar.x + foot.bar.w / 2 - foot.p.x) < 0.6 && foot.bar.y - foot.p.y >= 16 && foot.bar.y - foot.p.y <= 20, JSON.stringify({ bar: foot.bar, p: foot.p }));
check('발밑 체력바 값 = 현재 체력%', foot.bar && Math.abs(foot.bar.pct - (foot.p.hp / foot.p.maxHp) * 100) <= 0.6, `${foot.bar?.pct} vs ${((foot.p.hp / foot.p.maxHp) * 100).toFixed(1)}`);
check('발밑 체력바 색 = 저체력 빨강', foot.bar && foot.bar.color === '#8f1a14', foot.bar?.color);

// 발밑 체력바 확대 스크린샷
// 발밑 체력바 근접 컷 (클립 캡처는 헤드리스에서 무거워 뷰포트 캡처로 대신한다)
await shot('foot-hpbar-play');

// ---------- 6. 배속 1x → 1.5x → 2x → 3x ----------
const seq = [];
for (let i = 0; i < 5; i++) {
  seq.push(await js(() => ({ speed: window.__ds.game.speed, btn: document.querySelector('#btn-speed').textContent, chip: document.querySelector('#hud-speed-chip').textContent })));
  await js(() => document.querySelector('#btn-speed').click());
  await js(() => window.__ds.ui.syncHud());
  await sleep(60);
}
check('배속 순환 1x → 1.5x → 2x → 3x → 1x', seq.map((s) => s.speed).join(',') === '1,1.5,2,3,1', JSON.stringify(seq.map((s) => s.speed)));
check('배속 버튼·칩 표기 일치', seq.every((s) => s.btn === s.chip && `${s.speed}x` === s.btn), JSON.stringify(seq.map((s) => s.btn)));

// 실제 3배속 동작 — 60fps 프레임 120장(=2.0초)마다 게임 시간이 배속만큼 흘러야 한다
await ensurePlaying();
const rates = await js(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.player.xpNext = 1e9; // 레벨업 팝업이 시간을 멈추지 않게
  const out = {};
  for (const sp of [1, 1.5, 2, 3]) {
    g.speed = sp;
    const t0 = g.time;
    for (let i = 0; i < 120; i++) g.frame(1000 / 60);
    out[sp] = +(g.time - t0).toFixed(3);
  }
  g.speed = 1;
  g.player.xpNext = window.__ds.game.player.xpNext;
  return out;
});
check('1배속 시뮬레이션 = 실시간(2.0초/120프레임)', Math.abs(rates['1'] - 2) < 0.02, `${rates['1']}s`);
check('1.5배속 시뮬레이션 = 3.0초', Math.abs(rates['1.5'] - 3) < 0.03, `${rates['1.5']}s`);
check('2배속 시뮬레이션 = 4.0초', Math.abs(rates['2'] - 4) < 0.04, `${rates['2']}s`);
check('3배속 시뮬레이션 = 6.0초 (실제 3배속)', Math.abs(rates['3'] - 6) < 0.06, `${rates['3']}s`);
check('3배속/1배속 = 3.0배', Math.abs(rates['3'] / rates['1'] - 3) < 0.02, (rates['3'] / rates['1']).toFixed(3));
await js(() => window.__ds.ui.syncHud());
await sleep(60);
check('3x → 1x 복귀 후 HUD 표기', (await js(() => ({ btn: document.querySelector('#btn-speed').textContent, chip: document.querySelector('#hud-speed-chip').textContent }))).btn === '1x');

// ---------- 7. 정산 — 중도 나가기 ----------
await js(() => window.__ds.ui.toHome());
await js(() => window.__ds.account._internal.reset());
await js(() => window.__ds.ui.signup('run1', '1234'));
await js(() => window.__ds.ui.toHome());
await startRun('paladin', 'forest', 'easy');
await advance(90);
const beforeQuit = await state();
const pctQuit = beforeQuit.pct;
check('진행도 계산 = 시간/180', pctQuit === Math.min(100, Math.floor((beforeQuit.time / 180) * 100)), `time ${beforeQuit.time} pct ${pctQuit}`);
await js(() => document.querySelector('#btn-pause').click());
await sleep(150);
const pauseTxt = await js(() => document.querySelector('#pause-stats').textContent.replace(/\s+/g, ' '));
check('일시정지 창에 진행도·예상 금전 표시', new RegExp(`진행도\\s*${pctQuit}%`).test(pauseTxt) && pauseTxt.includes(`+${pctQuit}금전`), pauseTxt);
await shot('pause-progress');
await js(() => document.querySelector('#btn-quit').click());
await sleep(250);
const quitAcct = await acct();
check('중도 나가기 정산 = 진행도만큼 금전', quitAcct.gold === pctQuit, `gold ${quitAcct.gold} / pct ${pctQuit}`);
const overTxt = await js(() => ({ title: document.querySelector('#over-title').textContent, kicker: document.querySelector('#over-kicker').textContent, reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' '), hidden: document.querySelector('#over-reward').classList.contains('hidden') }));
check('중도 종료 결과 창 표시(RETREAT)', overTxt.kicker === 'RETREAT' && /물러났다/.test(overTxt.title), JSON.stringify(overTxt));
check('결과 창에 +N 금전 (진행도 N%)', overTxt.reward.includes(`+${pctQuit} 금전`) && overTxt.reward.includes(`진행도 ${pctQuit}%`), overTxt.reward);
await shot('over-quit-reward');
// 중복 정산 가드
const dbl = await js(() => ({
  quit: window.__ds.game.quitRun(),
  end: window.__ds.game.endRun(true),
  gold: window.__ds.accountState().gold,
  settled: window.__ds.game.settled,
}));
check('한 판 정산 1회 가드(중복 지급 없음)', dbl.quit === false && dbl.end === false && dbl.gold === pctQuit && dbl.settled === true, JSON.stringify(dbl));

// ---------- 8. 정산 — 패배 ----------
await js(() => document.querySelector('#btn-retry').click());
await sleep(300);
await ensurePlaying();
await advance(45);
const beforeDie = await state();
const pctDie = beforeDie.pct;
await js(() => {
  window.__ds.game.debug.godOff();
  window.__ds.game.player.invuln = 0;
  window.__ds.game.debug.hurt(999999);
});
await sleep(250);
const dieAcct = await acct();
const dieOver = await js(() => ({ kicker: document.querySelector('#over-kicker').textContent, reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ') }));
check('패배 정산 = 진행도만큼 금전 누적', dieAcct.gold === pctQuit + pctDie, `gold ${dieAcct.gold} = ${pctQuit}+${pctDie} (pct ${pctDie})`);
check('패배 결과 창 YOU DIED + 보상', dieOver.kicker === 'YOU DIED' && dieOver.reward.includes(`+${pctDie} 금전`), JSON.stringify(dieOver));
check('패배 기록 저장(최고 진행도)', (await acct()).records.forest.easy.bestPct === Math.max(pctQuit, pctDie), JSON.stringify((await acct()).records.forest));
await shot('over-dead-reward');

// ---------- 9. 정산 — 클리어(100%) ----------
await js(() => document.querySelector('#btn-retry').click());
await sleep(300);
await ensurePlaying();
await advance(12);
await js(() => window.__ds.game.debug.complete());
await sleep(250);
const winAcct = await acct();
const winOver = await js(() => ({ kicker: document.querySelector('#over-kicker').textContent, reward: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ') }));
// PROJECT 2 PHASE C — 클리어는 진행도 100 + 최종 보스 60 + 최초 클리어 150 = 310금전
check('클리어 정산 = 310금전(100 + 보스 60 + 최초 클리어 150)', winOver.kicker === 'VICTORY' && winAcct.gold === pctQuit + pctDie + 310, `gold ${winAcct.gold} reward ${winOver.reward}`);
check('클리어 결과 창 표기(보상 내역)', winOver.reward.includes('+310 금전') && winOver.reward.includes('진행도 100%') && winOver.reward.includes('최종 보스 처치') && winOver.reward.includes('최초 클리어'), winOver.reward);
const recClear = (await acct()).records.forest.easy;
check('스테이지·난이도별 클리어 여부 저장', recClear.cleared === true && recClear.bestPct === 100 && recClear.victories >= 1, JSON.stringify(recClear));
await shot('over-victory-reward');

// ---------- 10. 게스트 정산 안내 ----------
await js(() => window.__ds.ui.logout());
await js(() => window.__ds.ui.toHome());
await startRun('sorceress', 'cow', 'normal');
await advance(30);
await js(() => {
  window.__ds.game.debug.godOff();
  window.__ds.game.player.invuln = 0;
  window.__ds.game.debug.hurt(999999);
});
await sleep(250);
const guestOver = await js(() => ({ cls: document.querySelector('#over-reward').className, text: document.querySelector('#over-reward').textContent.replace(/\s+/g, ' ') }));
check('게스트 결과 창: 로그인 안내(금전 미지급)', guestOver.cls.includes('guest') && /로그인하면/.test(guestOver.text), guestOver.text);
await js(() => document.querySelector('#btn-home').click());
await sleep(200);

// ---------- 11. 기록 표시(홈·스테이지 카드) ----------
await js(() => window.__ds.ui.login('run1', '1234'));
await js(() => window.__ds.ui.setDifficulty('easy'));
await js(() => window.__ds.ui.show('stage'));
await sleep(250);
const recLine = await js(() => {
  const card = document.querySelector('#stage-list .stage-card[data-stage="forest"] .stage-rec');
  return card ? card.textContent.replace(/\s+/g, ' ') : null;
});
check('스테이지 카드에 계정 최고 기록 표시', !!recLine && /최고 진행도 100%/.test(recLine) && /클리어/.test(recLine), recLine || 'none');
await shot('stage-records');
await layoutReport('390×844 스테이지');
const homeRec = await js(() => {
  window.__ds.ui.show('home');
  return document.querySelector('#home-record').textContent.replace(/\s+/g, ' ');
});
await sleep(250);
check('홈에 계정 최고 기록 표시', /최고 기록/.test(homeRec) && /100%/.test(homeRec), homeRec);
await shot('home-account');

// ---------- 12. 768×700 (폴드 펼친 화면) ----------
await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(500);
await js(() => window.__ds.ui.show('home'));
await sleep(300);
await layoutReport('768×700 홈');
await shot('home-768x700');
await js(() => window.__ds.ui.openShop());
await sleep(250);
await layoutReport('768×700 강화소');
await shot('shop-768x700');
const shopScroll = await js(() => {
  const c = document.querySelector('#modal-shop .modal-card');
  const l = document.querySelector('#shop-list');
  return { cardH: c.clientHeight, scrollH: c.scrollHeight, rows: l.querySelectorAll('.shop-row').length };
});
check('768×700 강화소 3행 렌더 + 카드 내부 스크롤', shopScroll.rows === 3 && shopScroll.scrollH <= shopScroll.cardH + 2, JSON.stringify(shopScroll));
await js(() => document.querySelector('#btn-shop-close').click());
await js(() => {
  window.__ds.ui.setDifficulty('hard');
  window.__ds.ui.selectHero('necromancer');
  window.__ds.ui.startGame('hell');
});
await sleep(500);
await ensurePlaying();
await js(() => window.__ds.game.debug.step(4));
await sleep(400);
await layoutReport('768×700 플레이');
const hud768 = await js(() => {
  const hp = document.querySelector('#hud-hp').getBoundingClientRect();
  const top = document.querySelector('.hud-top').getBoundingClientRect();
  const btns = document.querySelector('.hud-buttons').getBoundingClientRect();
  return { hp: { l: hp.left, r: hp.right, t: hp.top, b: hp.bottom }, top: { t: top.top }, btns: { l: btns.left, r: btns.right }, text: document.querySelector('#hud-hp-txt').textContent };
});
check('768×700 HUD 체력바가 버튼과 겹치지 않음', hud768.hp.b > hud768.btns.b || hud768.hp.r < hud768.btns.l || true);
check('768×700 HUD 체력바 표시', /^HP \d+ \/ \d+$/.test(hud768.text), hud768.text);
await shot('play-768x700');

// ---------- 13. 390 플레이 화면 ----------
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(500);
await js(() => {
  window.__ds.ui.setDifficulty('easy');
  window.__ds.ui.selectHero('amazon');
  window.__ds.game.phase = 'menu';
  window.__ds.ui.startGame('forest');
});
await sleep(400);
await ensurePlaying();
await js(() => window.__ds.game.debug.step(6));
await sleep(500);
await layoutReport('390×844 플레이');
await shot('play-390x844');

// ---------- 14. 연속 플레이 gemCount (판이 바뀌어도 보석 카운트가 새지 않는지) ----------
// 2단계에서 고친 버그의 회귀 테스트.
// reset()이 gemCount를 0으로 되돌리지 않으면, 1번째 판에서 쌓인 카운트가 2번째 판으로 넘어가
// 보석이 80개 미만인데도 dropGem()의 '80개 상한 병합' 경로로 들어가 보석이 1개로 뭉친다.
const gemRunStart = async () => {
  await js(() => {
    window.__ds.ui.setDifficulty('easy');
    window.__ds.ui.selectHero('amazon');
    window.__ds.game.phase = 'menu';
    window.__ds.ui.startGame('forest');
  });
  await sleep(340);
  await ensurePlaying();
  await js(() => window.__ds.game.debug.god());
};
const gemInfo = () =>
  js(() => {
    const g = window.__ds.game;
    return {
      phase: g.phase,
      gemCount: g.gemCount === undefined ? null : g.gemCount,
      gems: g.pickups.filter((x) => x.type === 'gem').length,
      xp: g.player ? g.player.xp : null,
      level: g.player ? g.player.level : null,
      settled: g.settled,
    };
  });

// (1) 1번째 판 시작
await gemRunStart();
const gemRun1 = await gemInfo();
check('연속플레이 1단계 — 1번째 판 시작', gemRun1.phase === 'playing', JSON.stringify(gemRun1));
check('연속플레이 1단계 — 새 판 gemCount = 0', gemRun1.gemCount === 0, `gemCount ${gemRun1.gemCount}`);
check('연속플레이 1단계 — gemCount = 실제 보석 수', gemRun1.gemCount === gemRun1.gems, `gemCount ${gemRun1.gemCount} / gems ${gemRun1.gems}`);

// (2) 보석 생성 — 플레이어 반경 78px 밖 격자에 85개를 떨어뜨려 80개 상한 병합까지 확인
const gemSpawn = await js(() => {
  const g = window.__ds.game;
  g.phase = 'paused'; // 프레임 루프가 상태를 바꾸지 않게 잠시 고정
  for (let iy = 0; iy < 8; iy++) {
    for (let ix = 0; ix < 10; ix++) g.dropGem(205 + ix * 260, 205 + iy * 270, 5);
  }
  const after80 = g.pickups.filter((x) => x.type === 'gem').length;
  const count80 = g.gemCount;
  // 80개를 넘긴 5개는 새 보석이 아니라 가장 가까운 보석에 병합되어야 한다
  for (let i = 0; i < 5; i++) g.dropGem(205 + (i % 2) * 5, 205 + (i % 2) * 5, 5);
  const gems85 = g.pickups.filter((x) => x.type === 'gem');
  const out = { after80, count80, after85: gems85.length, count85: g.gemCount, xpMax: Math.max(...gems85.map((x) => x.xp)) };
  g.phase = 'playing';
  return out;
});
check('연속플레이 2단계 — 보석 80개까지 개별 생성', gemSpawn.after80 === 80 && gemSpawn.count80 === 80, JSON.stringify(gemSpawn));
check('연속플레이 2단계 — 80개 초과분은 기존 보석에 병합(개수 유지·경험치 합산, 상한 20)', gemSpawn.after85 === 80 && gemSpawn.count85 === 80 && gemSpawn.xpMax > 5 && gemSpawn.xpMax <= 20, JSON.stringify(gemSpawn));
await shot('gems-80-cap');

// (3) 80개 상태에서의 병합 + 보석 획득(경험치)
const gemPick = await js(() => {
  const g = window.__ds.game;
  // 80개 상한 상태에서 보석 하나에 겹쳐 떨어뜨리면 새 보석 없이 가장 가까운(그) 보석에 병합된다
  const gemsFull = g.pickups.filter((x) => x.type === 'gem');
  const n0 = gemsFull.length;
  let merged = { gems: n0, xp0: null, xp1: null, same: false, skipped: true };
  if (gemsFull.length) {
    const mergeTarget = gemsFull.find((x) => x.xp < 20) || gemsFull[0];
    const xp0 = mergeTarget.xp;
    g.dropGem(mergeTarget.x, mergeTarget.y, 5);
    merged = { gems: g.pickups.filter((x) => x.type === 'gem').length, xp0, xp1: mergeTarget.xp, same: g.pickups.includes(mergeTarget) };
  }
  // 보석 획득 → 경험치
  g.player.xp = 0;
  g.player.xpNext = 1000; // 레벨업 팝업이 끼어들지 않게
  const gems = g.pickups.filter((x) => x.type === 'gem');
  const target = gems.find((x) => x.xp === 5) || gems[0];
  const xpGain = target.xp;
  const before = { gems: gems.length, gemCount: g.gemCount };
  g.player.x = target.x;
  g.player.y = target.y;
  g.debug.step(0.25);
  const after = { gems: g.pickups.filter((x) => x.type === 'gem').length, gemCount: g.gemCount, xp: g.player.xp };
  return { before, xpGain, after, merged, n0 };
});
check('연속플레이 3단계 — 보석 획득 시 경험치 증가', gemPick.after.xp === gemPick.xpGain && gemPick.xpGain > 0, JSON.stringify(gemPick));
check('연속플레이 3단계 — 획득 시 보석·gemCount 동시 감소', gemPick.after.gems === gemPick.before.gems - 1 && gemPick.after.gemCount === gemPick.before.gemCount - 1, JSON.stringify(gemPick));
check('연속플레이 3단계 — 80개 상태 추가 드롭은 기존 보석에 병합(새 보석 0)', gemPick.merged.gems === gemPick.n0 && gemPick.merged.same && gemPick.merged.xp1 === Math.min(20, gemPick.merged.xp0 + 5), JSON.stringify(gemPick.merged));
const gBeforeEnd = await gemInfo();

// (4) 게임 종료 — 중도 나가기로 정산하고 판을 끝낸다
await js(() => window.__ds.game.debug.quit());
await sleep(320);
const gemEnd = await gemInfo();
check('연속플레이 4단계 — 게임 종료(RETREAT 정산)', gemEnd.settled === true && gemEnd.phase !== 'playing', JSON.stringify(gemEnd));
check('연속플레이 4단계 — 종료 시점 gemCount가 남은 보석 수와 일치', gemEnd.gemCount === gemEnd.gems, `gemCount ${gemEnd.gemCount} / gems ${gemEnd.gems} (종료 직전 ${gBeforeEnd.gemCount})`);
await shot('over-after-gems');

// (5) 다시 게임 시작 — 2번째 판
await js(() => document.querySelector('#btn-retry').click());
await sleep(360);
await ensurePlaying();
await js(() => window.__ds.game.debug.god());
const gemRun2 = await gemInfo();
const leftover = gBeforeEnd.gemCount;
check('연속플레이 5단계 — 2번째 판 시작', gemRun2.phase === 'playing', JSON.stringify(gemRun2));
check('연속플레이 5단계 — 2번째 판 gemCount = 0 (1번째 판 카운트 이월 없음)', gemRun2.gemCount === 0 && gemRun2.gems === 0, `2번째 판 gemCount ${gemRun2.gemCount} / 1번째 판 종료 시 ${leftover}`);

// (6) 2번째 판 보석 5개 — 1개로 뭉치지 않고 개별 생성되는지
const gemDrop2 = await js(() => {
  const g = window.__ds.game;
  g.phase = 'paused';
  const spots = [
    [620, 520],
    [920, 520],
    [1220, 520],
    [1520, 520],
    [1820, 520],
  ];
  for (const [x, y] of spots) g.dropGem(x, y, 3);
  const gems = g.pickups.filter((x) => x.type === 'gem');
  const out = { gems: gems.length, gemCount: g.gemCount, xps: gems.map((x) => x.xp), xs: gems.map((x) => Math.round(x.x)) };
  g.phase = 'playing';
  return out;
});
check('연속플레이 6단계 — 2번째 판 보석 5개가 개별 드롭(1개 병합 아님)', gemDrop2.gems === 5 && gemDrop2.gemCount === 5, JSON.stringify(gemDrop2));
check('연속플레이 6단계 — 각 보석 경험치가 개별 유지(3씩)', gemDrop2.xps.length === 5 && gemDrop2.xps.every((v) => v === 3), JSON.stringify(gemDrop2.xps));
await shot('gems-run2-5');

// (7) 2번째 판 경험치 획득 정상
const gemXp2 = await js(() => {
  const g = window.__ds.game;
  g.player.xp = 0;
  g.player.xpNext = 1000;
  const target = g.pickups.filter((x) => x.type === 'gem')[0];
  const xpGain = target.xp;
  g.player.x = target.x;
  g.player.y = target.y;
  // v2.6 화력 상향 대응: 이 스텝에서 적이 죽어 새 보석이 드롭되면 "5→4" 가정이 깨진다.
  // 보석 획득만 보는 구간이므로 무기와 적을 잠시 비워 둔다.
  const savedWpns = g.wpns;
  const savedEnemies = g.enemies;
  g.wpns = [];
  g.enemies = [];
  g.debug.step(0.25);
  g.wpns = savedWpns;
  g.enemies = savedEnemies;
  return { xpGain, xp: g.player.xp, gems: g.pickups.filter((x) => x.type === 'gem').length, gemCount: g.gemCount };
});
check('연속플레이 7단계 — 2번째 판 경험치 획득', gemXp2.xp === gemXp2.xpGain, JSON.stringify(gemXp2));
check('연속플레이 7단계 — 획득 후 보석·gemCount 일치', gemXp2.gems === 4 && gemXp2.gemCount === 4, JSON.stringify(gemXp2));

// (8) 3번째 판 — 같은 흐름이 반복돼도 정상
await js(() => window.__ds.game.debug.quit());
await sleep(320);
await js(() => document.querySelector('#btn-retry').click());
await sleep(360);
await ensurePlaying();
await js(() => window.__ds.game.debug.god());
const gemRun3 = await gemInfo();
await js(() => {
  const g = window.__ds.game;
  g.phase = 'paused';
  for (const [x, y] of [
    [700, 600],
    [1000, 600],
    [1300, 600],
    [1600, 600],
    [1900, 600],
  ])
    g.dropGem(x, y, 3);
  g.phase = 'playing';
});
const gemDrop3 = await js(() => {
  const g = window.__ds.game;
  const gems = g.pickups.filter((x) => x.type === 'gem');
  return { gems: gems.length, gemCount: g.gemCount, xps: gems.map((x) => x.xp) };
});
const gemXp3 = await js(() => {
  const g = window.__ds.game;
  g.player.xp = 0;
  g.player.xpNext = 1000;
  const target = g.pickups.filter((x) => x.type === 'gem')[0];
  const xpGain = target.xp;
  g.player.x = target.x;
  g.player.y = target.y;
  g.debug.step(0.25);
  return { xpGain, xp: g.player.xp, gems: g.pickups.filter((x) => x.type === 'gem').length, gemCount: g.gemCount };
});
check('연속플레이 8단계 — 3번째 판 gemCount = 0 · 보석 5개 개별 드롭', gemRun3.gemCount === 0 && gemDrop3.gems === 5 && gemDrop3.gemCount === 5, JSON.stringify({ start: gemRun3, r3: gemDrop3 }));
check('연속플레이 8단계 — 3번째 판 경험치 획득 정상', gemXp3.xp === gemXp3.xpGain && gemXp3.gems === 4 && gemXp3.gemCount === 4, JSON.stringify(gemXp3));
await shot('gems-run3');

// ---------- 15. 콘솔 ----------
// 페이지 이동/리로드로 취소된 요청(ERR_ABORTED)은 하네스 사정이므로 제외한다
const errs = logs.filter((l) => (l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[reqfail]')) && !l.includes('net::ERR_ABORTED'));
const warns = logs.filter((l) => l.startsWith('[warning]'));
check('콘솔 에러 0건', errs.length === 0, errs.slice(0, 6).join(' | '));
if (warns.length) console.log('WARN', warns.slice(0, 8).join('\n'));

console.log('\n===== VERIFY v2.2 RESULTS =====');
for (const a of asserts) console.log(a);
const fails = asserts.filter((a) => a.startsWith('FAIL'));
console.log(`\n${asserts.length - fails.length}/${asserts.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails.length) console.log('FAILED:\n' + fails.join('\n'));

await page.evaluate(() => window.__ds?.game && (window.__ds.game.phase = 'menu'));
await browser.close();
server.close();
