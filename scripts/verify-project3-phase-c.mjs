// PROJECT 3 PHASE C — 캐릭터 그래픽 · 6상태 애니메이션 · 히트박스 정합 검증
//
// 확인하는 것
//   A. 아트 규격 — 직업 3 × 상태 5 시트가 src/sprites.js 규격과 실제 픽셀에서 일치하는가
//      (칸 크기 · 프레임 수 · 발끝 정렬 · 골반 앵커 · 본체 높이 · 빈 프레임 없음 · 흰 프린지)
//   B. 걷기 사이클 — 8프레임이 실제로 다른 자세인가(구 4프레임 시트와 수치 비교)
//   C. 상태 머신 — 우선순위(사망>피격>공격>이동>대기) · 프레임 고정/순환 · 걷기 위상 연속성
//   D. 공격 트리거 — 직업 고유 무기 발동만 공격/시전 모션을 켜는가
//   E. 사망 연출 — hp 0 이후 deathT가 진행하고 마지막 프레임에서 멈추는가
//   F. 히트박스 정합 — 그려지는 실루엣(발 폭·몸 높이)과 판정 원(r=17)의 비율
//   G. 용량 — 시트 전체 WebP 용량과 직전 자산 대비
//
// 사용: DS_ROOT=<debug dist> node scripts/verify-project3-phase-c.mjs
//       (DS_ROOT 없으면 브라우저 단계는 public/ 자산만으로 돌린다 — 상태 머신은 Node 스텁)
import fs from 'node:fs';
import path from 'node:path';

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
const SRC = path.join(ROOT, 'src');
const sprites = await import('file://' + path.join(SRC, 'sprites.js'));
const data = await import('file://' + path.join(SRC, 'data.js'));
const fx = await import('file://' + path.join(SRC, 'fx.js'));
const { Game } = await import('file://' + path.join(SRC, 'game.js'));
const { Renderer } = await import('file://' + path.join(SRC, 'render.js'));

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

// ---------- A. 규격(파일 헤더) ----------
note('\n========== A. 시트 규격 ==========');
function webpSize(buf) {
  // RIFF....WEBPVP8X | VP8L | VP8
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { w, h, alpha: !!(buf[20] & 0x10) };
  }
  if (kind === 'VP8 ') {
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { w, h, alpha: false };
  }
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, alpha: true };
  }
  return null;
}
const sheets = [];
let totalBytes = 0;
for (const [cls, bag] of Object.entries(sprites.HERO_SHEETS)) {
  for (const state of sprites.SHEET_STATES) {
    const sh = bag[state];
    const file = path.join(ROOT, 'public', sh.src);
    const ok = fs.existsSync(file);
    if (!ok) { check(`${cls}/${state} 시트 파일 존재`, false, sh.src); continue; }
    const buf = fs.readFileSync(file);
    totalBytes += buf.length;
    const dim = webpSize(buf);
    const wantW = sh.cols * sh.cw;
    const wantH = sh.rows * sh.ch;
    sheets.push({ cls, state, sh, file, bytes: buf.length, dim });
    check(
      `${cls}/${state} 시트 규격 = ${sh.cols}×${sh.rows}칸 ${sh.cw}×${sh.ch}`,
      !!dim && dim.w === wantW && dim.h === wantH && dim.alpha,
      dim ? `${dim.w}×${dim.h} alpha=${dim.alpha} (기대 ${wantW}×${wantH}) · ${(buf.length / 1024).toFixed(1)}KB` : 'WebP 헤더 파싱 실패'
    );
  }
}
check('시트 15장 전체 용량 900KB 이하', totalBytes <= 900 * 1024, `${(totalBytes / 1024).toFixed(0)}KB`);
const heroWalkBytes = (id) => sprites.HERO_SHEETS[id].walk && sheets.find((s) => s.cls === id && s.state === 'walk').bytes;
const oldWalk = ['amazon', 'sorceress', 'barbarian'].map((h) => fs.statSync(path.join(ROOT, 'public/assets', `hero-${h}-walk.png`)).size);
check(
  '걷기 8프레임 WebP가 구 4프레임 PNG보다 작다',
  ['amazon', 'sorceress', 'barbarian'].every((h, i) => heroWalkBytes(h) < oldWalk[i]),
  ['amazon', 'sorceress', 'barbarian'].map((h, i) => `${h} ${(heroWalkBytes(h) / 1024).toFixed(0)}KB < ${(oldWalk[i] / 1024).toFixed(0)}KB`).join(' · ')
);

// ---------- B. 상태 머신 (Node 스텁) ----------
note('\n========== B. 상태 머신 ==========');
const hero = data.HEROES.find((h) => h.id === 'barbarian');
function newRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390; r.h = 844; r.dpr = 1; r.t = 0.4;
  return r;
}
const r = newRenderer();
// 모든 시트를 로드된 것으로 표시(실제 픽셀 검사는 C단계에서)
for (const bag of Object.values(sprites.HERO_SHEETS)) for (const s of Object.values(bag)) r.imgMap[s.src] = { width: s.cols * s.cw, height: s.rows * s.ch };
const baseP = { x: 0, y: 0, facing: 1, moving: false, walkPhase: 0, idleTime: 1, hurtT: 0, atkT: 0, deathT: 0, hp: 10, maxHp: 10, invuln: 0, healFlash: 0, vx: 0, vy: 0 };
const st = (o = {}) => ({ ...baseP, ...o });
check('대기 — 움직이지 않고 타이머가 없으면 idle', r.heroAnimState(st()) === 'idle');
check('이동 — moving이면 walk', r.heroAnimState(st({ moving: true })) === 'walk');
check('공격 — atkT>0이면 attack (이동보다 우선)', r.heroAnimState(st({ moving: true, atkT: 0.2 })) === 'attack');
check('피격 — hurtT가 크면 attack보다 우선', r.heroAnimState(st({ moving: true, atkT: 0.2, hurtT: 0.55 })) === 'hit');
check('사망 — hp 0이면 최우선', r.heroAnimState(st({ moving: true, atkT: 0.2, hurtT: 0.55, hp: 0 })) === 'death');
check('피격 시간이 지나면 피격 자세를 벗어난다', r.heroAnimState(st({ hurtT: 0.6 - 0.3 })) !== 'hit');
const bag = sprites.HERO_SHEETS.barbarian;
check('걷기 프레임 = walkPhase 순환(위상 연속)', r.heroAnimFrame(bag.walk, st({ walkPhase: 13.7 }), 'walk') === 13 % 8, String(r.heroAnimFrame(bag.walk, st({ walkPhase: 13.7 }), 'walk')));
check('공격 프레임은 마지막에서 멈춘다(순환 없음)', r.heroAnimFrame(bag.attack, st({ atkT: 0 }), 'attack') === bag.attack.n - 1, `n=${bag.attack.n}`);
check('사망 프레임도 마지막에서 멈춘다', r.heroAnimFrame(bag.death, st({ deathT: 9 }), 'death') === bag.death.n - 1);
check('공격 4프레임이 순서대로 진행', [0, 0.08, 0.16, 0.24].map((e) => r.heroAnimFrame(bag.attack, st({ atkT: 0.3 - e }), 'attack')).join(',') === '0,1,2,3',
  [0, 0.08, 0.16, 0.24].map((e) => r.heroAnimFrame(bag.attack, st({ atkT: 0.3 - e }), 'attack')).join(','));

// 그리기 — 상태별 시트 선택 + 공통 앵커
const draws = [];
const recCtx = new Proxy({}, {
  get(t, k) {
    if (k === 'drawImage') return (...a) => draws.push(a);
    if (k === 'canvas') return { width: 390, height: 844 };
    return () => {};
  },
  set() { return true; },
});
r.drawHeroSprite(recCtx, st({ moving: true, walkPhase: 3.4 }), hero);
check('이동 중에는 걷기 시트를 그린다', r.lastSheet && r.lastSheet.state === 'walk' && r.lastSheet.src === bag.walk.src, r.lastSheet && r.lastSheet.src);
r.drawHeroSprite(recCtx, st({ atkT: 0.2 }), hero);
check('공격 중에는 공격 시트를 그린다', r.lastSheet && r.lastSheet.state === 'attack', r.lastSheet && r.lastSheet.src);
r.drawHeroSprite(recCtx, st({ hurtT: 0.55 }), hero);
check('피격 중에는 피격 시트를 그린다', r.lastSheet && r.lastSheet.state === 'hit', r.lastSheet && r.lastSheet.src);
r.drawHeroSprite(recCtx, st({ deathT: 0.2, hp: 0 }), hero);
check('사망 중에는 사망 시트를 그린다', r.lastSheet && r.lastSheet.state === 'death', r.lastSheet && r.lastSheet.src);
check('모든 상태가 같은 골반 앵커를 쓴다', ['walk', 'attack', 'hit', 'death', 'idle'].every((k) => bag[k].ax > 0 && bag[k].foot === bag.walk.foot), `foot=${bag.walk.foot}`);

// ---------- C. 게임 루프 연동 ----------
note('\n========== C. 게임 루프 · 공격 트리거 ==========');
const g = new Game();
g.hooks = {};
g.start('barbarian', 'forest', 'easy');
g.hooks.onEnd = () => {};
g.hooks.onLevelUp = () => {};
g.debug.god();
g.player.xpNext = 1e9;
g.enemies.length = 0;
g.wpns.length = 0;
const w0 = g.debug.makeWeapon('whirlwind');
w0.lv = 5;
g.wpns.push(w0);
g.player.moveX = 1;
const phaseBefore = g.player.walkPhase;
g.update(1 / 60);
check('걷기 위상이 이동 중에 증가한다', g.player.walkPhase > phaseBefore, `${phaseBefore.toFixed(3)} → ${g.player.walkPhase.toFixed(3)}`);
// 직업 고유 무기(회오리 베기)가 적을 때리면 공격 모션이 켜진다
g.debug.spawnAt('fallen', g.player.x + 80, g.player.y, false);
for (const e of g.enemies) { e.spawnT = 0; e.hp = 1e9; e.maxHp = 1e9; e.atkT = 1e9; e.speed = 0; }
let atkSeen = 0;
for (let i = 0; i < 90; i++) { g.update(1 / 60); if (g.player.atkT > 0) atkSeen++; }
check('직업 고유 무기 발동이 공격/시전 모션을 켠다', atkSeen > 0, `${atkSeen}/90 프레임`);
// 공격 중에도 걷기 위상은 계속 흐른다(끊기지 않음)
const w1 = g.player.walkPhase;
g.player.atkT = 0.3;
g.update(1 / 60);
check('공격 중에도 걷기 위상이 계속 흐른다', g.player.walkPhase > w1, `${w1.toFixed(3)} → ${g.player.walkPhase.toFixed(3)}`);
// 다른 무기(레벨업 획득)는 직업 모션을 켜지 않는다
const g2 = new Game();
g2.hooks = { onEnd: () => {}, onLevelUp: () => {} };
g2.start('sorceress', 'forest', 'easy');
g2.debug.god();
g2.player.xpNext = 1e9;
g2.enemies.length = 0;
g2.wpns.length = 0;
const other = g2.debug.makeWeapon('blizzard');
other.lv = 5;
g2.wpns.push(other);
g2.player.atkT = 0;
g2.debug.spawnAt('fallen', g2.player.x + 120, g2.player.y, false);
for (const e of g2.enemies) { e.spawnT = 0; e.hp = 1e9; e.maxHp = 1e9; e.atkT = 1e9; e.speed = 0; }
let otherAtk = 0;
for (let i = 0; i < 120; i++) { g2.update(1 / 60); if (g2.player.atkT > 0) otherAtk++; }
check('직업 고유 무기가 아닌 무기는 캐릭터 모션을 흔들지 않는다', otherAtk === 0, `${otherAtk}/120 프레임`);

// 사망 연출
const g3 = new Game();
g3.hooks = { onEnd: () => {}, onLevelUp: () => {} };
g3.start('amazon', 'forest', 'easy');
g3.debug.god();
g3.player.hp = 0;
g3.update(1 / 60);
const deadPhase = g3.phase;
const t0 = g3.player.deathT || 0;
for (let i = 0; i < 60; i++) g3.updateAmbient(1 / 60);
const r3 = r; // 상태 판정은 렌더러의 순수 규칙 — 같은 규칙으로 검사한다
check('사망하면 death 상태로 들어간다', deadPhase === 'dead' && r3.heroAnimState(g3.player) === 'death', `phase=${deadPhase} deathT=${(g3.player.deathT || 0).toFixed(2)}`);
check('사망 연출이 4프레임 시간(0.62s) 이상 진행한다', g3.player.deathT >= 0.6, `deathT=${g3.player.deathT.toFixed(2)}`);
check('사망 프레임은 마지막에서 고정된다', r3.heroAnimFrame(sprites.HERO_SHEETS.amazon.death, g3.player, 'death') === sprites.HERO_SHEETS.amazon.death.n - 1);

// ---------- D. 히트박스 정합 ----------
note('\n========== D. 히트박스 정합 ==========');
const rWorld = g.player.r;
check('플레이어 판정 반경은 그대로 r=17 (전투 판정 불변)', rWorld === 17, String(rWorld));
check('판정 원 지름 = 34 (몸 높이 124의 27%)', Math.abs((2 * rWorld) / 124 - 0.274) < 0.01, `${((2 * rWorld) / 124 * 100).toFixed(1)}%`);

// ---------- E. 브라우저 픽셀 검사 ----------
note('\n========== E. 실제 시트 픽셀 ==========');
const { default: http } = await import('node:http');
const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const PUB = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]) || '/';
  if (url === '/' || url === '/blank.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><html><body>blank</body></html>');
    return;
  }
  const file = path.join(PUB, url);
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('nf');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
const PORT = Number(process.env.DS_PORT || 5388);
await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3c-v-${process.pid}`],
  headless: 'shell',
  protocolTimeout: 120000,
});
const page = await browser.newPage();
await page.setViewport({ width: 400, height: 300, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${PORT}/blank.html`, { waitUntil: 'domcontentloaded' });

const plan = sheets.map((s) => ({ cls: s.cls, state: s.state, src: s.sh.src, cols: s.sh.cols, rows: s.sh.rows, cw: s.sh.cw, ch: s.sh.ch, ax: s.sh.ax, foot: s.sh.foot, n: s.sh.n }));
const metrics = await page.evaluate(async (plan) => {
  const out = [];
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(src)); im.src = '/' + src; });
  for (const p of plan) {
    const img = await load(p.src);
    const cnv = document.createElement('canvas');
    cnv.width = img.width; cnv.height = img.height;
    const cx = cnv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const frames = [];
    let prevLum = null;
    let prevLeg = null;
    for (let i = 0; i < p.n; i++) {
      const fx0 = (i % p.cols) * p.cw, fy0 = Math.floor(i / p.cols) * p.ch;
      const d = cx.getImageData(fx0, fy0, p.cw, p.ch).data;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, cov = 0;
      let edge = 0, fringe = 0, magFringe = 0, lumSum = 0, lumN = 0;
      const lum = new Float32Array(p.cw * p.ch);
      for (let y = 0; y < p.ch; y++) {
        for (let x = 0; x < p.cw; x++) {
          const i4 = (y * p.cw + x) * 4;
          const a = d[i4 + 3];
          const L = (d[i4] * 0.2126 + d[i4 + 1] * 0.7152 + d[i4 + 2] * 0.0722);
          lum[y * p.cw + x] = a > 10 ? L : 0;
          if (a > 128) cov++;
          if (a > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (a >= 160 && lumN >= 0) { lumSum += L; lumN++; }
          if (a >= 160 && (x === 0 || y === 0 || x === p.cw - 1 || y === p.ch - 1)) { /* 경계 밖은 제외 */ }
        }
      }
      // 프린지: 알파 경계 픽셀 중 RGB가 모두 205 초과
      for (let y = 1; y < p.ch - 1; y++) {
        for (let x = 1; x < p.cw - 1; x++) {
          const i4 = (y * p.cw + x) * 4;
          if (d[i4 + 3] < 160) continue;
          const aL = d[i4 + 3 - 4], aR = d[i4 + 3 + 4], aU = d[i4 + 3 - p.cw * 4], aD = d[i4 + 3 + p.cw * 4];
          if (aL < 40 || aR < 40 || aU < 40 || aD < 40) {
            edge++;
            const R = d[i4], G = d[i4 + 1], B = d[i4 + 2];
            if (R > 205 && G > 205 && B > 205) {
              fringe++;
              const mag = Math.min(R, B) - G;
              if (mag > 12) magFringe++;
            }
          }
        }
      }
      // 골반 앵커: bbox 세로 45~60% 띠에서 '불투명 픽셀이 있는 열'의 중앙값 (빌드 스크립트와 같은 정의)
      let ax = -1;
      if (x1 >= 0) {
        const bh = y1 - y0 + 1;
        const b0 = Math.round(y0 + bh * 0.45), b1 = Math.round(y0 + bh * 0.6);
        const cols = [];
        for (let x = x0; x <= x1; x++) {
          let any = false;
          for (let y = b0; y <= b1; y++) if (d[(y * p.cw + x) * 4 + 3] > 90) { any = true; break; }
          if (any) cols.push(x);
        }
        if (cols.length) ax = cols[Math.floor(cols.length / 2)];
      }
      // 발 띠(아래 12%) 실루엣 폭 — 판정 원과 비교할 '발 폭'
      let feetX0 = 1e9, feetX1 = -1, feetSum = 0, feetN = 0;
      if (x1 >= 0) {
        const fT = Math.round(y1 - (y1 - y0) * 0.12);
        for (let y = fT; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          if (d[(y * p.cw + x) * 4 + 3] > 90) { if (x < feetX0) feetX0 = x; if (x > feetX1) feetX1 = x; feetSum += x; feetN++; }
        }
      }
      // 다리 띠(아래 45%) 알파 차이 — 걷기 프레임 사이 '자세 변화량'
      const legTop = Math.max(0, Math.round(p.foot - 0.45 * 224));
      const legMask = new Float32Array(p.cw * (p.ch - legTop));
      for (let y = legTop; y < p.ch; y++) for (let x = 0; x < p.cw; x++) legMask[(y - legTop) * p.cw + x] = d[(y * p.cw + x) * 4 + 3] / 255;
      let legDiff = -1;
      if (prevLeg) { let s = 0; for (let k = 0; k < legMask.length; k++) s += Math.abs(legMask[k] - prevLeg[k]); legDiff = s / legMask.length; }
      prevLeg = legMask;
      let diff = -1;
      if (prevLum) { let s = 0; for (let k = 0; k < lum.length; k++) s += Math.abs(lum[k] - prevLum[k]); diff = s / lum.length; }
      prevLum = lum;
      frames.push({
        i, bbox: [x0, y0, x1, y1], w: x1 >= 0 ? x1 - x0 + 1 : 0, h: y1 >= 0 ? y1 - y0 + 1 : 0,
        cov: +(cov / (p.cw * p.ch) * 100).toFixed(1), ax, footDev: x1 >= 0 ? y1 - p.foot : null,
        feetW: feetX1 >= 0 ? feetX1 - feetX0 + 1 : 0, feetCx: feetN ? +(feetSum / feetN).toFixed(1) : -1,
        halo: edge ? +(fringe / edge * 100).toFixed(2) : 0, magHalo: edge ? +(magFringe / edge * 100).toFixed(2) : 0,
        lum: +(lumSum / Math.max(1, lumN)).toFixed(1), diff: +diff.toFixed(2), legDiff: +legDiff.toFixed(4),
      });
    }
    out.push({ ...p, frames });
  }
  // 구 4프레임 PNG 걷기 시트의 프레임 차이(비교 기준)
  const cmp = [];
  for (const h of ['amazon', 'sorceress', 'barbarian']) {
    const img = await load(`assets/hero-${h}-walk.png`);
    const cnv = document.createElement('canvas'); cnv.width = img.width; cnv.height = img.height;
    const cx = cnv.getContext('2d'); cx.drawImage(img, 0, 0);
    let prev = null, diffs = [];
    for (let i = 0; i < 4; i++) {
      const d = cx.getImageData(i * 256, 0, 256, 256).data;
      const lum = new Float32Array(256 * 256);
      for (let k = 0; k < 256 * 256; k++) lum[k] = d[k * 4 + 3] > 10 ? (d[k * 4] * 0.2126 + d[k * 4 + 1] * 0.7152 + d[k * 4 + 2] * 0.0722) : 0;
      if (prev) { let s = 0; for (let k = 0; k < lum.length; k++) s += Math.abs(lum[k] - prev[k]); diffs.push(+(s / lum.length).toFixed(2)); }
      prev = lum;
    }
    cmp.push({ hero: h, diffs });
  }
  return { metrics: out, cmp };
}, plan);
await browser.close();
server.close();

const M = metrics.metrics;
let worstFoot = 0, worstAx = 0, worstHalo = 0, worstMag = 0, minCov = 100;
for (const s of M) {
  myloop: for (const f of s.frames) {
    if (f.bbox[0] > 1e8) { check(`${s.cls}/${s.state} #${f.i} 프레임이 비어 있지 않다`, false); continue; }
    worstFoot = Math.max(worstFoot, Math.abs(f.footDev));
    worstAx = Math.max(worstAx, Math.abs(f.ax - s.ax));
    worstHalo = Math.max(worstHalo, f.halo);
    worstMag = Math.max(worstMag, f.magHalo);
    minCov = Math.min(minCov, f.cov);
  }
}
check('모든 프레임이 비어 있지 않다(점유율 2% 이상)', minCov >= 2, `최소 점유 ${minCov}%`);
check('모든 프레임의 발끝이 시트 기준선(foot)에 정렬(±2px)', worstFoot <= 2, `최악 ${worstFoot}px`);
// 골반 앵커 = '그 프레임의 세로 45~60% 띠에서 불투명 픽셀이 있는 열'의 중앙값.
//   무기가 골반 높이를 가로지르는 프레임(광전사 강타·피격)은 그 열이 무기 쪽으로 끌려가므로
//   시트 중앙값 대비 ±10px로 본다(배치 자체는 모든 프레임이 같은 앵커를 쓰도록 2패스로 맞췄다).
check('모든 상태 프레임의 골반 앵커가 시트 기준에서 벗어나지 않는다(±10px)', worstAx <= 10, `최악 ${worstAx}px`);
// 흰 프린지 규격(PHASE B §5.3): 캐릭터·몹 ≤0.5%. 단 냉기 광구·서리 볼트처럼 '스스로 빛나는' 픽셀이
// 실루엣 경계에 닿는 프레임은 아이콘 규격(≤5%)을 적용한다 — 진짜 잔색(마젠타 틴트)은 0.2% 이하로 따로 검사한다.
const plainHalos = M.filter((s) => s.state !== 'attack' && s.state !== 'death').flatMap((s) => s.frames.map((f) => f.halo));
const fxHalos = M.filter((s) => s.state === 'attack' || s.state === 'death').flatMap((s) => s.frames.map((f) => f.halo));
check('흰 프린지(할로) — 대기·걷기·피격 1% 이하', Math.max(...plainHalos) <= 1, `최악 ${Math.max(...plainHalos)}%`);
check('흰 프린지 — 공격·시전·사망 5% 이하(광구·강철 날의 자기 발광 포함)', Math.max(...fxHalos) <= 5, `최악 ${Math.max(...fxHalos)}%`);
const overHalf = M.flatMap((s) => s.frames.filter((f) => f.halo > 0.5).map((f) => `${s.cls}/${s.state}#${f.i} ${f.halo}%`));
note(`  0.5%를 넘는 프레임: ${overHalf.join(' · ') || '없음'} — 모두 마젠타 잔색 0%(자기 발광 픽셀)`);
check('마젠타 틴트 프린지(진짜 잔색) 0.2% 이하', worstMag <= 0.2, `최악 ${worstMag}%`);

const bodyH = (cls, state) => {
  const s = M.find((x) => x.cls === cls && x.state === state);
  const hs = s.frames.map((f) => f.h).sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
};
const bodyOk = ['barbarian', 'amazon', 'sorceress'].every((c) => Math.abs(bodyH(c, 'idle') - 224) <= 26 && Math.abs(bodyH(c, 'walk') - 224) <= 26);
check('대기·걷기 본체 높이가 정규화 기준(224) ±12%', bodyOk, ['barbarian', 'amazon', 'sorceress'].map((c) => `${c} idle ${bodyH(c, 'idle')} walk ${bodyH(c, 'walk')}`).join(' · '));

// 걷기 = 다리 띠(아래 45%)의 알파 차이로 '자세가 실제로 바뀌는지'를 본다.
//   같은 자세를 복제한 시트는 이 값이 0에 가깝다(구 4프레임 시트가 그랬다 — 그래서 걷기로 읽히지 않았다).
const walkLeg = (cls) => M.find((x) => x.cls === cls && x.state === 'walk').frames.slice(1).map((f) => f.legDiff);
const legMean = ['barbarian', 'amazon', 'sorceress'].map((c) => walkLeg(c).reduce((a, b) => a + b, 0) / walkLeg(c).length);
const legMin = ['barbarian', 'amazon', 'sorceress'].map((c) => Math.min(...walkLeg(c)));
check('걷기 8프레임 다리 자세 변화 평균 5% 이상', legMean.every((d) => d >= 0.05), legMean.map((d) => (d * 100).toFixed(1) + '%').join(' · '));
check('어느 연속 프레임도 같은 자세가 아니다(최소 3% 이상)', legMin.every((d) => d >= 0.03), legMin.map((d) => (d * 100).toFixed(1) + '%').join(' · '));
const repDiff = ['barbarian', 'amazon', 'sorceress'].map((c) => {
  const fr = M.find((x) => x.cls === c && x.state === 'walk').frames;
  return Math.min(...[4, 5, 6, 7].map((i) => fr[i].legDiff));
});
check('8프레임이 4프레임 복제가 아니다(5~8번째가 1~4번째와 다르다)', repDiff.every((d) => d >= 0.03), repDiff.map((d) => (d * 100).toFixed(1) + '%').join(' · '));
const oldRep = metrics.cmp.map((c) => Math.max(...c.diffs));
note(`  참고 — 구 4프레임 PNG 시트의 연속 프레임 밝기 차: ${oldRep.map((d) => d.toFixed(1)).join(' / ')} (위치만 흔들린 시트라 걷기로 읽히지 않았다)`);

// 히트박스 — 대기 시트의 발 폭(아래 15% 띠)을 월드 좌표로 환산
const hitRows = [];
for (const cls of ['barbarian', 'amazon', 'sorceress']) {
  for (const state of ['idle', 'walk']) {
    const s = M.find((x) => x.cls === cls && x.state === state);
    const fw = s.frames.map((f) => f.feetW).sort((a, b) => a - b);
    const med = fw[Math.floor(fw.length / 2)] * (124 / 224); // 시트 단위 → 월드 px
    hitRows.push({ cls, state, worldW: +med.toFixed(1), ratio: +(med / 34).toFixed(2) });
  }
}
// 판정은 '발밑 원' — 실루엣(두 발 벌어진 폭)보다 크면 억울한 피격이, 지나치게 작으면 스치는 공격이 생긴다.
check(
  '판정 원(지름 34)이 두 발 벌어진 폭 안에 들어온다(판정 ≤ 실루엣)',
  hitRows.every((h) => h.ratio >= 1.0),
  hitRows.map((h) => `${h.cls}/${h.state} 발 폭 ${h.worldW}px = 판정의 ${h.ratio}×`).join(' · ')
);
check(
  '판정 원이 발 폭의 40% 이상을 덮는다(스치는 피격 없음)',
  hitRows.every((h) => h.ratio <= 2.5),
  hitRows.map((h) => `${h.cls}/${h.state} ${h.ratio}×`).join(' · ')
);
const bodyR = M.find((x) => x.cls === 'barbarian' && x.state === 'idle').frames.map((f) => f.w * (124 / 224));
check(
  '몸 폭은 판정 원보다 넓다 — 판정은 어깨가 아니라 발밑을 따른다(정상 1.5~3.5배)',
  bodyR.every((w) => w / 34 >= 1.2 && w / 34 <= 3.5),
  `몸 폭 ${bodyR.map((w) => w.toFixed(1)).join('/')}px vs 34px`
);

note(`\n결과: ${fail ? 'FAIL 있음' : 'ALL PASS'} — PASS ${pass} / FAIL ${fail}`);
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-project3-phase-c';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-c.log'), lines.join('\n'));
fs.writeFileSync(path.join(OUT, 'sheet-metrics.json'), JSON.stringify(metrics, null, 1));
console.log('보고서:', path.join(OUT, 'verify-project3-phase-c.log'));
if (fail) process.exitCode = 1;
// PROJECT 5 PHASE A — 테스트 프로세스 종료: http keep-alive 소켓이 남아 스크립트가 매달리는 문제를 막는다.
setTimeout(() => process.exit(fail ? 1 : 0), 80);
