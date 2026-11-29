// 라이브 PC 화면(1440×900) 확인 · 스크린샷 — v2.2
import fs from 'node:fs';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const LIVE = 'https://kim3ler3.github.io/diablo-survivor/';
const OUT = '/workspace/browser/diablo-survivor-v22-live-2026-11-29';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-diablo-v22-pc'],
  headless: 'shell',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(LIVE, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 45000 });
await sleep(600);
const checks = [];
const ck = (n, c, d = '') => { checks.push(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!c) process.exitCode = 1; };
ck('PC 홈 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.documentElement.scrollHeight <= window.innerHeight + 1));
await page.screenshot({ path: `${OUT}/live-08-home-1440x900.png` });
console.log('SHOT', `${OUT}/live-08-home-1440x900.png`);
await page.evaluate(() => {
  window.__ds.ui.signup('pc22', 'abcd');
  window.__ds.ui.setDifficulty('easy');
  window.__ds.ui.selectHero('sorceress');
  window.__ds.ui.startGame('forest');
});
await sleep(600);
await page.evaluate(() => {
  const g = window.__ds.game;
  g.debug.god();
  for (let i = 0; i < 200; i++) g.frame(1000 / 60);
  window.__ds.ui.setSpeed(3);
  window.__ds.ui.syncHud();
});
await sleep(500);
const hud = await page.evaluate(() => ({
  text: document.querySelector('#hud-hp-txt').textContent,
  w: document.querySelector('#hud-hp').getBoundingClientRect().width,
  speed: document.querySelector('#btn-speed').textContent,
  scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
}));
ck('PC HUD 체력바 표시', /^HP \d+ \/ \d+$/.test(hud.text), hud.text);
ck('PC 체력바 폭 420px 상한', hud.w <= 421, `${Math.round(hud.w)}px`);
ck('PC 3x 표기', hud.speed === '3x', hud.speed);
ck('PC 플레이 넘침 없음', hud.scroll[0] <= 1441 && hud.scroll[1] <= 901, hud.scroll.join('x'));
await page.screenshot({ path: `${OUT}/live-09-play-1440x900.png` });
console.log('SHOT', `${OUT}/live-09-play-1440x900.png`);
ck('PC 콘솔 에러 0건', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log('\n===== PC 1440×900 =====');
checks.forEach((c) => console.log(c));
await browser.close();
