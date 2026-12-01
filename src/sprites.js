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

export const heroSheets = (id) => HERO_SHEETS[id] || null;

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
