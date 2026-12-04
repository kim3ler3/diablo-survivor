// 다크 서바이버스 — 게임 코어 (상태 · 스폰 · 전투 · 픽업 · 레벨업)
import { HEROES, WEAPONS, PASSIVES, PASSIVE_IDS, MOBS, BOSSES, STAGES, WORLD, xpNeededFor, normalizeLevelMode, GROWTH_STEPS, GROWTH_CURVE_K, weaponsFor, DIFFICULTIES, DEFAULT_DIFFICULTY, difficultyById, heroById, isHeroEnabled, isWeaponEnabled, MAX_WEAPONS, DEFAULT_HERO_ID, pickStageMob, stagePressure } from './data.js';
import { Audio } from './audio.js';
import { createWeapon, updateWeapon, weaponStats, resetWeaponRuntime } from './weapons.js';
import { FX, WEAPON_FX, HIT_FEEDBACK, classifyHitEvent, feedbackSpec, readFxPrefs, writeFxPrefs, fxShakeScale, fxRand, fxRandRange } from './fx.js';
import { EnemyGrid, CandidatePool, byId } from './spatial.js';
// PROJECT 2 PHASE B — 영구 강화 수치는 stats.js 한 곳에서만 정한다(계정 화면과 전투가 같은 곡선을 쓴다)
import { statMul, damageTakenMul, damageReductionPct as defReductionPct, MAX_UPGRADE } from './stats.js';
import { ATTACK_HOLD, DEATH_HOLD, WALK_PHASE_RATE, heroSheets } from './sprites.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- 데미지 텍스트 표시 규칙 (v2.4) ----------
// 모드: full(전체) · brief(간략, 기본) · off(표시 끄기)
const DMG_MODES = ['full', 'brief', 'off'];
const DMG_CAP = { full: 96, brief: 44 };
// 같은 대상에게 짧은 시간 안에 다시 들어온 일반 피해는 새 객체 대신 기존 숫자에 더한다(game time 기준)
const DMG_MERGE = { normal: 0.26, dot: 0.62, chain: 0.3 };

let ENTITY_ID = 1;
// 한 판 식별자 — 정산(runId) 중복 지급 방지의 기준. 한 판에 하나만 만든다.
let RUN_SEQ = 0;

// v2.8.7 PHASE F — 밀집 완화 격자 크기(56px). 월드 경계를 살짝 넘는 좌표도 버킷 안으로 클램프한다.
const SEP_CELL = 56;
const SEP_COLS = Math.ceil(WORLD.w / SEP_CELL) + 2;
const SEP_ROWS = Math.ceil(WORLD.h / SEP_CELL) + 2;

// v2.5 — 보스 공격 후 빈틈(recovery) 동안 받는 피해 배율
const BOSS_RECOVER_VULN = 1.25;

// v2.8.4 — 보스 CC(기절·빙결) 배율. 보스 패턴(전조→발동→빈틈)은 멈추지 않아야 하므로
// 장판·투사체가 거는 빙결도 보스에게는 짧게만 건다(발 구르기 bossStunMul 0.25와 같은 기준).
const BOSS_CC_MUL = 0.25;

// '#rrggbb' → 'r,g,b' (캔버스 rgba() 문자열용)
function hexRgb(hex) {
  const h = String(hex || '#ff8a5c').replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(v, 16);
  if (Number.isNaN(n)) return '255,138,92';
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

export class Game {
  constructor(renderer, hooks = {}) {
    this.renderer = renderer;
    this.hooks = hooks;
    this.phase = 'menu';
    this.speed = 1;
    this.w = 390;
    this.h = 844;
    this.cam = { x: 0, y: 0, shake: 0 };
    // 카메라 줌 — 기본 0.5 = 기존 1.0 대비 시야 2배(가로·세로). 핀치/휠/버튼으로 0.35~1.15 조절.
    this.zoom = 0.5;
    this.zoomTarget = 0.5;
    this.zoomMin = 0.35;
    this.zoomMax = 1.15;
    this.viewW = 390;
    this.viewH = 844;
    this.time = 0;
    this.gemCombo = 0;
    // 난이도 — 쉬움/보통/어려움 (적 체력·공격력·스폰 밀도·이속·금화 배율)
    this.difficulty = difficultyById(DEFAULT_DIFFICULTY);
    // 영구 강화 (계정) — 공·방·체 각 0~100강, 1강당 +1%. reset()은 건드리지 않는다.
    this.perm = { atk: 0, def: 0, hp: 0 };
    // 데미지 표시 모드 — reset()으로 지워지지 않는다(설정은 판과 무관)
    this.dmgMode = 'brief';
    this.textIndex = new Map();
    this.dmgStats = { events: 0, created: 0, merged: 0, trimmed: 0, suppressed: 0 };
    // 한 판 정산 가드 — 승리·패배·중도 나가기 어느 경로든 정산은 한 번만
    this.settled = false;
    this.runSettledInfo = null;
    // v2.8.6 PHASE E — 연출 예산/진단(전투 수치와 무관)
    this.fxStats = { cast: 0, hitMark: 0, hitMarkSkipped: 0, shakeCapped: 0, shakeGated: 0, feedback: 0, shakeOff: 0, byEvent: {} };
    // PROJECT 3 PHASE F — 전투 피드백 설정(화면 흔들림 0~100%, localStorage)
    //   판과 무관한 설정이므로 reset()이 지우지 않는다.
    this.fxPrefs = readFxPrefs();
    this.fxEnabled = true; // (검증 전용 스위치 — 사용자 UI에는 없다. 끄면 연출이 만들어지지 않을 뿐 판정은 같다)
    // PROJECT 5 PHASE C (#42780) — 레벨업 방식. 엔진 기본값은 지금까지의 동작(manual)이고,
    //   화면(main.js)이 저장된 사용자 설정(기본 growth)으로 부팅 때 바꾼다.
    //   (기존 검증 스위트·같은 시드 전투 대조가 엔진 기본값에 기대고 있어 기본값은 바꾸지 않는다.)
    this.levelMode = 'manual';
    /** 카드가 적용된 기록 — 측정기·검증이 선택창과 자동 적용을 같은 기준으로 센다 */
    this.levelPickLog = [];
    /** 마지막 선택창이 닫힌 게임 시각(최소 전투 간격 계산용) */
    this.lastWindowClosedAt = -999;
    /** 간편 성장 — 선택창과 선택창 사이 최소 전투 시간(게임 초). 연속 레벨업이 몰릴 때 창을 몰아 띄운다 */
    this.minBattleGap = 1.6;
    /** 판 길이 실험용 덮어쓰기(초). 0 = 스테이지 기본(180초) */
    this.runDuration = 0;
    /** 자동 성장·보물상자·최대 성장 보상 안내(화면 토스트 피드용) */
    this.levelFeed = [];
    this.screenFlash = null;
    // v2.8.7 PHASE F — 적 공간 인덱스(위치가 바뀔 때만 다시 만든다) + 후보 버퍼 풀(질의 중첩 대비)
    this._grid = null;
    this._qpool = new CandidatePool(12);
    this._sepBuckets = null;
    this._particlePool = [];
    this.reset();
  }

  // ---------- 영구 강화 ----------
  setPermanent(levels = {}) {
    const clampLv = (v) => clamp(Math.floor(Number(v) || 0), 0, MAX_UPGRADE);
    this.perm = { atk: clampLv(levels.atk), def: clampLv(levels.def), hp: clampLv(levels.hp) };
    if (this.player) this.applyPassiveStats();
    return this.permBonus();
  }

  permBonus() {
    // 0강 ×1.00 → 100강 ×1.60 (수확 체감 곡선). 자세한 값은 stats.js
    return {
      atkMul: statMul(this.perm.atk),
      hpMul: statMul(this.perm.hp),
      defMul: damageTakenMul(this.perm.def),
      defReductionPct: defReductionPct(this.perm.def),
    };
  }

  reset() {
    this.stage = null;
    this.hero = null;
    this.player = null;
    this.enemies = [];
    this._grid = null;
    this.projectiles = [];
    this.pickups = [];
    this.effects = [];
    this.particles = [];
    this.telegraphs = [];
    this.hazards = [];
    this.corpses = [];
    // PHASE D(그래픽) — 사망 시트 연출 목록(시각 전용, 최대 24개)
    this.deathFx = [];
    this.zoom = this.zoomTarget;
    this.texts = [];
    if (this.textIndex) this.textIndex.clear();
    this.wpns = [];
    this.passives = {};
    this.levelQueue = 0;
    this.pendingChest = false;
    this.levelPickLog = [];
    this.levelFeed = [];
    this.bonusCount = 0;
    this.chestAutoCount = 0;
    this.lastWindowClosedAt = -999;
    this.runScale = 1;
    this.time = 0;
    this.kills = 0;
    this.gold = 0;
    this.totalDamage = 0;
    this.xpTotal = 0;
    this.spawnTimer = 0.4;
    this.eliteTimer = 24;
    // PHASE D — 스테이지별 압박 이벤트 진행 인덱스(한 판에 각 이벤트 1회)
    this.eventIdx = 0;
    this.bossIndex = 0;
    this.bossWarn = 0;
    this.finalPhase = false;
    this.finalBossId = null;
    // 최종 보스 처치 성공 여부 — 진행도 100%의 유일한 조건(처치 전에는 99% 상한)
    this.finalBossDefeated = false;
    this.boss = null;
    // v2.5 — 보스 대기열·상태 (한 번에 한 마리만 활성)
    this.bossQueue = [];
    this.bossSpawnDelay = 0;
    this.bossSpawned = new Set();
    this.bossStatus = 'waiting';
    this.bossKilledT = 0;
    this.lastBossKill = null;
    this.bossLog = [];
    // 한 판 식별자 — 계정 정산이 같은 판을 두 번 지급하지 않게 하는 기준
    this.runId = null;
    // 이번 판에서 처치한 보스 id 목록(도전과제 '보스 최초 격파' 판정용)
    this.bossesKilled = [];
    this.nextBossNotice = null;
    // v2.5 — 보스 패턴이 만드는 적 탄환·확산 파동
    this.eBullets = [];
    this.bossRings = [];
    this.gemCombo = 0;
    this.comboTimer = 0;
    // 보석 수 카운터 — pickups를 비우므로 반드시 함께 0으로 되돌린다.
    // (새 판에 이전 판 카운트가 남으면 80개 미만인데도 dropGem()의 병합 경로로 들어가 보석이 뭉친다)
    this.gemCount = 0;
    this.banner = null;
    this.bossAlert = null;
    this.cam.shake = 0;
    this.cam.shakeT = 0;
    this.cam.shakeDur = 0;
    this.cam.shakeAmp = 0;
    this.stats = { pickups: 0, killed: 0 };
    this.timeSlowed = 0;
    // PHASE E — 서리술사 피격 반경 둔화(서리 Ÿ갑) 재사용 대기
    this.frostGuardT = 0;
    this.settled = false;
    this.runSettledInfo = null;
    // v2.6 측정용 카운터 — 밸런스 판정에는 영향이 없고 누적만 한다(난수 호출 없음)
    this.dmgBy = {};
    this.hurtBy = {};
    this.hurtEvents = 0;
    this.lastHurt = null;
    this.dmgSrc = null;
    // v2.8.4 — 파편 방출 식별자(같은 방출 1회당 대상 1타). 새 판에서 0부터 다시 센다.
    this.shardEmitSeq = 0;
    // v2.8.6 PHASE E — 연출 상태(타격 표식 초당 상한 · 흔들림 간격)
    this.fxStats = { cast: 0, hitMark: 0, hitMarkSkipped: 0, shakeCapped: 0, shakeGated: 0, feedback: 0, shakeOff: 0, byEvent: {} };
    this.hitMarkWindow = 0;
    this.hitMarkCount = 0;
    this.shakeGateT = 0;
    this.lastShakeAt = -1;
    this.dmgEvo = false;
    // PHASE F — 피드백 상태(그리기 전용 · 판정과 무관)
    this.feedbackLog = [];
    this.screenFlash = null;
    this.fxWinT = 0;
    this.fxWinN = 0;
    this.fxSwingN = 0;
    this.lastScreenAt = -99;
  }

  setViewport(w, h) {
    this.w = w;
    this.h = h;
    this.viewW = w / this.zoom;
    this.viewH = h / this.zoom;
  }

  // ---------- 카메라 줌 ----------
  setZoom(z) {
    this.zoomTarget = clamp(z, this.zoomMin, this.zoomMax);
    return this.zoomTarget;
  }

  zoomBy(delta) {
    return this.setZoom(this.zoomTarget + delta);
  }

  viewCenter() {
    return { x: this.cam.x + this.viewW / 2, y: this.cam.y + this.viewH / 2 };
  }

  start(heroId, stageId, difficultyId) {
    this.reset();
    RUN_SEQ += 1;
    this.runId = `r${Date.now().toString(36)}-${RUN_SEQ.toString(36)}`;
    this.difficulty = difficultyById(difficultyId);
    // v2.7 — 비활성 직업(저장값·구 API·직접 호출)이 들어오면 활성 직업으로 안전하게 대체한다
    this.hero = (isHeroEnabled(heroId) && heroById(heroId)) || heroById(DEFAULT_HERO_ID) || HEROES[0];
    this.stage = STAGES.find((s) => s.id === stageId) || STAGES[0];
    // 판 길이 실험(3분 ↔ 5분) — 스테이지 객체는 공용 상수이므로 직접 건드리지 않고 얕은 복사본을 쓴다.
    //  보스 시각·압박 곡선·이벤트는 모두 '스테이지 시간'(180초 기준)으로 설계돼 있으므로,
    //  판 길이만 바꾸면 stageTime()이 같은 곡선을 늘려 쓴다(=같은 페이싱).
    {
      const baseDur = this.stage.duration || 180;
      const dur = Number(this.runDuration) || 0;
      if (dur > 0 && dur !== baseDur) this.stage = { ...this.stage, duration: dur };
      this.runScale = (this.stage.duration || baseDur) / baseDur;
    }
    this.barriers = this.buildBarriers(this.stage);
    const p = {
      x: WORLD.w / 2,
      y: WORLD.h / 2,
      r: 17,
      dir: 0,
      vx: 0,
      vy: 0,
      hp: this.hero.hp,
      maxHp: this.hero.hp,
      baseSpeed: this.hero.speed,
      dmgMult: this.hero.dmg,
      cdMult: 1,
      pickupBase: this.hero.pickup,
      level: 1,
      xp: 0,
      xpNext: xpNeededFor(1, this.levelMode, GROWTH_CURVE_K),
      invuln: 0,
      hurtT: 0,
      healFlash: 0,
      slowMul: 0,
      slowAuraT: 0,
      regen: this.hero.id === 'paladin' ? 0.8 : 0,
      moveX: 0,
      moveY: 0,
      weaponAura: this.hero.aura,
      facing: 1,
      bob: 0,
      // 걷기 애니메이션 상태
      moving: false,
      walkPhase: 0,
      idleTime: 0,
      dustT: 0,
      // PHASE C — 상태 애니메이션(공격/시전 · 피격 · 사망)
      atkT: 0,
      deathT: 0,
    };
    this.player = p;
    // 계정 영구 강화(공·방·체)를 시작 스탯에 반영
    this.applyPassiveStats();
    this.addWeapon(this.hero.weapon, true);
    // 시작 위치 주변 정리 (줌이 반영된 실제 시야 기준)
    this.viewW = this.w / this.zoom;
    this.viewH = this.h / this.zoom;
    const vw = Math.min(this.viewW, WORLD.w);
    const vh = Math.min(this.viewH, WORLD.h);
    this.cam.x = clamp(p.x - vw / 2, 0, Math.max(0, WORLD.w - vw));
    this.cam.y = clamp(p.y - vh / 2, 0, Math.max(0, WORLD.h - vh));
    this.phase = 'playing';
    this.time = 0;
    this.bossWarn = 0;
    Audio.setMusicMode('battle');
    Audio.play('click');
    this.toast(this.stage.name, this.stage.sub, '#ffd98a');
  }

  buildBarriers(stage) {
    // 던전 기둥/바위 — 부드러운 원형 충돌체
    const arr = [];
    let seed = stage.id === 'forest' ? 1337 : stage.id === 'hell' ? 7331 : 4242;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 34; i++) {
      const x = 120 + rnd() * (WORLD.w - 240);
      const y = 120 + rnd() * (WORLD.h - 240);
      if (dist2(x, y, WORLD.w / 2, WORLD.h / 2) < 300 * 300) continue;
      arr.push({ x, y, r: 17 + rnd() * 15, kind: stage.floor });
    }
    return arr;
  }

  // ---------- 무기/패시브 ----------
  addWeapon(id, silent = false) {
    // v2.7 — 비활성 직업의 무기·비활성 무기는 신규 획득 불가(데이터는 보존)
    if (!isWeaponEnabled(id)) return false;
    if (this.wpns.find((w) => w.id === id)) return false;
    // v2.8 — 무기 슬롯 상한 3칸(MAX_WEAPONS). 4번째 무기는 획득되지 않는다
    if (this.wpns.length >= MAX_WEAPONS) return false;
    this.wpns.push(createWeapon(id));
    if (!silent) Audio.play('click');
    return true;
  }

  passiveLv(id) {
    return this.passives[id] || 0;
  }

  addPassive(id) {
    const cur = this.passives[id] || 0;
    if (cur >= PASSIVES[id].max) return false;
    this.passives[id] = cur + 1;
    this.applyPassiveStats();
    return true;
  }

  applyPassiveStats() {
    const p = this.player;
    if (!p) return;
    const lv = (id) => this.passives[id] || 0;
    const perm = this.permBonus();
    // 영구 공격력은 패시브·영웅 배율 위에 곱해진다 (100강 = ×2.0)
    p.dmgMult = this.hero.dmg * (1 + 0.1 * lv('attackPower')) * perm.atkMul;
    p.cdMult = Math.pow(0.92, lv('attackSpeed'));
    p.speedMul = 1 + 0.06 * lv('moveSpeed');
    const vit = lv('vitality');
    const newMax = Math.round((this.hero.hp + 22 * vit) * perm.hpMul);
    if (newMax !== p.maxHp) {
      const diff = newMax - p.maxHp;
      p.maxHp = newMax;
      if (diff > 0) p.hp = Math.min(p.maxHp, p.hp + diff);
    }
    p.regen = (this.hero.id === 'paladin' ? 0.8 : 0) + 0.5 * vit;
    p.pickup = p.pickupBase * (1 + 0.18 * lv('magnet'));
  }

  // ---------- 메인 프레임 ----------
  frame(dtMs) {
    const dt = Math.min(0.1, dtMs / 1000);
    if (this.phase === 'playing') {
      // 1x·1.5x·2x·3x — 정수 스텝으로 쪼개 시뮬레이션(tunneling) 없이 빠르게 돌린다
      const steps = Math.max(1, Math.round(this.speed * 2));
      for (let i = 0; i < steps; i++) this.update((dt * this.speed) / steps);
    } else {
      this.updateAmbient(dt);
    }
    this.updateCamera(dt);
    this.renderer.draw(this, dt);
  }

  updateAmbient(dt) {
    // 일시정지/카드 선택 중에도 배경 이펙트는 천천히
    this.updateShake(dt);
    // PHASE C — 사망 연출은 결과 화면 뒤에서도 계속 진행된다(마지막 프레임에서 멈춤)
    if (this.player && this.phase === 'dead') {
      this.player.deathT = Math.min(DEATH_HOLD + 0.4, (this.player.deathT || 0) + dt);
    }
    if (this.bossAlert) {
      this.bossAlert.t += dt;
      if (this.bossAlert.t >= this.bossAlert.life) this.bossAlert = null;
    }
    this.updateParticles(dt);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt * 0.35;
      if (e.t >= e.life) this.effects.splice(i, 1);
    }
    // 사망 연출은 결과 화면 뒤에서도 끝까지 재생된다(마지막 프레임에서 알파 소거)
    if (this.deathFx && this.deathFx.length) {
      for (let i = this.deathFx.length - 1; i >= 0; i--) {
        const d = this.deathFx[i];
        d.t += dt;
        if (d.t >= d.dur) this.deathFx.splice(i, 1);
      }
    }
  }

  update(dt) {
    const p = this.player;
    this.time += dt;
    if (this.frostGuardT > 0) this.frostGuardT = Math.max(0, this.frostGuardT - dt);
    this.updateInputMove(dt);
    this.updatePlayer(dt);
    this.updateWaves(dt);
    this.updateBossQueue(dt);
    // PHASE C — 이번 프레임에 직업 고유 무기가 발동했는지(공격/시전 모션 트리거)
    this.heroFired = false;
    for (const w of this.wpns) {
      this.dmgSrc = w.id;
      this.dmgEvo = !!w.evo;
      updateWeapon(this, w, dt);
    }
    if (this.heroFired && this.hero) this.player.atkT = Math.max(this.player.atkT || 0, ATTACK_HOLD);
    this.dmgSrc = null;
    this.dmgEvo = false;
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateEnemyBullets(dt);
    this.updateTelegraphs(dt);
    this.updateHazards(dt);
    this.updatePickups(dt);
    this.updateEffects(dt);
    this.updateParticles(dt);
    this.updateBoss(dt);
    this.updateBossRings(dt);
    this.updateBossStatus(dt);
    this.updateTexts(dt);
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.gemCombo = 0;
    if (this.bossAlert) {
      this.bossAlert.t += dt;
      if (this.bossAlert.t >= this.bossAlert.life) this.bossAlert = null;
    }

    if (p.hp <= 0) this.endRun(false);
    // 간편 성장 — 쌓인 레벨업을 최소 전투 간격 뒤에 띄운다(연속 팝업 억제). 자동 성장이면 여기서 즉시 소비된다.
    if (this.phase === 'playing') this.pumpLevelQueue();
  }

  /** 스테이지 시간 — 180초 기준으로 설계된 곡선(보스·압박·이벤트)을 판 길이에 맞춰 늘려 쓴다 */
  stageTime() {
    return this.runScale && this.runScale !== 1 ? this.time / this.runScale : this.time;
  }

  updateInputMove(dt) {
    const p = this.player;
    let ix = p.moveX;
    let iy = p.moveY;
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    const speed = p.baseSpeed * (p.speedMul || 1) * (1 - (p.slowMul || 0));
    p.vx = ix * speed;
    p.vy = iy * speed;
    if (len > 0.08) {
      p.dir = Math.atan2(iy, ix);
      if (Math.abs(ix) > 0.15) p.facing = ix > 0 ? 1 : -1;
    }
    p.moving = len > 0.08;
    // 걸음 위상 — 이동 중에만 진행(속도 버프만큼 빨라진다), 멈추면 대기 시간 누적
    if (p.moving) {
      p.walkPhase = (p.walkPhase || 0) + dt * WALK_PHASE_RATE * (p.speedMul || 1);
      p.idleTime = 0;
    } else {
      p.idleTime = (p.idleTime || 0) + dt;
    }
    return p.moving;
  }

  updatePlayer(dt) {
    const p = this.player;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, 24, WORLD.w - 24);
    p.y = clamp(p.y, 24, WORLD.h - 24);
    // 기둥 충돌
    for (const b of this.barriers) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const rr = b.r + p.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.001) {
        const d = Math.sqrt(d2);
        p.x = b.x + (dx / d) * rr;
        p.y = b.y + (dy / d) * rr;
      }
    }
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.healFlash = Math.max(0, p.healFlash - dt);
    // PHASE C — 공격/시전 모션 타이머
    if (p.atkT > 0) p.atkT = Math.max(0, p.atkT - dt);
    // 보스 냉기 파동에 맞으면 잠시 느려진다
    if (p.slowAuraT > 0) {
      p.slowAuraT = Math.max(0, p.slowAuraT - dt);
      if (p.slowAuraT <= 0) p.slowMul = 0;
    }
    p.bob += dt * (p.moving ? 9 : 2.4);
    // 달리는 발밑 먼지 — 이동 중 일정 간격으로 스폰
    if (p.moving) {
      p.dustT = (p.dustT || 0) + dt;
      const gap = 0.115 / (p.speedMul || 1);
      let guard = 0;
      while (p.dustT >= gap && guard++ < 4) {
        p.dustT -= gap;
        const sp = Math.hypot(p.vx, p.vy) || 1;
        this.spawnParticle('dust', p.x - (p.vx / sp) * 9 + rand(-4, 4), p.y + 6 + rand(-2, 3), {
          vx: -(p.vx / sp) * rand(10, 34) + rand(-8, 8),
          vy: -rand(3, 15),
          r: rand(2.4, 4.8),
          life: rand(0.36, 0.62),
          color: 'rgba(158,146,124,1)',
          a: 0.34,
        });
      }
    } else {
      p.dustT = 0;
    }
    if (p.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
  }

  updateCamera(dt) {
    if (!this.player) return;
    // 줌을 목표값으로 부드럽게 이동(핀치·휠·버튼 공통)
    const zk = 1 - Math.pow(0.0009, dt);
    this.zoom += (this.zoomTarget - this.zoom) * zk;
    if (Math.abs(this.zoom - this.zoomTarget) < 0.0012) this.zoom = this.zoomTarget;
    this.viewW = this.w / this.zoom;
    this.viewH = this.h / this.zoom;
    const p = this.player;
    const vw = Math.min(this.viewW, WORLD.w);
    const vh = Math.min(this.viewH, WORLD.h);
    // 화면 중심이 플레이어를 따라가되, 시야가 월드 밖으로 나가지 않게 고정
    const tx = clamp(p.x - vw / 2, 0, Math.max(0, WORLD.w - vw));
    const ty = clamp(p.y - vh / 2, 0, Math.max(0, WORLD.h - vh));
    const k = 1 - Math.pow(0.0015, dt);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    if (vw >= WORLD.w) this.cam.x = (WORLD.w - vw) / 2;
    if (vh >= WORLD.h) this.cam.y = (WORLD.h - vh) / 2;
    this.updateShake(dt);
  }

  // ---------- 파티클 · 화면 흔들림 ----------
  /**
   * v2.8.7 PHASE F — 파티클 객체 풀.
   * 초당 수백 개가 태어나고 죽는 파티클을 매번 새 객체로 만들지 않고, 수명이 끝난 객체를 회수해 다시 쓴다
   * (GC 로 넘어가는 단명 객체 수를 줄인다). 쓰는 필드만 초기화하므로 이전 값이 남지 않는다.
   */
  spawnParticle(type, x, y, opts = {}) {
    const list = this.particles;
    if (list.length > 320) {
      const dropped = list.splice(0, list.length - 320);
      for (let i = 0; i < dropped.length; i++) this._particlePool.push(dropped[i]);
    }
    let pt = this._particlePool.pop();
    if (!pt) pt = { type: '', x: 0, y: 0, vx: 0, vy: 0, r: 0, len: 0, ang: 0, spin: 0, t: 0, life: 0, color: '', a: 0 };
    pt.type = type;
    pt.x = x;
    pt.y = y;
    pt.vx = 0;
    pt.vy = 0;
    pt.r = 2.5;
    pt.len = 6;
    pt.ang = 0;
    pt.spin = 0;
    pt.t = 0;
    pt.life = 0.4;
    pt.color = '#ffe9b0';
    pt.a = 0.9;
    // 옵션은 객체를 새로 만들지 않고 제자리에서 덮어쓴다(스프레드 복사 = 새 객체)
    for (const k in opts) pt[k] = opts[k];
    list.push(pt);
    return pt;
  }

  updateParticles(dt) {
    const list = this.particles;
    // v2.8.7 PHASE F — 감쇠 계수는 dt 만의 함수다. 파티클마다 Math.pow 를 2~3번 부르던 것을 한 번으로 줄인다.
    const dustK = Math.pow(0.12, dt);
    const dustKy = Math.pow(0.35, dt);
    const airK = Math.pow(0.05, dt);
    for (let i = list.length - 1; i >= 0; i--) {
      const pt = list[i];
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.type === 'dust') {
        pt.vx *= dustK;
        pt.vy = pt.vy * dustKy - 5 * dt;
      } else {
        pt.vx *= airK;
        pt.vy = pt.vy * airK + 260 * dt;
        pt.ang += pt.spin * dt;
      }
      if (pt.t >= pt.life) {
        list.splice(i, 1);
        if (this._particlePool.length < 512) this._particlePool.push(pt);
      }
    }
  }

  // 부드럽게 감쇠하는 카메라 셰이크 — 같은 프레임에 여러 번 불려도 강한 쪽을 택한다
  // v2.8.6 PHASE E — 피해 한 번마다 화면이 계속 흔들리지 않게 상한(FX.shakeMax)과 최소 간격을 둔다.
  //   · 강한 한 방(heavy)은 짧게 크게, 연속 타격은 작게 — 합쳐서 오래 흔들리지 않는다.
  shake(amp, dur = 0.3, opts = {}) {
    // PHASE F — 사용자 설정(0~100%)을 **진폭에 곱한다**. 0%면 아예 흔들지 않는다.
    //   cap은 설정을 곱하기 전 최대치에 건다(100%일 때만 상한에 닿는다).
    const cap = opts.boss ? FX.shakeMax + 2 : FX.shakeMax;
    const scale = this.shakeScale;
    if (scale <= 0) {
      this.fxStats.shakeOff++;
      return 0;
    }
    const a0 = Math.min(cap, amp) * scale;
    if (a0 < amp * scale) this.fxStats.shakeCapped++;
    const cur = this.cam.shake || 0;
    // 지금보다 약한 흔들림은 세지 않는다(이미 화면이 그만큼 흔들리고 있다). 더 센 한 방은 언제나 적용된다.
    if (!opts.force && a0 <= cur) {
      this.fxStats.shakeGated++;
      return a0;
    }
    // 강타는 짧게(0.5초 상한) — 긴 흔들림은 어지럽고 판단을 방해한다
    const d = Math.min(0.5, Math.max(0.05, dur));
    this.cam.shake = Math.max(cur, a0);
    this.cam.shakeAmp = this.cam.shake;
    this.cam.shakeDur = Math.max(this.cam.shakeDur || 0, d);
    this.cam.shakeT = this.cam.shakeDur;
    this.lastShakeAt = this.time || 0;
    return this.cam.shake;
  }

  // ---------- PHASE F: 화면 흔들림 설정 ----------
  /** 설정값(0~1) — 그리기·셰이크가 같은 값을 본다 */
  get shakeScale() {
    return fxShakeScale(this.fxPrefs);
  }

  /**
   * 설정 변경(0~100%). 저장하고, 지금 흔들리는 중이면 같은 비율로 즉시 줄인다.
   * (설정을 낮췄는데 남은 0.5초 동안 예전 세기로 흔들리면 '안 먹은 것'처럼 느껴진다)
   */
  setFxPrefs(patch) {
    const prev = this.shakeScale;
    const next = writeFxPrefs(patch);
    this.fxPrefs = next;
    const now = this.shakeScale;
    const cam = this.cam;
    if (now <= 0) {
      cam.shake = 0;
      cam.shakeAmp = 0;
      cam.shakeT = 0;
    } else if (prev > 0 && cam.shakeAmp > 0) {
      const k = now / prev;
      cam.shakeAmp *= k;
      cam.shake *= k;
    }
    return { ...this.fxPrefs };
  }

  updateShake(dt) {
    const cam = this.cam;
    if (cam.shakeT > 0) {
      cam.shakeT = Math.max(0, cam.shakeT - dt);
      const k = cam.shakeDur > 0 ? cam.shakeT / cam.shakeDur : 0;
      cam.shake = cam.shakeAmp * k * k;
    } else {
      cam.shake = Math.max(0, cam.shake - dt * 60);
    }
  }

  // ==================================================================================
  // PROJECT 3 PHASE F — 전투 피드백(타격감)
  //   한 번의 사건을 '무엇이 얼마나 세게' 보여 줄지 HIT_FEEDBACK 표 하나로 정한다.
  //   이 함수는 effects/particles/screenFlash/cam.shake 만 건드린다 — HP·피해·타이머·배속·판정은 손대지 않는다.
  //   연출용 난수는 fxRand(게임 난수와 분리) → 치명타·드랍 난수 순서가 바뀌지 않는다.
  // ==================================================================================
  emitFeedback(kind, x, y, opts = {}) {
    if (!this.fxEnabled) return null;
    const spec = HIT_FEEDBACK[kind];
    if (!spec) return null;
    const scale = opts.scale || 1;
    const color = opts.color || spec.color;
    const dir = opts.dir === undefined ? 0 : opts.dir;
    // 기록 — 검증·디버그가 '어떤 사건이 실제로 났는지' 읽는다(그리기와 무관)
    this.feedbackLog.push({ k: kind, t: +this.time.toFixed(3) });
    if (this.feedbackLog.length > 96) this.feedbackLog.shift();
    this.fxStats.feedback++;
    this.fxStats.byEvent[kind] = (this.fxStats.byEvent[kind] || 0) + 1;
    // 같은 순간에 수십 번 터지는 광역 타격 — 링·잔상은 창당 개수를 제한해 화면이 덮이지 않게 한다
    if (this.time - this.fxWinT > 0.1 || this.time < this.fxWinT) {
      this.fxWinT = this.time;
      this.fxWinN = 0;
      this.fxSwingN = 0;
    }
    if (spec.ripple && this.fxWinN < 6) {
      this.fxWinN++;
      const r = spec.ripple.r * scale;
      this.effects.push({
        type: 'combatRipple', x, y, t: 0, life: spec.ripple.life,
        r, a: spec.ripple.a, width: spec.ripple.width, color, dir, radius: r,
      });
    }
    if (spec.shock && this.fxWinN < 3) {
      this.fxWinN++;
      const r = spec.shock.r * scale;
      this.effects.push({
        type: 'groundShock', x, y, t: 0, life: spec.shock.life,
        r, a: spec.shock.a, ticks: spec.shock.ticks, color, radius: r,
      });
      const dust = Math.min(8, Math.round(spec.shock.ticks * 0.5));
      for (let i = 0; i < dust; i++) {
        const a = (i / dust) * TAU + fxRand() * 0.5;
        const sp = fxRandRange(40, 130) * scale;
        this.spawnParticle('dust', x + Math.cos(a) * r * 0.28, y + Math.sin(a) * r * 0.16, {
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp * 0.5 - fxRandRange(4, 20),
          r: fxRandRange(2.4, 4.6) * Math.min(2, scale),
          life: fxRandRange(0.28, 0.5),
          color: 'rgba(176,150,118,1)',
          a: 0.3,
        });
      }
    }
    if (spec.swing && opts.from && this.fxSwingN < 2) {
      this.fxSwingN++;
      this.effects.push({
        type: 'swingAfter',
        x: opts.from.x,
        y: opts.from.y - 10,
        tx: x,
        ty: y,
        t: 0,
        life: 0.16,
        color,
        arcs: spec.swing,
        width: 3.2,
        radius: 0,
      });
    }
    if (spec.shards) {
      const sh = spec.shards;
      const n = Math.round(sh.n * (opts.shardMul || 1));
      for (let i = 0; i < n; i++) {
        const a = dir + (fxRand() - 0.5) * 1.5;
        const sp = fxRandRange(sh.speed[0], sh.speed[1]) * Math.min(1.5, scale);
        const col = sh.colors[Math.floor(fxRand() * sh.colors.length) % sh.colors.length];
        this.spawnParticle('shard', x, y - (opts.lift || 0), {
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - fxRandRange(30, 90),
          r: sh.r * (0.8 + fxRand() * 0.5),
          len: sh.len * (0.8 + fxRand() * 0.5),
          ang: a,
          spin: (fxRand() - 0.5) * 22,
          life: fxRandRange(0.2, 0.4),
          color: col,
          a: 0.85,
        });
      }
    }
    if (spec.screen) {
      // 화면 전체 섬광은 잦으면 '깜빡임'이 된다 — 0.45초에 1회로 제한한다.
      //   큰 사건(레벨업·보스 처치, a≥0.07)은 제한과 무관하게 반드시 보여 준다.
      const last = this.lastScreenAt === undefined ? -99 : this.lastScreenAt;
      const ready = this.time - last >= 0.45 || spec.screen.a >= 0.07;
      const cur = this.screenFlash;
      if (ready && (!cur || spec.screen.a >= cur.a)) {
        this.screenFlash = { a: spec.screen.a, life: spec.screen.life, t: 0, color: spec.screen.color };
        this.lastScreenAt = this.time;
      }
    }
    this.shake(spec.shake.amp, spec.shake.dur, { boss: !!opts.bossShake, force: !!opts.force });
    if (opts.playSound !== false) Audio.play(spec.sound);
    return spec;
  }

  // ---------- 스폰 ----------
  updateWaves(dt) {
    // 스테이지 곡선은 '스테이지 시간'으로 판단한다 — 5분 판 실험이면 같은 곡선이 늘어난다(runScale=1이면 time과 같다)
    const t = this.stageTime();
    const stage = this.stage;

    // 보스 예고 / 등장 (한 번에 한 마리 — 살아 있는 보스가 있으면 대기열로)
    const nextBossAt = stage.bossAt[this.bossIndex];
    if (nextBossAt !== undefined && !this.boss) {
      const until = nextBossAt - t;
      if (until <= 7 && until > 0 && this.bossWarn <= 0) {
        this.bossWarn = 6.5;
        const bossId = stage.bosses[this.bossIndex];
        const bd = BOSSES[bossId];
        this.toast(bd.name + ' 접근', bd.title, '#ff7a5c');
        Audio.play('warn');
        this.hooks.onWarn?.(bd);
      }
    }
    if (this.bossWarn > 0) this.bossWarn -= dt;
    if (nextBossAt !== undefined && t >= nextBossAt) {
      const entry = this.makeBossEntry(this.bossIndex);
      this.bossIndex++;
      if (!this.boss) {
        // 비어 있으면 바로 등장(기존과 같은 시각)
        this.spawnBossEntry(entry);
      } else {
        // 이전 보스가 살아 있음 → 중복 스폰 대신 대기열에 넣는다
        this.bossQueue.push(entry);
        this.bossKilledT = 0;
        this.bossLog.push({ e: 'queue', index: entry.index, id: entry.id, t: +this.time.toFixed(2) });
        this.toast(entry.def.name + ' 대기', '현재 보스를 먼저 처치하라', '#ff9f5c');
        this.hooks.onBossQueued?.(entry.def, this.bossQueue.length);
      }
    }

    // PHASE D — 스테이지별 압박 이벤트(긴장 곡선). 지정 시각에 그 스테이지 몹을 한꺼번에 내보낸다
    this.updateStageEvents(t);

    // 일반 몹 — 화면이 넓어졌으니(줌아웃) 스폰 간격을 시야 면적에 연동해 밀도를 맞춘다
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.mobSpawnInterval(t);
      const sp = (stage && stage.spawn) || {};
      const batch = 1 + Math.floor(t / (sp.batchEvery || 40));
      for (let i = 0; i < batch; i++) this.spawnBatch(sp);
    }

    // 엘리트 떼 — 난이도가 높을수록 더 자주 나온다
    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0 && t > 20) {
      const D = this.difficulty || DIFFICULTIES[0];
      this.eliteTimer = D.eliteEvery || (D.id === 'hard' ? 20 : D.id === 'normal' ? 23 : 26);
      const n = 2 + Math.floor(t / 70);
      for (let i = 0; i < n; i++) this.spawnMob(stage.elite, { elite: true });
      this.toast('정예 출현', '강력한 적이 다가온다', '#ff9f5c');
      Audio.play('warn');
    }

    // 시간 종료 뒤에도 대기열이 남아 있으면 그 보스가 나올 때까지 최종 결전은 시작되지 않는다
  }

  // 난이도별 일반 몹 스폰 간격 — 난이도 배율 × 스테이지 간격 배율 × 시간별 압박 곡선
  mobSpawnInterval(t = this.time) {
    const D = this.difficulty || DIFFICULTIES[0];
    const st = (this.stage && this.stage.spawn) || {};
    // 난이도 스폰 증가는 처음부터 전부 걸지 않고 rampSec(쉬움 60초·보통 45초·어려움 30초)에 걸쳐 올린다 — 초반 학살 방지
    const rampSec = D.rampSec || 45;
    const ramp = clamp(t / rampSec, 0, 1);
    const spawnMul = 1 + (D.spawnMul - 1) * ramp;
    const areaMul = clamp(((this.viewW || this.w) * (this.viewH || this.h)) / (390 * 844), 1, 3.5);
    // 스테이지 고유의 밀도·긴장 곡선(숲은 느리게 시작해 후반에 몰아치고, 지옥은 꾸준히 빽빽하다)
    const stageMul = st.interval || 1;
    const pressure = stagePressure(this.stage, t);
    return Math.max(0.1, (0.8 - t * 0.0032) / Math.sqrt(areaMul) / spawnMul * stageMul * pressure);
  }

  /** 스테이지 압박 이벤트 — 지정 시각을 지나면 한 번만 발동한다 */
  updateStageEvents(t) {
    const list = this.stage && this.stage.events;
    if (!list || !list.length) return;
    while (this.eventIdx < list.length && t >= list[this.eventIdx].at) {
      const ev = list[this.eventIdx++];
      this.fireStageEvent(ev);
    }
  }

  /**
   * 스테이지 이벤트 1회 — 새 몹을 만들지 않고 그 스테이지 몹만 내보낸다.
   *  · surge : 화면 테두리에서 흘려보낸다(사방에서 몰려오는 느김)
   *  · ring  : 플레이어 주위 원형으로 배치(포위)
   *  · line  : 일정 방향의 횡대(사격선)
   */
  fireStageEvent(ev) {
    if (!ev) return 0;
    const p = this.player;
    if (!p) return 0;
    const count = Math.max(1, Math.round(ev.count || 4));
    const R = clamp(((this.viewW || 390) + (this.viewH || 844)) * 0.36, 360, 560);
    const baseA = Math.random() * TAU;
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      let x;
      let y;
      if (ev.kind === 'ring') {
        const a = baseA + (i / count) * TAU + rand(-0.12, 0.12);
        x = p.x + Math.cos(a) * R;
        y = p.y + Math.sin(a) * R;
      } else if (ev.kind === 'line') {
        const a = baseA;
        const off = (i - (count - 1) / 2) * 64;
        x = p.x + Math.cos(a) * R + Math.cos(a + Math.PI / 2) * off;
        y = p.y + Math.sin(a) * R + Math.sin(a + Math.PI / 2) * off;
      } else {
        const pos = this.spawnPosition(90);
        x = pos.x;
        y = pos.y;
      }
      if (this.spawnMob(ev.mob, { x: clamp(x, 40, WORLD.w - 40), y: clamp(y, 40, WORLD.h - 40), event: true })) spawned++;
    }
    if (ev.toast) {
      this.toast(ev.toast, ev.sub || '', '#ff9f5c');
      Audio.play('warn');
    }
    return spawned;
  }

  /**
   * 한 번의 스폰 묶음 — 일정 확률로 '무리(팩)'가 나온다.
   *  · 같은 몹을 서로 가까운 위치에 여러 마리 배치해, 떼로 밀려오는 느낌을 판정(밀집 격자)과 같은 데이터로 만든다
   *  · 몹 수 상한(240)에 걸리면 남은 마리는 조용히 버린다
   */
  spawnBatch(sp = {}) {
    // 초반(25초 전)에는 무리 스폰을 쓰지 않는다 — 시작 직후 3~5마리가 한꺼번에 붙는 경험을 막고, 25~65초에 걸쳐 확률을 올린다
    const packRamp = clamp((this.time - 25) / 40, 0, 1);
    const chance = (sp.packChance === undefined ? 0 : sp.packChance) * packRamp;
    if (chance <= 0 || Math.random() >= chance) {
      this.spawnMob();
      return 1;
    }
    const id = pickStageMob(this.stage, Math.random);
    const def = MOBS[id] || MOBS.fallen;
    const lo = Math.max(1, def.packMin || 2);
    const hi = Math.max(lo, def.packMax || lo);
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    const pos = this.spawnPosition(80);
    let made = 0;
    for (let i = 0; i < n; i++) {
      const x = clamp(pos.x + rand(-36, 36), 40, WORLD.w - 40);
      const y = clamp(pos.y + rand(-36, 36), 40, WORLD.h - 40);
      if (this.spawnMob(id, { x, y })) made++;
    }
    return made;
  }

  // 줌아웃한 만큼 더 먼 곳에서 스폰한다 — 화면 사각형 테두리 바깥에서 등장해
  // 어떤 줌에서도 몹이 화면 안에서 툭 튀어나오지 않고, 너무 멀리서 오지도 않는다.
  spawnPosition(margin = 70) {
    const p = this.player;
    const hw = (this.viewW || this.w) / 2 + margin;
    const hh = (this.viewH || this.h) / 2 + margin;
    for (let i = 0; i < 12; i++) {
      const side = Math.floor(Math.random() * 4);
      let dx;
      let dy;
      if (side === 0) {
        dx = -hw * rand(1.0, 1.15);
        dy = rand(-hh * 0.95, hh * 0.95);
      } else if (side === 1) {
        dx = hw * rand(1.0, 1.15);
        dy = rand(-hh * 0.95, hh * 0.95);
      } else if (side === 2) {
        dy = -hh * rand(1.0, 1.15);
        dx = rand(-hw * 0.95, hw * 0.95);
      } else {
        dy = hh * rand(1.0, 1.15);
        dx = rand(-hw * 0.95, hw * 0.95);
      }
      const x = p.x + dx;
      const y = p.y + dy;
      if (x > 40 && x < WORLD.w - 40 && y > 40 && y < WORLD.h - 40) return { x, y };
    }
    // 월드 경계에 막힌 경우 가장 가까운 바깥 방향으로
    const a = Math.random() * TAU;
    return {
      x: clamp(p.x + Math.cos(a) * hw, 40, WORLD.w - 40),
      y: clamp(p.y + Math.sin(a) * hh, 40, WORLD.h - 40),
    };
  }

  spawnMob(typeId, opts = {}) {
    // 적 수 상한 — 일반 스폰은 240, 스테이지 이벤트는 잠깐 270까지 허용한다.
    // (후반에는 화면이 이미 상한에 가까워, 상한을 그대로 두면 이벤트가 아무것도 못 내보낸다)
    const cap = opts.event ? 270 : 240;
    if (this.enemies.length > cap) return null;
    // PHASE D — 종류 미지정이면 스테이지 가중치로 고른다(이전에는 항상 fallen 이었다)
    const id = typeId === undefined ? pickStageMob(this.stage, Math.random) : typeId;
    const def = MOBS[id] || MOBS.fallen;
    const D = this.difficulty || DIFFICULTIES[0];
    const pos = opts.x !== undefined ? { x: opts.x, y: opts.y } : this.spawnPosition(opts.elite ? 120 : 70);
    // 후반 압박 — 60초까지는 기존과 같고, 120초 이후부터 무리의 체력·공격력이 가파르게 오른다
    const late = Math.min(1, Math.max(0, (this.time - 60) / 120));
    const tMul = (1 + this.time / 95) * (1 + late * late * 1.5);
    // 난이도 배율도 초반에는 단계적으로 — 체력은 rampSec(쉬움 60·보통 45·어려움 30초), 공격력은 30초에 걸쳐 최대치
    const rampS = clamp(this.time / (D.rampSec || 45), 0, 1);
    const rampD = clamp(this.time / 30, 0, 1);
    const elite = !!opts.elite;
    const charge = def.charge || null;
    const shot = def.shot || null;
    // 스테이지 몹 풀 보정 — 구성이 달라도 기준선 체력·공격력에서 시작하게 한다(보스에는 적용하지 않는다)
    const stageHp = (this.stage && this.stage.mobHpMul) || 1;
    const stageDmg = (this.stage && this.stage.mobDmgMul) || 1;
    const e = {
      id: ENTITY_ID++,
      typeId: def.id,
      def,
      x: pos.x,
      y: pos.y,
      r: (def.size / 2) * (elite ? 1.55 : 1) * 0.72,
      size: def.size * (elite ? 1.55 : 1),
      hp: def.hp * stageHp * tMul * (elite ? 5.5 : 1) * (1 + (D.hpMul - 1) * rampS),
      speed: def.speed * (elite ? 0.92 : 1) * rand(0.92, 1.06) * D.speedMul,
      dmg: def.dmg * stageDmg * (elite ? 1.5 : 1) * (1 + this.time / 320 + late * late * 0.5) * (1 + (D.dmgMul - 1) * rampD),
      xp: def.xp * (elite ? 8 : 1),
      gold: def.gold * (elite ? 8 : 1) * D.goldMul,
      elite,
      boss: false,
      flash: 0,
      atkT: rand(0, 0.4),
      slowT: 0,
      slow: 0,
      stun: 0,
      knockX: 0,
      knockY: 0,
      angle: 0,
      bob: Math.random() * TAU,
      spawnT: 0.35,
      dead: false,
      // PHASE D(그래픽) — 상태 시트용 시각 타이머. 판정·이동·피해 계산에는 쓰이지 않는다.
      animT: (this.time * 0.37 + def.size * 0.11) % 2.4,
      hurtT: 0,
      hurtDur: 0.26,
      atkAnimT: 0,
      atkAnimDur: 0.34,
      // PHASE D — 몹 특성 상태(특성이 없으면 모두 0/null 로 남아 기존 동작과 같다)
      dash: null,
      dashT: 0,
      chargeCd: charge ? rand(1.2, charge.cd) : 0,
      chargeWind: 0,
      shotCd: shot ? rand(0.5, shot.cd) : 0,
      knockResist: def.knockResist || 0,
    };
    e.maxHp = e.hp;
    this.enemies.push(e);
    this.markEnemiesDirty();
    return e;
  }

  // ---------- 보스 대기열 · 등장 ----------
  /** 예정 시각에 도달한 보스를 대기열 항목으로 만든다(최종 보스면 finalPhase 표시) */
  makeBossEntry(index) {
    const stage = this.stage;
    const id = stage.bosses[index];
    const def = BOSSES[id] || BOSSES.andariel;
    const isFinal = index >= stage.bossAt.length - 1;
    const entry = { index, id: def.id, def, at: stage.bossAt[index], isFinal };
    if (isFinal) {
      this.finalPhase = true;
      this.finalBossId = def.id;
    }
    this.bossLog.push({ e: 'schedule', index, id: def.id, at: entry.at, t: +this.time.toFixed(2), isFinal });
    return entry;
  }

  /** 대기열 항목을 실제로 등장시킨다 — 같은 인덱스는 두 번 만들지 않는다 */
  spawnBossEntry(entry) {
    if (!entry) return null;
    if (this.bossSpawned.has(entry.index)) return null;
    this.bossSpawned.add(entry.index);
    this.bossLog.push({ e: 'spawn', index: entry.index, id: entry.id, t: +this.time.toFixed(2) });
    return this.spawnBoss(entry.id, { index: entry.index, isFinal: entry.isFinal });
  }

  /** 대기열 처리 — 활성 보스가 없을 때만 다음 보스를 꺼내 온다 */
  updateBossQueue(dt) {
    if (this.nextBossNotice) {
      this.nextBossNotice.t -= dt;
      if (this.nextBossNotice.t <= 0) {
        const def = this.nextBossNotice.def;
        this.nextBossNotice = null;
        this.toast(def.name + ' 강림', '다음 보스가 모습을 드러낸다', '#ffb36a');
        Audio.play('warn');
        this.hooks.onBossQueued?.(def, this.bossQueue.length);
      }
    }
    if (this.boss || !this.bossQueue.length) return;
    if (this.bossSpawnDelay > 0) {
      this.bossSpawnDelay -= dt;
      if (this.bossSpawnDelay > 0) return;
    }
    const entry = this.bossQueue.shift();
    this.bossSpawnDelay = 0;
    this.spawnBossEntry(entry);
  }

  /** 보스 상태(대기 / 등장 / 전투 중 / 처치 / 다음 보스 대기) — HUD·테스트용 */
  updateBossStatus(dt) {
    if (this.bossKilledT > 0) this.bossKilledT = Math.max(0, this.bossKilledT - dt);
    let next;
    if (this.boss && !this.boss.dead) next = this.boss.spawnT > 0.05 || this.bossAlert ? 'arriving' : 'fighting';
    else if (this.bossKilledT > 0) next = 'killed';
    else if (this.bossQueue.length) next = 'queued';
    else next = 'waiting';
    if (next !== this.bossStatus) {
      this.bossStatus = next;
      this.hooks.onBossStatus?.(next);
    }
  }

  /** 다음 보스 대기열 정보 — HUD 안내 문구용 */
  bossQueueInfo() {
    return this.bossQueue.map((q) => ({ id: q.id, name: q.def.name, at: q.at, isFinal: q.isFinal }));
  }

  spawnBoss(typeId, opts = {}) {
    const def = BOSSES[typeId] || BOSSES.andariel;
    const D = this.difficulty || DIFFICULTIES[0];
    const pos = this.spawnPosition(160);
    // 등장 순번 — 대기열로 밀려도 원래 예정 인덱스를 쓴다(체력 배율이 흔들리지 않게)
    const idx = opts.index !== undefined ? opts.index : this.bossIndex;
    const hpMul = 1 + idx * 0.06;
    const e = {
      id: ENTITY_ID++,
      typeId: def.id,
      def,
      x: pos.x,
      y: pos.y,
      r: def.size * 0.34,
      size: def.size,
      hp: def.hp * hpMul * D.hpMul * 1.35 * ((this.stage && this.stage.bossHpMul) || 1) * (D.bossHpMul || 1),
      maxHp: def.hp * hpMul * D.hpMul * 1.35 * ((this.stage && this.stage.bossHpMul) || 1) * (D.bossHpMul || 1),
      speed: def.speed * D.speedMul,
      dmg: def.dmg * D.dmgMul,
      xp: def.xp,
      gold: def.gold * D.goldMul,
      elite: false,
      boss: true,
      flash: 0,
      atkT: 1,
      slowT: 0,
      slow: 0,
      stun: 0,
      knockX: 0,
      knockY: 0,
      angle: 0,
      bob: Math.random() * TAU,
      spawnT: 1.2,
      dead: false,
      animT: (this.time * 0.29 + def.size * 0.07) % 2.4,
      hurtT: 0,
      hurtDur: 0.3,
      atkAnimT: 0,
      atkAnimDur: 0.4,
      bossIndex: idx,
      isFinal: opts.isFinal !== undefined ? opts.isFinal : this.finalPhase || idx >= (this.stage?.bossAt?.length || 3) - 1,
      // v2.5 패턴 상태 머신
      ai: 'chase',
      aiT: (def.pattern?.gap || 2.5) * 0.6,
      attackIdx: 0,
      cur: null,
      tell: null,
      dash: null,
      dashHit: false,
      vulnMul: 1,
      moveMul: 1,
    };
    this.enemies.push(e);
    this.markEnemiesDirty();
    this.boss = e;
    this.bossKilledT = 0;
    this.bossSpawnDelay = 0;
    this.bossStatus = 'arriving';
    this.shake(20, 0.62, { boss: true, force: true });
    // 보스 출현 연출 — 1.8초 붉은 경고 배너 + 충격파 링
    this.bossAlert = { t: 0, life: 1.8, name: def.name, title: def.title };
    this.banner = null; // 경고 배너가 보스 이름을 대신한다(중복 표시 방지)
    this.effects.push({ type: 'shockRing', x: e.x, y: e.y, t: 0, life: 1.15, color: '#ff4a2a', from: 24, to: 540 });
    this.effects.push({ type: 'shockRing', x: e.x, y: e.y, t: 0, life: 0.75, color: '#ffb08a', from: 10, to: 300 });
    Audio.play('boss');
    Audio.setMusicMode('boss');
    this.effects.push({ type: 'bossArrive', x: e.x, y: e.y, t: 0, life: 1.4, color: '#ff6b4a' });
    this.hooks.onBoss?.(def, e);
    return e;
  }

  // ---------- 적 ----------
  updateEnemies(dt) {
    const p = this.player;
    // 적이 움직이기 시작하므로 이전 스텝의 공간 인덱스는 이 시점부터 무효다.
    if (this._grid) this._grid.dirty = true;
    // v2.8.7 PHASE F — 밀집 완화용 격자는 **숫자 키 + 재사용 버킷**으로 만든다.
    //   (기존: '12,7' 같은 문자열 키를 Map 에 계속 만들어 매 스텝 수천 개의 임시 문자열/엔트리를 만들었다)
    const cell = 56;
    const cols = SEP_COLS;
    // 감쇠 계수는 dt 만의 함수 — 적마다 Math.pow 를 두 번씩 부르지 않는다(값은 완전히 같다)
    const knockDecay = Math.pow(0.02, dt);
    let buckets = this._sepBuckets;
    if (!buckets) {
      buckets = this._sepBuckets = new Array(cols * SEP_ROWS);
      for (let i = 0; i < buckets.length; i++) buckets[i] = [];
    } else {
      for (let i = 0; i < buckets.length; i++) if (buckets[i].length) buckets[i].length = 0;
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.spawnT = Math.max(0, e.spawnT - dt);
      e.flash = Math.max(0, e.flash - dt);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      // PHASE F — 강한 피해의 순간적인 '부풀림'(스프라이트 확대)은 0.15초 안에 사라진다
      if (e.hitPop > 0) e.hitPop = Math.max(0, e.hitPop - dt * 0.5);
      // PHASE D(그래픽) — 상태 시트 타이머(시각 전용)
      e.animT = (e.animT || 0) + dt;
      if (e.hurtT > 0) e.hurtT = Math.max(0, e.hurtT - dt);
      if (e.atkAnimT > 0) e.atkAnimT = Math.max(0, e.atkAnimT - dt);
      // v2.8.6 — 빙결 표시(빙결/기절을 화면에서 구분하기 위한 시각 전용 타이머)
      if (e.freezeT > 0) e.freezeT = Math.max(0, e.freezeT - dt);
      // 독 도트
      if (e.poisonT > 0) {
        e.poisonT -= dt;
        e.poisonTick = (e.poisonTick || 0) - dt;
        if (e.poisonTick <= 0) {
          e.poisonTick = 0.5;
          this.damageEnemy(e, (e.poisonDps || 0) * 0.5, { color: '#8de08a', tag: 'dot', src: e.poisonSrc || null });
          if (e.dead) continue;
        }
      }
      if (e.slowT > 0) {
        e.slowT -= dt;
        if (e.slowT <= 0) e.slow = 0;
      }
      if (e.stun > 0) {
        e.stun -= dt;
        continue;
      }
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = e.speed * (1 - e.slow) * (e.moveMul === undefined ? 1 : e.moveMul);
      // PHASE D — 몹 특성별 이동(보스는 기존 추격·돌진 로직 그대로)
      const trait = e.boss ? null : e.def.trait;
      if (e.dash) {
        // 돌진 — 보스·몹 공용. 진행 방향으로 고속 이동하고 dashT 가 끝나면 해제
        e.x += e.dash.vx * dt;
        e.y += e.dash.vy * dt;
        if (e.dashT > 0) {
          e.dashT -= dt;
          if (e.dashT <= 0) e.dash = null;
        }
      } else if (trait === 'charger' && e.chargeWind > 0) {
        // 전조 — 제자리에서 몸을 낮춘다(플레이어가 보고 피할 수 있게)
        e.chargeWind -= dt;
        if (e.chargeWind <= 0) {
          const cfg = e.def.charge || {};
          const a = Math.atan2(dy, dx);
          const runSpeed = e.speed * (1 - e.slow) * (cfg.mul || 2.8);
          e.dash = { vx: Math.cos(a) * runSpeed, vy: Math.sin(a) * runSpeed };
          e.dashT = cfg.dur || 0.3;
        }
      } else if (trait === 'shooter') {
        // 거리 유지 — 가까우면 물러나고, 멀면 다가오며, 사거리 안이면 살짝 횡이동
        const keep = (e.def.shot && e.def.shot.keep) || 210;
        if (d < keep - e.r) {
          e.x -= (dx / d) * sp * dt;
          e.y -= (dy / d) * sp * dt;
        } else if (d > keep + 80 && sp > 1) {
          e.x += (dx / d) * sp * dt;
          e.y += (dy / d) * sp * dt;
        } else if (sp > 1) {
          const side = e.id % 2 ? 1 : -1;
          e.x += (-dy / d) * sp * 0.5 * dt * side;
          e.y += (dx / d) * sp * 0.5 * dt * side;
        }
      } else if (d > e.r + p.r - 4 && sp > 1) {
        e.x += (dx / d) * sp * dt;
        e.y += (dy / d) * sp * dt;
      }
      // 특성 타이머 — 돌진 준비와 원거리 사격(스턴 중에는 위에서 continue 되므로 여기 도달하지 않는다)
      if (trait === 'charger' && !e.dash && e.chargeWind <= 0) {
        const cfg = e.def.charge || {};
        e.chargeCd -= dt;
        if (e.chargeCd <= 0 && d < (cfg.range || 320) && d > 60) {
          e.chargeWind = cfg.wind || 0.32;
          e.chargeCd = (cfg.cd || 4.5) * rand(0.85, 1.25);
          e.atkAnimT = e.chargeWind;
          e.atkAnimDur = e.chargeWind;
        }
      }
      if (trait === 'shooter') {
        const cfg = e.def.shot || {};
        e.shotCd -= dt;
        if (e.shotCd <= 0 && d < (cfg.range || 340)) {
          e.shotCd = (cfg.cd || 3) * rand(0.85, 1.2);
          this.fireMobShot(e, cfg);
        }
      }
      e.x += e.knockX * dt;
      e.y += e.knockY * dt;
      e.knockX *= knockDecay;
      e.knockY *= knockDecay;
      e.x = clamp(e.x, 20, WORLD.w - 20);
      e.y = clamp(e.y, 20, WORLD.h - 20);
      e.angle = Math.atan2(dy, dx);
      e.bob += dt * (e.boss ? 3 : 7);
      // 접촉 피해
      e.atkT -= dt;
      if (d < e.r + p.r + 2 && e.atkT <= 0) {
        e.atkT = 0.85;
        e.atkAnimT = 0.32;
        e.atkAnimDur = 0.32;
        this.hurtPlayer(e.dmg, e);
      }
      let gx = (e.x / cell) | 0;
      let gy = (e.y / cell) | 0;
      if (gx < 0) gx = 0;
      else if (gx >= cols) gx = cols - 1;
      if (gy < 0) gy = 0;
      else if (gy >= SEP_ROWS) gy = SEP_ROWS - 1;
      buckets[gy * cols + gx].push(e);
    }

    // 밀집 완화 (그리드 이웃끼리)
    for (const e of this.enemies) {
      const gx = (e.x / cell) | 0;
      const gy = (e.y / cell) | 0;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bx = gx + ox;
          const by = gy + oy;
          if (bx < 0 || by < 0 || bx >= cols || by >= SEP_ROWS) continue;
          const b = buckets[by * cols + bx];
          if (!b.length) continue;
          for (let bi = 0; bi < b.length; bi++) {
            const o = b[bi];
            if (o.id <= e.id) continue;
            const dx = o.x - e.x;
            const dy = o.y - e.y;
            const min = e.r + o.r;
            const d2 = dx * dx + dy * dy;
            if (d2 < min * min && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const push = ((min - d) / d) * 0.5;
              const kx = dx * push;
              const ky = dy * push;
              const w1 = e.boss ? 0.1 : o.boss ? 0.9 : 0.5;
              e.x -= kx * w1;
              e.y -= ky * w1;
              o.x += kx * (1 - w1);
              o.y += ky * (1 - w1);
            }
          }
        }
      }
    }
    // 시체 정리
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        if (e === this.boss) this.boss = null;
      }
    }
    // 밀집 완화가 위치를 더 밀었고 시체도 정리됐다 — 이 스텝 뒤의 질의는 다시 만든 그리드를 쓴다.
    if (this._grid) this._grid.dirty = true;
  }

  // ---------- 보스 전투 패턴 (전조 → 발동 → 빈틈) ----------
  updateBoss(dt) {
    const b = this.boss;
    if (!b || b.dead) return;
    const pat = b.def.pattern;
    if (!pat || !pat.attacks || !pat.attacks.length) return;
    if (b.spawnT > 0) return; // 등장 연출 중에는 공격하지 않는다
    b.aiT -= dt;
    if (b.ai === 'chase') {
      if (b.aiT <= 0) {
        const atk = pat.attacks[b.attackIdx % pat.attacks.length];
        b.attackIdx++;
        this.beginBossAttack(b, atk);
      }
      return;
    }
    if (b.ai === 'telegraph') {
      // 전조 중에는 제자리에서 준비한다(플레이어가 보고 피할 수 있게)
      b.moveMul = 0;
      b.vulnMul = 1;
      if (b.aiT <= 0) this.fireBossAttack(b);
      return;
    }
    if (b.ai === 'active') {
      if (b.cur && b.cur.kind === 'charge') this.updateBossCharge(b, dt);
      if (b.aiT <= 0) this.beginBossRecover(b);
      return;
    }
    if (b.ai === 'recover') {
      b.moveMul = 0.35;
      b.vulnMul = BOSS_RECOVER_VULN;
      if (b.aiT <= 0) {
        b.ai = 'chase';
        // PHASE D — 스테이지·난이도별 보스 공세 간격(지옥은 빠르게, 쉬움은 여유 있게)
        const gapMul = ((this.stage && this.stage.bossGapMul) || 1) * ((this.difficulty && this.difficulty.bossGapMul) || 1);
        b.aiT = (pat.gap || 2.5) * rand(0.85, 1.15) * gapMul;
        b.cur = null;
        b.tell = null;
        b.vulnMul = 1;
        b.moveMul = 1;
      }
    }
  }

  beginBossAttack(b, atk) {
    const p = this.player;
    const ang = Math.atan2(p.y - b.y, p.x - b.x);
    b.cur = atk;
    b.ai = 'telegraph';
    b.aiT = atk.warn || 0.8;
    b.moveMul = 0;
    b.dash = null;
    b.dashHit = false;
    b.tgt = { x: p.x, y: p.y, angle: ang };
    const rgb = hexRgb(atk.color || '#ff8a5c');
    switch (atk.kind) {
      case 'charge':
        // PHASE D — 예고는 '실제로 부딪히는 넓이·거리'와 정확히 같다.
        //   부딪히는 폭 = 2×(보스 판정 반경 + 플레이어 반경 + 10) · 이동 거리 = 속도 × 발동 시간
        b.tell = {
          kind: 'line',
          angle: ang,
          len: Math.round((atk.speed || 700) * (atk.active || 0.5)),
          width: Math.round((b.r + p.r + 10) * 2),
          color: atk.color || '#ff8a5c',
          rgb,
          warn: atk.warn || 0.9,
        };
        Audio.play('warn');
        break;
      case 'volley':
        // 탄막은 '면'이 아니라 '조준선'이다 — 채운 부채꼴 대신 조준 콘(테두리만)으로 그린다.
        b.tell = { kind: 'fan', angle: ang, arc: atk.spread || 0.6, len: Math.round((atk.bulletSpeed || 330) * 0.9), color: atk.color || '#a8b6ff', rgb, warn: atk.warn || 0.85 };
        break;
      case 'barrage':
        // 사방 탄막은 시작점(보스 몸)에서 터진다 — 예고는 '총구 반경'만 표시하고 바깥 안전지대를 약속하지 않는다.
        b.tell = { kind: 'muzzle', radius: Math.round(b.r + (atk.bulletR || 10) + 8), color: atk.color || '#ff7a3a', rgb, warn: atk.warn || 0.9 };
        break;
      case 'nova':
        // 확산 파동의 실제 피해 = 반경 r0~maxR 를 지나가는 띠(band). 예고도 같은 안팎 반경으로 그린다.
        b.tell = {
          kind: 'ring',
          radius: Math.round((atk.maxR || 320) + (atk.band || 52) / 2),
          inner: Math.max(0, Math.round(b.r * 0.85 - (atk.band || 52) / 2)),
          color: atk.color || '#ff8a45',
          rgb,
          warn: atk.warn || 0.8,
        };
        break;
      case 'summon':
        b.tell = { kind: 'summon', radius: atk.radius || 110, color: atk.color || '#b06bff', rgb, warn: atk.warn || 0.95 };
        break;
      case 'zone': {
        // 전조 원을 공격 전에 깔아 둔다 — 플레이어는 차오르는 원을 보고 빠져나간다
        const n = atk.count || 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rand(-0.3, 0.3);
          const rr = i === 0 ? 0 : rand(60, atk.spread || 200);
          const x = clamp(p.x + Math.cos(a) * rr, 40, WORLD.w - 40);
          const y = clamp(p.y + Math.sin(a) * rr, 40, WORLD.h - 40);
          this.telegraphs.push({
            type: 'bossZone',
            x,
            y,
            radius: atk.radius || 72,
            delay: atk.warn || 1.0,
            t: 0,
            dmg: b.dmg * (atk.dmgMul || 0.7),
            dps: atk.hazardDps || 4,
            hazardLife: atk.hazardLife || 2.2,
            kindHazard: atk.kindHazard || 'poison',
            color: atk.color || '#7dff8a',
            col: rgb,
            bossId: b.id,
          });
        }
        b.tell = { kind: 'zone', color: atk.color || '#7dff8a', rgb, warn: atk.warn || 1.0 };
        break;
      }
      case 'slam': {
        this.telegraphs.push({
          type: 'bossSlam',
          x: clamp(p.x, 40, WORLD.w - 40),
          y: clamp(p.y, 40, WORLD.h - 40),
          radius: atk.radius || 168,
          delay: atk.warn || 1.1,
          t: 0,
          dmg: b.dmg * (atk.dmgMul || 1),
          color: atk.color || '#ffb15c',
          col: rgb,
          bossId: b.id,
        });
        b.tell = { kind: 'slam', color: atk.color || '#ffb15c', rgb, warn: atk.warn || 1.1 };
        Audio.play('warn');
        break;
      }
      default:
        b.tell = null;
    }
  }

  fireBossAttack(b) {
    const atk = b.cur;
    if (!atk) return;
    const p = this.player;
    const ang = b.tgt ? b.tgt.angle : Math.atan2(p.y - b.y, p.x - b.x);
    b.ai = 'active';
    b.aiT = atk.active || 0.15;
    b.tell = null;
    switch (atk.kind) {
      case 'charge': {
        const sp = atk.speed || 700;
        b.dash = { vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp };
        b.dashHit = false;
        b.moveMul = 0;
        this.effects.push({ type: 'ring', x: b.x, y: b.y, t: 0, life: 0.42, color: atk.color || '#ff8a5c', from: 18, to: 190 });
        this.shake(9, 0.35);
        Audio.play('warn');
        break;
      }
      case 'barrage': {
        const n = atk.count || 16;
        const base = Math.random() * TAU;
        for (let i = 0; i < n; i++) {
          const a = base + (i / n) * TAU;
          this.fireEnemyBullet({ x: b.x, y: b.y, angle: a, speed: atk.bulletSpeed || 250, dmg: b.dmg * (atk.dmgMul || 0.5), r: atk.bulletR || 10, color: atk.color || '#ff7a3a', ownerId: b.id });
        }
        this.shake(6, 0.3);
        Audio.play('bolt');
        break;
      }
      case 'volley': {
        const n = atk.count || 5;
        const spread = atk.spread || 0.6;
        for (let i = 0; i < n; i++) {
          const a = ang + (i - (n - 1) / 2) * (spread / Math.max(1, n - 1));
          this.fireEnemyBullet({ x: b.x, y: b.y, angle: a, speed: atk.bulletSpeed || 330, dmg: b.dmg * (atk.dmgMul || 0.55), r: atk.bulletR || 9, color: atk.color || '#a8b6ff', ownerId: b.id });
        }
        Audio.play('bolt');
        break;
      }
      case 'nova': {
        const r0 = b.r * 0.85;
        this.bossRings.push({
          x: b.x,
          y: b.y,
          r: r0,
          r0,
          t: 0,
          speed: atk.speed || 600,
          maxR: atk.maxR || 320,
          band: atk.band || 52,
          dmg: b.dmg * (atk.dmgMul || 0.6),
          color: atk.color || '#ff8a45',
          slow: atk.slow || 0,
          slowDur: atk.slowDur || 1.2,
          ownerId: b.id,
          hit: false,
        });
        this.shake(10, 0.4);
        Audio.play('meteor');
        break;
      }
      case 'summon': {
        const n = atk.count || 4;
        const mobs = (this.stage && this.stage.mobs) || ['fallen'];
        const mobId = atk.mob || pick(mobs);
        const rr = atk.radius || 110;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rand(-0.25, 0.25);
          this.spawnMob(mobId, { x: clamp(b.x + Math.cos(a) * rr, 40, WORLD.w - 40), y: clamp(b.y + Math.sin(a) * rr, 40, WORLD.h - 40) });
        }
        this.effects.push({ type: 'ring', x: b.x, y: b.y, t: 0, life: 0.55, color: atk.color || '#b06bff', from: 20, to: 160 });
        Audio.play('warn');
        break;
      }
      case 'zone':
      case 'slam': {
        // 실제 피해는 미리 깔아 둔 전조 원(telegraphs)이 발동 시점에 처리한다
        this.shake(4, 0.2);
        break;
      }
      default:
        break;
    }
    // 보스도 매 스텝 움직인다 — 이 스텝 뒤 질의(다음 스텝의 무기 조준)가 옛 위치를 쓰지 않게 무효화
    this.markEnemiesDirty();
  }

  beginBossRecover(b) {
    const atk = b.cur;
    b.ai = 'recover';
    b.aiT = (atk && atk.recover) || 1.0;
    b.dash = null;
    b.moveMul = 0.35;
    b.vulnMul = BOSS_RECOVER_VULN;
    this.texts.push({ x: b.x, y: b.y - b.size * 0.62, v: '빈틈', color: '#ffd98a', t: 0, life: 0.9, vy: -34, kind: 'normal' });
  }

  updateBossCharge(b, dt) {
    if (!b.dash) return;
    // 돌진 중 표시용 잔상
    const p = this.player;
    if (!b.dashHit && dist2(b.x, b.y, p.x, p.y) < (b.r + p.r + 10) * (b.r + p.r + 10)) {
      b.dashHit = true;
      this.hurtPlayer(b.dmg * ((b.cur && b.cur.dmgMul) || 1), b);
    }
    if (Math.random() < dt * 30) {
      this.spawnParticle('dust', b.x + rand(-b.r, b.r), b.y + b.r * 0.4, { vx: rand(-40, 40), vy: rand(-50, -10), r: 7, life: 0.4, color: '#6b5540', a: 0.4 });
    }
  }

  // ---------- 적 탄환 / 보스 확산 파동 ----------
  /**
   * PHASE D — 원거리 몹의 사격. 보스 탄환과 같은 배열·판정을 쓰고, 피해 종류만 mobProjectile 로 구분한다.
   * 각도는 시전 순간의 플레이어 방향을 기준으로 하고, count·spread 로 부채꼴을 만든다.
   */
  fireMobShot(e, cfg = {}) {
    const p = this.player;
    if (!p || !e || e.dead) return 0;
    // 탄막 예산 — 화면에 사격수가 많아도 초당 사격 횟자를 제한한다(보이는 것과 맞는 양으로).
    //   0.5초 창에 2회까지. 상한을 넘은 사격은 그냥 버리고(쿨다운은 이미 소모·초기화됨) 다음 기회를 노린다.
    if (!(this.time - (this.mobShotWinAt || -9) < 0.5)) {
      this.mobShotWinAt = this.time;
      this.mobShotWin = 0;
    }
    if ((this.mobShotWin || 0) >= 2) return 0;
    this.mobShotWin = (this.mobShotWin || 0) + 1;
    const n = Math.max(1, Math.round(cfg.count || 1));
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    const dmg = e.dmg * (cfg.mul === undefined ? 0.6 : cfg.mul);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * (cfg.spread || 0);
      this.fireEnemyBullet({
        x: e.x,
        y: e.y - e.size * 0.22,
        angle: a,
        speed: cfg.speed || 300,
        dmg,
        r: cfg.boltR || 8,
        color: cfg.color || '#e6dfc6',
        ownerId: e.id,
        mob: true,
        srcId: e.typeId,
        slow: cfg.slow || 0,
        slowDur: cfg.slowDur || 0,
        life: 2.4,
      });
    }
    this.effects.push({ type: 'spark', x: e.x, y: e.y - e.size * 0.25, t: 0, life: 0.18, color: cfg.color || '#e6dfc6', n: 3, tx: e.x, ty: e.y });
    e.atkAnimT = 0.36;
    e.atkAnimDur = 0.36;
    return n;
  }
  fireEnemyBullet(spec) {
    if (this.eBullets.length > 260) return null;
    const b = {
      r: 9,
      life: 3.2,
      color: '#ff7a3a',
      ...spec,
      vx: Math.cos(spec.angle) * spec.speed,
      vy: Math.sin(spec.angle) * spec.speed,
      t: 0,
    };
    this.eBullets.push(b);
    return b;
  }

  updateEnemyBullets(dt) {
    const p = this.player;
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      if (!b) continue;
      b.t += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      let gone = b.t >= b.life || b.x < 0 || b.y < 0 || b.x > WORLD.w || b.y > WORLD.h;
      if (!gone) {
        for (const bar of this.barriers) {
          if (dist2(b.x, b.y, bar.x, bar.y) < (bar.r + b.r) * (bar.r + b.r)) {
            gone = true;
            break;
          }
        }
      }
      if (!gone && p && dist2(b.x, b.y, p.x, p.y) < (b.r + p.r) * (b.r + p.r)) {
        this.hurtPlayer(b.dmg, b);
        if (b.slow) {
          // 몹 독탄의 둔화 — 보스 냉기 파동과 같은 필드를 쓴다
          p.slowMul = Math.max(p.slowMul || 0, b.slow);
          p.slowAuraT = Math.max(p.slowAuraT || 0, b.slowDur || 1.2);
        }
        gone = true;
      }
      if (gone) {
        const idx = this.eBullets.indexOf(b);
        if (idx >= 0) this.eBullets.splice(idx, 1);
      }
    }
  }

  updateBossRings(dt) {
    const p = this.player;
    for (let i = this.bossRings.length - 1; i >= 0; i--) {
      const rg = this.bossRings[i];
      if (!rg) continue;
      rg.t += dt;
      rg.r = rg.r0 + rg.speed * rg.t;
      if (!rg.hit && p) {
        const d = Math.hypot(p.x - rg.x, p.y - rg.y);
        if (Math.abs(d - rg.r) < rg.band / 2 + p.r) {
          rg.hit = true;
          this.hurtPlayer(rg.dmg, rg);
          if (rg.slow) {
            p.slowMul = rg.slow;
            p.slowAuraT = rg.slowDur || 1.2;
          }
        }
      }
      if (rg.r >= rg.maxR) {
        const idx = this.bossRings.indexOf(rg);
        if (idx >= 0) this.bossRings.splice(idx, 1);
      }
    }
  }

  /** 보스 사망/이탈 시 패턴·특수효과·참조를 완전히 정리한다 */
  clearBossFx(b) {
    if (!b) return;
    b.tell = null;
    b.dash = null;
    b.cur = null;
    b.tgt = null;
    b.vulnMul = 1;
    b.moveMul = 1;
    b.ai = 'chase';
    for (let i = this.telegraphs.length - 1; i >= 0; i--) if (this.telegraphs[i].bossId === b.id) this.telegraphs.splice(i, 1);
    for (let i = this.eBullets.length - 1; i >= 0; i--) if (this.eBullets[i].ownerId === b.id) this.eBullets.splice(i, 1);
    for (let i = this.bossRings.length - 1; i >= 0; i--) if (this.bossRings[i].ownerId === b.id) this.bossRings.splice(i, 1);
    for (let i = this.hazards.length - 1; i >= 0; i--) if (this.hazards[i].bossId === b.id) this.hazards.splice(i, 1);
  }

  // ---------- 적 공간 인덱스 (v2.8.7 PHASE F) ----------
  /** 적 위치·구성이 바뀌면 그리드를 무효화한다(다음 질의에서 한 번만 다시 만든다) */
  markEnemiesDirty() {
    if (this._grid) this._grid.dirty = true;
  }

  ensureEnemyGrid() {
    let g = this._grid;
    if (!g) g = this._grid = new EnemyGrid(WORLD.w, WORLD.h);
    if (g.dirty) g.build(this.enemies);
    return g;
  }

  /**
   * (x,y) 주변 pad 반경의 적 후보를 **id 오름차순**으로 돌려준다.
   *  · pad 는 "실제로 닿을 수 있는 최대 거리"(질의 반경 + 최대 적 반지름)를 넘겨야 한다.
   *  · 반환 배열은 내부 버퍼를 재사용한다(질의가 중첩되면 다음 버퍼를 쓴다). 바로 그 자리에서만 쓴다.
   */
  enemyCandidates(x, y, pad) {
    const grid = this.ensureEnemyGrid();
    const out = this._qpool.take();
    grid.query(x, y, pad, out);
    if (out.length > 1) out.sort(byId);
    return out;
  }

  /** 그리드가 기억하는 최대 적 반지름 — 후보 반경을 넉넉히 잡는 데 쓴다 */
  get enemyMaxR() {
    return this.ensureEnemyGrid().maxR;
  }

  // ---------- 범위 판정 헬퍼 (직업 스킬 공용) ----------
  nearestEnemy(x, y, range, exclude) {
    // 후보를 id 순으로 받으므로 "처음 나온 최소값" 규칙이 기존 enemies 배열 순회와 같다.
    const cand = this.enemyCandidates(x, y, range + this.enemyMaxR);
    let best = null;
    let bd = range * range;
    for (let i = 0; i < cand.length; i++) {
      const e = cand[i];
      if (e.dead || e.spawnT > 0.05) continue;
      if (exclude && exclude.has(e.id)) continue;
      const d2 = dist2(x, y, e.x, e.y);
      if (d2 < bd) {
        bd = d2;
        best = e;
      }
    }
    return best;
  }

  areaDamage(x, y, radius, dmg, opts = {}) {
    let n = 0;
    const cand = this.enemyCandidates(x, y, radius + this.enemyMaxR);
    for (let ci = 0; ci < cand.length; ci++) {
      const e = cand[ci];
      if (e.dead) continue;
      if (dist2(x, y, e.x, e.y) < (radius + e.r) * (radius + e.r)) {
        this.damageEnemy(e, dmg, opts);
        if (opts.stun) {
          // bossStunMul — 보스에겐 기절을 짧게만 건다(기본 1 = 기존 동작 그대로)
          const st = e.boss ? opts.stun * (opts.bossStunMul === undefined ? 1 : opts.bossStunMul) : opts.stun;
          if (st > 0) e.stun = Math.max(e.stun, st);
        }
        n++;
      }
    }
    return n;
  }

  coneDamage(x, y, angle, range, arc, dmg, opts = {}) {
    let n = 0;
    const half = arc / 2;
    const cand = this.enemyCandidates(x, y, range + this.enemyMaxR);
    for (let ci = 0; ci < cand.length; ci++) {
      const e = cand[ci];
      if (e.dead) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = Math.hypot(dx, dy);
      if (d > range + e.r) continue;
      let da = Math.atan2(dy, dx) - angle;
      while (da > Math.PI) da -= TAU;
      while (da < -Math.PI) da += TAU;
      if (Math.abs(da) > half) continue;
      this.damageEnemy(e, dmg, opts);
      n++;
    }
    return n;
  }

  addHazard(spec) {
    // PHASE E — 초월 장판에 '한 겹 더'를 그리기 위한 표시(그리기 전용 · 판정 무관).
    const hz = { t: 0, tick: 0, src: this.dmgSrc || null, evo: spec.evo === undefined ? !!this.dmgEvo : !!spec.evo, ...spec };
    this.hazards.push(hz);
    return hz;
  }

  /**
   * v2.8.6 PHASE E — 시전 연출(무기별 표식). 시각 전용이며 피해·판정에 관여하지 않는다.
   * 무기마다 다른 모양(WEAPON_FX.cast)을 플레이어 발밑에 짧게 그리고, 초월이면 한 겹 더 그린다.
   */
  castFx(weaponId, x, y, angle, opts = {}) {
    const fx = WEAPON_FX[weaponId];
    if (!fx) return null;
    const e = {
      type: 'cast',
      src: weaponId,
      shape: fx.cast,
      silhouette: fx.silhouette,
      x,
      y,
      angle: angle || 0,
      t: 0,
      life: (fx.castLife || 0.24) * (opts.evo ? 1.25 : 1),
      color: opts.color || fx.color,
      evo: !!opts.evo,
      radius: opts.radius || 0,
      arc: opts.arc || 0,
      ring: !!opts.ring,
      band: opts.band || 0,
      last: !!opts.last,
      target: opts.target || null,
      hit: !!opts.hit,
    };
    this.effects.push(e);
    this.fxStats.cast++;
    return e;
  }

  // ---------- 데미지 ----------
  /** 데미지 표시 모드 — 'full' | 'brief' | 'off' (표시만 바뀌고 피해 계산은 그대로) */
  setDamageMode(mode) {
    if (!DMG_MODES.includes(mode)) return this.dmgMode;
    this.dmgMode = mode;
    if (mode === 'off') this.texts.length = 0;
    this.textIndex.clear();
    return this.dmgMode;
  }

  /** 상한을 넘은 텍스트 정리 — 일반부터 지워 치명타·강력 스킬·보스 피해를 남긴다 */
  trimDamageTexts(limit, keep) {
    let guard = 0;
    while (this.texts.length > limit && guard++ < 200) {
      let idx = -1;
      for (const k of ['normal', 'crit', 'heavy', 'boss']) {
        idx = this.texts.findIndex((t) => (t.kind || 'normal') === k && t !== keep);
        if (idx >= 0) break;
      }
      if (idx < 0) break;
      const gone = this.texts.splice(idx, 1)[0];
      if (gone.target !== undefined && this.textIndex.get(gone.target) === gone) this.textIndex.delete(gone.target);
      this.dmgStats.trimmed++;
    }
  }

  /** 데미지 숫자 하나 — 모드·병합·상한을 여기서만 판단한다 */
  spawnDamageText(e, value, opts, crit, color) {
    const st = this.dmgStats;
    st.events++;
    const mode = this.dmgMode;
    if (mode === 'off') {
      st.suppressed++;
      return null;
    }
    const kind = e.boss ? 'boss' : opts.heavy ? 'heavy' : crit ? 'crit' : 'normal';
    // 일반·도트·연쇄 반복 피해 병합 (간략 모드) — 객체 생성을 줄인다
    if (mode === 'brief' && kind === 'normal') {
      const last = this.textIndex.get(e.id);
      if (last) {
        const win = DMG_MERGE[opts.tag] || DMG_MERGE.normal;
        if (this.time - last.mergeAt <= win) {
          last.v += value;
          last.count = (last.count || 1) + 1;
          last.t = 0;
          last.mergeAt = this.time;
          if (last.life < 0.82) last.life = 0.82;
          st.merged++;
          return last;
        }
      }
    }
    const cap = mode === 'brief' ? DMG_CAP.brief : DMG_CAP.full;
    let tx = e.x + rand(-12, 12);
    let ty = e.y - e.size * 0.35;
    // 같은 자리에 겹치지 않게 — 가까운 일반 숫자가 있으면 위로 한 칸씩 밀어 올린다(최대 3칸)
    if (kind === 'normal') {
      for (let s = 0; s < 3; s++) {
        let clash = false;
        for (let j = 0; j < this.texts.length; j++) {
          const o = this.texts[j];
          if ((o.kind || 'normal') !== 'normal') continue;
          const dx = o.x - tx;
          const dy = o.y - ty;
          if (dx * dx + dy * dy < 24 * 24) {
            clash = true;
            break;
          }
        }
        if (!clash) break;
        ty -= 16;
      }
    }
    const t = {
      x: tx,
      y: ty - (kind === 'normal' ? 0 : rand(2, 14)),
      v: value,
      color,
      crit,
      kind,
      target: e.id,
      count: 1,
      t: 0,
      mergeAt: this.time,
      life: kind === 'crit' ? 1.05 : kind === 'boss' ? 0.95 : kind === 'heavy' ? 0.9 : 0.72,
      vy: kind === 'crit' ? -104 : kind === 'boss' ? -88 : kind === 'heavy' ? -80 : -64,
    };
    this.texts.push(t);
    st.created++;
    if (this.texts.length > cap) {
      this.trimDamageTexts(cap, t);
      // 일반 숫자가 들어갈 자리가 없으면 새 일반 표시를 포기한다(중요 피해 보존)
      if (this.texts.length > cap && kind === 'normal') {
        this.texts.pop();
        st.suppressed++;
        return null;
      }
      this.trimDamageTexts(cap, t);
    }
    if (kind === 'normal') this.textIndex.set(e.id, t);
    return t;
  }

  damageEnemy(e, dmg, opts = {}) {
    if (e.dead) return 0;
    let final = dmg;
    let crit = false;
    if (opts.critChance && Math.random() < opts.critChance) {
      crit = true;
      final *= 1.75;
    }
    // 보스의 빈틈(recovery) 동안에는 더 큰 피해가 들어간다
    if (e.vulnMul && e.vulnMul !== 1) final *= e.vulnMul;
    // PHASE E — 서리술사 직업 특성('냉기 숙련'): 둔화된 적에게 주는 서리술사 무기 피해 +10%.
    //   제어(빙결·둔화)가 곷 피해로 이어지는 직업 정체성을 실제 수치로 옮긴 것이다.
    const srcOfHit = opts.src || this.dmgSrc;
    if (srcOfHit && this.hero && this.hero.id === 'sorceress' && (e.slow || 0) > 0.2) {
      const wdef = WEAPONS[srcOfHit];
      if (wdef && wdef.owner === 'sorceress') final *= 1.1;
    }
    final = Math.max(1, Math.round(final));
    const dealt = Math.min(final, Math.max(0, e.hp));
    e.hp -= final;
    // PHASE F — 이번 피해가 어떤 피드백인가(일반/보스/강한 공격/치명타). 플래시 세기·색도 여기서 정한다.
    const fbKind = classifyHitEvent({ crit, heavy: !!opts.heavy, boss: !!e.boss });
    const fbSpec = feedbackSpec(fbKind);
    e.flash = 0.12;
    e.hitFlash = fbSpec && fbSpec.flash ? fbSpec.flash.dur : 0.08;
    e.hitFlashMax = e.hitFlash;
    e.hitTint = fbSpec && fbSpec.flash ? fbSpec.flash.tint : '#ff5032';
    e.flashPower = fbSpec && fbSpec.flash ? fbSpec.flash.a : 0.5;
    e.hitPop = Math.max(e.hitPop || 0, (fbSpec && fbSpec.pop) || 0);
    // PHASE D(그래픽) — 피격 자세(2프레임)를 0.26초 보여 준다. 연속 피격에도 자세가 끊기지 않게 갱신만 한다.
    e.hurtT = Math.max(e.hurtT || 0, 0.26);
    e.hurtDur = 0.26;
    // 피격 방향 — 투사체가 준 방향이 있으면 그대로, 아니면 공격자(플레이어) 반대 방향
    const dir = opts.dir !== undefined ? opts.dir : Math.atan2(e.y - this.player.y, e.x - this.player.x);
    e.hitDir = dir;
    // PHASE F — 이벤트별 연출(링·지면 충격·잔상·파편·화면·흔들림). 판정에는 관여하지 않는다.
    this.emitFeedback(fbKind, e.x + Math.cos(dir) * e.r * 0.35, e.y - e.size * 0.28, {
      dir,
      color: crit ? '#ffe36b' : opts.color || undefined,
      scale: Math.max(0.8, Math.min(1.6, (e.size || 44) / 44)),
      lift: e.size * 0.2,
      from: e.boss || crit || opts.heavy ? this.player : null,
      bossShake: !!e.boss && fbKind === 'bossHit',
      playSound: false, // 소리는 아래 기존 확률 게이트에서 한 번만 낸다(난수 소비 순서 보존)
    });
    this.totalDamage += dealt;
    const src = srcOfHit;
    if (src) {
      const b = this.dmgBy[src] || (this.dmgBy[src] = { dmg: 0, hits: 0, kills: 0 });
      b.dmg += dealt;
      b.hits++;
      e.lastHitSrc = src;
    }
    if (opts.knock) {
      // v2.8.4 버그 수정 — 넉백은 '맞은 방향(dir)' 또는 '플레이어 반대 방향'으로 밀어야 한다.
      // 이전에는 e.angle(적→플레이어)을 그대로 써서 넉백이 적을 플레이어 쪽으로 끌어당겼고,
      // X축 성분만 더해서 세로 방향의 적은 전혀 밀리지 않았다.
      // PHASE D — brute(좀비·들소)는 knockResist 만큼 넉백이 줄어든다(단단한 몹의 정체성)
      const kn = opts.knock * (1 - (e.knockResist || 0));
      e.knockX += Math.cos(dir) * kn;
      e.knockY += Math.sin(dir) * kn;
    }
    const color = crit ? '#ffe36b' : opts.color || '#fff1d6';
    this.spawnDamageText(e, final, opts, crit, color);
    // v2.8.6 PHASE E — 타격 순간의 표식(적 위에 남는 무기별 임팩트). 초당 상한을 넘기면 일반 타는 생략한다.
    //   치명타·강타는 상한과 무관하게 항상 그린다(중요한 순간이 묻히지 않게).
    if (this.time - (this.hitMarkWindow || 0) > 0.1) {
      this.hitMarkWindow = this.time;
      this.hitMarkCount = 0;
    }
    const wantMark = crit || !!opts.heavy || (this.hitMarkCount || 0) < FX.hitMarkPerSec * 0.1;
    if (wantMark) {
      const wfx = src ? WEAPON_FX[src] : null;
      this.hitMarkCount = (this.hitMarkCount || 0) + 1;
      this.effects.push({
        type: 'hitMark',
        shape: (wfx && wfx.impact) || 'spark',
        x: e.x + Math.cos(dir) * e.r * 0.45,
        y: e.y - e.size * 0.3 + Math.sin(dir) * e.r * 0.3,
        dir,
        crit: !!crit,
        heavy: !!opts.heavy,
        punch: fbSpec ? fbSpec.pop || 0 : 0,
        size: e.size,
        src,
        color,
        // PHASE E — 타격 표식의 초월 여부(그리기 전용). 피해·확률과는 무관하다.
        evo: !!this.dmgEvo,
        t: 0,
        life: crit ? 0.34 : opts.heavy ? 0.28 : 0.2,
      });
      this.fxStats.hitMark++;
    } else {
      this.fxStats.hitMarkSkipped++;
    }
    // 피격 방향으로 튀는 파편
    const shards = crit ? 7 : 4;
    for (let i = 0; i < shards; i++) {
      const a = dir + (Math.random() - 0.5) * 1.2;
      const sp = 90 + Math.random() * (crit ? 270 : 150);
      this.spawnParticle('shard', e.x + Math.cos(dir) * e.r * 0.55, e.y - e.size * 0.3 + Math.sin(dir) * e.r * 0.3, {
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 45,
        r: crit ? 3.2 : 2.2,
        len: crit ? 11 : 6,
        ang: a,
        spin: (Math.random() - 0.5) * 22,
        life: 0.22 + Math.random() * 0.2,
        color: crit ? '#ffd66a' : opts.color || '#ffe9b0',
        a: 0.95,
      });
    }
    // 소리 게이트 — Math.random() 소비(0.55)는 기존과 동일하게 유지한다(난수 순서 = 피해 결과 보존).
    if (Math.random() < 0.55) Audio.play(fbSpec ? fbSpec.sound : (crit ? 'crit' : 'hit'));
    this.effects.push({
      type: 'spark',
      x: e.x + rand(-6, 6),
      y: e.y + rand(-6, 6),
      t: 0,
      life: 0.28,
      color: opts.color || '#ffd9a0',
      n: crit ? 8 : 4,
      tx: e.x,
      ty: e.y,
    });
    if (e.hp <= 0) this.killEnemy(e);
    return final;
  }

  /**
   * 처형(즉사) — 남은 체력이 이미 기준 이하인 '일반 몬스터'만 대상이다.
   * 보스·정예는 어떤 경우에도 처형되지 않는다(체력 피해로만 처리).
   * 피해량을 부풀리지 않기 위해 totalDamage에는 더하지 않고, 처치 기여도(src)만 남긴다.
   */
  executeEnemy(e, src, opts = {}) {
    if (!e || e.dead || e.boss || e.elite) return false;
    if (!(e.hp > 0)) return false;
    if (src) {
      if (!this.dmgBy[src]) this.dmgBy[src] = { dmg: 0, hits: 0, kills: 0 };
      e.lastHitSrc = src;
    }
    e.hp = 0;
    e.flash = 0.12;
    // PHASE F — 처형은 '치명타'와 다른 사건이다: 암전 + 세로 칼날 + 흰 파편 + 큰 지면 충격.
    const exSpec = feedbackSpec('execute');
    e.hitFlash = exSpec.flash ? exSpec.flash.dur : 0.08;
    e.hitFlashMax = e.hitFlash;
    e.hitTint = exSpec.flash ? exSpec.flash.tint : '#ffd6a0';
    e.flashPower = 0.6;
    e.hitPop = exSpec.pop || 0;
    this.emitFeedback('execute', e.x, e.y - e.size * 0.2, {
      dir: Math.atan2(e.y - this.player.y, e.x - this.player.x),
      color: opts.color || '#ffd6a0',
      scale: Math.max(0.8, Math.min(1.6, (e.size || 44) / 44)),
      lift: e.size * 0.2,
      from: this.player,
    });
    this.effects.push({ type: 'executeBurst', x: e.x, y: e.y, t: 0, life: 0.42, color: opts.color || '#ffd6a0', radius: e.size });
    // v2.8.6 — 처형 순간의 표식(짧은 암전 + 세로 칼날). 섬광이 아니라 '한 번 꺼지는' 연출로 강조한다.
    this.effects.push({ type: 'executeFlash', x: e.x, y: e.y, t: 0, life: 0.36, color: opts.color || '#ffd6a0', radius: e.size });
    this.texts.push({ x: e.x, y: e.y - e.size * 0.55, v: '처형', color: '#ffb070', crit: true, kind: 'crit', t: 0, life: 0.9, vy: -84 });
    this.killEnemy(e);
    return true;
  }

  /** 사망 연출 레코드 — 개체 판정과 무관한 그리기 전용 목록 */
  spawnDeathFx(e) {
    if (!e || !e.def) return;
    const boss = !!e.boss;
    const fx = {
      id: e.def.id,
      boss,
      x: e.x,
      y: e.y,
      size: e.size,
      dir: Math.cos(e.angle || 0) < 0 ? -1 : 1,
      t: 0,
      // 몹 0.6초 · 정예 0.8초 · 보스 1.5초 (사망 시트 4프레임 = fps 6.7 / 5 / 2.7)
      fps: boss ? 2.7 : e.elite ? 5 : 6.7,
      dur: boss ? 1.5 : e.elite ? 0.8 : 0.6,
    };
    this.deathFx.push(fx);
    if (this.deathFx.length > 24) this.deathFx.shift();
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    // PHASE D(그래픽) — 사망 시트(4프레임)를 그 자리에서 재생한다. 개체는 기존처럼 즉시 배열에서 빠지므로
    // (경험치·충돌·판정에 영향 없음) 화면에는 시체 연출만 남는다.
    this.spawnDeathFx(e);
    if (e.lastHitSrc && this.dmgBy[e.lastHitSrc]) this.dmgBy[e.lastHitSrc].kills++;
    this.kills++;
    this.stats.killed++;
    this.gold += Math.round(e.gold);
    // PHASE F — 처치 피드백은 한 곳: 몬스터/정예/보스가 서로 다른 파편·지면 충격·소리를 갖는다.
    const killKind = e.boss ? 'bossKill' : e.elite ? 'eliteKill' : 'kill';
    this.emitFeedback(killKind, e.x, e.y - (e.size || 44) * 0.18, {
      color: e.boss ? '#ff7a4a' : e.elite ? '#ffd06a' : '#b07a4a',
      scale: Math.max(0.9, Math.min(2.2, (e.size || 44) / 44)),
      lift: (e.size || 44) * 0.25,
      dir: e.angle || 0,
      bossShake: !!e.boss,
    });
    this.effects.push({
      type: 'death',
      x: e.x,
      y: e.y,
      t: 0,
      life: e.boss ? 1.4 : 0.5,
      color: e.boss ? '#ff7a4a' : '#b07a4a',
      size: e.size,
    });
    if (e.boss) {
      // 패턴·특수효과·참조 정리 → HUD 체력바도 즉시 사라진다
      this.clearBossFx(e);
      if (this.boss === e) this.boss = null;
      this.bossKilledT = 2.4;
      this.lastBossKill = { id: e.def.id, name: e.def.name, at: +this.time.toFixed(2) };
      this.bossLog.push({ e: 'kill', index: e.bossIndex, id: e.def.id, t: +this.time.toFixed(2) });
      if (!this.bossesKilled.includes(e.def.id)) this.bossesKilled.push(e.def.id);
      this.dropChest(e.x, e.y);
      for (let i = 0; i < 8; i++) this.dropGem(e.x + rand(-50, 50), e.y + rand(-50, 50), 3);
      this.spawnPickup('meat', e.x + rand(-40, 40), e.y + rand(-40, 40));
      Audio.play('chest');
      this.toast(e.def.name + ' 처치!', '전리품을 획득하라', '#ffd98a');
      const final = e.isFinal || (this.finalPhase && e.def.id === this.stage.final);
      if (final) {
        this.finalBossDefeated = true;
        this.bossQueue.length = 0;
        this.nextBossNotice = null;
        this.bossStatus = 'killed';
        Audio.setMusicMode(null);
        this.endRun(true);
      } else if (this.bossQueue.length) {
        // 대기 중인 다음 보스를 잠시 뒤에 등장시킨다
        this.bossSpawnDelay = 2.6;
        this.nextBossNotice = { t: 1.3, def: this.bossQueue[0].def };
        this.bossKilledT = 1.0;
        this.bossStatus = 'killed';
        Audio.setMusicMode('battle');
      } else {
        Audio.setMusicMode('battle');
      }
      return;
    }

    // 시체 기록 (강령술사 시체 폭발용)
    this.corpses.push({ x: e.x, y: e.y, t: this.time });
    if (this.corpses.length > 70) this.corpses.shift();

    // 보석
    // PHASE D — 난이도 경험치 배율(쉬움 1.25 / 보통 1.0 / 어려움 0.9). 정예는 기존처럼 보석당 3XP 고정.
    const xpMul = (this.difficulty && this.difficulty.xpMul) || 1;
    const xpPer = e.elite ? 3 : Math.max(0.25, Math.round(e.xp * xpMul * 100) / 100);
    const gems = e.elite ? 5 : e.typeId === 'cowChampion' ? 2 : 1;
    for (let i = 0; i < gems; i++) {
      this.dropGem(e.x + rand(-14, 14), e.y + rand(-14, 14), xpPer);
    }
    if (Math.random() < 0.055) this.spawnPickup('meat', e.x, e.y);
    if (Math.random() < 0.012) this.spawnPickup('magnet', e.x, e.y);
    if (Math.random() < 0.008) this.spawnPickup('bomb', e.x, e.y);
    if (e.elite) this.dropChest(e.x, e.y);
  }

  hurtPlayer(dmg, from) {
    const p = this.player;
    if (this.phase !== 'playing' || p.invuln > 0) return;
    // 영구 방어력 — 받는 피해 = 피해 × stats.js 방어 곡선(100강 = ×0.625)
    let taken = Math.max(1, dmg * damageTakenMul(this.perm.def));
    // PHASE E — 직업별 생존 정체성(수치 인플레 없이 '움직이는 법'이 값을 갖게 한다)
    //   추적자 '바람의 사냥꾼': 이동 중에는 받는 피해 10% 감소
    if (this.hero && this.hero.id === 'amazon' && p.moving) taken = Math.max(1, taken * 0.9);
    p.lastTaken = taken;
    p.hp -= taken;
    //   서리술사 '냉기 숙련(서리 Ÿ갑)': 피격 순간 주변 적이 얼어 둔화된다(2.5초에 1회)
    if (this.hero && this.hero.id === 'sorceress' && (this.frostGuardT || 0) <= 0) {
      this.frostGuardT = 2.5;
      const guardR = 150;
      const cand = this.enemyCandidates(p.x, p.y, guardR + this.enemyMaxR);
      for (let i = 0; i < cand.length; i++) {
        const e = cand[i];
        if (e.dead) continue;
        if (dist2(p.x, p.y, e.x, e.y) < (guardR + e.r) * (guardR + e.r)) {
          e.slow = Math.max(e.slow, 0.45);
          e.slowT = Math.max(e.slowT, 1.2);
        }
      }
      this.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.3, color: '#b9e8ff', from: 12, to: guardR });
    }
    {
      const kind = from
        ? from.mob
          ? 'mobProjectile'
          : from.boss
            ? 'bossContact'
            : from.def
              ? (from.elite ? 'eliteContact' : 'mobContact')
              : from.ownerId !== undefined
                ? 'bossProjectile'
                : from.dps !== undefined
                  ? 'bossHazard'
                  : 'bossZone'
        : 'other';
      const id = from && from.def ? from.def.id : from && from.srcId ? from.srcId : from && from.bossId ? from.bossId : null;
      this.hurtBy[kind] = (this.hurtBy[kind] || 0) + 1;
      this.hurtEvents++;
      this.lastHurt = { kind, id, at: +this.time.toFixed(2), dmg: +taken.toFixed(1) };
    }
    p.invuln = 0.55;
    p.hurtT = 0.6;    this.shake(11, 0.4);
    // 피격 섬광 파편
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * TAU;
      this.spawnParticle('shard', p.x + Math.cos(a) * 10, p.y - 26 + Math.sin(a) * 12, {
        vx: Math.cos(a) * (90 + Math.random() * 130),
        vy: Math.sin(a) * (90 + Math.random() * 110) - 60,
        r: 2.6,
        len: 8,
        ang: a,
        spin: (Math.random() - 0.5) * 16,
        life: 0.3 + Math.random() * 0.2,
        color: '#ff5a4a',
        a: 0.9,
      });
    }
    Audio.play('hurt');
    this.hooks.onHurt?.(dmg);
    if (from) {
      const a = Math.atan2(p.y - from.y, p.x - from.x);
      this.effects.push({ type: 'hurtBurst', x: p.x, y: p.y, t: 0, life: 0.4, color: '#ff3b3b', angle: a });
    }
    if (p.hp <= 0) {
      p.hp = 0;
      this.endRun(false);
    }
  }

  // ---------- 투사체 ----------
  updateProjectiles(dt) {
    const list = this.projectiles;
    const maxR = this.enemyMaxR; // 투사체 루프 동안 적 크기는 변하지 않는다 — 한 번만 읽는다
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      // v2.8.4 — 최종 보스 처치로 endRun → cleanupRunFx가 이 배열을 비우면 남은 인덱스가 undefined가 된다.
      // (telegraphs · hazards 루프와 같은 방어)
      if (!pr) continue;
      // 유도 화살 — 살아 있는 표적을 계속 쫓아 방향을 튼다
      if (pr.homing) {
        const target = pr.target && !pr.target.dead ? pr.target : this.nearestEnemy(pr.x, pr.y, 760, pr.hits);
        pr.target = target;
        if (target) {
          const sp = Math.hypot(pr.vx, pr.vy) || 1;
          let cur = Math.atan2(pr.vy, pr.vx);
          let da = Math.atan2(target.y - pr.y, target.x - pr.x) - cur;
          while (da > Math.PI) da -= TAU;
          while (da < -Math.PI) da += TAU;
          const maxTurn = pr.homing * dt;
          cur += clamp(da, -maxTurn, maxTurn);
          pr.vx = Math.cos(cur) * sp;
          pr.vy = Math.sin(cur) * sp;
          pr.angle = cur;
        }
      }
      // 얼음 파편 방출 (얼음 구체)
      if (pr.emit) {
        pr.emitT = (pr.emitT === undefined ? pr.emit.every : pr.emitT) - dt;
        if (pr.emitT <= 0) {
          pr.emitT = pr.emit.every;
          const base = Math.atan2(pr.vy, pr.vx);
          // v2.8.4 — 방출 1회에 고유 id를 붙인다(같은 방출의 파편이 한 대상을 1회만 때리게).
          const emitId = (this.shardEmitSeq = (this.shardEmitSeq || 0) + 1);
          for (let k = 0; k < pr.emit.count; k++) {
            const side = k % 2 ? 1 : -1;
            const a = base + side * (Math.PI / 2) + (Math.random() - 0.5) * 0.5;
            this.fireProjectile({
              kind: 'shard',
              x: pr.x,
              y: pr.y,
              vx: Math.cos(a) * 330,
              vy: Math.sin(a) * 330,
              r: 9,
              dmg: pr.emit.dmg,
              pierce: 2,
              life: 0.72,
              angle: a,
              color: pr.color,
              slow: pr.slow,
              slowDur: pr.slowDur,
              blockable: false,
              shardEmit: emitId,
              src: pr.src || null,
            });
          }
        }
      }
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.angle += (pr.spin || 0) * dt;
      // 왕복(부메랑) — 나가고 돌아오며 '진행 방향별 대상 1회'씩 타격한다.
      // 추적자 회전 표창 등 후속 왕복 무기도 이 경로를 그대로 공유한다(pr.return = {out, back, dmgMul}).
      if (pr.return) {
        if (!pr.returned) {
          pr.returnT += dt;
          if (pr.returnT >= (pr.return.out || 0.42)) {
            pr.returned = true;
            pr.returnT = 0;
            pr.hits.clear(); // 복귀 구간에서 같은 대상을 한 번 더 맞을 수 있게
            pr.pierce = pr.return.pierce === undefined ? pr.pierce0 : pr.return.pierce;
            pr.life = Math.min(pr.life, pr.return.back || 0.5);
            this.effects.push({ type: 'ring', x: pr.x, y: pr.y, t: 0, life: 0.22, color: pr.color, from: 4, to: 30 });
          }
        } else {
          const p = this.player;
          const sp = Math.hypot(pr.vx, pr.vy) || 1;
          // 복귀는 매 프레임 시전자 쪽으로 방향을 잡는다(직선 복귀) — 되돌아오는 길에 있는 적을 그대로 벤다.
          const tx = p.x;
          const ty = p.y - 12;
          const dx = tx - pr.x;
          const dy = ty - pr.y;
          const d = Math.hypot(dx, dy) || 1;
          pr.vx = (dx / d) * sp;
          pr.vy = (dy / d) * sp;
          pr.angle = Math.atan2(pr.vy, pr.vx);
          // 시전자에게 돌아오면 사라진다(복귀 비행 종료)
          if (d < 30) pr.life = 0;
        }
      }
      if (pr.trail) {
        pr.trail.push({ x: pr.x, y: pr.y });
        if (pr.trail.length > 8) pr.trail.shift();
      }
      // 기둥
      let blocked = false;
      if (pr.blockable !== false) {
        for (const b of this.barriers) {
          if (dist2(pr.x, pr.y, b.x, b.y) < (b.r + pr.r) * (b.r + pr.r)) {
            blocked = true;
            break;
          }
        }
      }
      let hit = false;
      if (!blocked) {
        // v2.8.7 PHASE F — 모든 투사체 × 모든 적(O(P×E)) → 주변 셀의 후보만 검사.
        //   후보는 id 오름차순이라 관통 소모 순서·난수(치명타) 순서가 기존 루프와 같다.
        const cand = this.enemyCandidates(pr.x, pr.y, pr.r + maxR + 4);
        for (let ci = 0; ci < cand.length; ci++) {
          const e = cand[ci];
          if (e.dead || pr.hits.has(e.id)) continue;
          const rr = e.r + pr.r;
          if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
            // v2.8.4 — 같은 방출에서 나온 파편은 한 대상을 1회만 때린다. 방출은 구체 중심에서
            // 일어나므로 몸집 큰 보스 안에서는 파편 전부가 같은 프레임에 꽂혔다. 중복 파편은 피해 없이
            // 그 자리에서 흡수한다(관통 소모 없음 · 살아 있는 파편 수가 늘지 않아 비용도 그대로).
            // 판정은 충돌 분기 안에서만 한다 — 모든 적 × 모든 투사체마다 검사하면 비용이 커진다.
            if (pr.shardEmit !== undefined && e.shardEmit === pr.shardEmit) {
              hit = true;
              break;
            }
            pr.hits.add(e.id);
            if (pr.shardEmit !== undefined) e.shardEmit = pr.shardEmit;
            const dmgMul = pr.returned && pr.return ? (pr.return.dmgMul === undefined ? 1 : pr.return.dmgMul) : 1;
            const dmg = this.damageEnemy(e, pr.dmg * dmgMul, {
              color: pr.color,
              critChance: pr.critChance,
              knock: pr.knock,
              dir: Math.atan2(pr.vy, pr.vx),
              src: pr.src || null,
              // v2.8.2 — 피해 종류 구분(직접/폭발/파편)은 집계와 검증에만 쓰이고 전투 계산은 그대로다
              tag: pr.tag,
            });
            if (pr.slow) {
              e.slow = Math.max(e.slow, pr.slow);
              e.slowT = Math.max(e.slowT, pr.slowDur || 1.5);
            }
            if (pr.freeze) {
              // v2.8.4 — 보스는 빙결도 짧게만(패턴 정지는 없음). 이전에는 보스에도 전체 빙결이 걸려
              // 서리 폭풍 초월 장판 안에서 보스가 사실상 영구 정지했다.
              const fz = pr.freeze;
              const st = e.boss ? fz * BOSS_CC_MUL : fz;
              e.stun = Math.max(e.stun, st);
              e.freezeT = Math.max(e.freezeT || 0, st);
              e.slow = 1;
              e.slowT = Math.max(e.slowT, pr.freeze + 0.4);
            }
            if (pr.dot) {
              e.poisonDps = Math.max(e.poisonDps || 0, pr.dot);
              e.poisonT = Math.max(e.poisonT || 0, pr.dotDur || 2);
              e.poisonSrc = pr.src || null;
            }
            if (pr.onHit) pr.onHit(this, e, pr);
            if (pr.pierce > 0) pr.pierce--;
            if (pr.pierce <= 0) {
              hit = true;
              break;
            }
          }
        }
      }
      if (hit || blocked || pr.life <= 0 || pr.x < 0 || pr.y < 0 || pr.x > WORLD.w || pr.y > WORLD.h) {
        // onHitOnly — 명중했을 때만 터지는 폭발(확산탄). 지정이 없으면 기존처럼 수명·충돌 시에도 터진다.
        if (pr.boom && (!pr.boom.onHitOnly || hit)) {
          this.explode(pr.x, pr.y, pr.boom.radius, pr.boom.dmg, pr.boom.color, { ...pr.boom, src: pr.src || null });
        }
        if (hit && pr.shatter) {
          // 숫자(기존: 파편 수)와 객체(신규: 피해·속도·종류 지정) 모두 지원한다.
          const sp = typeof pr.shatter === 'object' && pr.shatter ? pr.shatter : null;
          const n = Math.max(1, Math.round(sp ? sp.count || 8 : pr.shatter));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU + (sp ? 0.22 : 0);
            this.fireProjectile({
              kind: sp ? sp.kind || 'shard' : 'shard',
              x: pr.x,
              y: pr.y,
              vx: Math.cos(a) * (sp ? sp.speed || 320 : 300),
              vy: Math.sin(a) * (sp ? sp.speed || 320 : 300),
              r: sp ? 8 : 10,
              dmg: sp ? sp.dmg : pr.dmg * 0.4,
              pierce: sp ? 1 : 2,
              life: sp ? sp.life || 0.6 : 0.7,
              angle: a,
              color: sp ? sp.color || pr.color : pr.color,
              slow: sp ? undefined : 0.5,
              slowDur: sp ? undefined : 1.4,
              tag: sp ? sp.tag : undefined,
              blockable: false,
              // 파편은 이미 맞은 대상(폭발을 일으킨 적)을 다시 때리지 않는다 — 몸집 큰 보스에 파편이 몰려 ‘산탄’이 되는 것을 막는다
              ignore: sp ? [...pr.hits] : undefined,
              src: pr.src || null,
            });
          }
        }
        list.splice(i, 1);
        continue;
      }
    }
  }

  fireProjectile(spec) {
    if (this.projectiles.length > 400) return;
    const pr = {
      kind: 'arrow',
      r: 8,
      pierce: 1,
      life: 1.6,
      angle: 0,
      spin: 0,
      color: '#ffd9a0',
      ...spec,
      src: spec.src || this.dmgSrc || null,
      // v2.8.6 PHASE E — 초월 공격은 화면에서 한 겹 더(크기·잔상·고리)로 구분한다.
      //   무기 업데이트 중이면 그 무기의 초월 여부를 그대로 물려받는다(분열·파편도 같은 무기).
      evo: spec.evo === undefined ? !!this.dmgEvo : !!spec.evo,
      // 왕복형이 복귀 시 관통을 되돌리기 위해 발사 시점의 관통 수를 보존한다
      pierce0: spec.pierce === undefined ? 1 : spec.pierce,
      returnT: 0,
      returned: false,
      trail: spec.trail === true ? [] : spec.trail || null,
      // ignore — 이미 맞은 대상 목록(파편 등). 지정이 없으면 빈 Set(기존 동작 그대로)
      hits: new Set(spec.ignore || []),
    };
    this.projectiles.push(pr);
    return pr;
  }

  explode(x, y, radius, dmg, color = '#ff9a4a', opts = {}) {
    const src = opts.src || this.dmgSrc || null;
    const cand = this.enemyCandidates(x, y, radius + this.enemyMaxR);
    for (let ci = 0; ci < cand.length; ci++) {
      const e = cand[ci];
      if (e.dead) continue;
      if (dist2(x, y, e.x, e.y) < (radius + e.r) * (radius + e.r)) {
        this.damageEnemy(e, dmg, { color, critChance: 0.12, knock: 40, heavy: true, src, tag: opts.tag });
      }
    }
    this.effects.push({ type: 'explosion', x, y, t: 0, life: 0.55, color, radius });
    this.shake(9, 0.3);
    Audio.play('meteor');
    if (opts.burn) {
      // 플레이어가 남긴 불길 — 적만 태우고 시전자(영웅)는 다치지 않는다(v2.6 버그 수정)
      const srcW = src ? (this.wpns || []).find((w) => w.id === src) : null;
      this.hazards.push({ x, y, r: radius * 0.9, t: 0, life: opts.burn, dps: dmg * 0.25, tick: 0, color, src, friendly: true, evo: opts.evo === undefined ? !!(srcW && srcW.evo) : !!opts.evo });
    }
  }

  // ---------- 장판 예고 ----------
  updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      // 폭발/보스 사망으로 배열이 도중에 비워질 수 있으므로 항상 실체를 확인한다
      if (!tg) continue;
      tg.t += dt;
      if (tg.t >= tg.delay) {
        const p = this.player;
        if (tg.type === 'meteor') {
          this.explode(tg.x, tg.y, tg.radius, tg.dmg, tg.color || '#ff8a45', { burn: tg.burn, src: tg.src || null });
        } else if (tg.type === 'fist') {
          // 성광 기둥 — 천상의 기둥 + 십자 성탄
          this.effects.push({ type: 'pillar', x: tg.x, y: tg.y, t: 0, life: 0.6, color: tg.color || '#fff0a8', radius: tg.radius });
          this.areaDamage(tg.x, tg.y, tg.radius, tg.dmg, { color: tg.color || '#fff0a8', critChance: 0.1, knock: 34, heavy: true, src: tg.src || null });
          const n = tg.cross || 4;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU + 0.42;
            this.fireProjectile({
              kind: 'holyBolt',
              x: tg.x,
              y: tg.y,
              vx: Math.cos(a) * 780,
              vy: Math.sin(a) * 780,
              r: 9,
              dmg: tg.crossDmg,
              pierce: 5,
              life: 0.8,
              angle: a,
              color: tg.color || '#fff0a8',
              blockable: false,
              src: tg.src || null,
            });
          }
          // PHASE F — 직접 대입 대신 shake()를 쓴다(사용자 설정 0~100%가 모든 흔들림에 적용된다)
          this.shake((this.cam.shake || 0) + 6, 0.2);
          Audio.play('bolt');
        } else if (tg.type === 'seismic') {
          // 대지 강타 — 지면 폭발(적만 맞는다). 초월이면 폭발 지점에 잔류 균열을 남긴다.
          this.areaDamage(tg.x, tg.y, tg.radius, tg.dmg, {
            color: tg.color || '#c9965a',
            critChance: 0.1,
            knock: 26,
            heavy: true,
            src: tg.src || null,
          });
          this.effects.push({ type: 'quakeBurst', x: tg.x, y: tg.y, t: 0, life: 0.5, color: tg.color || '#c9965a', radius: tg.radius });
          if (tg.crack) {
            // 중첩/장판 수 제한 — 오래된 균열부터 정리한다(무한 누적 방지)
            const maxCracks = tg.crack.max || 6;
            let guard = 0;
            while (this.hazards.filter((h) => h.kind === 'crack').length >= maxCracks && guard++ < 24) {
              const idx = this.hazards.findIndex((h) => h.kind === 'crack');
              if (idx < 0) break;
              this.hazards.splice(idx, 1);
            }
            const tickEvery = 0.4;
            this.addHazard({
              kind: 'crack',
              x: tg.x,
              y: tg.y,
              r: tg.radius * 0.82,
              life: tg.crack.life || 1.8,
              tickEvery,
              tickDmg: (tg.crack.dps || 18) * tickEvery,
              friendly: true, // 자기 피해 방지 — 플레이어는 균열에 다치지 않는다
              color: tg.color || '#c9965a',
              src: tg.src || null,
            });
          }
          this.shake(4, 0.16);
          Audio.play('quake');
        } else if (tg.type === 'arrowRain') {
          // 화살비 — 낙하 화살 하나가 명중 지점에 작은 충격 피해를 준다(플레이어는 맞지 않는다).
          // 연출(화살이 꽂히는 지점)과 실제 피해 반경이 같은 값을 쓴다.
          this.areaDamage(tg.x, tg.y, tg.radius * 0.8, tg.dmg, { color: tg.color || '#b9e0ff', critChance: 0.08, knock: 12, src: tg.src || null, tag: 'direct' });
          this.effects.push({ type: 'arrowImpact', x: tg.x, y: tg.y, t: 0, life: 0.34, color: tg.color || '#b9e0ff', radius: tg.radius });
        } else if (tg.type === 'bossZone' || tg.type === 'bossSlam') {
          // 보스 장판 / 착지 강타 — 전조 원이 다 차면 터지고 플레이어만 맞는다
          const isSlam = tg.type === 'bossSlam';
          this.effects.push({
            type: isSlam ? 'explosion' : 'poisonBurst',
            x: tg.x,
            y: tg.y,
            t: 0,
            life: isSlam ? 0.6 : 0.7,
            color: tg.color || '#ffb15c',
            radius: tg.radius,
          });
          if (dist2(p.x, p.y, tg.x, tg.y) < (tg.radius + p.r) * (tg.radius + p.r)) {
            this.hurtPlayer(tg.dmg, { x: tg.x, y: tg.y });
          }
          if (isSlam) {
            this.shake(13, 0.45);
            this.effects.push({ type: 'ring', x: tg.x, y: tg.y, t: 0, life: 0.5, color: tg.color || '#ffb15c', from: 20, to: tg.radius * 1.35 });
            Audio.play('meteor');
          } else {
            this.hazards.push({
              x: tg.x,
              y: tg.y,
              r: tg.radius * 0.86,
              t: 0,
              life: tg.hazardLife || 2.2,
              dps: tg.dps || 4,
              tick: 0,
              color: tg.color || '#7dff8a',
              kind: tg.kindHazard || 'poison',
              enemySide: true,
              bossId: tg.bossId,
            });
            Audio.play('hit');
          }
        } else {
          // 독 장판
          this.effects.push({ type: 'poisonBurst', x: tg.x, y: tg.y, t: 0, life: 0.7, color: tg.color, radius: tg.radius });
          if (dist2(p.x, p.y, tg.x, tg.y) < (tg.radius + p.r) * (tg.radius + p.r)) {
            this.hurtPlayer(tg.dmg, { x: tg.x, y: tg.y });
          }
          this.hazards.push({ x: tg.x, y: tg.y, r: tg.radius * 0.8, t: 0, life: 2.2, dps: 5, tick: 0, color: tg.color });
          Audio.play('hit');
        }
        const idx = this.telegraphs.indexOf(tg);
        if (idx >= 0) this.telegraphs.splice(idx, 1);
      }
    }
  }

  updateHazards(dt) {
    const p = this.player;
    const maxR = this.enemyMaxR;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      if (!hz) continue;
      hz.t += dt;
      hz.tick -= dt;
      if (hz.tick <= 0) {
        hz.tick = hz.tickEvery || 0.5;
        const dmg = hz.tickDmg !== undefined ? hz.tickDmg : (hz.dps || 0) * 0.5;
        // 보스가 깔은 장판은 적을 해치지 않는다(아군 피해 방지)
        if (!hz.enemySide && (dmg > 0 || hz.slow || hz.freeze)) {
          const cand = this.enemyCandidates(hz.x, hz.y, hz.r + maxR);
          for (let ci = 0; ci < cand.length; ci++) {
            const e = cand[ci];
            if (e.dead) continue;
            if (dist2(hz.x, hz.y, e.x, e.y) < (hz.r + e.r) * (hz.r + e.r)) {
              this.damageEnemy(e, dmg, { color: hz.color, tag: 'dot', src: hz.src || null });
              if (hz.slow) {
                e.slow = Math.max(e.slow, hz.slow);
                e.slowT = Math.max(e.slowT, hz.slowDur || 1.2);
              }
              if (hz.freeze) {
                // v2.8.4 — 장판 빙결도 보스에게는 짧게만(발 구르기 bossStunMul 0.25와 같은 기준)
                const st = e.boss ? hz.freeze * BOSS_CC_MUL : hz.freeze;
                e.stun = Math.max(e.stun, st);
                e.freezeT = Math.max(e.freezeT || 0, st);
              }
            }
          }
        }
        if (!hz.friendly && dist2(p.x, p.y, hz.x, hz.y) < (hz.r * 0.8 + p.r) * (hz.r * 0.8 + p.r)) {
          this.hurtPlayer(hz.dps || 4, hz);
        }
      }
      // ---- v2.8.3 허드라(설치형 자동 사격탑) ----
      // 새 엔티티 배열 없이 hazards에 shoot 훅만 둔다. 수명·정리 규칙은 기존 장판 루프를 그대로 쓴다.
      if (hz.shoot && !hz.enemySide) {
        hz.shootT = (hz.shootT === undefined ? 0.25 : hz.shootT) - dt;
        if (hz.shootT <= 0) {
          const cfg = hz.shoot;
          hz.shootT = cfg.every || 0.8;
          const rangeR = cfg.range || 600;
          const mr = rangeR * rangeR;
          // v2.8.7 PHASE F — 후보만 받아 거리순으로 정렬한다(전 적 순회 + 객체 배열 생성 제거).
          //   동점이면 id 순(= 기존 배열 순서)이라 목표 선택이 같다.
          const cand = this.enemyCandidates(hz.x, hz.y, rangeR + maxR);
          const near = [];
          for (let ci = 0; ci < cand.length; ci++) {
            const e = cand[ci];
            if (e.dead || e.spawnT > 0.05) continue;
            const d2 = dist2(hz.x, hz.y, e.x, e.y);
            if (d2 <= mr) near.push({ e, d2 });
          }
          if (near.length) {
            near.sort((a, b) => a.d2 - b.d2);
            const n = Math.max(1, cfg.shells || 1);
            const sx = hz.x;
            const sy = hz.y - 20;
            for (let k = 0; k < n; k++) {
              const t = near[k % near.length].e;
              const ang = Math.atan2(t.y - sy, t.x - sx);
              this.fireProjectile({
                kind: 'hydraShell',
                x: sx,
                y: sy,
                vx: Math.cos(ang) * (cfg.speed || 560),
                vy: Math.sin(ang) * (cfg.speed || 560),
                r: 9,
                dmg: cfg.dmg,
                pierce: cfg.pierce || 1,
                life: 1.8,
                angle: ang,
                color: hz.color,
                src: hz.src || null,
                evo: !!hz.evo,
                tag: 'direct',
                critChance: 0.06,
                trail: true,
              });
            }
            const t0 = near[0].e;
            this.effects.push({ type: 'hydraSpit', x: sx, y: sy, t: 0, life: 0.22, color: hz.color, angle: Math.atan2(t0.y - sy, t0.x - sx) });
            Audio.play('hydraSpit');
          }
        }
      }
      if (hz.t >= hz.life) {
        const idx = this.hazards.indexOf(hz);
        if (idx >= 0) this.hazards.splice(idx, 1);
      }
    }
  }

  // ---------- 픽업 ----------
  dropGem(x, y, xp) {
    // 화면에 보석이 너무 많아지면 가장 가까운 보석에 흡수시켜 성능과 가독성을 지킨다
    if ((this.gemCount || 0) >= 80) {
      let best = null;
      let bd = Infinity;
      for (const p of this.pickups) {
        if (p.type !== 'gem') continue;
        const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best) {
        best.xp = Math.min(20, best.xp + xp);
        return;
      }
    }
    this.gemCount = (this.gemCount || 0) + 1;
    this.pickups.push({
      type: 'gem',
      x: clamp(x, 10, WORLD.w - 10),
      y: clamp(y, 10, WORLD.h - 10),
      xp,
      r: 9,
      vx: rand(-40, 40),
      vy: rand(-40, 40),
      attract: false,
      t: 0,
      bob: Math.random() * TAU,
    });
  }

  spawnPickup(type, x, y) {
    this.pickups.push({
      type,
      x: clamp(x, 16, WORLD.w - 16),
      y: clamp(y, 16, WORLD.h - 16),
      r: type === 'chest' ? 22 : 14,
      t: 0,
      bob: Math.random() * TAU,
    });
    // 치트 방지: 픽업 상한 — 잘려 나간 보석만큼 gemCount도 줄여 실제 보석 수와 어긋나지 않게 한다
    if (this.pickups.length > 520) {
      const removed = this.pickups.splice(0, this.pickups.length - 520);
      const gemsRemoved = removed.filter((p) => p.type === 'gem').length;
      if (gemsRemoved) this.gemCount = Math.max(0, (this.gemCount || 0) - gemsRemoved);
    }
  }

  dropChest(x, y) {
    this.spawnPickup('chest', x + rand(-20, 20), y + rand(-20, 20));
  }

  updatePickups(dt) {
    const p = this.player;
    const pr = p.pickup || 78;
    const damp = Math.pow(0.02, dt); // dt 만의 함수 — 픽업마다 다시 계산하지 않는다
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const g = this.pickups[i];
      g.t += dt;
      g.bob += dt * 5;
      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d = Math.hypot(dx, dy) || 1;
      if (g.type === 'gem') {
        if (g.vx || g.vy) {
          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.vx *= damp;
          g.vy *= damp;
        }
        const pull = g.attract || d < pr;
        if (pull) {
          const sp = 460 + Math.min(600, g.t * 120);
          g.x += (dx / d) * sp * dt;
          g.y += (dy / d) * sp * dt;
        } else if (g.t > 5) {
          // 오래 남은 보석은 천천히 끌려온다(놓친 경험치 손실 방지)
          const sp = 50 + Math.min(180, (g.t - 5) * 22);
          g.x += (dx / d) * sp * dt;
          g.y += (dy / d) * sp * dt;
        }
        if (d < 20) {
          this.addXp(g.xp);
          this.gemCount = Math.max(0, (this.gemCount || 1) - 1);
          this.pickups.splice(i, 1);
          this.gemCombo++;
          this.comboTimer = 0.6;
          Audio.play('gem', { combo: this.gemCombo });
          this.stats.pickups++;
          this.effects.push({ type: 'gemSpark', x: g.x, y: g.y, t: 0, life: 0.3, color: '#8ff7ff' });
          continue;
        }
      } else if (d < (g.r + p.r) * 0.95) {
        this.pickups.splice(i, 1);
        this.collect(g);
      }
    }
  }

  collect(g) {
    const p = this.player;
    if (g.type === 'meat') {
      const heal = Math.round(p.maxHp * 0.22);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      p.healFlash = 1;
      Audio.play('heal');
      this.texts.push({ x: p.x, y: p.y - 40, v: '+' + heal, color: '#7dff9b', t: 0, life: 1, vy: -50, kind: 'normal' });
    } else if (g.type === 'magnet') {
      for (const q of this.pickups) if (q.type === 'gem') q.attract = true;
      Audio.play('magnet');
      this.toast('영혼 자석', '모든 보석이 끌려온다', '#8fd8ff');
      this.effects.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.8, color: '#8fd8ff', from: 20, to: 900 });
    } else if (g.type === 'bomb') {
      Audio.play('bomb');
      this.shake(22, 0.75);
      this.effects.push({ type: 'explosion', x: p.x, y: p.y, t: 0, life: 0.9, color: '#ffcf6b', radius: 320 });
      const px = p.x;
      const py = p.y;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.boss) {
          this.damageEnemy(e, 420, { color: '#fff0a0', critChance: 0.2 });
        } else if (dist2(px, py, e.x, e.y) < 560 * 560) {
          this.damageEnemy(e, 9999, { color: '#fff0a0' });
        }
      }
      this.toast('심판의 폭탄', '화면의 적을 쓸어버린다', '#ffcf6b');
    } else if (g.type === 'chest') {
      Audio.play('chest');
      this.gold += Math.round(25 * (this.difficulty?.goldMul || 1));
      this.effects.push({ type: 'chestBurst', x: g.x, y: g.y, t: 0, life: 0.9, color: '#ffd26b' });
      this.openChest();
    }
  }

  openChest() {
    // 간편 성장·자동 성장 — 보물상자는 선택창을 띄우지 않고 즉시 보상한다(#42780)
    if (this.levelMode !== 'manual') {
      this.chestAutoReward();
      return;
    }
    this.levelQueue++;
    this.pendingChest = true;
    this.hooks.onLevelUp?.(this.player.level, this.pendingChest);
  }

  addXp(n) {
    const p = this.player;
    p.xp += n;
    this.xpTotal = (this.xpTotal || 0) + n;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = xpNeededFor(p.level, this.levelMode, this.growthCurveK);
      this.levelQueue++;
      this.effects.push({ type: 'levelPulse', x: p.x, y: p.y, t: 0, life: 0.9, color: '#ffe28a' });
      // PHASE F — 레벨업은 9번째 이벤트: 금빛 지면 충격 + 솟는 파편 + 화면 금빛(히트스톱 없음).
      this.emitFeedback('levelUp', p.x, p.y, { playSound: false });
      Audio.play('levelup');
    }
    if (this.levelQueue > 0) this.queueLevelWindow(false);
  }

  // ---------- 레벨업 방식 3종 (#42780) ----------
  /**
   * 레벨업 방식을 바꾼다. 판 도중에도 즉시 적용된다.
   *  · manual — 매 레벨업마다 카드 선택(지금까지의 동작)
   *  · growth — 간편 성장. 레벨업은 적게, 카드 한 장은 2단계.
   *  · auto   — 선택창 없이 우선순위대로 즉시 적용
   *  현재 레벨의 경험치 요구량은 바꾸지 않는다(다음 레벨부터 새 곡선).
   */
  setLevelMode(mode) {
    const next = normalizeLevelMode(mode);
    if (next === this.levelMode) return this.levelMode;
    this.levelMode = next;
    if (this.player) {
      // 선택창이 떠 있는 상태에서 방식을 바꾸면(디버그 API·화면 전환) 그 창의 처리 주인을 새 방식으로 넘긴다.
      const wasLevelup = this.phase === 'levelup';
      if (wasLevelup) this.phase = 'playing';
      if (this.levelQueue > 0) {
        if (next === 'auto') this.drainQueueAuto();
        else if (this.phase === 'playing') this.queueLevelWindow(true);
      } else if (wasLevelup) {
        this.hooks.onCardsClosed?.();
      }
    }
    return this.levelMode;
  }

  /**
   * 쌓인 레벨업을 어떻게 처리할지 정한다.
   *  · auto   — 창 없이 즉시 소비
   *  · growth — 선택창 사이 최소 전투 시간을 보장(몰아서 띄우기)
   *  · manual — 지금처럼 즉시
   * force=true 면 최소 간격을 무시한다(방식 전환·초기 진입).
   */
  queueLevelWindow(force = false) {
    if (this.levelQueue <= 0) return;
    if (this.levelMode === 'auto') {
      this.drainQueueAuto();
      return;
    }
    if (this.phase !== 'playing') return;
    const gap = this.levelMode === 'manual' ? 0 : this.minBattleGap;
    if (!force && this.time - this.lastWindowClosedAt < gap) return; // 전투를 조금 더 보장하고 다음 프레임에 다시 시도
    // 간편 성장 — 더 키울 것이 없으면(모든 장착 슬롯 최대) 창 대신 보상으로 바꾼다(#42780)
    if (this.levelMode === 'growth') {
      let guard = 0;
      while (this.levelQueue > 0 && guard++ < 60 && !this.hasGrowthChoice(this.buildChoices(3, false))) {
        this.levelQueue = Math.max(0, this.levelQueue - 1);
        this.grantBonus();
      }
      if (this.levelQueue <= 0) {
        this.pendingChest = false;
        this.lastWindowClosedAt = this.time;
        this.hooks.onCardsClosed?.();
        return;
      }
    }
    this.pendingChest = false;
    this.hooks.onLevelUp?.(this.player.level, false);
  }

  /** 쌓인 레벨업을 잘 처리 — 매 프레임 호출해도 안전(처리할 것이 없으면 즉시 반환) */
  pumpLevelQueue() {
    if (this.levelQueue > 0 && this.phase === 'playing') this.queueLevelWindow(false);
  }

  /** 자동 성장 우선순위 — 초월 > 장착 무기 강화 > 짝 패시브 > 새 무기 > 패시브 > 회복 > 금화 */
  autoChoice(choices) {
    const p = this.player;
    const paired = {};
    for (const w of this.wpns) {
      const def = WEAPONS[w.id];
      if (def) paired[def.passive] = true;
    }
    const score = (c) => {
      switch (c.kind) {
        case 'evolve':
          return 1000;
        case 'weaponUp':
          return 900 + (5 - (c.level || 5)) * 4;
        case 'weaponNew':
          return 700;
        case 'passiveNew':
          return paired[c.id] ? 850 : 640;
        case 'passiveUp':
          return 600 + (5 - (c.level || 5)) * 2;
        case 'heal':
          return p.hp / p.maxHp < 0.45 ? 400 : 60;
        case 'gold':
          return 10;
        default:
          return 1;
      }
    };
    let best = null;
    let bs = -1;
    for (const c of choices) {
      const s = score(c);
      if (s > bs) {
        bs = s;
        best = c;
      }
    }
    return best;
  }

  /** 자동 성장 — 쌓인 레벨업을 우선순위대로 즉시 적용한다(선택창·일시정지 없음) */
  drainQueueAuto() {
    let guard = 0;
    while (this.levelQueue > 0 && guard++ < 120) {
      const choices = this.buildChoices(3, false);
      if (!this.hasGrowthChoice(choices)) {
        this.levelQueue = Math.max(0, this.levelQueue - 1);
        this.grantBonus();
        continue;
      }
      const card = this.autoChoice(choices);
      this.applyCard(card, { auto: true, source: 'auto' });
      // 선택창 대신 한 줄 안내 — 전투를 끊지 않는다
      this.feed(card.kind === 'evolve' ? `${card.title} 초월` : `${card.title} Lv.${card.level || ''}`.trim(), card.kind === 'evolve' ? '#ffd166' : '#c9b6ff');
    }
    if (this.phase === 'playing' && this.levelQueue === 0) this.hooks.onCardsClosed?.();
  }

  /** 선택지에 성장 카드(무기·패시브·초월)가 하나라도 있는가 */
  hasGrowthChoice(choices) {
    return (choices || []).some((c) => c.kind !== 'heal' && c.kind !== 'gold');
  }

  /**
   * 보물상자 자동 보상 — 초월 기회가 있으면 초월, 아니면 성장 강화 하나, 둘 다 없으면 금화·회복.
   * 선택창 없이 적용하고 짧게 안내만 남긴다.
   */
  chestAutoReward() {
    this.chestAutoCount = (this.chestAutoCount || 0) + 1;
    const choices = this.buildChoices(3, true);
    const bonusGold = () => Math.round(60 * (this.difficulty?.goldMul || 1));
    if (this.hasGrowthChoice(choices)) {
      const card = this.autoChoice(choices);
      this.applyCard(card, { auto: true, source: 'chest' });
      this.feed(card.kind === 'evolve' ? `보물상자 — ${card.title} 초월` : `보물상자 — ${card.title} 강화`, card.kind === 'evolve' ? '#ffd166' : '#c9b6ff');
      return card;
    }
    const g = bonusGold();
    this.gold += g;
    if (this.player.hp < this.player.maxHp * 0.6) this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.player.maxHp * 0.25);
    this.feed(`보물상자 — 금화 ${g}`, '#ffd166');
    return null;
  }

  /** 최대 성장 이후 레벨업 — 창 대신 보상(금화·회복)으로 바꾼다 */
  grantBonus() {
    this.bonusCount = (this.bonusCount || 0) + 1;
    const g = Math.round(50 * (this.difficulty?.goldMul || 1));
    this.gold += g;
    const p = this.player;
    if (p && p.hp < p.maxHp * 0.85) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.18);
    this.feed(`모두 최대 성장 — 금화 ${g}`, '#ffd166');
    return g;
  }

  /** 화면 토스트 피드(자동 성장·보물상자·최대 성장 안내) — 전투를 끊지 않는다 */
  feed(text, color = '#ffe28a') {
    const item = { text, color, t: 0 };
    this.levelFeed.push(item);
    if (this.levelFeed.length > 4) this.levelFeed.shift();
    this.hooks.onFeed?.(item);
    return item;
  }

  // ---------- 카드 ----------
  buildChoices(count = 3, preferEvolve = false) {
    const out = [];
    // 간편 성장 — 카드 한 장이 2단계를 올리므로 표시(Lv.x → Lv.y)도 실제 결과와 맞춘다
    const steps = this.growthSteps();
    // 현재 직업의 고유 스킬 4종만 등장한다(타 직업 스킬 절대 배제).
    const classIds = weaponsFor(this.hero.id);
    const push = (c) => {
      if (!c) return;
      const key = c.kind + ':' + c.id;
      if (out.find((o) => o.kind + ':' + o.id === key)) return;
      out.push(c);
    };

    // 진화
    for (const w of this.wpns) {
      const def = WEAPONS[w.id];
      if (!def) continue;
      if (w.lv >= 5 && !w.evo && this.passiveLv(def.passive) >= 1) {
        push({
          kind: 'evolve',
          id: def.evo.id,
          weaponId: def.id,
          title: def.evo.name,
          // v2.8.4 PHASE B — 초월 카드에서 어떤 패시브가 조건인지 바로 보이게 한다(짝 패시브 재배치 대응)
          sub: `${def.name} 초월 · ${PASSIVES[def.passive].name} Lv.1`,
          desc: def.evo.flavor,
          icon: def.icon,
          color: def.evo.color,
          badge: '초월',
        });
      }
    }
    // 신규 무기 — 슬롯 상한(3칸)에 여유가 있을 때만 카드가 뜬다
    if (this.wpns.length < MAX_WEAPONS) {
      const owned = new Set(this.wpns.map((w) => w.id));
      const pool = classIds.filter((id) => !owned.has(id));
      for (const id of pool) {
        const def = WEAPONS[id];
        push({
          kind: 'weaponNew',
          id,
          title: def.name,
          sub: steps > 1 ? `새 무기 · Lv.${steps}` : '새 무기',
          desc: def.flavor,
          icon: def.icon,
          color: def.color,
          badge: `Lv.${steps}`,
          level: steps,
        });
      }
    }
    // 무기 업그레이드
    for (const w of this.wpns) {
      if (w.evo || w.lv >= 5) continue;
      const def = WEAPONS[w.id];
      const to = Math.min(5, w.lv + steps);
      push({
        kind: 'weaponUp',
        id: w.id,
        title: def.name,
        sub: `Lv.${w.lv} → Lv.${to}`,
        desc: def.flavor,
        icon: def.icon,
        color: def.color,
        badge: `Lv.${to}`,
        level: to,
      });
    }
    // 패시브
    for (const id of Object.keys(PASSIVES)) {
      const def = PASSIVES[id];
      const lv = this.passiveLv(id);
      if (lv >= def.max) continue;
      const to = Math.min(def.max, lv + steps);
      push({
        kind: lv === 0 ? 'passiveNew' : 'passiveUp',
        id,
        title: def.name,
        sub: lv === 0 ? (steps > 1 ? `새 능력 · Lv.${to}` : '새 능력') : `Lv.${lv} → Lv.${to}`,
        desc: def.desc(to),
        icon: def.icon,
        color: def.color,
        badge: `Lv.${to}`,
        level: to,
      });
    }

    // 셔플 (진화는 우선 노출 — 여러 초월이 있으면 매번 돌아가며 뜨게)
    const evolved = out.filter((c) => c.kind === 'evolve');
    const rest = out.filter((c) => c.kind !== 'evolve');
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    for (let i = evolved.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [evolved[i], evolved[j]] = [evolved[j], evolved[i]];
    }
    const chosen = [];
    let evoPicked = 0;
    for (const c of evolved) {
      if (chosen.length >= count - 1) break;
      if (preferEvolve ? evoPicked < 2 : Math.random() < 0.62) {
        chosen.push(c);
        evoPicked++;
      }
      if (evoPicked >= 2) break;
    }
    for (const c of rest) {
      if (chosen.length >= count) break;
      chosen.push(c);
    }
    if (chosen.length < count) {
      for (const c of evolved) if (chosen.length < count && !chosen.includes(c)) chosen.push(c);
    }
    // 초반이라도 무기 성장 선택지가 하나는 보이게(패시브만 뜨는 답답함 방지)
    if (!chosen.some((c) => c.kind === 'weaponNew' || c.kind === 'weaponUp' || c.kind === 'evolve')) {
      const w = out.find((c) => c.kind === 'weaponNew') || out.find((c) => c.kind === 'weaponUp');
      if (w) chosen[chosen.length - 1] = w;
    }
    while (chosen.length < count) {
      if (chosen.every((c) => c.kind !== 'heal')) {
        chosen.push({
          kind: 'heal',
          id: 'heal' + chosen.length,
          title: '생명의 샘',
          sub: '회복',
          desc: `최대체력의 35%를 회복한다.`,
          icon: 'heart',
          color: '#ff6b8a',
          badge: '회복',
        });
      } else {
        chosen.push({
          kind: 'gold',
          id: 'gold' + chosen.length,
          title: '악마의 금화',
          sub: '금화',
          desc: '금화 40닢을 획득한다.',
          icon: 'coin',
          color: '#ffd166',
          badge: '금화',
        });
      }
    }
    return chosen.slice(0, count);
  }

  /** 간편 성장·자동 성장에서 이번 카드가 올려 주는 성장 단계(수동 모드는 항상 1) */
  growthSteps() {
    return this.levelMode === 'manual' ? 1 : this.growthStepCount || GROWTH_STEPS;
  }

  /** 성장 곡선 가중치 실험용 덮어쓰기(측정·검증 전용). 다음 레벨부터 적용된다 */
  setGrowthCurve(k) {
    this.growthCurveK = Math.max(0, Math.min(1, Number(k) || 0));
    return this.growthCurveK;
  }

  /** 성장 단계 실험용 덮어쓰기(측정·검증 전용, 화면 설정에는 없다) */
  setGrowthSteps(n) {
    this.growthStepCount = Math.max(1, Math.min(5, Math.floor(Number(n) || GROWTH_STEPS)));
    return this.growthStepCount;
  }

  /**
   * 카드 적용.
   *  opts.auto   — 자동 성장/보물상자 자동 적용. 선택창을 열지 않고(큐 소비만) 호출자가 이어서 처리한다.
   *  opts.source — 기록 출처(manual·auto·chest)
   *  간편 성장에서는 성장 카드가 growthSteps() 만큼 한 번에 오른다(선택 횟수는 절반, 총 성장량은 유지).
   */
  applyCard(card, opts = {}) {
    const p = this.player;
    if (!card) return;
    const steps = this.growthSteps();
    if (card.kind === 'evolve') {
      const w = this.wpns.find((x) => x.id === card.weaponId);
      if (w) {
        w.evo = true;
        w.lv = 5;
        // 초월 시 무기 런타임 상태(연속 타격 기록·발 구르기 대기열 등)를 초기화한다
        resetWeaponRuntime(w);
        Audio.play('evolve');
        this.shake(17, 0.65);
        this.toast(WEAPONS[w.id].evo.name, '무기 초월', WEAPONS[w.id].evo.color);
        this.effects.push({ type: 'evolveBurst', x: p.x, y: p.y, t: 0, life: 1.4, color: WEAPONS[w.id].evo.color });
        this.hooks.onEvolve?.({ weapon: WEAPONS[w.id], name: WEAPONS[w.id].evo.name });
      }
    } else if (card.kind === 'weaponNew') {
      if (this.addWeapon(card.id, true)) {
        const w = this.wpns.find((x) => x.id === card.id);
        if (w && steps > 1) w.lv = Math.min(5, w.lv + (steps - 1));
      }
    } else if (card.kind === 'weaponUp') {
      const w = this.wpns.find((x) => x.id === card.id);
      if (w) w.lv = Math.min(5, w.lv + steps);
    } else if (card.kind === 'passiveNew' || card.kind === 'passiveUp') {
      for (let i = 0; i < steps; i++) this.addPassive(card.id);
    } else if (card.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * (steps > 1 ? 0.5 : 0.35));
      p.healFlash = 1;
      Audio.play('heal');
    } else if (card.kind === 'gold') {
      this.gold += Math.round((steps > 1 ? 70 : 40) * (this.difficulty?.goldMul || 1));
      Audio.play('gem');
    }
    this.levelQueue = Math.max(0, this.levelQueue - 1);
    this.pendingChest = false;
    const source = opts.source || (opts.auto ? 'auto' : this.levelMode === 'manual' ? 'manual' : 'growth');
    this.levelPickLog.push({ t: +this.time.toFixed(2), kind: card.kind, id: card.id, source, steps, level: this.player.level });
    if (opts.auto) return;
    Audio.play('click');
    if (this.levelQueue > 0) {
      this.phase = 'levelup';
      this.hooks.onLevelUp?.(this.player.level, false);
    } else {
      this.phase = 'playing';
      this.lastWindowClosedAt = this.time;
      this.hooks.onCardsClosed?.();
    }
  }

  // ---------- 이펙트/텍스트 ----------
  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      if (e.type === 'spark') {
        e.x += (e.tx - e.x) * 6 * dt;
        e.y += (e.ty - e.y) * 6 * dt;
      }
      if (e.t >= e.life) this.effects.splice(i, 1);
    }
    // PHASE F — 화면 전체 섬광(치명타·처형·정예/보스 처치·레벨업). 그리기 전용 한 겹.
    if (this.screenFlash) {
      this.screenFlash.t += dt;
      if (this.screenFlash.t >= this.screenFlash.life) this.screenFlash = null;
    }
  }

  updateTexts(dt) {
    const decay = Math.pow(0.05, dt); // dt 만의 함수 — 숫자마다 다시 계산하지 않는다
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt;
      t.y += t.vy * dt;
      t.vy *= decay;
      if (t.t >= t.life) {
        this.texts.splice(i, 1);
        if (t.target !== undefined && this.textIndex.get(t.target) === t) this.textIndex.delete(t.target);
      }
    }
  }

  toast(text, sub, color = '#ffd98a') {
    this.banner = { text, sub, color, t: 0, life: 2.0 };
    this.hooks.onToast?.(text, sub, color);
  }

  startPause() {
    if (this.phase !== 'playing' && this.phase !== 'levelup') return;
    this.prevPhase = this.phase;
    this.phase = 'paused';
    Audio.play('click');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.phase = this.prevPhase === 'levelup' ? 'levelup' : 'playing';
    Audio.play('click');
  }

  // 한 판 진행도(%) — 최종 보스 처치 성공(finalBossDefeated)일 때만 100%.
  // 그 전(최종 보스 등장 전·대기열 대기·전투 중·사망·중도 나가기)에는 시간이 180초를 넘겨도 99%가 상한.
  runProgress() {
    if (this.finalBossDefeated) return 100;
    if (!this.stage || !this.stage.duration) return 0;
    return clamp(Math.min(99, Math.floor((this.time / this.stage.duration) * 100)), 0, 99);
  }

  runInfo(reason) {
    const victory = reason === 'victory';
    const pct = this.runProgress();
    return {
      victory,
      quit: reason === 'quit',
      pct,
      reason,
      runId: this.runId,
      bosses: [...(this.bossesKilled || [])],
      coins: this.gold,
      level: this.player ? this.player.level : 1,
      kills: this.kills,
      gold: this.gold,
      // 실제 생존 시간 — stage.duration(180초)로 자르지 않고 결과 화면·기록에 그대로 쓴다
      time: this.time,
      rawTime: this.time,
      stage: this.stage,
      hero: this.hero,
      difficulty: this.difficulty,
      weapons: this.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: w.evo, name: WEAPONS[w.id]?.name })),
      passives: { ...this.passives },
      dps: Math.round(this.totalDamage / Math.max(1, this.time)),
      perm: { ...this.perm },
    };
  }

  /** 승리/패배 — 정산은 한 판에 한 번만(settled 가드) */
  endRun(victory) {
    if (this.settled) return false;
    if (this.phase === 'dead' || this.phase === 'victory' || this.phase === 'quit') return false;
    this.settled = true;
    this.phase = victory ? 'victory' : 'dead';
    this.cleanupRunFx();
    Audio.setMusicMode(null);
    if (!victory) Audio.play('die');
    const info = this.runInfo(victory ? 'victory' : 'dead');
    this.runSettledInfo = info;
    this.hooks.onEnd?.(info);
    return true;
  }

  /** 일시정지 → 나가기(중도 종료) — 그때까지의 진행도만큼 정산한다 */
  quitRun() {
    if (this.settled || !this.player || !this.stage) return false;
    if (!['playing', 'levelup', 'paused'].includes(this.phase)) return false;
    this.settled = true;
    const wasPaused = this.phase;
    this.phase = 'quit';
    this.cleanupRunFx();
    Audio.setMusicMode(null);
    const info = this.runInfo('quit');
    info.fromPhase = wasPaused;
    this.runSettledInfo = info;
    this.hooks.onEnd?.(info);
    return true;
  }

  /** 한 판이 끝났거나 나갈 때 — 보스 패턴·탄환·장판 잔여물 정리(결과 화면 뒤에 공격이 남지 않게) */
  cleanupRunFx() {
    if (this.boss && !this.boss.dead) this.clearBossFx(this.boss);
    this.eBullets.length = 0;
    this.bossRings.length = 0;
    this.telegraphs.length = 0;
    // v2.8.4 — 플레이어가 만든 장판·투사체도 남김없이 정리한다.
    // 이전에는 bossId 장판·crack·arrowfield·frost·hydra·hydraShell만 지워서 서리 폭풍 얼음 장판·독 웅덩이·
    // 불길 장판과 일반 투사체가 결과 화면 뒤에 그대로 남았다(종류별 목록을 관리하는 방식이라 누락이 생긴다).
    this.hazards.length = 0;
    this.projectiles.length = 0;
    // 무기 런타임 상태(발 구르기 연속 충격파 대기열 등)도 함께 정리 — 사망·중도나가기 뒤에 남지 않게
    for (const w of this.wpns || []) resetWeaponRuntime(w);
    this.bossQueue.length = 0;
    this.nextBossNotice = null;
    this.bossSpawnDelay = 0;
  }

  /** 판 길이 실험(3분↔5분) — 다음 start()부터 적용. 0이면 스테이지 기본값 */
  setRunLength(sec) {
    this.runDuration = Math.max(0, Number(sec) || 0);
    return this.runDuration;
  }

  // ---------- 테스트/디버그 ----------
  /** 상태이상 인원수(검증·HUD 진단용) — 빙결/기절/둔화를 서로 다른 상태로 센다 */
  statusCounts() {
    let freeze = 0;
    let stun = 0;
    let slow = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if ((e.freezeT || 0) > 0.05) freeze++;
      else if ((e.stun || 0) > 0.05) stun++;
      if ((e.slow || 0) > 0.2) slow++;
    }
    return { freeze, stun, slow };
  }

  /** PHASE F — 피드백 진단(검증·디버그 전용 · 화면에 쓰지 않는다) */
  feedbackState() {
    return {
      enabled: this.fxEnabled,
      prefs: { ...this.fxPrefs },
      shakeScale: this.shakeScale,
      byEvent: { ...this.fxStats.byEvent },
      log: this.feedbackLog.map((x) => ({ ...x })),
      screen: this.screenFlash ? { ...this.screenFlash } : null,
      effects: this.effects.length,
      particles: this.particles.length,
    };
  }

  getSnapshot() {
    const p = this.player;
    if (!p) return { phase: this.phase };
    return {
      phase: this.phase,
      time: +this.time.toFixed(2),
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      level: p.level,
      xp: p.xp,
      xpNext: p.xpNext,
      levelMode: this.levelMode,
      runScale: this.runScale,
      levelQueue: this.levelQueue,
      kills: this.kills,
      gold: this.gold,
      difficulty: (this.difficulty || DIFFICULTIES[0]).id,
      difficultyName: (this.difficulty || DIFFICULTIES[0]).name,
      difficultyMul: this.difficulty ? { hp: this.difficulty.hpMul, dmg: this.difficulty.dmgMul, spawn: this.difficulty.spawnMul, speed: this.difficulty.speedMul, gold: this.difficulty.goldMul } : null,
      enemies: this.enemies.length,
      gems: this.pickups.filter((x) => x.type === 'gem').length,
      chests: this.pickups.filter((x) => x.type === 'chest').length,
      projectiles: this.projectiles.length,
      weapons: this.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: w.evo })),
      maxWeapons: MAX_WEAPONS,
      maxPassives: PASSIVE_IDS.length,
      passives: { ...this.passives },
      boss: this.boss ? { id: this.boss.def.id, hp: Math.round(this.boss.hp), maxHp: Math.round(this.boss.maxHp), ai: this.boss.ai, attack: this.boss.cur ? this.boss.cur.name : null, vuln: this.boss.vulnMul } : null,
      bossIndex: this.bossIndex,
      bossStatus: this.bossStatus,
      bossQueue: this.bossQueueInfo(),
      bossKills: this.bossLog.filter((x) => x.e === 'kill').length,
      bossCount: this.enemies.filter((e) => e.boss && !e.dead).length,
      eBullets: this.eBullets.length,
      bossRings: this.bossRings.length,
      bossTelegraphs: this.telegraphs.filter((t) => t.bossId !== undefined).length,
      finalPhase: this.finalPhase,
      finalBossDefeated: this.finalBossDefeated,
      bossAlert: this.bossAlert ? +this.bossAlert.t.toFixed(2) : 0,
      shake: +this.cam.shake.toFixed(2),
      particles: this.particles.length,
      speed: this.speed,
      pct: this.runProgress(false),
      settled: this.settled,
      perm: { ...this.perm },
      permBonus: this.permBonus(),
      dmgMult: p.dmgMult ? +p.dmgMult.toFixed(4) : 1,
      defMul: +this.permBonus().defMul.toFixed(4),
      zoom: +this.zoom.toFixed(3),
      zoomTarget: +this.zoomTarget.toFixed(3),
      view: { w: Math.round(this.viewW), h: Math.round(this.viewH) },
      player: {
        x: Math.round(p.x),
        y: Math.round(p.y),
        moving: !!p.moving,
        facing: p.facing,
        walkPhase: +(p.walkPhase || 0).toFixed(2),
        // 걷기 프레임 수는 직업 시트에 따른다(활성 3직업 8칸, 비활성 레거시 4칸)
      walkFrame: (() => {
        const n = (this.hero && heroSheets(this.hero.id) ? heroSheets(this.hero.id).walk.n : 4) || 4;
        return Math.floor((((p.walkPhase || 0) % n) + n) % n);
      })(),
        idleTime: +(p.idleTime || 0).toFixed(2),
      },
      stage: this.stage?.id,
      hero: this.hero?.id,
      levelQueue: this.levelQueue,
      dmgMode: this.dmgMode,
      texts: this.texts.length,
      dmgStats: { ...this.dmgStats },
      fx: {
        cast: this.fxStats.cast,
        hitMark: this.fxStats.hitMark,
        hitMarkSkipped: this.fxStats.hitMarkSkipped,
        shakeCapped: this.fxStats.shakeCapped,
        shakeGated: this.fxStats.shakeGated,
        effects: this.effects.length,
        shake: +(this.cam.shake || 0).toFixed(2),
        statuses: this.statusCounts ? this.statusCounts() : null,
      },
    };
  }

  debug = {
    addXp: (n) => this.addXp(n),    spawnBoss: (id) => this.spawnBoss(id || this.stage.bosses[0]),
    spawnScheduled: (index) => {
      this.bossIndex = Math.max(this.bossIndex, index + 1);
      return this.spawnBossEntry(this.makeBossEntry(index));
    },
    killBoss: () => {
      if (this.boss) this.damageEnemy(this.boss, this.boss.hp + 999, { color: '#fff' });
    },
    bossLog: () => this.bossLog.map((x) => ({ ...x })),
    setTime: (t) => {
      this.time = t;
    },
    hurt: (n) => this.hurtPlayer(n),
    god: () => {
      this.player.hp = this.player.maxHp;
      this.player.invuln = 9999;
    },
    godOff: () => {
      this.player.invuln = 0;
    },
    maxWeapon: (id) => {
      let w = this.wpns.find((x) => x.id === id);
      if (!w) {
        if (!this.addWeapon(id, true)) return false; // v2.7 — 비활성 무기는 추가되지 않는다
        w = this.wpns.find((x) => x.id === id);
      }
      if (!w) return false;
      w.lv = 5;
      return true;
    },
    givePassive: (id, lv = 1) => {
      if (!this.passives[id] && Object.keys(this.passives).length < 99) this.passives[id] = 0;
      this.passives[id] = clamp(lv, 0, PASSIVES[id].max);
      this.applyPassiveStats();
    },
    spawnChest: () => this.dropChest(this.player.x, this.player.y),
    killAll: () => {
      for (const e of this.enemies) if (!e.boss) this.damageEnemy(e, 99999, { color: '#fff' });
    },
    choices: (prefer) => this.buildChoices(3, prefer),
    // v2.8 — 신규 무기 상태 초기화 공통 구조 확인용
    makeWeapon: (id, extra) => createWeapon(id, extra),
    choose: (c) => this.applyCard(c),
    shake: (a = 14, d = 0.4) => this.shake(a, d),
    particles: () => this.particles.length,
    setPerm: (lv) => this.setPermanent(lv),
    perm: () => ({ ...this.perm, ...this.permBonus() }),
    hurtTake: (n) => {
      this.hurtPlayer(n);
      return +(this.player.lastTaken || 0).toFixed(3);
    },
    quit: () => this.quitRun(),
    complete: () => {
      // 테스트용 즉시 클리어 — 실제 승리 경로와 같은 상태(최종 보스 처치)를 세운다
      this.finalBossDefeated = true;
      return this.endRun(true);
    },
    speed: (v) => {
      if (v !== undefined) this.speed = v;
      return this.speed;
    },
    spawnAt: (id, x, y, elite = false) => this.spawnMob(id || 'fallen', { x, y, elite }),
    setZoom: (z) => this.setZoom(z),
    dmgMode: (m) => (m === undefined ? this.dmgMode : this.setDamageMode(m)),
    dmgTexts: () => this.texts.map((t) => ({ v: t.v, kind: t.kind || 'normal', crit: !!t.crit, count: t.count || 1, target: t.target })),
    zoomBy: (d) => this.zoomBy(d),
    zoom: () => this.zoom,
    // PHASE F — 피드백 확인/스크린샷용
    feedback: () => this.feedbackState(),
    setFxPrefs: (patch) => this.setFxPrefs(patch),
    setFeedback: (on) => {
      this.fxEnabled = on !== false;
      if (!this.fxEnabled) this.screenFlash = null;
      return this.fxEnabled;
    },
    eventKinds: () => Object.keys(HIT_FEEDBACK),
    emitFeedback: (kind, x, y, opts) => this.emitFeedback(kind, x, y, opts),
    step: (seconds, dt = 1 / 60) => {
      const n = Math.round(seconds / dt);
      for (let i = 0; i < n; i++) {
        if (this.phase !== 'playing') break;
        this.update(dt);
      }
    },
  };
}
