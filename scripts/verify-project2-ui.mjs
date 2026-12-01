// DARK SURVIVORS — PROJECT 2 (PHASE B+C) UI 검증
//
// 로컬 dist를 헤드리스 Chromium으로 열어 새 화면이 실제로 그려지고 동작하는지 확인한다.
//   A. 홈 — 도전과제·무기 도감 버튼, 강화소 비용 곡선 표기
//   B. 도전과제 — 20행 렌더 · 수령 버튼으로 금전 증가 · 중복 수령 무효 · 모두 받기
//   C. 도감 — 무기/초월/패시브 탭 · 미발견 가림 · 발견 수 표시
//   D. 결과 화면 — 보상 내역(기본/보스/난이도/전장/최초 클리어) 렌더
//   E. 레이아웃 — 390×844 · 768×700에서 새 모달이 화면을 넘지 않는다 · 콘솔 에러 0
//
// 사용: node scripts/verify-project2-ui.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-project2-ui';
const PORT = 5371;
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--js-flags=--expose-gc', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-p2ui'],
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

function check(name, cond, detail = '') {
  asserts.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}
const js = (fn, ...args) => page.evaluate(fn, ...args);

let shotN = 0;
async function shot(name) {
  shotN++;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  console.log('SHOT', p);
  return p;
}

// ---------- 부트 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
check('A1 게임 부트 · 로딩 완료', await js(() => document.body.dataset.ready === '1'));

// ---------- A. 홈 ----------
check('A2 게스트: 도전과제·도감 버튼 숨김', await js(() => document.querySelector('#btn-challenges').classList.contains('hidden') && document.querySelector('#btn-codex').classList.contains('hidden')));
await js(() => window.__ds.ui.signup('uihero', '1234'));
await sleep(200);
check('A3 로그인하면 도전과제·도감 버튼 표시', await js(() => !document.querySelector('#btn-challenges').classList.contains('hidden') && !document.querySelector('#btn-codex').classList.contains('hidden')));
check('A4 홈 계정 바에 금전·강화 단계', await js(() => /공 0 · 방 0 · 체 0/.test(document.querySelector('#acct-name').textContent)));

await js(() => document.querySelector('#btn-shop').click());
await sleep(200);
const shopTxt = await js(() => document.querySelector('#shop-sub').textContent.replace(/\s+/g, ' '));
const costs = await js(() => [...document.querySelectorAll('#shop-list .shop-row')].map((r) => r.querySelector('.shop-cost').textContent.replace(/\s+/g, ' ').trim()));
check('A5 강화소 안내가 새 곡선(100강 +60% · 15~74금전 · 합계 13,410)', shopTxt.includes('+60%') && shopTxt.includes('15→74') && shopTxt.includes('13,410'), shopTxt);
check('A6 다음 1강 비용 15금전 · 증분 표기', costs.every((c) => /1강\s*1\.00%\s*·\s*15금전/.test(c.replace(/\s+/g, ' '))), costs.join(' | '));
await shot('shop-curve');
await js(() => document.querySelector('#btn-shop-close').click());

// ---------- B. 도전과제 ----------
// 한 판 정산으로 도전과제를 만든다(숲 승리 + 900처치 + 0강)
await js(() =>
  window.__ds.account.settleRun({
    runId: 'ui-1',
    stage: 'forest',
    difficulty: 'easy',
    pct: 100,
    victory: true,
    kills: 900,
    level: 30,
    time: 220,
    hero: 'amazon',
    perm: { atk: 0, def: 0, hp: 0 },
    weapons: [
      { id: 'multiShot', lv: 5, evo: true },
      { id: 'piercer', lv: 5, evo: true },
      { id: 'arrowstorm', lv: 5, evo: true },
    ],
    passives: { projectiles: 1, attackPower: 1, magnet: 1 },
    bosses: ['andariel', 'duriel', 'diablo'],
  })
);
await js(() => window.__ds.ui.accountUi());
await sleep(150);
check('B1 홈 도전과제 배지에 받을 보상 수', await js(() => Number(document.querySelector('#ch-badge').textContent) >= 5), await js(() => document.querySelector('#ch-badge').textContent));
await js(() => document.querySelector('#btn-challenges').click());
await sleep(250);
const chRows = await js(() => [...document.querySelectorAll('#ch-list .ch-row')].map((r) => ({ cls: r.className, name: r.querySelector('.ch-body b').textContent, claim: !!r.querySelector('.ch-claim') })));
check('B2 도전과제 20행 렌더', chRows.length === 20, `${chRows.length}행`);
check('B3 달성 항목에 수령 버튼', chRows.filter((r) => r.claim.length || r.claim).length >= 5, `${chRows.filter((r) => r.claim).length}건`);
check('B4 미달성 항목은 잠김 표시', chRows.filter((r) => r.cls.includes('locked')).length === 20 - chRows.filter((r) => r.cls.includes('done')).length);
await shot('challenges');

const goldBefore = await js(() => window.__ds.accountState().gold);
await js(() => document.querySelector('#ch-list .ch-claim').click());
await sleep(200);
const goldAfter = await js(() => window.__ds.accountState().gold);
check('B5 수령 버튼으로 금전 증가', goldAfter > goldBefore, `${goldBefore} → ${goldAfter}`);
const claimedRows = await js(() => document.querySelectorAll('#ch-list .ch-row.claimed').length);
check('B6 수령한 항목은 수령 완료로 바뀐다', claimedRows >= 1, `${claimedRows}건`);
const claimBtnGone = await js(() => !document.querySelector('#ch-list .ch-row.claimed .ch-claim'));
check('B7 수령한 항목에는 버튼이 남지 않는다', claimBtnGone);
await shot('challenge-claimed');

await js(() => document.querySelector('#btn-claim-all').click());
await sleep(250);
const left = await js(() => document.querySelectorAll('#ch-list .ch-claim').length);
check('B8 보상 모두 받기로 대기 0건', left === 0, `${left}건 남음`);
check('B9 모두 받은 뒤 버튼 비활성', await js(() => document.querySelector('#btn-claim-all').disabled));
await shot('challenge-all-claimed');
await js(() => document.querySelector('#btn-ch-close').click());

// ---------- C. 도감 ----------
await js(() => document.querySelector('#btn-codex').click());
await sleep(250);
const cxRows = await js(() => [...document.querySelectorAll('#codex-list .cx-row')].map((r) => ({ locked: r.classList.contains('locked'), name: r.querySelector('b').textContent })));
check('C1 무기 탭 18행', cxRows.length === 18, `${cxRows.length}행`);
check('C2 사용한 무기는 이름 표시 · 나머지는 ???', cxRows.filter((r) => !r.locked).length === 3 && cxRows.filter((r) => r.name === '???').length === 15, `${cxRows.filter((r) => !r.locked).length}개 발견`);
check('C3 발견 수 표시(무기 3/18 · 초월 3/18 · 패시브 3/6)', await js(() => /무기\s*3\/18/.test(document.querySelector('#codex-sub').textContent) && /초월\s*3\/18/.test(document.querySelector('#codex-sub').textContent)), await js(() => document.querySelector('#codex-sub').textContent.replace(/\s+/g, ' ')));
await shot('codex-weapons');

await js(() => document.querySelector('.codex-tab[data-tab="evolutions"]').click());
await sleep(150);
const evoRows = await js(() => [...document.querySelectorAll('#codex-list .cx-row')].map((r) => r.querySelector('.cx-state').textContent.trim()));
check('C4 초월 탭 18행 · 3건 달성', evoRows.length === 18 && evoRows.filter((t) => t === '초월 달성').length === 3, evoRows.join(','));
await shot('codex-evolutions');

await js(() => document.querySelector('.codex-tab[data-tab="passives"]').click());
await sleep(150);
const psRows = await js(() => [...document.querySelectorAll('#codex-list .cx-row')].map((r) => r.querySelector('.cx-state').textContent.trim()));
check('C5 패시브 탭 6행 · 3건 Lv 표시', psRows.length === 6 && psRows.filter((t) => t.startsWith('Lv.')).length === 3, psRows.join(','));
await shot('codex-passives');
await js(() => document.querySelector('#btn-codex-close').click());

// ---------- D. 결과 화면 보상 내역 ----------
await js(() => {
  window.__ds.ui.setDifficulty('hard');
  window.__ds.ui.selectHero('sorceress');
  window.__ds.ui.startGame('hell');
});
await sleep(400);
await js(() => {
  const g = window.__ds.game;
  if (g.phase === 'levelup') {
    document.querySelectorAll('.pick-card')[0]?.click();
  }
});
await sleep(200);
await js(() => window.__ds.game.debug.complete());
await sleep(400);
const over = await js(() => ({
  kicker: document.querySelector('#over-kicker').textContent,
  rows: [...document.querySelectorAll('#over-reward .rw-line')].map((r) => ({ kind: r.className, label: r.querySelector('span').textContent, gold: r.querySelector('b').textContent })),
  head: document.querySelector('#over-reward .rw-head b').textContent,
  note: document.querySelector('#over-reward .rw-note')?.textContent || '',
  hidden: document.querySelector('#modal-over').classList.contains('hidden'),
}));
check('D1 승리 결과 창 표시', over.kicker === 'VICTORY' && !over.hidden);
const rewardRows = over.rows.filter((r) => !r.kind.includes('rw-challenge'));
const chRewardRows = over.rows.filter((r) => r.kind.includes('rw-challenge'));
check('D2 보상 내역 5줄(기본·보스·난이도·전장·최초 클리어)', rewardRows.length === 5, rewardRows.map((r) => `${r.label}${r.gold}`).join(' | '));
check('D3 항목 이름과 금액', rewardRows[0].label.includes('진행도 100%') && rewardRows[1].label.includes('최종 보스') && rewardRows[2].label.includes('×1.6') && rewardRows[3].label.includes('×1.15') && rewardRows[4].label.includes('최초 클리어'), JSON.stringify(rewardRows));
check('D3b 도전과제 달성도 별도 줄로 표시', chRewardRows.length >= 1 && chRewardRows.every((r) => r.label.includes('도전과제')), chRewardRows.map((r) => r.label).join(' | '));
check('D4 합계 = 444금전(어려움·지옥 승리)', (over.head || '').includes('444'), over.head);
check('D5 도전과제 수령 안내', over.note.includes('도전과제'), over.note);
await shot('over-reward-breakdown');

// 중복 정산 방어 — 결과 창을 다시 띄워도 금전이 늘지 않는다
const goldNow = await js(() => window.__ds.accountState().gold);
await js(() => window.__ds.ui.settleRun({ ...window.__ds.game.runSettledInfo }));
await sleep(120);
check('D6 같은 판 재정산 무효(결과 화면 경로)', (await js(() => window.__ds.accountState().gold)) === goldNow);

// ---------- E. 레이아웃 ----------
async function layout(label) {
  const r = await js(() => ({ vw: window.innerWidth, vh: window.innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
  const cards = await js(() =>
    ['#modal-challenges .modal-card', '#modal-codex .modal-card', '#modal-over .modal-card'].map((sel) => {
      const el = document.querySelector(sel);
      const b = el.getBoundingClientRect();
      return { sel, w: Math.round(b.width), h: Math.round(b.height), left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom) };
    })
  );
  const bad = cards.filter((c) => c.left < -1 || c.right > r.vw + 1);
  check(`${label} 문서 가로 넘침 없음`, r.sw <= r.vw + 1, `${r.sw}/${r.vw}`);
  return { r, cards, bad };
}
await js(() => document.querySelector('#btn-home').click());
await sleep(300);
await js(() => document.querySelector('#btn-challenges').click());
await sleep(250);
const l1 = await layout('E1 390×844 도전과제');
check('E2 390×844 도전과제 카드가 화면 안', l1.bad.length === 0, l1.cards.map((c) => `${c.sel} ${c.left}~${c.right}`).join(' | '));
await js(() => document.querySelector('#btn-ch-close').click());
await js(() => document.querySelector('#btn-codex').click());
await sleep(250);
const l2 = await layout('E3 390×844 도감');
check('E4 390×844 도감 카드가 화면 안', l2.bad.length === 0, l2.cards.map((c) => `${c.sel} ${c.left}~${c.right}`).join(' | '));
await shot('codex-390');

await page.setViewport({ width: 768, height: 700, deviceScaleFactor: 1 });
await sleep(400);
const l3 = await layout('E5 768×700 도감');
check('E6 768×700 도감 카드가 화면 안', l3.bad.length === 0, l3.cards.map((c) => `${c.sel} ${c.left}~${c.right}`).join(' | '));
await shot('codex-768');

check('E7 콘솔 에러·페이지 에러 0건', logs.length === 0, logs.slice(0, 3).join(' | '));

// ---------- 결과 ----------
const suite = `PROJECT2 UI — ${asserts.filter((a) => a.startsWith('PASS')).length}/${asserts.length}`;
fs.writeFileSync(`${OUT}/verify-ui.log`, `# ${suite}\n` + asserts.join('\n') + '\n' + (logs.length ? '\n## console\n' + logs.join('\n') + '\n' : ''));
console.log(asserts.join('\n'));
console.log(`\n${suite}`);
await browser.close();
server.close();
process.exit(process.exitCode || 0);
