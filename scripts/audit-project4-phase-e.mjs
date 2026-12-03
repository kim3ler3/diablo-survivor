// DARK SURVIVORS — PROJECT 4 PHASE E · 전장·난이도 통합 선택 감사
//   사용: node scripts/audit-project4-phase-e.mjs [--root dist-debug] [--tag audit] [--vp all|390x844]
//   확인: 6해상도(1280×800·390×844·360×640·844×390·768×700·1024×768)
//     · 로비: 스크롤 0 · 시작 버튼이 화면 안 · 44px 미만 0 · 11px 미만 0 · 잘림·겹침·가로넘침 0
//     · 전장 선택: 난이도 레일 3칸 · 카드 3장(보스·기록 칩·출격 표시) · 카드 내용 잘림/겹침 0
//     · 동선: 홈 → 전장(난이도 변경) → 홈(값 동기화) → 카드 클릭으로 출격 → 결과 → 홈(지난 전장 표시)
//   결과: /workspace/reports/diablo-survivor-project4-phase-e/audit-<tag>.json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const ROOT = path.resolve(arg('--root', '/workspace/drafts/diablo-survivor/dist-debug'));
const TAG = arg('--tag', 'audit');
const OUT = '/workspace/reports/diablo-survivor-project4-phase-e';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5621));
const VP_FILTER = arg('--vp', 'all');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4e-audit-${process.pid}`],
  headless: 'shell',
});
const errors = [];
const results = [];

let VPS = [
  { w: 1280, h: 800, tag: '1280x800', dpr: 1, mobile: false },
  { w: 390, h: 844, tag: '390x844', dpr: 2, mobile: true },
  { w: 360, h: 640, tag: '360x640', dpr: 2, mobile: true },
  { w: 844, h: 390, tag: '844x390', dpr: 1, mobile: true },
  { w: 768, h: 700, tag: '768x700', dpr: 2, mobile: true },
  { w: 1024, h: 768, tag: '1024x768', dpr: 1, mobile: false },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag === VP_FILTER);

/** 화면 공통 계측 — 가시 요소의 44px/11px/잘림/가로넘침/겹침 */
const MEASURE = function (scopeHome, scopeStage) {
  const vis = (el) => {
    if (!el || el.closest('.hidden')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const b = el.getBoundingClientRect();
    return b.width > 0.5 && b.height > 0.5;
  };
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const root = document.querySelector(scopeHome ? '#screen-home' : '#screen-stage');
  const tapSel = 'button, [role="button"], .home-link, .acct-btn, .diff-btn, .hero-card, .stage-card, .sd-btn';
  const small = [];
  for (const el of root.querySelectorAll(tapSel)) {
    if (!vis(el)) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 44 || b.height < 44) small.push(`${el.id || el.className.split(' ')[0]} ${Math.round(b.width)}x${Math.round(b.height)}`);
  }
  const tinyText = [];
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el)) continue;
    if (el.children.length && el.tagName !== 'IMG') continue;
    const t = (el.textContent || '').trim();
    if (!t) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 11) tinyText.push(`${el.className || el.tagName} ${fs}px "${t.slice(0, 12)}"`);
  }
  const clipped = [];
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el)) continue;
    if (el.children.length && el.tagName !== 'IMG') continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis') continue;
    if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') continue;
    if ((cs.overflowX === 'hidden' || cs.overflowY === 'hidden') && (el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1)) {
      clipped.push(`${el.className || el.tagName} ${el.scrollWidth - el.clientWidth}x${el.scrollHeight - el.clientHeight}`);
    }
  }
  // 가로 넘침 — 스크롤 컨테이너 내부는 제외
  const inScroller = (el) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
      p = p.parentElement;
    }
    return false;
  };
  const overX = [];
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el)) continue;
    if (el.closest('.hero-card')) continue;
    if (inScroller(el)) continue;
    const b = el.getBoundingClientRect();
    if (b.left < -1 || b.right > vw + 1) overX.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').filter(Boolean).join('.')} ${Math.round(b.left)}..${Math.round(b.right)}`);
  }
  // 주요 블록 겹침
  const sels = scopeHome
    ? ['#account-bar', '.home-head', '.home-select-label', '#hero-list', '#hero-detail', '#home-arsenal', '.diff-select', '.home-steps', '.home-foot']
    : ['.stage-head', '.stage-list', '.stage-foot'];
  const blocks = sels.map((s) => ({ s, el: document.querySelector(s) })).filter((b) => b.el && vis(b.el)).map((b) => ({ s: b.s, r: rect(b.el) }));
  const overlaps = [];
  for (let i = 0; i < blocks.length; i++)
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i].r;
      const b = blocks[j].r;
      const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ox > 1.5 && oy > 1.5) overlaps.push(`${blocks[i].s}∩${blocks[j].s} ${Math.round(ox)}x${Math.round(oy)}`);
    }
  const wrap = document.querySelector(scopeHome ? '.home-wrap' : '.stage-wrap');
  const start = document.querySelector('#btn-start');
  const sb = start.getBoundingClientRect();
  // 전장 카드 내부 — 본문이 카드 밖으로 나가는지, 출격 표시가 있는지
  const cards = [...document.querySelectorAll('#stage-list .stage-card')].map((c) => {
    const cb = c.getBoundingClientRect();
    const body = c.querySelector('.stage-body');
    const name = c.querySelector('.stage-name');
    const go = c.querySelector('.stage-go');
    const run = c.querySelector('.stage-run');
    const inCard = (el) => {
      if (!el || !vis(el)) return true;
      const b = el.getBoundingClientRect();
      return b.left >= cb.left - 1 && b.right <= cb.right + 1 && b.top >= cb.top - 1 && b.bottom <= cb.bottom + 1;
    };
    return {
      stage: c.dataset.stage,
      rect: rect(c),
      clip: c.scrollHeight - c.clientHeight,
      bodyClip: body.scrollHeight - body.clientHeight,
      nameIn: inCard(name),
      go: !!go && vis(go),
      run: !!run && vis(run),
      runText: run ? run.textContent.replace(/\s+/g, ' ').trim() : '',
      chips: [...c.querySelectorAll('.diff-chip')].map((d) => ({ text: d.textContent.replace(/\s+/g, ' ').trim(), sel: d.classList.contains('sel') })),
      bosses: [...c.querySelectorAll('.stage-boss b')].map((b) => b.textContent.trim()),
      rec: (c.querySelector('.stage-rec') || {}).textContent ? c.querySelector('.stage-rec').textContent.replace(/\s+/g, ' ').trim() : '',
      seal: !!c.querySelector('.stage-seal') && vis(c.querySelector('.stage-seal')),
      desc: (() => {
        const d = c.querySelector('.stage-desc');
        return d ? { h: Math.round(d.getBoundingClientRect().height), fs: parseFloat(getComputedStyle(d).fontSize) } : null;
      })(),
    };
  });
  return {
    docW: document.documentElement.scrollWidth,
    vw,
    docH: document.documentElement.scrollHeight,
    vh,
    wrapScroll: wrap ? [wrap.scrollHeight, wrap.clientHeight] : null,
    start: { ...rect(start), inView: scopeHome ? sb.top >= -1 && sb.bottom <= vh + 1 && sb.left >= -1 && sb.right <= vw + 1 : 'n/a' },
    small,
    tinyText,
    clipped,
    overX,
    overlaps,
    blocks,
    cards,
    rail: [...document.querySelectorAll('#stage-diff .sd-btn')].map((b) => ({ id: b.dataset.diff, text: b.textContent.replace(/\s+/g, ' ').trim(), sel: b.classList.contains('sel'), pressed: b.getAttribute('aria-pressed'), rect: rect(b) })),
    heroLine: (document.querySelector('#stage-hero-line') || {}).textContent,
    launchChips: [...document.querySelectorAll('#launch-state .ls-chip')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
    startSub: (document.querySelector('#btn-start .bs-sub') || {}).textContent,
  };
};

for (const vp of VPS) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  page.on('pageerror', (e) => errors.push(`[${vp.tag}] ` + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${vp.tag}] ` + m.text());
  });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  await sleep(420);

  const measure = (home) => page.evaluate(MEASURE, home, !home);

  const guestHome = await measure(true);
  // 검사용 계정 — 숲·쉬움 클리어, 지옥·보통 74%
  await page.evaluate(() => {
    const ds = window.__ds;
    ds.ui.signup('p4esize', 'test1234');
    ds.account.settleRun({ runId: 'e1', stage: 'forest', difficulty: 'easy', pct: 100, victory: true, kills: 820, level: 26, time: 190, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }], passives: { projectiles: 2 }, bosses: ['andariel', 'duriel', 'diablo'] });
    ds.account.settleRun({ runId: 'e2', stage: 'hell', difficulty: 'normal', pct: 74, victory: false, kills: 610, level: 22, time: 160, hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 4 }], passives: { attackPower: 2 }, bosses: ['mephisto'] });
    ds.ui.accountUi();
    ds.ui.toHome();
  });
  await sleep(420);
  const accountHome = await measure(true);

  // 홈 → 시작 버튼 → 전장 선택 (기존 동선 유지)
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(320);
  const stageEasy = await measure(false);

  // 난이도 레일 — '어려움'으로 바꾸면 카드 칩·기록·출격 줄이 함께 바뀐다
  await page.evaluate(() => document.querySelector('#stage-diff .sd-btn[data-diff="hard"]').click());
  await sleep(240);
  const stageHard = await measure(false);
  await page.evaluate(() => document.querySelector('#stage-diff .sd-btn[data-diff="normal"]').click());
  await sleep(240);
  const stageNormal = await measure(false);

  // 홈으로 돌아가면 로비 난이도도 '보통'으로 동기화
  await page.evaluate(() => document.querySelector('#btn-stage-back').click());
  await sleep(300);
  const homeAfterStage = await measure(true);

  // 카드 클릭 → 바로 출격 → 결과 → 홈(지난 전장 칩)
  await page.evaluate(() => document.querySelector('#btn-start').click());
  await sleep(280);
  await page.evaluate(() => document.querySelector('#stage-list .stage-card[data-stage="hell"]').click());
  await sleep(500);
  const inGame = await page.evaluate(() => ({
    hud: !document.querySelector('#hud').classList.contains('hidden'),
    stage: document.querySelector('#hud-stage-name').textContent.replace(/\s+/g, ' ').trim(),
    diff: document.querySelector('#hud-diff-badge').textContent.trim(),
    slots: document.querySelectorAll('#hud-slots .slot').length,
  }));
  await page.evaluate(() => window.__ds.ui.quit());
  await sleep(500);
  const over = await page.evaluate(() => ({ open: !document.querySelector('#modal-over').classList.contains('hidden') }));
  await page.evaluate(() => document.querySelector('#btn-home').click());
  await sleep(420);
  const homeAfterRun = await measure(true);

  const row = { vp: vp.tag, guestHome, accountHome, stageEasy, stageHard, stageNormal, homeAfterStage, inGame, over, homeAfterRun };
  results.push(row);
  const line = (k, m) =>
    `${k} 스크롤 ${m.wrapScroll[0]}/${m.wrapScroll[1]} · 가로넘침 ${m.docW - m.vw} · 44px미만 ${m.small.length} · 11px미만 ${m.tinyText.length} · 잘림 ${m.clipped.length} · 겹침 ${m.overlaps.length} · 넘침요소 ${m.overX.length}`;
  console.log(`\n===== ${vp.tag} =====`);
  console.log(' ' + line('홈 ', accountHome) + ` · 시작버튼 ${accountHome.start.inView ? '화면 안' : '화면 밖'}`);
  console.log(' ' + line('전장', stageEasy) + ` · 레일 ${stageEasy.rail.length}(${stageEasy.rail.map((r) => r.id + (r.sel ? '*' : '')).join(',')}) · 카드 ${stageEasy.cards.length}`);
  for (const c of stageEasy.cards)
    console.log(`   [${c.stage}] ${c.rect.w}x${c.rect.h} clip ${c.clip}/${c.bodyClip} · 칩 ${c.chips.map((x) => x.text).join('|')} · 출격 ${c.go || c.run ? 'O' : 'X'} · 인장 ${c.seal} · 기록 "${c.rec.slice(0, 28)}"`);
  if (stageEasy.small.length) console.log('   44px 미만:', stageEasy.small.join(' | '));
  if (stageEasy.tinyText.length) console.log('   11px 미만:', stageEasy.tinyText.join(' | '));
  if (stageEasy.clipped.length) console.log('   잘림:', stageEasy.clipped.join(' | '));
  if (stageEasy.overlaps.length) console.log('   겹침:', stageEasy.overlaps.join(' | '));
  if (stageEasy.overX.length) console.log('   넘침요소:', stageEasy.overX.join(' | '));
  console.log(`   난이도 전환 → 어려움 셀칩 ${stageHard.cards[0].chips.filter((c) => c.sel).map((c) => c.text).join(',')} / 보통 셀칩 ${stageNormal.cards[0].chips.filter((c) => c.sel).map((c) => c.text).join(',')} · 로비 난이도 칩 "${homeAfterStage.launchChips[1]}"`);
  console.log(`   출격 → HUD ${inGame.hud ? 'O' : 'X'} · ${inGame.stage} · ${inGame.diff} · 슬롯 ${inGame.slots} → 결과 ${over.open ? 'O' : 'X'} → 홈 칩 ${homeAfterRun.launchChips.join(' / ')} · 버튼 "${homeAfterRun.startSub}"`);
  await page.close();
}
fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ errors, results }, null, 1));
await browser.close();
server.close();
console.log(`\n콘솔·페이지 오류 ${errors.length}건`);
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
