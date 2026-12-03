// DARK SURVIVORS — PROJECT 4 PHASE G · 운영 빌드 캡처(클릭만으로 이동)
//   사용: node scripts/shot-project4-phase-g-prod.mjs [--vp all|390x844]
//   확인: 운영 빌드(dist)에 window.__ds 가 없고, 결과·전적·도감·안내를 실제 클릭으로 열어
//         6해상도 캡처 + 콘솔/페이지 오류 0 · 44px 미만 · 11px 미만 · 가로 넘침을 기록한다.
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-g';
const PORT = Number(arg('--port', 5484));
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('x');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: '/workspace/.tmp/al2023/lib:/workspace/.tmp/chromium-tmp' },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4gprod-${process.pid}`],
  headless: 'shell',
});

const rows = [];
let VPS = [
  { w: 1280, h: 800, tag: '1280×800', mobile: false, dpr: 1 },
  { w: 1024, h: 768, tag: '1024×768', mobile: false, dpr: 1 },
  { w: 768, h: 700, tag: '768×700', mobile: true, dpr: 2 },
  { w: 390, h: 844, tag: '390×844', mobile: true, dpr: 2 },
  { w: 360, h: 640, tag: '360×640', mobile: true, dpr: 2 },
  { w: 844, h: 390, tag: '844×390', mobile: true, dpr: 1 },
];
const vpFilter = arg('--vp', 'all');
if (vpFilter !== 'all') VPS = VPS.filter((v) => v.tag.replace('×', 'x') === vpFilter || v.tag === vpFilter);

for (const vp of VPS) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
  await page.setCacheEnabled(false);
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, isMobile: vp.mobile, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(500);
  const hasDs = await page.evaluate(() => typeof window.__ds !== 'undefined');

  const snap = (name) => page.screenshot({ path: path.join(OUT, 'shots', `prod-${name}-${vp.tag.replace('×', 'x')}.png`) });
  // 짧은 화면(844×390 등)에서는 모달 내부 스크롤 때문에 좌표 클릭이 막힌다 — 같은 버튼을 DOM 클릭으로 누른다
  const tap = async (sel) => {
    try {
      await page.click(sel);
    } catch {
      await page.evaluate((q) => { const el = document.querySelector(q); if (el) el.click(); }, sel);
    }
    return sleep(120);
  };
  const measure = () =>
    page.evaluate(() => {
      const vis = (el) => {
        if (!el) return false;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      };
      const modal = document.querySelector('.modal:not(.hidden)');
      const scope = modal || document.body;
      const small = [];
      const seen = new Set();
      const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const t = w.currentNode;
        if (!t.textContent.trim()) continue;
        const el = t.parentElement;
        if (!el || seen.has(el) || !vis(el)) continue;
        seen.add(el);
        if (['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName)) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 10.99) small.push(`${el.id || el.className}@${fs.toFixed(1)}`);
      }
      const btns = [...scope.querySelectorAll('button')].filter(vis);
      const tiny = btns
        .map((b) => {
          const r = b.getBoundingClientRect();
          let ww = r.width;
          let hh = r.height;
          const p = getComputedStyle(b, '::before');
          if ((ww < 44 || hh < 44) && p && p.content !== 'none' && p.position === 'absolute') {
            const pw = parseFloat(p.width);
            const ph = parseFloat(p.height);
            if (Number.isFinite(pw) && pw > ww) ww = pw;
            if (Number.isFinite(ph) && ph > hh) hh = ph;
          }
          return ww < 43.5 || hh < 43.5 ? `${b.id || b.textContent.trim().slice(0, 10)} ${Math.round(ww)}×${Math.round(hh)}` : null;
        })
        .filter(Boolean);
      const card = modal ? modal.querySelector('.modal-card') : null;
      const cr = card ? card.getBoundingClientRect() : null;
      return {
        docX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
        small,
        tiny,
        card: cr ? { l: Math.round(cr.left), t: Math.round(cr.top), r: Math.round(cr.right), b: Math.round(cr.bottom), inside: cr.left >= -1 && cr.right <= innerWidth + 1 && cr.top >= -1 && cr.bottom <= innerHeight + 1, scroll: `${card.scrollHeight}/${card.clientHeight}` } : null,
      };
    });

  // 안내 → 전적 → 도감 (클릭만)
  await tap('#btn-guide');
  await sleep(450);
  await snap('guide-1');
  const mGuide = await measure();
  await tap('#guide-close');
  await sleep(250);

  await tap('#btn-records');
  await sleep(450);
  await snap('records');
  const mRec = await measure();
  await tap('#btn-rec-close');
  await sleep(250);

  // 계정 만들기(실제 입력) → 도감
  await tap('#btn-login');
  await sleep(400);
  const signupMode = async () => (await page.evaluate(() => (document.querySelector('#acct-submit').textContent || '').includes('가입')));
  if (!(await signupMode())) await tap('#acct-switch');
  await sleep(250);
  if (!(await signupMode())) await tap('#acct-switch');
  await sleep(200);
  // input 에 값을 넣고 input 이벤트를 보낸다(좁은 화면에서 키보드 포커스가 흔들리는 것을 피한다)
  await page.evaluate(() => {
    const set = (sel, v) => {
      const el = document.querySelector(sel);
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('#acct-id', 'prodg');
    set('#acct-pw', 'test1234');
  });
  await tap('#acct-submit');
  await sleep(900);
  const acctMsg = await page.evaluate(() => (document.querySelector('#acct-msg').textContent || '').trim());
  if (acctMsg) console.log('  계정 안내:', acctMsg.slice(0, 40));
  await page.evaluate(() => document.querySelectorAll('.modal:not(.hidden)').forEach((m) => { const c = m.querySelector('.modal-card'); if (c) c.scrollTop = 0; }));
  await tap('#btn-codex');
  await sleep(500);
  await snap('codex');
  const mCx = await measure();
  await tap('#btn-codex-close');
  await sleep(250);

  // 실제 플레이 → 일시정지 → 나가기 → 결과
  await tap('#btn-start');
  await page.waitForFunction(() => !document.querySelector('#screen-stage').classList.contains('hidden'), { timeout: 15000 }).catch(() => {});
  await sleep(500);
  const cardBox = await page.evaluate(() => {
    const c = document.querySelector('#stage-list .stage-card[data-stage="forest"]');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (cardBox) await page.mouse.click(cardBox.x, cardBox.y);
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 20000 }).catch(() => {});
  await sleep(3500);
  // 레벨업 카드가 떠 있으면 먼저 닫는다(키보드 1번) — 그 상태에서는 ESC 가 일시정지를 열지 않는다
  const closeCards = async () => {
    await page.evaluate(() => {
      const m = document.querySelector('#modal-levelup');
      if (m && !m.classList.contains('hidden')) m.querySelector('.pick-card')?.click();
    });
    await sleep(250);
  };
  const openPause = async () => {
    for (let i = 0; i < 3; i++) {
      await closeCards();
      await page.keyboard.press('Escape');
      await sleep(350);
      const open = await page.evaluate(() => !document.querySelector('#modal-pause').classList.contains('hidden'));
      if (open) return true;
    }
    return false;
  };
  await openPause();
  await sleep(300);
  await snap('pause');
  await tap('#btn-resume');
  await sleep(600);
  await openPause();
  await sleep(300);
  await tap('#btn-quit');
  await page.waitForFunction(() => !document.querySelector('#modal-over').classList.contains('hidden'), { timeout: 15000 }).catch(() => {});
  await sleep(800);
  await snap('over-quit');
  const mOver = await measure();
  const overText = await page.evaluate(() => ({
    title: document.querySelector('#over-title').textContent.trim(),
    reward: (document.querySelector('#over-reward').textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70),
    cta: [...document.querySelectorAll('#modal-over .pause-buttons button')].map((b) => b.textContent.trim()),
  }));
  await page.close();
  rows.push({ vp: vp.tag, hasDs, errors, mGuide, mRec, mCx, mOver, overText });
  console.log(`[${vp.tag}] __ds=${hasDs} · 오류 ${errors.length} · 안내 ${mGuide.card ? mGuide.card.inside : '-'} · 전적 ${mRec.card ? mRec.card.inside : '-'} · 도감 ${mCx.card ? mCx.card.inside : '-'} · 결과 ${mOver.card ? mOver.card.inside : '-'} (${mOver.card ? mOver.card.scroll : '-'}) · <44 ${mOver.tiny.length} · <11 ${mOver.small.length}`);
}

await browser.close();
server.close();
// 실행을 나눠도 사실 기록이 합쳐지게 한다(같은 뷰포트는 새 값으로 교체)
const FACTS = path.join(OUT, 'prod-facts.json');
let merged = rows;
try {
  const prev = JSON.parse(fs.readFileSync(FACTS, 'utf8'));
  const mine = new Set(rows.map((r) => r.vp));
  merged = [...(prev.rows || []).filter((r) => !mine.has(r.vp)), ...rows];
} catch {}
fs.writeFileSync(FACTS, JSON.stringify({ root: ROOT, ranAt: new Date().toISOString(), rows: merged }, null, 2));
