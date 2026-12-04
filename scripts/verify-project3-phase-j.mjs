// DARK SURVIVORS — PROJECT 3 PHASE J 검증 (그래픽 품질 및 성능 최적화)
//
// 확인하는 것
//   A. 설정 모델 — 품질 3단계 정의·기본값·저장/복원·예산 상한(FX.effectBudget 불가침)
//   B. 시뮬레이션 무관 — game/weapons/fx/data/account/index.html 무변경, 품질 분기가 난수를 쓰지 않는다
//   C. 렌더 실측 — 보석 프리렌더 스프라이트가 기존 경로 그리기와 같은 그림인지(픽셀 차이)·낮음에서도 핵심 요소가 그려지는지
//   D. 결정론 — 같은 시드·같은 입력에서 낮음=보통=높음 스텝 단위 상태 완전 일치 + PHASE I 빌드와도 일치
//   E. UI·저장 — 일시정지 화면 3버튼 · 클릭 반영 · localStorage · 새로고침 복원
//   F. 성능 — 30장면 전/후 측정 결과(JSON) 검증 · 예산 준수 · 콘솔/페이지 오류 0
//
// 사용
//   DS_DIST=<debug dist> DS_BASE_DIST=<phase-i debug dist> DS_ROOT=<repo> node scripts/verify-project3-phase-j.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const REPO = path.resolve(process.env.DS_ROOT || '/workspace/drafts/diablo-survivor');
const DIST = path.resolve(process.env.DS_DIST || path.join(REPO, 'dist-debug'));
const BASE_DIST = process.env.DS_BASE_DIST ? path.resolve(process.env.DS_BASE_DIST) : null;
const SRC = path.join(REPO, 'src');
const OUT = '/workspace/reports/diablo-survivor-project3-phase-j';
const PERF_DIR = process.env.DS_PERF_DIR || path.join(OUT, 'perf');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0;
let fail = 0;
const failures = [];
const notes = [];
function check(name, ok, detail = '') {
  if (ok) pass++;
  else {
    fail++;
    failures.push(`${name}${detail ? ' — ' + detail : ''}`);
  }
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
}
function section(t) {
  console.log('\n===== ' + t + ' =====');
}
function note(t) {
  notes.push(t);
  console.log('  · ' + t);
}

const Q = await import('file://' + path.join(SRC, 'quality.js'));
const FXMOD = await import('file://' + path.join(SRC, 'fx.js'));

// ============================================================
section('A. 품질 설정 모델 — 3단계 · 기본값 · 저장 · 예산 상한');
check('A1 품질 3단계 정의(낮음·보통·높음)', Q.QUALITY_LEVELS.join(',') === 'low,normal,high', Q.QUALITY_LEVELS.join(','));
check('A2 기본값은 보통', Q.QUALITY_DEFAULT === 'normal', Q.QUALITY_DEFAULT);
check('A3 저장 키', Q.QUALITY_KEY === 'diablo-survivor-quality', Q.QUALITY_KEY);
check('A4 잘못된 값은 보통으로 보정', Q.normalizeQuality('ultra') === 'normal' && Q.normalizeQuality(undefined) === 'normal' && Q.normalizeQuality('low') === 'low');
const profs = Q.QUALITY_LEVELS.map((l) => Q.profileFor(l));
const knobKeys = Object.keys(Q.QUALITY_PROFILE.normal).filter((k) => k !== 'id');
const shapeOk = profs.every((p) => knobKeys.every((k) => p[k] !== undefined));
check('A5 세 단계 모두 같은 손잡이를 가진다', shapeOk, `${knobKeys.length}개`);
const numeric = knobKeys.filter((k) => typeof Q.QUALITY_PROFILE.normal[k] === 'number');
check('A6 수치 손잡이에 NaN·음수 없음', profs.every((p) => numeric.every((k) => Number.isFinite(p[k]) && p[k] >= 0)), numeric.join(','));
check('A7 이펙트 예산은 FX.effectBudget(120)을 넘지 않는다', profs.every((p) => p.effectBudget <= FXMOD.FX.effectBudget), profs.map((p) => p.effectBudget).join('/'));
check('A8 낮음 < 보통 = 높음 (이펙트 예산)', Q.QUALITY_PROFILE.low.effectBudget < Q.QUALITY_PROFILE.normal.effectBudget && Q.QUALITY_PROFILE.normal.effectBudget === FXMOD.FX.effectBudget);
check('A9 보통은 PHASE I 연출 그대로(파티클 1·광채 on·후처리 on)', Q.QUALITY_PROFILE.normal.particles === 1 && Q.QUALITY_PROFILE.normal.gemGlow && Q.QUALITY_PROFILE.normal.mist && Q.QUALITY_PROFILE.normal.grade && Q.QUALITY_PROFILE.normal.lightPools && Q.QUALITY_PROFILE.normal.screenFx && Q.QUALITY_PROFILE.normal.shadows && Q.QUALITY_PROFILE.normal.projectileArt === 1);
check('A10 낮음은 파티클·광채·후처리·이펙트 상한을 크게 줄인다', Q.QUALITY_PROFILE.low.particles <= 0.4 && !Q.QUALITY_PROFILE.low.gemGlow && !Q.QUALITY_PROFILE.low.mist && !Q.QUALITY_PROFILE.low.grade && !Q.QUALITY_PROFILE.low.lightPools && Q.QUALITY_PROFILE.low.effectBudget <= 50);
check('A11 높음은 보통 위에 시각 효과를 더한다', Q.QUALITY_PROFILE.high.gemSparkle && Q.QUALITY_PROFILE.high.ambientMirror && Q.QUALITY_PROFILE.high.extraHalo && Q.QUALITY_PROFILE.high.trails >= 1);
check('A12 낮음은 전투 가독성 요소를 끄지 않는다(위험 범위·피해 숫자·보석)', Q.QUALITY_PROFILE.low.textCap >= 32 && Q.QUALITY_PROFILE.low.gemSprite && Q.QUALITY_PROFILE.low.particles > 0);
check('A13 파티클 스트라이드 계산(1→1 · 0.34→3 · 0→0)', Q.strideFor(1) === 1 && Q.strideFor(0.34) === 3 && Q.strideFor(0) === 0);

// 저장/복원(가짜 저장소)
class MemStore {
  constructor(seed = {}) {
    this.map = new Map(Object.entries(seed));
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
}
const store = new MemStore();
check('A14 저장된 값이 없으면 보통', Q.readQuality(store) === 'normal');
Q.writeQuality('low', store);
check('A15 저장 → 다시 읽으면 low', Q.readQuality(store) === 'low' && store.getItem(Q.QUALITY_KEY) === 'low');
Q.writeQuality('high', store);
check('A16 덮어쓰기 high', Q.readQuality(store) === 'high');
Q.writeQuality('bogus', store);
check('A17 잘못된 값 저장은 보통으로 정규화', store.getItem(Q.QUALITY_KEY) === 'normal');
const throwing = {
  getItem() {
    throw new Error('denied');
  },
  setItem() {
    throw new Error('denied');
  },
};
check('A18 저장소 예외에도 기본값으로 동작(시크릿 모드)', Q.readQuality(throwing) === 'normal' && Q.writeQuality('low', throwing) === 'low');

// ============================================================
section('B. 시뮬레이션 무관 — 전투 소스 무변경 · 품질 분기에 난수 없음');
// v3.2.0 IP 표시명 교체 — 주석·화면 문자열만 바뀌었는지 본다(걷어낸 소스가 PHASE I 커밋과 동일해야 한다).
const canonSrc = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '')
  .replace(/'[^'\n]*'/g, (m) => (/[가-힣]/.test(m) || /\s/.test(m.slice(1, -1)) ? "''" : m));
const htmlCanon = (s) => s
  .replace(/<title>[^<]*<\/title>/, '<title></title>')
  .replace(/content="[^"]*"/g, 'content=""')
  .replace(/>[^<>]*[가-힣][^<>]*</g, '><');
// PROJECT 4 PHASE C — 메인 로비(#screen-home)는 이 단계의 재설계 대상이라 구조 비교에서 제외한다.
//  전투 HUD·모달·전장 선택 등 나머지 DOM은 계속 그대로 비교한다.
const maskLobby = (s) => s.replace(/<section id="screen-home"[\s\S]*?<\/section>/, '<section id="screen-home"></section>');
let srcChanged = [];
try {
  // PHASE C — game.js·data.js 는 아래 데이터 값 대조로 검증한다(바이트 동결 대상에서 뺀다)
  for (const f of ['src/weapons.js', 'src/fx.js', 'src/account.js', 'src/codex.js', 'src/challenges.js', 'src/rewards.js', 'src/spatial.js', 'src/sprites.js']) {
    const base = execSync(`git show 9796fc6:${f}`, { cwd: REPO, encoding: 'utf8' });
    if (canonSrc(fs.readFileSync(path.join(REPO, f), 'utf8')) !== canonSrc(base)) srcChanged.push(f);
  }
  const baseHtml = execSync('git show 9796fc6:index.html', { cwd: REPO, encoding: 'utf8' });
  if (htmlCanon(maskLobby(fs.readFileSync(path.join(REPO, 'index.html'), 'utf8'))) !== htmlCanon(maskLobby(baseHtml))) srcChanged.push('index.html');
} catch (e) {
  srcChanged = ['(git show 실패: ' + String(e.message).slice(0, 60) + ')'];
}

// PROJECT 5 PHASE C(#42780) — 레벨업 UX 는 game.js(레벨업 처리)·data.js(성장 곡선 상수)를 의도적으로 바꾼다.
//  이 검사는 특정 단계의 '코드 동결' 증빙이라 기준 커밋 비교로는 이후 단계의 정당한 변경까지 잡는다.
//  현재 단계의 계약으로 바꾼다: ① 그 밖의 소스·index.html 구조 무변경 ② 데이터 밸런스 값 무변경.
let dataDiff = [];
try {
  const tmpDir = path.join('/workspace/tmp', 'ds-p5lv-data-9796fc6');
  fs.mkdirSync(tmpDir, { recursive: true });
  const baseFile = path.join(tmpDir, 'data.mjs');
  fs.writeFileSync(baseFile, execSync(`git show 9796fc6:src/data.js`, { cwd: REPO, encoding: 'utf8' }));
  const baseData = await import('file://' + baseFile + '?' + Date.now());
  const headData = await import('file://' + path.join(REPO, 'src/data.js') + '?' + Date.now());
  const DISPLAY = /(^|\.)(name|title|desc|sub|flavor|style|mood|toast|icon|img|walkImg|art|portrait|sfx|sound)$/;
  const canon2 = (v) => {
    if (typeof v === 'function') return '[fn]';
    if (Array.isArray(v)) return v.map(canon2);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = canon2(v[k]);
      return out;
    }
    return v;
  };
  const diff = (a, b, p = '') => {
    if (a === b) return [];
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return [p];
    if (Array.isArray(a) !== Array.isArray(b)) return [p];
    const out = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const path_ = p ? `${p}.${k}` : k;
      if (DISPLAY.test('.' + path_)) continue;
      out.push(...diff(a[k], b[k], path_));
    }
    return out;
  };
  for (const key of ['HEROES', 'WEAPONS', 'PASSIVES', 'MOBS', 'BOSSES', 'STAGES', 'DIFFICULTIES', 'MAX_WEAPONS']) {
    const d = diff(canon2(baseData[key]), canon2(headData[key]), key);
    if (d.length) dataDiff.push(`${key}:${d.length}건(${d.slice(0, 3).join(',')})`);
  }
} catch (e) {
  dataDiff = ['(대조 실패: ' + String(e.message).slice(0, 80) + ')'];
}
check(
  'B1 그 밖의 소스·index.html 구조·데이터 값 무변경(주석·표시명 제외 · 게임.js/데이터.js는 PHASE C 의도된 변경)',
  srcChanged.length === 0 && dataDiff.length === 0,
  [srcChanged.length ? '소스:' + srcChanged.join(',') : '소스 변경 0', dataDiff.length ? '데이터:' + dataDiff.join(' / ') : '데이터 값 변경 0'].join(' · ')
);
const renderSrc = fs.readFileSync(path.join(SRC, 'render.js'), 'utf8');
let baseRenderSrc = '';
try {
  baseRenderSrc = execSync('git show 9796fc6:src/render.js', { cwd: REPO, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
} catch {}
const randCount = (renderSrc.match(/Math\.random/g) || []).length;
const baseRandCount = (baseRenderSrc.match(/Math\.random/g) || []).length;
check('B2 render.js 난수 호출 횟수가 PHASE I 그대로', randCount === baseRandCount, `${baseRandCount} → ${randCount}회`);
const qualitySrc = fs.readFileSync(path.join(SRC, 'quality.js'), 'utf8');
check('B3 quality.js 는 그리기 외 모듈을 import 하지 않는다(fx 제외)', (qualitySrc.match(/^import .* from '(.+)';$/gm) || []).length === 1 && qualitySrc.includes("from './fx.js'"));
check('B4 game.js/weapons.js 는 quality.js 를 모른다', !fs.readFileSync(path.join(SRC, 'game.js'), 'utf8').includes('quality') && !fs.readFileSync(path.join(SRC, 'weapons.js'), 'utf8').includes('quality'));
const qAssign = (renderSrc.match(/this\.q\.[A-Za-z]+\s*=/g) || []).length;
check('B5 렌더러가 품질 프로필을 런타임에 덮어쓰지 않는다', qAssign === 0, `${qAssign}건`);
check('B6 품질 손잡이가 실제 그리기 경로에 연결되어 있다', ['this.q.gemGlow', 'this.q.effectBudget', 'this.q.textCap', 'this.q.mist', 'this.q.gemSprite', 'strideFor(this.q.particles)', 'this.q.projectileArt', 'this.q.evoFlare', 'this.q.shadows', 'this.q.markers'].every((s) => renderSrc.includes(s)));
check('B7 캐시 상한·현황 API 존재(메모리 관리)', renderSrc.includes('boundCaches()') && renderSrc.includes('cacheStats()'));
check('B8 프리렌더 아틀라스·레이어 병합 구현', renderSrc.includes('function bakeSprite(') && renderSrc.includes('function gemSprite(') && renderSrc.includes('artLayerSprite(pr, lod)'));

// ============================================================
section('C. 렌더 실측 — 보석 프리렌더 · 품질별 화면 · 가독성');
const http = await import('node:http');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
function serve(root, port) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
const PORT = Number(process.env.DS_PORT || 5461);
const PORT_BASE = PORT + 1;
const server = await serve(DIST, PORT);
const serverBase = BASE_DIST ? await serve(BASE_DIST, PORT_BASE) : null;

const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-gpu', '--enable-precise-memory-info', '--font-render-hinting=none'];
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, ...launchArgs, `--user-data-dir=/workspace/.tmp/chrome-profile-p3j-verify-${process.pid}`],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1 },
});
const pageErrors = [];
const consoleErrors = [];
async function openPage(port, vp = { width: 390, height: 844, deviceScaleFactor: 1 }) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  await p.evaluateOnNewDocument(() => {
    window.requestAnimationFrame = () => 0;
  });
  await p.goto(`http://127.0.0.1:${port}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 90000 });
  await p.evaluate(() => {
    const ds = window.__ds;
    ds.__bot = (a) => () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // 같은 장면을 만들고(그리기 없이) 한 프레임씩 그리며 상태 지문을 남긴다
    ds.__setup = (cfg) => {
      const g = ds.game;
      g.speed = 1; // 배속은 판과 무관한 설정 — 이전 측정의 3배속이 남지 않게 한다
      Math.random = ds.__bot(cfg.seed);
      g.start(cfg.hero, 'forest', 'hard');
      g.debug.god();
      for (const id of cfg.ids) {
        g.addWeapon(id, true);
        g.debug.maxWeapon(id);
        if (cfg.evo) g.applyCard({ kind: 'evolve', weaponId: id });
      }
      return g;
    };
    ds.__fp = (mode) => {
      const g = ds.game;
      const p = g.player;
      const core = [
        +g.time.toFixed(3),
        +p.x.toFixed(3),
        +p.y.toFixed(3),
        +p.hp.toFixed(2),
        g.kills,
        +g.totalDamage.toFixed(2),
        g.enemies.length,
        g.projectiles.length,
        g.pickups.length,
        p.level,
        g.gold,
        g.wpns.map((w) => `${w.id}:${w.lv}${w.evo ? '*' : ''}`).join(','),
      ].join('|');
      if (mode === 'core') return core;
      // 연출 스트림까지(연출 난수는 fxRand 로 분리되어 있다 — 재시드하면 완전 결정적)
      return [core, g.effects.length, g.particles.length, g.texts.length].join('|');
    };
    ds.__runFrames = (cfg) => {
      const g = ds.game;
      const rows = [];
      for (let i = 0; i < cfg.frames; i++) {
        let k = 0;
        while (g.levelQueue > 0 && k++ < 40) {
          g.phase = 'levelup';
          const ch = g.buildChoices(3, false);
          g.applyCard(ch[0]);
          g.phase = 'playing';
        }
        const a = i * 0.021;
        g.player.moveX = Math.cos(a);
        g.player.moveY = Math.sin(a);
        g.frame(1000 / 60);
        rows.push(ds.__fp(cfg.mode));
      }
      return rows;
    };
  });
  return p;
}

const page = await openPage(PORT);
// C1 보석: 프리렌더 스프라이트 vs 기존 경로 — 같은 프레임을 두 방식으로 그려 픽셀 차이 측정
const pixel = await page.evaluate(() => {
  const ds = window.__ds;
  const g = ds.__setup({ seed: 4242, hero: 'amazon', ids: ['multiShot', 'arrowstorm', 'piercer'], evo: false });
  g.speed = 1;
  for (let i = 0; i < 60 * 25; i++) g.update(1 / 60); // 그리기 없이 보석을 뿌린다
  g.debug.spawnChest();
  g.cam.shake = 0;
  for (let i = 0; i < 30; i++) ds.renderer.draw(g, 1 / 60);
  const c = ds.renderer.canvas;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const grab = () => {
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const out = new Uint8Array(d.length);
    out.set(d);
    return out;
  };
  ds.quality.set('normal');
  // 같은 프레임을 두 번 그려 "그리기 자체가 화면을 바꾸지 않는" 상태를 만든 뒤 비교한다
  g.cam.shake = 0;
  ds.renderer.draw(g, 0);
  g.cam.shake = 0;
  ds.renderer.draw(g, 0);
  const a = grab();
  // 보석 스프라이트만 끄고(같은 프레임·같은 t) 다시 그린다
  ds.renderer.q = { ...ds.renderer.q, gemSprite: false };
  g.cam.shake = 0;
  ds.renderer.draw(g, 0);
  const b = grab();
  ds.quality.set('normal');
  let diff = 0;
  let sum = 0;
  let max = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - b[i]);
    const dg = Math.abs(a[i + 1] - b[i + 1]);
    const db = Math.abs(a[i + 2] - b[i + 2]);
    const d = (dr + dg + db) / 3;
    if (d > 0) diff++;
    sum += d;
    if (d > max) max = d;
    n++;
  }
  return { mean: sum / n, changedPct: (diff / n) * 100, max, gems: g.pickups.length, particles: g.particles.length, time: +g.time.toFixed(2) };
});
note(`보석 프리렌더 vs 경로 그리기: 평균 차이 ${pixel.mean.toFixed(3)}/255 · 달라진 픽셀 ${pixel.changedPct.toFixed(2)}% · 최대 ${pixel.max.toFixed(0)} (보석 ${pixel.gems}개)`);
check('C1 보석 프리렌더 스프라이트는 기존 그림과 사실상 같다(평균 차이 ≤ 3/255)', pixel.mean <= 3, `${pixel.mean.toFixed(3)}`);
check('C2 달라진 픽셀이 8% 이하(모양·위치 유지)', pixel.changedPct <= 8, `${pixel.changedPct.toFixed(2)}%`);

// C3 품질 3단계 화면 — 같은 프레임을 세 단계로 그려 차이·가독성 확인
const shot = await page.evaluate(() => {
  const ds = window.__ds;
  const g = ds.__setup({ seed: 999, hero: 'sorceress', ids: ['frozenOrb', 'chainLightning', 'emberWyrm'], evo: true });
  g.speed = 3;
  for (let i = 0; i < 60 * 40; i++) g.update(1 / 60);
  const r = ds.renderer;
  r.recordDraw = true;
  const c = r.canvas;
  const ctx = c.getContext('2d');
  const out = {};
  for (const lv of ['low', 'normal', 'high']) {
    ds.quality.set(lv);
    r.draw(g, 1000 / 60);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    // 휘도 평균 = 화면이 얼마나 밝은지(광채·후처리 차이 확인)
    let lum = 0;
    for (let i = 0; i < d.length; i += 4) lum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    out[lv] = { audit: { ...r.lastDrawAudit }, fx: { ...r.lastFxAudit }, lum: lum / (d.length / 4), q: r.quality() };
  }
  out.counts = { gems: g.pickups.length, enemies: g.enemies.length, proj: g.projectiles.length, effects: g.effects.length, particles: g.particles.length, texts: g.texts.length };
  r.recordDraw = false;
  return out;
});
note(`장면: 보석 ${shot.counts.gems} · 적 ${shot.counts.enemies} · 투사체 ${shot.counts.proj} · 이펙트 ${shot.counts.effects} · 파티클 ${shot.counts.particles}`);
for (const lv of ['low', 'normal', 'high']) {
  const a = shot[lv].audit;
  note(`${lv}: 파티클 ${a.particlesDrawn}/${a.particlesTotal} · 이펙트 ${a.effectsDrawn}/${a.effectsTotal}(예산 ${shot[lv].fx.budget}) · 숫자 ${a.textsDrawn} · 보석 ${a.gems} · 휘도 ${shot[lv].lum.toFixed(2)}`);
}
check('C3 낮음은 파티클을 실제로 덜 그린다(보통의 60% 이하)', shot.low.audit.particlesDrawn <= shot.normal.audit.particlesDrawn * 0.6, `${shot.low.audit.particlesDrawn} vs ${shot.normal.audit.particlesDrawn}`);
check('C4 이펙트 상한이 품질별로 적용된다(낮음 44 · 보통/높음 120)', shot.low.fx.budget === 44 && shot.normal.fx.budget === 120 && shot.high.fx.budget === 120, `${shot.low.fx.budget}/${shot.normal.fx.budget}/${shot.high.fx.budget}`);
check('C5 어떤 단계에서도 FX.effectBudget(120) 초과 없음', ['low', 'normal', 'high'].every((l) => shot[l].fx.drawn <= FXMOD.FX.effectBudget));
check('C6 낮음에서도 보석·피해 숫자가 그려진다(가독성)', shot.low.audit.gems > 0 && shot.low.audit.textsDrawn > 0 && shot.low.audit.effectsDrawn > 0, `보석 ${shot.low.audit.gems} · 숫자 ${shot.low.audit.textsDrawn}`);
check('C7 높음은 보통보다 밝다(광휘 한 겹)', shot.high.lum > shot.normal.lum, `${shot.high.lum.toFixed(2)} vs ${shot.normal.lum.toFixed(2)}`);
check('C8 낮음은 보통보다 어둡다(후처리 절감)', shot.low.lum < shot.normal.lum, `${shot.low.lum.toFixed(2)} vs ${shot.normal.lum.toFixed(2)}`);

// C9 컬링 정확성 — inView 는 패딩 사각형 밖을 절대 포함하지 않고 안쪽은 반드시 포함
const cull = await page.evaluate(() => {
  const r = window.__ds.renderer;
  const view = { x: -300, y: 120, w: 640, h: 360 };
  let bad = 0;
  let inside = 0;
  let insideOk = 0;
  for (let i = 0; i < 400; i++) {
    const x = view.x - 200 + (i * 7919) % 1000;
    const y = view.y - 200 + (i * 104729) % 800;
    const pad = 40;
    const want = x >= view.x - pad && x <= view.x + view.w + pad && y >= view.y - pad && y <= view.y + view.h + pad;
    const got = r.inView(view, x, y, pad);
    if (got !== want) bad++;
    if (x > view.x && x < view.x + view.w && y > view.y && y < view.y + view.h) {
      inside++;
      if (got) insideOk++;
    }
  }
  return { bad, inside, insideOk };
});
check('C9 뷰포트 컬링 결과 = 정확한 사각형 판정(400회)', cull.bad === 0, `${cull.bad}건 불일치`);
check('C10 화면 안 점은 전부 그린다', cull.insideOk === cull.inside, `${cull.insideOk}/${cull.inside}`);

// ============================================================
section('D. 결정론 — 같은 시드·같은 입력에서 낮음 = 보통 = 높음 (스텝 단위)');
// 측정 설계
//  · 품질마다 **새 페이지**를 열어 한 번만 달린다(이전 판의 입자 풀·캐시가 상태를 남기지 않게).
//  · 연출 난수(fxRand)는 게임 난수와 분리되어 있고 reseedFx 로 매번 같은 지점에서 시작한다.
//  · 지문 = 시간·좌표·HP·처치·누적 피해·적/투사체/보석 수·레벨·금전·무기 + (연출) 이펙트/파티클/숫자 수
const DET_CFG = { seed: 20261202, hero: 'sorceress', ids: ['frozenOrb', 'chainLightning', 'emberWyrm'], evo: true, frames: 150 };
async function runDet(port, quality) {
  const p = await openPage(port, { width: 390, height: 844, deviceScaleFactor: 1 });
  const rows = await p.evaluate(
    (cfg) => {
      const ds = window.__ds;
      if (ds.quality && cfg.quality) ds.quality.set(cfg.quality);
      if (ds.reseedFx) ds.reseedFx(0x5eed1234);
      ds.__setup({ ...cfg, mode: 'full' });
      return ds.__runFrames({ ...cfg, mode: 'full' });
    },
    { ...DET_CFG, quality }
  );
  await p.close();
  return rows;
}
const det = {};
for (const lv of ['low', 'normal', 'high', 'low']) det[lv + (det[lv] ? '2' : '')] = await runDet(PORT, lv);
const baseRows = det.normal;
const diffRows = (a, b) => {
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  return n + Math.abs(a.length - b.length);
};
const coreOf = (rows) => rows.map((r) => r.split('|').slice(0, 12).join('|'));
check('D1 낮음 = 보통 (전투 핵심 지문 150스텝)', diffRows(coreOf(det.low), coreOf(baseRows)) === 0, `${diffRows(coreOf(det.low), coreOf(baseRows))}스텝 불일치`);
check('D2 높음 = 보통 (전투 핵심 지문 150스텝)', diffRows(coreOf(det.high), coreOf(baseRows)) === 0, `${diffRows(coreOf(det.high), coreOf(baseRows))}스텝 불일치`);
check('D3 연출 입자까지 완전 일치(낮음 · 높음)', diffRows(det.low, baseRows) === 0 && diffRows(det.high, baseRows) === 0, `${diffRows(det.low, baseRows)}/${diffRows(det.high, baseRows)}스텝 불일치`);
check('D4 낮음 재실행도 동일(측정 자체가 결정적)', diffRows(det.low2, det.low) === 0, `${diffRows(det.low2, det.low)}스텝 불일치`);
const last = (rows) => rows[rows.length - 1];
note(`D 최종 지문(보통): ${last(baseRows)}`);
check('D5 지문에 전투 결과가 실제로 담긴다(처치>0 · 피해>0)', (() => {
  const p = last(baseRows).split('|');
  return Number(p[4]) > 0 && Number(p[5]) > 0;
})(), last(baseRows));

// PHASE I(9796fc6) 빌드와 비교 — 렌더러 변경이 전투를 바꾸지 않았는지
if (BASE_DIST) {
  const baseBuildRows = await runDet(PORT_BASE, null);
  check('D6 PHASE I 빌드와 전투 결과 동일(150스텝 · 핵심 지문)', diffRows(coreOf(baseBuildRows), coreOf(baseRows)) === 0, `${diffRows(coreOf(baseBuildRows), coreOf(baseRows))}스텝 불일치`);
} else {
  note('D6 기준 빌드(DS_BASE_DIST) 미지정 — PHASE I 대조는 생략');
}

// ============================================================
section('E. 일시정지 UI · 저장 · 복원');
await page.evaluate(() => {
  localStorage.removeItem('diablo-survivor-quality');
  window.__ds.quality.set('normal');
});
const ui0 = await page.evaluate(() => {
  const ds = window.__ds;
  const g = ds.game;
  g.start('barbarian', 'forest', 'normal');
  g.debug.god();
  for (let i = 0; i < 30; i++) g.frame(1000 / 60);
  document.querySelector('#btn-pause').click();
  return { ui: ds.quality.ui(), quality: ds.quality.get(), modalOpen: !document.querySelector('#modal-pause').classList.contains('hidden') };
});
check('E1 일시정지 화면이 열린다', ui0.modalOpen);
check('E2 품질 설정 블록이 일시정지 화면에 있다', !!ui0.ui && ui0.ui.exists);
check('E3 버튼 3개(낮음·보통·높음)', ui0.ui && ui0.ui.buttons.length === 3 && ui0.ui.buttons.map((b) => b.label).join(',') === '낮음,보통,높음', ui0.ui && ui0.ui.buttons.map((b) => b.label).join(','));
check('E4 기본은 보통이 선택되어 있다', ui0.ui && ui0.ui.buttons.find((b) => b.level === 'normal').sel && ui0.ui.current === 'normal');
check('E5 설명 문구가 현재 단계를 알려 준다', ui0.ui && ui0.ui.desc.includes('기본'), ui0.ui && ui0.ui.desc);

const ui1 = await page.evaluate(() => {
  const ds = window.__ds;
  document.querySelector('#quality-btns .dmg-mode-btn[data-quality="low"]').click();
  return { ui: ds.quality.ui(), q: ds.renderer.quality(), ls: localStorage.getItem('diablo-survivor-quality') };
});
check('E6 낮음 버튼 → 렌더러 즉시 반영', ui1.q === 'low' && ui1.ui.current === 'low', `${ui1.q}`);
check('E7 선택 표시(sel·aria-pressed) 이동', ui1.ui.buttons.find((b) => b.level === 'low').sel === true && ui1.ui.buttons.find((b) => b.level === 'normal').sel === false && ui1.ui.buttons.find((b) => b.level === 'low').pressed === 'true');
check('E8 localStorage 에 저장', ui1.ls === 'low', String(ui1.ls));

await page.reload({ waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
const ui2 = await page.evaluate(() => {
  const ds = window.__ds;
  const g = ds.game;
  g.start('amazon', 'forest', 'normal');
  g.debug.god();
  for (let i = 0; i < 20; i++) g.frame(1000 / 60);
  document.querySelector('#btn-pause').click();
  return { q: ds.quality.get(), rq: ds.renderer.quality(), ui: ds.quality.ui(), stored: ds.quality.stored() };
});
check('E9 새로고침 뒤에도 저장된 품질이 복원된다', ui2.q === 'low' && ui2.rq === 'low' && ui2.stored === 'low', `${ui2.q}/${ui2.rq}`);
check('E10 복원된 값이 UI 에도 표시된다', ui2.ui && ui2.ui.buttons.find((b) => b.level === 'low').sel === true);

const ui3 = await page.evaluate(() => {
  const ds = window.__ds;
  document.querySelector('#quality-btns .dmg-mode-btn[data-quality="high"]').click();
  const hi = ds.renderer.quality();
  document.querySelector('#quality-btns .dmg-mode-btn[data-quality="normal"]').click();
  return { hi, now: ds.renderer.quality(), ls: localStorage.getItem('diablo-survivor-quality') };
});
check('E11 높음·보통 전환도 즉시 반영·저장', ui3.hi === 'high' && ui3.now === 'normal' && ui3.ls === 'normal');
const persisted = await page.evaluate(() => {
  // 레이아웃 계약 — 품질 블록이 기존 설정 묶음 안에 들어가고 카드 폭을 넘지 않는다
  const box = document.querySelector('#quality-setting');
  const card = document.querySelector('#modal-pause .pause-card');
  const b = box.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  return { w: +b.width.toFixed(1), cardW: +c.width.toFixed(1), overflow: b.right > c.right + 1 || b.left < c.left - 1, height: document.querySelector('#modal-pause .pause-card').scrollHeight };
});
check('E12 품질 블록이 카드 폭을 넘지 않는다', !persisted.overflow, `${persisted.w}/${persisted.cardW}px`);

// ============================================================
section('F. 성능 — 30장면 측정 결과 · 예산 · 메모리');
const perfFiles = {
  before: path.join(PERF_DIR, 'perf-before.json'),
  low: path.join(PERF_DIR, 'perf-after-low.json'),
  normal: path.join(PERF_DIR, 'perf-after-normal.json'),
  high: path.join(PERF_DIR, 'perf-after-high.json'),
};
const perf = {};
for (const [k, f] of Object.entries(perfFiles)) {
  if (fs.existsSync(f)) perf[k] = JSON.parse(fs.readFileSync(f, 'utf8'));
}
const havePerf = Object.keys(perf).length === 4;
check('F1 30장면 전/후 측정 파일 4종', havePerf, Object.keys(perf).join(','));
if (havePerf) {
  const count = (p) => p.merged.length;
  check('F2 각 30장면', ['before', 'low', 'normal', 'high'].every((k) => count(perf[k]) === 30), ['before', 'low', 'normal', 'high'].map((k) => count(perf[k])).join('/'));
  const pick = (m, f) => f.split('.').reduce((o, k) => (o == null ? o : o[k]), m);
  const med = (p, kind, f) => {
    const rows = p.merged.filter((m) => m.kind === kind).map((m) => pick(m, f));
    rows.sort((a, b) => a - b);
    return rows[Math.floor(rows.length / 2)];
  };
  const avg = (p, kind, f) => {
    const rows = p.merged.filter((m) => m.kind === kind).map((m) => pick(m, f));
    return rows.reduce((a, b) => a + b, 0) / rows.length;
  };
  for (const kind of ['battle', 'stress']) {
    note(`${kind} p50 중앙값 — 전:${med(perf.before, kind, 'total.p50').toFixed(2)} 낮음:${med(perf.low, kind, 'total.p50').toFixed(2)} 보통:${med(perf.normal, kind, 'total.p50').toFixed(2)} 높음:${med(perf.high, kind, 'total.p50').toFixed(2)}`);
  }
  const beforeP50 = avg(perf.before, 'battle', 'total.p50');
  const normalP50 = avg(perf.normal, 'battle', 'total.p50');
  const lowP50 = avg(perf.low, 'battle', 'total.p50');
  check('F3 보통이 PHASE I보다 느리지 않다(평균 p50 +3% 이내)', normalP50 <= beforeP50 * 1.03, `${beforeP50.toFixed(2)} → ${normalP50.toFixed(2)}ms`);
  check('F4 낮음이 PHASE I보다 빠르다(평균 p50 −10% 이상)', lowP50 <= beforeP50 * 0.9, `${beforeP50.toFixed(2)} → ${lowP50.toFixed(2)}ms`);
  const heapMax = (p) => Math.max(...p.merged.map((m) => m.heapMB.max));
  check('F5 메모리(JS Heap)가 늘지 않는다(+15% 이내)', heapMax(perf.normal) <= heapMax(perf.before) * 1.15, `${heapMax(perf.before)} → ${heapMax(perf.normal)}MB`);
  // 같은 시드 · 같은 입력 → 네 실행의 최종 상태가 모두 같아야 한다
  const stateKey = (p) => p.merged.map((m) => `${m.key}|${m.state.time}|${m.state.kills}|${m.state.totalDamage}|${m.state.level}`).sort().join('\n');
  const sameState = ['low', 'normal', 'high'].every((k) => stateKey(perf[k]) === stateKey(perf.before));
  check('F6 30장면 전부 전투 결과 동일(전 = 낮음 = 보통 = 높음)', sameState);
  const slowSum = (p) => p.merged.reduce((a, m) => a + (m.slowCount || 0), 0);
  note(`느린 프레임(60ms 초과) 합계 — 전:${slowSum(perf.before)} 낮음:${slowSum(perf.low)} 보통:${slowSum(perf.normal)} 높음:${slowSum(perf.high)}`);
  const loadBefore = perf.before.meta.load && perf.before.meta.load.mobile;
  const loadAfter = perf.normal.meta.load && perf.normal.meta.load.mobile;
  if (loadBefore && loadAfter) {
    note(`초기 로딩(모바일, ready) — 전:${loadBefore.readyMs}ms 보통:${loadAfter.readyMs}ms · 자원 ${loadBefore.resources}→${loadAfter.resources}건 · ${(loadBefore.bytes / 1048576).toFixed(2)}→${(loadAfter.bytes / 1048576).toFixed(2)}MB`);
    check('F7 초기 로딩 시간이 늘지 않는다(+15% 이내)', loadAfter.readyMs <= loadBefore.readyMs * 1.15, `${loadBefore.readyMs} → ${loadAfter.readyMs}ms`);
  }
}

// ============================================================
section('G. 캐시·메모리 관리');
const cache = await page.evaluate(() => {
  const ds = window.__ds;
  const g = ds.game;
  g.start('sorceress', 'forest', 'hard');
  g.debug.god();
  for (const id of ['frozenOrb', 'chainLightning', 'emberWyrm']) {
    g.addWeapon(id, true);
    g.debug.maxWeapon(id);
  }
  g.speed = 3;
  for (let i = 0; i < 240; i++) g.frame(1000 / 60);
  const s1 = ds.renderer.cacheStats();
  ds.renderer.boundCaches();
  const s2 = ds.renderer.cacheStats();
  return { s1, s2 };
});
note(`캐시: 이미지 ${cache.s1.images} · 광휘 ${cache.s1.glows} · 아틀라스 ${cache.s1.spriteAtlas} · 아트 ${cache.s1.artSprites} · 소품 ${cache.s1.propCache} · 바닥 ${((cache.s1.estBytes || 0) / 1048576).toFixed(1)}MB`);
check('G1 캐시 현황을 돌려준다(이미지·아틀라스·소품·바닥)', typeof cache.s1.images === 'number' && typeof cache.s1.spriteAtlas === 'number' && typeof cache.s1.estBytes === 'number');
check('G2 캐시가 상한 안에 있다', cache.s2.glows <= 24 && cache.s2.artSprites <= 160 && cache.s2.propCache <= 96 && cache.s2.macroCache <= 16 && cache.s2.spriteAtlas <= 48, JSON.stringify(cache.s2));
check('G3 광휘·아틀라스는 색·조합별로만 만든다(수십 장 이내)', cache.s2.glows <= 24 && cache.s2.spriteAtlas <= 12, `${cache.s2.glows}/${cache.s2.spriteAtlas}`);

check('H1 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
check('H2 페이지 오류 0건', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

await page.close();
try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
server.close();
if (serverBase) serverBase.close();

// ============================================================
console.log(`\n===== 결과: ${pass}/${pass + fail} 통과 =====`);
if (fail) {
  console.log('실패:');
  for (const f of failures) console.log('  ✗ ' + f);
}
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-j.json'), JSON.stringify({ pass, fail, failures, notes, at: new Date().toISOString() }, null, 1));
console.log(fail === 0 ? 'ALL PASS' : `${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
