// DARK SURVIVORS — PROJECT 4 PHASE A · 전 화면 실제 캡처 + 측정
//   사용: DS_ROOT=<dist|dist-debug> MODE=prod|dbg ONLY=pc|mob|all node scripts/shot-project4-phase-a.mjs
//   운영 빌드(dist)에서 18개 화면을 실제 클릭 동선으로 캡처하고, 운영 빌드에서 빠르게 재현할 수 없는
//   상태(초월 카드·보물상자·보스 HUD·승리·패배·저장 손상)는 디버그 빌드(dist-debug, 같은 UI)에서 강제해 캡처한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const MODE = process.env.MODE || 'prod';
const OUT = process.env.DS_OUT || '/workspace/reports/diablo-survivor-project4-phase-a';
const SHOTS = path.join(OUT, 'shots');
const PORT = Number(process.env.DS_PORT || 5461);
const ONLY = process.env.ONLY || 'all';
const want = (k) => ONLY === 'all' || ONLY === k;
fs.mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const shots = [];
const metrics = [];
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--disable-gpu', `--user-data-dir=/workspace/.tmp/chrome-profile-p4a-${MODE}-${ONLY}`],
  headless: 'shell',
});

const prefix = (MODE === 'prod' ? 'prod-' : 'dbg-');
const click = async (page, sel, label) => {
  const ok = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    // 문서 스크롤을 건드리지 않는다(#app fixed + scrollIntoView 가 페이지를 밀어 캡처가 어긋난다)
    el.click();
    return true;
  }, sel);
  if (!ok) console.log('  ! 없음 ', label || sel);
  return ok;
};
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent?.trim() || '', sel);
const resetScroll = (page) => page.evaluate(() => { window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; });
const shot = async (page, name, opts = {}) => {
  await resetScroll(page);
  if (!opts.noAnim) await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await sleep(opts.wait ?? 200);
  const file = path.join(SHOTS, name + '.png');
  if (opts.sel) {
    const el = await page.$(opts.sel);
    if (!el) { console.log('  ! 엘리먼트 없음', opts.sel); return; }
    try {
      await el.screenshot({ path: file });
    } catch {
      // 화면 밖(스크롤 필요)이면 그 요소를 스크롤해 다시 시도하고, 그래도 안 되면 화면 전체를 남긴다
      await page.evaluate((s) => { document.querySelector(s)?.scrollIntoView({ block: 'center' }); }, opts.sel);
      await sleep(260);
      try { await el.screenshot({ path: file }); } catch { await page.screenshot({ path: file }); }
    }
  } else {
    await page.screenshot({ path: file });
  }
  shots.push({ mode: MODE, name, file });
  console.log('  · ' + name);
};

// 화면 계측 — 넘침·잘림·터치 타겟·작은 글자
const measure = async (page, tag) => {
  await resetScroll(page);
  await page.evaluate(() => { document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); });
  await sleep(80);
  const m = await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const vis = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0 && !el.closest('.hidden');
    };
    const nameOf = (el) => {
      const lbl = (el.getAttribute('aria-label') || el.textContent || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : ''}${lbl ? ' "' + lbl + '"' : ''}`;
    };
    const targets = [...document.querySelectorAll('button, a[href], input, select, [role=button], .hero-card, .diff-btn, .stage-card, .pick-card, .cx-row, .ch-tab, .codex-tab, .dmg-mode-btn, .audio-mute, .home-link')].filter(vis);
    const small = [];
    for (const el of targets) {
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) small.push({ el: nameOf(el), w: +r.width.toFixed(1), h: +r.height.toFixed(1) });
    }
    const tiny = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el) || !vis(el)) continue;
      seen.add(el);
      if (['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11) tiny.push({ el: nameOf(el), fs: +fs.toFixed(1), text: t.textContent.trim().slice(0, 26) });
    }
    const clipped = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el)) continue;
      const s = getComputedStyle(el);
      if (s.overflow === 'visible' || s.overflowX === 'auto' || s.overflowY === 'auto' || s.overflow === 'auto') continue;
      const cw = el.clientWidth, ch = el.clientHeight;
      if (cw > 0 && ch > 0 && (el.scrollWidth > cw + 2 || el.scrollHeight > ch + 2) && el.children.length === 0) {
        clipped.push({ el: nameOf(el), cw, ch, sw: el.scrollWidth, sh: el.scrollHeight });
      }
    }
    const card = document.querySelector('.modal:not(.hidden) .modal-card');
    const cb = card ? card.getBoundingClientRect() : null;
    return {
      vw, vh,
      docScrollW: document.documentElement.scrollWidth,
      docScrollH: document.documentElement.scrollHeight,
      bodyScrollH: document.body.scrollHeight,
      appRect: (() => { const a = document.querySelector('#app'); const r = a?.getBoundingClientRect(); return r ? { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), h: +r.height.toFixed(1) } : null; })(),
      hOverflow: document.documentElement.scrollWidth - vw,
      vOverflow: document.documentElement.scrollHeight - vh,
      scrollTops: { win: window.scrollY, html: document.documentElement.scrollTop, body: document.body.scrollTop },
      card: cb ? { left: +cb.left.toFixed(1), top: +cb.top.toFixed(1), w: +cb.width.toFixed(1), h: +cb.height.toFixed(1), bottom: +cb.bottom.toFixed(1) } : null,
      cardInside: cb ? cb.left >= -1 && cb.right <= vw + 1 && cb.top >= -1 && cb.bottom <= vh + 1 : null,
      targetCount: targets.length,
      smallTargets: small,
      tinyText: tiny,
      clippedText: clipped,
    };
  }).catch((e) => ({ error: String(e) }));
  metrics.push({ mode: MODE, tag, ...m });
  const issues = [];
  if (m.hOverflow > 1) issues.push(`가로넘침 ${m.hOverflow}px`);
  if (m.vOverflow > 1) issues.push(`세로넘침 ${m.vOverflow}px`);
  if (m.cardInside === false) issues.push('모달카드 화면밖');
  if (m.smallTargets?.length) issues.push(`<44px 타겟 ${m.smallTargets.length}`);
  if (m.tinyText?.length) issues.push(`<11px 글자 ${m.tinyText.length}`);
  if (m.clippedText?.length) issues.push(`텍스트 잘림 ${m.clippedText.length}`);
  console.log(`  [측정] ${tag} — ${issues.length ? issues.join(' · ') : 'OK'}`);
  return m;
};

async function open(vp, label) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport(vp);
  page.on('pageerror', (e) => errors.push(`[${label}][pageerror] ` + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${label}][console] ` + m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  const exposed = await page.evaluate(() => typeof window.__ds !== 'undefined');
  console.log(`  · ${label}: window.__ds=${exposed}`);
  return page;
}

async function fresh(page) {
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(450);
}

async function signup(page, id = 'audit') {
  await click(page, '#btn-login');
  await sleep(220);
  await click(page, '#acct-switch');
  await sleep(180);
  await page.evaluate((uid) => {
    document.querySelector('#acct-id').value = uid;
    document.querySelector('#acct-pw').value = 'test1234';
    document.querySelector('#acct-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  }, id);
  await sleep(650);
  return text(page, '#acct-name');
}

async function closeTop(page) {
  await page.evaluate(() => {
    document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    document.querySelectorAll('.modal .modal-card').forEach((c) => (c.scrollTop = 0));
  });
  await sleep(160);
}

async function startRun(page, hero = 'amazon', diff = 'normal', stage = 'forest') {
  await page.evaluate(() => { if (window.__ds) window.__ds.ui.show('home'); });
  await click(page, `.hero-card[data-hero="${hero}"]`, hero);
  await sleep(120);
  await click(page, `#diff-btns .diff-btn[data-diff="${diff}"]`, diff);
  await sleep(120);
  await click(page, '#btn-start');
  await sleep(300);
  await click(page, `#stage-list .stage-card[data-stage="${stage}"]`, stage);
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 40000 });
  await sleep(500);
}

async function clearLevelups(page, maxRounds = 14) {
  for (let i = 0; i < maxRounds; i++) {
    const open = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (!open) {
      await sleep(300);
      const again = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
      if (!again) return true;
      continue;
    }
    await page.evaluate(() => { const c = document.querySelector('#modal-levelup .pick-card'); c?.click(); });
    await sleep(260);
  }
  return false;
}

async function waitLevelup(page, maxMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const on = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (on) return true;
    await page.evaluate(() => { const c = document.querySelector('#modal-levelup .pick-card'); if (c) c.click(); });
    await sleep(300);
  }
  return false;
}

async function playToLevelup(page, seconds = 60) {
  // WASD로 네 방향을 훑어 경험치 젬을 줍는다(모바일 뷰포트에서도 키 입력은 동작).
  const t0 = Date.now();
  const dirs = ['d', 's', 'a', 'w'];
  let i = 0;
  while (Date.now() - t0 < seconds * 1000) {
    const on = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
    if (on) return true;
    const k = dirs[i++ % dirs.length];
    await page.keyboard.down(k).catch(() => {});
    await sleep(620);
    await page.keyboard.up(k).catch(() => {});
  }
  return false;
}

// ---------------- 운영 빌드: 실제 클릭 동선 ----------------
async function prodPass(vp, mobile, step = 'all') {
  const label = mobile ? 'prod-mobile' : 'prod-pc';
  const size = mobile ? 'mob' : 'pc';
  const page = await open(vp, label);
  const doStep = (s) => step === 'all' || step === s;
  if (!doStep('home')) {
    // 이전 단계 실행에서 남은 프로필 계정을 그대로 쓴다(없으면 새로 가입)
    const logged = await page.evaluate(() => !document.querySelector('#btn-logout').classList.contains('hidden'));
    if (!logged) { await signup(page); await sleep(400); }
  }
  if (doStep('home')) {
  await fresh(page);

  // 1. 메인 로비 (게스트 → 계정)
  await measure(page, `${size} 로비(게스트)`);
  await shot(page, `${prefix}01-lobby-guest-${size}`);
  await click(page, '#btn-login');
  await sleep(250);
  await measure(page, `${size} 로그인/계정 모달`);
  await shot(page, `${prefix}09-account-login-${size}`);
  // 오류 메시지 — 잘못된 로그인
  await page.evaluate(() => {
    document.querySelector('#acct-id').value = '없는사용자';
    document.querySelector('#acct-pw').value = 'wrong';
    document.querySelector('#acct-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
  await sleep(500);
  await measure(page, `${size} 로그인 오류 메시지`);
  await shot(page, `${prefix}18-error-login-${size}`);
  await click(page, '#acct-close');
  await sleep(200);

  const who = await signup(page);
  console.log('  · 가입:', who);
  await measure(page, `${size} 로비(계정)`);
  await shot(page, `${prefix}01-lobby-account-${size}`);

  // 2·3. 직업 선택/직업 상세 — 세 직업 모두
  for (const h of ['barbarian', 'sorceress', 'amazon']) {
    await click(page, `.hero-card[data-hero="${h}"]`, h);
    await sleep(320);
    await measure(page, `${size} 직업선택·상세(${h})`);
    await shot(page, `${prefix}02-hero-select-${h}-${size}`);
    await shot(page, `${prefix}03-hero-detail-${h}-${size}`, { sel: '#hero-detail' });
  }
  await shot(page, `${prefix}02-hero-list-${size}`, { sel: '#hero-list' });

  // 5. 난이도 선택
  for (const d of ['easy', 'normal', 'hard']) {
    await click(page, `#diff-btns .diff-btn[data-diff="${d}"]`, d);
    await sleep(200);
  }
  await measure(page, `${size} 난이도(어려움 선택)`);
  await shot(page, `${prefix}05-difficulty-${size}`, { sel: '#diff-select' });
  await shot(page, `${prefix}05-home-bottom-${size}`, { sel: '.home-bottom' });
  await click(page, `#diff-btns .diff-btn[data-diff="normal"]`);
  await sleep(150);

  // 4. 전장 선택
  await click(page, '#btn-start');
  await sleep(500);
  await measure(page, `${size} 전장 선택`);
  await shot(page, `${prefix}04-stage-select-${size}`);
  await shot(page, `${prefix}04-stage-list-${size}`, { sel: '#stage-list' });
  await click(page, '#btn-stage-back');
  await sleep(300);
  }

  if (doStep('modals')) {
  // 6. 영구 강화
  await click(page, '#btn-shop');
  await sleep(450);
  await measure(page, `${size} 영구강화`);
  await shot(page, `${prefix}06-shop-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-shop .modal-card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(220);
  await shot(page, `${prefix}06-shop-bottom-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-shop .modal-card'); if (c) c.scrollTop = 0; });
  // 금전 부족 피드백(오류 메시지 계열)
  await click(page, '#shop-list .shop-buy', '구매');
  await sleep(350);
  await measure(page, `${size} 영구강화(금전부족 피드백)`);
  await shot(page, `${prefix}18-shop-feedback-${size}`);
  await click(page, '#btn-shop-close');
  await sleep(200);

  // 7. 도전과제
  await click(page, '#btn-challenges');
  await sleep(450);
  await measure(page, `${size} 도전과제`);
  await shot(page, `${prefix}07-challenges-${size}`);
  for (const f of ['claim', 'done', 'locked']) {
    await click(page, `#ch-tabs .ch-tab[data-filter="${f}"]`, f);
    await sleep(280);
    await shot(page, `${prefix}07-challenges-${f}-${size}`);
  }
  await page.evaluate(() => { const c = document.querySelector('#modal-challenges .modal-card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(220);
  await shot(page, `${prefix}07-challenges-bottom-${size}`);
  await click(page, '#btn-ch-close');
  await sleep(200);

  // 8. 무기 도감
  await click(page, '#btn-codex');
  await sleep(450);
  await measure(page, `${size} 무기도감`);
  await shot(page, `${prefix}08-codex-weapons-${size}`);
  await click(page, '#codex-list .cx-row', '도감 첫 칸');
  await sleep(300);
  await shot(page, `${prefix}08-codex-weapon-detail-${size}`);
  for (const t of ['evolutions', 'passives']) {
    await click(page, `#codex-tabs .codex-tab[data-tab="${t}"]`, t);
    await sleep(320);
    await shot(page, `${prefix}08-codex-${t}-${size}`);
  }
  await click(page, '#btn-codex-close');
  await sleep(200);

  // 9. 계정 및 설정
  await click(page, '#btn-account');
  await sleep(450);
  await measure(page, `${size} 계정 관리`);
  await shot(page, `${prefix}09-account-manage-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-account .modal-card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(200);
  await shot(page, `${prefix}09-account-manage-bottom-${size}`);
  await click(page, '#acct-close');
  await sleep(200);

  // 17. 저장 내보내기·가져오기
  await click(page, '#btn-storage');
  await sleep(450);
  await measure(page, `${size} 저장/복구`);
  await shot(page, `${prefix}17-storage-${size}`);
  const dl = path.join(OUT, 'downloads');
  fs.mkdirSync(dl, { recursive: true });
  const client = await page.createCDPSession();
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }).catch(() => {});
  await click(page, '#st-export');
  await sleep(700);
  await shot(page, `${prefix}17-storage-export-${size}`);
  // 잘못된 파일 가져오기 → 오류 메시지
  const bad = path.join(OUT, 'bad-import.json');
  fs.writeFileSync(bad, '{ this is not a save');
  const fileInput = await page.$('#st-file');
  if (fileInput) await fileInput.uploadFile(bad);
  await sleep(700);
  await measure(page, `${size} 저장(가져오기 오류)`);
  await shot(page, `${prefix}18-error-import-${size}`);
  await click(page, '#btn-st-close');
  await sleep(200);

  // 18. 안내
  await click(page, '#btn-guide');
  await sleep(400);
  for (let i = 0; i < 5; i++) {
    await measure(page, `${size} 안내 ${i + 1}단계`);
    await shot(page, `${prefix}18-guide-${i + 1}-${size}`);
    if (i < 4) { await click(page, '#guide-next'); await sleep(260); }
  }
  await click(page, '#guide-close');
  await sleep(200);
  }

  if (doStep('play')) {
  // 10. 전투 HUD + 11. 레벨업 + 15. 일시정지 + 확인 모달
  await startRun(page, 'amazon', 'normal', 'forest');
  await page.evaluate(() => { const b = document.querySelector('#btn-speed'); b?.click(); });
  await page.mouse.click(640, 420).catch(() => {});
  await sleep(2600);
  await measure(page, `${size} 전투 HUD`);
  await shot(page, `${prefix}10-battle-hud-${size}`);
  const gotLv = await playToLevelup(page, 70);
  console.log('  · 레벨업 카드:', gotLv);
  if (gotLv) {
    await measure(page, `${size} 레벨업 선택`);
    await shot(page, `${prefix}11-levelup-${size}`);
  }
  await page.evaluate(() => { const c = document.querySelector('#modal-levelup .pick-card'); if (c) c.click(); });
  await sleep(300);
  await click(page, '#btn-pause');
  await sleep(450);
  await measure(page, `${size} 일시정지`);
  await shot(page, `${prefix}15-pause-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-pause .modal-card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(220);
  await shot(page, `${prefix}15-pause-settings-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-pause .modal-card'); if (c) c.scrollTop = 0; });
  // 나가기 확인 = 확인 모달(안내/오류 메시지 계열)
  await click(page, '#btn-quit');
  await sleep(350);
  await measure(page, `${size} 나가기 확인 모달`);
  await shot(page, `${prefix}18-confirm-quit-${size}`);
  await click(page, '#confirm-cancel');
  await sleep(200);
  await page.evaluate(() => { document.querySelector('#btn-resume')?.click(); });
  await sleep(400);

  // 전적(보너스) — 홈에서
  await page.evaluate(() => { if (window.__ds) window.__ds.ui.toHome(); });
  await page.evaluate(() => { document.querySelector('#confirm-ok')?.click(); });
  await sleep(300);
  const onHome = await page.evaluate(() => !document.querySelector('#screen-home').classList.contains('hidden'));
  if (!onHome) { await click(page, '#btn-pause'); await sleep(200); await click(page, '#btn-quit'); await sleep(200); await click(page, '#confirm-ok'); await sleep(600); }
  await click(page, '#btn-records');
  await sleep(450);
  await measure(page, `${size} 전적(보너스)`);
  await shot(page, `${prefix}19-records-${size}`);
  await click(page, '#btn-rec-close');

  // 저장 손상 안내(오류 메시지) — 마지막에 수행
  await page.evaluate(() => {
    const k = 'diablo_survivor_v22_accounts';
    const raw = localStorage.getItem(k);
    if (raw) localStorage.setItem(k + '__prev', raw);
    localStorage.setItem(k, '{corrupted!!');
  });
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(900);
  await measure(page, `${size} 저장 손상 안내`);
  await shot(page, `${prefix}18-error-storage-notice-${size}`);
  }
  await page.close();
}

// ---------------- 디버그 빌드: 운영 빌드에서 시간 안에 재현하기 어려운 상태 ----------------
async function debugPass(vp, mobile) {
  const label = mobile ? 'dbg-mobile' : 'dbg-pc';
  const size = mobile ? 'mob' : 'pc';
  const page = await open(vp, label);
  await fresh(page);
  await signup(page, 'auditdbg');
  // 도전과제·도감이 채워진 상태를 만들어 화면을 실제처럼 보이게 한다
  await page.evaluate(() => {
    const A = window.__ds.account;
    A.settleRun({ runId: 'p4a1', stage: 'forest', difficulty: 'normal', pct: 100, victory: true, kills: 640, level: 24, time: 178, hero: 'amazon', weapons: [{ id: 'multiShot', lv: 5, evo: true }, { id: 'piercer', lv: 4 }], passives: { projectiles: 2, attackPower: 1 }, bosses: ['andariel', 'duriel', 'diablo'] });
    A.settleRun({ runId: 'p4a2', stage: 'hell', difficulty: 'hard', pct: 72, victory: false, kills: 410, level: 19, time: 140, hero: 'sorceress', weapons: [{ id: 'frozenOrb', lv: 4 }], passives: { attackPower: 1 }, bosses: ['mephisto'] });
    A.buyUpgrade('atk', 3);
    window.__ds.ui.accountUi();
  });
  await sleep(300);

  // 초월 · 보물상자 — 무기 Lv.5 + 짝 패시브 Lv.1 → 보물상자(TREASURE) 모달에 초월 카드
  await page.evaluate(() => {
    window.__ds.ui.setDifficulty('normal');
    window.__ds.ui.selectHero('amazon');
    window.__ds.ui.startGame('forest');
    window.__ds.game.debug.god();
  });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 40000 });
  await sleep(700);
  await clearLevelups(page);
  // 11. 레벨업 선택 — 경험치를 강제로 올려 카드 3장을 띄운다
  await page.evaluate(() => window.__ds.game.addXp(400));
  await page.waitForFunction(() => !document.querySelector('#modal-levelup').classList.contains('hidden'), { timeout: 8000 }).catch(() => {});
  await measure(page, `${size} 레벨업 선택`);
  await shot(page, `${prefix}11-levelup-${size}`);
  await clearLevelups(page);
  // 초월·보물상자는 새 판에서 슬롯 여유를 확보한 뒤 조건을 만든다(레벨업 카드로 슬롯이 차는 것을 피함)
  await page.evaluate(() => window.__ds.ui.toHome());
  await sleep(450);
  await page.evaluate(() => window.__ds.ui.playHero('amazon', 'forest', 'normal'));
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  await sleep(600);
  await clearLevelups(page);
  // 보물상자 초월 조건 만들기 — 뇌창 폭풍 Lv.5 + 자석 Lv.1
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.god();
    g.debug.maxWeapon('lightningFury');
    g.debug.givePassive('magnet', 1);
  });
  await sleep(300);
  // 보물상자 줍기 전 — 상자를 플레이어 옆에 떨어뜨리고 잠깐 이동해 보이게
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.spawnChest();
    g.player.x -= 180;
  });
  await sleep(500);
  await measure(page, `${size} 보물상자(필드)`);
  await shot(page, `${prefix}13-chest-field-${size}`);
  await page.evaluate(() => { const g = window.__ds.game; g.player.x += 180; });
  await sleep(900);
  let chestOpen = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
  console.log('  · 보물상자 모달:', chestOpen);
  if (!chestOpen) {
    await clearLevelups(page);
    await page.evaluate(() => window.__ds.game.openChest());
    await sleep(600);
    chestOpen = await page.evaluate(() => !document.querySelector('#modal-levelup').classList.contains('hidden'));
  }
  await measure(page, `${size} 보물상자/초월 선택`);
  await shot(page, `${prefix}13-chest-open-${size}`);
  const evoCard = await page.evaluate(() => {
    const c = [...document.querySelectorAll('#modal-levelup .pick-card')].find((el) => el.classList.contains('k-evolve'));
    if (c) { c.click(); return true; }
    return false;
  });
  console.log('  · 초월 카드 선택:', evoCard);
  await sleep(600);
  await clearLevelups(page);
  await measure(page, `${size} 초월 선택 후 HUD`);
  await shot(page, `${prefix}12-after-evolve-hud-${size}`);
  // 초월 선택 모달을 한 번 더 (초월 카드가 보이는 상태 자체를 남긴다)
  await page.evaluate(() => {
    const g = window.__ds.game;
    g.debug.maxWeapon('piercer');
    g.debug.givePassive('attackPower', 1);
    g.openChest();
  });
  await sleep(700);
  await shot(page, `${prefix}12-evolution-choice-${size}`);
  await clearLevelups(page);
  await sleep(300);

  // 14. 보스 HUD
  await clearLevelups(page);
  await page.evaluate(() => window.__ds.game.debug.spawnBoss());
  await sleep(2200);
  const bossOn = await page.evaluate(() => !document.querySelector('#hud-boss').classList.contains('hidden'));
  console.log('  · 보스 HUD:', bossOn);
  await measure(page, `${size} 보스 HUD`);
  await shot(page, `${prefix}14-boss-hud-${size}`);
  await page.evaluate(() => window.__ds.game.debug.killBoss());
  await sleep(600);

  // 16a. 승리 결과
  await page.evaluate(() => window.__ds.game.debug.complete());
  await sleep(900);
  await page.evaluate(() => { const c = document.querySelector('#modal-over .modal-card'); if (c) c.scrollTop = 0; });
  await measure(page, `${size} 승리 결과`);
  await shot(page, `${prefix}16-victory-${size}`);
  await page.evaluate(() => { const c = document.querySelector('#modal-over .modal-card'); if (c) c.scrollTop = c.scrollHeight; });
  await sleep(250);
  await shot(page, `${prefix}16-victory-bottom-${size}`);
  await page.evaluate(() => { document.querySelector('#modal-over .modal-card').scrollTop = 0; });

  // 16b. 패배 결과
  await page.evaluate(() => window.__ds.ui.toHome());
  await sleep(450);
  await page.evaluate(() => { window.__ds.ui.setDifficulty('hard'); window.__ds.ui.playHero('barbarian', 'cow', 'hard'); });
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  await sleep(900);
  await page.evaluate(() => { window.__ds.game.debug.godOff(); window.__ds.game.debug.hurt(999999); });
  await sleep(1200);
  const overOn = await page.evaluate(() => !document.querySelector('#modal-over').classList.contains('hidden'));
  console.log('  · 패배 결과:', overOn);
  await measure(page, `${size} 패배 결과`);
  await shot(page, `${prefix}16-defeat-${size}`);

  // 저장 손상 안내를 디버그 빌드에서도 한 번 더 (모바일 가독성 확인)
  await page.evaluate(() => { document.querySelector('#btn-home')?.click(); });
  await sleep(400);
  await page.evaluate(() => {
    const k = 'diablo_survivor_v22_accounts';
    const raw = localStorage.getItem(k);
    if (raw) localStorage.setItem(k + '__prev', raw);
    localStorage.setItem(k, '{corrupted!!');
  });
  await page.reload({ waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(900);
  await shot(page, `${prefix}18-error-storage-notice2-${size}`);
  await page.close();
}

const PC = { width: 1280, height: 800, deviceScaleFactor: 1 };
const MOB = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const STEP = process.env.STEP || 'all';
try {
  if (MODE === 'prod') {
    if (want('pc')) await prodPass(PC, false, STEP);
    if (want('mob')) await prodPass(MOB, true, STEP);
  } else {
    if (want('pc')) await debugPass(PC, false);
    if (want('mob')) await debugPass(MOB, true);
  }
} finally {
  await browser.close();
  server.close();
  const tag = `${MODE}-${ONLY}-${STEP}`;
  fs.writeFileSync(path.join(OUT, `capture-${tag}.json`), JSON.stringify({ root: ROOT, shots, errors, metrics }, null, 2));
  await new Promise((r) => setTimeout(r, 100));
}
console.log(`완료 — ${MODE}/${ONLY} · 캡처 ${shots.length}장 · 오류 ${errors.length}`);
if (errors.length) console.log(errors.slice(0, 12).join('\n'));
