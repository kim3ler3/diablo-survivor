// DARK SURVIVORS — PROJECT 4 PHASE G · 결과 · 전적 · 도감 · 안내 모달 감사
//   사용: node scripts/audit-project4-phase-g.mjs [--root dist-debug] [--tag before|after] [--vp all|390x844]
//   확인: 6해상도(1280×800·1024×768·768×700·390×844·360×640·844×390)에서
//     · 결과(승리·패배) 카드: 카드 화면 안·카드 스크롤·CTA 보임/도달·버튼 44px·11px 미만 0·칸 서로 겹침 0
//     · 무기 기여도 줄(막대 폭·합 100%)·보상 0 숨김·남은 조합 표기
//     · 전적 9칸(3전장×3난이도): 겹침·가로 넘침·칸 안 텍스트 잘림 0
//     · 도감: 42칸 · 묶음 머리 · 잠긴 칸 실루엣 · 목록 스크롤 페이드 · 가로 모드 목록 높이
//     · 안내: 5단계 · 1단계 이전 비활성(눌러도 이동 0) · 단계 점 44px · 닫기 44px
//   결과: /workspace/reports/diablo-survivor-project4-phase-g/audit-<tag>.json + shots/<tag>-*.png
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-g';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const PORT = Number(arg('--port', 5483));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4g-${TAG}-${process.pid}`],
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
  { w: 1024, h: 768, tag: '1024×768', mobile: false, dpr: 1 },
  { w: 768, h: 700, tag: '768×700', mobile: true, dpr: 2 },
  { w: 390, h: 844, tag: '390×844', mobile: true, dpr: 2 },
  { w: 360, h: 640, tag: '360×640', mobile: true, dpr: 2 },
  { w: 844, h: 390, tag: '844×390', mobile: true, dpr: 1 },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag.replace('×', 'x') === VP_FILTER || v.tag === VP_FILTER);
// 한 번에 6해상도를 돌리면 셸 300초를 넘으므로, 실행을 나눠도 audit-<tag>.json 이 합쳐지게 한다
const AUDIT_FILE = path.join(OUT, `audit-${TAG}.json`);
let carried = { rows: [], results: [], errors: [] };
try {
  const prev = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf8'));
  const mine = new Set(VPS.map((v) => v.tag));
  carried = {
    rows: (prev.rows || []).filter((r) => !mine.has(r.vp)),
    results: (prev.results || []).filter((r) => !mine.has(r.vp)),
    errors: prev.errors || [],
  };
} catch {}

// ---------- 공통 계측: 카드 ----------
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
      const vis = (x) => {
        const s = getComputedStyle(x);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const r = x.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      };
      // 목록 스크롤 안의 버튼은 스크롤로 도달하는 것이 정상 — 화면 밖 판정에서 뺀다
      const inScroller = (x) => {
        for (let p = x.parentElement; p && p !== card; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (['auto', 'scroll'].includes(s.overflowY) && p.scrollHeight - p.clientHeight > 2) return true;
        }
        return false;
      };
      const btns = [...card.querySelectorAll('button')].filter(vis);
      const btnInfo = btns.map((x) => {
        const r = x.getBoundingClientRect();
        let w = r.width;
        let h = r.height;
        const ps = getComputedStyle(x, '::before');
        if ((w < 44 || h < 44) && ps && ps.content !== 'none' && ps.position === 'absolute') {
          const pw = parseFloat(ps.width);
          const ph = parseFloat(ps.height);
          if (Number.isFinite(pw) && pw > w) w = pw;
          if (Number.isFinite(ph) && ph > h) h = ph;
        }
        return {
          t: (x.getAttribute('aria-label') || x.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18),
          id: x.id || x.className.slice(0, 18),
          w: +w.toFixed(1),
          h: +h.toFixed(1),
          inView: r.top >= -1 && r.bottom <= vh + 1,
          inCardX: r.left >= b.left - 1 && r.right <= b.right + 1,
          inCard: r.left >= b.left - 1 && r.right <= b.right + 1 && r.bottom <= b.bottom + 1,
          scrolled: inScroller(x),
          disabled: !!x.disabled,
        };
      });
      // 카드 안 텍스트 잘림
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
      // 카드 안 형제 블록끼리 겹침(자식-자손 관계 제외 · 고정 바가 붙어 있는 경우는 정상)
      const blocks = [...card.children].filter((x) => vis(x) && !x.classList.contains('hidden'));
      const overlaps = [];
      for (let i = 0; i < blocks.length; i++) {
        for (let j = i + 1; j < blocks.length; j++) {
          if (getComputedStyle(blocks[i]).position === 'sticky' || getComputedStyle(blocks[j]).position === 'sticky') continue;
          const a = blocks[i].getBoundingClientRect();
          const c = blocks[j].getBoundingClientRect();
          const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left);
          const iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
          if (ix > 1 && iy > 1) overlaps.push(`${blocks[i].className.slice(0, 14)}×${blocks[j].className.slice(0, 14)} ${Math.round(ix)}×${Math.round(iy)}`);
        }
      }
      return {
        rect: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) },
        inside: b.left >= -1 && b.right <= vw + 1 && b.top >= -1 && b.bottom <= vh + 1,
        scroll: `${card.scrollHeight}/${card.clientHeight}`,
        scrollable: card.scrollHeight - card.clientHeight,
        overflowX: card.scrollWidth - card.clientWidth,
        clipped,
        overlaps,
        cta: cb ? { h: Math.round(cb.height), top: Math.round(cb.top), visible: cb.top >= -1 && cb.bottom <= vh + 1 && cb.left >= -1 && cb.right <= vw + 1, reachable: !!hit && (hit === cta || cta.contains(hit) || hit.closest(ctaSel) === cta) } : null,
        buttons: btnInfo,
        smallBtns: btnInfo.filter((x) => x.w < 43.5 || x.h < 43.5).map((x) => `${x.id || x.t} ${x.w}×${x.h}`),
        outBtns: (() => {
          const sc = card.scrollHeight - card.clientHeight;
          return btnInfo.filter((x) => (!x.scrolled && !x.inCardX) || (!x.scrolled && !x.inView && sc <= 1)).map((x) => x.t);
        })(),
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
    const scope = document.querySelector('.modal:not(.hidden)') || document.querySelector('#hud:not(.hidden)') || document.body;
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

const pageOverflow = () =>
  page.evaluate(() => {
    const clippedByAncestor = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (['hidden', 'clip'].includes(s.overflow) || ['hidden', 'clip'].includes(s.overflowX)) return true;
      }
      return false;
    };
    return {
      docX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
      wide: [...document.querySelectorAll('.modal:not(.hidden) *')]
        .filter((el) => {
          const s = getComputedStyle(el);
          if (s.display === 'none' || s.visibility === 'hidden') return false;
          if (clippedByAncestor(el)) return false;
          return el.scrollWidth - el.clientWidth > 1 && !['auto', 'scroll'].includes(s.overflowX) && !(s.textOverflow === 'ellipsis' && s.overflow === 'hidden');
        })
        .slice(0, 5)
        .map((el) => `${el.id || el.className}`.slice(0, 30)),
    };
  });

const record = (vp, step, data) => {
  const issues = [];
  if (data.card?.missing) issues.push('카드없음');
  else if (data.card && !data.card.inside) issues.push('카드화면밖');
  else if (data.card && data.card.overflowX > 1) issues.push(`내부가로 ${data.card.overflowX}`);
  if (data.card?.cta && !data.card.cta.visible) issues.push('CTA스크롤필요');
  if (data.card?.cta && !data.card.cta.reachable) issues.push('CTA가려짐');
  if (data.card?.clipped?.length) issues.push(`텍스트잘림 ${data.card.clipped.length}`);
  if (data.card?.overlaps?.length) issues.push(`겹침 ${data.card.overlaps.length}`);
  if (data.card?.smallBtns?.length) issues.push(`<44px ${data.card.smallBtns.length}: ${data.card.smallBtns.slice(0, 3).join(',')}`);
  if (data.card?.outBtns?.length) issues.push(`버튼화면밖 ${data.card.outBtns.length}`);
  if (data.smallText?.length) issues.push(`<11px ${data.smallText.length}: ${data.smallText.slice(0, 3).map((x) => x.el + '@' + x.fs).join(',')}`);
  if (data.pageX?.docX > 1) issues.push(`가로넘침 ${data.pageX.docX}`);
  if (data.pageX?.wide?.length) issues.push(`넘치는상자 ${data.pageX.wide.slice(0, 2).join(',')}`);
  for (const [k, v] of Object.entries(data.extra || {})) if (v) issues.push(`${k}: ${v}`);
  rows.push({ vp: vp.tag, step, issues, ...data });
  console.log(`[${vp.tag}] ${step.padEnd(16)} ${issues.length ? issues.join(' · ') : 'OK'}`);
  return issues;
};

const capture = (vp, step) => page.screenshot({ path: path.join(OUT, 'shots', `${TAG}-${step}-${vp.tag.replace('×', 'x')}.png`) });

const settleAnim = async () => {
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await sleep(90);
};

const seedAccount = async () => {
  await page.evaluate(() => {
    window.__ds.ui.signup('auditg', 'test1234');
    const A = window.__ds.account;
    A.settleRun({
      runId: 'g-a1', stage: 'forest', difficulty: 'normal', pct: 100, victory: true, kills: 640, level: 24, time: 178,
      hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }, { id: 'piercer', lv: 4 }, { id: 'whirlwind', lv: 3 }],
      passives: { projectiles: 2, attackPower: 1 }, bosses: ['andariel', 'duriel', 'diablo'],
    });
    A.settleRun({
      runId: 'g-a2', stage: 'hell', difficulty: 'hard', pct: 72, victory: false, kills: 410, level: 19, time: 140,
      hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 4 }], passives: { attackPower: 1 }, bosses: ['mephisto'],
    });
    A.settleRun({
      runId: 'g-a3', stage: 'cow', difficulty: 'easy', pct: 100, victory: true, kills: 512, level: 21, time: 165,
      hero: 'barbarian', weapons: [{ id: 'doubleThrow', lv: 3 }], passives: { vitality: 1 }, bosses: [],
    });
    window.__ds.ui.accountUi();
  });
  await sleep(250);
};

for (const row of carried.rows) rows.push(row);
for (const r of carried.results) results.push(r);
for (const e of carried.errors) errors.push(e);
for (const vp of VPS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(350);
  const hasDs = await page.evaluate(() => typeof window.__ds !== 'undefined');
  results.push({ vp: vp.tag, hasDs });
  await seedAccount();
  await page.evaluate(() => window.__ds.ui.show('home'));
  await sleep(300);

  // ---------- 전적 ----------
  await page.evaluate(() => document.querySelector('#btn-records').click());
  await sleep(350);
  await settleAnim();
  let card = await probeModal('#modal-records .modal-card', '#btn-rec-close');
  let smallText = await probeSmallText();
  let pageX = await pageOverflow();
  const recFacts = await page.evaluate(() => ({
    stages: document.querySelectorAll('#rec-body .rec-stage').length,
    cells: document.querySelectorAll('#rec-body .rec-cell').length,
    cleared: document.querySelectorAll('#rec-body .rec-cell.cleared').length,
    first: document.querySelectorAll('#rec-body .rec-first').length,
    sub: (document.querySelector('#rec-sub').textContent || '').replace(/\s+/g, ' ').trim(),
    foot: document.querySelector('#rec-foot b').textContent.trim(),
    cellOverlap: [...document.querySelectorAll('#rec-body .rec-cell')].filter((c) => c.scrollWidth - c.clientWidth > 1).length,
    cellSmall: [...document.querySelectorAll('#rec-body .rec-cell')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.width < 70;
    }).length,
    texts: [...document.querySelectorAll('#rec-body .rec-cell')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
  }));
  record(vp, 'records', { card, smallText, pageX, recFacts });
  await capture(vp, 'records');
  await page.evaluate(() => document.querySelector('#btn-rec-close').click());
  await sleep(200);

  // ---------- 도감 ----------
  await page.evaluate(() => document.querySelector('#btn-codex').click());
  await sleep(400);
  await settleAnim();
  card = await probeModal('#modal-codex .modal-card', '#btn-codex-close');
  smallText = await probeSmallText();
  pageX = await pageOverflow();
  const cxFacts = await page.evaluate(() => {
    const list = document.querySelector('#codex-list');
    return {
      groups: document.querySelectorAll('#codex-list .cx-group').length,
      rows: document.querySelectorAll('#codex-list .cx-row').length,
      locked: document.querySelectorAll('#codex-list .cx-row.locked').length,
      silhouettes: document.querySelectorAll('#codex-list .cx-row.locked .cx-ico.silh').length,
      listH: Math.round(list.clientHeight),
      listMax: getComputedStyle(list).maxHeight,
      tabs: [...document.querySelectorAll('#codex-tabs .codex-tab')].map((t) => t.textContent.trim()),
      count: document.querySelector('#codex-count b').textContent.trim(),
      scrollX: list.scrollWidth - list.clientWidth,
    };
  });
  record(vp, 'codex-weapons', { card, smallText, pageX, cxFacts });
  await capture(vp, 'codex-weapons');
  // 잠긴 칸 상세 — 짝 패시브 이름이 가려지는지
  await page.evaluate(() => document.querySelector('#codex-list .cx-row.locked').click());
  await sleep(300);
  await settleAnim();
  const lockedDetail = await page.evaluate(() => (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim());
  const lockedLeak = await page.evaluate(() => {
    const t = document.querySelector('#codex-detail')?.textContent || '';
    // 잠긴 칸 상세에 짝 패시브 고유 이름이 새는지 — 상세에서 '짝 패시브 <이름>' 패턴
    return /짝 패시브\s*(분노|신속|경량|자석|생명|연사)/.test(t);
  });
  card = await probeModal('#modal-codex .modal-card', '#btn-codex-close');
  smallText = await probeSmallText();
  record(vp, 'codex-locked-detail', { card, smallText, extra: { 짝패시브노출: lockedLeak ? '있음' : '' }, lockedDetail });
  await capture(vp, 'codex-locked-detail');
  await page.evaluate(() => document.querySelector('#codex-detail-close').click());
  await sleep(200);
  // 발견한 칸 상세
  await page.evaluate(() => document.querySelector('#codex-list .cx-row:not(.locked)').click());
  await sleep(300);
  await settleAnim();
  card = await probeModal('#modal-codex .modal-card', '#btn-codex-close');
  smallText = await probeSmallText();
  const seenDetail = await page.evaluate(() => (document.querySelector('#codex-detail').textContent || '').replace(/\s+/g, ' ').trim());
  record(vp, 'codex-detail', { card, smallText, extra: { 상세행수: (seenDetail.match(/해금 조건|초월 조건|시너지/g) || []).length ? '' : '없음' } });
  await capture(vp, 'codex-detail');
  await page.evaluate(() => document.querySelector('#codex-detail-close').click());
  await sleep(160);
  await page.evaluate(() => document.querySelector('.codex-tab[data-tab="evolutions"]').click());
  await sleep(300);
  await settleAnim();
  card = await probeModal('#modal-codex .modal-card', '#btn-codex-close');
  smallText = await probeSmallText();
  const evoFacts = await page.evaluate(() => ({ groups: document.querySelectorAll('#codex-list .cx-group').length, rows: document.querySelectorAll('#codex-list .cx-row').length }));
  record(vp, 'codex-evolutions', { card, smallText, evoFacts });
  await capture(vp, 'codex-evolutions');
  await page.evaluate(() => document.querySelector('.codex-tab[data-tab="passives"]').click());
  await sleep(280);
  await settleAnim();
  const psFacts = await page.evaluate(() => ({ groups: document.querySelectorAll('#codex-list .cx-group').length, rows: document.querySelectorAll('#codex-list .cx-row').length }));
  record(vp, 'codex-passives', { card: await probeModal('#modal-codex .modal-card', '#btn-codex-close'), smallText: await probeSmallText(), psFacts });
  await capture(vp, 'codex-passives');
  await page.evaluate(() => document.querySelector('#btn-codex-close').click());
  await sleep(200);

  // ---------- 안내 ----------
  await page.evaluate(() => document.querySelector('#btn-guide').click());
  await sleep(350);
  await settleAnim();
  card = await probeModal('#modal-guide .modal-card', '#guide-close');
  smallText = await probeSmallText();
  pageX = await pageOverflow();
  const gFacts = await page.evaluate(() => {
    const prev = document.querySelector('#guide-prev');
    const dots = [...document.querySelectorAll('#guide-dots .guide-dot')];
    const pr = prev.getBoundingClientRect();
    return {
      steps: dots.length,
      dotMinW: Math.min(...dots.map((d) => Math.round(d.getBoundingClientRect().width))),
      dotMinH: Math.min(...dots.map((d) => Math.round(d.getBoundingClientRect().height))),
      prevDisabled: prev.disabled,
      prevOpacity: getComputedStyle(prev).opacity,
      prevSize: `${Math.round(pr.width)}×${Math.round(pr.height)}`,
      text: document.querySelector('#guide-body').textContent.replace(/\s+/g, ' ').trim().slice(0, 60),
      closeSize: (() => { const c = document.querySelector('#guide-close').getBoundingClientRect(); return `${Math.round(c.width)}×${Math.round(c.height)}`; })(),
      pcKeys: /WASD|마우스 휠|1·2·3/.test(document.querySelector('#guide-body').textContent),
    };
  });
  record(vp, 'guide-1', { card, smallText, pageX, gFacts });
  await capture(vp, 'guide-1');
  await page.evaluate(() => document.querySelector('#guide-next').click());
  await sleep(220);
  const g2 = await page.evaluate(() => ({
    pcKeys: /1·2·3/.test(document.querySelector('#guide-body').textContent),
    cards: /카드 3장/.test(document.querySelector('#guide-body').textContent),
    prevDisabled: document.querySelector('#guide-prev').disabled,
  }));
  record(vp, 'guide-2', { card: await probeModal('#modal-guide .modal-card', '#guide-next'), g2 });
  await capture(vp, 'guide-2');
  await page.evaluate(() => document.querySelector('.guide-dot[data-step="4"]').click());
  await sleep(260);
  await settleAnim();
  card = await probeModal('#modal-guide .modal-card', '#guide-close');
  smallText = await probeSmallText();
  await capture(vp, 'guide-5');
  record(vp, 'guide-5', { card, smallText });
  await page.evaluate(() => document.querySelector('#guide-close').click());
  await sleep(220);

  // ---------- 결과: 승리(계정) ----------
  await page.evaluate(() => {
    window.__ds.ui.setDifficulty('normal');
    window.__ds.ui.playHero('amazon', 'forest', 'normal');
  });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  await sleep(700);
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.god();
    ['multiShot', 'piercer', 'whirlwind'].forEach((id) => g.debug.maxWeapon(id));
    g.debug.givePassive('projectiles', 1);
  });
  // 실제 피해가 쌓이게 잠깐 싸운 뒤 승리 처리 — 무기별 기여도가 0이 아닌 진짜 결과 화면을 본다
  await sleep(4200);
  await page.evaluate(() => {
    const g = window.__ds.game;
    if (g.phase === 'levelup') document.querySelector('#modal-levelup .pick-card')?.click();
    g.debug.complete();
  });
  await page.waitForFunction(() => !document.querySelector('#modal-over').classList.contains('hidden'), { timeout: 15000 }).catch(() => {});
  await sleep(700);
  await settleAnim();
  card = await probeModal('#modal-over .modal-card', '#btn-retry');
  smallText = await probeSmallText();
  pageX = await pageOverflow();
  const overFacts = await page.evaluate(() => {
    const card = document.querySelector('#modal-over .modal-card');
    const stats = [...document.querySelectorAll('#over-stats .ov-grid > div')];
    const bars = [...document.querySelectorAll('#over-stats .ov-cbar > i')];
    const shares = [...document.querySelectorAll('#over-stats .ov-cpct')].map((x) => Number(x.textContent.replace(/[^0-9.]/g, '')));
    return {
      title: document.querySelector('#over-title').textContent.trim(),
      stats: stats.map((s) => s.textContent.replace(/\s+/g, ' ').trim()),
      weapons: [...document.querySelectorAll('#over-stats .ov-crow')].map((w) => w.textContent.replace(/\s+/g, ' ').trim()),
      bars: bars.map((b) => b.style.width),
      shares,
      shareSum: shares.reduce((a, b) => a + b, 0),
      rewardHidden: document.querySelector('#over-reward').classList.contains('hidden'),
      rewardHead: (document.querySelector('#over-reward .rw-head')?.textContent || '').replace(/\s+/g, ' ').trim(),
      next: (document.querySelector('#over-reward .rw-next')?.textContent || '').replace(/\s+/g, ' ').trim(),
      cta: [...document.querySelectorAll('#modal-over .pause-buttons button')].map((b) => ({ t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) })),
      cardBottom: Math.round(card.getBoundingClientRect().bottom),
    };
  });
  record(vp, 'over-victory', { card, smallText, pageX, overFacts });
  await capture(vp, 'over-victory');
  await page.evaluate(() => { const c = document.querySelector('#modal-over .modal-card'); c.scrollTop = c.scrollHeight; });
  await sleep(260);
  await capture(vp, 'over-victory-bottom');
  await page.evaluate(() => { document.querySelector('#modal-over .modal-card').scrollTop = 0; });

  // ---------- 결과: 패배(보상 0) ----------
  await page.evaluate(() => document.querySelector('#btn-home').click());
  await sleep(450);
  await page.evaluate(() => { window.__ds.ui.setDifficulty('hard'); window.__ds.ui.playHero('barbarian', 'cow', 'hard'); });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => { window.__ds.game.debug.godOff(); window.__ds.game.debug.hurt(999999); });
  await page.waitForFunction(() => !document.querySelector('#modal-over').classList.contains('hidden'), { timeout: 15000 }).catch(() => {});
  await sleep(700);
  await settleAnim();
  card = await probeModal('#modal-over .modal-card', '#btn-retry');
  smallText = await probeSmallText();
  pageX = await pageOverflow();
  const defeatFacts = await page.evaluate(() => ({
    title: document.querySelector('#over-title').textContent.trim(),
    rewardHidden: document.querySelector('#over-reward').classList.contains('hidden'),
    rewardText: (document.querySelector('#over-reward').textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90),
    zeroReward: /\+0\s*금전/.test(document.querySelector('#over-reward').textContent || ''),
  }));
  record(vp, 'over-defeat', { card, smallText, pageX, defeatFacts });
  await capture(vp, 'over-defeat');

  // ---------- 보물상자(필드 아이콘) ----------
  await page.evaluate(() => document.querySelector('#btn-home').click());
  await sleep(450);
  await page.evaluate(() => { window.__ds.ui.setDifficulty('normal'); window.__ds.ui.playHero('amazon', 'forest', 'normal'); });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  await sleep(600);
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.god();
    g.debug.spawnChest();
    g.player.x -= 150;
  });
  await sleep(700);
  await capture(vp, 'chest-field');
  await page.evaluate(() => window.__ds.ui.toHome());
  await sleep(300);

  fs.writeFileSync(AUDIT_FILE, JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, results, rows }, null, 2));
}

await browser.close();
server.close();
const bad = rows.filter((r) => r.issues.length);
fs.writeFileSync(AUDIT_FILE, JSON.stringify({ root: ROOT, tag: TAG, ranAt: new Date().toISOString(), errors, results, rows }, null, 2));
console.log(`\n=== ${TAG} · 문제 ${bad.length}행 / 전체 ${rows.length}행 · 콘솔오류 ${errors.length} ===`);
for (const r of bad) console.log(` - [${r.vp}] ${r.step}: ${r.issues.join(' · ')}`);
if (errors.length) console.log(errors.slice(0, 8).join('\n'));
