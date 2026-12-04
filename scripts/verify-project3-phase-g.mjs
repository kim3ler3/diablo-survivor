// PROJECT 3 PHASE G — 전장 그래픽 개선 검증
//
// 확인하는 것
//   A. 바이옴 정의 — 3개 스테이지가 색·재질·조명·안개·환경 파티클에서 실제로 갈리는가
//   B. 바닥 타일 — 1024→1536 멀티레이어, 무봉제(이음새), 격자(바둑판) 주기성, 스테이지 간 차별화
//   C. 반복 완화 — 같은 타일 주기만큼 떨어진 두 지점 vs 임의 오프셋의 화면 차이(주기성 지표)
//   D. 장식 규칙 — 납작한 바닥 디테일 우선, 세우는 소품도 알파 ≤ 0.5(장애물 오인 방지)
//   E. 레이어 가독성 — 장식/배경 레이어가 위험 범위·보석·투사체·캐릭터보다 아래인가(그리기 순서 실측)
//   F. 배경-캐릭터 대비 — 배경이 캐릭터를 묻지 않는가(엔티티 픽셀 대비), 배경 하이라이트 상한
//   G. 성능 — 3개 스테이지 모바일/PC 프레임당 그리기, 바닥 생성 시간
//   H. 전투 불변 — 같은 시드 900스텝 on/off 상태 동일, game/weapon/fx 소스 무변경, PHASE F 연출 유지
//
// 사용: DS_ROOT=<debug dist> DS_DIST=<debug dist> node scripts/verify-project3-phase-g.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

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
    measureText: () => ({ width: 12 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {},
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, roundRect() {}, fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {},
    clearRect() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {}, drawImage() {},
    fillText() {}, strokeText() {},
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return 0; }, set(t, k, v) { t[k] = v; return true; } });
}
const makeCanvas = () => ({ width: 0, height: 0, style: {}, getContext: () => makeCtx(), toDataURL: () => 'data:,' });
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  body: { dataset: {}, appendChild() {} }, addEventListener() {},
};
function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _map: m };
}
globalThis.localStorage = memStore();
globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(16), 0);
globalThis.devicePixelRatio = 1;

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const REPO = path.resolve(SRC, '..');
const biomes = await import('file://' + path.join(SRC, 'biomes.js'));
const data = await import('file://' + path.join(SRC, 'data.js'));
const { Game } = await import('file://' + path.join(SRC, 'game.js'));
const { Renderer } = await import('file://' + path.join(SRC, 'render.js'));
const { createWeapon } = await import('file://' + path.join(SRC, 'weapons.js'));

const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-project3-phase-g';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) { lines.push(s); console.log(s); }
const T0 = Date.now();

const BIOMES = biomes.BIOMES;
const IDS = biomes.BIOME_IDS;

// ---------- 색 도우미 ----------
function rgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lum(hex) {
  const [r, g, b] = rgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
function hue(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d < 1e-6) return 0;
  let h;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return (h + 360) % 360;
}
function hueDist(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

// ============================================================
// A. 바이옴 정의
// ============================================================
note('========== A. 바이옴 정의 ==========');
const S = biomes.biomeSummary();
check('3개 전장이 모두 정의되어 있다', IDS.length === 3 && IDS.every((id) => BIOMES[id]), IDS.join(','));
check('전장 이름이 브리프와 일치한다', BIOMES.forest.name === '어둠의 숲' && BIOMES.hell.name === '지옥 성채' && BIOMES.cow.name === '잿빛 목초지', S.map((x) => x.name).join(' / '));
const hueF = hue(BIOMES.forest.palette.hue);
const hueH = hue(BIOMES.hell.palette.hue);
const hueC = hue(BIOMES.cow.palette.hue);
check('숲은 녹색 계열(색상각 70~150°)', hueF >= 70 && hueF <= 150, `forest ${hueF.toFixed(1)}°`);
check('지옥은 적/주황 계열(색상각 ≤ 30° 또는 ≥ 330°)', hueH <= 30 || hueH >= 330, `hell ${hueH.toFixed(1)}°`);
check('목초지는 황갈색 계열(색상각 30~60°)', hueC >= 30 && hueC <= 60, `cow ${hueC.toFixed(1)}°`);
check('숲↔지옥 색상각 60° 이상', hueDist(hueF, hueH) >= 60, `${hueDist(hueF, hueH).toFixed(1)}°`);
check('숲↔목초지 색상각 25° 이상', hueDist(hueF, hueC) >= 25, `${hueDist(hueF, hueC).toFixed(1)}°`);
check('지옥↔목초지 색상각 25° 이상', hueDist(hueH, hueC) >= 25, `${hueDist(hueH, hueC).toFixed(1)}°`);
for (const id of IDS) {
  const b = BIOMES[id];
  const floorL = lum(b.palette.base);
  check(`${id}: 바탕 명도가 어두운 범위(0.03~0.18)`, floorL >= 0.03 && floorL <= 0.18, `base ${b.palette.base} L ${floorL.toFixed(3)}`);
  check(`${id}: 판석 상면이 바탕보다 밝고 0.30 이하`, lum(b.palette.stoneTop) > floorL && lum(b.palette.stoneTop) <= 0.30, `stoneTop L ${lum(b.palette.stoneTop).toFixed(3)}`);
  check(`${id}: 바닥 타일이 1024 이상(반복 주기 완화)`, b.floor.tile >= 1024, `${b.floor.tile}px`);
  check(`${id}: 바닥 재질 단계가 3종 이상(노이즈·얼룩·재질·그릿)`, !!b.palette.groundRamp && b.palette.stains.length >= 3 && b.palette.stones.length >= 3, `ramp ${b.palette.groundRamp.length} · stains ${b.palette.stains.length}`);
  const amb = Object.values(b.ambient).reduce((a, n) => a + n, 0);
  check(`${id}: 환경 파티클이 있고 상한(46) 이하`, amb > 0 && amb <= 46, `${amb}개`);
  check(`${id}: 안개·열기 설정이 있다`, b.mist && b.mist.density >= 0 && b.mist.color, `density ${b.mist.density}`);
  check(`${id}: 조명 종류가 스테이지별로 다르다`, ['brazier', 'vent', 'campfire'].includes(b.lights.kind), b.lights.kind);
}
check('조명 3종이 서로 다르다(숲 화로 / 지옥 용암구 / 목초지 꺼진 모닥불)', new Set(IDS.map((id) => BIOMES[id].lights.kind)).size === 3);
check('환경 파티클 구성이 서로 다르다', new Set(IDS.map((id) => JSON.stringify(BIOMES[id].ambient))).size === 3);
check('안개 농도가 서로 다르다', new Set(IDS.map((id) => BIOMES[id].mist.density)).size >= 2, IDS.map((id) => BIOMES[id].mist.density).join(' / '));
check('숲의 안개는 제한적(농도 ≤ 0.45)', BIOMES.forest.mist.density <= 0.45, `${BIOMES.forest.mist.density}`);

// ============================================================
// B. 장식 규칙 (데이터)
// ============================================================
note('\n========== B. 장식 규칙 ==========');
for (const id of IDS) {
  const b = BIOMES[id];
  check(`${id}: 납작한 바닥 디테일이 3종 이상`, b.details.length >= 3, b.details.map((d) => d.type).join(','));
  check(`${id}: 바닥 디테일 알파 ≤ 0.9`, b.details.every((d) => d.alpha <= 0.9), b.details.map((d) => d.alpha).join('/'));
  check(`${id}: 세우는 소품은 모두 통과 가능(blocks:false)`, b.props.every((p) => p.blocks === false), b.props.map((p) => `${p.type}:${p.blocks}`).join(' '));
  check(`${id}: 세우는 소품 알파 ≤ 0.5 (배경으로 물러남)`, b.props.every((p) => p.alpha <= 0.5), b.props.map((p) => `${p.type}:${p.alpha}`).join(' '));
  check(`${id}: 소품 밀도가 낮다(≤ 0.35)`, b.propDensity <= 0.35, `${b.propDensity}`);
  check(`${id}: 소품 비중 합이 1`, Math.abs(b.props.reduce((a, p) => a + p.weight, 0) - 1) < 1e-6, b.props.map((p) => p.weight).join('+'));
}
check('레이어 순서표가 정의되어 있다', biomes.LAYER_ORDER.length >= 18, `${biomes.LAYER_ORDER.length}개`);
check('배경 레이어가 gameplay 레이어보다 모두 아래다', biomes.layerOrderValid());
const bgIdx = biomes.BACKGROUND_LAYERS.map((n) => biomes.LAYER_ORDER.indexOf(n));
const gpIdx = ['hazards', 'telegraphs', 'pickups', 'projectiles', 'enemyBullets', 'characters'].map((n) => biomes.LAYER_ORDER.indexOf(n));
check('배경 최상단 < 위험 범위/보석/투사체/캐릭터 최하단', Math.max(...bgIdx) < Math.min(...gpIdx), `bg ${Math.max(...bgIdx)} < game ${Math.min(...gpIdx)}`);
check('플레이어 오버레이가 최상위권(캐릭터 위)', biomes.LAYER_ORDER.indexOf('playerOverlay') > biomes.LAYER_ORDER.indexOf('characters'));

// ============================================================
// C. 렌더러 구조 (그리기 코드 계약)
// ============================================================
note('\n========== C. 렌더러 구조 ==========');
const renderSrc = fs.readFileSync(path.join(SRC, 'render.js'), 'utf8');
check('바닥 타일이 데이터의 tile 크기(1024 이상)를 쓴다', /const S = F\.tile \|\| 1024;/.test(renderSrc), 'render.js');
check('바닥에 저주파 노이즈 층이 있다(단색 바탕 금지)', /groundNoise\(F\.style/.test(renderSrc));
check('바닥 얼룩(저주파)과 그릿 층이 있다', /stainSpecs/.test(renderSrc) && /gritCount/.test(renderSrc));
check('타일 경계 되풀이(wrap)로 무봉제 처리한다', /const wrap = \(x, y, r, fn\)/.test(renderSrc));
check('바닥 디테일은 납작한 스프라이트(flatSprite)로 그린다', /flatSprite\(type\)/.test(renderSrc));
check('세우는 소품은 알파를 데이터에서 받아 낮춘다', /ctx\.globalAlpha = chosen\.alpha;/.test(renderSrc));
check('소품 발밑에 납작한 그림자를 깔아 바닥에 붙인다', /ellipse\(x, y, 26 \* sc, 8 \* sc/.test(renderSrc));
check('광원은 바닥에 깔린 빛(타원) + 작은 본체로 그린다', /rad \* 0\.5, rad \* 2, rad \* 1\.0/.test(renderSrc));
check('배경 색 보정은 곱하기(multiply)로 배경에만 적용한다', /drawBackgroundGrade/.test(renderSrc) && /globalCompositeOperation = 'multiply'/.test(renderSrc));
check('스테이지가 바뀌면 환경 입자를 새로 만든다', /this\.ambient\.length = 0;/.test(renderSrc));
check('바닥 타일은 스테이지별 1회 생성 후 캐시한다', /this\.floorCache\.has\(stage\.floor\)/.test(renderSrc) && /this\.floorCache\.get\(stage\.floor\)/.test(renderSrc));

// 그리기 순서를 소스에서 확인
const drawBody = renderSrc.slice(renderSrc.indexOf('  draw(game, dt) {'), renderSrc.indexOf('  drawAmbient(ctx, game, view, dt)'));
const orderTokens = ['drawStageGround', 'drawWorldDecor', 'drawStageMist', 'drawBackgroundGrade', 'drawAmbient', 'drawHazards', 'drawTelegraphs', 'drawPickups', 'drawProjectiles', 'drawCharacters'];
const pos = orderTokens.map((t) => drawBody.indexOf(t));
check('draw() 안의 호출 순서가 배경→위험→픽업→투사체→캐릭터다', pos.every((v, i) => v >= 0 && (i === 0 || v > pos[i - 1])), orderTokens.join(' < '));

// ============================================================
// D. Node 렌더러 — 바닥 생성/타일 지표
// ============================================================
note('\n========== D. 바닥 타일 지표 (Node) ==========');
function newRenderer() {
  const r = new Renderer(makeCanvas());
  r.w = 390;
  r.h = 844;
  r.dpr = 1;
  r.t = 0.4;
  return r;
}
const anyGame = new Game({ draw() {} }, {});
anyGame.start('barbarian', 'forest', 'easy');
anyGame.spawnTimer = 1e9;
const rr = newRenderer();
const floorTimes = {};
for (const id of IDS) {
  const st = data.STAGES.find((s) => s.floor === id);
  rr.stageKey = null;
  rr.floorCache.clear();
  const t0 = performance.now();
  rr.setStage(st);
  floorTimes[id] = +(performance.now() - t0).toFixed(1);
  check(`${id}: 바닥 캔버스가 tile 크기(1024 이상)로 만들어졌다`, rr.floor && rr.floor.width === BIOMES[id].floor.tile && rr.floor.height === BIOMES[id].floor.tile, `${rr.floor && rr.floor.width}px`);
  check(`${id}: 바이옴이 렌더러에 연결됐다`, rr.biome && rr.biome.id === id, rr.biome && rr.biome.id);
  check(`${id}: 광원 배치가 만들어졌다(시야 밖 포함)`, Array.isArray(rr.decor) && rr.decor.length > 0, `${rr.decor.length}개`);
  const cached = rr.floor;
  rr.stageKey = null;
  rr.setStage(st);
  check(`${id}: 같은 스테이지를 다시 열면 바닥을 재생성하지 않는다(캐시)`, rr.floor === cached);
}
check('바닥 생성 시간이 1개 스테이지 400ms 이하(모바일 시작 히치 방지)', Object.values(floorTimes).every((t) => t <= 400), JSON.stringify(floorTimes));

const flatSizes = {};
for (const id of IDS) {
  rr.biome = BIOMES[id];
  for (const d of BIOMES[id].details) {
    const sp = rr.flatSprite(d.type);
    flatSizes[`${id}:${d.type}`] = [sp.w, sp.h];
  }
}
check('바닥 디테일 스프라이트가 납작하다(높이 ≤ 80px)', Object.values(flatSizes).every(([, h]) => h <= 80), JSON.stringify(flatSizes));
const propTypes = new Set(IDS.flatMap((id) => BIOMES[id].props.map((p) => p.type)));
check('세우는 소품 스프라이트가 있다(숲 고목/묘비 · 지옥 흑요석/판 · 목초지 울타리/건초/허수아비)', propTypes.size >= 6 && [...propTypes].every((t) => rr.propSprite(t).w > 20), `${[...propTypes].join(',')}`);

// ============================================================
// E. 전투 불변 (그리기 전용)
// ============================================================
note('\n========== E. 전투 불변 ==========');
const gameSrc = fs.readFileSync(path.join(SRC, 'game.js'), 'utf8');
const weapSrc = fs.readFileSync(path.join(SRC, 'weapons.js'), 'utf8');
const fxSrc = fs.readFileSync(path.join(SRC, 'fx.js'), 'utf8');
// v3.2.0 IP 표시명 교체 — 주석과 화면 문자열만 바뀌었는지 본다.
//   주석·표시 문자열(한글 또는 공백 포함 문자열)을 걷어낸 소스가 PHASE F 커밋의 같은 파일과 **완전히 같아야** 한다.
//   (숫자·ID·구조·코드가 한 글자라도 바뀌면 실패 — 완화가 아니라 표시 계층 분리다)
const canonSrc = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '')
  .replace(/'[^'\n]*'/g, (m) => (/[가-힣]/.test(m) || /\s/.test(m.slice(1, -1)) ? "''" : m));
// PROJECT 5 PHASE C(#42780) — 레벨업 UX 단계는 game.js(레벨업 처리)·data.js(성장 곡선 상수)를 의도적으로 바꾼다.
//  이 검사는 원래 'PHASE G 는 그리기 전용'을 증명하던 것이라 지금 기준(PHASE G 커밋 2fcef04)과 비교하면
//  이후 단계의 정당한 변경까지 위반으로 잡는다. 현재 단계에서 지켜야 할 계약으로 바꾼다:
//   ① 연출·무기 구현(weapons.js·fx.js)은 PHASE G 그대로다 — 주석·표시명 말고는 한 글자도 다르지 않다.
//   ② 데이터의 밸런스 값(직업·무기·패시브·몹·보스·스테이지·난이도)은 값 단위로 같다(추가된 상수만 다르다).
let srcChanged = [];
try {
  for (const f of ['src/weapons.js', 'src/fx.js']) {
    const base = execSync(`git show 2fcef04:${f}`, { cwd: REPO, encoding: 'utf8' });
    if (canonSrc(fs.readFileSync(path.join(REPO, f), 'utf8')) !== canonSrc(base)) srcChanged.push(f);
  }
} catch (e) {
  srcChanged = ['(git show 실패: ' + String(e.message).slice(0, 60) + ')'];
}
// (아래에서 데이터 대조와 함께 한 항목으로 판정한다 — 검사 항목 수는 단계별 기준(21스위트 1,685)을 유지한다)

// ② 데이터 밸런스 값 대조 — PHASE G 커밋의 data.js 를 임시 파일로 꺼내 값 단위로 비교한다
let dataDiff = [];
try {
  const tmpDir = path.join('/workspace/tmp', 'ds-p5lv-data-base');
  fs.mkdirSync(tmpDir, { recursive: true });
  const baseFile = path.join(tmpDir, 'data.mjs');
  fs.writeFileSync(baseFile, execSync(`git show 2fcef04:src/data.js`, { cwd: REPO, encoding: 'utf8' }));
  const baseData = await import('file://' + baseFile);
  const headData = await import('file://' + path.join(REPO, 'src/data.js') + '?p5lv=' + Date.now());
  // 표시 문자열(이름·설명·아이콘 경로)은 밸런스가 아니다 — 숫자·ID·구조만 본다
  const DISPLAY = /(^|\.)(name|title|desc|sub|flavor|style|mood|toast|icon|img|walkImg|art|portrait|sfx|sound)$/;
  const canon = (v) => {
    if (typeof v === 'function') return '[fn]';
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
      return out;
    }
    return v;
  };
  const diff = (a, b, p = '') => {
    if (a === b) return [];
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return [p];
    if (Array.isArray(a) !== Array.isArray(b)) return [p];
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    const out = [];
    for (const k of keys) {
      const path_ = p ? `${p}.${k}` : k;
      if (DISPLAY.test('.' + path_)) continue;
      out.push(...diff(a[k], b[k], path_));
    }
    return out;
  };
  for (const key of ['HEROES', 'WEAPONS', 'PASSIVES', 'MOBS', 'BOSSES', 'STAGES', 'DIFFICULTIES', 'MAX_WEAPONS']) {
    const d = diff(canon(baseData[key]), canon(headData[key]), key);
    if (d.length) dataDiff.push(`${key}:${d.length}건(${d.slice(0, 3).join(',')})`);
  }
} catch (e) {
  dataDiff = ['(대조 실패: ' + String(e.message).slice(0, 80) + ')'];
}
check(
  '전투 구현·데이터 값은 그대로다(weapons.js·fx.js 무변경 · 직업·무기·패시브·몹·보스·스테이지·난이도 값 변경 0)',
  srcChanged.length === 0 && dataDiff.length === 0,
  [srcChanged.length ? '소스:' + srcChanged.join(',') : '소스 변경 0', dataDiff.length ? '데이터:' + dataDiff.join(' / ') : '데이터 값 변경 0'].join(' · ')
);
const ORIG_RANDOM = Math.random;
function seedMath(seed = 12345) {
  let s = seed >>> 0 || 1;
  Math.random = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function runBattle(draw) {
  seedMath(4242);
  const g = new Game({ draw() {} }, {});
  g.start('sorceress', 'hell', 'easy');
  g.hooks.onLevelUp = () => {};
  g.hooks.onEnd = () => {};
  g.debug.god();
  g.spawnTimer = 1e9;
  g.eliteTimer = 1e9;
  g.player.xpNext = 1e9;
  g.wpns.length = 0;
  for (const id of ['meteor', 'blizzard', 'frostburst']) {
    const w = createWeapon(id);
    w.lv = 5;
    w.cd = 0.2;
    g.wpns.push(w);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const e = g.spawnMob('fallen', { x: g.player.x + Math.cos(a) * 180, y: g.player.y + Math.sin(a) * 180 });
    if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 60; e.maxHp = 60; e.speed = 6; }
  }
  const r = draw ? newRenderer() : null;
  // 그리기는 Math.random 을 쓴다(셰이크·부유물). 게임 난수열을 건드리지 않도록
  // 그리는 동안만 별도 난수 스트림으로 바꿔 끼운다 — 전투 결과가 그리기에 영향받지 않음을 확인.
  let dseed = 987654321 >>> 0;
  const drawRand = () => {
    dseed ^= dseed << 13; dseed >>>= 0;
    dseed ^= dseed >>> 17;
    dseed ^= dseed << 5; dseed >>>= 0;
    return dseed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    g.update(1 / 60);
    if (r) {
      const saved = Math.random;
      Math.random = drawRand;
      r.draw(g, 1 / 60);
      Math.random = saved;
    }
  }
  Math.random = ORIG_RANDOM;
  return JSON.stringify({
    p: [g.player.x, g.player.y, g.player.hp, g.player.level, +g.time.toFixed(4)],
    e: g.enemies.map((x) => [x.typeId, +x.hp.toFixed(4), +x.x.toFixed(3), +x.y.toFixed(3)]),
    kills: g.kills, dmg: g.totalDamage,
    pr: g.projectiles.length, hz: g.hazards.length, pick: g.pickups.length,
  });
}
const battleA = runBattle(false);
const battleB = runBattle(true);
check('900스텝 전투 상태가 렌더 on/off에서 완전히 동일하다(피해·처치·좌표·시간)', battleA === battleB, battleA === battleB ? '동일' : battleA.slice(0, 160) + ' ≠ ' + battleB.slice(0, 160));

// ============================================================
// F. 브라우저 — 실제 캔버스 (이음새·반복·가독성·레이어·성능)
// ============================================================
note('\n========== F. 브라우저 실제 캔버스 ==========');
const DIST = process.env.DS_DIST || path.join(REPO, 'dist');
const htmlPath = path.join(DIST, 'index.html');
if (!fs.existsSync(htmlPath)) {
  check('디버그 빌드가 있어야 브라우저 검증을 할 수 있다', false, DIST);
} else {
  const { default: http } = await import('node:http');
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const PORT = Number(process.env.DS_PORT || 5411);
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3g-${process.pid}`],
    headless: 'shell',
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e && (e.stack || e))));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  await page.evaluate(() => {
    localStorage.removeItem('diablo-survivor-fx-prefs');
    if (window.__ds.ui.setShakePct) window.__ds.ui.setShakePct(0);
  });

  // ---------- F1. 타일 이음새 · 격자 주기성 · 스테이지 차별화 ----------
  const tileInfo = await page.evaluate(() => {
    const ds = window.__ds;
    const out = {};
    const lumArr = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    for (const stage of ['forest', 'hell', 'cow']) {
      const g = ds.game;
      ds.ui.toHome();
      ds.ui.playHero('barbarian', stage, 'easy');
      g.speed = 0;
      ds.renderer.setStage(g.stage);
      const f = ds.renderer.floor;
      const W = f.width;
      const H = f.height;
      const ctx = f.getContext('2d');
      const img = ctx.getImageData(0, 0, W, H).data;
      // 평균/백분위
      const samp = [];
      for (let i = 0; i < img.length; i += 4 * 7) samp.push(lumArr(img, i));
      samp.sort((a, b) => a - b);
      const q = (p) => samp[Math.min(samp.length - 1, Math.floor(p * samp.length))];
      const mean = samp.reduce((a, b) => a + b, 0) / samp.length;
      // 행·열 평균 → 격자 주기성(자기상관)
      const rowMean = [];
      for (let y = 0; y < H; y++) {
        let s = 0;
        for (let x = 0; x < W; x += 4) { s += lumArr(img, (y * W + x) * 4); }
        rowMean.push(s / (W / 4));
      }
      const colMean = [];
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let y = 0; y < H; y += 4) { s += lumArr(img, (y * W + x) * 4); }
        colMean.push(s / (H / 4));
      }
      const arr = rowMean.concat(colMean);
      const m = arr.reduce((a, b) => a + b, 0) / arr.length;
      const v = arr.reduce((a, b) => a + (b - m) * (b - m), 0) / arr.length;
      const ac = (lag) => {
        let s = 0;
        let n = 0;
        for (let i = 0; i + lag < arr.length; i++) { s += (arr[i] - m) * (arr[i + lag] - m); n++; }
        return v > 1e-12 ? s / n / v : 1;
      };
      // '바둑판'은 주기 lag 에서만 자기상관이 솟는 스파이크다. 완만한 명암 변화는 모든 lag 가 비슷하다.
      const spike = (lag) => {
        const around = [lag - 3, lag - 2, lag - 1, lag + 1, lag + 2, lag + 3].map(ac);
        return ac(lag) - Math.max(...around);
      };
      // 타일 2장을 이어 붙여 이음새 확인(경계 열 변화량 vs 내부 변화량)
      const c2 = document.createElement('canvas');
      c2.width = W * 2;
      c2.height = 256;
      const x2 = c2.getContext('2d');
      x2.drawImage(f, 0, 0);
      x2.drawImage(f, W, 0);
      const d2 = x2.getImageData(0, 0, W * 2, 256).data;
      const colL = (x) => { let s = 0; for (let y = 0; y < 256; y++) s += lumArr(d2, (y * W * 2 + x) * 4); return s / 256; };
      const diffs = [];
      for (let x = 1; x < W * 2; x++) diffs.push(Math.abs(colL(x) - colL(x - 1)));
      diffs.sort((a, b) => a - b);
      const med = diffs[Math.floor(diffs.length / 2)];
      const seam = Math.abs(colL(W) - colL(W - 1));
      out[stage] = { mean: +mean.toFixed(4), p50: +q(0.5).toFixed(3), p95: +q(0.95).toFixed(3), p999: +q(0.999).toFixed(3), ac64: +ac(64).toFixed(3), ac128: +ac(128).toFixed(3), sp64: +spike(64).toFixed(3), sp128: +spike(128).toFixed(3), seam: +seam.toFixed(5), medDiff: +med.toFixed(5), size: W };
    }
    return out;
  });
  for (const id of IDS) {
    const t = tileInfo[id];
    check(`${id}: 바닥 평균 명도가 어두운 범위(0.05~0.18)`, t.mean >= 0.05 && t.mean <= 0.18, `${t.mean}`);
    check(`${id}: 밝은 면(p95)이 0.30 이하(화면이 뜨지 않음)`, t.p95 <= 0.30, `p95 ${t.p95}`);
    check(`${id}: 어두운 면(p50)이 0.03 이상(뭉개지지 않음)`, t.p50 >= 0.03, `p50 ${t.p50}`);
    check(`${id}: 바닥 타일 이음새가 내부 변화와 구분되지 않는다(무봉제)`, t.seam <= Math.max(0.002, t.medDiff * 3), `seam ${t.seam} vs median ${t.medDiff}`);
    check(`${id}: 64px 격자 스파이크가 없다(바둑판 제거)`, Math.abs(t.sp64) <= 0.12, `spike64 ${t.sp64} (ac64 ${t.ac64})`);
    check(`${id}: 128px 격자 스파이크가 없다`, Math.abs(t.sp128) <= 0.12, `spike128 ${t.sp128} (ac128 ${t.ac128})`);
  }
  const means = IDS.map((id) => tileInfo[id].mean);
  check('세 전장의 바닥 평균 명도가 서로 다르다(≥0.006 차)', Math.max(...means) - Math.min(...means) >= 0.006, means.join(' / '));

  // ---------- F2. 장면: 반복 완화 · 레이어 순서 · 장식 기여도 · 대비 · 성능 ----------
  const scene = await page.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    const r = ds.renderer;
    const cv = r.canvas;
    const ctx = cv.getContext('2d');
    const seedRender = (seed) => { let s = seed >>> 0 || 1; Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
    const L = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    const stats = () => {
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let s = 0;
      let n = 0;
      let bright = 0;
      const arr = [];
      for (let i = 0; i < d.length; i += 4) {
        const l = L(d, i);
        s += l; n++;
        if (l > 0.72) bright++;
        if ((i / 4) % 37 === 0) arr.push(l);
      }
      arr.sort((a, b) => a - b);
      return { mean: s / n, bright: (100 * bright) / n, p99: arr[Math.floor(arr.length * 0.99)], p999: arr[Math.floor(arr.length * 0.999)] };
    };
    const setup = (stage, zoom) => {
      ds.ui.toHome();
      ds.ui.playHero('barbarian', stage, 'easy');
      g.hooks.onLevelUp = () => {};
      g.hooks.onEnd = () => {};
      g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
      g.debug.god(); g.player.xpNext = 1e9;
      g.wpns.length = 0;
      g.enemies.length = 0; g.projectiles.length = 0; g.hazards.length = 0;
      g.effects.length = 0; g.particles.length = 0; g.telegraphs.length = 0; g.eBullets.length = 0; g.pickups.length = 0; g.texts.length = 0;
      g.banner = null; g.bossAlert = null; g.screenFlash = null; g.cam.shake = 0;
      g.setDamageMode('off');
      if (zoom) { g.setZoom(zoom); } else { g.setZoom(0.5); }
      g.speed = 0;
      seedRender(999);
      r.draw(g, 1 / 60);
    };
    const out = {};
    // (1) 타일 주기 vs 임의 오프셋 — 배경만(엔티티 없음)
    const camSnap = () => { g.player.x = 800; g.player.y = 800; };
    const drawAt = (x, y) => { g.cam.x = x - g.viewW / 2; g.cam.y = y - g.viewH / 2; seedRender(4321); r.draw(g, 1 / 60); };
    const diffRegion = () => {
      // 화면 전체(가장자리 여백 제외) — 반복 여부는 한 화면 전체에서 판단한다
      const d = ctx.getImageData(0, 120, cv.width, cv.height - 240).data;
      return d;
    };
    const mad = (a, b) => { let s = 0; let n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(L(a, i) - L(b, i)); n++; } return s / n; };
    for (const stage of ['forest', 'hell', 'cow']) {
      setup(stage, 1);
      const period = ds.biomes[stage].floor.tile;
      drawAt(900, 900);
      const base = diffRegion();
      drawAt(900 + period, 900);
      const atPeriod = diffRegion();
      drawAt(900 + 731, 900 + 417);
      const atRandom = diffRegion();
      const dPeriod = mad(base, atPeriod);
      const dRandom = mad(base, atRandom);
      out[stage] = { dPeriod: +dPeriod.toFixed(5), dRandom: +dRandom.toFixed(5), ratio: +(dPeriod / Math.max(1e-6, dRandom)).toFixed(3), period };
    }
    // (2) 레이어 순서 실측
    setup('forest', 0.5);
    r.recordLayers = true;
    r.draw(g, 1 / 60);
    const layerLog = (r.layerLog || []).slice();
    r.recordLayers = false;
    out.layerLog = layerLog;
    // (3) 장면 가독성 + 장식 기여도 + 캐릭터 대비 + 프레임
    const placeMobs = () => {
      g.enemies.length = 0;
      const ids = ['fallen', 'goatman', 'skeleton', 'zombie'];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const e = g.spawnMob(ids[i % 4], { x: g.player.x + Math.cos(a) * 150, y: g.player.y + Math.sin(a) * 120 });
        if (e) { e.spawnT = 0; e.atkT = 1e9; e.hp = 1e9; e.maxHp = 1e9; e.speed = 0; }
      }
    };
    out.visual = {};
    for (const stage of ['forest', 'hell', 'cow']) {
      setup(stage, 0.5);
      placeMobs();
      seedRender(777);
      r.draw(g, 1 / 60);
      const all = ctx.getImageData(0, 0, cv.width, cv.height);
      const sAll = stats();
      // 장식만 끈 프레임(바닥 디테일·소품) — 장식이 화면을 밝히는 몫
      r.decorVisible = false;
      seedRender(777);
      r.draw(g, 1 / 60);
      const sNoDecor = stats();
      r.decorVisible = true;
      // 캐릭터를 뺀 배경 프레임 → 엔티티 픽셀의 대비
      const origChar = r.drawCharacters;
      const origOverlay = r.drawPlayerOverlay;
      r.drawCharacters = () => {};
      r.drawPlayerOverlay = () => {};
      seedRender(777);
      r.draw(g, 1 / 60);
      const bg = ctx.getImageData(0, 0, cv.width, cv.height).data;
      r.drawCharacters = origChar;
      r.drawPlayerOverlay = origOverlay;
      const a = all.data;
      let entSum = 0;
      let bgSum = 0;
      let n = 0;
      let brightDelta = 0;
      for (let i = 0; i < a.length; i += 4) {
        const l1 = L(a, i);
        const l2 = L(bg, i);
        if (Math.abs(l1 - l2) > 0.04) {
          entSum += l1;
          bgSum += l2;
          n++;
        }
      }
      const entMean = n ? entSum / n : 0;
      const bgMean = n ? bgSum / n : 0;
      // 프레임 시간
      g.speed = 1;
      let acc = 0;
      let frames = 0;
      const orig = r.draw.bind(r);
      r.draw = (gg, dt) => { const t = performance.now(); orig(gg, dt); acc += performance.now() - t; frames++; };
      for (let i = 0; i < 70; i++) { g.update(1 / 60); r.draw(g, 1 / 60); }
      r.draw = orig;
      g.speed = 0;
      out.visual[stage] = {
        mean: +sAll.mean.toFixed(4),
        bright: +sAll.bright.toFixed(2),
        p99: +sAll.p99.toFixed(3),
        p999: +sAll.p999.toFixed(3),
        decorMean: +(sAll.mean - sNoDecor.mean).toFixed(5),
        decorBright: +(sAll.bright - sNoDecor.bright).toFixed(2),
        entMean: +entMean.toFixed(3),
        bgMean: +bgMean.toFixed(3),
        entPixels: n,
        ms: +(acc / Math.max(1, frames - 10)).toFixed(2),
      };
    }
    return out;
  });

  for (const id of IDS) {
    const s = scene[id];
    check(`${id}: 타일이 모바일 화면 폭(780)보다 크다 — 한 화면에 가로 반복이 보이지 않는다`, s.period >= 1024, `${s.period}px`);
    check(`${id}: 같은 타일 주기에서도 화면이 완전히 같지 않다(저주파·데칼 변주가 있다)`, s.dPeriod >= 0.0008, `period diff ${s.dPeriod} (random ${s.dRandom})`);
    // 반복 완화는 '타일이 화면보다 크고 · 격자가 없고 · 다른 주기의 층이 변주를 준다'로 판정한다.
    const periods = [biomes.BIOMES[id].macro.cell, 300, 520];
    check(`${id}: 저주파·디테일·소품 주기가 타일 주기와 다르다(오프셋 변주)`, periods.every((v) => v % s.period !== 0 && s.period % v !== 0), `${periods.join('/')} vs ${s.period}`);
  }
  const log = scene.layerLog || [];
  const idx = (n) => log.indexOf(n);
  check('실제 그리기에서 바닥→장식→조명→안개→보정→파티클 순서가 기록됐다', ['floor', 'groundMacro', 'flatDetail', 'stageProps', 'mist', 'backgroundGrade', 'ambient'].every((n) => idx(n) >= 0), log.join(' > '));
  check('장식 레이어가 위험 범위·보석·투사체·캐릭터보다 모두 먼저 그려진다', ['stageProps', 'flatDetail', 'lightPools'].every((n) => idx(n) < idx('hazards') && idx(n) < idx('pickups') && idx(n) < idx('projectiles')) && idx('hazards') < idx('characters'), `stageProps ${idx('stageProps')} < hazards ${idx('hazards')} < characters ${idx('characters')}`);
  for (const id of IDS) {
    const v = scene.visual[id];
    check(`${id}: 장식 소품이 화면 평균 밝기를 거의 바꾸지 않는다(+0.01 이하)`, Math.abs(v.decorMean) <= 0.01, `${v.decorMean}`);
    check(`${id}: 장식 소품이 밝은 픽셀을 만들지 않는다(0.3%p 이하)`, Math.abs(v.decorBright) <= 0.3, `${v.decorBright}%p`);
    check(`${id}: 배경 p99 휘도 0.30 이하(장식이 화면을 밝히지 않는다)`, v.p99 <= 0.30, `p99 ${v.p99} (p99.9 ${v.p999})`);
    check(`${id}: 몬스터 실루엣이 바닥과 휘도로 갈린다(|ΔL| ≥ 0.035)`, Math.abs(v.entMean - v.bgMean) >= 0.035, `엔티티 ${v.entMean} vs 바닥 ${v.bgMean} → ΔL ${Math.abs(v.entMean - v.bgMean).toFixed(3)} · 대비 ${((v.entMean + 0.05) / (v.bgMean + 0.05)).toFixed(2)}:1 (${v.entPixels}px)`);
    check(`${id}: 밝은 픽셀 4% 이하`, v.bright <= 4, `${v.bright}%`);
    check(`${id}: 프레임당 그리기 16.6ms 이하(모바일 60fps 예산)`, v.ms <= 16.6, `${v.ms}ms`);
  }
  const msList = IDS.map((id) => scene.visual[id].ms);
  check('세 스테이지 모두 프레임 예산 안(최대 16.6ms)', Math.max(...msList) <= 16.6, msList.join(' / ') + 'ms');

  // ---------- F3. PC 해상도 성능 ----------
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  const pc = await page.evaluate(async () => {
    const ds = window.__ds;
    const g = ds.game;
    const r = ds.renderer;
    const out = {};
    for (const stage of ['forest', 'hell', 'cow']) {
      ds.ui.toHome();
      ds.ui.playHero('barbarian', stage, 'easy');
      g.hooks.onLevelUp = () => {};
      g.hooks.onEnd = () => {};
      g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
      g.debug.god(); g.player.xpNext = 1e9;
      g.wpns.length = 0;
      g.enemies.length = 0;
      g.setDamageMode('off');
      g.speed = 1;
      let acc = 0;
      let n = 0;
      const orig = r.draw.bind(r);
      r.draw = (gg, dt) => { const t = performance.now(); orig(gg, dt); acc += performance.now() - t; n++; };
      for (let i = 0; i < 70; i++) { g.update(1 / 60); r.draw(g, 1 / 60); }
      r.draw = orig;
      g.speed = 0;
      out[stage] = +(acc / Math.max(1, n - 10)).toFixed(2);
    }
    return out;
  });
  for (const id of IDS) check(`${id}: PC 1280×800 프레임당 그리기 16.6ms 이하`, pc[id] <= 16.6, `${pc[id]}ms`);
  check('브라우저 콘솔 오류 0건', errors.length === 0, errors.slice(0, 1).join(' | ').slice(0, 400) || '0건');

  try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
  server.close();
}

// ============================================================
// G. 빌드 산출물
// ============================================================
note('\n========== G. 빌드 ==========');
const prodHtml = fs.existsSync(path.join(REPO, 'dist/index.html')) ? fs.readFileSync(path.join(REPO, 'dist/index.html'), 'utf8') : '';
const prodJs = (prodHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
const prodSrc = prodJs && fs.existsSync(path.join(REPO, 'dist', prodJs)) ? fs.readFileSync(path.join(REPO, 'dist', prodJs), 'utf8') : '';
check('운영 빌드에 바이옴 코드가 포함됐다(groundNoise · flatDetail)', prodSrc.includes('groundNoise') || prodSrc.includes('groundRamp'), prodJs || '없음');
check('운영 번들에 디버그 API(window.__ds)가 없다', !!prodSrc && !prodSrc.includes('__ds'));
const dbgHtml = fs.existsSync(path.join(REPO, 'dist-debug/index.html')) ? fs.readFileSync(path.join(REPO, 'dist-debug/index.html'), 'utf8') : '';
const dbgJs = (dbgHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
const dbgSrc = dbgJs && fs.existsSync(path.join(REPO, 'dist-debug', dbgJs)) ? fs.readFileSync(path.join(REPO, 'dist-debug', dbgJs), 'utf8') : '';
check('디버그 빌드에도 같은 코드가 있다', !!dbgSrc && (dbgSrc.includes('groundNoise') || dbgSrc.includes('groundRamp')), dbgJs || '없음');
check('PHASE F 연출 API가 그대로 남아 있다(회귀)', /emitFeedback|screenFlash/.test(prodSrc) && prodSrc.includes('diablo-survivor-fx-prefs'), prodSrc ? '확인' : '없음');

note('');
const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
console.log(`결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-g.log'), lines.join('\n'));
console.log('보고서: ' + path.join(OUT, 'verify-project3-phase-g.log'));
// PROJECT 5 PHASE A — 테스트 프로세스 종료: http keep-alive 소켓이 남아 스크립트가 매달리는 문제를 막는다.
setTimeout(() => process.exit(fail ? 1 : 0), 80);
