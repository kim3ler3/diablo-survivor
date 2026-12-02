// PROJECT 3 PHASE L — 라이브(GitHub Pages) 실검증 + 스크린샷
//   사용: node scripts/verify-live-project3.mjs
//   확인: 최신 번들 반영 · window.__ds 미노출 · 콘솔/페이지/네트워크 오류 0 · PC·모바일 실제 플레이
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const LIVE = process.env.DS_URL || 'https://kim3ler3.github.io/diablo-survivor/';
const OUT = '/workspace/reports/diablo-survivor-project3-phase-l';
const EXPECT_BUNDLE = process.env.DS_BUNDLE || 'index-CGjBEpA2.js';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
const fails = [];
const problems = [];
function check(name, ok, detail = '') {
  if (ok) pass++;
  else { fail++; fails.push(name); }
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
}

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3l-live-${process.pid}`],
  headless: 'shell',
});

async function run(label, vp, opts = {}) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport(vp);
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console] ' + m.text()); });
  page.on('requestfailed', (r) => logs.push('[requestfailed] ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  const target = LIVE + (LIVE.includes('?') ? '&' : '?') + 'cb=' + Date.now();
  const resp = await page.goto(target, { waitUntil: 'networkidle0', timeout: 120000 });
  check(`${label} · 라이브 응답 200`, resp && resp.status() === 200, resp ? String(resp.status()) : 'no response');
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 120000 });
  await sleep(700);
  check(`${label} · window.__ds 미노출`, await page.evaluate(() => typeof window.__ds === 'undefined'));
  const bundles = await page.evaluate(() => [...document.querySelectorAll('script[src], link[href]')].map((e) => e.getAttribute('src') || e.getAttribute('href')));
  check(`${label} · 최신 번들(${EXPECT_BUNDLE}) 반영`, bundles.some((b) => b && b.includes(EXPECT_BUNDLE)), bundles.join(' ').slice(0, 160));
  const home = await page.evaluate(() => ({
    title: document.title,
    heroes: document.querySelectorAll('#hero-list .hero-card').length,
    stages: 0,
    bodyH: document.body.getBoundingClientRect().height,
  }));
  check(`${label} · 홈 직업 카드 3`, home.heroes === 3, String(home.heroes));
  await page.screenshot({ path: path.join(OUT, `live-${label}-01-home.png`) });

  // 실제 플레이: 직업 → 난이도 → 시작 → 전장
  const click = (sel) => page.evaluate((s) => { const el = document.querySelector(s); if (el) { el.scrollIntoView({ block: 'center' }); el.click(); return true; } return false; }, sel);
  const heroSel = opts.hero || 'sorceress';
  check(`${label} · 직업 선택`, await click(`.hero-card[data-hero="${heroSel}"]`));
  await sleep(200);
  await click('#diff-btns .diff-btn[data-diff="easy"]');
  await sleep(200);
  await click('#btn-start');
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, `live-${label}-02-stage-select.png`) });
  const startOk = await click(`#stage-list .stage-card[data-stage="forest"]`);
  check(`${label} · 전장 진입`, startOk);
  await page.waitForFunction(() => !document.querySelector('#hud').classList.contains('hidden'), { timeout: 30000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    await page.evaluate(() => document.querySelector('#modal-levelup .pick-card')?.click());
    await sleep(400);
  }
  const battle = await page.evaluate(() => ({
    hud: !document.querySelector('#hud').classList.contains('hidden'),
    hp: document.querySelector('#hud-hp-txt')?.textContent,
    timer: document.querySelector('#hud-timer')?.textContent,
    slots: document.querySelectorAll('#hud-slots .slot').length,
    over: !document.querySelector('#modal-over').classList.contains('hidden'),
  }));
  check(`${label} · 전투 20초 진행(HUD·HP·슬롯)`, battle.hud && !battle.over, JSON.stringify(battle));
  await page.screenshot({ path: path.join(OUT, `live-${label}-03-battle.png`) });
  await click('#btn-pause');
  await sleep(600);
  const pause = await page.evaluate(() => ({
    open: !document.querySelector('#modal-pause').classList.contains('hidden'),
    quality: document.querySelectorAll('#quality-btns .dmg-mode-btn').length,
    audio: !!document.querySelector('#bgm-range') && !!document.querySelector('#sfx-range'),
    shake: !!document.querySelector('#shake-range'),
  }));
  check(`${label} · 일시정지(품질 3·사운드·흔들림)`, pause.open && pause.quality === 3 && pause.audio && pause.shake, JSON.stringify(pause));
  await page.screenshot({ path: path.join(OUT, `live-${label}-04-pause.png`) });
  await click('#btn-resume');
  await sleep(500);
  check(`${label} · 콘솔·페이지·요청 오류 0`, logs.length === 0, logs.slice(0, 3).join(' | '));
  if (logs.length) problems.push(...logs);
  await page.close();
  return { battle, pause, logs: logs.length };
}

const pc = await run('pc', { width: 1280, height: 800, deviceScaleFactor: 1 }, { hero: 'barbarian' });
const mobile = await run('mobile', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { hero: 'sorceress' });

await browser.close();
const summary = { url: LIVE, at: new Date().toISOString(), pass, fail, fails, problems, pc, mobile };
fs.writeFileSync(path.join(OUT, 'verify-live-project3.json'), JSON.stringify(summary, null, 2));
console.log(`\n라이브 검증 — ${pass}/${pass + fail} ${fail === 0 ? 'ALL PASS' : 'FAIL'}`);
process.exit(fail === 0 ? 0 : 1);
