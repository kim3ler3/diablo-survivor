// DARK SURVIVORS — PROJECT 4 PHASE B · 디자인 시스템 계측 감사
//   사용: node scripts/audit-project4-phase-b.mjs [--root dist-debug] [--tag after]
//   확인: 4해상도(1280×800·390×844·360×640·844×390)에서
//     · 홈/전장/일시정지/결과/상점/도전과제/도감/전적/저장/안내/로그인/레벨업 모달의 카드가 화면 안인지
//     · 하단 CTA가 스크롤 없이 보이는지(고정 푸터) · 내부 가로 넘침 · 텍스트 잘림
//     · 11px 미만 글자 수 · 44px 미만 터치 타겟 수(히트 영역 확장 포함)
//   결과: /workspace/reports/diablo-survivor-project4-phase-b/audit-<tag>.json + 콘솔 요약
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-b';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const PORT = Number(arg('--port', 5471));
const VP_FILTER = arg('--vp', 'all');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  const b = fs.readFileSync(f);
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  res.end(b);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4b-${TAG}-${process.pid}`],
  headless: 'shell',
});

const errors = [];
const results = [];
const rows = [];

const page = await browser.newPage();
await page.setCacheEnabled(false);
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('[console] ' + m.text());
});

let VPS = [
  { w: 1280, h: 800, tag: '1280×800', mobile: false, dpr: 1 },
  { w: 390, h: 844, tag: '390×844', mobile: true, dpr: 2 },
  { w: 360, h: 640, tag: '360×640', mobile: true, dpr: 2 },
  { w: 844, h: 390, tag: '844×390', mobile: true, dpr: 1 },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag.replace('×', 'x') === VP_FILTER || v.tag === VP_FILTER);

// 카드/모달 한 번 계측 — 스크롤 전 상태에서 CTA가 보이는지까지 본다
const probeModal = (cardSel, ctaSel) =>
  page.evaluate(
    (cardSel, ctaSel) => {
      const vw = innerWidth;
      const vh = innerHeight;
      const card = document.querySelector(cardSel);
      if (!card) return { missing: true };
      const b = card.getBoundingClientRect();
      const cs = getComputedStyle(card);
      const cta = ctaSel ? document.querySelector(ctaSel) : null;
      const cb = cta ? cta.getBoundingClientRect() : null;
      const vis = (el) => {
        if (!el) return false;
        if (el.closest('.hidden')) return false;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      };
      const hit = cb ? document.elementFromPoint(Math.min(vw - 2, Math.max(1, cb.left + cb.width / 2)), Math.min(vh - 2, Math.max(1, cb.top + cb.height / 2))) : null;
      return {
        rect: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) },
        inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1,
        scroll: `${card.scrollHeight}/${card.clientHeight}`,
        overflowX: card.scrollWidth - card.clientWidth,
        paddingBottom: cs.paddingBottom,
        cta: cb
          ? { sel: ctaSel, t: Math.round(cb.top), b: Math.round(cb.bottom), visible: cb.top >= -1 && cb.bottom <= vh + 1 && cb.left >= -1 && cb.right <= vw + 1, reachable: !!hit && (hit === cta || cta.contains(hit) || hit.closest(ctaSel) === cta), h: Math.round(cb.height) }
          : null,
      };
    },
    cardSel,
    ctaSel
  );

const probeScreen = () =>
  page.evaluate(() => {
    const vw = innerWidth;
    const vh = innerHeight;
    const vis = (el) => {
      if (!el) return false;
      if (el.closest('.hidden')) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };
    const nameOf = (el) => {
      const cls = String(el.className || '').split(' ').filter(Boolean).slice(0, 2).join('.');
      return (el.id ? '#' + el.id : el.tagName.toLowerCase() + (cls ? '.' + cls : '')).slice(0, 42);
    };
    const inScroller = (el) => {
      let p = el.parentElement;
      while (p && p !== document.body) {
        const s = getComputedStyle(p);
        if (/auto|scroll/.test(s.overflowX)) return true;
        p = p.parentElement;
      }
      return false;
    };
    // 가로 넘침
    const overX = [];
    for (const el of document.querySelectorAll('#app *')) {
      if (!vis(el)) continue;
      if (el.closest('.fx-flash, .fx-dark, .fx-vignette, .fx-hurt, .fx-lowhp, .joystick, .hero-card, .sr-only')) continue;
      if (inScroller(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > vw + 1) overX.push(`${nameOf(el)} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    // 세로로 잘린 텍스트
    const clipped = [];
    for (const el of document.querySelectorAll('#screen-home *, #screen-stage *, .modal:not(.hidden) *, .hud *')) {
      if (!vis(el) || el.children.length || el.classList.contains('sr-only')) continue;
      const s = getComputedStyle(el);
      const hy = s.overflowY === 'hidden' || s.overflowY === 'clip';
      if (hy && el.scrollHeight - el.clientHeight > 2 && !(s.webkitLineClamp && s.webkitLineClamp !== 'none')) clipped.push(`${nameOf(el)} ${el.clientHeight}/${el.scrollHeight}`);
    }
    // 11px 미만 글자
    const small = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || !vis(el)) continue;
      seen.add(el);
      if (['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 10.99) small.push({ el: nameOf(el), fs: +fs.toFixed(1), text: t.textContent.trim().slice(0, 20) });
    }
    // 44px 미만 터치 타겟(히트 영역 확장 포함)
    const targets = [...document.querySelectorAll('button, a[href], input, select, [role=button], .hero-card, .diff-btn, .stage-card, .pick-card, .cx-row, .home-steps')].filter(vis);
    const tap = [];
    for (const el of targets) {
      if (el.type === 'file' || el.type === 'hidden') continue;
      const r = el.getBoundingClientRect();
      let w = r.width;
      let h = r.height;
      const ps = getComputedStyle(el, '::before');
      if ((w < 44 || h < 44) && ps && ps.content !== 'none' && (ps.position === 'absolute' || ps.position === 'fixed')) {
        const pw = parseFloat(ps.width);
        const ph = parseFloat(ps.height);
        if (Number.isFinite(pw) && pw > w) w = pw;
        if (Number.isFinite(ph) && ph > h) h = ph;
      }
      if (w < 43.5 || h < 43.5) tap.push({ el: nameOf(el), w: +w.toFixed(1), h: +h.toFixed(1), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 16) });
    }
    const doc = document.documentElement;
    const modalOpen = !!document.querySelector('.modal:not(.hidden)');
    const wrap = modalOpen ? null : document.querySelector('#screen-home:not(.hidden) .home-wrap') || document.querySelector('#screen-stage:not(.hidden) .stage-wrap');
    const startBtn = !modalOpen ? document.querySelector('#btn-start') : null;
    const sb = startBtn && vis(startBtn) ? startBtn.getBoundingClientRect() : null;
    return {
      vw,
      vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      screenFit: wrap ? { h: wrap.scrollHeight, ch: wrap.clientHeight } : null,
      startBtn: sb ? { t: Math.round(sb.top), b: Math.round(sb.bottom), visible: sb.top >= -1 && sb.bottom <= vh + 1 } : null,
      overX: overX.slice(0, 8),
      clipped: clipped.slice(0, 8),
      smallText: small,
      tap,
    };
  });

const fn = () => page.evaluate(() => 1);

async function capture(tag, vp, step, opts = {}) {
  const shot = path.join(OUT, 'shots', `${TAG}-${step}-${vp.tag.replace('×', 'x')}.png`);
  if (opts.image !== false) await page.screenshot({ path: shot });
  return shot;
}

for (const vp of VPS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(350);

  const hasDs = await page.evaluate(() => typeof window.__ds !== 'undefined');
  const settle = async () => {
    await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(90);
  };
  const record = (step, data) => {
    const row = { vp: vp.tag, step, ...data };
    results.push(row);
    const issues = [];
    if (data.overX?.length) issues.push(`가로넘침 ${data.overX.length}`);
    if (data.clipped?.length) issues.push(`텍스트잘림 ${data.clipped.length}`);
    if (data.smallText?.length) issues.push(`<11px ${data.smallText.length}`);
    if (data.tap?.length) issues.push(`<44px ${data.tap.length}`);
    if (data.card && data.card.missing) issues.push('카드없음');
    else if (data.card && !data.card.inside) issues.push('카드화면밖');
    else if (data.card && data.card.overflowX > 1) issues.push(`내부가로 ${data.card.overflowX}`);
    if (data.card?.cta && !data.card.cta.visible) issues.push('CTA스크롤필요');
    if (data.hScroll > 1) issues.push(`문서가로 ${data.hScroll}`);
    if (data.screenFit && data.screenFit.h > data.screenFit.ch + 1) issues.push(`화면세로 ${data.screenFit.h}/${data.screenFit.ch}`);
    if (data.startBtn && !data.startBtn.visible) issues.push('시작버튼화면밖');
    rows.push(`${vp.tag}\t${step}\t${issues.length ? issues.join(' · ') : 'OK'}${data.card ? `\t${JSON.stringify(data.card)}` : ''}`);
    console.log(`[${vp.tag}] ${step.padEnd(12)} ${issues.length ? issues.join(' · ') : 'OK'}`);
  };

  // 1) 홈 (게스트)
  await page.evaluate(() => window.__ds?.ui.show('home'));
  await sleep(260);
  await settle();
  let s = await probeScreen();
  record('home-guest', s);
  await capture('home-guest', vp, 'home-guest');

  // 2) 계정 생성 후 홈(모든 버튼 노출) — 팝업 상태는 감사에서만
  await page.evaluate(() => window.__ds.ui.signup('auditb', 'test1234'));
  await sleep(500);
  await settle();
  s = await probeScreen();
  record('home-account', s);
  await capture('home-account', vp, 'home');

  // 3) 전장 선택
  await page.evaluate(() => window.__ds.ui.show('stage'));
  await sleep(320);
  await settle();
  s = await probeScreen();
  record('stage', s);
  await capture('stage', vp, 'stage');

  // 4) 모달들 — 카드와 대표 CTA
  const modals = [
    ['shop', '#modal-shop .modal-card', '#btn-shop-close'],
    ['challenges', '#modal-challenges .modal-card', '#btn-ch-close'],
    ['codex', '#modal-codex .modal-card', '#btn-codex-close'],
    ['records', '#modal-records .modal-card', '#btn-rec-close'],
    ['storage', '#modal-storage .modal-card', '#btn-st-close'],
    ['guide', '#modal-guide .modal-card', '#guide-next'],
    ['account', '#modal-account .modal-card', '#acct-close'],
  ];
  const openers = {
    shop: '#btn-shop',
    challenges: '#btn-challenges',
    codex: '#btn-codex',
    records: '#btn-records',
    storage: '#btn-storage',
    guide: '#btn-guide',
    account: '#btn-account',
  };
  await page.evaluate(() => window.__ds.ui.show('home'));
  await sleep(240);
  for (const [name, cardSel, ctaSel] of modals) {
    const opened = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden')) return false;
      el.click();
      return true;
    }, openers[name]);
    if (!opened) {
      console.log(`[${vp.tag}] ${name} — 열 수 없음`);
      continue;
    }
    await sleep(420);
    await settle();
    const card = await probeModal(cardSel, ctaSel);
    s = await probeScreen();
    record(name, { ...s, card });
    await capture(name, vp, name);
    await page.evaluate(() => {
      document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      document.querySelectorAll('.modal .modal-card').forEach((c) => (c.scrollTop = 0));
    });
    await sleep(150);
  }

  // 5) 일시정지 — 전투 진입 후
  await page.evaluate(() => {
    window.__ds.ui.show('home');
    window.__ds.ui.setDifficulty('normal');
    window.__ds.ui.selectHero('barbarian');
    window.__ds.ui.startGame('forest');
  });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 15000 });
  await sleep(700);
  await page.evaluate(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelectorAll('.pick-card')[0]?.click();
    g.debug.god();
    ['whirlwind', 'piercer', 'lightningFury'].forEach((id) => g.debug.maxWeapon(id));
    ['projectiles', 'attackPower', 'magnet', 'attackSpeed', 'moveSpeed', 'vitality'].forEach((id) => g.debug.givePassive(id, 1));
    window.__ds.ui.syncHud();
  });
  await sleep(400);
  await settle();
  s = await probeScreen();
  record('play-hud', s);
  await capture('play', vp, 'play');

  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(420);
  await settle();
  let card = await probeModal('#modal-pause .modal-card', '#btn-resume');
  s = await probeScreen();
  record('pause', { ...s, card });
  await capture('pause', vp, 'pause');
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(300);

  // 6) 레벨업(강제) — 초월 카드 포함
  await page.evaluate(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelector('#modal-levelup .pick-card')?.click();
    g.debug.addXp(400);
  });
  await page.waitForFunction(() => !document.querySelector('#modal-levelup').classList.contains('hidden'), { timeout: 8000 }).catch(() => {});
  await sleep(420);
  const lvOpen = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
  if (lvOpen) {
    await settle();
    card = await probeModal('#modal-levelup .modal-card', '#card-list .pick-card');
    s = await probeScreen();
    record('levelup', { ...s, card });
    await capture('levelup', vp, 'levelup');
    await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
    await sleep(300);
  } else console.log(`[${vp.tag}] levelup — 열리지 않음`);

  // 7) 결과 화면
  await page.evaluate(() => window.__ds.game.debug.complete());
  await sleep(900);
  const overOpen = await page.evaluate(() => !document.querySelector('#modal-over').classList.contains('hidden'));
  if (overOpen) {
    await settle();
    card = await probeModal('#modal-over .modal-card', '#btn-retry');
    s = await probeScreen();
    record('over', { ...s, card });
    await capture('over', vp, 'over');
  } else console.log(`[${vp.tag}] over — 열리지 않음`);

  results.push({ vp: vp.tag, step: 'env', hasDs });
  console.log(`[${vp.tag}] window.__ds=${hasDs}`);
  fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, rows, results }, null, 2));
}

await browser.close();
server.close();

const summary = {
  root: ROOT,
  tag: TAG,
  ranAt: new Date().toISOString(),
  errors,
  rows,
  results,
};
fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify(summary, null, 2));
const bad = rows.filter((r) => !r.endsWith('OK') && !r.includes('\tOK'));
console.log(`\n=== ${TAG} · 문제 ${bad.length}행 / 전체 ${rows.length}행 · 콘솔오류 ${errors.length} ===`);
for (const r of bad) console.log(' - ' + r);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));
