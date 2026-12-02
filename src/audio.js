// 디아블로 서바이버 — Web Audio API 로 만든 다크 판타지 BGM · 효과음 (PHASE H 리뉴얼)
//
// 외부 음원은 0바이트다. 오실레이터·노이즈·웨이브셰이퍼·필터만으로 합성한다.
//
//  · AudioContext 는 첫 사용자 제스처에서만 만든다(모바일 자동재생 정책)
//  · 마스터 음소거 + **BGM/SFX 개별 음량·음소거**(localStorage) — 설정은 일시정지 메뉴와 연동
//  · 신호 경로: 악기/효과음 → 버스 → 글루 컴프레서 → 마스터 → **리미터 → 소프트 클리퍼** → 출력
//    (여러 소리가 겹쳐도 찢어지는 클리핑이 생기지 않게 2단으로 누른다)
//  · 효과음: 종류별 쿨다운 + 계열 동시 발음 상한 + 120ms 창 상한 + **우선순위 목소리 제한**
//    (보스·초월·레벨업 > 일반 몹 피격 — 밀릴 때는 낮은 우선순위 목소리를 짧게 줄여 비켜 준다)
//  · 한 효과음의 레이어 게인 합은 SFX_CEILING 으로 자동 정규화한다.
//  · BGM: src/music.js 의 테마 5종(메뉴·숲·지옥·목초지·보스)을 64스텝 루프로 스케줄한다.
//  · **게임 중에는 게임 난수(Math.random)를 소비하지 않는다** — 연출 변주는 전용 난수(aRand)만 쓴다.
//    (예외: AudioContext 생성 때 한 번 만드는 노이즈·임펄스 버퍼는 PHASE H 이전과 같은 순서·개수로 Math.random 을 쓴다.
//     시드 고정 검증에서 게임 난수 흐름을 이전 빌드와 똑같이 유지하기 위해서다.)
import { SFX_SPEC, SFX_FAMILY_MAX, SFX_GLOBAL } from './fx.js';
import {
  MUSIC_THEMES, MUSIC_STEPS, STAGE_MUSIC, DEFAULT_STAGE_MUSIC, stepFreq,
} from './music.js';
import {
  EXTRA_SFX, SFX_DUR, SFX_CEILING, SFX_POLICY, sfxPriority, voiceDecision, sfxExtras, layerGainSum,
} from './audio-sfx.js';

const STORE_KEY = 'diablo-survivor-muted';
const PREF_KEY = 'diablo-survivor-audio-prefs';

// ---------- 사용자 음량 설정 ----------
// 값은 0~1. UI 는 0~100% 로 보여 준다.
export const AUDIO_PREF_DEFAULT = Object.freeze({ bgm: 0.7, sfx: 0.85, bgmMuted: false, sfxMuted: false });
export const AUDIO_MIX = Object.freeze({ master: 0.9, musicTrim: 1.0, sfxTrim: 0.95, musicVerb: 0.55, sfxVerb: 0.16 });

export function normalizeAudioPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const num = (v, d) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.max(0, Math.min(1, Math.round(n * 100) / 100));
  };
  return {
    bgm: num(src.bgm, AUDIO_PREF_DEFAULT.bgm),
    sfx: num(src.sfx, AUDIO_PREF_DEFAULT.sfx),
    bgmMuted: !!src.bgmMuted,
    sfxMuted: !!src.sfxMuted,
  };
}

export function readAudioPrefs(store = globalThis.localStorage) {
  try {
    const raw = store && store.getItem ? store.getItem(PREF_KEY) : null;
    if (!raw) return { ...AUDIO_PREF_DEFAULT };
    return normalizeAudioPrefs(JSON.parse(raw));
  } catch {
    return { ...AUDIO_PREF_DEFAULT };
  }
}

export function writeAudioPrefs(patch, store = globalThis.localStorage) {
  const next = normalizeAudioPrefs({ ...readAudioPrefs(store), ...(patch && typeof patch === 'object' ? patch : {}) });
  try {
    if (store && store.setItem) store.setItem(PREF_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/** 선형 음량 → 사람이 듣기 좋은 곡선(작은 쪽을 조금 더 살린다) */
const volCurve = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.35);

// ---------- 모듈 상태 ----------
let ctx = null;
let master = null;
let masterComp = null;
let limiter = null;
let softClip = null;
let mixBus = null;
let musicBus = null;
let musicFade = null;
let sfxBus = null;
let sfxGlue = null;
let reverb = null;
let noiseBuf = null;
let muted = readMuted();
let prefs = readAudioPrefs();

let musicModeReq = null; // 'battle' | 'boss' | 'menu' | null (요청)
let themeId = DEFAULT_STAGE_MUSIC; // 실제 재생 중인 테마
let stageTheme = DEFAULT_STAGE_MUSIC;
let step = 0;
let nextNoteTime = 0;
let schedulerTimer = null;
let intensity = 0.35;
let fadeTimer = null;

// 효과음 종류별 최소 간격(ms)
const SFX_CD = {
  shoot: 55, hammer: 90, freeze: 120, bolt: 90, spear: 80, meteor: 140,
  hit: 38, crit: 70, kill: 45, gem: 55, heal: 120, magnet: 200, bomb: 250,
  levelup: 300, evolve: 500, chest: 300, boss: 800, hurt: 220, die: 900,
  click: 40, warn: 900, slam: 120, quake: 130, chakram: 110, arrowRain: 220,
  frostburst: 150, hydra: 140, hydraSpit: 110,
};
// 무기별 효과음의 최소 간격(SFX_SPEC.cd)과 계열 묶음. 기존 이름 값은 그대로 둔다.
const SFX_FAMILY = {};
for (const [name, spec] of Object.entries(SFX_SPEC)) {
  if (SFX_CD[name] === undefined) SFX_CD[name] = spec.cd || 90;
  if (spec.family) SFX_FAMILY[name] = spec.family;
}
// PHASE H — 새 효과음(승리·금화 등)은 계열을 만들지 않는다(기존 상한 구조 보존).
const SPECS = { ...SFX_SPEC };
for (const [name, spec] of Object.entries(EXTRA_SFX)) {
  SPECS[name] = spec;
  if (SFX_CD[name] === undefined) SFX_CD[name] = spec.cd || 90;
}
export const SFX_NAMES = Object.keys(SPECS);

const lastPlay = new Map();
const activeVoices = [];
const muteListeners = new Set();
const prefListeners = new Set();
const familyVoices = new Map();
let recentPlays = [];
// 진단 카운터 — 검증 스크립트가 '중첩 방지·우선순위'가 실제로 걸렸는지 읽는다
const diag = {
  played: 0, blockedCd: 0, blockedFamily: 0, blockedGlobal: 0, blockedVoices: 0,
  blockedMuted: 0, stolen: 0, maxConcurrent: 0, byName: {}, byPriority: { 1: 0, 2: 0, 3: 0 },
};
const musicStats = { steps: 0, notes: 0, byKind: {}, themes: {} };

function readMuted() {
  try {
    return localStorage.getItem(STORE_KEY) === '1';
  } catch {
    return false;
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- 연출 전용 난수 ----------
// Math.random 을 쓰면 게임 난수 순서가 바뀌어 치명타·드랍이 달라진다. 반드시 이 스트림만 쓴다.
let A_SEED = 0x1f2e3d4c;
function aRand() {
  let x = A_SEED;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  A_SEED = x;
  return x / 4294967296;
}
const aRange = (a, b) => a + aRand() * (b - a);

// ---------- 버퍼/곡선 ----------
// 노이즈·임펄스 버퍼는 **AudioContext 를 만들 때 딱 한 번** 만든다(게임 중에는 다시 만들지 않는다).
// 이 한 번의 난수 소비는 PHASE H 이전과 **완전히 같은 순서·개수**로 Math.random 을 쓴다.
// (시드 고정 검증·기록 재생에서 게임 난수 흐름이 이전 빌드와 같아지도록 — 실행 중 효과음 합성은 aRand 만 쓴다.)
function makeNoiseBuffer(seconds = 1.2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function makeImpulse(seconds = 2.6, decay = 3.2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function distortionCurve(amount = 22) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * Math.PI / 180) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/** 마스터 소프트 클리퍼 — |x| 가 1 을 넘지 않게 부드럽게 누른다(찢어짐 방지 마지막 단) */
function softClipCurve() {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // tanh 근사 — 작은 신호는 거의 그대로, 큰 신호만 부드럽게 눌린다
    const t = Math.tanh(x * 1.6) / Math.tanh(1.6);
    curve[i] = t * 0.97; // 출력 상한 0.97 — 어떤 경우에도 1.0(디지털 최대)에 닷지 않는다
  }
  return curve;
}

function setParam(param, value, t, tau = 0.05) {
  if (!param) return;
  if (param.setTargetAtTime) param.setTargetAtTime(value, t, tau);
  else param.value = value;
}

/** 컴프레서 설정 도우미 */
function compressor(threshold, knee, ratio, attack, release) {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = threshold;
  c.knee.value = knee;
  c.ratio.value = ratio;
  c.attack.value = attack;
  c.release.value = release;
  return c;
}

// ---------- Audio 객체 ----------
export const Audio = {
  get ready() {
    return !!ctx;
  },
  get isMuted() {
    return muted;
  },
  get isBgmMuted() {
    return prefs.bgmMuted;
  },
  get isSfxMuted() {
    return prefs.sfxMuted;
  },
  /** 검증이 시간을 고정할 수 있는 시계 훅(기본: performance.now) */
  _clock() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  },

  init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    // ---- 마스터 체인: 버스 → 마스터 → 글루 컴프 → 리미터 → 소프트 클립 ----
    master = ctx.createGain();
    master.gain.value = muted ? 0 : AUDIO_MIX.master;

    masterComp = compressor(-8, 12, 3.0, 0.006, 0.22);
    limiter = compressor(-2, 0, 20, 0.002, 0.1);
    softClip = ctx.createWaveShaper();
    softClip.curve = softClipCurve();
    softClip.oversample = '4x';

    mixBus = ctx.createGain();
    mixBus.gain.value = 1;

    musicBus = ctx.createGain();
    musicBus.gain.value = this._bgmLevel();
    musicFade = ctx.createGain();
    musicFade.gain.value = 1;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = this._sfxLevel();
    sfxGlue = compressor(-16, 10, 3.2, 0.004, 0.18);

    // ---- 리버브 ----
    reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse();
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    reverb.connect(wet);
    wet.connect(mixBus);
    // 악기용/효과음용 센드
    // 리버브 센드도 **음량 슬라이더 뒤**에 둔다 — BGM 을 0으로 내리면 잔향까지 사라져야 한다.
    this._musicVerb = ctx.createGain();
    this._musicVerb.gain.value = AUDIO_MIX.musicVerb * this._bgmLevel();
    this._musicVerb.connect(reverb);
    this._sfxVerb = ctx.createGain();
    this._sfxVerb.gain.value = AUDIO_MIX.sfxVerb * this._sfxLevel();
    this._sfxVerb.connect(reverb);

    // ---- 연결 ----
    musicFade.connect(musicBus);
    musicBus.connect(mixBus);
    sfxBus.connect(sfxGlue);
    sfxGlue.connect(mixBus);
    mixBus.connect(master);
    master.connect(masterComp);
    masterComp.connect(limiter);
    limiter.connect(softClip);
    softClip.connect(ctx.destination);

    noiseBuf = makeNoiseBuffer();
    return ctx;
  },

  resume() {
    if (!ctx) this.init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  },

  // ---------- 음량/음소거 ----------
  _bgmLevel() {
    const v = prefs.bgmMuted ? 0 : volCurve(prefs.bgm) * AUDIO_MIX.musicTrim;
    return v;
  },
  _sfxLevel() {
    const v = prefs.sfxMuted ? 0 : volCurve(prefs.sfx) * AUDIO_MIX.sfxTrim;
    return v;
  },
  audioPrefs() {
    return { ...prefs };
  },
  setBgmVolume(v) {
    return this._setPrefs({ bgm: v, bgmMuted: false });
  },
  setSfxVolume(v) {
    return this._setPrefs({ sfx: v, sfxMuted: false });
  },
  setChannelMuted(ch, on) {
    if (ch === 'bgm') return this._setPrefs({ bgmMuted: !!on });
    if (ch === 'sfx') return this._setPrefs({ sfxMuted: !!on });
    return this.audioPrefs();
  },
  toggleChannel(ch) {
    if (ch === 'bgm') return this._setPrefs({ bgmMuted: !prefs.bgmMuted });
    if (ch === 'sfx') return this._setPrefs({ sfxMuted: !prefs.sfxMuted });
    return this.audioPrefs();
  },
  _setPrefs(patch) {
    prefs = writeAudioPrefs({ ...prefs, ...(patch || {}) });
    this._applyMixer();
    prefListeners.forEach((fn) => {
      try { fn(this.audioPrefs()); } catch {}
    });
    return this.audioPrefs();
  },
  _applyMixer(smooth = true) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (musicBus) setParam(musicBus.gain, this._bgmLevel(), t, smooth ? 0.06 : 0.001);
    if (sfxBus) setParam(sfxBus.gain, this._sfxLevel(), t, smooth ? 0.05 : 0.001);
    if (this._musicVerb) setParam(this._musicVerb.gain, AUDIO_MIX.musicVerb * this._bgmLevel(), t, smooth ? 0.06 : 0.001);
    if (this._sfxVerb) setParam(this._sfxVerb.gain, AUDIO_MIX.sfxVerb * this._sfxLevel(), t, smooth ? 0.06 : 0.001);
    if (master) setParam(master.gain, muted ? 0 : AUDIO_MIX.master, t, 0.05);
  },
  onPrefsChange(fn) {
    prefListeners.add(fn);
    return () => prefListeners.delete(fn);
  },
  resetPrefs() {
    prefs = writeAudioPrefs(AUDIO_PREF_DEFAULT);
    this._applyMixer();
    prefListeners.forEach((fn) => {
      try { fn(this.audioPrefs()); } catch {}
    });
    return this.audioPrefs();
  },

  setMuted(v) {
    muted = !!v;
    try {
      localStorage.setItem(STORE_KEY, muted ? '1' : '0');
    } catch {}
    if (master) {
      const t = ctx.currentTime;
      if (master.gain.cancelScheduledValues) master.gain.cancelScheduledValues(t);
      // 끌 때는 즉시 — 오프라인 렌더·녹음에서도 첫 샘플부터 무음이어야 한다.
      if (muted) master.gain.setValueAtTime(0, t);
      else setParam(master.gain, AUDIO_MIX.master, t, 0.05);
    }
    muteListeners.forEach((fn) => fn(muted));
  },
  toggleMute() {
    this.setMuted(!muted);
    return muted;
  },
  onMuteChange(fn) {
    muteListeners.add(fn);
    return () => muteListeners.delete(fn);
  },

  // ============================================================
  // BGM
  // ============================================================
  /** 스테이지 id('forest'|'hell'|'cow') → 그 전장의 테마를 기억한다 */
  setStageTheme(stageId) {
    const next = STAGE_MUSIC[stageId] || DEFAULT_STAGE_MUSIC;
    stageTheme = next;
    // 이미 전장 테마를 재생 중이면(e.g. 'battle') 새 전장 것으로 바로 바꾼다
    if (musicModeReq === 'battle' && themeId !== next) this.startMusic('battle');
    return next;
  },
  _resolveTheme(mode) {
    if (mode === 'battle' || mode === 'stage') return stageTheme;
    if (mode === 'boss') return 'boss';
    if (mode === 'menu') return 'menu';
    return MUSIC_THEMES[mode] ? mode : stageTheme;
  },
  startMusic(mode = 'battle') {
    if (!ctx) this.init();
    if (!ctx) return;
    const prevTheme = themeId;
    musicModeReq = mode;
    themeId = this._resolveTheme(mode);
    if (!schedulerTimer || prevTheme !== themeId) {
      // 테마가 바뀌면 마디 처음부터 — 이전 곡의 중간 스텝에서 이어 붙지 않는다
      step = 0;
      nextNoteTime = ctx.currentTime + 0.08;
    }
    if (!schedulerTimer) schedulerTimer = setInterval(() => this._schedule(), 70);
    this._crossfade();
    this._schedule();
  },
  stopMusic() {
    musicModeReq = null;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
    if (musicFade) setParam(musicFade.gain, 0.0001, ctx.currentTime, 0.12);
  },
  setMusicMode(mode) {
    if (mode === musicModeReq) return;
    if (!mode) {
      this.stopMusic();
      return;
    }
    this.startMusic(mode);
  },
  /** 테마가 바뀔 때 0.2초 페이드 인/아웃 — 곡이 뚝 끊기지 않게 */
  _crossfade() {
    if (!ctx || !musicFade) return;
    const t = ctx.currentTime;
    if (musicFade.gain.cancelScheduledValues) musicFade.gain.cancelScheduledValues(t);
    musicFade.gain.setValueAtTime(0.0001, t);
    musicFade.gain.linearRampToValueAtTime(1, t + 0.45);
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => {
      fadeTimer = null;
    }, 600);
  },
  setIntensity(v) {
    intensity = clamp(v, 0, 1);
  },
  /** 테마 데이터(검증·디버그용 — 읽기 전용 사본) */
  musicThemes() {
    return MUSIC_THEMES;
  },
  musicState() {
    const th = MUSIC_THEMES[themeId];
    return {
      mode: musicModeReq,
      theme: themeId,
      stageTheme,
      bpm: th ? th.bpm : 0,
      scale: th ? [...th.scale] : [],
      root: th ? th.root : 0,
      playing: !!schedulerTimer,
      step,
      steps: musicStats.steps,
      notes: musicStats.notes,
      byKind: { ...musicStats.byKind },
    };
  },
  resetMusicStats() {
    musicStats.steps = 0;
    musicStats.notes = 0;
    musicStats.byKind = {};
    musicStats.themes = {};
  },

  _schedule() {
    if (!ctx || !musicModeReq) return;
    const th = MUSIC_THEMES[themeId];
    if (!th) return;
    const stepDur = 60 / th.bpm / 4; // 16분음표
    // 탭이 백그라운드였다 돌아오면 예약 시각이 한참 뒤처져 있다 — 그대로 두면
    // 수백 스텝을 한꺼번에 '과거 시각'으로 예약해 소리가 터진다. 한 번 건너뛰고 다시 맞춘다.
    if (nextNoteTime < ctx.currentTime - 0.5) nextNoteTime = ctx.currentTime + 0.06;
    while (nextNoteTime < ctx.currentTime + 0.3) {
      this._playThemeStep(step, nextNoteTime, stepDur, th);
      step = (step + 1) % MUSIC_STEPS;
      nextNoteTime += stepDur;
    }
  },
  /** 이전 이름 유지용(외부 호출 없음) */
  _playStep(s, t, dur) {
    const th = MUSIC_THEMES[themeId];
    if (th) this._playThemeStep(s, t, dur, th);
  },
  _playThemeStep(s, t, dur, theme) {
    const evs = themeEventIndex(theme).get(s);
    musicStats.steps++;
    musicStats.themes[theme.id] = (musicStats.themes[theme.id] || 0) + 1;
    if (!evs) return;
    for (const { part, ev } of evs) {
      const fn = MUSIC_INSTR[part.kind];
      if (!fn) continue;
      musicStats.notes++;
      musicStats.byKind[part.kind] = (musicStats.byKind[part.kind] || 0) + 1;
      try {
        fn.call(this, theme, part, ev, t, dur);
      } catch {}
    }
  },

  // ---------- BGM 악기 (모두 musicFade 로) ----------
  _musicOut(verb = 0.5) {
    return { bus: musicFade, verb: this._musicVerb, verbAmt: verb };
  },
  _toMusic(node, verb = 0.5) {
    node.connect(musicFade);
    if (this._musicVerb && verb > 0) {
      const g = ctx.createGain();
      g.gain.value = verb;
      node.connect(g);
      g.connect(this._musicVerb);
    }
  },

  _mDrone(th, part, ev, t) {
    const dur = (part.durSteps || 32) * (60 / th.bpm / 4);
    const f = th.root;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain * 0.2, t + (part.attack || 1));
    g.gain.setValueAtTime(part.gain * 0.2, t + dur - (part.release || 1));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = th.root * 7 + 120;
    lp.Q.value = 2.2;
    g.connect(lp);
    this._toMusic(lp, 0.4);
    for (const [i, mul] of (part.intervals || [1, 1.5]).entries()) {
      const o = ctx.createOscillator();
      o.type = i % 3 === 2 ? 'sine' : 'sawtooth';
      o.frequency.value = f * mul;
      const og = ctx.createGain();
      og.gain.value = i === 0 ? 0.5 : 0.28 / (i + 1);
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  },

  _mPad(th, part, ev, t) {
    const dur = (part.durSteps || 16) * (60 / th.bpm / 4);
    const base = stepFreq(th, ev.degree || 0, part.octave || 0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + (part.attack || 1));
    g.gain.setValueAtTime(part.gain, t + dur - (part.release || 1));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900 + th.brightness * 1200;
    g.connect(lp);
    this._toMusic(lp, 0.7);
    for (const mul of [1, 1.5, 2, 2.997]) {
      const o = ctx.createOscillator();
      o.type = part.wave || 'sine';
      o.frequency.value = base * mul;
      o.detune.value = aRange(-7, 7);
      const og = ctx.createGain();
      og.gain.value = 0.35;
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + dur + 0.2);
    }
  },

  _mArp(th, part, ev, t) {
    const f = stepFreq(th, ev.degree || 0, part.octave || 0);
    const dur = Math.max(0.08, part.decay || 0.5);
    const o = ctx.createOscillator();
    o.type = part.wave || 'triangle';
    o.frequency.setValueAtTime(f * 1.004, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400 + th.brightness * 2600;
    lp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain * (ev.mul || 1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g);
    this._toMusic(g, part.verb || 0.5);
    o.start(t); o.stop(t + dur + 0.05);
  },

  _mBell(th, part, ev, t) {
    const f = stepFreq(th, ev.degree || 0, part.octave || 1);
    const dur = part.dur || 2.4;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.01;
    o2.detune.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain * (ev.mul || 1), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    o2.connect(g2); g2.connect(g);
    o.connect(g);
    this._toMusic(g, 0.8);
    o.start(t); o.stop(t + dur + 0.05);
    o2.start(t); o2.stop(t + dur + 0.05);
  },

  _mBass(th, part, ev, t, stepDur) {
    const f = stepFreq(th, ev.degree || 0, 0);
    const dur = (part.durSteps || 4) * stepDur;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain * 0.55 * (ev.mul || 1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this._toMusic(g, 0.12);
    o.start(t); o.stop(t + dur + 0.03);
  },

  _mChug(th, part, ev, t) {
    const f = stepFreq(th, ev.degree || 0, 0);
    const dur = part.dur || 0.16;
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(26);
    shaper.oversample = '2x';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800 + th.brightness * 1600, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 62;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain * 0.28 * (ev.mul || 1), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    shaper.connect(lp); lp.connect(hp); hp.connect(g);
    this._toMusic(g, 0.3);
    for (const mul of [1, 1.5, 2]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * mul;
      o.detune.value = aRange(-5, 5);
      const og = ctx.createGain();
      og.gain.value = 0.36;
      o.connect(og); og.connect(shaper);
      o.start(t); o.stop(t + dur + 0.03);
    }
  },

  _mKick(th, part, ev, t) {
    this._musicKick(t, part.gain * 0.55 * (ev.mul || 1));
  },
  /** 효과음용 킥 — BGM 버스가 아니라 효과음 버스로 보낸다(음량 슬라이더가 따로 논다) */
  _sfxKick(t, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    g.connect(sfxBus);
    if (this._voiceNodes) this._voiceNodes.push(g);
    o.start(t); o.stop(t + 0.3);
  },

  _musicKick(t, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g);
    this._toMusic(g, 0.05);
    o.start(t); o.stop(t + 0.26);
  },
  _mSnare(th, part, ev, t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.1;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1700;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(part.gain * 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.28);
    src.start(t); src.stop(t + 0.18);
  },
  _mHat(th, part, ev, t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.2;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(part.gain * 0.16 * (ev.mul || 1), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.08);
    src.start(t); src.stop(t + 0.06);
  },
  _mTom(th, part, ev, t) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, t);
    o.frequency.exponentialRampToValueAtTime(58, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(part.gain * 0.4 * (ev.mul || 1), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    this._toMusic(g, 0.25);
    o.start(t); o.stop(t + 0.3);
  },
  _mHoof(th, part, ev, t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.4;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(part.gain * 0.45, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.18);
    src.start(t); src.stop(t + 0.13);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(part.gain * 0.25, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og);
    this._toMusic(og, 0.1);
    o.start(t); o.stop(t + 0.12);
  },
  _mWind(th, part, ev, t, stepDur) {
    const dur = (part.durSteps || 64) * stepDur;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.6;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    const b = part.band || [500, 1200];
    f.frequency.setValueAtTime(b[0], t);
    f.frequency.linearRampToValueAtTime(b[1], t + dur * 0.5);
    f.frequency.linearRampToValueAtTime(b[0] * 1.2, t + dur);
    f.Q.value = part.q || 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(part.gain * 0.4, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.9);
    src.start(t); src.stop(t + dur + 0.1);
  },
  _mForge(th, part, ev, t, stepDur) {
    const dur = (part.durSteps || 64) * stepDur;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.45;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + 1.2);
    g.gain.exponentialRampToValueAtTime(part.gain * 0.5, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.7);
    src.start(t); src.stop(t + dur + 0.1);
  },
  _mCreak(th, part, ev, t) {
    const dur = part.dur || 0.9;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.9;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    const b = part.band || [1200, 2200];
    f.frequency.setValueAtTime(b[1], t);
    f.frequency.linearRampToValueAtTime(b[0], t + dur);
    f.Q.value = part.q || 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g);
    this._toMusic(g, 0.5);
    src.start(t); src.stop(t + dur + 0.05);
  },
  _mChoir(th, part, ev, t) {
    const dur = (part.durSteps || 14) * (60 / th.bpm / 4);
    const f = stepFreq(th, ev.degree || 0, part.octave || 0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + (part.attack || 0.5));
    g.gain.setValueAtTime(part.gain, t + dur - (part.release || 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 720;
    formant.Q.value = 2.4;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    formant.connect(lp); lp.connect(g);
    this._toMusic(g, 0.9);
    for (const mul of [1, 1.5, 2, 2.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * mul * 2;
      o.detune.value = aRange(-10, 10);
      const og = ctx.createGain();
      og.gain.value = 0.22 / mul;
      o.connect(og); og.connect(formant);
      o.start(t); o.stop(t + dur + 0.1);
    }
  },
  _mWhistle(th, part, ev, t) {
    const dur = part.dur || 1.2;
    const f = stepFreq(th, ev.degree || 0, 2);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * 1.06, t + dur * 0.5);
    o.frequency.linearRampToValueAtTime(f * 0.98, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this._toMusic(g, 0.8);
    o.start(t); o.stop(t + dur + 0.05);
  },
  _mHorn(th, part, ev, t) {
    const dur = part.dur || 0.9;
    const f = stepFreq(th, ev.degree || 0, 1);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.98, t);
    o.frequency.linearRampToValueAtTime(f, t + 0.25);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.linearRampToValueAtTime(1800, t + 0.3);
    lp.frequency.linearRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(part.gain, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g);
    this._toMusic(g, 0.6);
    o.start(t); o.stop(t + dur + 0.05);
  },
  _mAlarm(th, part, ev, t) {
    const f = stepFreq(th, ev.degree || 0, 3);
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      const at = t + i * 0.28;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(part.gain, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      o.connect(g);
      this._toMusic(g, 0.7);
      o.start(at); o.stop(at + 0.22);
    }
  },

  // ============================================================
  // 효과음
  // ============================================================
  /**
   * 소리 게이트 — 실제로 소리를 낼지 '이유'와 함께 판정한다(순수 판정, 검증용).
   * 반환: 'ok' | 'cd' | 'family' | 'global' | 'voices'
   *   voices = 우선순위 목소리 제한(낮은 우선순위가 상한에 걸림)
   */
  gate(name, now, priority) {
    const spec = SFX_CD[name] || 30;
    if (lastPlay.has(name) && now - lastPlay.get(name) < spec) return 'cd';
    const fam = SFX_FAMILY[name];
    if (fam) {
      const max = SFX_FAMILY_MAX[fam] ?? 2;
      if ((familyVoices.get(fam) || 0) >= max) return 'family';
    }
    recentPlays = recentPlays.filter((t) => now - t < SFX_GLOBAL.windowMs);
    if (recentPlays.length >= SFX_GLOBAL.maxPerWindow) return 'global';
    const dec = voiceDecision(priority === undefined ? sfxPriority(name) : priority, activeVoices);
    if (dec.action === 'block') return 'voices';
    return 'ok';
  },

  /** 게이트를 통과한 소리만 낸다. 겹치면 우선순위에 따라 비키거나 조용히 건너뛴다. */
  play(name, opts = {}) {
    if (!ctx || muted) return false;
    if (prefs.sfxMuted && !opts.force) {
      diag.blockedMuted++;
      return false;
    }
    const now = this._clock();
    const prio = opts.priority === undefined ? sfxPriority(name) : opts.priority;
    const why = this.gate(name, now, prio);
    diag.byName[name] = diag.byName[name] || { played: 0, blocked: 0 };
    if (why !== 'ok') {
      if (why === 'cd') diag.blockedCd++;
      else if (why === 'family') diag.blockedFamily++;
      else if (why === 'global') diag.blockedGlobal++;
      else diag.blockedVoices++;
      diag.byName[name].blocked++;
      return false;
    }
    const spec = SPECS[name];
    const method = this['_sfx_' + name];
    if (!spec && !method) return false;

    // 목소리 확보 — 상한이면 낮은 우선순위 목소리를 짧게 줄여 비켜 준다
    const dec = voiceDecision(prio, activeVoices);
    let stolenVoice = null;
    if (dec.action === 'steal' && dec.steal >= 0) {
      stolenVoice = activeVoices.splice(dec.steal, 1)[0];
      diag.stolen++;
      if (stolenVoice && stolenVoice.duck) stolenVoice.duck();
    }

    lastPlay.set(name, now);
    recentPlays.push(now);
    const fam = SFX_FAMILY[name];
    if (fam) {
      const n = (familyVoices.get(fam) || 0) + 1;
      familyVoices.set(fam, n);
      setTimeout(() => {
        const cur = familyVoices.get(fam) || 1;
        if (cur <= 1) familyVoices.delete(fam);
        else familyVoices.set(fam, cur - 1);
      }, 260);
    }

    const nodes = [];
    this._voiceNodes = nodes;
    const voice = { priority: prio, name };
    activeVoices.push(voice);
    diag.played++;
    diag.byPriority[prio] = (diag.byPriority[prio] || 0) + 1;
    diag.byName[name].played++;
    diag.maxConcurrent = Math.max(diag.maxConcurrent, activeVoices.length);

    const dur = this._voiceDuration(name, spec);
    voice.ends = (ctx.currentTime || 0) + dur;
    const timer = setTimeout(() => {
      const i = activeVoices.indexOf(voice);
      if (i >= 0) activeVoices.splice(i, 1);
    }, Math.round((dur + SFX_POLICY.tailGuard) * 1000));
    if (timer && timer.unref) timer.unref();
    voice.duck = () => {
      const t = ctx.currentTime;
      for (const g of nodes) {
        try {
          if (g.gain && g.gain.cancelScheduledValues) {
            g.gain.cancelScheduledValues(t);
            g.gain.setTargetAtTime(0.0001, t, SFX_POLICY.stealFade / 2);
          }
        } catch {}
      }
    };

    const extras = sfxExtras(name);
    try {
      if (spec) this._synth(spec, opts, extras.layers);
      else if (method) {
        method.call(this, opts);
        if (extras.layers.length) this._synthLayers(extras.layers, opts, 0.004);
      }
    } catch {}
    this._voiceNodes = null;
    return true;
  },

  _voiceDuration(name, spec) {
    if (spec && spec.layers) {
      let d = 0;
      for (const L of spec.layers) d = Math.max(d, (L.at || 0) + (L.dur || 0.1));
      return clamp(d + 0.04, 0.1, 2.6);
    }
    return SFX_DUR[name] || 0.4;
  },

  /** 한 효과음의 정규화 정보(검증용) — 정규화 전 게인 합, 적용 배율, 레이어 수 */
  layerPeak(name) {
    const spec = SPECS[name];
    const extras = sfxExtras(name).layers;
    const base = spec && spec.layers ? spec.layers : [];
    const sum = layerGainSum(base) + layerGainSum(extras);
    const scale = sum > SFX_CEILING ? SFX_CEILING / sum : 1;
    return { sum, scale, layers: base.length + extras.length, hasSpec: !!spec };
  },

  /** 합성 정의(layers) 재생 — 무기 확장 레이어와 새 효과음이 함께 쓴다 */
  _synth(spec, opts = {}, extraLayers = null) {
    if (!spec || !spec.layers) return;
    const layers = extraLayers && extraLayers.length ? spec.layers.concat(extraLayers) : spec.layers;
    this._synthLayers(layers, opts, 0);
  },

  _synthLayers(layers, opts = {}, delayBase = 0) {
    const t0 = ctx.currentTime + (opts.delay || 0) + delayBase;
    const pitch = opts.pitch || 1;
    const sum = layerGainSum(layers);
    const norm = sum > SFX_CEILING ? SFX_CEILING / sum : 1;
    const vol = (opts.gain === undefined ? 1 : opts.gain) * norm;
    for (const L of layers) {
      const t = t0 + (L.at || 0);
      if (L.type === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.playbackRate.value = (L.rate || 1) * (L.ratePitch === false ? 1 : pitch);
        const f = ctx.createBiquadFilter();
        f.type = L.filter || 'bandpass';
        f.frequency.setValueAtTime(Math.max(40, (L.band[0] || 1000) * pitch), t);
        f.frequency.exponentialRampToValueAtTime(Math.max(40, (L.band[1] || 500) * pitch), t + L.dur);
        f.Q.value = L.q || 1.2;
        const g = this._env(t, 0.004, L.dur * 0.3, L.dur * 0.7, (L.gain || 0.1) * vol);
        src.connect(f);
        f.connect(g);
        if (L.verb) this._sendVerb(g, L.verb);
        src.start(t);
        src.stop(t + L.dur + 0.05);
      } else if (L.type === 'osc') {
        const o = ctx.createOscillator();
        o.type = L.wave || 'triangle';
        o.frequency.setValueAtTime(Math.max(16, (L.f[0] || 500) * pitch), t);
        o.frequency.exponentialRampToValueAtTime(Math.max(16, (L.f[1] || 200) * pitch), t + L.dur);
        if (L.detune) o.detune.value = L.detune * pitch;
        let node = o;
        if (L.lp) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(L.lp[0], t);
          lp.frequency.exponentialRampToValueAtTime(Math.max(80, L.lp[1]), t + L.dur);
          o.connect(lp);
          node = lp;
        }
        const g = this._env(t, 0.004, L.dur * 0.25, L.dur * 0.75, (L.gain || 0.08) * vol);
        node.connect(g);
        if (L.verb) this._sendVerb(g, L.verb);
        o.start(t);
        o.stop(t + L.dur + 0.06);
      }
    }
  },

  _sendVerb(node, amount) {
    if (!this._sfxVerb || !amount) return;
    const g = ctx.createGain();
    g.gain.value = amount;
    node.connect(g);
    g.connect(this._sfxVerb);
  },

  /** 진단 카운터(검증용) */
  diagnostics() {
    return {
      ...JSON.parse(JSON.stringify(diag)),
      active: activeVoices.length,
      families: Object.fromEntries(familyVoices),
      voices: activeVoices.map((v) => ({ name: v.name, priority: v.priority })),
    };
  },
  resetDiagnostics() {
    diag.played = 0;
    diag.blockedCd = 0;
    diag.blockedFamily = 0;
    diag.blockedGlobal = 0;
    diag.blockedVoices = 0;
    diag.blockedMuted = 0;
    diag.stolen = 0;
    diag.maxConcurrent = 0;
    diag.byName = {};
    diag.byPriority = { 1: 0, 2: 0, 3: 0 };
    lastPlay.clear();
    familyVoices.clear();
    recentPlays = [];
    activeVoices.length = 0;
    return true;
  },

  _env(t, a, hold, r, vol, bus = sfxBus) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    g.gain.setValueAtTime(Math.max(0.0002, vol), t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    g.connect(bus || sfxBus);
    if (this._voiceNodes) this._voiceNodes.push(g);
    return g;
  },

  // ---------- 기존 효과음(합성 개선) ----------
  _sfx_shoot() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.8;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.12);
    f.Q.value = 1.6;
    const g = this._env(t, 0.004, 0.02, 0.1, 0.14);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.16);
  },

  _sfx_hammer() {
    const t = ctx.currentTime;
    [520, 1180, 1720].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * 0.82, t + 0.16);
      const g = this._env(t, 0.003, 0.01, 0.16 - i * 0.03, 0.1 / (i + 1));
      o.connect(g);
      o.start(t);
      o.stop(t + 0.2);
    });
  },

  // 금속 강타 — 낮게 까라앉는 사각파 + 짧은 금속 공명
  _sfx_slam() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.22);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1600, t);
    f.frequency.exponentialRampToValueAtTime(320, t + 0.2);
    const g = this._env(t, 0.004, 0.03, 0.24, 0.26);
    o.connect(f);
    f.connect(g);
    o.start(t);
    o.stop(t + 0.32);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.1;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(900, t);
    nf.frequency.exponentialRampToValueAtTime(260, t + 0.18);
    nf.Q.value = 1.1;
    const ng = this._env(t, 0.003, 0.02, 0.16, 0.14);
    src.connect(nf);
    nf.connect(ng);
    src.start(t);
    src.stop(t + 0.22);
  },

  // 지면 진동 — 아주 낮은 사인 + 저역 노이즈
  _sfx_quake() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(72, t);
    o.frequency.exponentialRampToValueAtTime(26, t + 0.42);
    const g = this._env(t, 0.008, 0.05, 0.42, 0.28);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.52);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.55;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(420, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.35);
    const ng = this._env(t, 0.006, 0.04, 0.3, 0.16);
    src.connect(f);
    f.connect(ng);
    src.start(t);
    src.stop(t + 0.4);
  },

  // 회전하는 금속 날
  _sfx_chakram() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.4;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(1900, t + 0.16);
    f.Q.value = 3.2;
    const g = this._env(t, 0.003, 0.02, 0.12, 0.11);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.18);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1480, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.14);
    const og = this._env(t, 0.004, 0.01, 0.12, 0.07);
    o.connect(og);
    o.start(t);
    o.stop(t + 0.18);
  },

  // 화살이 쏟아지는 소리
  _sfx_arrowRain() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.4;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(1100, t + 0.38);
    f.Q.value = 0.9;
    const g = this._env(t, 0.02, 0.06, 0.3, 0.1);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.42);
    [0.04, 0.13, 0.22].forEach((d, i) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(760 + i * 90, t + d);
      o.frequency.exponentialRampToValueAtTime(320, t + d + 0.05);
      const og = this._env(t + d, 0.002, 0.004, 0.05, 0.045);
      o.connect(og);
      o.start(t + d);
      o.stop(t + d + 0.08);
    });
  },

  // 파열(서릿폭발): 얼음 파쇄 + 냉기 파동
  _sfx_frostburst() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.7;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(5200, t + 0.26);
    const g = this._env(t, 0.004, 0.05, 0.3, 0.13);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.4);
    [0, 0.035, 0.08].forEach((d, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(2400 - i * 260, t + d);
      o.frequency.exponentialRampToValueAtTime(1200 - i * 120, t + d + 0.12);
      const og = this._env(t + d, 0.002, 0.005, 0.12, 0.05);
      o.connect(og);
      o.start(t + d);
      o.stop(t + d + 0.16);
    });
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(190, t);
    b.frequency.exponentialRampToValueAtTime(90, t + 0.34);
    const bg = this._env(t, 0.01, 0.06, 0.3, 0.08);
    b.connect(bg);
    b.start(t);
    b.stop(t + 0.4);
  },

  // 히드라 설치음
  _sfx_hydra() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.3);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1500, t);
    lp.frequency.exponentialRampToValueAtTime(600, t + 0.3);
    const g = this._env(t, 0.01, 0.04, 0.26, 0.1);
    o.connect(lp);
    lp.connect(g);
    o.start(t);
    o.stop(t + 0.34);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(900, t);
    nf.Q.value = 1.2;
    const ng = this._env(t, 0.02, 0.03, 0.22, 0.07);
    src.connect(nf);
    nf.connect(ng);
    src.start(t);
    src.stop(t + 0.3);
  },

  // 히드라 화염탄 발사음
  _sfx_hydraSpit() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.9;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(800, t + 0.14);
    f.Q.value = 1.4;
    const g = this._env(t, 0.003, 0.015, 0.11, 0.085);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.16);
  },

  _sfx_freeze() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(6200, t + 0.3);
    const g = this._env(t, 0.01, 0.06, 0.26, 0.1);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.36);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1320, t);
    o.frequency.exponentialRampToValueAtTime(2100, t + 0.2);
    const og = this._env(t, 0.01, 0.02, 0.2, 0.06);
    o.connect(og);
    o.start(t);
    o.stop(t + 0.26);
  },

  _sfx_bolt() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.4;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(1200, t + 0.18);
    f.Q.value = 3;
    const g = this._env(t, 0.002, 0.01, 0.14, 0.16);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.2);
    // 천둥 꼬리 — 방전 뒤 낮게 깔리는 울림(번개 특성)
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t + 0.03);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.34);
    const og = this._env(t + 0.03, 0.02, 0.06, 0.32, 0.06);
    o.connect(og);
    o.start(t + 0.03);
    o.stop(t + 0.4);
  },

  _sfx_spear() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.2);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1200;
    const g = this._env(t, 0.004, 0.02, 0.2, 0.11);
    o.connect(f);
    f.connect(g);
    o.start(t);
    o.stop(t + 0.26);
  },

  _sfx_meteor() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    const g = this._env(t, 0.01, 0.05, 0.55, 0.3);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.62);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(140, t + 0.5);
    const ng = this._env(t, 0.01, 0.04, 0.5, 0.16);
    src.connect(f);
    f.connect(ng);
    src.start(t);
    src.stop(t + 0.6);
  },

  // 일반 몹 피격 — 세 가지 결(살점·뼈·쇳)을 연출 난수로 고른다. 같은 소리가 반복되지 않는다.
  _sfx_hit(opts = {}) {
    const t = ctx.currentTime;
    const v = aRand();
    const gmul = (opts.gain === undefined ? 1 : opts.gain);
    if (v < 0.5) {
      // 살점
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.playbackRate.value = aRange(0.85, 1.15);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(aRange(1100, 1600), t);
      f.frequency.exponentialRampToValueAtTime(300, t + 0.08);
      const g = this._env(t, 0.002, 0.005, 0.075, 0.3 * gmul);
      src.connect(f); f.connect(g);
      src.start(t); src.stop(t + 0.1);
    } else if (v < 0.82) {
      // 뼈
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(aRange(620, 820), t);
      o.frequency.exponentialRampToValueAtTime(240, t + 0.05);
      const g = this._env(t, 0.002, 0.004, 0.05, 0.26 * gmul);
      o.connect(g);
      o.start(t); o.stop(t + 0.08);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.playbackRate.value = 1.6;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 2400;
      nf.Q.value = 2.4;
      const ng = this._env(t, 0.001, 0.004, 0.04, 0.16 * gmul);
      src.connect(nf); nf.connect(ng);
      src.start(t); src.stop(t + 0.06);
    } else {
      // 쇳(정예·기계)
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(aRange(1400, 1800), t);
      o.frequency.exponentialRampToValueAtTime(560, t + 0.06);
      const g = this._env(t, 0.001, 0.004, 0.06, 0.18 * gmul);
      o.connect(g);
      o.start(t); o.stop(t + 0.09);
    }
  },

  _sfx_crit() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(760, t);
    o.frequency.exponentialRampToValueAtTime(220, t + 0.1);
    const g = this._env(t, 0.002, 0.005, 0.1, 0.16);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.13);
    // 금속이 갈라지는 고역 + 짧은 저역
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.6;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(6200, t);
    f.frequency.exponentialRampToValueAtTime(2800, t + 0.1);
    f.Q.value = 4;
    const ng = this._env(t, 0.001, 0.004, 0.1, 0.1);
    src.connect(f); f.connect(ng);
    src.start(t); src.stop(t + 0.12);
  },

  // 몹 사망 — 세 가지 결(재·뼈·흙). 45ms 간격으로 연속 처치되어도 리듬만 남는다.
  _sfx_kill() {
    const t = ctx.currentTime;
    const v = aRand();
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = v < 0.5 ? 0.7 : v < 0.8 ? 1.1 : 0.5;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(v < 0.5 ? 300 : v < 0.8 ? 900 : 520, t);
    f.frequency.exponentialRampToValueAtTime(v < 0.5 ? 120 : 200, t + 0.16);
    f.Q.value = v < 0.8 ? 1.1 : 0.8;
    const g = this._env(t, 0.004, 0.01, 0.15, 0.3);
    src.connect(f); f.connect(g);
    src.start(t); src.stop(t + 0.2);
    if (v >= 0.5) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(v < 0.8 ? 220 : 160, t);
      o.frequency.exponentialRampToValueAtTime(v < 0.8 ? 90 : 70, t + 0.14);
      const og = this._env(t, 0.004, 0.008, 0.13, 0.13);
      o.connect(og);
      o.start(t); o.stop(t + 0.18);
    }
  },

  // 보석·금화 — 콤보가 오르면 음이 올라간다(두 성분)
  _sfx_gem(opts = {}) {
    const t = ctx.currentTime;
    const base = 880 * (1 + Math.min(0.5, (opts.combo || 0) * 0.03));
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.07);
    const g = this._env(t, 0.003, 0.01, 0.1, 0.16);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.14);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(base * 2.01, t + 0.02);
    const g2 = this._env(t + 0.02, 0.003, 0.008, 0.08, 0.06);
    o2.connect(g2);
    o2.start(t + 0.02);
    o2.stop(t + 0.12);
  },

  _sfx_heal() {
    const t = ctx.currentTime;
    [523, 659, 784].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      const g = this._env(t + i * 0.06, 0.01, 0.05, 0.2, 0.08);
      o.connect(g);
      this._sendVerb(g, 0.5);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.3);
    });
  },

  _sfx_magnet() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(1200, t + 0.45);
    const g = this._env(t, 0.02, 0.1, 0.4, 0.1);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.55);
  },

  _sfx_bomb() {
    const t = ctx.currentTime;
    this._sfxKick(t, 0.9);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.6);
    const g = this._env(t, 0.005, 0.05, 0.6, 0.3);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.7);
    // 폭발 뒤 낮게 남는 울림
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(48, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(24, t + 0.9);
    const og = this._env(t + 0.05, 0.02, 0.1, 0.8, 0.1);
    o.connect(og);
    this._sendVerb(og, 0.4);
    o.start(t + 0.05);
    o.stop(t + 1.0);
  },

  _sfx_levelup() {
    const t = ctx.currentTime;
    [392, 523.3, 659.3, 784, 1046.5].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = fr;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 4200;
      const g = this._env(t + i * 0.07, 0.01, 0.06, 0.4, 0.12);
      o.connect(f);
      f.connect(g);
      this._sendVerb(g, 0.6);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.5);
    });
    // 아래에서 받쳐 주는 저음 — '커졌다'는 무게
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(65, t + 0.6);
    const g = this._env(t, 0.01, 0.05, 0.55, 0.1);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.7);
  },

  _sfx_evolve() {
    const t = ctx.currentTime;
    [130.8, 196, 261.6, 392, 523.3, 784].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr * 0.98, t);
      o.frequency.linearRampToValueAtTime(fr, t + 0.5);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(5400, t + 0.6);
      const g = this._env(t + i * 0.04, 0.12, 0.3, 0.7, 0.065);
      o.connect(f);
      f.connect(g);
      this._sendVerb(g, 0.7);
      o.start(t + i * 0.04);
      o.stop(t + i * 0.04 + 1.15);
    });
    // 초월의 '한 겹' — 반짝이는 고역
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.2;
    const nf = ctx.createBiquadFilter();
    nf.type = 'highpass';
    nf.frequency.setValueAtTime(3000, t);
    nf.frequency.exponentialRampToValueAtTime(8000, t + 0.8);
    const ng = this._env(t, 0.2, 0.2, 0.8, 0.045);
    src.connect(nf); nf.connect(ng);
    this._sendVerb(ng, 0.8);
    src.start(t); src.stop(t + 1.2);
  },

  _sfx_chest() {
    const t = ctx.currentTime;
    // 걸쇠가 열리는 짧은 금속음
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.06);
    const og = this._env(t, 0.002, 0.006, 0.07, 0.05);
    o.connect(og);
    o.start(t); o.stop(t + 0.1);
    // 금빛이 쏟아지는 화음
    [523.3, 659.3, 784, 1046.5, 1318.5].forEach((fr, i) => {
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = fr;
      const g = this._env(t + 0.05 + i * 0.05, 0.004, 0.04, 0.5, 0.085);
      o2.connect(g);
      this._sendVerb(g, 0.7);
      o2.start(t + 0.05 + i * 0.05);
      o2.stop(t + 0.05 + i * 0.05 + 0.65);
    });
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(140, t);
    b.frequency.exponentialRampToValueAtTime(70, t + 0.3);
    const bg = this._env(t, 0.01, 0.04, 0.3, 0.07);
    b.connect(bg);
    b.start(t); b.stop(t + 0.36);
  },

  _sfx_boss() {
    const t = ctx.currentTime;
    [55, 82.4, 110].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr, t);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(300, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 0.6);
      const g = this._env(t, 0.15, 0.4, 0.9, 0.14 / (i + 1));
      o.connect(f);
      f.connect(g);
      this._sendVerb(g, 0.8);
      o.start(t);
      o.stop(t + 1.5);
    });
    this._sfxKick(t + 0.02, 0.7);
    // 멀리서 답하는 종 — '무언가 깨어났다'
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.value = 146.8;
    const bg = this._env(t + 0.3, 0.02, 0.3, 1.4, 0.09);
    b.connect(bg);
    this._sendVerb(bg, 0.9);
    b.start(t + 0.3); b.stop(t + 1.8);
  },

  _sfx_hurt() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.18);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = this._env(t, 0.003, 0.02, 0.18, 0.16);
    o.connect(f);
    f.connect(g);
    o.start(t);
    o.stop(t + 0.24);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.2;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 600;
    nf.Q.value = 1.4;
    const ng = this._env(t, 0.002, 0.01, 0.14, 0.06);
    src.connect(nf); nf.connect(ng);
    src.start(t); src.stop(t + 0.18);
  },

  _sfx_die() {
    const t = ctx.currentTime;
    [160, 120, 80, 55].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr, t + i * 0.16);
      o.frequency.exponentialRampToValueAtTime(fr * 0.6, t + i * 0.16 + 0.5);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1200;
      const g = this._env(t + i * 0.16, 0.02, 0.15, 0.6, 0.12);
      o.connect(f);
      f.connect(g);
      this._sendVerb(g, 0.8);
      o.start(t + i * 0.16);
      o.stop(t + i * 0.16 + 0.85);
    });
    // 마지막 숨 — 아주 낮게 깔리는 소리
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(44, t);
    b.frequency.exponentialRampToValueAtTime(22, t + 1.2);
    const bg = this._env(t, 0.2, 0.3, 1.1, 0.12);
    b.connect(bg);
    b.start(t); b.stop(t + 1.6);
  },

  _sfx_click() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(560, t + 0.05);
    const g = this._env(t, 0.002, 0.005, 0.06, 0.1);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.09);
    // 나무를 두드리는 아주 짧은 고역
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 2.8;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3600;
    f.Q.value = 5;
    const ng = this._env(t, 0.001, 0.002, 0.03, 0.02);
    src.connect(f); f.connect(ng);
    src.start(t); src.stop(t + 0.04);
  },

  // 보스 패턴 예고 — 두 번 울리는 사이렌 + 낮은 타격 + 위로 차오르는 노이즈
  _sfx_warn() {
    const t = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(i ? 440 : 330, t + i * 0.22);
      o.frequency.linearRampToValueAtTime(i ? 520 : 300, t + i * 0.22 + 0.14);
      const g = this._env(t + i * 0.22, 0.01, 0.06, 0.12, 0.07);
      o.connect(g);
      o.start(t + i * 0.22);
      o.stop(t + i * 0.22 + 0.22);
    }
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(90, t);
    b.frequency.exponentialRampToValueAtTime(42, t + 0.4);
    const bg = this._env(t, 0.01, 0.05, 0.4, 0.1);
    b.connect(bg);
    b.start(t); b.stop(t + 0.5);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1.1;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(400, t);
    nf.frequency.exponentialRampToValueAtTime(2400, t + 0.5);
    nf.Q.value = 1.8;
    const ng = this._env(t, 0.02, 0.06, 0.42, 0.055);
    src.connect(nf); nf.connect(ng);
    src.start(t); src.stop(t + 0.55);
  },
};

// ---------- BGM 파트 → 스텝 인덱스(테마당 한 번) ----------
const themeIndexCache = new Map();
function themeEventIndex(theme) {
  let m = themeIndexCache.get(theme.id);
  if (m) return m;
  m = new Map();
  for (const part of theme.parts) {
    for (const ev of part.events) {
      if (!m.has(ev.step)) m.set(ev.step, []);
      m.get(ev.step).push({ part, ev });
    }
  }
  themeIndexCache.set(theme.id, m);
  return m;
}

const MUSIC_INSTR = {
  drone: Audio._mDrone,
  pad: Audio._mPad,
  arp: Audio._mArp,
  bell: Audio._mBell,
  bass: Audio._mBass,
  chug: Audio._mChug,
  kick: Audio._mKick,
  snare: Audio._mSnare,
  hat: Audio._mHat,
  tom: Audio._mTom,
  hoof: Audio._mHoof,
  wind: Audio._mWind,
  forge: Audio._mForge,
  creak: Audio._mCreak,
  choir: Audio._mChoir,
  whistle: Audio._mWhistle,
  horn: Audio._mHorn,
  alarm: Audio._mAlarm,
};

export const MUSIC_KINDS = Object.keys(MUSIC_INSTR);
export { MUSIC_THEMES };
