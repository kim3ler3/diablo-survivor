// 디아블로 서바이버 — PHASE H: 배경음악(BGM) 테마 정의 (단일 기준)
//
// 이 파일은 **소리 데이터만** 담는다. 전투 수치·판정·타이밍과는 아무 관계가 없고,
// audio.js 의 BGM 엔진이 이 데이터를 읽어 Web Audio 로 합성한다(외부 음원 0바이트).
//
// 설계 원칙
//  · 테마 5종 = 메인 메뉴 · 어둠의 숲 · 지옥 성채 · 카우 목초지 · 보스 전투
//  · 각 테마는 **조성(scale)·템포(bpm)·악기 구성(parts)** 이 모두 달라 귀로 구분된다.
//  · 모든 파트는 64스텝(16분음표 × 4마디) 루프 위의 이벤트 목록이다 → 엔진이 결정적으로 재생한다.
//  · 파트 kind: drone / pad / arp / bell / bass / chug / kick / snare / hat / tom /
//              wind / forge / creak / hoof / choir / whistle / horn / alarm
//  · 여기에 적힌 gain 은 '그 악기 하나의 상대 음량'이다. 최종 음량은 사용자가 고른 BGM 슬라이더가 정한다.
//
// 검증: scripts/verify-project3-phase-h.mjs A절(테마 정의) · D절(실제 렌더 음압/스펙트럼)

/** 64스텝 루프 — 16분음표 4마디 */
export const MUSIC_STEPS = 64;

/** 스텝 목록 + (선택) 계이름 목록 → 이벤트 배열 */
function E(steps, degrees = null, mul = 1) {
  return steps.map((step, i) => {
    const ev = { step, mul };
    if (degrees) ev.degree = degrees[i % degrees.length];
    return ev;
  });
}

/** from ~ to (미만) 까지 every 간격의 스텝 */
function grid(from, to, every) {
  const a = [];
  for (let s = from; s < to; s += every) a.push(s);
  return a;
}

// ---------- 테마 ----------
// root 는 Hz(G1=49, A1=55, E1=41.2 …). scale 은 반음 오프셋.
export const MUSIC_THEMES = {
  // ===== 메인 메뉴 — 홀로 남은 자의 정적. 드론 + 먼 종 + 드문 아르페지오 =====
  menu: {
    id: 'menu',
    label: '메인 메뉴',
    mood: 'ambient',
    bpm: 62,
    root: 49.0, // G1
    scale: [0, 2, 3, 7, 10], // G 단조 펜타토닉 — 비어 있고 불안하다
    reverb: 0.66,
    brightness: 0.42,
    parts: [
      { kind: 'drone', gain: 0.55, events: E([0]), intervals: [1, 1.5, 2, 3.01], durSteps: 64, attack: 1.6, release: 2.4 },
      { kind: 'wind', gain: 0.05, events: E([0]), durSteps: 64, dur: 7.2, band: [420, 900], q: 0.7 },
      { kind: 'pad', gain: 0.09, events: E([0, 32], [0, 2]), octave: 2, durSteps: 30, attack: 1.8, release: 2.6, wave: 'sine' },
      { kind: 'bell', gain: 0.075, events: E([0, 22, 40, 56], [0, 4, 2, 1]), dur: 3.4 },
      { kind: 'arp', gain: 0.042, events: E([8, 14, 20, 26, 34, 42, 48, 54], [0, 2, 4, 2, 1, 3, 2, 4]), octave: 3, wave: 'triangle', decay: 1.1, verb: 0.86 },
    ],
  },

  // ===== 어둠의 숲 — 젖은 흙, 낙엽, 멀리서 우는 것. 낮은 심장박동 + 목관 같은 아르페지오 =====
  forest: {
    id: 'forest',
    label: '어둠의 숲',
    mood: 'ominous',
    bpm: 74,
    root: 55.0, // A1
    scale: [0, 2, 3, 5, 7, 8, 10], // 자연 단조
    reverb: 0.52,
    brightness: 0.5,
    parts: [
      { kind: 'drone', gain: 0.42, events: E([0]), intervals: [1, 1.5, 2], durSteps: 64, attack: 1.0, release: 1.4 },
      { kind: 'wind', gain: 0.045, events: E([0, 32]), durSteps: 32, dur: 4.4, band: [600, 1500], q: 0.6 },
      { kind: 'pad', gain: 0.06, events: E([0, 16], [0, 3]), octave: 2, durSteps: 16, attack: 1.2, release: 1.6, wave: 'sine' },
      { kind: 'bass', gain: 0.3, events: E([0, 12, 24, 40, 52], [0, 0, 3, 0, 2]), durSteps: 7 },
      { kind: 'arp', gain: 0.05, events: E([0, 4, 8, 12, 18, 24, 28, 34, 40, 44, 50, 56, 60], [0, 2, 4, 2, 3, 0, 4, 2, 1, 3, 0, 4, 2]), octave: 3, wave: 'triangle', decay: 0.55, verb: 0.6 },
      { kind: 'tom', gain: 0.24, events: E([0, 20, 32, 52], [1, 0.8, 1, 0.7]) },
      { kind: 'bell', gain: 0.05, events: E([48], [4]), dur: 2.6 },
    ],
  },

  // ===== 지옥 성채 — 쇠와 용암. 파워코드 처킹 + 화로 소리 + 종 =====
  hell: {
    id: 'hell',
    label: '지옥 성채',
    mood: 'infernal',
    bpm: 96,
    root: 41.2, // E1
    scale: [0, 1, 3, 5, 7, 8, 10], // 프리지안 — 반음이 만드는 불안
    reverb: 0.44,
    brightness: 0.62,
    parts: [
      { kind: 'drone', gain: 0.44, events: E([0]), intervals: [1, 1.5, 2], durSteps: 64, attack: 0.35, release: 0.6 },
      { kind: 'forge', gain: 0.07, events: E([0]), durSteps: 64, dur: 6.4, band: [160, 520], q: 0.8 },
      { kind: 'chug', gain: 0.2, events: E([0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30, 32, 35, 38, 40, 43, 46, 48, 51, 54, 56, 59, 62], [0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 3, 0, 1, 0, 0, 2, 0, 1]), dur: 0.16 },
      { kind: 'bass', gain: 0.34, events: E([0, 8, 16, 24, 32, 40, 48, 56], [0, 0, 3, 3, 5, 5, 3, 3]), durSteps: 6 },
      { kind: 'kick', gain: 0.6, events: E([0, 8, 16, 24, 32, 40, 48, 56], [1, 0.8, 1, 0.8, 1, 0.8, 1, 0.9]) },
      { kind: 'snare', gain: 0.5, events: E([4, 12, 20, 28, 36, 44, 52, 60]) },
      { kind: 'hat', gain: 0.5, events: E(grid(2, 64, 4)) },
      { kind: 'bell', gain: 0.06, events: E([32, 48], [1, 4]), dur: 2.0 },
    ],
  },

  // ===== 카우 목초지 — 텅 빈 들판의 어색한 경쾌함. 장5도 아르페지오 + 발굽 + 휘파람 =====
  cow: {
    id: 'cow',
    label: '카우 목초지',
    mood: 'uneasy',
    bpm: 86,
    root: 58.3, // Bb1
    scale: [0, 2, 4, 7, 9], // 장조 펜타토닉(어딘가 비어 있는 밝음)
    reverb: 0.38,
    brightness: 0.58,
    parts: [
      { kind: 'drone', gain: 0.34, events: E([0]), intervals: [1, 1.5], durSteps: 64, attack: 0.6, release: 0.9 },
      { kind: 'creak', gain: 0.05, events: E([18, 44]), durSteps: 8, dur: 0.9, band: [1200, 2200], q: 3.2 },
      { kind: 'arp', gain: 0.06, events: E(grid(0, 64, 4), [0, 2, 4, 2, 0, 3, 4, 3, 0, 2, 4, 2, 1, 3, 4, 3]), octave: 3, wave: 'triangle', decay: 0.4, verb: 0.42 },
      { kind: 'bass', gain: 0.28, events: E([0, 16, 32, 48], [0, 3, 4, 3]), durSteps: 6 },
      { kind: 'hoof', gain: 0.3, events: E([0, 6, 12, 22, 32, 38, 44, 54]) },
      { kind: 'whistle', gain: 0.04, events: E([28, 60], [2, 4]), dur: 1.2 },
      { kind: 'bell', gain: 0.04, events: E([8, 40], [0, 2]), dur: 1.6 },
    ],
  },

  // ===== 보스 전투 — 가장 빠르고 가장 낮다. 이중 킥 + 코러스 + 경고 종 =====
  boss: {
    id: 'boss',
    label: '보스 전투',
    mood: 'dread',
    bpm: 112,
    root: 38.9, // D#1 / Eb1
    scale: [0, 1, 4, 6, 7, 10], // 감음계 계열 — 반음·증4도
    reverb: 0.5,
    brightness: 0.7,
    parts: [
      { kind: 'drone', gain: 0.5, events: E([0]), intervals: [1, 1.5, 2], durSteps: 64, attack: 0.25, release: 0.5 },
      { kind: 'choir', gain: 0.1, events: E([0, 16, 32, 48], [0, 1, 0, 3]), octave: 2, durSteps: 14, attack: 0.5, release: 0.8 },
      { kind: 'chug', gain: 0.26, events: E(grid(0, 64, 2), [0, 0, 0, 1, 0, 0, 3, 0]), dur: 0.12 },
      { kind: 'bass', gain: 0.4, events: E(grid(0, 64, 4), [0, 0, 0, 0, 3, 3, 1, 1]), durSteps: 3 },
      { kind: 'kick', gain: 0.75, events: E([0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60], [1, 0.6, 0.9, 0.6, 1, 0.6, 0.9, 0.7, 1, 0.6, 0.9, 0.6, 1, 0.7, 0.9, 0.8]) },
      { kind: 'snare', gain: 0.62, events: E([4, 12, 20, 28, 36, 44, 52, 60]) },
      { kind: 'hat', gain: 0.6, events: E(grid(0, 64, 2), null, 0.7) },
      { kind: 'horn', gain: 0.09, events: E([0, 32], [0, 3]), durSteps: 6, dur: 0.9 },
      { kind: 'alarm', gain: 0.07, events: E([24, 56], [4, 3]), dur: 1.4 },
    ],
  },
};

export const MUSIC_THEME_IDS = Object.keys(MUSIC_THEMES);

/** 스테이지 → BGM 테마. game.stage.id 를 그대로 쓴다 */
export const STAGE_MUSIC = Object.freeze({
  forest: 'forest',
  hell: 'hell',
  cow: 'cow',
});

/** 기본 전장 테마(스테이지 정보가 없을 때) */
export const DEFAULT_STAGE_MUSIC = 'forest';

/** 'battle' 은 스테이지 테마로 해석한다 — game.js 는 전장을 모른 채 'battle' 만 요청한다 */
export const MODE_ALIAS = Object.freeze({ battle: 'stage' });

export const MUSIC_MODE_IDS = ['menu', 'stage', 'boss'];

/** 테마의 서명 — 두 테마가 '같은 곡'으로 보이지 않는지 검증에 쓴다 */
export function musicSignature(theme) {
  if (!theme) return null;
  const kinds = [...new Set(theme.parts.map((p) => p.kind))].sort().join(',');
  const hits = theme.parts.map((p) => `${p.kind}:${p.events.length}@${p.events[0].step}`).join('|');
  return `${theme.bpm}|${theme.root}|${theme.scale.join('.')}|${kinds}|${hits}`;
}

/** 한 테마의 64스텝 동안의 이벤트 수(검증·문서용) */
export function musicEventCount(theme) {
  return theme ? theme.parts.reduce((n, p) => n + p.events.length, 0) : 0;
}

/** 스텝 → 실제 주파수(Hz). degree 는 scale 인덱스, octave 는 옥타브 */
export function stepFreq(theme, degree = 0, octave = 0) {
  const len = theme.scale.length;
  const idx = ((degree % len) + len) % len;
  const wrap = Math.floor(degree / len);
  const semi = theme.scale[idx] + wrap * 12 + octave * 12;
  return theme.root * Math.pow(2, semi / 12);
}
