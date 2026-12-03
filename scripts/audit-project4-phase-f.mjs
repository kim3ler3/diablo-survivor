// DARK SURVIVORS — PROJECT 4 PHASE F · 인게임 HUD · 일시정지 · 레벨업 · 상점 감사
//   사용: node scripts/audit-project4-phase-f.mjs [--root dist-debug] [--tag before|after] [--vp all|390x844]
//   확인: 6해상도(1280×800·390×844·360×640·844×390·768×700·1024×768)에서
//     · 전투 HUD 요소 사각형·서로 겹침·화면 밖·시야 가림 면적(20px 격자)·44px 미만·11px 미만
//     · 9칸 HUD · 보스 HUD(이름·행동) · 일시정지 카드(CTA 스크롤 없이 도달·스크롤 안에 갇힘 없음)
//     · 레벨업 카드(3장 화면 안·카드 내부 잘림 0) · 보물상자 제목 · 상점 행(내부 가로 넘침·표기)
//   결과: /workspace/reports/diablo-survivor-project4-phase-f/audit-<tag>.json + shots/<tag>-*.png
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-f';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const PORT = Number(arg('--port', 5481));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4f-${TAG}-${process.pid}`],
  headless: 'shell',
});

const errors = [];
const rows = [];
const results = [];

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
  { w: 768, h: 700, tag: '768×700', mobile: true, dpr: 2 },
  { w: 1024, h: 768, tag: '1024×768', mobile: false, dpr: 1 },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag.replace('×', 'x') === VP_FILTER || v.tag === VP_FILTER);

// ---------- HUD 계측 ----------
const probeHud = () =>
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
    const rOf = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !vis(el)) return null;
      const b = el.getBoundingClientRect();
      return { sel, l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
    };
    const sels = ['.hud-xp', '.hud-level', '#hud-hp', '.hud-top', '.hud-stage', '#hud-timer', '#btn-pause', '#btn-speed', '#btn-mute', '#hud-slots', '.hud-zoom', '.hud-bottom', '#hud-boss', '#hud-boss-warn', '#hud-boss-next', '#hud-hint'];
    const boxes = sels.map(rOf).filter(Boolean);
    // 서로 겹침(같은 조상-자손 관계는 제외)
    const overlaps = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ea = document.querySelector(a.sel);
        const eb = document.querySelector(b.sel);
        if (!ea || !eb || ea.contains(eb) || eb.contains(ea)) continue;
        const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const iy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ix > 1 && iy > 1) overlaps.push(`${a.sel}×${b.sel} ${ix}×${iy}`);
      }
    }
    // 화면 밖
    const outside = boxes.filter((x) => x.l < -1 || x.r > vw + 1 || x.t < -1 || x.b > vh + 1).map((x) => `${x.sel} ${x.l},${x.t}..${x.r},${x.b}`);
    // 시야 가림 면적 — 불투명한 HUD 요소의 상자를 20px 격자로 합집합 계산
    const opaque = ['.hud-level', '#hud-hp', '#hud-timer', '.hud-stage-name', '.hud-diff', '.hud-chip', '#btn-pause', '#btn-speed', '#btn-mute', '#hud-slots', '.hud-zoom', '.hud-bottom', '#hud-boss', '#hud-boss-warn', '#hud-boss-next', '#hud-hint', '.hud-xp-track'];
    const cells = new Set();
    const G = 20;
    for (const sel of opaque) {
      const el = document.querySelector(sel);
      if (!el || !vis(el)) continue;
      const b = el.getBoundingClientRect();
      for (let x = Math.max(0, b.left); x < Math.min(vw, b.right); x += G) {
        for (let y = Math.max(0, b.top); y < Math.min(vh, b.bottom); y += G) cells.add(`${Math.floor(x / G)},${Math.floor(y / G)}`);
      }
    }
    const cellsTotal = Math.ceil(vw / G) * Math.ceil(vh / G);
    // 44px 미만 터치 타겟 / 11px 미만 글자 (HUD 안)
    const hudEl = document.querySelector('#hud');
    const targets = [...hudEl.querySelectorAll('button')].filter(vis);
    const tap = [];
    for (const el of targets) {
      const r = el.getBoundingClientRect();
      let w = r.width;
      let h = r.height;
      const ps = getComputedStyle(el, '::before');
      if ((w < 44 || h < 44) && ps && ps.content !== 'none' && ps.position === 'absolute') {
        const pw = parseFloat(ps.width);
        const ph = parseFloat(ps.height);
        if (Number.isFinite(pw) && pw > w) w = pw;
        if (Number.isFinite(ph) && ph > h) h = ph;
      }
      const id = el.id ? '#' + el.id : el.className;
      if (w < 43.5 || h < 43.5) tap.push({ el: id, w: +w.toFixed(1), h: +h.toFixed(1) });
      else tap.push({ el: id, w: +w.toFixed(1), h: +h.toFixed(1), ok: true });
    }
    const small = [];
    const seen = new Set();
    const walker = document.createTreeWalker(hudEl, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || !vis(el)) continue;
      seen.add(el);
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 10.99) small.push({ el: el.id ? '#' + el.id : String(el.className).slice(0, 24), fs: +fs.toFixed(1), text: t.textContent.trim().slice(0, 16) });
    }
    const slots = [...document.querySelectorAll('#hud-slots .slot')].filter(vis);
    const slotBox = document.querySelector('#hud-slots');
    const sb = slotBox ? slotBox.getBoundingClientRect() : null;
    const nameBox = (s) => s ? { l: Math.round(s.getBoundingClientRect().left), t: Math.round(s.getBoundingClientRect().top), w: Math.round(s.getBoundingClientRect().width), h: Math.round(s.getBoundingClientRect().height) } : null;
    const txt = (s) => { const el = document.querySelector(s); return el ? el.textContent.trim() : null; };
    return {
      vw,
      vh,
      boxes,
      overlaps,
      outside,
      obstruct: { pct: +((cells.size / cellsTotal) * 100).toFixed(2), cells: cells.size },
      tap,
      small,
      slotCount: slots.length,
      slotBox: nameBox(slotBox),
      slotSizes: slots.slice(0, 9).map((s) => { const r = s.getBoundingClientRect(); return `${Math.round(r.width)}`; }),
      texts: {
        level: txt('#hud-level'),
        hp: txt('#hud-hp-txt'),
        timer: txt('#hud-timer'),
        speedChip: txt('#hud-speed-chip'),
        speedBtn: txt('#btn-speed'),
        kills: txt('#hud-kills'),
        gold: txt('#hud-gold'),
        bossName: txt('#hud-boss-name'),
        bossPct: txt('#hud-boss-hp-txt'),
        bossAct: txt('#hud-boss-act'),
      },
      bossVisible: !!document.querySelector('#hud-boss:not(.hidden)'),
    };
  });

const probeModal = (cardSel, ctaSel) =>
  page.evaluate(
    (cardSel, ctaSel) => {
      const vw = innerWidth;
      const vh = innerHeight;
      const card = document.querySelector(cardSel);
      if (!card) return { missing: true };
      const b = card.getBoundingClientRect();
      const cta = ctaSel ? document.querySelector(ctaSel) : null;
      const cb = cta ? cta.getBoundingClientRect() : null;
      const hit = cb ? document.elementFromPoint(Math.min(vw - 2, Math.max(1, cb.left + cb.width / 2)), Math.min(vh - 2, Math.max(1, cb.top + cb.height / 2))) : null;
      // 카드 안 모든 버튼의 화면 안 여부·44px
      const btns = [...card.querySelectorAll('button')].filter((x) => {
        const s = getComputedStyle(x);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const r = x.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      });
      const btnInfo = btns.map((x) => {
        const r = x.getBoundingClientRect();
        return {
          t: (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 16),
          w: Math.round(r.width),
          h: Math.round(r.height),
          inView: r.top >= -1 && r.bottom <= vh + 1,
          inCard: r.left >= b.left - 1 && r.right <= b.right + 1,
        };
      });
      // 카드 안 텍스트가 카드/자기 상자에 잘렸는지
      const clipped = [];
      for (const el of card.querySelectorAll('*')) {
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        if (el.children.length) continue;
        if (el.classList.contains('sr-only')) continue;
        if (!el.textContent.trim()) continue;
        if (s.overflowY === 'hidden' || s.overflowY === 'clip') {
          if (el.scrollHeight - el.clientHeight > 2 && !(s.webkitLineClamp && s.webkitLineClamp !== 'none')) clipped.push((el.className || el.tagName).slice(0, 26));
        }
      }
      return {
        rect: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) },
        inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1,
        scroll: `${card.scrollHeight}/${card.clientHeight}`,
        scrollable: card.scrollHeight - card.clientHeight,
        overflowX: card.scrollWidth - card.clientWidth,
        clipped,
        cta: cb ? { t: Math.round(cb.top), b: Math.round(cb.bottom), h: Math.round(cb.height), visible: cb.top >= -1 && cb.bottom <= vh + 1 && cb.left >= -1 && cb.right <= vw + 1, reachable: !!hit && (hit === cta || cta.contains(hit) || hit.closest(ctaSel) === cta) } : null,
        buttons: btnInfo,
        smallBtns: btnInfo.filter((x) => x.w < 43.5 || x.h < 43.5).length,
        outBtns: btnInfo.filter((x) => !x.inView || !x.inCard).length,
        ctaOut: btnInfo.filter((x) => !x.inView && (x.t === '계속하기' || x.t === '나가기' || x.t === '닫기' || x.t === '다시 도전' || x.t === '영웅 선택으로')).length,
      };
    },
    cardSel,
    ctaSel
  );

const probeSmallText = () =>
  page.evaluate(() => {
    const vis = (el) => {
      if (!el || el.closest('.hidden')) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };
    const small = [];
    const scope = document.querySelector('.modal:not(.hidden)') || document.body;
    const seen = new Set();
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || !vis(el)) continue;
      seen.add(el);
      if (['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 10.99) small.push({ el: el.id ? '#' + el.id : String(el.className).slice(0, 24), fs: +fs.toFixed(1), text: t.textContent.trim().slice(0, 18) });
    }
    return small;
  });

const record = (vp, step, data) => {
  const issues = [];
  if (data.overlaps?.length) issues.push(`HUD겹침 ${data.overlaps.length}`);
  if (data.outside?.length) issues.push(`HUD화면밖 ${data.outside.length}`);
  if (data.small?.length) issues.push(`HUD<11px ${data.small.length}`);
  if (data.tap?.some((t) => !t.ok)) issues.push(`HUD<44px ${data.tap.filter((t) => !t.ok).length}`);
  if (data.card?.missing) issues.push('카드없음');
  else if (data.card && !data.card.inside) issues.push('카드화면밖');
  else if (data.card && data.card.overflowX > 1) issues.push(`내부가로 ${data.card.overflowX}`);
  if (data.card?.cta && !data.card.cta.visible) issues.push('CTA스크롤필요');
  if (data.card?.cta && !data.card.cta.reachable) issues.push('CTA가려짐');
  if (data.card?.scrollable > 1) issues.push(`카드스크롤 ${data.card.scrollable}`);
  if (data.card?.clipped?.length) issues.push(`텍스트잘림 ${data.card.clipped.length}`);
  if (data.card?.smallBtns) issues.push(`카드<44px ${data.card.smallBtns}`);
  if (data.card?.ctaOut) issues.push(`CTA화면밖 ${data.card.ctaOut}`);
  if (data.smallText?.length) issues.push(`모달<11px ${data.smallText.length}`);
  rows.push({ vp: vp.tag, step, issues, ...data });
  console.log(`[${vp.tag}] ${step.padEnd(14)} ${issues.length ? issues.join(' · ') : 'OK'}`);
  return issues;
};

const capture = (vp, step) => page.screenshot({ path: path.join(OUT, 'shots', `${TAG}-${step}-${vp.tag.replace('×', 'x')}.png`) });

const finishHudBattle = async () => {
  await page.evaluate(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelector('#modal-levelup .pick-card')?.click();
    g.debug.god();
    ['whirlwind', 'piercer', 'lightningFury'].forEach((id) => g.debug.maxWeapon(id));
    ['projectiles', 'attackPower', 'magnet', 'attackSpeed', 'moveSpeed', 'vitality'].forEach((id) => g.debug.givePassive(id, 1));
    window.__ds.ui.syncHud();
  });
  await sleep(450);
};

for (const vp of VPS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(350);
  const settle = async () => {
    await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
    await sleep(80);
  };
  const hasDs = await page.evaluate(() => typeof window.__ds !== 'undefined');
  results.push({ vp: vp.tag, hasDs });

  // 전투 진입 → 9칸 HUD
  await page.evaluate(() => {
    window.__ds.ui.signup('auditf', 'test1234');
    window.__ds.ui.show('home');
    window.__ds.ui.setDifficulty('normal');
    window.__ds.ui.selectHero('barbarian');
    window.__ds.ui.startGame('forest');
  });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 15000 });
  await sleep(500);
  await finishHudBattle();
  await settle();
  let h = await probeHud();
  record(vp, 'hud-9slot', h);
  await capture(vp, 'hud-9slot');

  // 보스 HUD
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.spawnBoss('andariel');
    window.__ds.ui.syncHud();
  });
  await sleep(900);
  await finishHudBattle();
  h = await probeHud();
  record(vp, 'hud-boss', h);
  await capture(vp, 'hud-boss');
  const bossTexts = h.texts;

  // 일시정지
  await page.evaluate(() => document.querySelector('#btn-pause').click());
  await sleep(450);
  await settle();
  let card = await probeModal('#modal-pause .modal-card', '#btn-resume');
  let smallText = await probeSmallText();
  const groupInfo = await page.evaluate(() => ({
    groups: [...document.querySelectorAll('#modal-pause .pause-settings .dmg-setting')].map((g) => ({ t: g.querySelector('.dmg-setting-head span')?.textContent, h: Math.round(g.getBoundingClientRect().height) })),
    guideBeforeCta: !!document.querySelector('#modal-pause .pause-card > .pause-guide + .pause-buttons'),
  }));
  record(vp, 'pause', { card, smallText, groupInfo });
  await capture(vp, 'pause');
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(300);

  // 레벨업 (일반)
  await page.evaluate(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelector('#modal-levelup .pick-card')?.click();
    const before = g.player.level;
    g.debug.addXp(9999);
    return before;
  });
  await page.waitForFunction(() => !document.querySelector('#modal-levelup').classList.contains('hidden'), { timeout: 8000 }).catch(() => {});
  await sleep(450);
  await settle();
  let lvOpen = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
  if (lvOpen) {
    card = await probeModal('#modal-levelup .modal-card', '#card-list .pick-card');
    smallText = await probeSmallText();
    const lvText = await page.evaluate(() => ({
      kicker: document.querySelector('#modal-levelup .levelup-kicker')?.textContent,
      title: document.querySelector('#modal-levelup .levelup-title')?.textContent.replace(/\s+/g, ' ').trim(),
      sub: document.querySelector('#levelup-sub')?.textContent,
      tip: document.querySelector('#levelup-tip:not(.hidden)')?.textContent.replace(/\s+/g, ' ').trim() || null,
      cards: [...document.querySelectorAll('#card-list .pick-card')].map((el) => {
        const b = el.getBoundingClientRect();
        return { t: el.querySelector('.pick-title')?.textContent, sub: el.querySelector('.pick-sub')?.textContent, h: Math.round(b.height), inside: b.top >= -1 && b.bottom <= innerHeight + 1 };
      }),
      cardScrollX: [...document.querySelectorAll('#card-list .pick-card')].filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    }));
    record(vp, 'levelup', { card, smallText, lvText });
    await capture(vp, 'levelup');
    await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
    await sleep(300);
  } else record(vp, 'levelup', { missing: true });

  // 보물상자(초월의 기회) — 제목·카드
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.givePassive('moveSpeed', 1);
    ['whirlwind'].forEach((id) => g.debug.maxWeapon(id));
    window.__ds.ui.openCards(true);
  });
  await sleep(450);
  await settle();
  card = await probeModal('#modal-levelup .modal-card', '#card-list .pick-card');
  smallText = await probeSmallText();
  const chestText = await page.evaluate(() => ({
    kicker: document.querySelector('#modal-levelup .levelup-kicker')?.textContent,
    title: document.querySelector('#modal-levelup .levelup-title')?.textContent.replace(/\s+/g, ' ').trim(),
    sub: document.querySelector('#levelup-sub')?.textContent,
    cards: [...document.querySelectorAll('#card-list .pick-card')].map((el) => el.querySelector('.pick-title')?.textContent),
  }));
  record(vp, 'chest', { card, smallText, chestText });
  await capture(vp, 'chest');
  await page.evaluate(() => {
    document.querySelector('#modal-levelup .pick-card')?.click();
    document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
  });
  await sleep(250);

  // 상점 — 전투 중지 후 홈에서 연다
  await page.evaluate(() => window.__ds.ui.toHome());
  await sleep(500);
  // 설정 모드(홈 → 설정) — 탭 없이 설정만
  await page.evaluate(() => document.querySelector('#btn-settings')?.click());
  await sleep(400);
  await settle();
  card = await probeModal('#modal-pause .modal-card', '#btn-resume');
  const setMode = await page.evaluate(() => ({
    tabsHidden: !!document.querySelector('.pause-tabs')?.classList.contains('hidden'),
    infoHidden: !!document.querySelector('.pause-panel[data-panel="info"]')?.classList.contains('hidden'),
    quitHidden: !!document.querySelector('#btn-quit')?.classList.contains('hidden'),
    resume: document.querySelector('#btn-resume')?.textContent,
  }));
  record(vp, 'settings-mode', { card, setMode });
  await capture(vp, 'settings-mode');
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(250);
  await page.evaluate(() => document.querySelector('#btn-shop')?.click());
  await sleep(500);
  await settle();
  card = await probeModal('#modal-shop .modal-card', '#btn-shop-close');
  smallText = await probeSmallText();
  const shopFacts = await page.evaluate(() => ({
    sub: document.querySelector('#shop-sub')?.textContent.replace(/\s+/g, ' ').trim(),
    rows: [...document.querySelectorAll('#shop-list .shop-row')].map((r) => ({
      name: r.querySelector('.shop-name')?.textContent,
      lv: r.querySelector('.shop-lv')?.textContent,
      eff: r.querySelector('.shop-eff')?.innerText.replace(/\s+/g, ' ').trim(),
      delta: r.querySelector('.shop-delta')?.innerText.replace(/\s+/g, ' ').trim(),
      actions: r.querySelector('.shop-actions')?.innerText.replace(/\s+/g, ' ').trim(),
      scrollX: r.scrollWidth - r.clientWidth,
    })),
    badNotation: [...document.querySelectorAll('#modal-shop *')].filter((el) => el.children.length === 0).map((el) => el.textContent).filter((t) => /−0\.0%|--|\+\d+\.\d%\+\d+강/.test(t)),
  }));
  record(vp, 'shop', { card, smallText, shopFacts });
  await capture(vp, 'shop');
  await page.evaluate(() => document.querySelector('#btn-shop-close')?.click());
  await sleep(200);

  // 보스 HUD 텍스트(참고)
  results.push({ vp: vp.tag, bossTexts });
  fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, rows }, null, 2));
}

await browser.close();
server.close();
const bad = rows.filter((r) => r.issues.length);
fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, rows }, null, 2));
console.log(`\n=== ${TAG} · 문제 ${bad.length}행 / 전체 ${rows.length}행 · 콘솔오류 ${errors.length} ===`);
for (const r of bad) console.log(` - [${r.vp}] ${r.step}: ${r.issues.join(' · ')}`);
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
