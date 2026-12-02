// 디아블로 서바이버 — 직업 스프라이트 시트 규격 (PROJECT 3 PHASE C)
//
// PHASE B 「애쉬컷」 파이프라인(images → 마젠타 키아웃 → 데스필 → 1px 침식 → 정규화)으로 만든
// 상태별 시트를 그대로 기술한다. 좌표계는 '시트 단위'이며, 모든 시트는 몸높이 224 단위로 정규화되어 있다
// (걷기 중앙값 기준). 렌더러는 draw 크기 bodyH(기본 124)에 맞춰 배율 = bodyH / 224 로 그린다.
//
//   cw, ch   칸(프레임) 크기 — 상태마다 다르다(무기 궤적이 큰 공격/사망은 더 넓다)
//   ax, foot 골반 앵커 x · 발끝 y — 모든 상태가 같은 값을 공유해 상태가 바뀌어도 위치가 튀지 않는다
//   n        프레임 수 · cols/rows 시트 배치(좌→우, 위→아래 순서)
//
// 시트는 WebP(알파)이며, 걷기·대기는 즉시 로드하고 공격·피격·사망은 뒤이어 비동기 로드한다.
export const SPRITE_BODY = 224;
export const SPRITE_DRAW_H = 124;
export const SHEET_STATES = ['idle', 'walk', 'attack', 'hit', 'death'];
// 상태별 재생 속도(프레임/초). death는 마지막 프레임을 유지한다.
export const SHEET_FPS = {"idle": 2.2, "walk": 11, "attack": 13.5, "hit": 8.5, "death": 7};
export const WALK_PHASE_RATE = 11; // 걷기 위상 진행(프레임/초) — 이동 속도와 무관하게 다리 리듬을 고정
export const ATTACK_HOLD = 0.30;   // 공격/시전 4프레임을 다 보여 주는 시간(초)
export const HIT_HOLD = 0.26;      // 피격 2프레임 시간(초)
export const DEATH_HOLD = 0.62;    // 사망 4프레임 시간(초) — 마지막 프레임에서 정지

export const HERO_SHEETS = {
  barbarian: {
    idle: { src: 'assets/hero/barbarian-idle.webp', cols: 2, rows: 1, n: 2, cw: 160, ch: 288, ax: 72, foot: 268 },
    walk: { src: 'assets/hero/barbarian-walk.webp', cols: 4, rows: 2, n: 8, cw: 192, ch: 288, ax: 82, foot: 268 },
    attack: { src: 'assets/hero/barbarian-attack.webp', cols: 2, rows: 2, n: 4, cw: 288, ch: 288, ax: 141, foot: 268 },
    hit: { src: 'assets/hero/barbarian-hit.webp', cols: 2, rows: 1, n: 2, cw: 256, ch: 288, ax: 133, foot: 268 },
    death: { src: 'assets/hero/barbarian-death.webp', cols: 2, rows: 2, n: 4, cw: 256, ch: 288, ax: 116, foot: 268 },
  },
  amazon: {
    idle: { src: 'assets/hero/amazon-idle.webp', cols: 2, rows: 1, n: 2, cw: 192, ch: 288, ax: 98, foot: 268 },
    walk: { src: 'assets/hero/amazon-walk.webp', cols: 4, rows: 2, n: 8, cw: 192, ch: 288, ax: 96, foot: 268 },
    attack: { src: 'assets/hero/amazon-attack.webp', cols: 2, rows: 2, n: 4, cw: 224, ch: 288, ax: 96, foot: 268 },
    hit: { src: 'assets/hero/amazon-hit.webp', cols: 2, rows: 1, n: 2, cw: 224, ch: 288, ax: 100, foot: 268 },
    death: { src: 'assets/hero/amazon-death.webp', cols: 2, rows: 2, n: 4, cw: 256, ch: 288, ax: 112, foot: 268 },
  },
  sorceress: {
    idle: { src: 'assets/hero/sorceress-idle.webp', cols: 2, rows: 1, n: 2, cw: 160, ch: 288, ax: 84, foot: 268 },
    walk: { src: 'assets/hero/sorceress-walk.webp', cols: 4, rows: 2, n: 8, cw: 160, ch: 288, ax: 87, foot: 268 },
    attack: { src: 'assets/hero/sorceress-attack.webp', cols: 2, rows: 2, n: 4, cw: 288, ch: 288, ax: 90, foot: 268 },
    hit: { src: 'assets/hero/sorceress-hit.webp', cols: 2, rows: 1, n: 2, cw: 224, ch: 288, ax: 100, foot: 268 },
    death: { src: 'assets/hero/sorceress-death.webp', cols: 2, rows: 2, n: 4, cw: 224, ch: 288, ax: 112, foot: 268 },
  },
};

export const HERO_PORTRAITS = {
  barbarian: 'assets/hero/barbarian-portrait.webp',
  amazon: 'assets/hero/amazon-portrait.webp',
  sorceress: 'assets/hero/sorceress-portrait.webp',
};

// ---------- 몹 10종 · 보스 6종 상태 시트 (PROJECT 3 PHASE D) ----------
// PHASE B 「애쉬컷」 파이프라인(마젠타 생성 → 키아웃 → 데스필 → 1px 침식 → 몸높이 정규화 → 발끝/골반 앵커)으로 만든
// 상태 시트. body 는 시트 안의 '서 있는 몸높이(px)'이며, 그리는 쪽은 bodyH/body 배율로 그린다.
// 몹은 walk·attack·hit·death, 보스는 idle·attack·hit·death 4상태.
export const ENEMY_SHEET_FPS = { idle: 2.4, walk: 8, attack: 12, hit: 10, death: 9 };

export const MOB_SHEETS = {
  fallen: {
    walk: { src: 'assets/mob/fallen-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 224, ax: 128, foot: 204 },
    attack: { src: 'assets/mob/fallen-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 384, ch: 224, ax: 186, foot: 204 },
    hit: { src: 'assets/mob/fallen-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 288, ch: 224, ax: 150, foot: 204 },
    death: { src: 'assets/mob/fallen-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 192, ax: 106, foot: 172 },
  },
  scarab: {
    walk: { src: 'assets/mob/scarab-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 416, ch: 224, ax: 215, foot: 204 },
    attack: { src: 'assets/mob/scarab-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 544, ch: 224, ax: 272, foot: 204 },
    hit: { src: 'assets/mob/scarab-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 384, ch: 224, ax: 172, foot: 204 },
    death: { src: 'assets/mob/scarab-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 288, ch: 192, ax: 126, foot: 172 },
  },
  flayer: {
    walk: { src: 'assets/mob/flayer-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 288, ch: 224, ax: 139, foot: 204 },
    attack: { src: 'assets/mob/flayer-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 384, ch: 224, ax: 182, foot: 204 },
    hit: { src: 'assets/mob/flayer-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 224, ch: 224, ax: 93, foot: 204 },
    death: { src: 'assets/mob/flayer-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 224, ch: 192, ax: 108, foot: 172 },
  },
  goatman: {
    walk: { src: 'assets/mob/goatman-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 224, ax: 133, foot: 204 },
    attack: { src: 'assets/mob/goatman-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 384, ch: 224, ax: 155, foot: 204 },
    hit: { src: 'assets/mob/goatman-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 288, ch: 224, ax: 84, foot: 204 },
    death: { src: 'assets/mob/goatman-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 320, ch: 192, ax: 141, foot: 172 },
  },
  skeleton: {
    walk: { src: 'assets/mob/skeleton-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 224, ch: 224, ax: 91, foot: 204 },
    attack: { src: 'assets/mob/skeleton-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 288, ch: 224, ax: 132, foot: 204 },
    hit: { src: 'assets/mob/skeleton-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 224, ch: 224, ax: 88, foot: 204 },
    death: { src: 'assets/mob/skeleton-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 192, ax: 103, foot: 172 },
  },
  venomlord: {
    walk: { src: 'assets/mob/venomlord-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 224, ax: 142, foot: 204 },
    attack: { src: 'assets/mob/venomlord-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 320, ch: 224, ax: 165, foot: 204 },
    hit: { src: 'assets/mob/venomlord-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 288, ch: 224, ax: 137, foot: 204 },
    death: { src: 'assets/mob/venomlord-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 192, ax: 112, foot: 172 },
  },
  deathlord: {
    walk: { src: 'assets/mob/deathlord-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 192, ch: 224, ax: 93, foot: 204 },
    attack: { src: 'assets/mob/deathlord-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 224, ax: 85, foot: 204 },
    hit: { src: 'assets/mob/deathlord-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 256, ch: 224, ax: 117, foot: 204 },
    death: { src: 'assets/mob/deathlord-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 192, ax: 119, foot: 172 },
  },
  zombie: {
    walk: { src: 'assets/mob/zombie-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 224, ch: 224, ax: 105, foot: 204 },
    attack: { src: 'assets/mob/zombie-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 320, ch: 224, ax: 106, foot: 204 },
    hit: { src: 'assets/mob/zombie-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 256, ch: 224, ax: 107, foot: 204 },
    death: { src: 'assets/mob/zombie-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 192, ax: 109, foot: 172 },
  },
  cow: {
    walk: { src: 'assets/mob/cow-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 352, ch: 224, ax: 171, foot: 204 },
    attack: { src: 'assets/mob/cow-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 384, ch: 224, ax: 165, foot: 204 },
    hit: { src: 'assets/mob/cow-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 320, ch: 224, ax: 157, foot: 204 },
    death: { src: 'assets/mob/cow-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 288, ch: 192, ax: 135, foot: 172 },
  },
  cowChampion: {
    walk: { src: 'assets/mob/cowChampion-walk.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 256, ch: 224, ax: 98, foot: 204 },
    attack: { src: 'assets/mob/cowChampion-attack.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 320, ch: 224, ax: 168, foot: 204 },
    hit: { src: 'assets/mob/cowChampion-hit.webp', body: 176, cols: 2, rows: 1, n: 2, cw: 256, ch: 224, ax: 115, foot: 204 },
    death: { src: 'assets/mob/cowChampion-death.webp', body: 176, cols: 2, rows: 2, n: 4, cw: 224, ch: 192, ax: 105, foot: 172 },
  },
};

export const BOSS_SHEETS = {
  andariel: {
    idle: { src: 'assets/boss/andariel-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 320, ch: 320, ax: 168, foot: 300 },
    attack: { src: 'assets/boss/andariel-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 480, ch: 320, ax: 241, foot: 300 },
    hit: { src: 'assets/boss/andariel-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 448, ch: 320, ax: 232, foot: 300 },
    death: { src: 'assets/boss/andariel-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 320, ch: 320, ax: 173, foot: 300 },
  },
  duriel: {
    idle: { src: 'assets/boss/duriel-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 416, ch: 320, ax: 192, foot: 300 },
    attack: { src: 'assets/boss/duriel-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 672, ch: 320, ax: 301, foot: 300 },
    hit: { src: 'assets/boss/duriel-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 352, ch: 320, ax: 167, foot: 300 },
    death: { src: 'assets/boss/duriel-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 384, ch: 320, ax: 199, foot: 300 },
  },
  diablo: {
    idle: { src: 'assets/boss/diablo-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 320, ch: 320, ax: 149, foot: 300 },
    attack: { src: 'assets/boss/diablo-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 544, ch: 320, ax: 226, foot: 300 },
    hit: { src: 'assets/boss/diablo-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 352, ch: 320, ax: 170, foot: 300 },
    death: { src: 'assets/boss/diablo-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 352, ch: 320, ax: 151, foot: 300 },
  },
  cowKing: {
    idle: { src: 'assets/boss/cowKing-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 384, ch: 320, ax: 169, foot: 300 },
    attack: { src: 'assets/boss/cowKing-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 448, ch: 320, ax: 203, foot: 300 },
    hit: { src: 'assets/boss/cowKing-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 352, ch: 320, ax: 174, foot: 300 },
    death: { src: 'assets/boss/cowKing-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 352, ch: 320, ax: 168, foot: 300 },
  },
  mephisto: {
    idle: { src: 'assets/boss/mephisto-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 256, ch: 320, ax: 100, foot: 300 },
    attack: { src: 'assets/boss/mephisto-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 544, ch: 384, ax: 204, foot: 364 },
    hit: { src: 'assets/boss/mephisto-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 320, ch: 320, ax: 182, foot: 300 },
    death: { src: 'assets/boss/mephisto-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 352, ch: 320, ax: 142, foot: 300 },
  },
  baal: {
    idle: { src: 'assets/boss/baal-idle.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 384, ch: 320, ax: 189, foot: 300 },
    attack: { src: 'assets/boss/baal-attack.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 544, ch: 352, ax: 252, foot: 332 },
    hit: { src: 'assets/boss/baal-hit.webp', body: 288, cols: 2, rows: 1, n: 2, cw: 384, ch: 320, ax: 191, foot: 300 },
    death: { src: 'assets/boss/baal-death.webp', body: 288, cols: 2, rows: 2, n: 4, cw: 352, ch: 320, ax: 189, foot: 300 },
  },
};

export const mobSheets = (id) => MOB_SHEETS[id] || null;
export const bossSheets = (id) => BOSS_SHEETS[id] || null;

export const heroSheets = (id) => HERO_SHEETS[id] || null;

/** 상태·경과 시간(초) → 몹/보스 프레임. death 는 마지막 프레임 유지, 나머지는 순환 */
export function enemyFrameAt(sheet, state, t) {
  const fps = ENEMY_SHEET_FPS[state] || 8;
  const k = Math.floor(Math.max(0, t) * fps);
  if (state === 'death') return Math.min(sheet.n - 1, Math.max(0, k));
  return ((k % sheet.n) + sheet.n) % sheet.n;
}

/** 시트 안 i번째 프레임의 픽셀 사각형 */
export function frameRect(sheet, i) {
  const f = ((i % sheet.n) + sheet.n) % sheet.n;
  return { x: (f % sheet.cols) * sheet.cw, y: Math.floor(f / sheet.cols) * sheet.ch, w: sheet.cw, h: sheet.ch };
}

/** 상태·경과 시간(초) → 프레임 번호. death는 끝 프레임 유지, 그 외는 순환 */
export function frameAt(sheet, state, t) {
  const fps = SHEET_FPS[state] || 8;
  const k = Math.floor(t * fps);
  if (state === 'death') return Math.min(sheet.n - 1, Math.max(0, k));
  return ((k % sheet.n) + sheet.n) % sheet.n;
}
