// v2.3 메인 메뉴 반응형 레이아웃 — 4해상도 스크린샷 + 겹침/잘림/시작버튼 접근 감사
// 사용: node scripts/shot-layout-v23.mjs before|after [--live]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const tag = process.argv[2] || 'after';
const LIVE = process.argv.includes('--live');
const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const PORT = 5351;
const OUT = LIVE
  ? `/workspace/browser/diablo-survivor-v23-live-${tag}`
  : `/workspace/browser/diablo-survivor-v23-${tag}`;
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
let server = null;
let base = 'https://kim3ler3.github.io/diablo-survivor/';
if (!LIVE) {
  server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  base = `http://127.0.0.1:${PORT}/diablo-survivor/`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-v23-${tag}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1 },
});

const VIEWPORTS = process.env.VPS
  ? process.env.VPS.split(',').map((s) => {
      const [w, h] = s.split('x').map(Number);
      return { name: `${w}x${h}`, w, h, mobile: w < 900 };
    })
  : [
      { name: '390x844', w: 390, h: 844, mobile: true },
      { name: '768x700', w: 768, h: 700, mobile: true },
      { name: '1280x800', w: 1280, h: 800, mobile: false },
      { name: '900x500', w: 900, h: 500, mobile: false },
    ];

const results = [];
const lines = [];
const line = (s) => { lines.push(s); console.log(s); };

const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.setCacheEnabled(false);
await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await sleep(500);

// 홈 화면에서의 레이아웃 감사
const audit = () =>
  page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const q = (s) => document.querySelector(s);
    const home = q('#screen-home');
    const wrap = q('.home-wrap');
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const vis = (el) => {
      if (!el) return false;
      if (el.closest('.hidden')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0.5 && b.height > 0.5;
    };

    // 1) 레이아웃 블록 겹침 (형제 블록끼리, 서로 포함 관계 아닌 것)
    const blockSel = [
      '.account-bar', '.home-head', '.home-select-label', '.hero-list', '.hero-detail',
      '.home-arsenal', '.diff-select', '.home-steps', '.home-foot',
      '.home-record', '.home-hint', '.diff-label', '.diff-btns',
    ];
    const blocks = [];
    for (const sel of blockSel) {
      const el = q(sel);
      if (el && vis(el)) blocks.push({ sel, el, r: rect(el) });
    }
    const overlaps = [];
    const eps = 1.5;
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i], b = blocks[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
        const oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
        if (ox > eps && oy > eps) {
          overlaps.push(`${a.sel} ∩ ${b.sel} = ${Math.round(ox)}×${Math.round(oy)}px`);
        }
      }
    }
    // 카드/버튼 내부 겹침도
    const cards = [...document.querySelectorAll('#hero-list .hero-card')].filter(vis);
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const a = rect(cards[i]), b = rect(cards[j]);
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > eps && oy > eps) overlaps.push(`hero-card#${i} ∩ hero-card#${j} = ${Math.round(ox)}×${Math.round(oy)}px`);
      }
    }
    const diffs = [...document.querySelectorAll('#diff-btns .diff-btn')].filter(vis);
    for (let i = 0; i < diffs.length; i++) {
      for (let j = i + 1; j < diffs.length; j++) {
        const a = rect(diffs[i]), b = rect(diffs[j]);
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > eps && oy > eps) overlaps.push(`diff-btn#${i} ∩ diff-btn#${j} = ${Math.round(ox)}×${Math.round(oy)}px`);
      }
    }

    // 2) 텍스트/영웅상세 잘림 — 넘치는 오버플로를 가진 요소 탐지
    const clipped = [];
    const textHolders = [...document.querySelectorAll('#screen-home *')].filter((el) => {
      if (!vis(el)) return false;
      if (el.children.length > 0) {
        // 자식 있는 컨테이너는 건너뛰고 텍스트/미디어 요소만
        return ['IMG'].includes(el.tagName);
      }
      return (el.textContent || '').trim().length > 0;
    });
    for (const el of textHolders) {
      const cs = getComputedStyle(el);
      const ovX = cs.overflowX;
      const ovY = cs.overflowY;
      const hideX = ovX === 'hidden' || ovX === 'clip' || cs.textOverflow === 'ellipsis';
      const hideY = ovY === 'hidden' || ovY === 'clip';
      const dx = el.scrollWidth - el.clientWidth;
      const dy = el.scrollHeight - el.clientHeight;
      const b = rect(el);
      const outOfWin = b.l < -1 || b.t < -1 || b.r > vw + 1 || b.b > vh + 1;
      const name = `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').filter(Boolean).join('.') || '(none)'}`;
      if ((hideX && dx > 1) || (hideY && dy > 1)) clipped.push(`${name} "${(el.textContent || '').slice(0, 18)}" ${dx > 1 ? 'x+' + dx : ''}${dy > 1 ? ' y+' + dy : ''}`);
    }
    // 영웅 상세가 상세 박스 밖으로 삐져나오는지
    const detail = q('.hero-detail');
    if (detail && vis(detail)) {
      const dr = rect(detail);
      for (const child of [...detail.children]) {
        if (!vis(child)) continue;
        const b = rect(child);
        if (b.l < dr.l - 1 || b.t < dr.t - 1 || b.r > dr.r + 1 || b.b > dr.b + 1) {
          clipped.push(`hero-detail 자식 초과: .${(child.className || '').toString()} ${Math.round(b.l)},${Math.round(b.t)} ${Math.round(b.w)}x${Math.round(b.h)} / box ${Math.round(dr.l)},${Math.round(dr.t)} ${Math.round(dr.w)}x${Math.round(dr.h)}`);
        }
      }
    }

    // 3) 홈 블록이 뷰포트를 넘는지 (자동 스크롤 컨테이너 허용 범위)
    const outOfViewport = [];
    for (const sel of ['.account-bar', '.home-head', '.hero-list', '.hero-detail', '.home-arsenal', '.diff-select', '.home-steps', '.home-foot', '#btn-start']) {
      const el = q(sel);
      if (!el || !vis(el)) continue;
      const b = rect(el);
      if (b.l < -1 || b.r > vw + 1) outOfViewport.push(`${sel} 가로 ${Math.round(b.l)}..${Math.round(b.r)} (vw ${vw})`);
    }

    // 4) 스크롤 가능 범위
    const wr = wrap ? rect(wrap) : null;
    const scrollable = wrap ? wrap.scrollHeight - wrap.clientHeight : 0;
    let kidsBottom = 0;
    if (wrap) {
      for (const c of [...wrap.children]) {
        if (!vis(c)) continue;
        const b = rect(c);
        kidsBottom = Math.max(kidsBottom, Math.round(b.b - wr.t));
      }
    }

    // 5) 시작 버튼 도달성: 스크롤 컨테이너 안에서 완전히 보이게 스크롤되는가
    const btn = q('#btn-start');
    let startReach = { ok: false, info: '' };
    if (btn && vis(btn)) {
      if (wrap) wrap.scrollTop = btn.offsetTop - (wrap.clientHeight - btn.offsetHeight) / 2;
      else btn.scrollIntoView({ block: 'center' });
      const b = btn.getBoundingClientRect();
      const inWin = b.top >= -1 && b.bottom <= vh + 1 && b.left >= -1 && b.right <= vw + 1;
      const cx = Math.min(vw - 2, Math.max(1, b.left + b.width / 2));
      const cy = Math.min(vh - 2, Math.max(1, b.top + b.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      const hitBtn = hit && (hit === btn || btn.contains(hit));
      const cs = getComputedStyle(btn);
      startReach = {
        ok: inWin && hitBtn && cs.pointerEvents !== 'none',
        info: `rect ${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)} / inWin=${inWin} hit=${hit ? hit.tagName + '.' + (hit.className || '') : 'none'} hitBtn=${hitBtn} pe=${cs.pointerEvents}`,
      };
      wrap && (wrap.scrollTop = 0);
    } else {
      startReach = { ok: false, info: '버튼 미표시' };
    }

    // 사이드 이펙트 없는 가로 스크롤
    const docScrollX = document.documentElement.scrollWidth;

    return {
      vw, vh, docScrollX,
      overlaps, clipped, outOfViewport,
      scrollable: Math.round(scrollable),
      maxScroll: wrap ? Math.max(Math.round(wrap.scrollHeight - wrap.clientHeight), kidsBottom - Math.round(wrap.clientHeight)) : 0,
      kidsBottom,
      scrollTop: wrap ? Math.round(wrap.scrollTop) : -1,
      wrapH: wr ? Math.round(wr.h) : 0,
      wrapScrollH: wrap ? Math.round(wrap.scrollHeight) : 0,
      startReach,
      blocks: blocks.map((b) => `${b.sel} ${Math.round(b.r.t)}~${Math.round(b.r.b)}`),
      widths: { heroList: q('.hero-list') ? Math.round(rect(q('.hero-list')).w) : 0 },
    };
  });

async function runViewport(vp) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await page.evaluate(() => { window.__ds.ui.toHome(); });
  await sleep(300);
  await page.evaluate(() => { const w = document.querySelector('.home-wrap'); if (w) w.scrollTop = 0; window.scrollTo(0, 0); });
  await sleep(300);
  const shotBase = `${OUT}/${tag}-home-${vp.name}`;
  await page.screenshot({ path: `${shotBase}.png` });
  const topInfo = await page.evaluate(() => { const w = document.querySelector('.home-wrap'); return w ? w.scrollTop : -1; });
  const a = await audit();
  a.scrollTopAtShot = topInfo;
  const extra = [];
  if (a.scrollable > 2 || a.maxScroll > 2) {
    await page.evaluate(() => { const w = document.querySelector('.home-wrap'); w.scrollTop = w.scrollHeight; });
    await sleep(250);
    await page.screenshot({ path: `${shotBase}-scrolled.png` });
    extra.push(`${shotBase}-scrolled.png`);
    await page.evaluate(() => { const w = document.querySelector('.home-wrap'); w.scrollTop = 0; });
    await sleep(120);
  }
  // 전체 높이 캡처(스크롤 컨테이너를 일시적으로 펼쳐 전체 메뉴를 한 장에)
  const fullPath = `${shotBase}-full.png`;
  await page.evaluate(() => {
    const w = document.querySelector('.home-wrap');
    if (!w) return;
    w.dataset.prevOverflow = w.style.overflowY;
    w.style.overflowY = 'visible';
    w.style.height = 'auto';
    const home = document.querySelector('#screen-home');
    home.style.overflow = 'visible';
    home.style.alignItems = 'flex-start';
    document.body.style.overflow = 'visible';
  });
  await sleep(200);
  const fullH = await page.evaluate(() => Math.ceil(document.querySelector('.home-wrap').scrollHeight));
  await page.setViewport({ width: vp.w, height: Math.min(4000, Math.max(vp.h, fullH + 40)), deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await sleep(300);
  await page.screenshot({ path: fullPath });
  await page.evaluate(() => {
    const w = document.querySelector('.home-wrap');
    const home = document.querySelector('#screen-home');
    if (w) { w.style.overflowY = ''; w.style.height = ''; }
    home.style.overflow = '';
    home.style.alignItems = '';
    document.body.style.overflow = '';
  });
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await sleep(250);

  const ok = a.overlaps.length === 0 && a.clipped.length === 0 && a.outOfViewport.length === 0 && a.startReach.ok;
  line(`\n===== ${vp.name} (${vp.w}×${vp.h}) =====`);
  line(`${ok ? 'PASS' : 'FAIL'} 겹침 ${a.overlaps.length}건`);
  a.overlaps.forEach((o) => line(`   · ${o}`));
  line(`${a.clipped.length === 0 ? 'PASS' : 'FAIL'} 텍스트/상세 잘림 ${a.clipped.length}건`);
  a.clipped.slice(0, 12).forEach((o) => line(`   · ${o}`));
  line(`${a.outOfViewport.length === 0 ? 'PASS' : 'FAIL'} 가로 넘침 ${a.outOfViewport.length}건`);
  a.outOfViewport.forEach((o) => line(`   · ${o}`));
  line(`${a.startReach.ok ? 'PASS' : 'FAIL'} 시작 버튼 접근 — ${a.startReach.info}`);
  line(`   스크롤 여유 ${a.scrollable}px (wrap ${a.wrapH} / content ${a.wrapScrollH})`);
  line(`   블록: ${a.blocks.join(' | ')}`);
  line(`   SHOT ${shotBase}.png${a.scrollable > 2 ? ` (+ ${shotBase}-scrolled.png)` : ''} (+ ${fullPath})`);
  results.push({ vp: vp.name, ok, ...a, shots: [`${shotBase}.png`, ...extra, fullPath] });
  return results[results.length - 1];
}

// ---------- 4해상도 감사 ----------
for (const vp of VIEWPORTS) await runViewport(vp);

// ---------- 영웅 전환 확인 (아마존 → 소서리스) ----------
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await sleep(300);
const heroSwitch = await page.evaluate(async () => {
  const snap = () => ({
    hero: document.querySelector('#hero-list .hero-card.sel')?.dataset.hero,
    name: document.querySelector('#hero-detail .hd-name')?.textContent.replace(/\s+/g, ' ').trim(),
    perk: document.querySelector('#hero-detail .hd-perk')?.textContent.trim(),
    skills: [...document.querySelectorAll('#hero-detail .hd-skill b')].map((b) => b.textContent),
    start: document.querySelector('#hero-detail .hd-skill.start b')?.textContent,
    evo: [...document.querySelectorAll('#home-arsenal .arsenal-chip b')].map((b) => b.textContent),
    arsenalLabel: document.querySelector('.arsenal-label')?.textContent.trim(),
    bars: [...document.querySelectorAll('#hero-detail .hd-bar em')].map((e) => e.style.width),
  });
  const out = [];
  const ids = [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero);
  for (const id of ids) {
    document.querySelector(`#hero-list .hero-card[data-hero="${id}"]`).click();
    await new Promise((r) => setTimeout(r, 120));
    out.push({ id, ...snap() });
  }
  // 아마존으로 복귀
  document.querySelector('#hero-list .hero-card[data-hero="amazon"]').click();
  await new Promise((r) => setTimeout(r, 120));
  return out;
});
const seen = new Set(heroSwitch.map((h) => h.name));
const allFilled = heroSwitch.every((h) => h.hero === h.id && h.name && h.name.length > 1 && h.skills.length >= 2 && h.evo.length >= 1);
line(`\n===== 영웅 전환 (${heroSwitch.length}명) =====`);
line(`${allFilled && seen.size === heroSwitch.length ? 'PASS' : 'FAIL'} 상세·능력치·스킬·초월 칩 갱신`);
heroSwitch.forEach((h) => line(`   · ${h.id} → ${h.name} | 스킬 ${h.skills.join('/')} | 시작 ${h.start} | 초월 ${h.evo.join('/')} | bar ${h.bars.join(',')}`));
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.evaluate(() => document.querySelector('#hero-list .hero-card[data-hero="sorceress"]').click());
await sleep(300);
await page.screenshot({ path: `${OUT}/${tag}-home-1280x800-sorceress.png` });
line(`   SHOT ${OUT}/${tag}-home-1280x800-sorceress.png`);

// ---------- 게임 시작 버튼 동작(회귀 없음) ----------
const beforePhase = await page.evaluate(() => window.__ds.game.phase);
await page.evaluate(() => document.querySelector('#btn-start').click());
await sleep(500);
const afterStart = await page.evaluate(() => ({
  stageScreen: !document.querySelector('#screen-stage').classList.contains('hidden'),
  homeHidden: document.querySelector('#screen-home').classList.contains('hidden'),
  heroLine: document.querySelector('#stage-hero-line')?.textContent.trim(),
}));
line(`\n${afterStart.stageScreen && afterStart.homeHidden ? 'PASS' : 'FAIL'} 시작 버튼 → 전장 선택 화면 (menu ${beforePhase} → stage)`);
line(`   ${afterStart.heroLine}`);
await page.screenshot({ path: `${OUT}/${tag}-stage-1280x800.png` });
await page.evaluate(() => window.__ds.ui.toHome());
await sleep(300);

line(`\n콘솔 에러 ${errs.length}건 ${errs.length ? '— ' + errs.slice(0, 3).join(' | ') : ''}`);
const allOk = results.every((r) => r.ok) && allFilled && afterStart.stageScreen && errs.length === 0;
line(`\n결과: ${allOk ? 'ALL PASS' : 'FAIL 있음'}  (${results.filter((r) => r.ok).length}/${results.length} 해상도)`);

fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ tag, live: LIVE, results, heroSwitch, afterStart, errs, allOk }, null, 2));
fs.writeFileSync(`${OUT}/report.txt`, lines.join('\n'));
console.log(`\n보고서: ${OUT}/report.txt`);
await browser.close();
if (server) server.close();
if (!allOk) process.exitCode = 1;
