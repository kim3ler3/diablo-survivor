// v2.4 — 데미지 표시·가독성 로컬 dist 검증
// 종류 구분(일반·치명타·강력 스킬·보스) · 병합 · 상한 · 3모드(전체/간략/끄기) · localStorage 저장 ·
// 배너 가림 방지 · 피해 수치 불변(회귀) · 텍스트 생성비용 비교를 전수 검사한다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor/dist';
const OUT = '/workspace/browser/diablo-survivor-v24-dmg-verify';
const PORT = 5354;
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
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-dmg-verify'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const logs = [];
const asserts = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(0, 3).join(' / ')));
page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));

function check(name, cond, detail = '') {
  asserts.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) process.exitCode = 1;
}
let shotN = 0;
async function shot(name, opts = {}) {
  shotN++;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p, ...opts });
  console.log('SHOT', p);
  return p;
}
const js = (fn, ...a) => page.evaluate(fn, ...a);

// ---------- 1. 로드 · 기본 모드 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(300);

check('버전 2.4 이후(데미지 표시 유지)', ['2.4.0', '2.5.0', '2.6.0', '2.7.0', '2.8.0-base', '2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(await js(() => window.__ds.version)), await js(() => window.__ds.version));
check('기본 표시 모드 = 간략(brief)', (await js(() => window.__ds.game.dmgMode)) === 'brief', await js(() => window.__ds.game.dmgMode));
check('저장소 기본값 없음', (await js(() => localStorage.getItem('diablo-survivor-dmg-mode'))) === null);

// ---------- 2. 판 시작 (소서리스) ----------
await js(() => {
  const ds = window.__ds;
  ds.ui.selectHero('sorceress');
  ds.ui.startGame('forest');
});
await sleep(300);
for (let i = 0; i < 8; i++) {
  if ((await js(() => window.__ds.game.phase)) !== 'levelup') break;
  await js(() => document.querySelector('.pick-card')?.click());
  await sleep(100);
}
await js(() => window.__ds.game.debug.god());
await js(() => {
  window.__ds.game.phase = 'paused';
  window.__ds.renderer.t = 0;
});
const phaseNow = await js(() => window.__ds.game.phase);
check('검증용 일시정지 상태', phaseNow === 'paused', phaseNow);

// 헬퍼: 텍스트 초기화 + 큰 체력의 적 하나
const setup = () =>
  js(() => {
    const g = window.__ds.game;
    g.texts.length = 0;
    g.textIndex.clear();
    g.dmgStats = { events: 0, created: 0, merged: 0, suppressed: 0 };
    g.banner = null;
    g.bossAlert = null;
    const e = g.debug.spawnAt('zombie', g.player.x + 90, g.player.y);
    if (!e) return null;
    e.hp = 1e9;
    e.maxHp = 1e9;
    g.dmgTargets = { e };
    return { id: e.id, hp: e.hp };
  });

const texts = () => js(() => window.__ds.game.texts.map((t) => ({ v: t.v, kind: t.kind || 'normal', crit: !!t.crit, count: t.count || 1, target: t.target, life: +t.life.toFixed(2), vy: +t.vy.toFixed(1) })));
const stats = () => js(() => ({ ...window.__ds.game.dmgStats }));

// ---------- 3. 네 종류 구분 ----------
await setup();
let r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  g.damageEnemy(e, 120); // 일반
  const normal = g.texts[0];
  g.damageEnemy(e, 340, { critChance: 1 }); // 치명타
  const crit = g.texts[g.texts.length - 1];
  g.damageEnemy(e, 900, { heavy: true, color: '#ff8a45' }); // 강력 스킬
  const heavy = g.texts[g.texts.length - 1];
  const boss = g.debug.spawnBoss();
  boss.hp = 1e9;
  boss.maxHp = 1e9;
  g.damageEnemy(boss, 1500, { color: '#fff' }); // 보스 피해
  const bossT = g.texts[g.texts.length - 1];
  return {
    kinds: g.texts.map((t) => t.kind || 'normal'),
    normalSizeLife: normal.life,
    critLife: crit.life,
    heavyLife: heavy.life,
    bossLife: bossT.life,
    critFlag: crit.crit,
    critValue: crit.v,
    normalValue: normal.v,
    heavyColor: heavy.color,
  };
});
check('일반 피해 = kind normal', r.kinds[0] === 'normal', r.kinds[0]);
check('치명타 = kind crit + crit 플래그 + 1.75배', r.kinds[1] === 'crit' && r.critFlag === true && r.critValue === Math.round(340 * 1.75), `${r.kinds[1]} ${r.critValue} (기대 ${Math.round(340 * 1.75)})`);
check('강력 스킬 피해 = kind heavy', r.kinds[2] === 'heavy', r.kinds[2]);
check('보스 피해 = kind boss', r.kinds[3] === 'boss', r.kinds[3]);
check('종류별 수명 차등 (일반 0.72 < 강력 0.90 < 치명 1.05)', +r.normalSizeLife === 0.72 && +r.heavyLife === 0.9 && +r.critLife === 1.05, `${r.normalSizeLife}/${r.heavyLife}/${r.critLife}`);
check('보스 숫자에 ◆ 표식용 kind boss + 보랏빛 렌더', r.kinds.includes('boss'));

// ---------- 4. 병합 (간략 모드) ----------
await setup();
r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  const hp0 = e.hp;
  for (let i = 0; i < 5; i++) g.damageEnemy(e, 40);
  return { n: g.texts.length, v: g.texts[0]?.v, count: g.texts[0]?.count, hpDelta: hp0 - e.hp, stats: { ...g.dmgStats } };
});
check('간략: 같은 대상 5연타 → 텍스트 1개로 병합', r.n === 1, `texts ${r.n}`);
check('간략: 병합 숫자 = 누적 피해(40×5=200)', r.v === 200 && r.count === 5, `v ${r.v} count ${r.count}`);
check('간략: 실제 피해는 그대로 200', r.hpDelta === 200, `hp ${r.hpDelta}`);
check('간략: 생성 1 / 병합 4', r.stats.created === 1 && r.stats.merged === 4, JSON.stringify(r.stats));

// 병합 창(0.26s) 밖이면 새 숫자
r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  g.texts.length = 0;
  g.textIndex.clear();
  g.damageEnemy(e, 40);
  g.time += 0.5;
  g.damageEnemy(e, 40);
  return { n: g.texts.length, stats: { ...g.dmgStats } };
});
check('간략: 0.26s 밖 반복 피해는 새 숫자', r.n === 2, `texts ${r.n}`);

// 도트(0.5초 틱) · 연쇄 번개 태그는 더 긴 병합 창을 쓴다
r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  const reset = () => {
    g.texts.length = 0;
    g.textIndex.clear();
    g.dmgStats = { events: 0, created: 0, merged: 0, trimmed: 0, suppressed: 0 };
    g.time = 200;
  };
  reset();
  g.damageEnemy(e, 10, { tag: 'dot', color: '#8de08a' });
  g.time += 0.5;
  g.damageEnemy(e, 10, { tag: 'dot', color: '#8de08a' });
  const dot = { n: g.texts.length, v: g.texts[0]?.v, stats: { ...g.dmgStats } };
  reset();
  g.damageEnemy(e, 20, { tag: 'chain', color: '#d9ccff' });
  g.time += 0.25;
  g.damageEnemy(e, 20, { tag: 'chain', color: '#d9ccff' });
  const chain = { n: g.texts.length, v: g.texts[0]?.v, stats: { ...g.dmgStats } };
  reset();
  g.damageEnemy(e, 20, { tag: 'chain', color: '#d9ccff' });
  g.time += 0.4;
  g.damageEnemy(e, 20, { tag: 'chain', color: '#d9ccff' });
  const chainOld = { n: g.texts.length };
  reset();
  return { dot, chain, chainOld };
});
check('도트: 0.5초 간격 피해도 병합(창 0.62s)', r.dot.n === 1 && r.dot.v === 20 && r.dot.stats.merged === 1, JSON.stringify(r.dot));
check('연쇄: 0.25초 간격 연쇄 피해 병합(창 0.30s)', r.chain.n === 1 && r.chain.v === 40 && r.chain.stats.merged === 1, JSON.stringify(r.chain));
check('연쇄: 0.40초 지난 연쇄는 새 숫자', r.chainOld.n === 2, JSON.stringify(r.chainOld));

// ---------- 4-b. 광역 공격 · 보스 공격(피격) ----------
r = await js(() => {
  const g = window.__ds.game;
  g.setDamageMode('brief');
  g.texts.length = 0;
  g.textIndex.clear();
  g.dmgStats = { events: 0, created: 0, merged: 0, trimmed: 0, suppressed: 0 };
  const p = g.player;
  // 반경 90 안에 적 4마리
  const made = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const e = g.debug.spawnAt('fallen', p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60);
    if (e) {
      e.hp = 1e9;
      e.maxHp = 1e9;
      e.spawnT = 0;
      made.push(e);
    }
  }
  const hp0 = made.map((e) => e.hp);
  const n = g.areaDamage(p.x, p.y, 90, 500, { color: '#fff0a8', heavy: true });
  const kinds = [...new Set(g.texts.map((t) => t.kind))];
  const deltas = made.map((e, i) => hp0[i] - e.hp);
  // 보스의 공격(플레이어 피격) — 체력만 줄고 데미지 숫자는 생기지 않는다
  g.debug.godOff();
  g.player.invuln = 0;
  g.phase = 'playing';
  const before = g.texts.length;
  const php = g.player.hp;
  const taken = g.debug.hurtTake(30);
  const after = g.texts.length;
  const hpAfter = Math.round(g.player.hp);
  g.phase = 'paused';
  g.debug.god();
  return { n, kinds, deltas, before, after, php, hp: hpAfter, taken };
});
check('광역 공격: 범위 안 적 4마리 모두 피해', r.n >= 4 && r.deltas.every((d) => d === 500), JSON.stringify({ n: r.n, deltas: r.deltas }));
check('광역 공격 숫자 = 강력 스킬(heavy) 표시', r.kinds.length === 1 && r.kinds[0] === 'heavy', JSON.stringify(r.kinds));
check('보스 공격(피격): 체력 감소 · 데미지 숫자 없음', r.hp < r.php && r.after === r.before, JSON.stringify({ php: r.php, hp: r.hp, texts: [r.before, r.after], taken: r.taken }));

// ---------- 5. 전체 모드 = 병합 없음 ----------
await js(() => window.__ds.ui.setDamageMode('full'));
await setup();
r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  for (let i = 0; i < 5; i++) g.damageEnemy(e, 40);
  return { n: g.texts.length, vs: g.texts.map((t) => t.v), stats: { ...g.dmgStats } };
});
check('전체: 5연타 → 텍스트 5개(병합 없음)', r.n === 5 && r.vs.every((v) => v === 40), `texts ${r.n}`);
check('전체: 병합 0', r.stats.merged === 0, JSON.stringify(r.stats));

// ---------- 6. 표시 끄기 = 객체 생성 0, 피해 동일 ----------
await js(() => window.__ds.ui.setDamageMode('off'));
await setup();
r = await js(() => {
  const g = window.__ds.game;
  const e = g.dmgTargets.e;
  const hp0 = e.hp;
  for (let i = 0; i < 10; i++) g.damageEnemy(e, 70);
  return { n: g.texts.length, hpDelta: hp0 - e.hp, stats: { ...g.dmgStats } };
});
check('끄기: 데미지 텍스트 0개', r.n === 0, `texts ${r.n}`);
check('끄기: 실제 피해는 그대로 700', r.hpDelta === 700, `hp ${r.hpDelta}`);
check('끄기: created 0 · suppressed 10', r.stats.created === 0 && r.stats.suppressed === 10, JSON.stringify(r.stats));

// ---------- 7. 상한 · 중요 피해 보존 ----------
await js(() => window.__ds.ui.setDamageMode('brief'));
r = await js(() => {
  const g = window.__ds.game;
  g.texts.length = 0;
  g.textIndex.clear();
  g.dmgStats = { events: 0, created: 0, merged: 0, suppressed: 0 };
  const ids = [];
  let guard = 0;
  while (g.enemies.length < 200 && guard++ < 400) {
    const e = g.debug.spawnAt('fallen', g.player.x + 60 + (guard % 40) * 12, g.player.y + Math.floor(guard / 40) * 14);
    if (e) {
      e.hp = 1e9;
      e.maxHp = 1e9;
      ids.push(e);
    }
  }
  return { spawned: ids.length, enemies: g.enemies.length };
});
check('상한 검증용 적 200마리 준비', r.enemies >= 200, JSON.stringify(r));
r = await js(() => {
  const g = window.__ds.game;
  const list = g.enemies.filter((e) => !e.boss);
  // 중요 피해 3종을 먼저 만들고
  const a = list[0];
  g.damageEnemy(a, 999, { critChance: 1 });
  g.damageEnemy(list[1], 5000, { heavy: true });
  g.damageEnemy(g.boss, 7000);
  const before = { crit: g.texts.filter((t) => t.kind === 'crit').length, heavy: g.texts.filter((t) => t.kind === 'heavy').length, boss: g.texts.filter((t) => t.kind === 'boss').length };
  // 이후 일반 피해를 300번 쏟아붓는다
  for (let i = 0; i < 300; i++) g.damageEnemy(list[2 + (i % 190)], 30);
  return {
    n: g.texts.length,
    before,
    after: { crit: g.texts.filter((t) => t.kind === 'crit').length, heavy: g.texts.filter((t) => t.kind === 'heavy').length, boss: g.texts.filter((t) => t.kind === 'boss').length },
    stats: { ...g.dmgStats },
  };
});
check('간략: 화면 텍스트 상한 44개 유지', r.n <= 44, `texts ${r.n}`);
check('상한 초과 후에도 치명타 보존', r.after.crit >= 1, JSON.stringify(r.after));
check('상한 초과 후에도 강력 스킬 보존', r.after.heavy >= 1, JSON.stringify(r.after));
check('상한 초과 후에도 보스 피해 보존', r.after.boss >= 1, JSON.stringify(r.after));

// 전체 모드 상한 96
r = await js(() => {
  const g = window.__ds.game;
  g.setDamageMode('full');
  g.texts.length = 0;
  g.textIndex.clear();
  const list = g.enemies.filter((e) => !e.boss);
  for (let i = 0; i < 300; i++) g.damageEnemy(list[i % list.length], 30);
  const n = g.texts.length;
  g.setDamageMode('brief');
  return { n };
});
check('전체: 화면 텍스트 상한 96개 유지', r.n <= 96, `texts ${r.n}`);

// ---------- 8. 배너 가림 방지 (캔버스 스트로크 계수) ----------
r = await js(() => {
  const ds = window.__ds;
  const g = ds.game;
  const r2 = ds.renderer;
  const ctx = r2.ctx;
  g.texts.length = 0;
  g.textIndex.clear();
  g.banner = null;
  g.bossAlert = null;
  const zoom = g.zoom;
  const by = r2.h * 0.24;
  const bandY = g.cam.y + by / zoom; // 배너 띠의 월드 y
  const mk = (y) => ({ x: g.cam.x + 120, y, v: 123, color: '#fff1d6', crit: false, kind: 'normal', t: 0.2, life: 1, vy: 0 });
  const outside = [0, 1, 2, 3].map((i) => mk(g.cam.y + (by + 220 + i * 40) / zoom));
  const inside = [0, 1, 2, 3].map((i) => mk(bandY + i * 6));
  const orig = ctx.strokeText.bind(ctx);
  let count = 0;
  ctx.strokeText = (...a) => {
    count++;
    return orig(...a);
  };
  const draw = (banner) => {
    g.banner = banner;
    g.texts = [...outside, ...inside];
    count = 0;
    r2.drawTexts(ctx, g);
    return count;
  };
  const noBanner = draw(null);
  const withBanner = draw({ text: '보스 처치!', sub: '전리품을 획득하라', color: '#ffd98a', t: 0.3, life: 2 });
  // 보스 경고 띠도 같은 규칙
  g.banner = null;
  g.texts = [...outside, ...inside.map((t) => ({ ...t, y: g.cam.y + Math.max(86, r2.h * 0.155) / zoom }))];
  count = 0;
  g.bossAlert = { t: 0.2, life: 1.8, name: '디아블로', title: '' };
  r2.drawTexts(ctx, g);
  const withAlert = count;
  g.bossAlert = null;
  g.banner = null;
  delete ctx.strokeText;
  return { noBanner, withBanner, withAlert, outside: outside.length, inside: inside.length };
});
check('배너 없음: 8개 모두 렌더', r.noBanner === 8, JSON.stringify(r));
check('배너 중: 띠 안 숫자 4개만 제외 (8→4)', r.withBanner === 4, JSON.stringify(r));
check('보스 경고 중: 띠 안 숫자 제외', r.withAlert === 4, JSON.stringify(r));

// ---------- 9. 3모드 UI · 저장 ----------
await js(() => {
  const g = window.__ds.game;
  g.phase = 'playing';
  document.querySelector('#btn-pause').click();
});
await sleep(250);
r = await js(() => ({
  open: !document.querySelector('#modal-pause').classList.contains('hidden'),
  btns: [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].map((b) => ({ mode: b.dataset.mode, label: b.textContent.trim(), sel: b.classList.contains('sel') })),
  desc: document.querySelector('#dmg-mode-desc')?.textContent,
  head: document.querySelector('.dmg-setting-head span')?.textContent,
}));
check('일시정지 카드에 데미지 표시 설정 노출', r.open && r.head === '데미지 표시', JSON.stringify({ open: r.open, head: r.head }));
check('3모드 버튼 = 전체/간략/표시 끄기', r.btns.length === 3 && r.btns.map((b) => b.mode).join(',') === 'full,brief,off' && r.btns[0].label === '전체 표시' && r.btns[1].label === '간략 표시' && r.btns[2].label === '표시 끄기', JSON.stringify(r.btns));
check('현재 모드(brief)가 선택 표시', r.btns[1].sel && !r.btns[0].sel && !r.btns[2].sel, JSON.stringify(r.btns.map((b) => b.sel)));
await shot('pause-dmg-modes-390x844');

await js(() => document.querySelector('#dmg-mode-btns .dmg-mode-btn[data-mode="off"]').click());
await sleep(160);
r = await js(() => ({ mode: window.__ds.game.dmgMode, saved: localStorage.getItem('diablo-survivor-dmg-mode'), sel: [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].map((b) => b.classList.contains('sel')), desc: document.querySelector('#dmg-mode-desc').textContent }));
check('표시 끄기 클릭 → 모드/저장/선택 반영', r.mode === 'off' && r.saved === 'off' && r.sel[2] === true, JSON.stringify(r));
check('표시 끄기 설명 문구', /가장 가볍다/.test(r.desc), r.desc);

// 새로고침 후 유지
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(250);
r = await js(() => ({ mode: window.__ds.game.dmgMode, saved: localStorage.getItem('diablo-survivor-dmg-mode') }));
check('재실행 후 표시 끄기 유지', r.mode === 'off' && r.saved === 'off', JSON.stringify(r));

// 전체로 바꾸고 다시 새로고침
await js(() => window.__ds.ui.setDamageMode('full'));
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(250);
check('재실행 후 전체 표시 유지', (await js(() => window.__ds.game.dmgMode)) === 'full');
await js(() => window.__ds.ui.setDamageMode('brief'));

// 새로고침으로 초기화된 판을 다시 시작해 나머지 검증을 이어간다
await js(() => {
  const ds = window.__ds;
  ds.ui.selectHero('sorceress');
  ds.ui.startGame('forest');
});
await sleep(350);
for (let i = 0; i < 8; i++) {
  if ((await js(() => window.__ds.game.phase)) !== 'levelup') break;
  await js(() => document.querySelector('.pick-card')?.click());
  await sleep(90);
}
await js(() => {
  const g = window.__ds.game;
  g.debug.god();
  g.phase = 'paused';
});
check('새 판 준비 (플레이어·스테이지)', await js(() => !!window.__ds.game.player && window.__ds.game.stage?.id === 'forest'));

// ---------- 10. 생성 비용 비교 (모드별 spawnDamageText 2,000회) ----------
r = await js(() => {
  const g = window.__ds.game;
  let e = g.enemies.find((x) => !x.boss && !x.dead);
  if (!e) {
    e = g.debug.spawnAt('zombie', g.player.x + 80, g.player.y);
    e.hp = 1e9;
    e.maxHp = 1e9;
  }
  const bench = {};
  for (const mode of ['full', 'brief', 'off']) {
    g.setDamageMode(mode);
    g.texts.length = 0;
    g.textIndex.clear();
    g.dmgStats = { events: 0, created: 0, merged: 0, suppressed: 0 };
    // 워밍업
    for (let i = 0; i < 200; i++) g.spawnDamageText(e, 10, {}, false, '#fff1d6');
    g.texts.length = 0;
    g.textIndex.clear();
    g.dmgStats = { events: 0, created: 0, merged: 0, suppressed: 0 };
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) g.spawnDamageText(e, 10, {}, false, '#fff1d6');
    bench[mode] = {
      ms: +(performance.now() - t0).toFixed(2),
      texts: g.texts.length,
      created: g.dmgStats.created,
      merged: g.dmgStats.merged,
      suppressed: g.dmgStats.suppressed,
    };
  }
  g.setDamageMode('brief');
  g.texts.length = 0;
  g.textIndex.clear();
  return bench;
});
console.log('생성 비용', JSON.stringify(r));
check('2,000회 생성: 간략 모드가 전체보다 객체를 적게 만든다', r.brief.created < r.full.created, `brief ${r.brief.created} vs full ${r.full.created}`);
check('2,000회 생성: 끄기 모드는 객체 0 · suppressed 2000', r.off.created === 0 && r.off.suppressed === 2000, JSON.stringify(r.off));

// ---------- 11. 종류별 시각 확인용 스크린샷 (전투 장면 + 4종) ----------
await js(() => {
  const g = window.__ds.game;
  g.phase = 'paused';
  g.texts.length = 0;
  g.textIndex.clear();
  g.boss = null;
  g.banner = null;
  g.bossAlert = null;
  // 화면 안에 적을 떨어뜨려 놓고 종류별 숫자를 겹치지 않게 생성
  const spots = [
    [-90, -150],
    [40, -110],
    [-70, -20],
    [110, 40],
  ];
  const made = [];
  for (const [dx, dy] of spots) {
    const e = g.debug.spawnAt('goatman', g.player.x + dx, g.player.y + dy);
    if (e) {
      e.hp = 1e9;
      e.maxHp = 1e9;
      e.spawnT = 0;
      made.push(e);
    }
  }
  g.spawnDamageText(made[0], 128, {}, false, '#fff1d6');
  g.spawnDamageText(made[1], 691, { critChance: 1 }, true, '#ffe36b');
  g.spawnDamageText(made[2], 1240, { heavy: true }, false, '#6fd3ff');
  const boss = g.debug.spawnBoss();
  boss.x = g.player.x + 120;
  boss.y = g.player.y + 150;
  boss.spawnT = 0;
  boss.hp = boss.maxHp = 1e9;
  g.spawnDamageText(boss, 2350, {}, false, '#ffe9d0');
  g.spawnDamageText(made[3], 884, {}, false, '#fff1d6');
});
await sleep(120);
await js(() => {
  window.__ds.renderer.t = 0.4;
  window.__ds.game.texts.forEach((t) => (t.t = 0.18));
});
await sleep(200);
await shot('kinds-normal-crit-heavy-boss-390x844');

// ---------- 12. 배너와 숫자 동시 노출 (가림 방지 시각 확인) ----------
await js(() => {
  const g = window.__ds.game;
  g.texts.length = 0;
  g.textIndex.clear();
  const zoom = g.zoom;
  const r2 = window.__ds.renderer;
  const by = r2.h * 0.24;
  for (let i = 0; i < 8; i++) {
    g.texts.push({ x: g.cam.x + 90 + (i % 4) * 55, y: g.cam.y + (by - 20 + Math.floor(i / 4) * 30) / zoom, v: 555 + i, color: '#fff1d6', kind: 'normal', crit: false, t: 0.2, life: 1, vy: 0, count: 1 });
  }
  for (let i = 0; i < 8; i++) {
    g.texts.push({ x: g.cam.x + 120 + (i % 4) * 60, y: g.cam.y + (by + 130 + Math.floor(i / 4) * 34) / zoom, v: 777 + i, color: '#fff1d6', kind: 'normal', crit: false, t: 0.2, life: 1, vy: 0, count: 1 });
  }
  g.banner = { text: '보스 처치!', sub: '전리품을 획득하라', color: '#ffd98a', t: 0.4, life: 3 };
});
await sleep(160);
await js(() => {
  window.__ds.game.banner.t = 0.4;
  window.__ds.game.texts.forEach((t) => (t.t = 0.2));
});
await sleep(150);
await shot('banner-safe-390x844');

// ---------- 13. 1280×800 PC 확인 ----------
// 뷰포트(모바일 에뮬레이션)를 바꾸면 페이지가 다시 로드되므로 새로 시작한다
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(300);
await js(() => {
  const ds = window.__ds;
  ds.ui.selectHero('sorceress');
  ds.ui.startGame('forest');
});
await sleep(350);
await js(() => {
  const g = window.__ds.game;
  g.debug.god();
  if (g.phase === 'levelup') document.querySelector('.pick-card')?.click();
  g.phase = 'playing';
  document.querySelector('#btn-pause').click();
});
await sleep(300);
check('PC 1280×800 일시정지 카드 열림', !(await js(() => document.querySelector('#modal-pause').classList.contains('hidden'))));
r = await js(() => [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].map((b) => ({ label: b.textContent.trim(), w: Math.round(b.getBoundingClientRect().width) })));
check('PC 1280×800 설정 버튼 3개 표시', r.length === 3 && r.every((b) => b.w > 60), JSON.stringify(r));
await shot('pause-dmg-modes-1280x800');

// 태블릿·짧은 화면에서도 설정 행이 카드 안에 들어오는지
for (const [w, h] of [
  [768, 700],
  [900, 500],
]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(250);
  await js(() => {
    const ds = window.__ds;
    ds.ui.selectHero('sorceress');
    ds.ui.startGame('forest');
  });
  await sleep(320);
  await js(() => {
    const g = window.__ds.game;
    g.debug.god();
    if (g.phase === 'levelup') document.querySelector('.pick-card')?.click();
    g.phase = 'playing';
    document.querySelector('#btn-pause').click();
  });
  await sleep(280);
  // 헤드리스에서 riseIn(0.22s) 애니메이션이 지연될 때가 있다 — 측정 전에 변환이 끝날 때까지 기다린다
  for (let i = 0; i < 25; i++) {
    const done = await js(() => getComputedStyle(document.querySelector('#modal-pause .modal-card')).transform === 'none');
    if (done) break;
    await sleep(100);
  }
  const lay = await js(() => {
    const card = document.querySelector('#modal-pause .modal-card').getBoundingClientRect();
    const row = document.querySelector('.dmg-setting').getBoundingClientRect();
    const btns = [...document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn')].map((b) => Math.round(b.getBoundingClientRect().width));
    return { card: { t: Math.round(card.top), b: Math.round(card.bottom), l: Math.round(card.left), r: Math.round(card.right) }, row: { t: Math.round(row.top), b: Math.round(row.bottom) }, btns, vw: innerWidth, vh: innerHeight };
  });
  check(`${w}×${h} 일시정지 카드 안에 설정 행`, lay.row.t >= lay.card.t && lay.row.b <= lay.card.b && lay.btns.length === 3 && lay.btns.every((x) => x > 40), JSON.stringify(lay));
  check(`${w}×${h} 카드가 화면 안`, lay.card.l >= -1 && lay.card.r <= lay.vw + 1 && lay.card.t >= -1 && lay.card.b <= lay.vh + 1, JSON.stringify(lay.card));
  await shot(`pause-dmg-modes-${w}x${h}`);
}

// ---------- 결과 ----------
const errs = logs.filter((l) => !/favicon/i.test(l));
check('콘솔 에러·경고 0', errs.length === 0, errs.slice(0, 3).join(' | '));

const pass = asserts.filter((a) => a.startsWith('PASS')).length;
fs.writeFileSync(`${OUT}/report.txt`, asserts.join('\n') + `\n\n${pass}/${asserts.length}\n`);
console.log(asserts.join('\n'));
console.log(`\n결과: ${pass}/${asserts.length}`);
await browser.close();
server.close();
