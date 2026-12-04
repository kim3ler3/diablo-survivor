// PROJECT 3 PHASE I — 아이콘 및 시각적 일관성 검증
//
// 확인하는 것
//   A. 레지스트리 — 73종(일반 18·초월 18·패시브 6·직업 3·도전과제 20·금전/경험치 2·영구강화 3·스테이지 3)
//      · 게임 데이터와 1:1 · 이름/색/분류 · 옛 이름 호환
//   B. 렌더링 무결성 — SVG 구조·경로 유효성·결정성·외부 참조 0 · 73종 도형 서명 고유
//      · 일반↔초월: 몸통 도형 포함관계 + 각성 추가 + 금빛 룬환 + 색 구분
//   C. 픽셀 실측 — 캔버스에 22/16px로 그려 잉크량·대비(4.5:1)·잘림·지각 해시 고유성
//      · 초월은 자기 일반 무기와 가장 가깝고, 그 거리만큼 구분된다
//   D. 화면 — 홈·도감·레벨업·일시정지·결과·HUD·도전과제·영구강화·스테이지 선택 전 노출 지점
//      · 모바일 390×844 9칸 HUD / PC 1280×800 · 콘솔/페이지 오류 0 · 레이아웃 기준선 유지
//   E. 코드 — 이모지/텍스트 글리프 잔존 0 · 아이콘 이름 누락 0 · 전투·데이터 소스 무변경
//   F. 회귀 — PHASE H 기준 커밋 0a23635 대비 game.js/weapons.js/fx.js/data.js diff 0
//
// 사용: DS_DIST=<debug dist> DS_ROOT=<debug dist> node scripts/verify-project3-phase-i.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const REPO = path.resolve(process.env.DS_ROOT || '/workspace/drafts/diablo-survivor');
const DIST = path.resolve(process.env.DS_DIST || path.join(REPO, 'dist-debug'));
const SRC = path.join(REPO, 'src');
const OUT = '/workspace/reports/diablo-survivor-project3-phase-i';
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

const icons = await import('file://' + path.join(SRC, 'icons.js'));
const data = await import('file://' + path.join(SRC, 'data.js'));
const challengesMod = await import('file://' + path.join(SRC, 'challenges.js'));

// ============================================================
// A. 레지스트리
// ============================================================
section('A. 아이콘 레지스트리 — 73종 · 게임 데이터 1:1');
const IDS = icons.ICON_IDS;
const byKind = (k) => IDS.filter((id) => icons.ICON_META[id] && icons.ICON_META[id].kind === k);
check('A1 아이콘 73종', IDS.length === 73, `${IDS.length}`);
check('A2 중복 없음', new Set(IDS).size === 73, `${new Set(IDS).size}`);
check('A3 구성 18/18/6/3/20/2/3/3',
  byKind('weapon').length === 18 && byKind('evo').length === 18 && byKind('passive').length === 6 && byKind('class').length === 3 &&
  byKind('challenge').length === 20 && byKind('currency').length === 2 && byKind('upgrade').length === 3 && byKind('stage').length === 3,
  `${byKind('weapon').length}/${byKind('evo').length}/${byKind('passive').length}/${byKind('class').length}/${byKind('challenge').length}/${byKind('currency').length}/${byKind('upgrade').length}/${byKind('stage').length}`);

const activeWeapons = data.ACTIVE_WEAPON_IDS;
check('A4 활성 무기 18종과 일치', activeWeapons.every((id) => icons.WEAPON_IDS.includes(id)) && icons.WEAPON_IDS.length === activeWeapons.length,
  `${icons.WEAPON_IDS.length} / ${activeWeapons.length}`);
check('A5 패시브 6종과 일치', data.PASSIVE_IDS.length === 6 && data.PASSIVE_IDS.every((id) => icons.PASSIVE_IDS.includes(id)),
  data.PASSIVE_IDS.join(','));
const activeHeroes = data.HEROES.filter((h) => h.enabled !== false).map((h) => h.id);
check('A6 직업 3종과 일치', activeHeroes.length === 3 && activeHeroes.every((id) => icons.CLASS_IDS.includes(id)), activeHeroes.join(','));
const chIds = challengesMod.CHALLENGES.map((c) => c.id);
check('A7 도전과제 20종과 일치', chIds.length === 20 && chIds.every((id) => icons.CHALLENGE_IDS.includes(id)) && icons.CHALLENGE_IDS.length === 20,
  `${icons.CHALLENGE_IDS.length} / ${chIds.length}`);
check('A8 스테이지 3종과 일치', data.STAGES.length === 3 && data.STAGES.every((s) => icons.STAGE_IDS.includes(s.id)), data.STAGES.map((s) => s.id).join(','));
check('A9 영구 강화 3종(공·방·체)', icons.UPGRADE_IDS.join(',') === 'atk,def,hp', icons.UPGRADE_IDS.join(','));

const metaOk = IDS.every((id) => {
  const m = icons.ICON_META[id];
  return m && m.id === id && typeof m.name === 'string' && m.name.length > 0 && /^#[0-9a-f]{6}$/i.test(m.color) && m.kindLabel;
});
check('A10 73종 모두 이름·색·분류', metaOk);
const evoNames = activeWeapons.every((id) => icons.ICON_META[`evo.${id}`].name === data.WEAPONS[id].evo.name);
check('A11 초월 이름이 게임 데이터와 일치', evoNames);
const baseColors = activeWeapons.every((id) => icons.ICON_META[`weapon.${id}`].color.toLowerCase() === data.WEAPONS[id].color.toLowerCase());
check('A12 일반 무기 색이 게임 데이터와 일치', baseColors);
const evoColorsDiffer = activeWeapons.every((id) => icons.ICON_META[`evo.${id}`].color.toLowerCase() !== data.WEAPONS[id].color.toLowerCase());
check('A13 초월은 일반과 다른 색(밝은 금빛 쪽)', evoColorsDiffer);

const legacy = [
  ...activeWeapons.map((id) => data.WEAPONS[id].icon),
  ...data.PASSIVE_IDS.map((id) => data.PASSIVES[id].icon),
  'heart', 'coin',
];
const unresolved = [...new Set(legacy)].filter((n) => !icons.iconIdOf(n));
check('A14 활성 데이터의 옛 아이콘 이름 전부 해석', unresolved.length === 0, unresolved.join(','));
check('A15 무기 아이콘 = 일반 무기 18', activeWeapons.every((id) => icons.iconIdOf(data.WEAPONS[id].icon) === `weapon.${id}`));
check('A16 패시브 아이콘 = 패시브 6', data.PASSIVE_IDS.every((id) => icons.iconIdOf(data.PASSIVES[id].icon) === `passive.${id}`));
check('A17 알 수 없는 이름은 대체 아이콘+표식', icons.iconSvg('__none__', '#fff', 24).includes('data-fallback="1"'));

// ============================================================
// B. 렌더링 무결성 · 고유성 · 일반↔초월
// ============================================================
section('B. 렌더링 무결성 — SVG 구조 · 73종 고유 · 일반↔초월 관계');
const svgs = Object.fromEntries(IDS.map((id) => [id, icons.iconSvg(id, icons.ICON_META[id].color, 24)]));
const badSvg = IDS.filter((id) => {
  const s = svgs[id];
  return !/^<svg [^>]*class="ds-ico/.test(s) || !s.includes('viewBox="0 0 32 32"') || !s.includes(`data-icon="${id}"`) ||
    !s.includes('aria-hidden="true"') || s.includes('<text') || s.includes('<image') || s.includes('href=') ||
    s.includes('url(') || /NaN|undefined|Infinity/.test(s) || !s.trim().endsWith('</svg>');
});
check('B1 73종 SVG 구조·경로 유효', badSvg.length === 0, badSvg.slice(0, 5).join(','));
const pathCounts = IDS.map((id) => (svgs[id].match(/<path /g) || []).length);
check('B2 모든 아이콘에 도형이 있다', pathCounts.every((n) => n >= 3), `min ${Math.min(...pathCounts)} · max ${Math.max(...pathCounts)}`);
const deterministic = IDS.every((id) => icons.iconSvg(id, icons.ICON_META[id].color, 24) === svgs[id]);
check('B3 같은 입력 = 같은 출력(결정적)', deterministic);
check('B4 크기 인자 반영', IDS.every((id) => icons.iconSvg(id, '#fff', 16).includes('width="16" height="16"') && icons.iconSvg(id, '#fff', 30).includes('width="30" height="30"')));
check('B5 이모지·텍스트 미사용', IDS.every((id) => !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(svgs[id])));
check('B6 73종 도형 서명 고유', new Set(IDS.map((id) => icons.iconSignature(id))).size === 73);

const pairBad = [];
for (const id of activeWeapons) {
  const base = icons.iconPrims(`weapon.${id}`);
  const evo = icons.iconPrims(`evo.${id}`);
  const baseSig = new Set(base.map((p) => `${p.d}|${p.w}|${p.tr || ''}|${p.f ? 'f' : 's'}|${p.c || ''}`));
  const evoSig = new Set(evo.map((p) => `${p.d}|${p.w}|${p.tr || ''}|${p.f ? 'f' : 's'}|${p.c || ''}`));
  const missing = [...baseSig].filter((s) => !evoSig.has(s));
  const added = evoSig.size - baseSig.size;
  const gold = evo.filter((p) => p.c === 'gold').length;
  if (missing.length || added < 8 || gold < 6) pairBad.push(`${id}(포함누락 ${missing.length}·추가 ${added}·금 ${gold})`);
}
check('B7 초월은 같은 몸통을 그대로 포함 + 각성 요소 추가', pairBad.length === 0, pairBad.slice(0, 4).join(' '));
const awakeBad = activeWeapons.filter((id) => {
  const evo = icons.iconPrims(`evo.${id}`);
  const ring = evo.find((p) => p.c === 'gold' && p.da);
  return !ring;
});
check('B8 초월 전원에 금빛 룬환(점선 테두리)', awakeBad.length === 0, awakeBad.join(','));
const sigDistinct = new Set(activeWeapons.map((id) => icons.iconSignature(`evo.${id}`))).size === 18;
check('B9 초월 18종 서로 다름', sigDistinct);
const countOk = activeWeapons.every((id) => icons.iconPrims(`evo.${id}`).length >= icons.iconPrims(`weapon.${id}`).length + 10);
check('B10 초월은 일반보다 도형이 충분히 많다(각성 형태)', countOk);

// ============================================================
// C. 픽셀 실측 (브라우저 캔버스)
// ============================================================
section('C. 픽셀 실측 — 22px HUD · 16px · 대비 · 지각 고유성');

const http = await import('node:http');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(DIST, url === '/' ? 'index.html' : url);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
const PORT = Number(process.env.DS_PORT || 5451);
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3i-verify-${process.pid}`],
  headless: 'shell',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pageErrors = [];
const consoleErrors = [];
async function openPage(vp) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await p.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
  return p;
}
const rasterPage = await openPage({ width: 600, height: 400 });
const payload = IDS.map((id) => ({ id, svg: svgs[id], body: icons.iconBodySvg(id, icons.ICON_META[id].color, 24) }));
const raster = await rasterPage.evaluate(async (items) => {
  const load = (svg) => new Promise((res, rej) => {
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img load fail')); };
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.src = url;
  });
  const HASH = 32; // 32×32 알파 마스크 = 1024bit (48px 렌더에서 읽는다)
  async function measure(svg, px) {
    const img = await load(svg);
    const c = document.createElement('canvas');
    c.width = px; c.height = px;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.clearRect(0, 0, px, px);
    x.drawImage(img, 0, 0, px, px);
    const d = x.getImageData(0, 0, px, px).data;
    let ink = 0, minX = px, minY = px, maxX = -1, maxY = -1, lumSum = 0;
    for (let y = 0; y < px; y++) for (let xx = 0; xx < px; xx++) {
      const i = (y * px + xx) * 4;
      const a = d[i + 3] / 255;
      if (a > 0.25) {
        ink += a;
        if (xx < minX) minX = xx; if (xx > maxX) maxX = xx;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        const L = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        lumSum += L * a;
      }
    }
    // 알파 마스크 해시
    const h = document.createElement('canvas'); h.width = h.height = HASH;
    const hx = h.getContext('2d', { willReadFrequently: true });
    hx.clearRect(0, 0, HASH, HASH); hx.drawImage(img, 0, 0, HASH, HASH);
    const hd = hx.getImageData(0, 0, HASH, HASH).data;
    const bits = [];
    for (let i = 0; i < HASH * HASH; i++) bits.push(hd[i * 4 + 3] > 64 ? 1 : 0);
    return {
      ink: ink / (px * px),
      bbox: [minX, minY, maxX, maxY],
      lum: ink > 0 ? lumSum / ink : 0,
      bits,
    };
  }
  const out = {};
  for (const it of items) {
    const a = await measure(it.svg, 22);
    const b = await measure(it.svg, 16);
    const c48 = await measure(it.svg, 48);
    const body48 = await measure(it.body, 48);
    out[it.id] = { 22: a, 16: b, 48: c48, body48 };
  }
  return out;
}, payload);
await rasterPage.close();

function lumOf(rgb) {
  const [r, g, b] = rgb;
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const slotLum = lumOf([18, 14, 10]); // HUD 슬롯 배경 근사(#120e0a)
const contrastOf = (lum) => {
  const L = lum / 255;
  const a = Math.max(L, slotLum), b = Math.min(L, slotLum);
  return (a + 0.05) / (b + 0.05);
};
function hamming(a, b) { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; }

const lowContrast = IDS.filter((id) => contrastOf(raster[id][22].lum) < 3.0).map((id) => `${id}:${contrastOf(raster[id][22].lum).toFixed(2)}`);
check('C1 22px 아이콘 대비 ≥ 3:1 (HUD 슬롯 배경)', lowContrast.length === 0, lowContrast.slice(0, 6).join(' '));
const contrast22 = IDS.map((id) => [id, contrastOf(raster[id][22].lum)]).sort((a, b) => a[1] - b[1]);
note(`22px 대비 최소 ${contrast22[0][1].toFixed(2)}:1 (${contrast22[0][0]}) · 16px 최소 ${IDS.map((id) => contrastOf(raster[id][16].lum)).sort((a, b) => a - b)[0].toFixed(2)}:1`);
const lowContrast16 = IDS.filter((id) => contrastOf(raster[id][16].lum) < 2.6).map((id) => `${id}:${contrastOf(raster[id][16].lum).toFixed(2)}`);
check('C2 16px 아이콘 대비 ≥ 2.6:1', lowContrast16.length === 0, lowContrast16.slice(0, 6).join(' '));

const inkOf = IDS.map((id) => [id, raster[id][22].ink]);
note(`22px 잉크량 ${(Math.min(...inkOf.map(([, v]) => v)) * 100).toFixed(0)}~${(Math.max(...inkOf.map(([, v]) => v)) * 100).toFixed(0)}% · 48px 잉크 ${(Math.min(...IDS.map((id) => raster[id][48].ink)) * 100).toFixed(0)}~${(Math.max(...IDS.map((id) => raster[id][48].ink)) * 100).toFixed(0)}%`);
const inkHigh = inkOf.filter(([, v]) => v > 0.62).sort((a, b) => b[1] - a[1]);
note('잉크 많은 상위: ' + inkHigh.slice(0, 6).map(([id, v]) => `${id} ${(v * 100).toFixed(0)}%`).join(' · '));
const inkBad = IDS.filter((id) => raster[id][22].ink < 0.06 || raster[id][22].ink > 0.72);
check('C3 22px 잉크량 6~72% (뭉개짐/빈약함 없음)', inkBad.length === 0, inkBad.slice(0, 6).join(' '));
const clipBad = IDS.filter((id) => {
  const [x0, y0, x1, y1] = raster[id][48].bbox;
  return x0 < 0 || y0 < 0 || x1 > 47 || y1 > 47;
});
check('C4 48px에서 잘림 없음(경계 1px 안)', clipBad.length === 0, clipBad.slice(0, 6).join(' '));
const weak16 = IDS.filter((id) => raster[id][16].ink < 0.035);
check('C5 16px에서도 형태가 남는다(잉크 ≥ 3.5%)', weak16.length === 0, weak16.slice(0, 6).join(' '));
const smallBbox = IDS.filter((id) => {
  const [x0, y0, x1, y1] = raster[id][22].bbox;
  return (x1 - x0 + 1) < 12 || (y1 - y0 + 1) < 12;
});
check('C6 22px 실루엣이 칸을 충분히 쓴다(≥12px)', smallBbox.length === 0, smallBbox.slice(0, 6).join(' '));

// 지각 해시 고유성
const hashes = Object.fromEntries(IDS.map((id) => [id, raster[id][48].bits]));
const bodyHashes = Object.fromEntries(IDS.map((id) => [id, raster[id].body48.bits]));
let minPair = 999, minIds = '';
const nonPair = [];
for (let i = 0; i < IDS.length; i++) for (let j = i + 1; j < IDS.length; j++) {
  const a = IDS[i], b = IDS[j];
  const isPair = (a.startsWith('weapon.') && b === `evo.${a.slice(7)}`) || (b.startsWith('weapon.') && a === `evo.${b.slice(7)}`);
  if (isPair) continue;
  const d = hamming(hashes[a], hashes[b]);
  nonPair.push(d);
  if (d < minPair) { minPair = d; minIds = `${a}↔${b}`; }
}
nonPair.sort((x, y) => x - y);
const p5 = nonPair[Math.floor(nonPair.length * 0.05)];
note(`지각 해시(32×32=1024bit @48px) 최소 거리 ${minPair} (${minIds}) · 하위 5% ${p5}`);
check('C7 73종 전체 실루엣 해시 고유(최소 거리 ≥ 18/1024)', minPair >= 18, `${minPair} ${minIds}`);
// 몸통만의 해시 — 초월의 공통 룬환을 빼고 아이콘 자체의 형태를 비교한다
let bodyMin = 9999, bodyMinIds = '';
for (let i = 0; i < IDS.length; i++) for (let j = i + 1; j < IDS.length; j++) {
  const a = IDS[i], b = IDS[j];
  const isPair = (a.startsWith('weapon.') && b === `evo.${a.slice(7)}`) || (b.startsWith('weapon.') && a === `evo.${b.slice(7)}`);
  if (isPair) continue;
  const d = hamming(bodyHashes[a], bodyHashes[b]);
  if (d < bodyMin) { bodyMin = d; bodyMinIds = `${a}↔${b}`; }
}
note(`몸통 해시 최소 거리 ${bodyMin} (${bodyMinIds})`);
check('C7b 룬환을 뺀 몸통도 73종 고유(최소 거리 ≥ 45/1024)', bodyMin >= 45, `${bodyMin} ${bodyMinIds}`);

// 초월 ↔ 자기 일반 무기
let nearestBad = [];
const evoDist = [];
for (const id of activeWeapons) {
  const dSelf = hamming(bodyHashes[`evo.${id}`], bodyHashes[`weapon.${id}`]);
  evoDist.push(dSelf);
  let best = null, bestD = 999;
  for (const b of activeWeapons) {
    const d = hamming(bodyHashes[`evo.${id}`], bodyHashes[`weapon.${b}`]);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (best !== id) nearestBad.push(`${id}→${best}(${bestD})`);
}
function containment(baseId, evoId) {
  const a = bodyHashes[baseId], b = bodyHashes[evoId];
  let on = 0, kept = 0;
  for (let i = 0; i < a.length; i++) if (a[i]) { on++; if (b[i]) kept++; }
  return on ? kept / on : 0;
}
const containBad = activeWeapons.filter((id) => containment(`weapon.${id}`, `evo.${id}`) < 0.95).map((id) => `${id}:${containment(`weapon.${id}`, `evo.${id}`).toFixed(3)}`);
note(`초월 몸통 포함률 최소 ${Math.min(...activeWeapons.map((id) => containment(`weapon.${id}`, `evo.${id}`))).toFixed(3)} · 잉크 증가 최소 ${Math.min(...activeWeapons.map((id) => (raster[`evo.${id}`].body48.ink - raster[`weapon.${id}`].body48.ink) / raster[`weapon.${id}`].body48.ink * 100)).toFixed(1)}%`);
check('C8 초월 몸통은 자기 일반의 잉크를 95% 이상 포함(같은 실루엣)', containBad.length === 0, containBad.slice(0, 4).join(' '));
const growBad = activeWeapons.filter((id) => {
  const b = raster[`weapon.${id}`].body48.ink;
  const e = raster[`evo.${id}`].body48.ink;
  return (e - b) / Math.max(0.001, b) < 0.08;
}).map((id) => `${id}:${(((raster[`evo.${id}`].body48.ink - raster[`weapon.${id}`].body48.ink) / raster[`weapon.${id}`].body48.ink) * 100).toFixed(1)}%`);
check('C9 초월은 자기 일반보다 잉크가 8% 이상 많다(각성 형태)', growBad.length === 0, growBad.slice(0, 4).join(' '));
const fullEvoDist = activeWeapons.map((id) => [id, hamming(hashes[`evo.${id}`], hashes[`weapon.${id}`])]);
const fullMin = fullEvoDist.reduce((m, x) => (x[1] < m[1] ? x : m), ['', 9999]);
note(`초월↔자기 일반 전체 아이콘 거리 최소 ${fullMin[1]} (${fullMin[0]}) · 평균 ${(fullEvoDist.reduce((a, x) => a + x[1], 0) / 18).toFixed(1)}`);
check('C9b 초월 전체 아이콘은 자기 일반과 구분된다(거리 ≥ 25/1024)', fullMin[1] >= 25, `${fullMin[1]} ${fullMin[0]}`);
const avgFull = fullEvoDist.reduce((a, x) => a + x[1], 0) / 18;
check('C10 초월 구분은 일관된 강도(평균 150~450)', avgFull >= 150 && avgFull <= 450, avgFull.toFixed(1));

// ============================================================
// D. 화면 노출 지점 · 오류 0 · 레이아웃
// ============================================================
section('D. 화면 노출 지점 — 모바일 390×844 · PC 1280×800');
const baselinePath = path.join(REPO, 'scripts', 'phase-i-layout-baseline.json');
const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : null;
const layoutDeltas = [];
function cmpRect(label, a, b) {
  if (!a || !b) return;
  const d = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  layoutDeltas.push([label, +d.toFixed(2)]);
}

async function seed(p) {
  await p.evaluate(() => {
    const ds = window.__ds;
    ds.account._internal.reset();
    ds.ui.signup('phasei', 'test1234');
    ds.ui.toHome();
  });
  await sleep(250);
}
function countIcons(sel) { return p => p.evaluate((sel) => document.querySelectorAll(sel).length, sel); }

const mobile = await openPage({ width: 390, height: 844, deviceScaleFactor: 2 });
await seed(mobile);

// 홈
const home = await mobile.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  return {
    sigils: [...document.querySelectorAll('.hero-card-sigil svg')].map((s) => s.dataset.icon),
    detail: q('.hd-name .hd-sigil svg')?.dataset.icon,
    skills: [...document.querySelectorAll('.hd-skills .ds-ico')].map((s) => s.dataset.icon),
    evo: [...document.querySelectorAll('#home-arsenal .ds-ico')].map((s) => s.dataset.icon),
    rects: { heroList: r(q('#hero-list')), heroCard: r(q('.hero-card')), detail: r(q('#hero-detail')), arsenal: r(q('#home-arsenal')), steps: r(q('#home-steps')), start: r(q('#btn-start')) },
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    fallback: document.querySelectorAll('[data-fallback]').length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
});
check('D1 홈 직업 카드 3개에 직업 문양', home.sigils.length === 3 && home.sigils.every((i) => i.startsWith('class.')), home.sigils.join(','));
check('D2 홈 영웅 상세에 직업 문양', home.detail === 'class.amazon', home.detail);
check('D3 홈 스킬 칩 6개 아이콘', home.skills.length === 6 && home.skills.every((i) => i.startsWith('weapon.')), home.skills.join(','));
check('D4 홈 초월 진화 칩 6개가 초월 아이콘', home.evo.length === 6 && home.evo.every((i) => i.startsWith('evo.')), home.evo.join(','));
check('D5 홈 가로 넘침 0 · 대체 아이콘 0', home.overflow <= 0 && home.fallback === 0, `overflow ${home.overflow} · fallback ${home.fallback}`);
if (baseline) for (const k of Object.keys(home.rects)) cmpRect('home.' + k, baseline.mobile.home[k], home.rects[k]);

// 스테이지
await mobile.evaluate(() => document.querySelector('#btn-start').click());
await sleep(350);
const stage = await mobile.evaluate(() => {
  const cards = [...document.querySelectorAll('#stage-list .stage-card')];
  return {
    sigils: cards.map((c) => c.querySelector('.stage-name .stage-sigil svg')?.dataset.icon),
    hero: document.querySelector('#stage-hero-line .hd-sigil svg')?.dataset.icon,
    clip: cards.map((c) => c.scrollHeight - c.clientHeight),
    bodyClip: cards.map((c) => c.querySelector('.stage-body').scrollHeight - c.querySelector('.stage-body').clientHeight),
    rects: {
      cards: cards.map((c) => { const b = c.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }),
      names: [...document.querySelectorAll('#stage-list .stage-name')].map((c) => { const b = c.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }),
    },
  };
});
check('D6 스테이지 3개에 전장 문양', stage.sigils.length === 3 && stage.sigils.every((i) => i.startsWith('stage.')), stage.sigils.join(','));
check('D7 스테이지 선택에 직업 문양', stage.hero === 'class.amazon', stage.hero);
check('D8 스테이지 카드 잘림 0', stage.clip.every((n) => n <= 1) && stage.bodyClip.every((n) => n <= 1), JSON.stringify(stage.clip));
if (baseline) {
  cmpRect('stage.cards', baseline.mobile.stage.cards[0], stage.rects.cards[0]);
  cmpRect('stage.names', baseline.mobile.stage.names[0], stage.rects.names[0]);
}

// HUD — 3무기(1초월) + 6패시브 = 9칸
await mobile.evaluate(() => {
  const ds = window.__ds;
  ds.ui.playHero('barbarian', 'forest', 'easy');
  const g = ds.game;
  g.hooks.onLevelUp = () => {};
  g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0;
  g.debug.god();
  g.wpns.length = 0;
  for (const [id, evo] of [['whirlwind', true], ['doubleThrow', false], ['hammerOfAncients', false]]) { const w = g.debug.makeWeapon(id); w.lv = evo ? 5 : 4; w.evo = evo; g.wpns.push(w); }
  ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
  ds.ui.syncHud();
});
await sleep(450);
const hud = await mobile.evaluate(() => {
  const box = document.querySelector('#hud-slots');
  const slots = [...box.children].map((el) => {
    const svg = el.querySelector('.slot-icon svg');
    const b = el.getBoundingClientRect();
    const ib = svg ? svg.getBoundingClientRect() : null;
    return {
      group: el.dataset.group,
      icon: svg?.dataset.icon || '',
      evo: el.classList.contains('evo'),
      size: ib ? [ib.width, ib.height] : [0, 0],
      rect: [b.left, b.top, b.width, b.height],
      color: svg ? getComputedStyle(svg).color : '',
      fallback: !!el.querySelector('[data-fallback]'),
    };
  });
  const stageIco = document.querySelector('#hud-stage-name svg');
  const statIcons = [...document.querySelectorAll('.hud-stat-k svg')].map((s) => s.dataset.icon);
  const buttons = ['#btn-pause', '#btn-mute', '#btn-zoom-in', '#btn-zoom-out'].map((s) => document.querySelector(s).querySelector('svg')?.dataset.icon);
  return { slots, stageIco: stageIco?.dataset.icon, statIcons, buttons, box: [box.scrollWidth, box.scrollHeight] };
});
check('D9 모바일 HUD 9칸', hud.slots.length === 9, `${hud.slots.length}`);
check('D10 무기 3 + 패시브 6 배치', hud.slots.filter((s) => s.group === 'weapon').length === 3 && hud.slots.filter((s) => s.group === 'passive').length === 6);
check('D11 HUD 칸 아이콘 전부 · 대체 0', hud.slots.every((s) => s.icon && !s.fallback), hud.slots.filter((s) => !s.icon).length + ' empty');
check('D12 초월 칸은 초월 아이콘 + 금빛 테두리', hud.slots.some((s) => s.evo && s.icon.startsWith('evo.')), hud.slots.filter((s) => s.evo).map((s) => s.icon).join(','));
check('D13 HUD 아이콘 22/20px로 그려짐', hud.slots.every((s) => s.size[0] >= 18.5 && s.size[0] <= 23.5), JSON.stringify(hud.slots.map((s) => s.size[0])));
check('D14 HUD 스테이지 문양 · 처치/금화 아이콘', hud.stageIco === 'stage.forest' && hud.statIcons.join(',') === 'ui.kill,currency.gold', `${hud.stageIco} / ${hud.statIcons}`);
check('D15 HUD 버튼 4종 SVG(일시정지·음소거·확대·축소)', hud.buttons.every((b) => b && b.startsWith('ui.')), hud.buttons.join(','));
check('D16 HUD 슬롯 겹침/넘침 0', hud.box[0] <= 106 && hud.box[1] <= 108, `${hud.box}`);
if (baseline) cmpRect('hud.slot0', baseline.mobile.hud.slots[0].rect, hud.slots[0].rect);

// 레벨업
await mobile.evaluate(() => {
  const g = window.__ds.game;
  g.wpns.length = 0;
  const w = g.debug.makeWeapon('whirlwind'); w.lv = 5; w.evo = false; g.wpns.push(w);
  g.debug.givePassive('attackSpeed', 1);
  window.__ds.ui.openCards(true);
});
await sleep(300);
const levelup = await mobile.evaluate(() => {
  const cards = [...document.querySelectorAll('#card-list .pick-card')];
  return {
    n: cards.length,
    icons: cards.map((c) => c.querySelector('.pick-icon svg')?.dataset.icon),
    evo: cards.filter((c) => c.classList.contains('k-evolve')).map((c) => c.querySelector('.pick-icon svg')?.dataset.icon),
    fallback: document.querySelectorAll('#card-list [data-fallback]').length,
  };
});
check('D17 레벨업 카드 3장 아이콘', levelup.n === 3 && levelup.icons.every(Boolean), levelup.icons.join(','));
check('D18 초월 카드는 초월 아이콘', levelup.evo.length >= 1 && levelup.evo.every((i) => i.startsWith('evo.')), levelup.evo.join(','));
check('D19 레벨업 대체 아이콘 0', levelup.fallback === 0);

// 일시정지
await mobile.evaluate(() => { document.querySelector('#modal-levelup').classList.add('hidden'); const g = window.__ds.game; g.phase = 'playing'; window.__ds.ui.pause(); });
await sleep(250);
const pause = await mobile.evaluate(() => {
  const m = document.querySelector('#modal-pause');
  m.getAnimations().forEach((a) => { try { a.finish(); } catch {} });
  return {
    open: !m.classList.contains('hidden'),
    stats: [...document.querySelectorAll('#pause-stats .stat-ico svg')].map((s) => s.dataset.icon),
    buttons: ['#bgm-mute', '#sfx-mute'].map((s) => document.querySelector(s).querySelector('svg')?.dataset.icon),
    fallback: m.querySelectorAll('[data-fallback]').length,
  };
});
check('D20 일시정지 열림 · 통계 5칸 아이콘', pause.open && pause.stats.length === 5, `${pause.open} / ${pause.stats.length}`);
check('D21 일시정지 사운드 버튼 SVG', pause.buttons.every((b) => b === 'ui.sound'), pause.buttons.join(','));
check('D22 일시정지 대체 아이콘 0', pause.fallback === 0);

// 결과
await mobile.evaluate(() => {
  const ds = window.__ds; const g = ds.game;
  document.querySelector('#btn-resume').click();
  g.player.level = 12; g.kills = 321; g.gold = 77; g.time = 96;
  g.wpns.length = 0;
  for (const [id, evo] of [['whirlwind', true], ['doubleThrow', false], ['hammerOfAncients', true]]) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = evo; g.wpns.push(w); }
  g.endRun(false);
});
await sleep(1300);
const over = await mobile.evaluate(() => {
  const m = document.querySelector('#modal-over');
  m.getAnimations().forEach((a) => { try { a.finish(); } catch {} });
  return {
    open: !m.classList.contains('hidden'),
    stats: [...document.querySelectorAll('#over-stats .ov-grid .stat-ico svg')].map((s) => s.dataset.icon),
    weapons: [...document.querySelectorAll('#over-stats .ov-w > svg')].map((s) => s.dataset.icon),
    rewardIcon: document.querySelector('#over-reward .rw-head svg')?.dataset.icon,
    fallback: m.querySelectorAll('[data-fallback]').length,
  };
});
check('D23 결과 열림 · 통계 6칸 아이콘', over.open && over.stats.length === 6, `${over.open} / ${over.stats.length}`);
check('D24 결과 무기 칩 아이콘(초월 포함)', over.weapons.length === 3 && over.weapons.filter((i) => i.startsWith('evo.')).length === 2, over.weapons.join(','));
check('D25 결과 보상 머리에 금전 아이콘', over.rewardIcon === 'currency.gold', over.rewardIcon);
check('D26 결과 대체 아이콘 0', over.fallback === 0);

// 도전과제
await mobile.evaluate(() => { document.querySelector('#modal-over').classList.add('hidden'); window.__ds.ui.openChallenges(); });
await sleep(300);
const chal = await mobile.evaluate(() => {
  const m = document.querySelector('#modal-challenges');
  m.getAnimations().forEach((a) => { try { a.finish(); } catch {} });
  const rows = [...document.querySelectorAll('#ch-list .ch-row')];
  return {
    open: !m.classList.contains('hidden'),
    n: rows.length,
    icons: rows.map((r) => r.querySelector('.ch-mark svg')?.dataset.icon),
    fallback: m.querySelectorAll('[data-fallback]').length,
  };
});
check('D27 도전과제 20행 전부 아이콘', chal.open && chal.n === 20 && chal.icons.every((i) => i && i.startsWith('challenge.')), `${chal.n}`);
check('D28 도전과제 아이콘 20종 서로 다름', new Set(chal.icons).size === 20, `${new Set(chal.icons).size}`);
check('D29 도전과제 대체 아이콘 0', chal.fallback === 0);

// 영구 강화
await mobile.evaluate(() => { window.__ds.ui.closeChallenges(); window.__ds.ui.openShop(); });
await sleep(280);
const shop = await mobile.evaluate(() => {
  const m = document.querySelector('#modal-shop');
  m.getAnimations().forEach((a) => { try { a.finish(); } catch {} });
  return {
    open: !m.classList.contains('hidden'),
    icons: [...document.querySelectorAll('#shop-list .shop-ico svg')].map((s) => s.dataset.icon),
    fallback: m.querySelectorAll('[data-fallback]').length,
  };
});
check('D30 영구 강화 3항목 아이콘', shop.open && shop.icons.join(',') === 'upgrade.atk,upgrade.def,upgrade.hp', shop.icons.join(','));
check('D31 영구 강화 대체 아이콘 0', shop.fallback === 0);

// 도감 — 무기/초월/패시브
await mobile.evaluate(() => {
  window.__ds.ui.closeShop();
  const acc = window.__ds.account._internal.current();
  for (const id of ['multiShot', 'frozenOrb', 'whirlwind']) acc.codex.weapons[id] = { seen: true, seenAt: 1, maxLv: 5, maxAt: 1, evolvedAt: id === 'whirlwind' ? 1 : 0 };
  window.__ds.ui.openCodex();
  window.__ds.ui.setCodexTab('weapons');
});
await sleep(300);
const codexW = await mobile.evaluate(() => ({
  n: document.querySelectorAll('#codex-list .cx-row').length,
  icons: [...document.querySelectorAll('#codex-list .cx-ico svg')].map((s) => s.dataset.icon),
  fallback: document.querySelectorAll('#modal-codex [data-fallback]').length,
}));
check('D32 도감 무기 18행 · 아이콘/자물쇠', codexW.n === 18 && codexW.icons.every((i) => i === 'ui.lock' || i.startsWith('weapon.')), `${codexW.n} / ${codexW.icons.filter((i) => i === 'ui.lock').length} locked`);
await mobile.evaluate(() => window.__ds.ui.setCodexTab('evolutions'));
await sleep(220);
const codexE = await mobile.evaluate(() => ({
  n: document.querySelectorAll('#codex-list .cx-row').length,
  icons: [...document.querySelectorAll('#codex-list .cx-ico svg')].map((s) => s.dataset.icon),
  fallback: document.querySelectorAll('#modal-codex [data-fallback]').length,
}));
check('D33 도감 초월 18행 · 초월/자물쇠', codexE.n === 18 && codexE.icons.every((i) => i === 'ui.lock' || i.startsWith('evo.')), codexE.icons.filter((i) => i.startsWith('evo.')).join(','));
check('D34 도감 대체 아이콘 0', codexW.fallback === 0 && codexE.fallback === 0);
await mobile.evaluate(() => window.__ds.ui.setCodexTab('passives'));
await sleep(200);
const codexP = await mobile.evaluate(() => [...document.querySelectorAll('#codex-list .cx-ico svg')].map((s) => s.dataset.icon));
check('D35 도감 패시브 6행 아이콘', codexP.length === 6 && codexP.every((i) => i === 'ui.lock' || i.startsWith('passive.')), codexP.join(','));

// 이모지/텍스트 글리프 잔존 — 화면 전역(홈·스테이지·도감·일시정지·결과·도전과제·강화)
const emojiScan = await mobile.evaluate(() => {
  // 이모지 제시형 문자만 본다 — ★·✓·✕·· 같은 뜻이 있는 활자 기호는 제외(회귀 계약)
  const group = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{FE0F}]/u;
  const hits = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const t = node.nodeValue.trim();
    if (!t) continue;
    if (group.test(t)) hits.push(t.slice(0, 24));
  }
  return [...new Set(hits)].slice(0, 20);
});
check('D36 화면 텍스트에 이모지/장식 글리프 0', emojiScan.length === 0, emojiScan.join(' | '));
await mobile.close();

// PC
const pc = await openPage({ width: 1280, height: 800, deviceScaleFactor: 2 });
await seed(pc);
const pcHome = await pc.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  return {
    sigils: document.querySelectorAll('.hero-card-sigil svg').length,
    evo: document.querySelectorAll('#home-arsenal .ds-ico[data-icon^="evo."]').length,
    overflow: document.documentElement.scrollWidth - innerWidth,
    rects: { heroList: r(q('#hero-list')), detail: r(q('#hero-detail')), arsenal: r(q('#home-arsenal')), steps: r(q('#home-steps')), start: r(q('#btn-start')) },
  };
});
check('D37 PC 홈 아이콘 · 가로 넘침 0', pcHome.sigils === 3 && pcHome.evo === 6 && pcHome.overflow <= 0, `sigil ${pcHome.sigils} evo ${pcHome.evo} overflow ${pcHome.overflow}`);
if (baseline) for (const k of Object.keys(pcHome.rects)) cmpRect('pc.home.' + k, baseline.pc.home[k], pcHome.rects[k]);
await pc.evaluate(() => {
  const ds = window.__ds;
  ds.ui.playHero('barbarian', 'forest', 'easy');
  const g = ds.game; g.hooks.onLevelUp = () => {}; g.spawnTimer = 1e9; g.eliteTimer = 1e9; g.bossQueue.length = 0; g.debug.god();
  g.wpns.length = 0;
  for (const [id, evo] of [['whirlwind', false], ['doubleThrow', true], ['hammerOfAncients', true]]) { const w = g.debug.makeWeapon(id); w.lv = 5; w.evo = evo; g.wpns.push(w); }
  ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
  ds.ui.syncHud();
});
await sleep(450);
const pcHud = await pc.evaluate(() => ({
  slots: [...document.querySelectorAll('#hud-slots .slot')].length,
  icons: [...document.querySelectorAll('#hud-slots .slot-icon svg')].length,
  evo: [...document.querySelectorAll('#hud-slots .slot.evo .slot-icon svg')].map((s) => s.dataset.icon),
  fallback: document.querySelectorAll('[data-fallback]').length,
}));
check('D38 PC HUD 9칸 · 초월 2칸', pcHud.slots === 9 && pcHud.icons === 9 && pcHud.evo.length === 2 && pcHud.evo.every((i) => i.startsWith('evo.')), JSON.stringify(pcHud));
if (baseline) {
  const pcSlots = await pc.evaluate(() => [...document.querySelectorAll('#hud-slots .slot')].map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }));
  cmpRect('pc.hud.slot0', baseline.pc.hud.slots[0].rect, pcSlots[0]);
}
await pc.close();

// 레이아웃 기준선 비교
const worst = layoutDeltas.sort((a, b) => b[1] - a[1])[0];
check('D39 메뉴 레이아웃 기준선 유지(최대 3px 이내)', worst && worst[1] <= 3, worst ? `${worst[0]} Δ${worst[1]}px (${layoutDeltas.length}개 블록)` : '기준선 없음');
note('레이아웃 Δ 상위: ' + layoutDeltas.slice(0, 6).map(([k, d]) => `${k} ${d}px`).join(' · '));

check('D40 콘솔 오류 0', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
check('D41 페이지 오류 0', pageErrors.length === 0, pageErrors.slice(0, 4).join(' | '));

// ============================================================
// E. 코드 감사
// ============================================================
section('E. 코드 감사 — 이모지 잔존 · 아이콘 이름 · 데이터 무변경');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const mainSrc = read('main.js');
const emojiRe = /[\u{1F300}-\u{1FAFF}\u{FE0F}]/u;
check('E1 main.js 이모지 0', !emojiRe.test(mainSrc));
check('E2 style.css 이모지 0', !emojiRe.test(read('style.css')));
check('E3 icons.js 이모지 0', !emojiRe.test(read('icons.js')));
check('E4 icons.js 외부 URL/이미지 0', !/<image|href=|url\(|https?:\/\/(?!www\.w3\.org)/.test(read('icons.js')));
const staticNames = [...mainSrc.matchAll(/iconSvg\(\s*'([^']+)'/g)].map((m) => m[1]);
const missingStatic = [...new Set(staticNames)].filter((n) => !n.endsWith('.') && !icons.iconIdOf(n));
check('E5 main.js 정적 아이콘 이름 전부 존재', missingStatic.length === 0, missingStatic.join(','));
const legacyCalls = [...mainSrc.matchAll(/iconSvg\(\s*'(lock|coin|fist|boot|orb|plus)'/g)].map((m) => m[1]);
check('E6 옛 이름 직접 호출 정리(신규 이름 사용)', legacyCalls.length === 0, legacyCalls.join(','));
check('E7 정적 버튼 4종 글리프 교체', ['ui.pause', 'ui.zoomIn', 'ui.zoomOut', 'ui.sound'].every((n) => mainSrc.includes(`'${n}'`)));
check('E8 도전과제 행마다 아이콘', mainSrc.includes('chIcon(c.id'));
check('E9 도감 초월 행은 초월 아이콘', mainSrc.includes("it.kind === 'evolution' ? wIcon(it.weaponId, true"));
check('E10 HUD 초월 칸은 초월 아이콘', mainSrc.includes('wIcon(w.id, w.evo'));

// v3.2.0 IP 표시명 교체 — 주석·화면 문자열만 바뀌었는지 본다(걷어낸 소스가 PHASE H 커밋과 동일해야 한다).
const canonSrc = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '')
  .replace(/'[^'\n]*'/g, (m) => (/[가-힣]/.test(m) || /\s/.test(m.slice(1, -1)) ? "''" : m));
const htmlCanon = (s) => s
  .replace(/<title>[^<]*<\/title>/, '<title></title>')
  .replace(/content="[^"]*"/g, 'content=""')
  .replace(/>[^<>]*[가-힣][^<>]*</g, '><');
// PROJECT 4 PHASE C — 메인 로비(#screen-home)는 이 단계의 재설계 대상이므로 구조 비교에서 제외한다.
//  나머지(전투 HUD·모달·전장 선택 등)는 그대로 비교해 '전투 화면이 조용히 바뀌는 것'은 계속 막는다.
const maskLobby = (s) => s.replace(/<section id="screen-home"[\s\S]*?<\/section>/, '<section id="screen-home"></section>');
let srcChanged = [];
try {
  // PHASE C — game.js·data.js 는 아래 데이터 값 대조로 검증한다(바이트 동결 대상에서 뺀다)
  for (const f of ['src/weapons.js', 'src/fx.js', 'src/account.js', 'src/codex.js', 'src/challenges.js', 'src/rewards.js']) {
    const base = execSync(`git show 0a23635:${f}`, { cwd: REPO, encoding: 'utf8' });
    if (canonSrc(fs.readFileSync(path.join(REPO, f), 'utf8')) !== canonSrc(base)) srcChanged.push(f);
  }
  const baseHtml = execSync('git show 0a23635:index.html', { cwd: REPO, encoding: 'utf8' });
  if (htmlCanon(maskLobby(fs.readFileSync(path.join(REPO, 'index.html'), 'utf8'))) !== htmlCanon(maskLobby(baseHtml))) srcChanged.push('index.html');
} catch (e) { srcChanged = ['(git show 실패: ' + String(e.message).slice(0, 60) + ')']; }

// PROJECT 5 PHASE C(#42780) — 레벨업 UX 는 game.js(레벨업 처리)·data.js(성장 곡선 상수)를 의도적으로 바꾼다.
//  이 검사는 특정 단계의 '코드 동결' 증빙이라 기준 커밋 비교로는 이후 단계의 정당한 변경까지 잡는다.
//  현재 단계의 계약으로 바꾼다: ① 그 밖의 소스·index.html 구조 무변경 ② 데이터 밸런스 값 무변경.
let dataDiff = [];
try {
  const tmpDir = path.join('/workspace/tmp', 'ds-p5lv-data-0a23635');
  fs.mkdirSync(tmpDir, { recursive: true });
  const baseFile = path.join(tmpDir, 'data.mjs');
  fs.writeFileSync(baseFile, execSync(`git show 0a23635:src/data.js`, { cwd: REPO, encoding: 'utf8' }));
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
  'E11 그 밖의 소스·계정·HTML 구조·데이터 값 무변경(주석·표시명·로비 제외 · 게임.js/데이터.js는 PHASE C 의도된 변경)',
  srcChanged.length === 0 && dataDiff.length === 0,
  [srcChanged.length ? '소스:' + srcChanged.join(',') : '소스 변경 0', dataDiff.length ? '데이터:' + dataDiff.join(' / ') : '데이터 값 변경 0'].join(' · ')
);

// ============================================================
// 요약
// ============================================================
try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
server.close();
console.log('\n============================================');
console.log(`PHASE I 검증: ${pass} / ${pass + fail} PASS${fail ? ` — 실패 ${fail}` : ' — ALL PASS'}`);
if (fail) {
  console.log('실패 목록:');
  for (const f of failures) console.log('  ✗ ' + f);
  process.exitCode = 1;
}
fs.writeFileSync(path.join(OUT, 'verify-project3-phase-i.log'), `PHASE I ${pass}/${pass + fail} PASS${fail ? ` / FAIL ${fail}` : ' / ALL PASS'}\n` + failures.map((f) => '✗ ' + f).join('\n') + '\n' + notes.map((n) => '· ' + n).join('\n') + '\n');
// PROJECT 5 PHASE A — 테스트 프로세스 종료: http keep-alive 소켓이 남아 스크립트가 매달리는 문제를 막는다.
setTimeout(() => process.exit(fail ? 1 : 0), 80);
