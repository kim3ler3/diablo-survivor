// PROJECT 3 PHASE G — 전장(바이옴) 3종 정의
//
// 바닥·장식·조명·환경 파티클을 한 곳에서 정의한다. 렌더러(src/render.js)는 이 데이터만 읽어
// 스테이지마다 다른 재질/분위기를 만든다. 값은 전부 '그리기 전용'이며 전투 로직에 쓰이지 않는다.
//
// 설계 원칙 (PHASE B 「애쉬컷」 + PHASE G 브리프)
//  1. 바닥은 어둡고 조용하다 — 바탕 L* 0.05~0.18, 밝은 면은 판석 상면(≤0.18)까지만.
//  2. 빛은 좌상단 한 방향 — 모든 재질의 하이라이트는 좌/상단 가장자리에만 준다.
//  3. 장식은 배경에 머문다 — 장식 레이어는 전부 위험/픽업/투사체/캐릭터보다 **아래**에 그린다.
//     실제 충돌이 없는 소품은 납작한 바닥 디테일(flat) 이거나, 세워 두더라도 알파 ≤ 0.5 로 눌러
//     "지나갈 수 있는 배경"으로 읽히게 한다(장애물 오인 방지).
//  4. 색은 계열을 뜻한다 — 숲=청록 회색 / 지옥=검붉은 갈색 / 목초지=탁한 황갈색.
//
// 이 모듈은 아무것도 import 하지 않는다(검증 스크립트가 그대로 읽는다).

// 그리기 순서 — 장식/배경은 반드시 gameplay 레이어보다 앞(아래)이다.
export const LAYER_ORDER = [
  'floor',
  'groundMacro',
  'flatDetail',
  'stageProps',
  'lightPools',
  'mist',
  'backgroundGrade',
  'ambient',
  'hazards',
  'telegraphs',
  'bossTell',
  'pickups',
  'projectiles',
  'enemyBullets',
  'skillOrbits',
  'characters',
  'particles',
  'effects',
  'bossRings',
  'texts',
  'playerOverlay',
  'bounds',
];

// 배경(장식) 레이어 — 전부 gameplay 레이어보다 아래에 있어야 한다.
export const BACKGROUND_LAYERS = ['groundMacro', 'flatDetail', 'stageProps', 'lightPools', 'mist', 'backgroundGrade', 'ambient'];
// 가려지면 안 되는 gameplay 레이어 — 플레이어/몬스터/보석/투사체/보스 위험 범위.
export const GAMEPLAY_LAYERS = ['hazards', 'telegraphs', 'bossTell', 'pickups', 'projectiles', 'enemyBullets', 'characters', 'playerOverlay'];

export const BIOMES = {
  // ── 1. 어둠의 숲 ───────────────────────────────────────────────
  // 음산한 숲: 젖은 흙 + 이끼 낀 납작한 돌 + 낙엽 + 드러난 나무뿌리. 청록 회색 계열.
  forest: {
    id: 'forest',
    name: '어둠의 숲',
    palette: {
      hue: '#2B3A26', // 대표 색(검증: 색상각 비교용)
      base: '#191E17',
      stains: ['#111610', '#0D120C', '#151B13', '#0A0F0A'],
      earth: '#2A3224',
      groundRamp: ['#0F140D', '#1A2114', '#29331F'],
      stones: ['#222920', '#282F25', '#2E372A', '#343E2C'],
      stoneTop: '#2F382B',
      stoneBottom: '#161B12',
      mortar: '#070A06',
      litter: ['#4A4028', '#57492C', '#3C4324', '#5E4A2E', '#4A3220'],
      grass: '#5E6B3E',
      bone: '#7A7460',
      blood: '#2E0E0C',
      root: '#060804',
      accent: '#FFA85C',
      fog: '#A9B9A4',
      dust: '#C7D4BC',
      grade: '#C2C9C0',
      light: '#FFB066',
    },
    floor: { tile: 1536, style: 'forest', leafCount: 720, slabRows: 8, rootCount: 18, gritCount: 900 },
    // 납작한 바닥 디테일(충돌 없음 · 눕혀서 그린다)
    details: [
      { type: 'leafPatch', weight: 0.30, alpha: 0.85 },
      { type: 'flatRock', weight: 0.22, alpha: 0.80 },
      { type: 'rootFan', weight: 0.16, alpha: 0.75 },
      { type: 'grassDry', weight: 0.20, alpha: 0.70 },
      { type: 'bonePile', weight: 0.12, alpha: 0.65 },
    ],
    // 세워 두는 소품 — 아주 드물고, 알파를 낮춰 배경으로 물러나게 한다(blocks:false = 통과 가능)
    props: [
      { type: 'deadtree', weight: 0.46, alpha: 0.42, scale: 0.72, blocks: false },
      { type: 'gravestone', weight: 0.54, alpha: 0.46, scale: 0.85, blocks: false },
    ],
    propDensity: 0.30,
    macro: { cell: 880, seed: 61, tint: '#050B06', light: '#3A4432', alpha: 0.22, size: 760, rib: 0 },
    lights: { cell: 460, chance: 0.55, kind: 'brazier', radius: 120, alpha: 0.24, color: '#FFA85C', seam: 0.02 },
    mist: { color: '#A9B9A4', density: 0.38, bands: 2, bottom: 0.02, drift: 7 },
    ambient: { spore: 20, leaf: 8, ember: 0, ash: 0, dust: 3, chaff: 0 },
    grade: { color: '#C2C9C0', alpha: 0.40, vignette: 0.22 },
  },

  // ── 2. 지옥 성채 ───────────────────────────────────────────────
  // 고딕 건축물: 균열 난 판석 바닥 + 그을음 + 용암 이음새. 붉은색·검은색 계열.
  hell: {
    id: 'hell',
    name: '지옥 성채',
    palette: {
      hue: '#3A2018',
      base: '#1A120E',
      stains: ['#130C09', '#0F0806', '#1E120E', '#0C0705'],
      earth: '#2A1D15',
      groundRamp: ['#140D0A', '#231610', '#33221A'],
      stones: ['#211812', '#261C15', '#2C2119', '#32251B'],
      stoneTop: '#34271D',
      stoneBottom: '#150E0A',
      mortar: '#080504',
      litter: ['#2A1712', '#331C14', '#3D2418'],
      grass: '#3E4438',
      bone: '#8A8172',
      blood: '#5A1410',
      root: '#0A0504',
      accent: '#FF6A2A',
      fog: '#C08A70',
      dust: '#D5BCA8',
      grade: '#D9A88F',
      light: '#FF7A33',
    },
    floor: { tile: 1536, style: 'hell', slabRows: 10, seamCount: 12, sootCount: 34, gritCount: 900 },
    details: [
      { type: 'emberSeam', weight: 0.24, alpha: 0.80 },
      { type: 'crackFan', weight: 0.26, alpha: 0.70 },
      { type: 'charSlab', weight: 0.24, alpha: 0.75 },
      { type: 'sootPatch', weight: 0.18, alpha: 0.80 },
      { type: 'bonePile', weight: 0.08, alpha: 0.60 },
    ],
    props: [
      { type: 'obsidian', weight: 0.58, alpha: 0.44, scale: 0.80, blocks: false },
      { type: 'slab', weight: 0.42, alpha: 0.40, scale: 0.9, blocks: false },
    ],
    propDensity: 0.24,
    macro: { cell: 840, seed: 97, tint: '#0A0403', light: '#3B2A20', alpha: 0.30, size: 820, rib: 1 },
    lights: { cell: 520, chance: 0.50, kind: 'vent', radius: 136, alpha: 0.30, color: '#FF6A2A', seam: 0.03 },
    mist: { color: '#C08A70', density: 0.30, bands: 1, bottom: 0.05, drift: 4 },
    ambient: { spore: 0, leaf: 0, ember: 18, ash: 12, dust: 0, chaff: 0 },
    grade: { color: '#D9A88F', alpha: 0.42, vignette: 0.30 },
  },

  // ── 3. 카우 목초지 ─────────────────────────────────────────────
  // 황폐한 목초지: 짓밟힌 흙 + 마른 풀 + 발굽 자국 + 낡은 울타리. 탁한 황갈색 계열.
  cow: {
    id: 'cow',
    name: '카우 목초지',
    palette: {
      hue: '#4A3E1C',
      base: '#201A0D',
      stains: ['#1A140A', '#161107', '#251E0E', '#110D06'],
      earth: '#2E2614',
      groundRamp: ['#1A1408', '#2B2211', '#3B301A'],
      stones: ['#2C2414', '#342B18', '#3B311B', '#42371D'],
      stoneTop: '#4A3F22',
      stoneBottom: '#1A150B',
      mortar: '#0C0905',
      litter: ['#5A4A26', '#6B5730', '#4A4522', '#7A6533'],
      grass: '#6E5E33',
      bone: '#8E856C',
      blood: '#3A0C0C',
      root: '#100B05',
      accent: '#FFB066',
      fog: '#C2AE84',
      dust: '#D6C49A',
      grade: '#D8C08A',
      light: '#FFB066',
    },
    floor: { tile: 1536, style: 'cow', clodCount: 150, grassCount: 260, hoofCount: 42, strawCount: 200, gritCount: 900 },
    details: [
      { type: 'grassTuftDry', weight: 0.32, alpha: 0.80 },
      { type: 'mudClod', weight: 0.22, alpha: 0.75 },
      { type: 'hoofPrint', weight: 0.16, alpha: 0.70 },
      { type: 'strawPile', weight: 0.18, alpha: 0.70 },
      { type: 'bloodStain', weight: 0.12, alpha: 0.55 },
    ],
    props: [
      { type: 'fence', weight: 0.38, alpha: 0.42, scale: 0.85, blocks: false },
      { type: 'hay', weight: 0.30, alpha: 0.40, scale: 0.80, blocks: false },
      { type: 'scarecrow', weight: 0.32, alpha: 0.40, scale: 0.85, blocks: false },
    ],
    propDensity: 0.26,
    macro: { cell: 900, seed: 43, tint: '#0B0904', light: '#4A3E24', alpha: 0.32, size: 820, rib: 2 },
    lights: { cell: 620, chance: 0.38, kind: 'campfire', radius: 112, alpha: 0.17, color: '#FFB066', seam: 0.01 },
    mist: { color: '#C2AE84', density: 0.26, bands: 1, bottom: 0.035, drift: 10 },
    ambient: { spore: 0, leaf: 0, ember: 2, ash: 0, dust: 20, chaff: 7 },
    grade: { color: '#D8C08A', alpha: 0.38, vignette: 0.22 },
  },
};

export const BIOME_IDS = ['forest', 'hell', 'cow'];

export function biomeFor(kind) {
  return BIOMES[kind] || BIOMES.forest;
}

// 검증용 요약 — 스테이지 정체성(색·재질·조명·파티클)이 수치로 갈리는지 확인한다.
export function biomeSummary() {
  return BIOME_IDS.map((id) => {
    const b = BIOMES[id];
    const amb = Object.values(b.ambient).reduce((a, n) => a + n, 0);
    return {
      id,
      name: b.name,
      hue: b.palette.hue,
      base: b.palette.base,
      stone: b.palette.stones[2],
      grade: b.grade.color,
      light: b.lights.kind,
      lightColor: b.lights.color,
      fog: b.mist.color,
      mistDensity: b.mist.density,
      particles: amb,
      tile: b.floor.tile,
      flatDetails: b.details.map((d) => d.type),
      props: b.props.map((p) => p.type),
    };
  });
}

// 레이어 순서 검증 — 배경 레이어가 gameplay 레이어보다 앞(아래)인지.
export function layerOrderValid() {
  const idx = (n) => LAYER_ORDER.indexOf(n);
  const lastBg = Math.max(...BACKGROUND_LAYERS.map(idx));
  const firstGameplay = Math.min(...GAMEPLAY_LAYERS.map(idx));
  return lastBg >= 0 && firstGameplay >= 0 && lastBg < firstGameplay;
}
