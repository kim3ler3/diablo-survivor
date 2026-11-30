// 디아블로 서바이버 — Web Audio API 로 만든 다크 판타지 BGM · 효과음
// 외부 음원 없이 오실레이터/노이즈/웨이브셰이퍼로 합성한다.
// · AudioContext 는 첫 사용자 제스처에서만 만든다(모바일 자동재생 정책)
// · 음소거는 localStorage 에 저장
// · 효과음은 종류별 쿨다운 + 동시 발음 수 제한으로 겹칠 때 지저분해지지 않게 한다
// · v2.8.6 PHASE E — 무기 18종에 각자의 효과음을 준다(SFX_SPEC). 같은 계열이 몰릴 때는
//   계열별 동시 발음 상한과 120ms 창 전체 상한으로 소리가 뭉개지지 않게 막는다.
import { SFX_SPEC, SFX_FAMILY_MAX, SFX_GLOBAL } from './fx.js';

const STORE_KEY = 'diablo-survivor-muted';

let ctx = null;
let master = null;
let limiter = null;
let musicBus = null;
let sfxBus = null;
let reverb = null;
let noiseBuf = null;
let muted = readMuted();
let started = false;

let musicMode = null; // 'battle' | 'boss' | null
let step = 0;
let nextNoteTime = 0;
let schedulerTimer = null;
let intensity = 0;

// 효과음 종류별 최소 간격(ms)
const SFX_CD = {
  shoot: 55,
  hammer: 90,
  freeze: 120,
  bolt: 90,
  spear: 80,
  meteor: 140,
  hit: 38,
  crit: 70,
  kill: 45,
  gem: 55,
  heal: 120,
  magnet: 200,
  bomb: 250,
  levelup: 300,
  evolve: 500,
  chest: 300,
  boss: 800,
  hurt: 220,
  die: 900,
  click: 40,
  warn: 900,
  slam: 120,
  quake: 130,
  chakram: 110,
  arrowRain: 220,
  // v2.8.3 — 파열(서릿폭발) · 히드라(설치·발사)
  frostburst: 150,
  hydra: 140,
  hydraSpit: 110,
};
// v2.8.6 PHASE E — 무기별 효과음의 최소 간격(SFX_SPEC.cd)과 계열 묶음.
// 기존 이름(shoot·meteor·hydra …)의 값은 그대로 두고 새 이름만 채운다.
const SFX_FAMILY = {};
for (const [name, spec] of Object.entries(SFX_SPEC)) {
  if (SFX_CD[name] === undefined) SFX_CD[name] = spec.cd || 90;
  if (spec.family) SFX_FAMILY[name] = spec.family;
}

const lastPlay = new Map();
const activeVoices = [];
const muteListeners = new Set();
// 계열별 동시 발음 수 / 최근 발음 시각(전체 창 상한 계산용)
const familyVoices = new Map();
let recentPlays = [];
// 진단 카운터 — 검증 스크립트가 '중첩 방지가 실제로 걸렸는지'를 읽는다
const diag = { played: 0, blockedCd: 0, blockedFamily: 0, blockedGlobal: 0, blockedVoices: 0, maxConcurrent: 0, byName: {} };

function readMuted() {
  try {
    return localStorage.getItem(STORE_KEY) === '1';
  } catch {
    return false;
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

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
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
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

export const Audio = {
  get ready() {
    return !!ctx;
  },
  get isMuted() {
    return muted;
  },
  init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 24;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;

    reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse();
    const wet = ctx.createGain();
    wet.gain.value = 0.32;

    musicBus = ctx.createGain();
    musicBus.gain.value = 0.55;
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.85;

    musicBus.connect(limiter);
    sfxBus.connect(limiter);
    const verbSend = ctx.createGain();
    verbSend.gain.value = 0.5;
    verbSend.connect(reverb);
    reverb.connect(wet);
    wet.connect(limiter);

    limiter.connect(master);
    master.connect(ctx.destination);

    noiseBuf = makeNoiseBuffer();
    // 리버브로 보내는 공용 센드
    this._verb = verbSendGuess(verbSend);
    return ctx;
  },
  resume() {
    if (!ctx) this.init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  },
  setMuted(v) {
    muted = !!v;
    try {
      localStorage.setItem(STORE_KEY, muted ? '1' : '0');
    } catch {}
    if (master) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(muted ? 0 : 0.9, t, 0.05);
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

  // ---------- BGM ----------
  startMusic(mode = 'battle') {
    if (!ctx) this.init();
    if (!ctx) return;
    musicMode = mode;
    if (schedulerTimer) return;
    step = 0;
    nextNoteTime = ctx.currentTime + 0.08;
    schedulerTimer = setInterval(() => this._schedule(), 60);
    this._schedule();
  },
  stopMusic() {
    musicMode = null;
    if (schedulerTimer) clearInterval(schedulerTimer);
    schedulerTimer = null;
  },
  setMusicMode(mode) {
    if (musicMode === mode) return;
    if (!mode) {
      this.stopMusic();
      return;
    }
    this.startMusic(mode);
  },
  setIntensity(v) {
    intensity = clamp(v, 0, 1);
  },
  _schedule() {
    if (!ctx || !musicMode) return;
    const bpm = musicMode === 'boss' ? 104 : 88;
    const stepDur = 60 / bpm / 4; // 16분음표
    while (nextNoteTime < ctx.currentTime + 0.24) {
      this._playStep(step, nextNoteTime, stepDur);
      step = (step + 1) % 64;
      nextNoteTime += stepDur;
    }
  },
  _playStep(s, t, dur) {
    const boss = musicMode === 'boss';
    const bar = Math.floor(s / 16) % 4;
    const beat = s % 16;

    // 저음 드론 (한 마디 유지)
    if (beat === 0 && bar % 2 === 0) {
      this._drone(t, dur * 16, boss ? 36.7 : 49);
    }
    // 다크 기타 파워코드 처킹
    const chugPattern = boss ? [0, 3, 6, 8, 11, 14] : [0, 4, 6, 10, 12];
    if (chugPattern.includes(beat)) {
      const root = boss ? 41.2 : 49; // E1 / G1 대역
      const chord = [root, root * 1.4983, root * 2];
      const accent = beat === 0 || beat === 8 ? 1 : 0.62;
      this._guitar(t, chord, 0.2 + 0.1 * accent, accent * (0.55 + intensity * 0.3));
    }
    // 베이스
    if (beat === 0 || beat === 8) {
      this._bass(t, boss ? 41.2 : 49, dur * 6, 0.35);
    } else if (beat === 6 || beat === 14) {
      this._bass(t, boss ? 41.2 : 49, dur * 2, 0.22);
    }
    // 드럼
    if (beat === 0 || beat === 8) this._kick(t, boss ? 1.0 : 0.85);
    if (beat === 6 || beat === 14) this._kick(t, 0.45);
    if (beat === 4 || beat === 12) this._snare(t, 0.5 + intensity * 0.2);
    if (beat % 2 === 0) this._hat(t, beat % 4 === 2 ? 0.16 : 0.09);
    // 음산한 종소리 / 리드
    if (bar === 3 && (beat === 0 || beat === 6)) {
      const notes = boss ? [146.8, 155.6, 174.6] : [196, 233.1, 174.6, 146.8];
      this._bell(t, notes[(step >> 4) % notes.length], 1.6, 0.16);
    }
    if (boss && beat === 12 && bar % 2 === 1) {
      this._bell(t, 110, 2.2, 0.12);
    }
  },

  _drone(t, dur, freq) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.8);
    g.gain.setValueAtTime(0.09, t + dur - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq * 6;
    f.Q.value = 3;
    g.connect(f);
    f.connect(musicBus);
    f.connect(this._verb);
    [freq, freq * 1.005, freq * 0.5].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'sine' : 'sawtooth';
      o.frequency.value = fr;
      const og = ctx.createGain();
      og.gain.value = i === 2 ? 0.5 : 0.28;
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + dur + 0.1);
    });
  },

  _guitar(t, freqs, dur, vol) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.22, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(30);
    shaper.oversample = '2x';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    lp.Q.value = 1.2;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 70;
    shaper.connect(lp);
    lp.connect(hp);
    hp.connect(g);
    g.connect(musicBus);
    g.connect(this._verb);
    freqs.forEach((fr) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr * 1.01, t);
      o.frequency.exponentialRampToValueAtTime(fr, t + 0.05);
      const og = ctx.createGain();
      og.gain.value = 0.4;
      o.connect(og);
      og.connect(shaper);
      o.start(t);
      o.stop(t + dur + 0.02);
    });
  },

  _bass(t, freq, dur, vol) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(musicBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  },

  _bell(t, freq, dur, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    o2.connect(g2);
    g2.connect(g);
    o.connect(g);
    g.connect(musicBus);
    g.connect(this._verb);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  },

  _kick(t, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g);
    g.connect(musicBus);
    o.start(t);
    o.stop(t + 0.25);
  },

  _snare(t, vol) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    src.connect(f);
    f.connect(g);
    g.connect(musicBus);
    src.start(t);
    src.stop(t + 0.2);
  },

  _hat(t, vol) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(f);
    f.connect(g);
    g.connect(musicBus);
    src.start(t);
    src.stop(t + 0.06);
  },

  // ---------- 효과음 ----------
  /**
   * 소리 게이트 — 실제로 소리를 낼지 '이유'와 함께 판정한다(순수 함수, 검증용).
   * 반환: 'ok' | 'cd'(같은 소리 최소 간격) | 'family'(계열 동시 발음 상한)
   *       | 'global'(전체 120ms 창 상한) | 'voices'(전체 동시 발음 상한)
   */
  gate(name, now) {
    const spec = SFX_CD[name] || 30;
    if (lastPlay.has(name) && now - lastPlay.get(name) < spec) return 'cd';
    const fam = SFX_FAMILY[name];
    if (fam) {
      const max = SFX_FAMILY_MAX[fam] ?? 2;
      if ((familyVoices.get(fam) || 0) >= max) return 'family';
    }
    if (activeVoices.length > SFX_GLOBAL.maxVoices) return 'voices';
    recentPlays = recentPlays.filter((t) => now - t < SFX_GLOBAL.windowMs);
    if (recentPlays.length >= SFX_GLOBAL.maxPerWindow) return 'global';
    return 'ok';
  },

  /** 게이트를 통과한 소리만 낸다. 같은 소리·같은 계열·전체 창이 겹치면 조용히 건너뛴다. */
  play(name, opts = {}) {
    if (!ctx || muted) return false;
    const now = performance.now();
    const why = this.gate(name, now);
    diag.byName[name] = diag.byName[name] || { played: 0, blocked: 0 };
    if (why !== 'ok') {
      if (why === 'cd') diag.blockedCd++;
      else if (why === 'family') diag.blockedFamily++;
      else if (why === 'global') diag.blockedGlobal++;
      else diag.blockedVoices++;
      diag.byName[name].blocked++;
      return false;
    }
    const fn = this['_sfx_' + name] || (SFX_SPEC[name] ? this._synth : null);
    if (!fn) return false;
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
    const voice = { ends: ctx.currentTime + 1.4 };
    activeVoices.push(voice);
    diag.played++;
    diag.byName[name].played++;
    diag.maxConcurrent = Math.max(diag.maxConcurrent, activeVoices.length);
    setTimeout(() => {
      const i = activeVoices.indexOf(voice);
      if (i >= 0) activeVoices.splice(i, 1);
    }, 1500);
    try {
      if (fn === this._synth) fn.call(this, SFX_SPEC[name], opts);
      else fn.call(this, opts);
    } catch {}
    return true;
  },

  /** 무기별 효과음 합성기 — SFX_SPEC 의 layer 목록을 그대로 소리로 만든다 */
  _synth(spec, opts = {}) {
    if (!spec || !spec.layers) return;
    const t = ctx.currentTime + (opts.delay || 0);
    const pitch = opts.pitch || 1;
    const vol = (opts.gain || 1) * (spec.gain || 1);
    for (const L of spec.layers) {
      if (L.type === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.playbackRate.value = L.rate || 1;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime((L.band[0] || 1000) * pitch, t);
        f.frequency.exponentialRampToValueAtTime(Math.max(60, (L.band[1] || 500) * pitch), t + L.dur);
        f.Q.value = L.q || 1.2;
        const g = this._env(t, 0.004, L.dur * 0.3, L.dur * 0.7, (L.gain || 0.1) * vol);
        src.connect(f);
        f.connect(g);
        src.start(t);
        src.stop(t + L.dur + 0.05);
      } else if (L.type === 'osc') {
        const o = ctx.createOscillator();
        o.type = L.wave || 'triangle';
        o.frequency.setValueAtTime((L.f[0] || 500) * pitch, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, (L.f[1] || 200) * pitch), t + L.dur);
        if (L.detune) o.detune.value = L.detune;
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
        o.start(t);
        o.stop(t + L.dur + 0.06);
      }
    }
  },

  /** 진단 카운터(검증용) */
  diagnostics() {
    return { ...diag, byName: JSON.parse(JSON.stringify(diag.byName)), active: activeVoices.length, families: Object.fromEntries(familyVoices) };
  },
  resetDiagnostics() {
    diag.played = 0;
    diag.blockedCd = 0;
    diag.blockedFamily = 0;
    diag.blockedGlobal = 0;
    diag.blockedVoices = 0;
    diag.maxConcurrent = 0;
    diag.byName = {};
    lastPlay.clear();
    familyVoices.clear();
    recentPlays = [];
    return true;
  },

  _env(t, a, hold, r, vol, bus = sfxBus) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    g.connect(bus);
    return g;
  },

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

  // 금속 강타 — 낮게 까라앉는 사각파 + 짧은 금속 공명(선조의 망치·결정타)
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

  // 지면 진동 — 아주 낮은 사인 + 저역 노이즈(대지 강타·발 구르기)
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

  // 회전하는 금속 날 — 높은 대역 노이즈가 짧게 쏙 들어가며 돌아가는 느낌(회전 표창)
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

  // 화살이 쏟아지는 소리 — 위에서 내려오는 노이즈 + 짧은 톡톡(화살비)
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

  // v2.8.3 — 파열(서릿폭발): 날카로운 얼음 깨짐 + 낮게 퍼지는 냉기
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
    // 유리 깨짐 같은 짧은 고음 3개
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
    // 낮게 깔리는 냉기 웅웅
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.setValueAtTime(190, t);
    b.frequency.exponentialRampToValueAtTime(90, t + 0.34);
    const bg = this._env(t, 0.01, 0.06, 0.3, 0.08);
    b.connect(bg);
    b.start(t);
    b.stop(t + 0.4);
  },

  // v2.8.3 — 히드라 설치음(낮게 부뜨는 불씨)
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

  // v2.8.3 — 히드라 화염탄 발사음(짧은 휙 + 불티)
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

  _sfx_hit() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.08);
    const g = this._env(t, 0.002, 0.005, 0.07, 0.09);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.1);
  },

  _sfx_crit() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(760, t);
    o.frequency.exponentialRampToValueAtTime(220, t + 0.1);
    const g = this._env(t, 0.002, 0.005, 0.1, 0.08);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.13);
  },

  _sfx_kill() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.7;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.16);
    const g = this._env(t, 0.004, 0.01, 0.15, 0.1);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.2);
  },

  _sfx_gem() {
    const t = ctx.currentTime;
    const base = 880 * (1 + Math.min(0.5, (opts_combo() || 0) * 0.03));
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.07);
    const g = this._env(t, 0.003, 0.01, 0.1, 0.07);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.14);
  },

  _sfx_heal() {
    const t = ctx.currentTime;
    [523, 659, 784].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      const g = this._env(t + i * 0.06, 0.01, 0.05, 0.2, 0.08);
      o.connect(g);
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
    this._kick(t, 1.6);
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
  },

  _sfx_levelup() {
    const t = ctx.currentTime;
    [392, 523.3, 659.3, 784].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = fr;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 4000;
      const g = this._env(t + i * 0.075, 0.01, 0.06, 0.4, 0.13);
      o.connect(f);
      f.connect(g);
      g.connect(this._verb);
      o.start(t + i * 0.075);
      o.stop(t + i * 0.075 + 0.5);
    });
  },

  _sfx_evolve() {
    const t = ctx.currentTime;
    [130.8, 196, 261.6, 392, 523.3].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(fr * 0.98, t);
      o.frequency.linearRampToValueAtTime(fr, t + 0.5);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(5200, t + 0.6);
      const g = this._env(t + i * 0.04, 0.12, 0.3, 0.7, 0.07);
      o.connect(f);
      f.connect(g);
      g.connect(this._verb);
      o.start(t + i * 0.04);
      o.stop(t + i * 0.04 + 1.15);
    });
  },

  _sfx_chest() {
    const t = ctx.currentTime;
    [523.3, 659.3, 784, 1046.5].forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      const g = this._env(t + i * 0.05, 0.004, 0.04, 0.5, 0.1);
      o.connect(g);
      g.connect(this._verb);
      o.start(t + i * 0.05);
      o.stop(t + i * 0.05 + 0.65);
    });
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
      g.connect(this._verb);
      o.start(t);
      o.stop(t + 1.5);
    });
    this._kick(t + 0.02, 1.4);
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
      g.connect(this._verb);
      o.start(t + i * 0.16);
      o.stop(t + i * 0.16 + 0.85);
    });
  },

  _sfx_click() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(560, t + 0.05);
    const g = this._env(t, 0.002, 0.005, 0.06, 0.05);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.09);
  },

  _sfx_warn() {
    const t = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = i ? 440 : 330;
      const g = this._env(t + i * 0.22, 0.01, 0.06, 0.12, 0.07);
      o.connect(g);
      o.start(t + i * 0.22);
      o.stop(t + i * 0.22 + 0.22);
    }
  },
};

function opts_combo() {
  return window.__ds?.game?.gemCombo || 0;
}

function verbSendGuess(v) {
  return v;
}
