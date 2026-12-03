// DARK SURVIVORS — PROJECT 4 PHASE C · 메인 로비 감사
//   사용: node scripts/audit-project4-phase-c.mjs [--root dist-debug] [--tag after] [--vp all|1280x800]
//   확인: 4해상도(1280×800·390×844·360×640·844×390)에서
//     · 문서·로비 가로 넘침, 시작 버튼이 스크롤 없이 화면 안인지
//     · 주요 블록(계정 바·로고·영웅 목록·상세·초월·난이도·안내·기록·출격) 겹침
//     · 44px 미만 터치 타겟(실제 히트 영역 포함) 0건
//     · 11px 미만 글자 0건, 의도하지 않은 텍스트 잘림 0건
//     · 설정(일시정지 카드 재사용) 모달이 화면 안에 들어오는지
//   결과: /workspace/reports/diablo-survivor-project4-phase-c/audit-<tag>.json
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-c';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5531));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4c-audit-${process.pid}`],
  headless: 'shell',
});
const errors = [];
const results = [];

let VPS = [
  { w: 1280, h: 800, tag: '1280×800', dpr: 1, mobile: false },
  { w: 390, h: 844, tag: '390×844', dpr: 2, mobile: true },
  { w: 360, h: 640, tag: '360×640', dpr: 2, mobile: true },
  { w: 844, h: 390, tag: '844×390', dpr: 1, mobile: true },
  { w: 768, h: 700, tag: '768×700', dpr: 2, mobile: true },
];
if (VP_FILTER !== 'all') VPS = VPS.filter((v) => v.tag === VP_FILTER);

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
  await sleep(350);

  const measure = () =>
    page.evaluate(() => {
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
      // 히트 영역(::before 확장 포함) — 요소 자신 + 의사 요소 확장은 offset 계산으로 근사
      const hit = (el) => {
        const b = el.getBoundingClientRect();
        return { w: b.width, h: b.height };
      };
      const small = [];
      for (const el of document.querySelectorAll('#screen-home button, #screen-home [role="button"], #screen-home .home-link, #screen-home .acct-btn, #screen-home .diff-btn, #screen-home .hero-card')) {
        if (!vis(el)) continue;
        const h = hit(el);
        if (h.w < 44 || h.h < 44) small.push(`${el.id || el.className.split(' ')[0]} ${Math.round(h.w)}x${Math.round(h.h)}`);
      }
      const tinyText = [];
      for (const el of document.querySelectorAll('#screen-home *')) {
        if (!vis(el)) continue;
        if (el.children.length && el.tagName !== 'IMG') continue;
        const t = (el.textContent || '').trim();
        if (!t) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 11) tinyText.push(`${el.className || el.tagName} ${fs}px "${t.slice(0, 12)}"`);
      }
      const clipped = [];
      for (const el of document.querySelectorAll('#screen-home *')) {
        if (!vis(el)) continue;
        if (el.children.length && el.tagName !== 'IMG') continue;
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis') continue;
        if ((cs.overflowX === 'hidden' || cs.overflowY === 'hidden') && (el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1)) {
          clipped.push(`${el.className || el.tagName} ${el.scrollWidth - el.clientWidth}x${el.scrollHeight - el.clientHeight}`);
        }
      }
      const sels = ['#account-bar', '.home-head', '.home-select-label', '#hero-list', '#hero-detail', '#home-arsenal', '.diff-select', '.home-steps', '.home-foot', '.launch'];
      const blocks = sels
        .map((s) => ({ s, el: document.querySelector(s) }))
        .filter((b) => b.el && vis(b.el))
        .map((b) => ({ s: b.s, r: rect(b.el) }));
      const overlaps = [];
      for (let i = 0; i < blocks.length; i++)
        for (let j = i + 1; j < blocks.length; j++) {
          const a = blocks[i];
          const b = blocks[j];
          if (a.s === '.launch' || b.s === '.launch') continue; // sticky 출격 바는 겹침 허용(하단 고정)
          const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
          const oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
          if (ox > 1.5 && oy > 1.5) overlaps.push(`${a.s}∩${b.s} ${Math.round(ox)}x${Math.round(oy)}`);
        }
      const start = document.querySelector('#btn-start');
      const sb = start.getBoundingClientRect();
      const wrap = document.querySelector('.home-wrap');
      return {
        docW: document.documentElement.scrollWidth,
        vw,
        docH: document.documentElement.scrollHeight,
        vh,
        wrapScroll: wrap ? [wrap.scrollHeight, wrap.clientHeight] : null,
        start: { ...rect(start), inView: sb.top >= -1 && sb.bottom <= vh + 1 && sb.left >= -1 && sb.right <= vw + 1 },
        small,
        tinyText,
        clipped,
        overlaps,
        blocks,
      };
    });

  const guest = await measure();
  // 계정 상태(금전·강화 표시)
  await page.evaluate(() => {
    const ds = window.__ds;
    ds.ui.signup('p4caudit', 'test1234');
    ds.ui.toHome();
  });
  await sleep(400);
  const account = await measure();
  // 설정 모달
  await page.evaluate(() => document.querySelector('#btn-settings').click());
  await sleep(400);
  const settings = await page.evaluate(() => {
    const card = document.querySelector('#modal-pause .modal-card');
    const b = card.getBoundingClientRect();
    const bgm = document.querySelector('#bgm-range').getBoundingClientRect();
    return {
      open: !document.querySelector('#modal-pause').classList.contains('hidden'),
      title: (document.querySelector('#modal-pause .screen-title') || {}).textContent,
      kicker: (document.querySelector('#modal-pause .levelup-kicker') || {}).textContent,
      resume: (document.querySelector('#btn-resume') || {}).textContent,
      quitHidden: getComputedStyle(document.querySelector('#btn-quit')).display === 'none',
      statsEmpty: (document.querySelector('#pause-stats') || {}).textContent.trim() === '',
      card: { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) },
      inView: b.top >= -1 && b.bottom <= window.innerHeight + 1 && b.left >= -1 && b.right <= window.innerWidth + 1,
      slidersInView: bgm.width > 40 && bgm.left >= 0 && bgm.right <= window.innerWidth,
    };
  });
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(250);
  // 설정을 닫은 뒤에도 로비가 그대로인지
  const afterClose = await measure();

  const row = { vp: vp.tag, guest, account, settings, afterClose };
  results.push(row);
  const sum = (k) => account[k].length;
  console.log(
    `${vp.tag} · 가로넘침 ${account.docW - account.vw} · 로비스크롤 ${account.wrapScroll[0]}/${account.wrapScroll[1]} · 시작버튼 ${account.start.inView ? '보임' : '화면밖'} · 44px미만 ${sum('small')} · 11px미만 ${sum('tinyText')} · 잘림 ${sum('clipped')} · 겹침 ${account.overlaps.length} · 설정 ${settings.open && settings.inView ? 'OK' : 'NG'}`
  );
  if (account.small.length) console.log('   44px 미만:', account.small.join(' | '));
  if (account.tinyText.length) console.log('   11px 미만:', account.tinyText.join(' | '));
  if (account.clipped.length) console.log('   잘림:', account.clipped.join(' | '));
  if (account.overlaps.length) console.log('   겹침:', account.overlaps.join(' | '));
  await page.close();
}
fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ errors, results }, null, 1));
await browser.close();
server.close();
console.log(`\n콘솔·페이지 오류 ${errors.length}건`);
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
