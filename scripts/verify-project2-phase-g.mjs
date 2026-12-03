// DARK SURVIVORS — PROJECT 2 PHASE G 검증 (시스템 UI · 사용 편의성 · 다중 해상도)
//
// 확인하는 것
//   A. 홈 연결 — 전적/저장/안내 링크 · 첫 사용 안내 강조 · 안내 모달 5단계
//   B. 영구 강화 — 강화 전후 효과 · 상한 안내 · 구매 피드백 · 금전 부족 안내
//   C. 도전과제 — 20종 · 진행도/요약 · 필터 · 수령 피드백
//   D. 무기 도감 — 42칸 · 해금 여부 · 상세(해금 조건/시너지)
//   E. 전적 — 3전장×3난이도 기록 · 최초 클리어 배지 · 스테이지 카드 난이도 칩
//   F. 결과 화면 — 보상 항목 분해 + 계산식 + 금화/처치 + 다음 목표
//   G. 저장/복구 — 상태 표시 · 내보내기 · 게임 스타일 확인 모달 가져오기
//   H. 다중 해상도 5종 — 가로 넘침/버튼 잘림/텍스트 겹침/내부 잘림 전수 검사
//
// 사용: node scripts/verify-project2-phase-g.mjs  (VITE_DS_DEBUG=1 빌드의 dist 기준)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/reports/diablo-survivor-project2-phase-g';
const PORT = 5395;
const DOWNLOAD_DIR = '/workspace/reports/diablo-survivor-project2-phase-g/download';
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--js-flags=--expose-gc', '--disable-gpu', '--user-data-dir=/workspace/.tmp/chrome-profile-ds-g-' + process.pid],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
let page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

const logs = [];
const asserts = [];
let pass = 0;
let fail = 0;
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('dialog', (d) => {
  logs.push('[dialog] 기본 다이얼로그가 떴다: ' + d.type() + ' — ' + (d.message() || '').slice(0, 60));
  d.dismiss().catch(() => {});
});

function check(name, cond, detail = '') {
  const ok = !!cond;
  if (ok) pass += 1;
  else fail += 1;
  asserts.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  return ok;
}
const js = (fn, ...args) => page.evaluate(fn, ...args);

let shotN = 0;
async function shot(name) {
  shotN += 1;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  try {
    await page.screenshot({ path: p, optimizeForSpeed: true });
    console.log('SHOT', p);
  } catch (e) {
    console.log('SHOT-FAIL', p, String(e && e.message).slice(0, 80));
  }
  return p;
}

const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD_DIR, eventsEnabled: true });

// ---------- 부트 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(250);

console.log('\n===== A. 홈 연결 · 안내 =====');
check('A1 게임 부트 · 로딩 완료', await js(() => document.body.dataset.ready === '1'));
const links = await js(() => ({
  records: !!document.querySelector('#btn-records'),
  storage: !!document.querySelector('#btn-storage'),
  guide: !!document.querySelector('#btn-guide'),
  pulse: document.querySelector('#btn-guide').classList.contains('new'),
  inFoot: !!document.querySelector('.home-foot #btn-records'),
}));
check('A2 홈에 전적·저장·안내 링크가 있다', links.records && links.storage && links.guide && links.inFoot, JSON.stringify(links));
check('A3 첫 사용에는 “안내”를 강조한다', links.pulse);
check('A4 안내 전 첫 상태(guideSeen=false)', (await js(() => window.__ds.ui.guide().seen)) === false);

await js(() => document.querySelector('#btn-guide').click());
await sleep(180);
const g1 = await js(() => ({
  open: !document.querySelector('#modal-guide').classList.contains('hidden'),
  steps: document.querySelectorAll('#guide-dots .guide-dot').length,
  step: window.__ds.ui.guide().step,
  text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' ').slice(0, 40),
  prevDisabled: document.querySelector('#guide-prev').disabled,
  next: document.querySelector('#guide-next').textContent,
}));
check('A5 안내 모달이 열리고 5단계가 있다', g1.open && g1.steps === 5 && g1.step === 0, JSON.stringify({ steps: g1.steps, step: g1.step }));
check('A6 첫 단계는 이동 안내 · 이전 비활성 · 다음 버튼', /이동/.test(g1.text) && g1.prevDisabled && g1.next === '다음', `${g1.text} / ${g1.next}`);
await shot('guide-step1');
await js(() => document.querySelector('#guide-next').click());
await sleep(120);
const g2 = await js(() => ({ step: window.__ds.ui.guide().step, text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' ') }));
check('A7 다음 → 2단계(레벨업·카드)', g2.step === 1 && /카드 3장/.test(g2.text), g2.text.slice(0, 50));
await js(() => document.querySelector('.guide-dot[data-step="2"]').click());
await sleep(120);
const g3 = await js(() => ({ step: window.__ds.ui.guide().step, text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' ') }));
check('A8 초월 단계로 바로 이동', g3.step === 2 && /Lv\.5/.test(g3.text) && /패시브/.test(g3.text), g3.text.slice(0, 60));
await shot('guide-step3-evolve');
await js(() => document.querySelector('.guide-dot[data-step="4"]').click());
await sleep(100);
const g4 = await js(() => ({ text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' '), next: document.querySelector('#guide-next').textContent, never: !document.querySelector('#guide-never').classList.contains('hidden') }));
check('A9 영구 강화·저장 단계 · 마지막은 “알겠다” · 다시 보지 않기', /영구 강화소/.test(g4.text) && g4.next === '알겠다' && g4.never, `${g4.next}`);
await js(() => document.querySelector('#guide-next').click());
await sleep(150);
check('A10 안내를 닫으면 본 것으로 기록', (await js(() => window.__ds.ui.guide().seen)) === true && (await js(() => document.querySelector('#modal-guide').classList.contains('hidden'))));
check('A11 다시 보면 강조가 사라진다', (await js(() => !document.querySelector('#btn-guide').classList.contains('new'))));

await js(() => document.querySelector('#home-steps').click());
await sleep(150);
check('A12 홈 단계 카드를 눌러도 안내가 열린다', await js(() => !document.querySelector('#modal-guide').classList.contains('hidden')));
await js(() => document.querySelector('#guide-close').click());
await sleep(120);

// ---------- 계정 준비 ----------
await js(() => window.__ds.ui.signup('gtest', '1234'));
await sleep(200);
await js(() =>
  window.__ds.account.settleRun({
    runId: 'g-r1',
    stage: 'forest',
    difficulty: 'easy',
    pct: 100,
    victory: true,
    kills: 812,
    level: 27,
    time: 198,
    hero: 'amazon',
    perm: { atk: 0, def: 0, hp: 0 },
    weapons: [
      { id: 'multiShot', lv: 5, evo: true },
      { id: 'piercer', lv: 3 },
    ],
    passives: { projectiles: 1, attackPower: 1 },
    bosses: ['andariel', 'duriel', 'diablo'],
  })
);
await js(() =>
  window.__ds.account.settleRun({
    runId: 'g-r2',
    stage: 'forest',
    difficulty: 'normal',
    pct: 74,
    victory: false,
    kills: 401,
    level: 18,
    time: 132,
    hero: 'amazon',
    weapons: [{ id: 'multiShot', lv: 4 }],
    passives: { projectiles: 1 },
    bosses: [],
  })
);
await js(() => {
  window.__ds.ui.accountUi();
  window.__ds.ui.setDifficulty('easy');
});
await sleep(200);

console.log('\n===== B. 영구 강화소 =====');
await js(() => document.querySelector('#btn-shop').click());
await sleep(220);
const shop = await js(() => ({
  open: !document.querySelector('#modal-shop').classList.contains('hidden'),
  rows: [...document.querySelectorAll('#shop-list .shop-row')].map((r) => ({
    stat: r.dataset.stat,
    lv: r.querySelector('.shop-lv').textContent.replace(/\s +/g, ' ').trim(),
    delta: (r.querySelector('.shop-delta')?.textContent || '').replace(/\s+/g, ' ').trim(),
    cost: r.querySelector('.shop-cost').textContent.replace(/\s+/g, ' ').trim(),
    eff: r.querySelector('.shop-eff').textContent.replace(/\s+/g, ' ').trim(),
    maxed: r.classList.contains('maxed'),
  })),
  cap: (document.querySelector('.shop-cap-note')?.textContent || '').replace(/\s+/g, ' ').trim(),
  gold: document.querySelector('#shop-gold b').textContent,
}));
check('B1 강화소 열림 · 3항목', shop.open && shop.rows.length === 3, `${shop.rows.length}행`);
// PROJECT 4 PHASE B — 방어력 0강의 "현재 −0.0%" 오표기를 "0%"로 고쳤다(수치·공식 불변, 표시만).
//   부호가 없는 0% 도 허용하되, 값이 0.0%·1.0% 인 계약은 그대로 검사한다.
check('B2 강화 전후 효과 표시(현재 → +1강)', shop.rows.every((r) => /현재 (?:[+\-−]0\.0%|0%)/.test(r.delta) && /\+1강 (?:[+\-−]1\.0%|1\.0%)/.test(r.delta)), shop.rows.map((r) => r.delta).join(' | '));
check('B3 +10강 후 효과도 함께', shop.rows.every((r) => /\+10강/.test(r.delta)), shop.rows[0].delta);
check('B4 상한 안내(상한까지 100강)', shop.rows.every((r) => /상한까지 100강/.test(r.delta)) && /100강/.test(shop.cap), shop.cap);
check('B5 항목별 다음 1강 비용 유지(15금전)', shop.rows.every((r) => /15금전/.test(r.cost)), shop.rows.map((r) => r.cost).join(' | '));
await shot('shop-delta-390');

// 상한(100강) 검사를 위해 금전을 모은다 — 검증용 계정에 승리 정산을 반복
await js(() => {
  const A = window.__ds.account;
  for (let i = 0; i < 18; i++) {
    A.settleRun({
      runId: 'gfund' + i,
      stage: 'hell',
      difficulty: 'hard',
      pct: 100,
      victory: true,
      kills: 600,
      level: 22,
      time: 200,
      hero: 'sorceress',
      weapons: [{ id: 'frozenOrb', lv: 5, evo: true }],
      passives: { attackPower: 1 },
      bosses: ['mephisto', 'baal'],
    });
  }
  window.__ds.ui.accountUi();
});
await sleep(200);
const funded = await js(() => window.__ds.accountState().gold);
check('B6 상한 검사용 자금 확보', funded > 5000, `${funded}금전`);

// 상한 — 체력을 100강까지 올려 표시 확인
await js(() => {
  const A = window.__ds.account;
  for (let i = 0; i < 10; i++) A.buyUpgrade('hp', 10);
  window.__ds.ui.renderShop();
});
await sleep(180);
const maxed = await js(() => {
  const row = document.querySelector('#shop-list .shop-row[data-stat="hp"]');
  return {
    lv: row.querySelector('.shop-lv').textContent.replace(/\s+/g, ' ').trim(),
    maxed: row.classList.contains('maxed'),
    delta: row.querySelector('.shop-delta').textContent.replace(/\s+/g, ' ').trim(),
    cost: row.querySelector('.shop-cost').textContent.trim(),
    buysDisabled: [...row.querySelectorAll('.shop-buy')].every((b) => b.disabled),
    track: row.querySelector('.shop-fill').style.width,
  };
});
check('B7 100강 상한 표시(MAX · 상한 도달 · 구매 비활성)', maxed.lv.includes('Lv.100') && maxed.maxed && /상한 도달/.test(maxed.delta) && maxed.cost === 'MAX' && maxed.buysDisabled && maxed.track === '100%', JSON.stringify(maxed));
await shot('shop-max-cap');

// 구매 피드백 — 공격력 +1강
const beforeGold = await js(() => window.__ds.accountState().gold);
await js(() => document.querySelector('#shop-list .shop-row[data-stat="atk"] .shop-buy[data-n="1"]').click());
await sleep(220);
const bought = await js(() => ({
  gold: window.__ds.accountState().gold,
  lv: window.__ds.accountState().upgrades.atk,
  fb: (document.querySelector('#shop-feedback')?.textContent || '').replace(/\s+/g, ' ').trim(),
  hidden: document.querySelector('#shop-feedback').classList.contains('hidden'),
  delta: (document.querySelector('.shop-row[data-stat="atk"] .shop-delta')?.textContent || '').replace(/\s+/g, ' ').trim(),
  sub: document.querySelector('#shop-sub').textContent.replace(/\s+/g, ' ').trim(),
}));
check('B8 구매 피드백 표시(이번 방문 합계·남은 금전)', !bought.hidden && /공격력 \+1강/.test(bought.fb) && /남은/.test(bought.fb), bought.fb);
check('B9 구매 후 효과가 갱신된다(현재 +1.0% → +1강 +2.0%)', /현재 \+1\.0%/.test(bought.delta) && /\+1강 \+2\.0%/.test(bought.delta), bought.delta);
check('B10 구매해도 곡선 안내(shop-sub)가 유지된다', /100강/.test(bought.sub) && /13,410/.test(bought.sub), bought.sub.slice(0, 40));
check('B11 금전이 실제로 차감된다', bought.gold === beforeGold - 15, `${beforeGold} → ${bought.gold}`);

// 금전 부족 — 남은 금전을 모두 써서 “부족” 안내를 확인한다
await js(() => {
  const A = window.__ds.account;
  for (let i = 0; i < 200; i++) if (!A.buyUpgrade('atk', 10).ok) break;
  for (let i = 0; i < 200; i++) if (!A.buyUpgrade('atk', 1).ok) break;
  for (let i = 0; i < 200; i++) if (!A.buyUpgrade('def', 1).ok) break;
  for (let i = 0; i < 200; i++) if (!A.buyUpgrade('hp', 1).ok) break;
  window.__ds.ui.accountUi();
  window.__ds.ui.renderShop();
});
await sleep(200);
const poor = await js(() => {
  const row = document.querySelector('#shop-list .shop-row[data-stat="def"]');
  const btn = row.querySelector('.shop-buy[data-n="10"]');
  const res = window.__ds.ui.buyFromShop('def', 10);
  return {
    gold: window.__ds.accountState().gold,
    disabled: btn.disabled,
    lack: (row.querySelector('.shop-lack')?.textContent || '').replace(/\s+/g, ' ').trim(),
    ok: res.ok,
    msg: res.msg,
    fb: (document.querySelector('#shop-feedback')?.textContent || '').replace(/\s+/g, ' ').trim(),
    cls: document.querySelector('#shop-feedback').className,
  };
});
check('B12 금전 부족이면 구매 비활성 + 부족 금액 표시', poor.disabled && /부족/.test(poor.lack), `${poor.lack} / gold ${poor.gold}`);
check('B13 실패 피드백이 사유와 함께 보인다', !poor.ok && /부족/.test(poor.msg) && poor.cls.includes('err'), `${poor.msg} / ${poor.fb.slice(0, 50)}`);
await shot('shop-poor');
await js(() => document.querySelector('#btn-shop-close').click());
await sleep(120);

console.log('\n===== C. 도전과제 =====');
await js(() => document.querySelector('#btn-challenges').click());
await sleep(220);
const ch = await js(() => ({
  rows: document.querySelectorAll('#ch-list .ch-row').length,
  tabs: [...document.querySelectorAll('#ch-tabs .ch-tab')].map((t) => t.textContent.trim()),
  summary: (document.querySelector('#ch-progress')?.textContent || '').replace(/\s+/g, ' ').trim(),
  bars: [...document.querySelectorAll('#ch-list .ch-bar')].length,
  claim: document.querySelectorAll('#ch-list .ch-claim').length,
  states: [...document.querySelectorAll('#ch-list .ch-state')].map((e) => e.textContent.trim()),
  progress: [...document.querySelectorAll('#ch-list .ch-row')].map((r) => ({
    id: r.dataset.ch,
    prog: (r.querySelector('.ch-prog')?.textContent || '').trim(),
    bar: r.querySelector('.ch-bar i') ? r.querySelector('.ch-bar i').style.width : '',
  })),
}));
check('C1 도전과제 20행 · 전체 탭 기본', ch.rows === 20 && ch.tabs[0].startsWith('전체'), `${ch.rows}행 / ${ch.tabs.join(',')}`);
check('C2 진행도 요약(달성·수령·대기)', /달성 \d+/.test(ch.summary) && /대기 \d+/.test(ch.summary), ch.summary);
check('C3 진행도 막대가 있는 항목이 있다', ch.bars > 0, `${ch.bars}개`);
const kill500Row = await js(() => {
  const r = document.querySelector('#ch-list .ch-row[data-ch="kill500"]');
  return r ? { done: r.classList.contains('done'), bar: r.querySelector('.ch-bar i')?.style.width || '', prog: (r.querySelector('.ch-prog')?.textContent || '').trim() } : null;
});
check('C4 500처치(812)는 달성으로 표시', !!kill500Row && kill500Row.done && kill500Row.bar === '100%', JSON.stringify(kill500Row));
const kill1000 = ch.progress.find((p) => p.id === 'kill1000');
check('C5 1,000처치 진행도 812/1,000 · 막대 81%', !!kill1000 && /812 \/ 1,000/.test(kill1000.prog) && kill1000.bar === '81%', kill1000 ? `${kill1000.prog} ${kill1000.bar}` : 'none');
await shot('challenges-progress');

await js(() => document.querySelector('#ch-tabs .ch-tab[data-filter="claim"]').click());
await sleep(140);
const claimOnly = await js(() => ({
  rows: document.querySelectorAll('#ch-list .ch-row').length,
  allDone: [...document.querySelectorAll('#ch-list .ch-row')].every((r) => r.classList.contains('done') && !r.classList.contains('claimed')),
  tab: document.querySelector('#ch-tabs .ch-tab.sel').textContent.trim(),
}));
check('C6 수령 가능 필터 — 달성·미수령만', claimOnly.rows > 0 && claimOnly.allDone && claimOnly.tab.startsWith('수령 가능'), `${claimOnly.rows}행 / ${claimOnly.tab}`);
await shot('challenges-filter-claim');

const gBefore = await js(() => window.__ds.accountState().gold);
await js(() => document.querySelector('#ch-list .ch-claim').click());
await sleep(200);
const claimed = await js(() => ({
  gold: window.__ds.accountState().gold,
  fb: (document.querySelector('#ch-feedback')?.textContent || '').replace(/\s+/g, ' ').trim(),
  hidden: document.querySelector('#ch-feedback').classList.contains('hidden'),
  stateText: [...document.querySelectorAll('#ch-list .ch-state')].map((e) => e.textContent.trim()),
}));
check('C7 수령하면 금전이 들어오고 피드백이 뜬다', claimed.gold > gBefore && !claimed.hidden && /받았어요/.test(claimed.fb), `${gBefore} → ${claimed.gold} / ${claimed.fb}`);
check('C8 수령 후 상태가 “수령 완료 ✓”', claimed.stateText.every((t) => t.includes('수령 완료')), claimed.stateText.join(','));

await js(() => document.querySelector('#ch-tabs .ch-tab[data-filter="locked"]').click());
await sleep(140);
const lockedOnly = await js(() => ({
  rows: document.querySelectorAll('#ch-list .ch-row').length,
  allLocked: [...document.querySelectorAll('#ch-list .ch-row')].every((r) => r.classList.contains('locked')),
}));
check('C9 미달성 필터 — 잠긴 항목만', lockedOnly.rows > 0 && lockedOnly.allLocked, `${lockedOnly.rows}행`);
await js(() => document.querySelector('#ch-tabs .ch-tab[data-filter="all"]').click());
await sleep(120);
check('C10 전체로 돌아오면 20행', (await js(() => document.querySelectorAll('#ch-list .ch-row').length)) === 20);
await js(() => document.querySelector('#btn-ch-close').click());
await sleep(120);

console.log('\n===== D. 무기 도감 =====');
await js(() => document.querySelector('#btn-codex').click());
await sleep(220);
const cx = await js(() => ({
  tabs: [...document.querySelectorAll('#codex-tabs .codex-tab')].map((t) => t.textContent.trim()),
  rows: document.querySelectorAll('#codex-list .cx-row').length,
  unlocked: [...document.querySelectorAll('#codex-list .cx-row')].filter((r) => !r.classList.contains('locked')).length,
  hint: (document.querySelector('.codex-hint')?.textContent || '').trim(),
  count: document.querySelector('#codex-count b').textContent.trim(),
}));
check('D1 도감 탭 3개(무기/초월/패시브 진행수)', cx.tabs.length === 3 && cx.tabs[0].includes('/18') && cx.tabs[2].includes('/6'), cx.tabs.join(' | '));
const seenWeapons = await js(() => window.__ds.accountState().codex.weaponsSeen);
check('D2 무기 탭 18칸 · 발견/미발견 구분', cx.rows === 18 && cx.unlocked === seenWeapons, `${cx.rows}칸 / 발견 ${cx.unlocked} (계정 ${seenWeapons})`);
check('D3 42칸 총계 표시', /\d+ \/ 42/.test(cx.count), cx.count);
await shot('codex-list');

await js(() => document.querySelector('#codex-list .cx-row:not(.locked)').click());
await sleep(180);
const cxd = await js(() => ({
  open: !document.querySelector('#codex-detail').classList.contains('hidden'),
  text: (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim(),
  rows: [...document.querySelectorAll('#codex-detail .cxd-rows div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
  listMax: getComputedStyle(document.querySelector('#codex-list')).maxHeight,
}));
check('D4 칸을 누르면 상세가 열린다', cxd.open && cxd.rows.length >= 5, `${cxd.rows.length}행`);
check('D5 상세에 해금 조건·초월 조건·시너지', /해금 조건/.test(cxd.text) && /초월 조건/.test(cxd.text) && /시너지/.test(cxd.text), cxd.text.slice(0, 90));
const synergy = cxd.rows.find((r) => r.startsWith('시너지')) || '';
check('D6 시너지에 짝 패시브 이름·효과', /짝 패시브/.test(synergy) && /\+\d/.test(synergy), synergy);
check('D7 상세가 열리면 목록이 줄어 스크롤 유지', parseFloat(cxd.listMax) > 0, cxd.listMax);
await shot('codex-detail');

await js(() => document.querySelector('#codex-detail-close').click());
await sleep(120);
check('D8 상세 닫기 버튼', await js(() => document.querySelector('#codex-detail').classList.contains('hidden')));

await js(() => document.querySelector('.codex-tab[data-tab="evolutions"]').click());
await sleep(140);
const evo = await js(() => {
  const row = document.querySelector('#codex-list .cx-row');
  row.click();
  return {
    rows: document.querySelectorAll('#codex-list .cx-row').length,
    detail: (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim(),
  };
});
await sleep(150);
const evo2 = await js(() => (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim());
check('D9 초월 탭 18칸 · 상세에 초월 조건', evo.rows === 18 && /초월 조건/.test(evo2) && /Lv\.5/.test(evo2), evo2.slice(0, 80));
await js(() => document.querySelector('.codex-tab[data-tab="passives"]').click());
await sleep(140);
await js(() => document.querySelector('#codex-list .cx-row:not(.locked)').click());
await sleep(150);
const ps = await js(() => ({
  rows: document.querySelectorAll('#codex-list .cx-row').length,
  detail: (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim(),
}));
check('D10 패시브 탭 6칸 · 상세에 짝 무기(시너지)', ps.rows === 6 && /시너지/.test(ps.detail) && /짝 무기|초월 짝 무기/.test(ps.detail), ps.detail.slice(0, 90));
await shot('codex-passive-detail');
await js(() => document.querySelector('#btn-codex-close').click());
await sleep(120);

console.log('\n===== E. 전적 · 최초 클리어 =====');
await js(() => document.querySelector('#btn-records').click());
await sleep(200);
const rec = await js(() => ({
  open: !document.querySelector('#modal-records').classList.contains('hidden'),
  stages: document.querySelectorAll('#rec-body .rec-stage').length,
  cells: document.querySelectorAll('#rec-body .rec-cell').length,
  cleared: document.querySelectorAll('#rec-body .rec-cell.cleared').length,
  first: document.querySelectorAll('#rec-body .rec-first').length,
  sub: (document.querySelector('#rec-sub').textContent || '').replace(/\s+/g, ' ').trim(),
  foot: document.querySelector('#rec-foot b').textContent.trim(),
  cellTexts: [...document.querySelectorAll('#rec-body .rec-cell')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
}));
check('E1 전적 모달 — 3전장 × 3난이도 = 9칸', rec.open && rec.stages === 3 && rec.cells === 9, `${rec.stages}전장 / ${rec.cells}칸`);
const recState = await js(() => window.__ds.ui.records());
check('E2 클리어 칸과 최초 클리어 배지', rec.cleared === recState.cleared && rec.cleared >= 1 && rec.first === 9 && rec.foot === `${recState.cleared} / 9`, `계정 ${recState.cleared} / 화면 ${rec.cleared} / first ${rec.first} / ${rec.foot}`);
check('E3 요약이 계정 기록과 일치', rec.sub.includes(`클리어 ${recState.cleared} / 9`) && rec.sub.includes('최고 진행도 100%') && rec.sub.includes(`총 도전 ${recState.runs}회`), rec.sub);
check('E4 숲·보통 칸에 74% 기록', rec.cellTexts.some((t) => /보통 74%/.test(t)), rec.cellTexts[1]);
const noRun = rec.cellTexts.filter((t) => /도전 없음/.test(t)).length;
check('E5 기록 없는 칸은 “도전 없음”', noRun === 9 - recState.rows.flatMap((r) => r.diffs).filter((d) => d.rec).length, `${noRun}칸`);
await shot('records-390');
await js(() => document.querySelector('#btn-rec-close').click());
await sleep(120);

await js(() => window.__ds.ui.show('stage'));
await sleep(220);
const stage = await js(() => ({
  chips: [...document.querySelectorAll('#stage-list .stage-card')].map((c) => [...c.querySelectorAll('.diff-chip')].map((d) => d.textContent.replace(/\s+/g, ' ').trim())),
  clearedChip: document.querySelectorAll('#stage-list .diff-chip.cleared').length,
  rec: document.querySelector('#stage-list .stage-card[data-stage="forest"] .stage-rec').textContent.replace(/\s+/g, ' ').trim(),
  btn: !!document.querySelector('#btn-stage-records'),
}));
check('E6 스테이지 카드마다 3난이도 칩', stage.chips.length === 3 && stage.chips.every((c) => c.length === 3), JSON.stringify(stage.chips[0]));
check('E7 클리어한 난이도 칩에 ✓ · 100% 표시', stage.clearedChip >= 1 && /쉬움 100%✓/.test(stage.chips[0][0]), stage.chips[0].join(' / '));
check('E8 기존 난이도별 기록 줄 유지', /최고 진행도 100%/.test(stage.rec) && /클리어/.test(stage.rec), stage.rec);
check('E9 전장 화면에도 전적 버튼', stage.btn);
await shot('stage-diff-chips-390');
await js(() => document.querySelector('#btn-stage-records').click());
await sleep(150);
check('E10 전장 화면에서 전적 모달 열림', await js(() => !document.querySelector('#modal-records').classList.contains('hidden')));
await js(() => document.querySelector('#btn-rec-close').click());
await sleep(120);

// 최초 클리어 보상은 한 번만 — 같은 칸을 다시 깨면 firstClear=false
const fc = await js(() =>
  window.__ds.account.settleRun({
    runId: 'g-r3',
    stage: 'forest',
    difficulty: 'easy',
    pct: 100,
    victory: true,
    kills: 300,
    level: 20,
    time: 190,
    hero: 'amazon',
    weapons: [{ id: 'multiShot', lv: 5, evo: true }],
    passives: { projectiles: 1 },
    bosses: ['andariel'],
  })
);
check('E11 같은 칸 재클리어는 최초 클리어 보상 없음', fc.ok && fc.cleared && fc.firstClear === false && fc.firstClearGold === 0, `firstClear ${fc.firstClear} / ${fc.firstClearGold}`);

console.log('\n===== F. 결과 화면 보상 상세 =====');
// 새 계정으로 지옥 성채·보통을 “최초 클리어”해 5개 항목이 모두 나오는지 본다
await js(() => {
  window.__ds.ui.logout();
  window.__ds.ui.signup('greward', '1234');
});
await sleep(280);
await js(() => {
  window.__ds.ui.setDifficulty('normal');
  window.__ds.ui.selectHero('sorceress');
  window.__ds.ui.startGame('hell');
});
await sleep(450);
await js(() => {
  const g = window.__ds.game;
  if (g.phase === 'levelup') document.querySelectorAll('.pick-card')[0]?.click();
});
await sleep(150);
await js(() => window.__ds.game.debug.complete());
await sleep(420);
const over = await js(() => ({
  open: !document.querySelector('#modal-over').classList.contains('hidden'),
  lines: [...document.querySelectorAll('#over-reward .rw-line:not(.rw-challenge)')].map((r) => ({ text: r.textContent.replace(/\s+/g, ' ').trim(), label: r.querySelector('span').textContent.trim(), gold: r.querySelector('b').textContent.trim() })),
  head: document.querySelector('#over-reward .rw-head b').textContent.trim(),
  calc: (document.querySelector('#over-reward .rw-calc')?.textContent || '').replace(/\s+/g, ' ').trim(),
  coins: (document.querySelector('#over-reward .rw-coins')?.textContent || '').replace(/\s+/g, ' ').trim(),
  next: (document.querySelector('#over-reward .rw-next')?.textContent || '').replace(/\s+/g, ' ').trim(),
  note: (document.querySelector('#over-reward .rw-note')?.textContent || '').replace(/\s+/g, ' ').trim(),
  challenges: [...document.querySelectorAll('#over-reward .rw-line.rw-challenge')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()),
}));
const num = (t) => Number(String(t).replace(/[^0-9]/g, '')) || 0;
const sumLines = over.lines.reduce((n, l) => n + num(l.gold), 0);
const headGold = num(over.head);
check('F1 결과 창 표시', over.open);
check(
  'F2 보상 항목 분해 5줄(진행도·보스·난이도·전장·최초 클리어)',
  over.lines.length === 5 &&
    /진행도 100%/.test(over.lines[0].label) &&
    /최종 보스/.test(over.lines[1].label) &&
    /×1\.25/.test(over.lines[2].label) &&
    /×1\.15/.test(over.lines[3].label) &&
    /최초 클리어/.test(over.lines[4].label),
  over.lines.map((l) => l.text).join(' | ')
);
check('F3 항목 합 = 표시 합계(380금전)', sumLines === headGold && headGold === 380, `${sumLines} / ${headGold}`);
check('F4 계산식이 항목 합과 일치', /계산/.test(over.calc) && /×1\.25/.test(over.calc) && /×1\.15/.test(over.calc) && /합계 380/.test(over.calc), over.calc);
check('F5 전투 중 금화·처치·레벨 표시', /전투 중 금화/.test(over.coins) && /처치/.test(over.coins) && /레벨/.test(over.coins), over.coins);
check('F6 다음 목표 안내(남은 칸)', /다음 목표/.test(over.next) && /남은 칸/.test(over.next), over.next);
check('F7 도전과제 달성 줄 + 수령 안내', over.challenges.length >= 1 && /도전과제/.test(over.note) && /받기/.test(over.note), `${over.challenges.length}줄 / ${over.note.slice(0, 60)}`);
await shot('over-breakdown-390');
await js(() => {
  window.__ds.ui.toHome();
});
await sleep(250);

console.log('\n===== G. 저장 · 복구 =====');
await js(() => document.querySelector('#btn-storage').click());
await sleep(220);
const st = await js(() => ({
  open: !document.querySelector('#modal-storage').classList.contains('hidden'),
  rows: [...document.querySelectorAll('#st-health .st-rows div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
  state: document.querySelector('#st-state b').textContent.trim(),
  exportDisabled: document.querySelector('#st-export').disabled,
  guide: (document.querySelector('.st-guide')?.textContent || '').replace(/\s+/g, ' ').trim(),
}));
check('G1 저장 모달 — 상태·형식·백업·계정·실패', st.open && st.rows.length === 6 && st.rows.some((r) => /상태/.test(r)) && st.rows.some((r) => /저장 형식\s*v4/.test(r)) && st.rows.some((r) => /마지막 백업/.test(r)), st.rows.slice(0, 3).join(' / '));
check('G2 백업·복구 안내가 있다', /브라우저 데이터를 지우면/.test(st.guide) && /비밀번호가 없다/.test(st.guide), st.guide.slice(0, 60));
check('G3 로그인 계정은 내보내기 가능 · 상태 정상', !st.exportDisabled && st.state === '정상', `${st.state}/${st.exportDisabled}`);
await shot('storage-390');

await js(() => document.querySelector('#st-export').click());
let exported = null;
let exportedJson = null;
for (let i = 0; i < 60 && !exported; i += 1) {
  const files = fs.readdirSync(DOWNLOAD_DIR).filter((f) => f.endsWith('.json') && !f.endsWith('.crdownload'));
  for (const f of files) {
    const full = path.join(DOWNLOAD_DIR, f);
    const raw = fs.readFileSync(full, 'utf8');
    if (!raw.trim()) continue;
    try {
      exportedJson = JSON.parse(raw);
      exported = full;
      break;
    } catch {
      /* 아직 쓰는 중 — 다음 차례에 다시 */
    }
  }
  if (!exported) await sleep(150);
}
const stMsg = await js(() => (document.querySelector('#st-msg')?.textContent || '').trim());
check('G4 저장 모달에서 내보내기 → 파일 생성 · 안내', !!exported && /내보냈어요/.test(stMsg) && /비밀번호 미포함/.test(stMsg), stMsg.slice(0, 60));
check('G5 내보낸 파일에 비밀번호 해시가 없다', !!exportedJson && !exportedJson.data.hash && !exportedJson.data.salt, exported || 'none');

// 가져오기 — 게임 스타일 확인 모달(기본 다이얼로그 아님)
const goldBeforeImport = await js(() => window.__ds.accountState().gold);
if (exported) {
  const input = await page.$('#st-file');
  await input.uploadFile(exported);
  await sleep(500);
  const cf = await js(() => ({
    open: !document.querySelector('#modal-confirm').classList.contains('hidden'),
    title: document.querySelector('#confirm-title').textContent.trim(),
    body: (document.querySelector('#confirm-body').textContent || '').replace(/\s+/g, ' ').trim(),
    ok: document.querySelector('#confirm-ok').textContent.trim(),
  }));
  check('G6 가져오기 확인은 게임 스타일 모달', cf.open && /덮어쓸까요/.test(cf.title) && /금전/.test(cf.body) && cf.ok === '가져오기', `${cf.title} / ${cf.ok}`);
  await shot('confirm-import');
  await js(() => document.querySelector('#confirm-cancel').click());
  await sleep(250);
  check('G7 취소하면 데이터가 그대로다', (await js(() => window.__ds.accountState().gold)) === goldBeforeImport && (await js(() => document.querySelector('#st-msg').textContent.includes('취소'))));
  await (await page.$('#st-file')).uploadFile(exported);
  await sleep(500);
  await js(() => document.querySelector('#confirm-ok').click());
  await sleep(500);
  const imp = await js(() => ({ msg: document.querySelector('#st-msg').textContent.trim(), gold: window.__ds.accountState().gold }));
  check('G8 확인하면 진행도를 가져온다', /가져왔어요/.test(imp.msg) && imp.gold === goldBeforeImport, `${imp.msg.slice(0, 40)} / ${imp.gold}`);
} else {
  check('G6 가져오기 확인 모달', false, '내보낸 파일 없음');
  check('G7 취소 시 데이터 유지', false, '건너뜀');
  check('G8 가져오기 적용', false, '건너뜀');
}
await js(() => document.querySelector('#btn-st-close').click());
await sleep(120);

// 게스트 화면
await js(() => window.__ds.ui.logout());
await sleep(200);
await js(() => document.querySelector('#btn-storage').click());
await sleep(180);
const guestSt = await js(() => ({
  exportDisabled: document.querySelector('#st-export').disabled,
  loginBtn: !document.querySelector('#st-login').classList.contains('hidden'),
  msg: document.querySelector('#st-msg').textContent.trim(),
}));
check('G9 게스트는 내보내기 비활성 · 로그인 안내', guestSt.exportDisabled && guestSt.loginBtn && /게스트/.test(guestSt.msg), guestSt.msg);
await js(() => document.querySelector('#btn-st-close').click());
await sleep(120);

// ---------- H. 다중 해상도 ----------
console.log('\n===== H. 다중 해상도 =====');

/** 화면 안의 요소가 가로로 넘치는지 / 내부에서 잘리는지 검사한다 */
async function audit(tag, { requireHomeFit = false } = {}) {
  const r = await js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const vis = (el) => {
      if (!el) return false;
      if (el.closest('.hidden')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0.5 && b.height > 0.5;
    };
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    // 가로로 넘치는 보이는 요소(스크롤 컨테이너 내부는 제외)
    const inScroller = (el) => {
      let p = el.parentElement;
      while (p && p !== document.body) {
        const cs = getComputedStyle(p);
        if (/auto|scroll/.test(cs.overflowX)) return true;
        p = p.parentElement;
      }
      return false;
    };
    const overX = [];
    for (const el of document.querySelectorAll('#app *')) {
      if (!vis(el)) continue;
      if (el.closest('.fx-flash, .fx-dark, .fx-vignette, .fx-hurt, .fx-lowhp, .joystick, .hero-card')) continue;
      if (inScroller(el)) continue;
      const b = rect(el);
      if (b.l < -1 || b.r > vw + 1) {
        const cls = String(el.className || '').split(' ').filter(Boolean).join('.');
        overX.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} ${Math.round(b.l)}..${Math.round(b.r)}`);
      }
    }
    // 텍스트가 잘린 요소(overflow hidden 인데 내용이 넘침)
    const clipped = [];
    for (const el of document.querySelectorAll('#screen-home *, #screen-stage *, .modal:not(.hidden) *')) {
      if (!vis(el)) continue;
      if (el.children.length && el.tagName !== 'IMG') continue;
      const cs = getComputedStyle(el);
      const dx = el.scrollWidth - el.clientWidth;
      const dy = el.scrollHeight - el.clientHeight;
      const hx = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const hy = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      const lineClamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
      if (((hx && dx > 1) || (hy && dy > 1)) && !lineClamp) {
        const cls = String(el.className || '').split(' ').filter(Boolean).join('.');
        clipped.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} ${dx}x${dy}`);
      }
    }
    // 겹침 — 홈의 주요 블록끼리
    const homeSel = ['.account-bar', '.home-head', '.hero-list', '.hero-detail', '.home-arsenal', '.diff-select', '.home-steps', '.home-foot'];
    const blocks = homeSel.map((s) => ({ s, el: document.querySelector(s) })).filter((b) => b.el && vis(b.el)).map((b) => ({ s: b.s, r: rect(b.el) }));
    const overlaps = [];
    for (let i = 0; i < blocks.length; i++)
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i].r;
        const b = blocks[j].r;
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > 1.5 && oy > 1.5) overlaps.push(`${blocks[i].s}∩${blocks[j].s} ${Math.round(ox)}x${Math.round(oy)}`);
      }
    // 주요 버튼이 화면에서 눌릴 수 있는지(스크롤 후)
    const reach = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !vis(el)) return { sel, ok: true, why: 'hidden(이 화면 아님)' };
      const wrap = el.closest('.home-wrap, .stage-wrap');
      if (wrap) wrap.scrollTop = Math.max(0, el.offsetTop - (wrap.clientHeight - el.offsetHeight) / 2);
      const b = rect(el);
      const cx = Math.min(vw - 2, Math.max(1, b.l + b.w / 2));
      const cy = Math.min(vh - 2, Math.max(1, b.t + b.h / 2));
      const hit = document.elementFromPoint(cx, cy);
      const inside = b.t >= -1 && b.b <= vh + 1 && b.l >= -1 && b.r <= vw + 1;
      return { sel, ok: inside && !!hit && (hit === el || el.contains(hit)), why: `${Math.round(b.l)},${Math.round(b.t)} ${Math.round(b.w)}x${Math.round(b.h)} ${hit ? hit.tagName + '.' + String(hit.className || '') : 'none'}` };
    };
    document.querySelector('#app').scrollTop = 0;
    document.querySelector('#app').scrollLeft = 0;
    return {
      vw,
      vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      overX: overX.slice(0, 6),
      clipped: clipped.slice(0, 6),
      overlaps,
      start: reach('#btn-start'),
      homeScroll: (() => {
        const w = document.querySelector('.home-wrap');
        return w ? [w.scrollHeight, w.clientHeight] : null;
      })(),
      screen: document.querySelector('#screen-home').classList.contains('hidden') ? 'other' : 'home',
    };
  });
  check(`${tag} 가로 넘침 없음`, r.scrollW <= r.vw + 1, `scrollWidth ${r.scrollW} / ${r.vw}`);
  check(`${tag} 가로 넘치는 요소 없음`, r.overX.length === 0, r.overX.join(' | '));
  check(`${tag} 잘린 텍스트 없음`, r.clipped.length === 0, r.clipped.join(' | '));
  check(`${tag} 요소 겹침 없음`, r.overlaps.length === 0, r.overlaps.join(' | '));
  check(`${tag} 시작 버튼 도달 가능`, r.start.ok, r.start.why);
  if (requireHomeFit) check(`${tag} 홈이 세로로 넘치지 않음`, r.scrollH <= r.vh + 1, `scrollHeight ${r.scrollH} / ${r.vh}`);
  return r;
}

/** 모달 카드가 화면 안에 있고, 푸터 버튼이 스크롤로 도달되는지 */
async function modalAudit(tag, openFn, closeSel, footSel, shotName) {
  await openFn();
  await sleep(620);
  const r = await js(
    (closeSel, footSel) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const card = document.querySelector('.modal:not(.hidden) .modal-card');
      if (!card) return { ok: false, why: 'no card' };
      const b = card.getBoundingClientRect();
      const foot = document.querySelector(footSel);
      card.scrollTop = card.scrollHeight;
      const fb = foot ? foot.getBoundingClientRect() : null;
      const inside = b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1;
      const footOk = !!fb && fb.top >= -1 && fb.bottom <= vh + 1 && fb.left >= -1 && fb.right <= vw + 1;
      const cardOverflow = card.scrollWidth - card.clientWidth;
      return {
        ok: inside && footOk && cardOverflow <= 1,
        inside,
        footOk,
        cardOverflow,
        rect: `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)} / ${vw}x${vh}`,
        foot: fb ? `${Math.round(fb.left)},${Math.round(fb.top)} ${Math.round(fb.width)}x${Math.round(fb.height)}` : 'none',
        scroll: `${card.scrollHeight}/${card.clientHeight}`,
      };
    },
    closeSel,
    footSel
  );
  check(`${tag} 카드가 화면 안 · 내부 가로 넘침 없음`, r.inside && r.cardOverflow <= 1, `${r.rect} (가로 ${r.cardOverflow})`);
  check(`${tag} 푸터 버튼 도달 가능(스크롤 포함)`, r.footOk, `${r.foot} · ${r.scroll}`);
  if (shotName) await shot(shotName);
  await js((sel) => document.querySelector(sel)?.click(), closeSel);
  await js(() => {
    document.querySelectorAll('.modal .modal-card').forEach((c) => (c.scrollTop = 0));
  });
  await sleep(160);
  return r;
}

const sizes = [
  { w: 390, h: 844, tag: '390×844', mobile: true },
  { w: 768, h: 700, tag: '768×700', mobile: true },
  { w: 1280, h: 800, tag: '1280×800', mobile: false },
  { w: 900, h: 500, tag: '900×500', mobile: false },
  { w: 844, h: 390, tag: '844×390', mobile: true },
];

// 검사용 계정(전적·도전과제·도감이 채워진 상태)
await js(() => window.__ds.ui.signup('gsize', '1234'));
await sleep(200);
await js(() => {
  const A = window.__ds.account;
  A.settleRun({ runId: 'gs1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 820, level: 26, time: 190, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }, { id: 'piercer', lv: 4 }], passives: { projectiles: 2, attackPower: 1 }, bosses: ['andariel', 'duriel', 'diablo'] });
  A.settleRun({ runId: 'gs2', stage: 'hell', difficulty: 'hard', pct: 88, victory: false, kills: 610, level: 22, time: 160, hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 4 }], passives: { attackPower: 2 }, bosses: ['mephisto'] });
  A.buyUpgrade('atk', 3);
  window.__ds.ui.accountUi();
});
await sleep(200);

for (const s of sizes) {
  console.log(`\n----- ${s.tag} -----`);
  await page.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 1, isMobile: s.mobile, hasTouch: true });
  await sleep(420);
  await js(() => window.__ds.ui.show('home'));
  await sleep(300);
  await audit(`${s.tag} 홈`, { requireHomeFit: true });
  await shot(`${s.w}x${s.h}-home`);

  await js(() => window.__ds.ui.show('stage'));
  await sleep(280);
  const st2 = await audit(`${s.tag} 전장 선택`);
  await shot(`${s.w}x${s.h}-stage`);
  const cardClip = await js(() => {
    const out = [];
    for (const c of document.querySelectorAll('#stage-list .stage-card')) {
      const name = c.querySelector('.stage-name');
      const desc = c.querySelector('.stage-desc');
      const cb = c.getBoundingClientRect();
      const nb = name.getBoundingClientRect();
      if (nb.width > 0 && (nb.right > cb.right + 1 || nb.bottom > cb.bottom + 1)) out.push('name-out');
      const body = c.querySelector('.stage-body');
      if (body.scrollHeight - body.clientHeight > 1) out.push('body-clip');
      if (c.scrollHeight - c.clientHeight > 1) out.push('card-clip');
      if (desc && desc.clientHeight < 10) out.push('desc-hidden');
    }
    return out;
  });
  check(`${s.tag} 전장 카드 내용이 잘리지 않음`, cardClip.length === 0, cardClip.join(','));

  // 모달들
  await modalAudit(`${s.tag} 강화소`, async () => js(() => document.querySelector('#btn-shop').click()), '#btn-shop-close', '#btn-shop-close', `${s.w}x${s.h}-shop`);
  await modalAudit(`${s.tag} 도전과제`, async () => js(() => document.querySelector('#btn-challenges').click()), '#btn-ch-close', '#btn-ch-close', `${s.w}x${s.h}-challenges`);
  await modalAudit(`${s.tag} 도감`, async () => js(() => document.querySelector('#btn-codex').click()), '#btn-codex-close', '#btn-codex-close', `${s.w}x${s.h}-codex`);
  await modalAudit(`${s.tag} 전적`, async () => js(() => document.querySelector('#btn-records').click()), '#btn-rec-close', '#btn-rec-close', `${s.w}x${s.h}-records`);
  await modalAudit(`${s.tag} 저장`, async () => js(() => document.querySelector('#btn-storage').click()), '#btn-st-close', '#btn-st-close', `${s.w}x${s.h}-storage`);
  await modalAudit(`${s.tag} 안내`, async () => js(() => document.querySelector('#btn-guide').click()), '#guide-close', '#guide-close', `${s.w}x${s.h}-guide`);

  // 결과 화면
  const overRes = await js(() => {
    window.__ds.ui.setDifficulty('easy');
    window.__ds.ui.selectHero('amazon');
    window.__ds.ui.startGame('forest');
    return true;
  });
  await sleep(420);
  await js(() => {
    if (window.__ds.game.phase === 'levelup') document.querySelectorAll('.pick-card')[0]?.click();
  });
  await sleep(160);
  await js(() => window.__ds.game.debug.complete());
  await sleep(760);
  const overAudit = await js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const card = document.querySelector('#modal-over .modal-card');
    const b = card.getBoundingClientRect();
    card.scrollTop = card.scrollHeight;
    const btns = [...document.querySelectorAll('#modal-over .pause-buttons button')].map((x) => {
      const r = x.getBoundingClientRect();
      return r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1;
    });
    return {
      inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1,
      btns: btns.every(Boolean),
      overflow: card.scrollWidth - card.clientWidth,
      h: Math.round(b.height),
      rect: `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)} / ${vw}x${vh}`,
      scroll: `${card.scrollHeight}/${card.clientHeight}`,
    };
  });
  await js(() => {
    const c = document.querySelector('#modal-over .modal-card');
    if (c) c.scrollTop = 0;
  });
  check(`${s.tag} 결과 화면 카드가 화면 안 · 버튼 도달`, overAudit.inside && overAudit.btns && overAudit.overflow <= 1, JSON.stringify(overAudit));
  await shot(`${s.w}x${s.h}-over`);
  await js(() => window.__ds.ui.toHome());
  await sleep(220);

  // 전투 HUD
  await js(() => {
    window.__ds.ui.selectHero('barbarian');
    window.__ds.ui.startGame('cow');
  });
  await sleep(500);
  await js(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelectorAll('.pick-card')[0]?.click();
    g.debug.maxWeapon('whirlwind');
    g.debug.givePassive('vitality', 3);
    g.debug.givePassive('attackPower', 2);
    window.__ds.ui.syncHud();
  });
  await sleep(260);
  const hud = await js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height };
    };
    const parts = ['#hud-level', '.hud-hp', '.hud-top', '.hud-buttons', '.hud-slots', '.hud-zoom', '.hud-bottom'];
    const bad = [];
    for (const sel of parts) {
      const r = box(sel);
      if (!r) continue;
      if (r.l < -1 || r.r > vw + 1 || r.t < -1 || r.b > vh + 1) bad.push(`${sel} ${Math.round(r.l)},${Math.round(r.t)} ${Math.round(r.w)}x${Math.round(r.h)}`);
    }
    const overlap = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1.5;
    const pairs = [];
    if (overlap(box('.hud-top'), box('.hud-slots'))) pairs.push('top∩slots');
    if (overlap(box('.hud-zoom'), box('.hud-slots'))) pairs.push('zoom∩slots');
    if (overlap(box('.hud-bottom'), box('#hud-hint'))) pairs.push('hint∩bottom');
    return { bad, pairs, slots: document.querySelectorAll('#hud-slots > *').length };
  });
  check(`${s.tag} 전투 HUD 요소가 화면 안`, hud.bad.length === 0, hud.bad.join(' | '));
  check(`${s.tag} 전투 HUD 겹침 없음`, hud.pairs.length === 0, hud.pairs.join(' | '));
  check(`${s.tag} HUD 슬롯 렌더(무기+패시브)`, hud.slots >= 4, `${hud.slots}칸`);
  await shot(`${s.w}x${s.h}-play`);
  await js(() => window.__ds.game.debug.complete());
  await sleep(300);
  await js(() => window.__ds.ui.toHome());
  await js(() => window.gc && window.gc());
  await sleep(200);
}

// ---------- 첫 판 힌트 ----------
console.log('\n===== I. 신규 유저 힌트 =====');
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await sleep(300);
await js(() => window.__ds.ui.setGuideSeen(false));
await js(() => localStorage.removeItem('diablo-survivor-ui-prefs'));
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(200);
await js(() => {
  window.__ds.ui.startGame('forest');
});
await sleep(500);
const hint = await js(() => (document.querySelector('#hud-hint').textContent || '').replace(/\s+/g, ' ').trim());
const hintVisible = await js(() => !document.querySelector('#hud-hint').classList.contains('hidden'));
check('I1 첫 판에 이동·자동공격 힌트가 뜬다', hintVisible && /드래그/.test(hint) && /자동/.test(hint), hint);
await shot('first-run-hint');
await js(() => {
  const g = window.__ds.game;
  g.debug.addXp(99999);
});
await sleep(300);
const tip = await js(() => ({
  open: !document.querySelector('#modal-levelup').classList.contains('hidden'),
  tip: (document.querySelector('#levelup-tip')?.textContent || '').replace(/\s+/g, ' ').trim(),
  hidden: document.querySelector('#levelup-tip').classList.contains('hidden'),
}));
check('I2 레벨업 카드에 선택 안내', tip.open && !tip.hidden && /카드를 누르면/.test(tip.tip), tip.tip);
await shot('levelup-tip');
await js(() => document.querySelectorAll('.pick-card')[0]?.click());
await sleep(200);
await js(() => {
  const g = window.__ds.game;
  g.debug.maxWeapon('multiShot');
  g.debug.givePassive('projectiles', 1);
});
await sleep(150);
await js(() => window.__ds.game.debug.complete());
await sleep(450);
const firstOver = await js(() => ({
  cta: !!document.querySelector('#over-shop'),
  ctaText: (document.querySelector('#over-shop')?.textContent || '').trim(),
}));
check('I3 첫 보상 결과 화면에 “영구 강화소” 안내', firstOver.cta && /영구 강화소/.test(firstOver.ctaText), firstOver.ctaText);
await shot('over-first-reward-cta');
await js(() => document.querySelector('#over-shop')?.click());
await sleep(400);
check('I4 안내 버튼으로 강화소가 열린다', await js(() => !document.querySelector('#modal-shop').classList.contains('hidden')));

// ---------- 마무리 ----------
check('J1 콘솔·페이지 오류 0건', logs.length === 0, logs.slice(0, 3).join(' | '));

fs.writeFileSync(`${OUT}/verify-phase-g.log`, `# PROJECT2 PHASE G — ${pass}/${pass + fail}\n` + asserts.join('\n') + '\n' + (logs.length ? '\n## console\n' + logs.join('\n') + '\n' : ''));
console.log('\n' + asserts.filter((a) => a.startsWith('FAIL')).join('\n'));
console.log(`\nPROJECT2 PHASE G — ${pass}/${pass + fail}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
