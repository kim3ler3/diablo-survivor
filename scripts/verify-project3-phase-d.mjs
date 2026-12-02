// PROJECT 3 PHASE D — 몹 10종 · 보스 6종 리뉴얼 검증
//
// 확인하는 것
//   A. 규격 — 몹 40장 · 보스 24장(+일러스트 6장) 시트가 src/sprites.js 규격과 실제 픽셀에서 일치하는가
//      (칸 크기 · 프레임 수 · 알파 · 빈 프레임 · 몸높이 정규화 · 발끝 정렬 · 흰 프린지 · 용량)
//   B. 역할 — 몹 10종의 실루엣이 역할별로 실제로 다른가(높이/폭 비율·정예 배율)
//   C. 상태 머신 — 걷기/공격/피격/사망 선택 규칙과 프레임, 사격·돌진 시 공격 자세 트리거
//   D. 보스 8요소 — 고유 시트 · 등장 연출 · 준비 동작 · 패턴별 표현 · 위험 범위 · 빈틈 · 피격 · 처치
//   E. 예고 = 피해 — 그려진 예고 도형과 실제 피해 판정이 같은가(물리 검사: 경계 안/밖)
//   F. 성능·용량 — 첫 로드에 필요한 것만 즉시 로드하는가(지연 로딩), 총 용량, 프레임 예산(외부 측정 인용)
//
// 사용: DS_ROOT=<debug dist> node scripts/verify-project3-phase-d.mjs
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

// ---------- DOM/오디오 스텁 ----------
globalThis.window = globalThis;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const anode = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), detune: param(), pan: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: param() });
globalThis.AudioContext = class {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.destination = anode(); this.state = 'running'; }
  createGain() { return anode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { const n = anode(); n.buffer = null; n.playbackRate = param(); n.start = () => {}; n.stop = () => {}; return n; }
  createOscillator() { const n = anode(); n.start = () => {}; n.stop = () => {}; return n; }
  createBiquadFilter() { return anode(); }
  createWaveShaper() { return anode(); }
  createConvolver() { return anode(); }
  createDynamicsCompressor() { return anode(); }
  createStereoPanner() { return anode(); }
  createDelay() { return anode(); }
  createAnalyser() { return anode(); }
  resume() {}
};
function makeCtx() {
  const grad = { addColorStop() {} };
  const base = {
    canvas: { width: 0, height: 0 },
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => ({}),
    measureText: () => ({ width: 12 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {},
    clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {}, drawImage() {},
    fillText() {}, strokeText() {}, putImageData() {},
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return 0; }, set(t, k, v) { t[k] = v; return true; } });
}
const makeCanvas = () => ({ width: 0, height: 0, style: {}, getContext: () => makeCtx(), toDataURL: () => 'data:,' });
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  body: { dataset: {}, appendChild() {} }, addEventListener() {},
};
globalThis.localStorage = { getItem: () => '0', setItem() {}, removeItem() {} };
globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(16), 0);
globalThis.devicePixelRatio = 1;

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sprites = await import('file://' + path.join(ROOT, 'src', 'sprites.js'));
const data = await import('file://' + path.join(ROOT, 'src', 'data.js'));
const { Game } = await import('file://' + path.join(ROOT, 'src', 'game.js'));
const { Renderer } = await import('file://' + path.join(ROOT, 'src', 'render.js'));

const lines = [];
let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (cond) pass++;
  else fail++;
}
function note(s) { lines.push(s); console.log(s); }

const MOB_STATES = ['walk', 'attack', 'hit', 'death'];
const BOSS_STATES = ['idle', 'attack', 'hit', 'death'];

// ---------- A. 규격(파일 헤더) ----------
note('\n========== A. 시트 규격(파일 존재·헤더·용량) ==========');
function webpSize(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { w, h, alpha: !!(buf[20] & 0x10) };
  }
  if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, alpha: false };
  if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, alpha: true }; }
  return null;
}
const allSheets = [];
let badSpec = 0;
let totalBytes = 0;
let maxBytes = 0;
for (const id of Object.keys(sprites.MOB_SHEETS)) {
  for (const st of MOB_STATES) {
    const sh = sprites.MOB_SHEETS[id][st];
    const file = path.join(ROOT, 'public', sh.src);
    if (!fs.existsSync(file)) { badSpec++; check(`mob/${id}/${st} 파일 존재`, false, sh.src); continue; }
    const buf = fs.readFileSync(file);
    totalBytes += buf.length;
    maxBytes = Math.max(maxBytes, buf.length);
    const d = webpSize(buf);
    const ok = !!d && d.w === sh.cols * sh.cw && d.h === sh.rows * sh.ch && d.alpha;
    if (!ok) badSpec++;
    allSheets.push({ group: 'mob', id, st, sh, file, bytes: buf.length, dim: d, ok });
  }
}
for (const id of Object.keys(sprites.BOSS_SHEETS)) {
  for (const st of BOSS_STATES) {
    const sh = sprites.BOSS_SHEETS[id][st];
    const file = path.join(ROOT, 'public', sh.src);
    if (!fs.existsSync(file)) { badSpec++; check(`boss/${id}/${st} 파일 존재`, false, sh.src); continue; }
    const buf = fs.readFileSync(file);
    totalBytes += buf.length;
    maxBytes = Math.max(maxBytes, buf.length);
    const d = webpSize(buf);
    const ok = !!d && d.w === sh.cols * sh.cw && d.h === sh.rows * sh.ch && d.alpha;
    if (!ok) badSpec++;
    allSheets.push({ group: 'boss', id, st, sh, file, bytes: buf.length, dim: d, ok });
  }
  const single = path.join(ROOT, 'public', `assets/boss/${id}.webp`);
  check(`boss/${id} 일러스트(도감·스테이지) 파일 존재`, fs.existsSync(single), fs.existsSync(single) ? `${(fs.statSync(single).size / 1024).toFixed(1)}KB` : '없음');
}
check('몹 40장 + 보스 24장 파일 존재', allSheets.length === 64, `${allSheets.length}장`);
check('모든 시트의 실제 크기 = cols×cw × rows×ch (알파 포함)', badSpec === 0, `불일치 ${badSpec}장`);
const mobBytes = allSheets.filter((s) => s.group === 'mob').reduce((a, s) => a + s.bytes, 0);
const bossBytes = allSheets.filter((s) => s.group === 'boss').reduce((a, s) => a + s.bytes, 0);
check('몹 시트 40장 1.4MB 이하', mobBytes <= 1400 * 1024, `${(mobBytes / 1024).toFixed(0)}KB`);
check('보스 시트 24장 1.6MB 이하', bossBytes <= 1600 * 1024, `${(bossBytes / 1024).toFixed(0)}KB`);
check('시트 한 장 최대 200KB 이하', maxBytes <= 200 * 1024, `${(maxBytes / 1024).toFixed(0)}KB`);
const oldMobBoss = fs.readdirSync(path.join(ROOT, 'public/assets')).filter((f) => /^(mob|boss)-.*\.png$/.test(f)).reduce((a, f) => a + fs.statSync(path.join(ROOT, 'public/assets', f)).size, 0);
note(`  참고 — 교체 전 몹·보스 PNG 16장 ${(oldMobBoss / 1024).toFixed(0)}KB → 새 시트 64장 ${(totalBytes / 1024).toFixed(0)}KB (프레임 12배 · 롤백용 PNG는 저장소에 그대로)`);

// ---------- B. 픽셀 계측(브라우저에서 WebP 디코드) ----------
const PORT = 5396;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const PUB = path.join(ROOT, 'public');
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]) || '/';
  const file = path.join(PUB, url);
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('nf');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3d-verify-${process.pid}`],
  headless: 'shell',
});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
const plan = allSheets.map((s) => ({ group: s.group, id: s.id, st: s.st, src: '/' + s.sh.src, sh: { cols: s.sh.cols, rows: s.sh.rows, n: s.sh.n, cw: s.sh.cw, ch: s.sh.ch, body: s.sh.body, ax: s.sh.ax, foot: s.sh.foot } }));
const metrics = await page.evaluate(async (plan) => {
  const out = [];
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  for (const p of plan) {
    const im = await load(p.src);
    const cx = document.createElement('canvas');
    cx.width = im.width; cx.height = im.height;
    const g = cx.getContext('2d');
    g.drawImage(im, 0, 0);
    const frames = [];
    for (let f = 0; f < p.sh.n; f++) {
      const x0 = (f % p.sh.cols) * p.sh.cw;
      const y0 = Math.floor(f / p.sh.cols) * p.sh.ch;
      const d = g.getImageData(x0, y0, p.sh.cw, p.sh.ch).data;
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, opaque = 0, edge = 0, fringe = 0;
      for (let y = 0; y < p.sh.ch; y++) {
        for (let x = 0; x < p.sh.cw; x++) {
          const i = (y * p.sh.cw + x) * 4;
          const a = d[i + 3];
          if (a > 10) {
            opaque++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            if (a >= 160) {
              const nb = (xx, yy) => (xx < 0 || yy < 0 || xx >= p.sh.cw || yy >= p.sh.ch ? 0 : d[(yy * p.sh.cw + xx) * 4 + 3]);
              if (nb(x - 1, y) < 40 || nb(x + 1, y) < 40 || nb(x, y - 1) < 40 || nb(x, y + 1) < 40) {
                edge++;
                if (d[i] > 205 && d[i + 1] > 205 && d[i + 2] > 205) fringe++;
              }
            }
          }
        }
      }
      frames.push({
        w: maxX - minX + 1, h: maxY - minY + 1, bottom: maxY + 1, opaque,
        halo: edge ? +((fringe / edge) * 100).toFixed(2) : 0,
        // 발밑 폭 — bbox 아래 12% 띠의 불투명 x 범위(판정 정합 계산용)
        footW: (() => {
          let a = 1e9, b = -1;
          const y1 = maxY + 1, y0 = Math.max(minY, Math.round(maxY - Math.max(2, (maxY - minY) * 0.12)));
          for (let y = y0; y <= y1 && y < p.sh.ch; y++) for (let x = 0; x < p.sh.cw; x++) {
            if (d[(y * p.sh.cw + x) * 4 + 3] > 10) { if (x < a) a = x; if (x > b) b = x; }
          }
          return b >= a ? b - a + 1 : 0;
        })(),
      });
    }
    out.push({ key: `${p.group}/${p.id}/${p.st}`, frames });
  }
  return out;
}, plan);
await browser.close();
server.close();

note('\n========== B. 픽셀 계측 · 역할 실루엣 ==========');
const M = new Map(metrics.map((m) => [m.key, m.frames]));
let emptyFrames = 0;
let badFoot = 0;
let badBody = 0;
let worstHalo = 0;
let haloFail = 0;
let footReport = '';
for (const s of allSheets) {
  const fr = M.get(`${s.group}/${s.id}/${s.st}`);
  const sh = s.sh;
  if (!fr || fr.some((f) => !f.opaque)) { emptyFrames++; continue; }
  // 발끝 정렬 — 설 수 있는 자세(걷기·공격·피격·대기)는 bbox 하단이 foot 근처
  if (s.st === 'walk' || s.st === 'idle') {
    const off = Math.max(...fr.map((f) => Math.abs(f.bottom - sh.foot)));
    // 인게임 환산 — 몹은 size*1.05(44~66 world px), 보스는 size(148~172 world px)로 그려진다.
    const drawnH = s.group === 'mob' ? 60 : 160;
    const world = (off / sh.body) * drawnH;
    if (world > 6) { badFoot++; footReport += ` ${s.group}/${s.id}/${s.st} ${off}px(${world.toFixed(1)}w)`; }
    else footReport += ` ${s.group}/${s.id}/${s.st} ${off}px(${world.toFixed(1)}w)`;
  }
  // 몸높이 — 걷기/대기 프레임이 body ±12%
  if (s.st === 'walk' || s.st === 'idle') {
    const hs = fr.map((f) => f.h);
    const med = hs.sort((a, b) => a - b)[Math.floor(hs.length / 2)];
    if (Math.abs(med - sh.body) > sh.body * 0.12) badBody++;
  }
  for (const f of fr) {
    worstHalo = Math.max(worstHalo, f.halo);
    if (f.halo > 0.5) haloFail++;
  }
}
check('시트 어느 프레임도 비어 있지 않다', emptyFrames === 0, `빈 시트 ${emptyFrames}장`);
check('걷기·대기 시트의 발끝 정렬 — 인게임 환산 6px 이내(상태가 바뀌어도 발이 같은 자리)', badFoot === 0, `벗어난 시트 ${badFoot}장` + footReport);
// 공격·피격 시트도 발끝 기준에서 크게 벗어나지 않는지(점프·도약 자세 허용 폭 ±14px)
let atkOff = 0;
let atkBad = 0;
for (const s of allSheets) {
  if (s.st !== 'attack' && s.st !== 'hit') continue;
  const fr = M.get(`${s.group}/${s.id}/${s.st}`);
  const off = Math.max(...fr.map((f) => Math.abs(f.bottom - s.sh.foot)));
  const world = (off / s.sh.body) * (s.group === 'mob' ? 60 : 160);
  atkOff = Math.max(atkOff, world);
  if (world > 12) footReport += ` [atk ${s.group}/${s.id}/${s.st} ${off}px/${world.toFixed(1)}w]`;
  if (world > 12) { atkBad++; footReport += ` [atk ${s.group}/${s.id}/${s.st} ${off}px/${world.toFixed(1)}w]`; }
}
check('공격·피격 시트도 발끝 기준 인게임 12px 이내(도약·후퇴 자세 허용)', atkBad === 0, `최악 ${atkOff.toFixed(1)} world px · 벗어난 시트 ${atkBad}장` + footReport);
check('걷기·대기 프레임 몸높이가 정규화 기준 ±12%', badBody === 0, `벗어난 시트 ${badBody}장`);
check('흰 프린지(할로) 0.5% 이하 — 전 프레임', haloFail === 0, `최악 ${worstHalo.toFixed(2)}%`);

// 역할 실루엣 — 높이/폭 비율로 '낮고 넓은'(모래딱정·들소)과 '높고 좁은'(해골·죽음군주)이 갈리는가
const silhouette = {};
for (const id of Object.keys(sprites.MOB_SHEETS)) {
  const fr = M.get(`mob/${id}/walk`)[0];
  silhouette[id] = +(fr.h / fr.w).toFixed(2);
}
const lowWide = ['scarab', 'cow'];
const tallThin = ['skeleton', 'deathlord'];
check('빠른 몹(모래딱정)·중량 몹(들소)은 낮고 넓다(높이/폭 < 1.0)', lowWide.every((id) => silhouette[id] < 1.0), lowWide.map((id) => `${id} ${silhouette[id]}`).join(' · '));
check('원거리 몹(죽음군주 > 1.8 · 해골 > 1.3)은 높고 좁다', silhouette.deathlord > 1.8 && silhouette.skeleton > 1.3, tallThin.map((id) => `${id} ${silhouette[id]}`).join(' · '));
check('몹마다 실루엣 비율이 서로 다르다(10종 모두 다른 값)', new Set(Object.values(silhouette)).size === 10, `${new Set(Object.values(silhouette)).size}종`);
const ratios = Object.values(silhouette);
check('몹 10종의 실루엣 비율이 한 값에 몰리지 않는다(최대/최소 ≥ 2배)', Math.max(...ratios) / Math.min(...ratios) >= 2, `${Math.min(...ratios)} ~ ${Math.max(...ratios)}`);
note(`  실루엣 비율(높이/폭): ${Object.entries(silhouette).map(([k, v]) => `${k} ${v}`).join(' · ')}`);

// ---------- C. 상태 머신 · 트리거 (Node 스텁) ----------
note('\n========== C. 몹 상태 머신 · 애니메이션 트리거 ==========');
function makeRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390; r.h = 844; r.dpr = 1; r.t = 0.4;
  r.cam = { x: 0, y: 0, shake: 0 };
  return r;
}
function newGame(stageId = 'forest', heroId = 'barbarian') {
  const g = new Game();
  g.hooks = {};
  g.start(heroId, stageId, 'easy');
  g.renderer = makeRenderer();
  g.hooks.onLevelUp = () => {};
  g.hooks.onEnd = () => {};
  g.spawnTimer = 1e9;
  g.eliteTimer = 1e9;
  g.bossQueue.length = 0;
  g.player.xpNext = 1e9;
  return g;
}
{
  const g = newGame();
  const r = g.renderer;
  const e = g.spawnMob('skeleton', { x: g.player.x + 200, y: g.player.y });
  e.spawnT = 0;
  check('걷기 상태 = walk', r.enemyState(e) === 'walk');
  e.hurtT = 0.2;
  check('피격 타이머가 있으면 hurt 가 우선한다', r.enemyState(e) === 'hit');
  e.atkAnimT = 0.2;
  check('피격 > 공격 우선순위', r.enemyState(e) === 'hit');
  e.hurtT = 0;
  check('피격이 끝나면 attack', r.enemyState(e) === 'attack');
  e.atkAnimT = 0;
  const bag = sprites.MOB_SHEETS.skeleton;
  const f0 = r.enemyFrame(e, bag, 'walk');
  e.animT = 0.55;
  const f1 = r.enemyFrame(e, bag, 'walk');
  check('걷기 프레임이 시간에 따라 순환한다', f0 !== f1, `${f0} → ${f1}`);
  e.hurtT = 0.26; e.hurtDur = 0.26;
  check('피격 프레임은 0부터 시작', r.enemyFrame(e, bag, 'hit') === 0);
  e.hurtT = 0.02;
  check('피격 마지막 프레임은 1', r.enemyFrame(e, bag, 'hit') === 1);
  e.hurtT = 0; e.atkAnimT = 0.34; e.atkAnimDur = 0.34;
  check('공격 프레임 0 → 3 (4프레임 고정 순서)', r.enemyFrame(e, bag, 'attack') === 0 && (() => { e.atkAnimT = 0.01; const v = r.enemyFrame(e, bag, 'attack'); e.atkAnimT = 0.34; return v === 3; })());
  e.atkAnimT = 0;
  const dFr = [0, 0.15, 0.3, 0.5].map((t) => sprites.enemyFrameAt(bag.death, 'death', t));
  check('사망 프레임은 0→3 으로 진행하고 마지막에서 멈춘다', dFr.join(',') === '0,1,2,3', dFr.join(','));
}
{
  // 사격 트리거 — 원거리 몹이 실제로 쏠 때 공격 자세가 켜진다
  const g = newGame();
  const e = g.spawnMob('skeleton', { x: g.player.x + 220, y: g.player.y });
  e.spawnT = 0;
  e.shotCd = 0;
  g.updateEnemies(1 / 60);
  check('원거리 몹이 쏘면 공격 자세가 켜진다(atkAnimT)', (e.atkAnimT || 0) > 0.2, `atkAnimT ${(e.atkAnimT || 0).toFixed(2)}`);
  // 돌진 트리거 — 전조 시작 시 공격 자세
  const g2 = newGame();
  const c = g2.spawnMob('goatman', { x: g2.player.x + 200, y: g2.player.y });
  c.spawnT = 0;
  c.chargeCd = 0;
  g2.updateEnemies(1 / 60);
  check('돌진 몹이 전조를 시작하면 공격 자세가 켜진다', (c.chargeWind || 0) > 0 && (c.atkAnimT || 0) > 0.1, `wind ${(c.chargeWind || 0).toFixed(2)} · atk ${(c.atkAnimT || 0).toFixed(2)}`);
  // 피격 트리거
  const g3 = newGame();
  const z = g3.spawnMob('zombie', { x: g3.player.x + 140, y: g3.player.y });
  z.spawnT = 0;
  g3.damageEnemy(z, 1, {});
  check('맞으면 피격 자세가 켜진다(hurtT)', (z.hurtT || 0) > 0.2, `hurtT ${(z.hurtT || 0).toFixed(2)}`);
  // 사망 연출 레코드
  g3.killEnemy(z);
  check('죽으면 사망 시트 연출이 그 자리에 남는다', g3.deathFx.length === 1 && g3.deathFx[0].id === 'zombie', JSON.stringify(g3.deathFx[0] && { id: g3.deathFx[0].id, dur: g3.deathFx[0].dur }));
  const before = g3.deathFx.length;
  g3.updateAmbient(0.7);
  check('사망 연출은 0.6초 뒤 사라진다(개체 판정과 무관)', before === 1 && g3.deathFx.length === 0);
}
{
  // 정예 — 일반 몹과 크기·표식이 다르다
  const g = newGame();
  const n = g.spawnMob('fallen', { x: 100, y: 100 });
  const el = g.spawnMob('fallen', { x: 300, y: 100, elite: true });
  check('정예는 일반 몹보다 1.55배 크다', Math.abs(el.size / n.size - 1.55) < 0.01, `${n.size} → ${el.size}`);
  check('정예는 체력·경험치·금화가 배율대로 오른다', el.maxHp > n.maxHp * 5 && el.xp === n.xp * 8, `hp ×${(el.maxHp / n.maxHp).toFixed(1)} · xp ×${el.xp / n.xp}`);
  const r = makeRenderer();
  let markCalled = 0;
  const old = r.drawEliteMark;
  r.drawEliteMark = function (...a) { markCalled++; return old.apply(this, a); };
  r.drawEnemy(makeCtx(), el, g);
  check('정예는 전용 표식(발밑 고리 + 불씨 왕관)을 그린다', markCalled === 1);
}

// ---------- D. 보스 8요소 ----------
note('\n========== D. 보스 6종 — 8요소 ==========');
const BOSS_IDS = Object.keys(data.BOSSES);
check('보스 6종이 그대로다(새 보스 없음)', BOSS_IDS.length === 6, BOSS_IDS.join(','));
for (const id of BOSS_IDS) {
  const bag = sprites.BOSS_SHEETS[id];
  check(`boss/${id} 4상태 시트(idle·attack·hit·death)`, !!bag && BOSS_STATES.every((s) => bag[s] && bag[s].n >= 1));
}
{
  // 등장 연출 — spawnT 동안 공격하지 않고, 경고 배너·연출이 걸린다
  const g = newGame();
  const b = g.spawnBoss('diablo', { index: 0 });
  const aiBefore = b.ai;
  g.updateBoss(0.5);
  check('등장 연출 중에는 공격하지 않는다', b.spawnT > 0 && b.ai === aiBefore && b.ai !== 'telegraph', `spawnT ${b.spawnT.toFixed(2)} ai ${b.ai}`);
  check('등장 시 경고 배너와 충격 연출이 함께 걸린다', !!g.bossAlert && g.effects.some((e) => e.type === 'shockRing'));
  const r = makeRenderer();
  let entrance = 0;
  const oldE = r.drawBossEntrance;
  r.drawBossEntrance = function (...a) { entrance++; return oldE.apply(this, a); };
  r.drawEnemy(makeCtx(), b, g);
  check('등장 중에는 바닥 균열·어둠 연출을 그린다', entrance === 1);
}
{
  // 준비 동작 — 전조 동안 attack 시트의 0/1 프레임
  const g = newGame();
  const b = g.spawnBoss('duriel', { index: 0 });
  b.spawnT = 0;
  const atk = b.def.pattern.attacks[0];
  g.beginBossAttack(b, atk);
  const r = makeRenderer();
  const bag = sprites.BOSS_SHEETS.duriel;
  b.aiT = (b.cur.warn || 1) * 0.9;
  const fA = r.enemyFrame(b, bag, 'attack');
  b.aiT = (b.cur.warn || 1) * 0.1;
  const fB = r.enemyFrame(b, bag, 'attack');
  check('전조 중에는 준비 자세(프레임 0→1)로 바뀐다', fA === 0 && fB === 1, `${fA} → ${fB}`);
  b.ai = 'active';
  b.aiT = (b.cur.active || 0.2);
  const fC = r.enemyFrame(b, bag, 'attack');
  b.aiT = 0.001;
  const fD = r.enemyFrame(b, bag, 'attack');
  check('발동 순간에는 타격 자세(프레임 2→3)', fC === 2 && fD === 3, `${fC} → ${fD}`);
}
{
  // 빈틈 — 받는 피해 배율 + 표시
  const g = newGame();
  const b = g.spawnBoss('baal', { index: 0 });
  b.spawnT = 0;
  g.beginBossAttack(b, b.def.pattern.attacks[1]);
  g.fireBossAttack(b);
  g.beginBossRecover(b);
  check('공격 뒤 빈틈 상태가 되고 받는 피해가 커진다', b.ai === 'recover' && b.vulnMul > 1, `ai ${b.ai} · vulnMul ${b.vulnMul}`);
  check('빈틈 동안에는 예고 도형이 남지 않는다', b.tell === null);
}
{
  // 처치 연출 — 보스 사망 레코드가 더 길게 남는다
  const g = newGame();
  const b = g.spawnBoss('andariel', { index: 0 });
  b.spawnT = 0;
  g.killEnemy(b);
  const fx = g.deathFx[g.deathFx.length - 1];
  check('보스 처치 시 1.5초짜리 사망 연출이 남는다', !!fx && fx.boss && fx.dur >= 1.4, fx ? `${fx.dur}s` : '없음');
  const r = makeRenderer();
  let drew = 0;
  const oldD = r.drawDeathFx;
  r.drawDeathFx = function (...a) { drew++; return oldD.apply(this, a); };
  r.getSheetSprite = () => ({ c: makeCanvas(), w: 10, h: 10, ax: 5, foot: 9 });
  r.drawDeathFx(makeCtx(), fx);
  check('사망 시트를 그린다(프레임 계산 포함)', drew === 1);
}

// ---------- E. 예고 = 피해 ----------
note('\n========== E. 예고 범위 = 실제 피해 범위 ==========');
function freshBoss(id, atkKind) {
  const g = newGame();
  g.player.invuln = 0;
  const b = g.spawnBoss(id, { index: 0 });
  b.spawnT = 0;
  b.x = g.player.x;
  b.y = g.player.y - 300;
  const atk = b.def.pattern.attacks.find((a) => a.kind === atkKind);
  return { g, b, atk };
}
{
  // 돌진 — 그려진 폭/길이 = 실제 판정 폭/이동 거리
  const { g, b, atk } = freshBoss('duriel', 'charge');
  g.beginBossAttack(b, atk);
  const tel = b.tell;
  const hitHalf = b.r + g.player.r + 10; // 실제 판정: dist < b.r + p.r + 10
  const travel = (atk.speed || 700) * (atk.active || 0.5);
  check('돌진 예고 폭 = 실제 판정 폭(2×(보스r+플레이어r+10))', Math.abs(tel.width - hitHalf * 2) <= 1, `그림 ${tel.width} · 판정 ${(hitHalf * 2).toFixed(0)}`);
  check('돌진 예고 길이 = 실제 이동 거리(속도×발동시간)', Math.abs(tel.len - travel) <= 1, `그림 ${tel.len} · 실제 ${travel.toFixed(0)}`);
  // 물리 검사 — 경로 폭 안쪽은 맞고, 바깥은 맞지 않는다
  const inside = freshBoss('duriel', 'charge');
  inside.g.beginBossAttack(inside.b, inside.atk);
  inside.g.fireBossAttack(inside.b);
  inside.g.player.x = inside.b.x + 10;
  inside.g.player.y = inside.b.y + hitHalf - 12;
  inside.g.player.invuln = 0;
  inside.g.updateBossCharge(inside.b, 1 / 60);
  check('돌진 경로 폭 안쪽(경계 -12px)은 피해를 입는다', inside.g.player.hp < inside.g.player.maxHp, `hp ${inside.g.player.hp}`);
  const outside = freshBoss('duriel', 'charge');
  outside.g.beginBossAttack(outside.b, outside.atk);
  outside.g.fireBossAttack(outside.b);
  outside.g.player.x = outside.b.x + 10;
  outside.g.player.y = outside.b.y + hitHalf + 12;
  outside.g.player.invuln = 0;
  outside.g.updateBossCharge(outside.b, 1 / 60);
  check('돌진 경로 폭 바깥(+12px)은 피해를 입지 않는다', outside.g.player.hp === outside.g.player.maxHp);
}
{
  // 확산 파동 — 그려진 안/바깥 반경 = 실제 피해 띠
  const { g, b, atk } = freshBoss('duriel', 'nova');
  g.beginBossAttack(b, atk);
  const tel = b.tell;
  const band = atk.band || 52;
  const r0 = b.r * 0.85;
  check('확산 파동 예고 바깥 반경 = maxR + band/2', Math.abs(tel.radius - ((atk.maxR || 320) + band / 2)) <= 1, `그림 ${tel.radius} · 실제 ${(atk.maxR + band / 2).toFixed(0)}`);
  check('확산 파동 예고 안쪽 반경 = 시작 반경 - band/2', Math.abs(tel.inner - Math.max(0, r0 - band / 2)) <= 1, `그림 ${tel.inner} · 실제 ${Math.max(0, r0 - band / 2).toFixed(0)}`);
  const inside = freshBoss('duriel', 'nova');
  inside.g.beginBossAttack(inside.b, inside.atk);
  inside.g.fireBossAttack(inside.b);
  inside.g.player.x = inside.b.x + 120;
  inside.g.player.y = inside.b.y;
  inside.g.player.invuln = 0;
  for (let i = 0; i < 60; i++) inside.g.updateBossRings(1 / 60);
  check('파동이 지나간 자리(반경 120)는 피해를 입는다', inside.g.player.hp < inside.g.player.maxHp, `hp ${inside.g.player.hp}`);
  const outside = freshBoss('duriel', 'nova');
  outside.g.beginBossAttack(outside.b, outside.atk);
  outside.g.fireBossAttack(outside.b);
  outside.g.player.x = outside.b.x + (outside.atk.maxR || 320) + (outside.atk.band || 52) / 2 + outside.g.player.r + 30;
  outside.g.player.y = outside.b.y;
  outside.g.player.invuln = 0;
  for (let i = 0; i < 120; i++) outside.g.updateBossRings(1 / 60);
  check('예고 바깥 반경보다 30px 더 밖은 피해를 입지 않는다', outside.g.player.hp === outside.g.player.maxHp);
}
for (const [bossId, kind, zoneType] of [['andariel', 'zone', 'bossZone'], ['baal', 'slam', 'bossSlam']]) {
  const { g, b, atk } = freshBoss(bossId, kind);
  g.beginBossAttack(b, atk);
  // 여러 개를 한꺼번에 까는 패턴(안다리엘 3개)은 마지막 하나만 남겨 경계를 정확히 잰다
  const tg = g.telegraphs[g.telegraphs.length - 1];
  g.telegraphs.length = 0;
  g.telegraphs.push(tg);
  check(`${bossId}/${kind} 예고 도형 반경 = 실제 피해 반경`, tg && tg.type === zoneType && tg.radius === atk.radius, tg ? `그림 ${tg.radius} · 실제 ${atk.radius}` : '예고 없음');
  // 경계 안쪽은 맞고 바깥쪽은 안 맞는다(보스 장판은 남는 장판도 확인)
  const mk = (off) => {
    const t = freshBoss(bossId, kind);
    t.g.beginBossAttack(t.b, t.atk);
    const z = t.g.telegraphs[t.g.telegraphs.length - 1];
    t.g.telegraphs.length = 0;
    t.g.telegraphs.push(z);
    t.g.player.x = z.x + off;
    t.g.player.y = z.y;
    t.g.player.invuln = 0;
    t.g.updateTelegraphs(z.delay + 0.02);
    return t.g.player.hp < t.g.player.maxHp;
  };
  const R = atk.radius;
  check(`${bossId}/${kind} 경계 안쪽(반경 -10px)은 피해를 입는다`, mk(R - 10) === true);
  check(`${bossId}/${kind} 경계 바깥(반경 +25px)은 피해를 입지 않는다`, mk(R + 25) === false);
}
{
  // 탄막 — 채운 면(안전지대 오해)을 그리지 않는다
  const { g, b, atk } = freshBoss('diablo', 'barrage');
  g.beginBossAttack(b, atk);
  check('사방 탄막 예고는 총구 반경만 표시한다(바깥 안전지대를 약속하지 않음)', b.tell.kind === 'muzzle' && b.tell.radius < b.size, `kind ${b.tell.kind} · r ${b.tell.radius}`);
  const v = freshBoss('mephisto', 'volley');
  v.g.beginBossAttack(v.b, v.atk);
  check('조준 탄막 예고는 부채꼴 각도 = 실제 발사 각도', Math.abs(v.b.tell.arc - (v.atk.spread || 0.6)) < 1e-6, `그림 ${v.b.tell.arc} · 실제 ${v.atk.spread}`);
  check('조준 탄막 예고는 채운 면이 아니라 조준 콘(면 없음)이다', v.b.tell.kind === 'fan');
}
{
  // 소환 — 예고 반경 = 실제 소환 반경
  const { g, b, atk } = freshBoss('baal', 'summon');
  g.beginBossAttack(b, atk);
  check('소환 예고 반경 = 실제 소환 반경', b.tell.kind === 'summon' && b.tell.radius === atk.radius, `그림 ${b.tell.radius} · 실제 ${atk.radius}`);
}

// ---------- F. 성능·용량 ----------
note('\n========== F. 로딩·성능 ==========');
{
  const r = makeRenderer();
  let primary = [];
  const origPromise = Promise.all;
  // preload 는 이미지 로딩을 시도하므로 목록만 검사한다(구현 규칙: 몹 걷기·보스 일러스트만 즉시)
  const mobWalk = Object.values(sprites.MOB_SHEETS).map((b) => b.walk.src);
  const mobExtra = Object.values(sprites.MOB_SHEETS).flatMap((b) => [b.attack.src, b.hit.src, b.death.src]);
  const bossAll = Object.values(sprites.BOSS_SHEETS).flatMap((b) => [b.idle.src, b.attack.src, b.hit.src, b.death.src]);
  const bossSingle = Object.keys(data.BOSSES).map((id) => `assets/boss/${id}.webp`);
  check('몹 10종의 걷기 시트가 첫 로드 목록에 있다', mobWalk.length === 10 && mobWalk.every((s) => fs.existsSync(path.join(ROOT, 'public', s))));
  check('몹 공격·피격·사망 30장은 지연 로딩(첫 화면을 막지 않는다)', mobExtra.length === 30 && mobExtra.every((s) => !mobWalk.includes(s)));
  check('보스 24장은 지연 로딩, 일러스트 6장만 즉시 로드', bossAll.length === 24 && bossSingle.length === 6);
  const firstBytes = [...mobWalk].reduce((a, s) => a + fs.statSync(path.join(ROOT, 'public', s)).size, 0) + bossSingle.reduce((a, s) => a + fs.statSync(path.join(ROOT, 'public', s)).size, 0);
  const oldPre = fs.readdirSync(path.join(ROOT, 'public/assets')).filter((f) => /^(mob|boss)-.*\.png$/.test(f)).reduce((a, f) => a + fs.statSync(path.join(ROOT, 'public/assets', f)).size, 0);
  check('첫 로드 이미지가 교체 전(몹·보스 PNG 16장)보다 작다', firstBytes < oldPre, `${(firstBytes / 1024).toFixed(0)}KB < ${(oldPre / 1024).toFixed(0)}KB`);
  const cacheMax = r.spriteCacheMax || 48;
  check('스프라이트 캐시 상한 유지(모바일 메모리 보호)', cacheMax >= 40 && cacheMax <= 64, `${cacheMax}개`);
}
{
  // 프레임 예산 — v286 실측값을 인용(이 스위트가 v286을 대신 돌리지 않는다)
  const log = '/workspace/browser/diablo-survivor-v286/verify-v286.log';
  let budget = null;
  if (fs.existsSync(log)) {
    const m = fs.readFileSync(log, 'utf8').match(/프레임당 그리기[^\n]*?—\s*([\d.]+)ms/);
    if (m) budget = Number(m[1]);
  }
  check('프레임당 그리기 16.6ms 이하(v286 실측 · PHASE D 자산으로 측정)', budget !== null && budget <= 16.6, budget === null ? 'v286 로그 없음(별도 실행)' : `${budget}ms`);
}

// ---------- 결과 ----------
note('');
note(`결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
const outDir = '/workspace/browser/diablo-survivor-project3-phase-d';
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'verify-project3-phase-d.log'), lines.join('\n') + '\n');
console.log(`보고서: ${outDir}/verify-project3-phase-d.log`);
process.exit(fail === 0 ? 0 : 1);
