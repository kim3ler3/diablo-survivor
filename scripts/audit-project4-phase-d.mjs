// DARK SURVIVORS — PROJECT 4 PHASE D · 영웅 선택·상세 감사
//   사용: node scripts/audit-project4-phase-d.mjs [--root dist-debug] [--tag audit] [--vp all|1280x800]
//   확인: 5해상도(1280×800·390×844·360×640·844×390·768×700) + 1024×768
//     · 문서·로비 스크롤 0, 시작 버튼이 스크롤 없이 화면 안
//     · 주요 블록 겹침 0 · 44px 미만 터치 타겟 0 · 11px 미만 글자 0 · 의도치 않은 잘림 0
//     · 영웅 카드 3장 · 상세 전술 칩 · 무기 6칩/초월 6칩이 상자 안에 있는지
//   결과: /workspace/reports/diablo-survivor-project4-phase-d/audit-<tag>.json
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
const OUT = '/workspace/reports/diablo-survivor-project4-phase-d';
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(arg('--port', 5591));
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
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-p4d-audit-${process.pid}`],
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
      const small = [];
      for (const el of document.querySelectorAll('#screen-home button, #screen-home [role="button"], #screen-home .home-link, #screen-home .acct-btn, #screen-home .diff-btn, #screen-home .hero-card')) {
        if (!vis(el)) continue;
        const b = el.getBoundingClientRect();
        if (b.width < 44 || b.height < 44) small.push(`${el.id || el.className.split(' ')[0]} ${Math.round(b.width)}x${Math.round(b.height)}`);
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
      // 의도하지 않은 잘림 — 말줄임(ellipsis)·줄수 제한(line-clamp)은 의도된 축약으로 본다
      const clipped = [];
      for (const el of document.querySelectorAll('#screen-home *')) {
        if (!vis(el)) continue;
        if (el.children.length && el.tagName !== 'IMG') continue;
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis') continue;
        if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') continue;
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
          if (a.s === '.launch' || b.s === '.launch') continue; // 고정 출격 바는 하단 겹침 허용
          const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
          const oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
          if (ox > 1.5 && oy > 1.5) overlaps.push(`${a.s}∩${b.s} ${Math.round(ox)}x${Math.round(oy)}`);
        }
      // 출격 바가 앞 블록을 덮는지(고정 바가 내용을 가리면 안 된다)
      const lb = blocks.find((b) => b.s === '.launch');
      let launchCover = null;
      if (lb) {
        const covered = blocks.filter((b) => b.s !== '.launch' && b.r.b > lb.r.t + 1 && b.r.t < lb.r.b - 1 && Math.min(b.r.r, lb.r.r) - Math.max(b.r.l, lb.r.l) > 1);
        launchCover = covered.map((b) => `${b.s} ${b.r.b - lb.r.t}px`);
      }
      const start = document.querySelector('#btn-start');
      const sb = start.getBoundingClientRect();
      const wrap = document.querySelector('.home-wrap');
      const chipBox = (groupSel, boxSel) => {
        const box = document.querySelector(boxSel);
        if (!box || !vis(box)) return null;
        const br = box.getBoundingClientRect();
        const group = [...box.querySelectorAll(groupSel)];
        return {
          n: group.length,
          out: group.filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < br.left - 1 || r.right > br.right + 1 || r.top < br.top - 1 || r.bottom > br.bottom + 1;
          }).length,
          rows: new Set(group.map((el) => Math.round(el.getBoundingClientRect().top))).size,
        };
      };
      const detail = document.querySelector('#hero-detail');
      const dEls = ['.hd-info', '.hd-tactics'].map((s) => ({ s, el: detail.querySelector(s) })).filter((x) => x.el && vis(x.el));
      const overlapIn = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1.5;
      return {
        docW: document.documentElement.scrollWidth,
        vw,
        docH: document.documentElement.scrollHeight,
        vh,
        wrapScroll: wrap ? [wrap.scrollHeight, wrap.clientHeight, wrap.scrollTop] : null,
        start: { ...rect(start), inView: sb.top >= -1 && sb.bottom <= vh + 1 && sb.left >= -1 && sb.right <= vw + 1 },
        small,
        tinyText,
        clipped,
        overlaps,
        launchCover,
        blocks,
        cards: document.querySelectorAll('#hero-list .hero-card').length,
        detailName: (detail.querySelector('.hd-name') || {}).textContent,
        detailH: { info: rect(detail.querySelector('.hd-info')), tactics: rect(detail.querySelector('.hd-tactics')), detail: rect(detail) },
        detailOverlap: dEls.length === 2 && overlapIn(dEls[0].el.getBoundingClientRect(), dEls[1].el.getBoundingClientRect()),
        skills: chipBox('.hd-skill', '#hero-detail .hd-skills'),
        evo: chipBox('.arsenal-chip', '#home-arsenal'),
        roles: detail.querySelectorAll('.hd-tac').length,
        sig: (() => {
          const el = detail.querySelector('.hd-sig');
          if (!el || !vis(el)) return null;
          return { text: el.textContent.replace(/\s+/g, ' ').trim(), clip: el.scrollWidth - el.clientWidth };
        })(),
        arsenalLabel: (document.querySelector('.arsenal-label') || {}).textContent,
      };
    });

  const guest = await measure();
  await page.evaluate(() => {
    const ds = window.__ds;
    ds.ui.signup('p4daudit', 'test1234');
    ds.ui.toHome();
  });
  await sleep(420);
  const account = await measure();
  const heroes = {};
  for (const id of ['amazon', 'sorceress', 'barbarian']) {
    await page.evaluate((hid) => window.__ds.ui.selectHero(hid), id);
    await sleep(220);
    heroes[id] = await measure();
  }
  // 설정 모달(로비에서) — 이번 단계에서 깨지지 않았는지
  await page.evaluate(() => document.querySelector('#btn-settings').click());
  await sleep(400);
  const settings = await page.evaluate(() => {
    const card = document.querySelector('#modal-pause .modal-card');
    const b = card.getBoundingClientRect();
    return {
      open: !document.querySelector('#modal-pause').classList.contains('hidden'),
      inView: b.top >= -1 && b.bottom <= window.innerHeight + 1 && b.left >= -1 && b.right <= window.innerWidth + 1,
      title: (document.querySelector('#modal-pause .screen-title') || {}).textContent,
    };
  });
  await page.evaluate(() => document.querySelector('#btn-resume').click());
  await sleep(250);

  const row = { vp: vp.tag, guest, account, heroes, settings };
  results.push(row);
  const sum = (k) => account[k].length;
  console.log(
    `${vp.tag} · 가로넘침 ${account.docW - account.vw} · 로비스크롤 ${account.wrapScroll[0]}/${account.wrapScroll[1]} · 시작버튼 ${account.start.inView ? '보임' : '화면밖'} · 44px미만 ${sum('small')} · 11px미만 ${sum('tinyText')} · 잘림 ${sum('clipped')} · 겹침 ${account.overlaps.length} · 출격바가림 ${account.launchCover.join(',') || '0'} · 카드 ${account.cards} · 전술칩 ${account.roles} · 스킬 ${account.skills.n}(${account.skills.out}밖) · 초월 ${account.evo ? account.evo.n : '숨김'}${account.evo ? '(' + account.evo.out + '밖)' : ''} · 설정 ${settings.open && settings.inView ? 'OK' : 'NG'}`,
  );
  if (account.small.length) console.log('   44px 미만:', account.small.join(' | '));
  if (account.tinyText.length) console.log('   11px 미만:', account.tinyText.join(' | '));
  if (account.clipped.length) console.log('   잘림:', account.clipped.join(' | '));
  if (account.overlaps.length) console.log('   겹침:', account.overlaps.join(' | '));
  if (account.launchCover.length) console.log('   출격 바가 덮음:', account.launchCover.join(' | '));
  for (const [id, h] of Object.entries(heroes)) {
    if (h.clipped.length || h.overlaps.length || (h.skills && h.skills.out) || (h.evo && h.evo.out) || h.detailOverlap)
      console.log(`   [${id}] 잘림 ${h.clipped.length} · 겹침 ${h.overlaps.length} · 스킬밖 ${h.skills.out} · 초월밖 ${h.evo ? h.evo.out : '-'} · 상세겹침 ${h.detailOverlap}`);
  }
  await page.close();
}
fs.writeFileSync(path.join(OUT, `audit-${TAG}.json`), JSON.stringify({ errors, results }, null, 1));
await browser.close();
server.close();
console.log(`\n콘솔·페이지 오류 ${errors.length}건`);
if (errors.length) console.log(errors.slice(0, 6).join('\n'));
