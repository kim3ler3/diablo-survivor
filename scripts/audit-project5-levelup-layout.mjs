// DARK SURVIVORS — PROJECT 5 PHASE C · 레벨업 방식 설정 블록 포함 전 화면 통합 감사
//  (PROJECT 4 PHASE H 감사기를 같은 기준으로 재사용 — 결과 폴더만 PHASE C 로 분리)
//   사용: node scripts/audit-project4-phase-h.mjs [--root dist|dist-debug] [--tag prod|dbg] [--vp all|390x844|...] [--port 5492]
//   확인: 6해상도(1280×800·1024×768·768×700·390×844·360×640·844×390)에서
//     로비(게스트/계정) · 로그인(오류) · 영웅 3직업 · 난이도 · 전장 · 강화소 · 도전과제 · 도감(무기/잠금/상세/초월/패시브)
//     · 계정 · 저장 · 설정 · 안내 5단계 · 인게임 HUD · 레벨업 · 보물상자(초월) · 보스 HUD · 일시정지(설정)
//     · 나가기 확인 · 결과(철수·승리·패배) · 전적
//     각 화면마다: 화면 이탈 0 · 겹침 0 · 가로 넘침 0 · 44px 미만 터치 타겟 0 · 11px 미만 글자 0 · 카드 스크롤/CTA 도달
//   결과: /workspace/reports/diablo-survivor-project4-final/audit-<tag>.json · shots/<tag>-<step>-<vp>.png
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const ROOT = path.resolve(arg('--root', '/workspace/drafts/diablo-survivor/dist'));
const TAG = arg('--tag', ROOT.includes('dist-debug') ? 'dbg' : 'prod');
const OUT = '/workspace/reports/diablo-survivor-project5-levelup/audit';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const PORT = Number(arg('--port', 5492));
const VP_FILTER = arg('--vp', 'all');
const SHOTS = arg('--shots', '1') !== '0';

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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4h-${TAG}-${process.pid}`],
  headless: 'shell',
});

const errors = [];
let vpErrors = [];
const rows = [];
const results = [];

const page = await browser.newPage();
await page.setCacheEnabled(false);
page.on('pageerror', (e) => vpErrors.push('[pageerror] ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') vpErrors.push('[console] ' + m.text());
});

let VPS = [
  { w: 1280, h: 800, tag: '1280×800', mobile: false, dpr: 1 },
  { w: 1024, h: 768, tag: '1024×768', mobile: false, dpr: 1 },
  { w: 768, h: 700, tag: '768×700', mobile: true, dpr: 2 },
  { w: 390, h: 844, tag: '390×844', mobile: true, dpr: 2 },
  { w: 360, h: 640, tag: '360×640', mobile: true, dpr: 2 },
  { w: 844, h: 390, tag: '844×390', mobile: true, dpr: 1 },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag.replace('×', 'x') === VP_FILTER || v.tag === VP_FILTER);

// ---------- 계측 ----------
const PROBE = ({ scopeSel, containers, cardSel, ctaSel }) => {
  const vw = innerWidth;
  const vh = innerHeight;
  const scope = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!scope) return { missingScope: scopeSel };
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
    const txt = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}${txt ? ' "' + txt + '"' : ''}`.slice(0, 54);
  };
  const scroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (['auto', 'scroll'].includes(s.overflowY) || ['auto', 'scroll'].includes(s.overflowX)) return true;
    }
    return false;
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (['hidden', 'clip'].includes(s.overflowX) || ['hidden', 'clip'].includes(s.overflow)) return true;
    }
    return false;
  };
  // 가로 넘침 / 화면 이탈
  const overX = [];
  const outView = [];
  for (const el of scope.querySelectorAll('*')) {
    if (!vis(el)) continue;
    if (el.tagName === 'CANVAS' || el.closest('.fx-flash, .fx-dark, .fx-vignette, .fx-hurt, .fx-lowhp, .joystick, .sr-only')) continue;
    if (el.closest('.hidden')) continue;
    if (scroller(el) || clippedByAncestor(el)) continue;
    const s = getComputedStyle(el);
    if (s.position === 'fixed' && !el.closest('.modal, #hud')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.left < -1 || r.right > vw + 1) overX.push(`${nameOf(el)} ${Math.round(r.left)}..${Math.round(r.right)}/${vw}`);
    // 완전히 화면 밖(위/아래)인데 보이는 요소 — 고정 요소·스크롤 컨테이너 안은 제외
    if (!el.closest('.modal') && !el.closest('#hud') && !scroller(el) && (r.bottom < -2 || r.top > vh + 2)) outView.push(`${nameOf(el)} t${Math.round(r.top)}`);
  }
  // 세로로 잘린 텍스트
  const clipped = [];
  for (const el of scope.querySelectorAll('*')) {
    if (!vis(el) || el.children.length || el.classList.contains('sr-only')) continue;
    const s = getComputedStyle(el);
    const hy = s.overflowY === 'hidden' || s.overflowY === 'clip';
    if (hy && el.scrollHeight - el.clientHeight > 2 && !(s.webkitLineClamp && s.webkitLineClamp !== 'none')) clipped.push(`${nameOf(el)} ${el.clientHeight}/${el.scrollHeight}`);
  }
  // 11px 미만 글자
  const small = [];
  const seen = new Set();
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || !vis(el)) continue;
    seen.add(el);
    if (['SCRIPT', 'STYLE', 'CANVAS', 'OPTION'].includes(el.tagName)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 10.99) small.push({ el: nameOf(el).slice(0, 30), fs: +fs.toFixed(1), text: t.textContent.trim().slice(0, 16) });
  }
  // 44px 미만 터치 타겟 (히트 영역 확장 ::before 포함)
  const targets = [...scope.querySelectorAll('button, a[href], input, select, textarea, [role=button], .hero-card, .diff-btn, .stage-card, .pick-card, .cx-row, .home-steps, .codex-tab, .ch-tab, .dmg-mode-btn, .audio-mute')].filter(vis);
  const tap = [];
  for (const el of targets) {
    if (el.type === 'file' || el.type === 'hidden') continue;
    if (el.classList.contains('sr-only')) continue;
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
    if (w < 43.5 || h < 43.5) tap.push({ el: nameOf(el), w: +w.toFixed(1), h: +h.toFixed(1) });
  }
  // 형제 블록 겹침 (흐름 배치 컨테이너의 직계 자식끼리 · sticky 제외)
  const overlaps = [];
  for (const csel of containers || []) {
    const box = document.querySelector(csel);
    if (!box) continue;
    const kids = [...box.children].filter((x) => vis(x) && !x.classList.contains('hidden'));
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i];
        const b = kids[j];
        const pa = getComputedStyle(a).position;
        const pb = getComputedStyle(b).position;
        if (pa === 'sticky' || pb === 'sticky') continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (ix > 1.5 && iy > 1.5) overlaps.push(`${nameOf(a).slice(0, 24)}×${nameOf(b).slice(0, 24)} ${Math.round(ix)}×${Math.round(iy)}`);
      }
    }
  }
  // 모달 카드
  let card = null;
  if (cardSel) {
    const c = document.querySelector(cardSel);
    if (!c) card = { missing: true };
    else {
      const cr = c.getBoundingClientRect();
      const cs = getComputedStyle(c);
      if (cs.display === 'none' || cs.visibility === 'hidden' || c.closest('.hidden') || cr.width < 1 || cr.height < 1) card = { hidden: true };
      else {
      const b = c.getBoundingClientRect();
      const cta = ctaSel ? document.querySelector(ctaSel) : null;
      const cb = cta ? cta.getBoundingClientRect() : null;
      const hit = cb ? document.elementFromPoint(Math.min(vw - 2, Math.max(1, cb.left + cb.width / 2)), Math.min(vh - 2, Math.max(1, cb.top + cb.height / 2))) : null;
      card = {
        rect: { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom) },
        inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1,
        scroll: c.scrollHeight - c.clientHeight,
        overflowX: c.scrollWidth - c.clientWidth,
        cta: cb
          ? { h: Math.round(cb.height), top: Math.round(cb.top), visible: cb.top >= -1 && cb.bottom <= vh + 1 && cb.left >= -1 && cb.right <= vw + 1, reachable: !!hit && (hit === cta || cta.contains(hit) || hit.closest(ctaSel) === cta) }
          : null,
      };
      }
    }
  }
  // 화면 고정 틀(세로 스크롤)
  const wrap = scope.querySelector('.home-wrap, .stage-wrap');
  const fit = wrap ? { h: wrap.scrollHeight, ch: wrap.clientHeight } : null;
  const uiState = {
    home: !document.querySelector('#screen-home')?.classList.contains('hidden'),
    stage: !document.querySelector('#screen-stage')?.classList.contains('hidden'),
    hud: !document.querySelector('#hud')?.classList.contains('hidden'),
    modals: [...document.querySelectorAll('.modal:not(.hidden)')].map((m) => m.id),
    phase: window.__ds?.game?.phase || null,
  };
  return {
    vw,
    vh,
    uiState,
    docX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw,
    docY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - vh,
    fit,
    card,
    overX: overX.slice(0, 6),
    outView: outView.slice(0, 6),
    clipped: clipped.slice(0, 6),
    smallText: small,
    tap: tap.slice(0, 10),
    overlaps: overlaps.slice(0, 6),
  };
};

const record = (vp, step, data, facts) => {
  const issues = [];
  if (data.missingScope) issues.push('scope없음');
  if (data.card?.missing) issues.push('카드없음');
  else if (data.card?.hidden) issues.push('카드숨김');
  else if (data.card && !data.card.inside) issues.push('카드화면밖');
  else if (data.card && data.card.overflowX > 1) issues.push(`내부가로 ${data.card.overflowX}`);
  if (data.card?.cta && !data.card.cta.visible) issues.push('CTA스크롤필요');
  if (data.card?.cta && !data.card.cta.reachable) issues.push('CTA가려짐');
  if (data.docX > 1) issues.push(`문서가로 ${data.docX}`);
  if (data.overX?.length) issues.push(`가로넘침 ${data.overX.length}`);
  if (data.outView?.length) issues.push(`화면이탈 ${data.outView.length}`);
  if (data.clipped?.length) issues.push(`텍스트잘림 ${data.clipped.length}`);
  if (data.smallText?.length) issues.push(`<11px ${data.smallText.length}`);
  if (data.tap?.length) issues.push(`<44px ${data.tap.length}: ${data.tap.slice(0, 3).map((x) => x.el.split(' ')[0] + ' ' + x.w + '×' + x.h).join(',')}`);
  if (data.overlaps?.length) issues.push(`겹침 ${data.overlaps.length}: ${data.overlaps.slice(0, 2).join(' / ')}`);
  if (data.fit && data.fit.h > data.fit.ch + 1) issues.push(`화면세로 ${data.fit.h}/${data.fit.ch}`);
  for (const [k, v] of Object.entries(facts || {})) if (v) issues.push(`${k}: ${v}`);
  rows.push({ mode: TAG, vp: vp.tag, step, issues, ...data, facts: facts || null });
  console.log(`[${vp.tag}] ${step.padEnd(20)} ${issues.length ? issues.join(' · ') : 'OK'}`);
  return issues;
};

const capture = async (vp, step) => {
  if (!SHOTS) return;
  await page.evaluate(() => { try { document.getAnimations().forEach((a) => a.finish()); } catch {} });
  await sleep(70);
  await page.screenshot({ path: path.join(OUT, 'shots', `${TAG}-${step}-${vp.tag.replace('×', 'x')}.png`) });
};

const settle = async () => {
  await page.evaluate(
    () => new Promise((r) => {
      requestAnimationFrame(() => {
        try { document.getAnimations().forEach((a) => a.finish()); } catch {}
        requestAnimationFrame(() => { window.scrollTo(0, 0); r(1); });
      });
    })
  );
  await sleep(60);
};

const step = async (vp, name, opts = {}, facts = null) => {
  await settle();
  const data = await page.evaluate(PROBE, {
    scopeSel: opts.scope || '#app',
    containers: opts.containers || [],
    cardSel: opts.cardSel || null,
    ctaSel: opts.ctaSel || null,
  });
  const issues = record(vp, name, data, facts);
  if (opts.shot !== false) await capture(vp, name);
  return { data, issues };
};

const click = async (sel) => {
  const ok = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || el.classList.contains('hidden')) return false;
    el.click();
    return true;
  }, sel);
  return ok;
};

const waitFor = (sel, ms = 15000) =>
  page.waitForFunction((s) => { const e = document.querySelector(s); return e && !e.classList.contains('hidden'); }, { timeout: ms }, sel).catch(() => false);

const clearLevelups = async (max = 10) => {
  for (let i = 0; i < max; i++) {
    const open = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (!open) return true;
    await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
    await sleep(240);
  }
  return false;
};

const seedAccount = async () => {
  await page.evaluate(() => {
    const A = window.__ds.account;
    A.settleRun({ runId: 'h-a1', stage: 'forest', difficulty: 'normal', pct: 100, victory: true, kills: 640, level: 24, time: 178, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }, { id: 'piercer', lv: 4 }, { id: 'whirlwind', lv: 3 }], passives: { projectiles: 2, attackPower: 1 }, bosses: ['andariel', 'duriel', 'diablo'] });
    A.settleRun({ runId: 'h-a2', stage: 'hell', difficulty: 'hard', pct: 72, victory: false, kills: 410, level: 19, time: 140, hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 4 }], passives: { attackPower: 1 }, bosses: ['mephisto'] });
    A.settleRun({ runId: 'h-a3', stage: 'cow', difficulty: 'easy', pct: 100, victory: true, kills: 512, level: 21, time: 165, hero: 'barbarian', weapons: [{ id: 'doubleThrow', lv: 3 }], passives: { vitality: 1 }, bosses: [] });
    A.buyUpgrade('atk', 3);
    window.__ds.ui.accountUi();
  });
  await sleep(300);
};

const startRun = async (hero = 'amazon', stage = 'forest') => {
  await page.evaluate(() => window.__ds.ui.show('home'));
  await sleep(180);
  await click(`.hero-card[data-hero="${hero}"]`);
  await sleep(120);
  await click('#btn-start');
  await sleep(400);
  await click(`#stage-list .stage-card[data-stage="${stage}"]`);
  const ok = await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 }).then(() => true).catch(() => false);
  await sleep(650);
  return ok;
};

const AUDIT_FILE = path.join(OUT, `audit-${TAG}.json`);
const mine = new Set(VPS.map((v) => v.tag));
let carried = { rows: [], results: [], errors: [], vpErrors: {} };
try {
  const prev = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf8'));
  carried = {
    rows: (prev.rows || []).filter((r) => !mine.has(r.vp)),
    results: (prev.results || []).filter((r) => !mine.has(r.vp)),
    errors: prev.errors || [],
    vpErrors: prev.vpErrors || {},
  };
} catch {}
for (const r of carried.rows) rows.push(r);
for (const r of carried.results) results.push(r);
for (const e of carried.errors) errors.push(e);

const save = (vpErrorsMap) => {
  fs.writeFileSync(AUDIT_FILE, JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, vpErrors: { ...carried.vpErrors, ...vpErrorsMap }, results, rows }, null, 2));
};

const vpErrorsMap = {};
let hasDs = false;

for (const vp of VPS) {
  vpErrors = [];
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(420);
  hasDs = await page.evaluate(() => typeof window.__ds !== 'undefined');
  const dbg = hasDs;
  results.push({ mode: TAG, vp: vp.tag, hasDs });
  const H = { scope: '#screen-home', containers: ['#screen-home .home-wrap', '#screen-home .home-main', '#screen-home .home-detail-col', '#screen-home .home-bottom', '#hero-list', '#diff-btns'] };

  // 1) 로비(게스트)
  await page.evaluate(() => window.__ds?.ui.show('home'));
  await sleep(240);
  await step(vp, 'home-guest', H);

  // 2) 로그인 모달 + 오류
  await click('#btn-login');
  await sleep(320);
  await step(vp, 'login', { scope: '#app', cardSel: '#modal-account .modal-card', ctaSel: '#acct-submit' });
  await page.evaluate(() => {
    document.querySelector('#acct-id').value = '없는사용자';
    document.querySelector('#acct-pw').value = 'wrong';
    document.querySelector('#acct-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
  await sleep(480);
  const loginMsg = await page.evaluate(() => (document.querySelector('#acct-msg').textContent || '').trim());
  await step(vp, 'login-error', { scope: '#app', cardSel: '#modal-account .modal-card', ctaSel: '#acct-submit' }, { 오류문구없음: loginMsg ? '' : '있음' });
  await click('#acct-close');
  await sleep(220);

  // 3) 회원가입 후 로비(계정)
  await page.evaluate(() => {
    document.querySelector('#btn-login').click();
  });
  await sleep(240);
  await page.evaluate(() => document.querySelector('#acct-switch').click());
  await sleep(180);
  const who = await page.evaluate(() => {
    document.querySelector('#acct-id').value = 'h' + Math.floor(Math.random() * 900 + 100);
    document.querySelector('#acct-pw').value = 'test1234';
    document.querySelector('#acct-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    return document.querySelector('#acct-id').value;
  });
  await sleep(650);
  if (dbg) await seedAccount();
  await page.evaluate(() => window.__ds?.ui.show('home'));
  await sleep(260);
  await step(vp, 'home-account', H);

  // 4) 영웅 3직업 선택·상세
  for (const h of ['barbarian', 'sorceress', 'amazon']) {
    await click(`.hero-card[data-hero="${h}"]`);
    await sleep(320);
    await step(vp, `hero-${h}`, H, { 상세없음: (await page.evaluate(() => document.querySelector('#hero-detail').textContent.trim().length > 40)) ? '' : '있음' });
  }

  // 5) 난이도 3단계
  for (const d of ['easy', 'normal', 'hard']) {
    await page.evaluate((dd) => document.querySelector(`#diff-btns .diff-btn[data-diff="${dd}"]`).click(), d);
    await sleep(200);
  }
  await step(vp, 'difficulty-hard', H);
  await page.evaluate(() => document.querySelector('#diff-btns .diff-btn[data-diff="normal"]').click());
  await sleep(150);

  // 6) 설정(로비에서 열기) → 모달
  await click('#btn-settings');
  await sleep(360);
  await step(vp, 'settings', { scope: '#app', cardSel: '#modal-pause .pause-card', ctaSel: '#btn-resume' });
  await page.evaluate(() => document.querySelector('#modal-pause .pause-card').scrollTo(0, 99999));
  await page.evaluate(() => { const c = document.querySelector('#modal-pause .pause-card'); c.scrollTop = c.scrollHeight; });
  await sleep(220);
  await step(vp, 'settings-bottom', { scope: '#app', cardSel: '#modal-pause .pause-card', ctaSel: '#btn-resume' });
  await click('#btn-resume');
  await sleep(260);

  // 7) 전장 선택
  await click('#btn-start');
  await sleep(520);
  await step(vp, 'stage', { scope: '#screen-stage', containers: ['#screen-stage .stage-wrap', '#stage-list'] }, { 카드수: (await page.evaluate(() => document.querySelectorAll('#stage-list .stage-card').length === 3)) ? '' : '3아님' });
  const stageShot = true;
  if (stageShot) { /* 캡처는 step에서 처리 */ }
  await click('#btn-stage-back');
  await sleep(320);

  // 8) 강화소
  await click('#btn-shop');
  await sleep(420);
  await step(vp, 'shop', { scope: '#app', cardSel: '#modal-shop .modal-card', ctaSel: '#btn-shop-close' }, { 항목수: (await page.evaluate(() => document.querySelectorAll('#shop-list .shop-row, #shop-list > *').length)) ? '' : '없음' });
  await page.evaluate(() => { const c = document.querySelector('#modal-shop .modal-card'); c.scrollTop = c.scrollHeight; });
  await sleep(240);
  await step(vp, 'shop-bottom', { scope: '#app', cardSel: '#modal-shop .modal-card', ctaSel: '#btn-shop-close' });
  await page.evaluate(() => { document.querySelector('#modal-shop .modal-card').scrollTop = 0; });
  await click('#btn-shop-close');
  await sleep(220);

  // 9) 도전과제
  await click('#btn-challenges');
  await sleep(420);
  await step(vp, 'challenges', { scope: '#app', cardSel: '#modal-challenges .modal-card', ctaSel: '#btn-ch-close' }, { 탭4개: (await page.evaluate(() => document.querySelectorAll('#ch-tabs .ch-tab').length === 4)) ? '' : '아님' });
  for (const f of ['claim', 'done', 'locked']) {
    await page.evaluate((ff) => document.querySelector(`#ch-tabs .ch-tab[data-filter="${ff}"]`).click(), f);
    await sleep(240);
  }
  await step(vp, 'challenges-locked', { scope: '#app', cardSel: '#modal-challenges .modal-card', ctaSel: '#btn-ch-close' });
  await page.evaluate(() => { const c = document.querySelector('#modal-challenges .modal-card'); c.scrollTop = c.scrollHeight; });
  await sleep(240);
  await step(vp, 'challenges-bottom', { scope: '#app', cardSel: '#modal-challenges .modal-card', ctaSel: '#btn-ch-close' });
  await page.evaluate(() => { document.querySelector('#modal-challenges .modal-card').scrollTop = 0; });
  await click('#btn-ch-close');
  await sleep(220);

  // 10) 도감 — 무기 / 잠긴 상세 / 발견 상세 / 초월 / 패시브
  await click('#btn-codex');
  await sleep(480);
  const codexFacts = await page.evaluate(() => ({
    rows: document.querySelectorAll('#codex-list .cx-row').length,
    locked: document.querySelectorAll('#codex-list .cx-row.locked').length,
    groups: document.querySelectorAll('#codex-list .cx-group').length,
    count: (document.querySelector('#codex-count b')?.textContent || '').trim(),
  }));
  await step(vp, 'codex-weapons', { scope: '#app', cardSel: '#modal-codex .modal-card', ctaSel: '#btn-codex-close' }, { 칸18: codexFacts.rows === 18 ? '' : String(codexFacts.rows) });
  const hasLocked = await page.evaluate(() => !!document.querySelector('#codex-list .cx-row.locked'));
  if (hasLocked) {
    await page.evaluate(() => document.querySelector('#codex-list .cx-row.locked').click());
    await sleep(300);
    await step(vp, 'codex-locked-detail', { scope: '#app', cardSel: '#modal-codex .modal-card', ctaSel: '#btn-codex-close' });
    await click('#codex-detail-close');
    await sleep(200);
  }
  const hasSeen = await page.evaluate(() => !!document.querySelector('#codex-list .cx-row:not(.locked)'));
  if (hasSeen) {
    await page.evaluate(() => document.querySelector('#codex-list .cx-row:not(.locked)').click());
    await sleep(300);
    await step(vp, 'codex-detail', { scope: '#app', cardSel: '#modal-codex .modal-card', ctaSel: '#btn-codex-close' });
    await click('#codex-detail-close');
    await sleep(200);
  }
  for (const t of ['evolutions', 'passives']) {
    await page.evaluate((tt) => document.querySelector(`#codex-tabs .codex-tab[data-tab="${tt}"]`).click(), t);
    await sleep(320);
    await step(vp, `codex-${t}`, { scope: '#app', cardSel: '#modal-codex .modal-card', ctaSel: '#btn-codex-close' });
  }
  await click('#btn-codex-close');
  await sleep(220);

  // 11) 계정 관리
  await click('#btn-account');
  await sleep(420);
  await step(vp, 'account', { scope: '#app', cardSel: '#modal-account .modal-card', ctaSel: '#acct-close' });
  await page.evaluate(() => { const c = document.querySelector('#modal-account .modal-card'); c.scrollTop = c.scrollHeight; });
  await sleep(240);
  await step(vp, 'account-bottom', { scope: '#app', cardSel: '#modal-account .modal-card', ctaSel: '#acct-close' });
  await page.evaluate(() => { document.querySelector('#modal-account .modal-card').scrollTop = 0; });
  await click('#acct-close');
  await sleep(220);

  // 12) 저장 · 복구
  await click('#btn-storage');
  await sleep(420);
  await step(vp, 'storage', { scope: '#app', cardSel: '#modal-storage .modal-card', ctaSel: '#btn-st-close' });
  await page.evaluate(() => { const c = document.querySelector('#modal-storage .modal-card'); c.scrollTop = c.scrollHeight; });
  await sleep(220);
  await step(vp, 'storage-bottom', { scope: '#app', cardSel: '#modal-storage .modal-card', ctaSel: '#btn-st-close' });
  await page.evaluate(() => { document.querySelector('#modal-storage .modal-card').scrollTop = 0; });
  // 확인 모달(가져오기) — 디버그에서만 실제 파일 흐름으로 띄운다
  if (dbg) {
    await page.evaluate(() => {
      const t = window.__ds.account.exportAccount();
      const text = typeof t === 'string' ? t : t.text;
      const file = new File([text], 'save-export.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.querySelector('#st-file');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const confirmOn = await waitFor('#modal-confirm', 6000);
    if (confirmOn) {
      await step(vp, 'confirm-import', { scope: '#app', cardSel: '#modal-confirm .modal-card', ctaSel: '#confirm-ok' });
      await click('#confirm-cancel');
      await sleep(320);
    } else console.log(`[${vp.tag}] 확인 모달(가져오기) 열리지 않음`);
  }
  await click('#btn-st-close');
  await sleep(220);

  // 13) 안내 5단계
  await click('#btn-guide');
  await sleep(420);
  const guideSteps = await page.evaluate(() => document.querySelectorAll('#guide-dots .guide-dot').length);
  for (let i = 1; i <= Math.max(5, guideSteps); i++) {
    await step(vp, `guide-${i}`, { scope: '#app', cardSel: '#modal-guide .modal-card', ctaSel: i === 5 ? '#guide-close' : '#guide-next' }, i === 1 ? { 단계수: guideSteps === 5 ? '' : String(guideSteps) } : null);
    if (i < 5) { await click('#guide-next'); await sleep(240); }
  }
  await click('#guide-close');
  await sleep(240);

  // 14) 전투 HUD
  const started = dbg ? await startRun('amazon', 'forest') : await (async () => {
    await click('#btn-start'); await sleep(420);
    await click('#stage-list .stage-card[data-stage="forest"]');
    const ok = await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 }).then(() => true).catch(() => false);
    await sleep(700);
    return ok;
  })();
  if (!started) console.log(`[${vp.tag}] 전투 진입 실패`);
  await page.evaluate(() => document.querySelector('#btn-speed')?.click());
  await sleep(2200);
  await step(vp, 'hud', { scope: '#hud', containers: ['#hud', '.hud-status', '.hud-top'] }, { 슬롯: (await page.evaluate(() => document.querySelectorAll('#hud-slots .slot').length === 3)) ? '' : '3아님' });
  await page.evaluate(() => window.__ds?.game.debug.god());

  // 15) 레벨업 (디버그: 강제)
  if (dbg) {
    await page.evaluate(() => window.__ds.game.addXp(400));
    const lv = await waitFor('#modal-levelup', 8000);
    if (lv) {
      await step(vp, 'levelup', { scope: '#app', cardSel: '#modal-levelup .modal-card', ctaSel: '#card-list .pick-card' }, { 카드3장: (await page.evaluate(() => document.querySelectorAll('#card-list .pick-card').length === 3)) ? '' : '아님' });
      await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
      await sleep(300);
      await clearLevelups();
    } else console.log(`[${vp.tag}] 레벨업 열리지 않음`);
  }

  // 16) 보물상자 → 초월 선택 (디버그)
  if (dbg) {
    await page.evaluate(() => {
      const g = window.__ds.game;
      ['multiShot', 'piercer', 'whirlwind'].forEach((id) => g.debug.maxWeapon(id));
      g.debug.givePassive('projectiles', 1);
    });
    await sleep(300);
    await page.evaluate(() => { const g = window.__ds.game; g.debug.spawnChest(); g.player.x -= 180; });
    await sleep(600);
    await capture(vp, 'chest-field');
    await page.evaluate(() => { const g = window.__ds.game; g.player.x += 180; });
    await sleep(900);
    let opened = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (!opened) { await clearLevelups(); await page.evaluate(() => window.__ds.game.openChest()); await sleep(700); opened = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden')); }
    const chestTitle = await page.evaluate(() => (document.querySelector('#modal-levelup .levelup-title')?.textContent || '').trim());
    if (opened) {
      await step(vp, 'chest-open', { scope: '#app', cardSel: '#modal-levelup .modal-card', ctaSel: '#card-list .pick-card' }, { 제목: chestTitle.startsWith('보물상자') ? '' : chestTitle || '없음' });
      const evo = await page.evaluate(() => {
        const c = [...document.querySelectorAll('#card-list .pick-card')].find((el) => el.classList.contains('k-evolve'));
        if (c) { c.click(); return true; }
        return false;
      });
      if (!evo) await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
      await sleep(600);
      await clearLevelups();
    }
    // 17) 보스 HUD
    await clearLevelups();
    await page.evaluate(() => window.__ds.game.debug.spawnBoss());
    await sleep(2400);
    await step(vp, 'boss-hud', { scope: '#hud', containers: ['#hud', '.hud-boss', '.hud-boss-head'] }, { 보스표시: (await page.evaluate(() => !document.querySelector('#hud-boss').classList.contains('hidden'))) ? '' : '없음' });
    await page.evaluate(() => window.__ds.game.debug.killBoss());
    await sleep(600);
  }

  // 18) 일시정지 (+ 설정 스크롤)
  await clearLevelups();
  await click('#btn-pause');
  await sleep(520);
  await step(vp, 'pause', { scope: '#app', cardSel: '#modal-pause .pause-card', ctaSel: '#btn-resume' });
  await page.evaluate(() => { const c = document.querySelector('#modal-pause .pause-card'); c.scrollTop = c.scrollHeight; });
  await sleep(260);
  await step(vp, 'pause-bottom', { scope: '#app', cardSel: '#modal-pause .pause-card', ctaSel: '#btn-resume' });
  await page.evaluate(() => { document.querySelector('#modal-pause .pause-card').scrollTop = 0; });

  // 19) 나가기 → 결과(철수) — 확인 모달 없이 바로 정산 결과가 뜠다
  await click('#btn-quit');
  const overShown = await waitFor('#modal-over', 12000);
  if (!overShown) console.log(`[${vp.tag}] 결과(철수) 열리지 않음 (phase=${await page.evaluate(() => window.__ds?.game?.phase)})`);
  await sleep(750);
  await step(vp, 'result-retreat', { scope: '#app', cardSel: '#modal-over .over-card', ctaSel: '#btn-retry' }, { 카드6칸: (await page.evaluate(() => document.querySelectorAll('#over-stats .ov-grid > div').length === 6)) ? '' : '아님' });
  await page.evaluate(() => { const c = document.querySelector('#modal-over .over-card'); c.scrollTop = c.scrollHeight; });
  await sleep(240);
  await step(vp, 'result-retreat-bottom', { scope: '#app', cardSel: '#modal-over .over-card', ctaSel: '#btn-retry' });
  await page.evaluate(() => { document.querySelector('#modal-over .over-card').scrollTop = 0; });

  // 21) 전적
  await click('#btn-home');
  await sleep(520);
  await click('#btn-records');
  await sleep(520);
  const recFacts = await page.evaluate(() => ({
    stages: document.querySelectorAll('#rec-body .rec-stage').length,
    cells: document.querySelectorAll('#rec-body .rec-cell').length,
    first: document.querySelectorAll('#rec-body .rec-first').length,
    cleared: document.querySelectorAll('#rec-body .rec-cell.cleared').length,
    foot: (document.querySelector('#rec-foot b')?.textContent || '').trim(),
    footSize: (() => { const b = document.querySelector('#rec-foot b'); if (!b) return null; const r = b.getBoundingClientRect(); return `${Math.round(r.width)}×${Math.round(r.height)}`; })(),
  }));
  await step(vp, 'records', { scope: '#app', cardSel: '#modal-records .modal-card', ctaSel: '#btn-rec-close' }, { 칸9: recFacts.cells === 9 ? '' : String(recFacts.cells), 전장3: recFacts.stages === 3 ? '' : String(recFacts.stages) });
  await click('#btn-rec-close');
  await sleep(220);

  // ---------- 디버그 전용: 승리·패배 ----------
  if (dbg) {
    const s2 = await startRun('amazon', 'forest');
    if (s2) {
      await page.evaluate(() => {
        const g = window.__ds.game;
        g.debug.god();
        ['multiShot', 'piercer', 'whirlwind'].forEach((id) => g.debug.maxWeapon(id));
      });
      await sleep(4200);
      await page.evaluate(() => {
        const g = window.__ds.game;
        if (g.phase === 'levelup') document.querySelector('#modal-levelup .pick-card')?.click();
        g.debug.complete();
      });
      await waitFor('#modal-over', 15000);
      await sleep(750);
      const vf = await page.evaluate(() => {
        const shares = [...document.querySelectorAll('#over-stats .ov-cpct')].map((x) => Number(x.textContent.replace(/[^0-9.<]/g, '')) || 0);
        return {
          title: (document.querySelector('#over-title')?.textContent || '').trim(),
          stats: document.querySelectorAll('#over-stats .ov-grid > div').length,
          rows: document.querySelectorAll('#over-stats .ov-crow').length,
          shareSum: Math.round(shares.reduce((a, b) => a + b, 0)),
          rewardHidden: document.querySelector('#over-reward')?.classList.contains('hidden'),
        };
      });
      await step(vp, 'result-victory', { scope: '#app', cardSel: '#modal-over .over-card', ctaSel: '#btn-retry' }, {
        카드6칸: vf.stats === 6 ? '' : String(vf.stats),
        기여합: vf.rows ? (vf.shareSum >= 99 && vf.shareSum <= 101 ? '' : String(vf.shareSum)) : '기여없음',
      });
      await page.evaluate(() => { const c = document.querySelector('#modal-over .over-card'); c.scrollTop = c.scrollHeight; });
      await sleep(260);
      await step(vp, 'result-victory-bottom', { scope: '#app', cardSel: '#modal-over .over-card', ctaSel: '#btn-retry' });

      // 패배
      await click('#btn-home');
      await sleep(500);
      const s3 = await startRun('barbarian', 'cow');
      if (s3) {
        await page.evaluate(() => { const g = window.__ds.game; g.debug.godOff(); g.debug.hurt(999999); });
        await waitFor('#modal-over', 15000);
        await sleep(750);
        const df = await page.evaluate(() => ({
          title: (document.querySelector('#over-title')?.textContent || '').trim(),
          zero: /\+0\s*금전/.test(document.querySelector('#over-reward')?.textContent || ''),
          rewardText: (document.querySelector('#over-reward')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        }));
        await step(vp, 'result-defeat', { scope: '#app', cardSel: '#modal-over .over-card', ctaSel: '#btn-retry' }, { '+0금전노출': df.zero ? '있음' : '' });
        await click('#btn-home');
        await sleep(420);
      }
    }
  }

  vpErrorsMap[vp.tag] = vpErrors.slice();
  for (const e of vpErrors) errors.push(`[${vp.tag}] ${e}`);
  save(vpErrorsMap);
}

await browser.close();
server.close();
save(vpErrorsMap);
const bad = rows.filter((r) => r.mode === TAG && r.issues.length);
console.log(`\n=== ${TAG} · 문제 ${bad.length}행 / 이번 실행 ${rows.filter((r) => r.mode === TAG).length}행 · 콘솔오류 ${errors.filter((e) => !carried.errors.includes(e)).length} ===`);
for (const r of bad) console.log(` - [${r.vp}] ${r.step}: ${r.issues.join(' · ')}`);
