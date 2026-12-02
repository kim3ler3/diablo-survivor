// v2.4 데미지 표시 성능·가독성 측정 — 90초 이후·몬스터 200마리 이상·투사체 다수 구간
// 사용:
//   node scripts/measure-dmg-battle.mjs --label=baseline --dist=/workspace/.tmp/ds-baseline-dist
//   node scripts/measure-dmg-battle.mjs --label=after-brief --mode=brief
// 옵션: --dist(dist 경로, 기본 현재 dist) --label(출력 이름) --mode(full|brief|off, 새 빌드만) --w/--h(뷰포트)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const ROOT = arg('dist', '/workspace/drafts/diablo-survivor/dist');
const LABEL = arg('label', 'run');
const MODE = arg('mode', '');
const W = Number(arg('w', 390));
const H = Number(arg('h', 844));
const PORT = Number(arg('port', 5361));
const OUT = '/workspace/browser/diablo-survivor-v24-dmg';
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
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
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-dmg-' + LABEL],
  headless: 'shell',
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1, isMobile: W < 700, hasTouch: W < 700 },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('[console] ' + m.text());
});
const js = (fn, ...a) => page.evaluate(fn, ...a);

await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 40000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 40000 });
await sleep(300);

// 모드 지정(새 빌드) — 부팅 기본값(간략) 검증도 겸한다
if (MODE) {
  const applied = await js((m) => {
    if (!window.__ds.ui.setDamageMode) return 'no-api';
    window.__ds.ui.setDamageMode(m);
    return window.__ds.game.dmgMode;
  }, MODE);
  console.log(`모드 적용: ${MODE} → game.dmgMode=${applied}`);
}

// 판 시작 — 서리술사(연쇄 번개·유성 낙하·서리 폭풍·얼음 구체) · 지옥 성채 · 보통
await js(() => {
  const ds = window.__ds;
  ds.game.phase = 'menu';
  ds.ui.setDifficulty('normal');
  ds.ui.selectHero('sorceress');
  ds.ui.startGame('hell');
});
await sleep(400);
// 레벨업 카드가 뜨면 1번 선택
for (let i = 0; i < 6; i++) {
  const ph = await js(() => window.__ds.game.phase);
  if (ph !== 'levelup') break;
  await js(() => document.querySelector('.pick-card')?.click());
  await sleep(90);
}
await js(() => window.__ds.game.debug.god());
await js(() => window.__ds.ui.setSpeed(3));

// 90초 이후까지 진행 (레벨업 카드는 계속 1번)
await js(() => {
  const g = window.__ds.game;
  window.__pick = setInterval(() => {
    if (g.phase === 'levelup') document.querySelector('.pick-card')?.click();
    if (g.phase === 'paused') document.querySelector('#btn-resume')?.click();
  }, 60);
});
for (let i = 0; i < 70; i++) {
  const t = await js(() => window.__ds.game.time);
  if (t >= 96) break;
  await js(() => {
    const g = window.__ds.game;
    if (g.phase === 'playing') g.debug.step(1.6);
  });
  await sleep(60);
}
// 스킬 4종 만렙 + 공격/투사체 패시브 — 투사체·연쇄·광역이 동시에 쏟아지는 최악 구간
await js(() => {
  const g = window.__ds.game;
  for (const id of ['frozenOrb', 'blizzard', 'chainLightning', 'meteor']) g.debug.maxWeapon(id);
  g.debug.givePassive('attackPower', 5);
  g.debug.givePassive('projectiles', 5);
  g.debug.givePassive('attackSpeed', 5);
});
// 몬스터 200마리 이상 — 플레이어 주변에 계속 채워 늘 200마리 이상을 유지한다
await js(() => {
  const g = window.__ds.game;
  const ids = ['deathlord', 'venomlord', 'zombie', 'fallen'];
  const fill = () => {
    let guard = 0;
    while (g.enemies.length < 240 && guard++ < 400) {
      const a = Math.random() * Math.PI * 2;
      const r = 90 + Math.random() * 340;
      g.debug.spawnAt(ids[guard % ids.length], g.player.x + Math.cos(a) * r, g.player.y + Math.sin(a) * r, guard % 2 === 0);
    }
  };
  fill();
  window.__fill = setInterval(() => {
    if (g.phase === 'playing') fill();
  }, 50);
  // 보스도 함께 — 보스 피해 텍스트까지 측정
  if (!g.boss) g.debug.spawnBoss();
});
await sleep(500);

// 측정 전 레벨업 카드를 모두 닫아 'playing' 상태에서 측정한다
async function settlePlaying() {
  for (let i = 0; i < 30; i++) {
    const ph = await js(() => window.__ds.game.phase);
    if (ph === 'playing') return true;
    await js(() => {
      if (window.__ds.game.phase === 'levelup') document.querySelector('.pick-card')?.click();
      else if (window.__ds.game.phase === 'paused') document.querySelector('#btn-resume')?.click();
    });
    await sleep(90);
  }
  return false;
}
await settlePlaying();

// 계측 — 프레임/텍스트 렌더 비용, 텍스트·몬스터·투사체 수, 데미지 이벤트 수
await js(() => {
  const ds = window.__ds;
  const g = ds.game;
  const r = ds.renderer;
  const M = (window.__M = {
    textMs: [],
    frameMs: [],
    texts: [],
    drawn: [],
    enemies: [],
    proj: [],
    dmgCalls: 0,
    created: 0,
    stats0: g.dmgStats ? { ...g.dmgStats } : null,
    t0: performance.now(),
  });
  if (r.__wrappedTexts) return;
  r.__wrappedTexts = true;
  const od = r.drawTexts.bind(r);
  r.drawTexts = (ctx, gg) => {
    const a = performance.now();
    od(ctx, gg);
    M.textMs.push(performance.now() - a);
    M.texts.push(gg.texts.length);
    M.enemies.push(gg.enemies.length);
    M.proj.push(gg.projectiles.length);
  };
  const of = g.frame.bind(g);
  g.frame = (dt) => {
    const a = performance.now();
    of(dt);
    M.frameMs.push(performance.now() - a);
  };
  const ode = g.damageEnemy.bind(g);
  g.damageEnemy = (e, d, o) => {
    M.dmgCalls++;
    const before = g.texts.length;
    const out = ode(e, d, o);
    if (g.texts.length > before) M.created += g.texts.length - before;
    return out;
  };
});

// 3.2초 순수 측정 (스크린샷은 측정이 끝난 뒤)
await sleep(3200);
const res = await js(() => {
  const M = window.__M;
  const g = window.__ds.game;
  const dur = (performance.now() - M.t0) / 1000;
  const stat = (arr) => {
    if (!arr.length) return { n: 0, avg: 0, med: 0, p95: 0, max: 0 };
    const s = [...arr].sort((a, b) => a - b);
    const sum = arr.reduce((a, b) => a + b, 0);
    return {
      n: arr.length,
      avg: +(sum / arr.length).toFixed(3),
      med: +s[Math.floor(s.length * 0.5)].toFixed(3),
      p95: +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(3),
      max: +s[s.length - 1].toFixed(3),
    };
  };
  return {
    dur: +dur.toFixed(2),
    gameTime: +g.time.toFixed(1),
    fps: +(M.frameMs.length / dur).toFixed(1),
    frameMs: stat(M.frameMs),
    textMs: stat(M.textMs),
    textsLen: stat(M.texts),
    enemies: stat(M.enemies),
    proj: stat(M.proj),
    dmgCalls: M.dmgCalls,
    dmgPerSec: Math.round(M.dmgCalls / dur),
    created: M.created,
    createdPerSec: Math.round(M.created / dur),
    live: { texts: g.texts.length, enemies: g.enemies.length, projectiles: g.projectiles.length, boss: !!g.boss, mode: g.dmgMode || 'n/a' },
    dmgStats: g.dmgStats ? { ...g.dmgStats } : null,
    dmgStatsWindow: g.dmgStats && M.stats0 ? {
      events: g.dmgStats.events - M.stats0.events,
      created: g.dmgStats.created - M.stats0.created,
      merged: g.dmgStats.merged - M.stats0.merged,
      suppressed: g.dmgStats.suppressed - M.stats0.suppressed,
    } : null,
    errs: [],
  };
});
// 측정 뒤 스크린샷 2장 (90초 이후 전투) — 레벨업 카드가 떠 있으면 닫고 찍는다
await js(() => {
  const g = window.__ds.game;
  g.levelQueue = 0;
  document.querySelector('#modal-levelup')?.classList.add('hidden');
  if (g.phase !== 'playing') g.phase = 'playing';
});
await settlePlaying();
const shot1 = `${OUT}/${LABEL}-${W}x${H}-battle90.png`;
await page.screenshot({ path: shot1 });
await sleep(400);
await settlePlaying();
const shot2 = `${OUT}/${LABEL}-${W}x${H}-battle93.png`;
await page.screenshot({ path: shot2 });

res.label = LABEL;
res.mode = MODE || res.live.mode;
res.viewport = `${W}x${H}`;
res.dist = ROOT;
res.shots = [shot1, shot2];
res.errs = errs;

const txt = [
  `라벨 ${res.label} · 모드 ${res.mode} · ${res.viewport} · 게임시간 ${res.gameTime}s · 측정 ${res.dur}s`,
  `FPS ${res.fps} · 프레임 ${res.frameMs.avg}ms(중앙 ${res.frameMs.med} / p95 ${res.frameMs.p95} / 최대 ${res.frameMs.max})`,
  `drawTexts ${res.textMs.avg}ms(중앙 ${res.textMs.med} / p95 ${res.textMs.p95}) · 총 ${(res.textMs.avg * res.frameMs.n).toFixed(0)}ms`,
  `텍스트 수 평균 ${res.textsLen.avg} (p95 ${res.textsLen.p95} / 최대 ${res.textsLen.max}) · 몬스터 평균 ${res.enemies.avg} · 투사체 평균 ${res.proj.avg}`,
  `데미지 이벤트 ${res.dmgPerSec}/s · 텍스트 생성 ${res.createdPerSec}/s · dmgStats ${JSON.stringify(res.dmgStats)}`,
  `표시창(3.2s) dmgStats ${JSON.stringify(res.dmgStatsWindow)}`,
  `스크린샷 ${shot1}`,
  `스크린샷 ${shot2}`,
  res.errs.length ? `에러 ${res.errs.length}: ${res.errs.slice(0, 3).join(' | ')}` : '에러 0',
].join('\n');
console.log(txt);
fs.writeFileSync(`${OUT}/${LABEL}.json`, JSON.stringify(res, null, 2));
fs.writeFileSync(`${OUT}/${LABEL}.txt`, txt);
await browser.close();
server.close();
