// 디아블로 서바이버 — 게임 코어 (상태 · 스폰 · 전투 · 픽업 · 레벨업)
import { HEROES, WEAPONS, PASSIVES, MOBS, BOSSES, STAGES, WORLD, xpNeeded } from './data.js';
import { Audio } from './audio.js';
import { createWeapon, updateWeapon, weaponStats, maxWeaponSlots } from './weapons.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

let ENTITY_ID = 1;

export class Game {
  constructor(renderer, hooks = {}) {
    this.renderer = renderer;
    this.hooks = hooks;
    this.phase = 'menu';
    this.speed = 1;
    this.w = 390;
    this.h = 844;
    this.cam = { x: 0, y: 0, shake: 0 };
    this.time = 0;
    this.gemCombo = 0;
    this.reset();
  }

  reset() {
    this.stage = null;
    this.hero = null;
    this.player = null;
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.effects = [];
    this.telegraphs = [];
    this.hazards = [];
    this.texts = [];
    this.wpns = [];
    this.passives = {};
    this.levelQueue = 0;
    this.pendingChest = false;
    this.time = 0;
    this.kills = 0;
    this.gold = 0;
    this.totalDamage = 0;
    this.spawnTimer = 0.6;
    this.eliteTimer = 24;
    this.bossIndex = 0;
    this.bossWarn = 0;
    this.finalPhase = false;
    this.finalBossId = null;
    this.boss = null;
    this.gemCombo = 0;
    this.comboTimer = 0;
    this.banner = null;
    this.cam.shake = 0;
    this.stats = { pickups: 0, killed: 0 };
    this.timeSlowed = 0;
  }

  setViewport(w, h) {
    this.w = w;
    this.h = h;
  }

  start(heroId, stageId) {
    this.reset();
    this.hero = HEROES.find((h) => h.id === heroId) || HEROES[0];
    this.stage = STAGES.find((s) => s.id === stageId) || STAGES[0];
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
      xpNext: xpNeeded(1),
      invuln: 0,
      hurtT: 0,
      healFlash: 0,
      regen: this.hero.id === 'paladin' ? 0.8 : 0,
      moveX: 0,
      moveY: 0,
      weaponAura: this.hero.aura,
      facing: 1,
      bob: 0,
    };
    this.player = p;
    this.addWeapon(this.hero.weapon, true);
    // 시작 위치 주변 정리
    this.cam.x = clamp(p.x - this.w / 2, 0, Math.max(0, WORLD.w - this.w));
    this.cam.y = clamp(p.y - this.h / 2, 0, Math.max(0, WORLD.h - this.h));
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
    if (this.wpns.length >= maxWeaponSlots && !this.wpns.find((w) => w.id === id)) return false;
    if (this.wpns.find((w) => w.id === id)) return false;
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
    p.dmgMult = this.hero.dmg * (1 + 0.1 * lv('attackPower'));
    p.cdMult = Math.pow(0.92, lv('attackSpeed'));
    p.speedMul = 1 + 0.06 * lv('moveSpeed');
    const vit = lv('vitality');
    const newMax = this.hero.hp + 22 * vit;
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
      const steps = this.speed > 1 ? 2 : 1;
      for (let i = 0; i < steps; i++) this.update((dt * this.speed) / steps);
    } else {
      this.updateAmbient(dt);
    }
    this.updateCamera(dt);
    this.renderer.draw(this, dt);
  }

  updateAmbient(dt) {
    // 일시정지/카드 선택 중에도 배경 이펙트는 천천히
    this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt * 0.35;
      if (e.t >= e.life) this.effects.splice(i, 1);
    }
  }

  update(dt) {
    const p = this.player;
    this.time += dt;
    this.updateInputMove(dt);
    this.updatePlayer(dt);
    this.updateWaves(dt);
    for (const w of this.wpns) updateWeapon(this, w, dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateTelegraphs(dt);
    this.updateHazards(dt);
    this.updatePickups(dt);
    this.updateEffects(dt);
    this.updateBoss(dt);
    this.updateTexts(dt);
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.gemCombo = 0;

    // 보스 경고 / 최종 결전
    if (this.finalPhase && !this.boss) {
      // 최종 보스 사망 → 승리 (killEnemy 에서 처리)
    }

    if (p.hp <= 0) this.endRun(false);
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
    const speed = p.baseSpeed * (p.speedMul || 1);
    p.vx = ix * speed;
    p.vy = iy * speed;
    if (len > 0.08) {
      p.dir = Math.atan2(iy, ix);
      if (Math.abs(ix) > 0.15) p.facing = ix > 0 ? 1 : -1;
    }
    p.moving = len > 0.08;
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
    p.bob += dt * (p.moving ? 9 : 2.4);
    if (p.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
  }

  updateCamera(dt) {
    if (!this.player) return;
    const p = this.player;
    const tx = clamp(p.x - this.w / 2, 0, Math.max(0, WORLD.w - this.w));
    const ty = clamp(p.y - this.h / 2, 0, Math.max(0, WORLD.h - this.h));
    const k = 1 - Math.pow(0.0015, dt);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    if (this.w >= WORLD.w) this.cam.x = (WORLD.w - this.w) / 2;
    if (this.h >= WORLD.h) this.cam.y = (WORLD.h - this.h) / 2;
    this.cam.shake = Math.max(0, this.cam.shake - dt * 60);
  }

  // ---------- 스폰 ----------
  updateWaves(dt) {
    const t = this.time;
    const stage = this.stage;

    // 보스 예고 / 등장
    const nextBossAt = stage.bossAt[this.bossIndex];
    if (nextBossAt !== undefined && !this.finalPhase) {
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
    if (nextBossAt !== undefined && t >= nextBossAt && !this.finalPhase) {
      this.spawnBoss(stage.bosses[this.bossIndex]);
      this.bossIndex++;
      if (this.bossIndex >= stage.bossAt.length) {
        // 마지막 보스 = 최종 결전
        this.finalPhase = true;
        this.finalBossId = stage.bosses[stage.bosses.length - 1];
      }
    }

    // 일반 몹
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const interval = Math.max(0.2, 0.8 - t * 0.0032);
      this.spawnTimer = interval;
      const batch = 1 + Math.floor(t / 40);
      for (let i = 0; i < batch; i++) this.spawnMob();
    }

    // 엘리트 떼
    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0 && t > 20) {
      this.eliteTimer = 26;
      const n = 2 + Math.floor(t / 70);
      for (let i = 0; i < n; i++) this.spawnMob(stage.elite, { elite: true });
      this.toast('정예 출현', '강력한 적이 다가온다', '#ff9f5c');
      Audio.play('warn');
    }

    // 시간 종료 → 최종 결전으로
    if (!this.finalPhase && this.time >= stage.duration && this.bossIndex >= stage.bossAt.length) {
      this.finalPhase = true;
    }
  }

  spawnPosition(margin = 70) {
    const p = this.player;
    const radius = Math.max(this.w, this.h) * 0.5 + margin;
    const a = Math.random() * TAU;
    const x = clamp(p.x + Math.cos(a) * radius * rand(0.9, 1.25), 40, WORLD.w - 40);
    const y = clamp(p.y + Math.sin(a) * radius * rand(0.9, 1.25), 40, WORLD.h - 40);
    return { x, y };
  }

  spawnMob(typeId, opts = {}) {
    if (this.enemies.length > 240) return null;
    const def = MOBS[typeId] || MOBS.fallen;
    const pos = opts.x !== undefined ? { x: opts.x, y: opts.y } : this.spawnPosition(opts.elite ? 120 : 70);
    const tMul = 1 + this.time / 95;
    const elite = !!opts.elite;
    const e = {
      id: ENTITY_ID++,
      typeId: def.id,
      def,
      x: pos.x,
      y: pos.y,
      r: (def.size / 2) * (elite ? 1.55 : 1) * 0.72,
      size: def.size * (elite ? 1.55 : 1),
      hp: def.hp * tMul * (elite ? 5.5 : 1),
      speed: def.speed * (elite ? 0.92 : 1) * rand(0.92, 1.06),
      dmg: def.dmg * (elite ? 1.6 : 1) * (1 + this.time / 320),
      xp: def.xp * (elite ? 8 : 1),
      gold: def.gold * (elite ? 8 : 1),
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
    };
    e.maxHp = e.hp;
    this.enemies.push(e);
    return e;
  }

  spawnBoss(typeId) {
    const def = BOSSES[typeId] || BOSSES.andariel;
    const pos = this.spawnPosition(160);
    const hpMul = 1 + this.bossIndex * 0.06;
    const e = {
      id: ENTITY_ID++,
      typeId: def.id,
      def,
      x: pos.x,
      y: pos.y,
      r: def.size * 0.34,
      size: def.size,
      hp: def.hp * hpMul,
      maxHp: def.hp * hpMul,
      speed: def.speed,
      dmg: def.dmg,
      xp: def.xp,
      gold: def.gold,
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
      specialTimer: 4.5,
      isFinal: this.finalPhase || this.bossIndex === this.stage.bossAt.length,
    };
    this.enemies.push(e);
    this.boss = e;
    this.cam.shake = 18;
    Audio.play('boss');
    Audio.setMusicMode('boss');
    this.toast(def.name, def.title, '#ff6b5c');
    this.effects.push({ type: 'bossArrive', x: e.x, y: e.y, t: 0, life: 1.4, color: '#ff6b4a' });
    this.hooks.onBoss?.(def, e);
    return e;
  }

  // ---------- 적 ----------
  updateEnemies(dt) {
    const p = this.player;
    const grid = new Map();
    const cell = 56;
    for (const e of this.enemies) {
      e.spawnT = Math.max(0, e.spawnT - dt);
      e.flash = Math.max(0, e.flash - dt);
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
      const sp = e.speed * (1 - e.slow);
      if (d > e.r + p.r - 4) {
        e.x += (dx / d) * sp * dt;
        e.y += (dy / d) * sp * dt;
      }
      e.x += e.knockX * dt;
      e.y += e.knockY * dt;
      e.knockX *= Math.pow(0.02, dt);
      e.knockY *= Math.pow(0.02, dt);
      e.x = clamp(e.x, 20, WORLD.w - 20);
      e.y = clamp(e.y, 20, WORLD.h - 20);
      e.angle = Math.atan2(dy, dx);
      e.bob += dt * (e.boss ? 3 : 7);
      // 접촉 피해
      e.atkT -= dt;
      if (d < e.r + p.r + 2 && e.atkT <= 0) {
        e.atkT = 0.85;
        this.hurtPlayer(e.dmg, e);
      }
      const gx = Math.floor(e.x / cell);
      const gy = Math.floor(e.y / cell);
      const key = gx + ',' + gy;
      let bucket = grid.get(key);
      if (!bucket) grid.set(key, (bucket = []));
      bucket.push(e);
    }

    // 밀집 완화 (그리드 이웃끼리)
    for (const e of this.enemies) {
      const gx = Math.floor(e.x / cell);
      const gy = Math.floor(e.y / cell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const b = grid.get(gx + ox + ',' + (gy + oy));
          if (!b) continue;
          for (const o of b) {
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
  }

  updateBoss(dt) {
    const b = this.boss;
    if (!b || b.dead) return;
    b.specialTimer -= dt;
    if (b.specialTimer <= 0) {
      b.specialTimer = this.finalPhase ? 3.6 : 4.6;
      const mode = Math.random();
      if (mode < 0.55) {
        // 독/저주 장판 3~4개
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const r = rand(30, 220);
          this.telegraphs.push({
            type: 'poison',
            x: clamp(this.player.x + Math.cos(a) * r, 30, WORLD.w - 30),
            y: clamp(this.player.y + Math.sin(a) * r, 30, WORLD.h - 30),
            radius: rand(58, 84),
            delay: 1.15,
            t: 0,
            dmg: 14 + Math.floor(this.time / 20),
            color: '#7bff8a',
          });
        }
        Audio.play('meteor');
      } else {
        // 부하 소환
        const ids = this.stage.mobs;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          this.spawnMob(pick(ids), { x: b.x + Math.cos(a) * 90, y: b.y + Math.sin(a) * 90 });
        }
        Audio.play('warn');
        this.effects.push({ type: 'ring', x: b.x, y: b.y, t: 0, life: 0.5, color: '#b06bff', from: 20, to: 150 });
      }
    }
  }

  // ---------- 데미지 ----------
  damageEnemy(e, dmg, opts = {}) {
    if (e.dead) return 0;
    let final = dmg;
    let crit = false;
    if (opts.critChance && Math.random() < opts.critChance) {
      crit = true;
      final *= 1.75;
    }
    final = Math.max(1, Math.round(final));
    const dealt = Math.min(final, Math.max(0, e.hp));
    e.hp -= final;
    e.flash = 0.12;
    this.totalDamage += dealt;
    if (opts.knock) e.knockX += Math.cos(e.angle || 0) * opts.knock;
    const color = crit ? '#ffe36b' : opts.color || '#fff1d6';
    this.texts.push({
      x: e.x + rand(-8, 8),
      y: e.y - e.size * 0.35,
      v: final,
      color,
      crit,
      t: 0,
      life: crit ? 0.95 : 0.72,
      vy: crit ? -78 : -58,
    });
    if (Math.random() < 0.55) Audio.play(crit ? 'crit' : 'hit');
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

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.kills++;
    this.stats.killed++;
    this.gold += e.gold;
    Audio.play('kill');
    this.effects.push({
      type: 'death',
      x: e.x,
      y: e.y,
      t: 0,
      life: e.boss ? 1.4 : 0.5,
      color: e.boss ? '#ff7a4a' : '#b07a4a',
      size: e.size,
    });
    this.cam.shake = Math.min(16, this.cam.shake + (e.boss ? 14 : e.elite ? 5 : 1.2));

    if (e.boss) {
      this.dropChest(e.x, e.y);
      for (let i = 0; i < 8; i++) this.dropGem(e.x + rand(-50, 50), e.y + rand(-50, 50), 3);
      this.spawnPickup('meat', e.x + rand(-40, 40), e.y + rand(-40, 40));
      Audio.play('chest');
      this.toast(e.def.name + ' 처치!', '전리품을 획득하라', '#ffd98a');
      const final = this.finalPhase && (e.isFinal || e.def.id === this.stage.final);
      if (final) {
        Audio.setMusicMode(null);
        this.endRun(true);
      } else {
        Audio.setMusicMode('battle');
      }
      return;
    }

    // 보석
    const gems = e.elite ? 5 : e.typeId === 'cowChampion' ? 2 : 1;
    for (let i = 0; i < gems; i++) {
      this.dropGem(e.x + rand(-14, 14), e.y + rand(-14, 14), e.elite ? 3 : e.xp);
    }
    if (Math.random() < 0.055) this.spawnPickup('meat', e.x, e.y);
    if (Math.random() < 0.012) this.spawnPickup('magnet', e.x, e.y);
    if (Math.random() < 0.008) this.spawnPickup('bomb', e.x, e.y);
    if (e.elite) this.dropChest(e.x, e.y);
  }

  hurtPlayer(dmg, from) {
    const p = this.player;
    if (this.phase !== 'playing' || p.invuln > 0) return;
    p.hp -= dmg;
    p.invuln = 0.55;
    p.hurtT = 0.6;
    this.cam.shake = Math.max(this.cam.shake, 9);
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
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.angle += (pr.spin || 0) * dt;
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
        for (const e of this.enemies) {
          if (e.dead || pr.hits.has(e.id)) continue;
          const rr = e.r + pr.r;
          if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
            pr.hits.add(e.id);
            const dmg = this.damageEnemy(e, pr.dmg, {
              color: pr.color,
              critChance: pr.critChance,
              knock: pr.knock,
            });
            if (pr.slow) {
              e.slow = Math.max(e.slow, pr.slow);
              e.slowT = Math.max(e.slowT, pr.slowDur || 1.5);
            }
            if (pr.freeze) {
              e.stun = Math.max(e.stun, pr.freeze);
              e.slow = 1;
              e.slowT = Math.max(e.slowT, pr.freeze + 0.4);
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
        if (pr.boom) {
          this.explode(pr.x, pr.y, pr.boom.radius, pr.boom.dmg, pr.boom.color, pr.boom);
        }
        if (hit && pr.shatter) {
          for (let k = 0; k < pr.shatter; k++) {
            const a = (k / pr.shatter) * TAU;
            this.fireProjectile({
              kind: 'shard',
              x: pr.x,
              y: pr.y,
              vx: Math.cos(a) * 300,
              vy: Math.sin(a) * 300,
              r: 10,
              dmg: pr.dmg * 0.4,
              pierce: 2,
              life: 0.7,
              color: pr.color,
              slow: 0.5,
              slowDur: 1.4,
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
      trail: spec.trail === true ? [] : spec.trail || null,
      hits: new Set(),
    };
    this.projectiles.push(pr);
    return pr;
  }

  explode(x, y, radius, dmg, color = '#ff9a4a', opts = {}) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (dist2(x, y, e.x, e.y) < (radius + e.r) * (radius + e.r)) {
        this.damageEnemy(e, dmg, { color, critChance: 0.12, knock: 40 });
      }
    }
    this.effects.push({ type: 'explosion', x, y, t: 0, life: 0.55, color, radius });
    this.cam.shake = Math.min(20, this.cam.shake + 6);
    Audio.play('meteor');
    if (opts.burn) {
      this.hazards.push({ x, y, r: radius * 0.9, t: 0, life: opts.burn, dps: dmg * 0.25, tick: 0, color });
    }
  }

  // ---------- 장판 예고 ----------
  updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.t += dt;
      if (tg.t >= tg.delay) {
        const p = this.player;
        if (tg.type === 'meteor') {
          this.explode(tg.x, tg.y, tg.radius, tg.dmg, '#ff8a45', { burn: tg.burn });
        } else {
          // 독 장판
          this.effects.push({ type: 'poisonBurst', x: tg.x, y: tg.y, t: 0, life: 0.7, color: tg.color, radius: tg.radius });
          if (dist2(p.x, p.y, tg.x, tg.y) < (tg.radius + p.r) * (tg.radius + p.r)) {
            this.hurtPlayer(tg.dmg, { x: tg.x, y: tg.y });
          }
          this.hazards.push({ x: tg.x, y: tg.y, r: tg.radius * 0.8, t: 0, life: 2.2, dps: 5, tick: 0, color: tg.color });
          Audio.play('hit');
        }
        this.telegraphs.splice(i, 1);
      }
    }
  }

  updateHazards(dt) {
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      hz.t += dt;
      hz.tick -= dt;
      if (hz.tick <= 0) {
        hz.tick = 0.5;
        for (const e of this.enemies) {
          if (!e.dead && dist2(hz.x, hz.y, e.x, e.y) < (hz.r + e.r) * (hz.r + e.r)) {
            this.damageEnemy(e, hz.dps * 0.5, { color: hz.color });
          }
        }
        if (dist2(p.x, p.y, hz.x, hz.y) < (hz.r * 0.8 + p.r) * (hz.r * 0.8 + p.r)) {
          this.hurtPlayer(hz.dps, hz);
        }
      }
      if (hz.t >= hz.life) this.hazards.splice(i, 1);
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
    // 치트 방지: 픽업 상한
    if (this.pickups.length > 520) this.pickups.splice(0, this.pickups.length - 520);
  }

  dropChest(x, y) {
    this.spawnPickup('chest', x + rand(-20, 20), y + rand(-20, 20));
  }

  updatePickups(dt) {
    const p = this.player;
    const pr = p.pickup || 78;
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
          g.vx *= Math.pow(0.02, dt);
          g.vy *= Math.pow(0.02, dt);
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
          Audio.play('gem');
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
      this.texts.push({ x: p.x, y: p.y - 40, v: '+' + heal, color: '#7dff9b', t: 0, life: 1, vy: -50 });
    } else if (g.type === 'magnet') {
      for (const q of this.pickups) if (q.type === 'gem') q.attract = true;
      Audio.play('magnet');
      this.toast('영혼 자석', '모든 보석이 끌려온다', '#8fd8ff');
      this.effects.push({ type: 'ring', x: p.x, y: p.y, t: 0, life: 0.8, color: '#8fd8ff', from: 20, to: 900 });
    } else if (g.type === 'bomb') {
      Audio.play('bomb');
      this.cam.shake = 22;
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
      this.gold += 25;
      this.effects.push({ type: 'chestBurst', x: g.x, y: g.y, t: 0, life: 0.9, color: '#ffd26b' });
      this.openChest();
    }
  }

  openChest() {
    this.levelQueue++;
    this.pendingChest = true;
    this.hooks.onLevelUp?.(this.player.level, this.pendingChest);
  }

  addXp(n) {
    const p = this.player;
    p.xp += n;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = xpNeeded(p.level);
      this.levelQueue++;
      this.effects.push({ type: 'levelPulse', x: p.x, y: p.y, t: 0, life: 0.9, color: '#ffe28a' });
      Audio.play('levelup');
    }
    if (this.levelQueue > 0 && this.phase === 'playing') {
      this.pendingChest = false;
      this.hooks.onLevelUp?.(p.level, false);
    }
  }

  // ---------- 카드 ----------
  buildChoices(count = 3, preferEvolve = false) {
    const p = this.player;
    const out = [];
    const push = (c) => {
      if (!c) return;
      const key = c.kind + ':' + c.id;
      if (out.find((o) => o.kind + ':' + o.id === key)) return;
      out.push(c);
    };

    // 진화
    for (const w of this.wpns) {
      const def = WEAPONS[w.id];
      if (w.lv >= 5 && !w.evo && this.passiveLv(def.passive) >= 1) {
        push({
          kind: 'evolve',
          id: def.evo.id,
          weaponId: def.id,
          title: def.evo.name,
          sub: def.name + ' 초월',
          desc: def.evo.flavor,
          icon: def.icon,
          color: def.evo.color,
          badge: '초월',
        });
      }
    }
    // 신규 무기
    if (this.wpns.length < maxWeaponSlots) {
      const owned = new Set(this.wpns.map((w) => w.id));
      const pool = Object.keys(WEAPONS).filter((id) => !owned.has(id));
      for (const id of pool) {
        const def = WEAPONS[id];
        push({
          kind: 'weaponNew',
          id,
          title: def.name,
          sub: '새 무기',
          desc: def.flavor,
          icon: def.icon,
          color: def.color,
          badge: 'Lv.1',
        });
      }
    }
    // 무기 업그레이드
    for (const w of this.wpns) {
      if (w.evo || w.lv >= 5) continue;
      const def = WEAPONS[w.id];
      push({
        kind: 'weaponUp',
        id: w.id,
        title: def.name,
        sub: `Lv.${w.lv} → Lv.${w.lv + 1}`,
        desc: def.flavor,
        icon: def.icon,
        color: def.color,
        badge: `Lv.${w.lv + 1}`,
        level: w.lv + 1,
      });
    }
    // 패시브
    for (const id of Object.keys(PASSIVES)) {
      const def = PASSIVES[id];
      const lv = this.passiveLv(id);
      if (lv >= def.max) continue;
      push({
        kind: lv === 0 ? 'passiveNew' : 'passiveUp',
        id,
        title: def.name,
        sub: lv === 0 ? '새 능력' : `Lv.${lv} → Lv.${lv + 1}`,
        desc: def.desc(lv + 1),
        icon: def.icon,
        color: def.color,
        badge: `Lv.${lv + 1}`,
        level: lv + 1,
      });
    }

    // 셔플 (진화는 우선 노출)
    const evolved = out.filter((c) => c.kind === 'evolve');
    const rest = out.filter((c) => c.kind !== 'evolve');
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    let chosen = [];
    if (evolved.length && (preferEvolve || Math.random() < 0.75)) chosen.push(evolved[0]);
    for (const c of rest) {
      if (chosen.length >= count) break;
      if (evolved.includes(c)) continue;
      // 무기/패시브가 골고루
      chosen.push(c);
    }
    if (chosen.length < count) {
      for (const c of evolved) if (chosen.length < count && !chosen.includes(c)) chosen.push(c);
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

  applyCard(card) {
    const p = this.player;
    if (card.kind === 'evolve') {
      const w = this.wpns.find((x) => x.id === card.weaponId);
      if (w) {
        w.evo = true;
        w.lv = 5;
        w.hitTimes.clear();
        Audio.play('evolve');
        this.cam.shake = 16;
        this.toast(WEAPONS[w.id].evo.name, '무기 초월', WEAPONS[w.id].evo.color);
        this.effects.push({ type: 'evolveBurst', x: p.x, y: p.y, t: 0, life: 1.4, color: WEAPONS[w.id].evo.color });
        this.hooks.onEvolve?.({ weapon: WEAPONS[w.id], name: WEAPONS[w.id].evo.name });
      }
    } else if (card.kind === 'weaponNew') {
      this.addWeapon(card.id, true);
    } else if (card.kind === 'weaponUp') {
      const w = this.wpns.find((x) => x.id === card.id);
      if (w) w.lv = Math.min(5, w.lv + 1);
    } else if (card.kind === 'passiveNew' || card.kind === 'passiveUp') {
      this.addPassive(card.id);
    } else if (card.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
      p.healFlash = 1;
      Audio.play('heal');
    } else if (card.kind === 'gold') {
      this.gold += 40;
      Audio.play('gem');
    }
    this.levelQueue = Math.max(0, this.levelQueue - 1);
    this.pendingChest = false;
    Audio.play('click');
    if (this.levelQueue > 0) {
      this.phase = 'levelup';
      this.hooks.onLevelUp?.(this.player.level, false);
    } else {
      this.phase = 'playing';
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
  }

  updateTexts(dt) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt;
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.05, dt);
      if (t.t >= t.life) this.texts.splice(i, 1);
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

  endRun(victory) {
    if (this.phase === 'dead' || this.phase === 'victory') return;
    this.phase = victory ? 'victory' : 'dead';
    Audio.setMusicMode(null);
    if (!victory) Audio.play('die');
    this.hooks.onEnd?.({
      victory,
      level: this.player.level,
      kills: this.kills,
      gold: this.gold,
      time: Math.min(this.time, this.stage.duration),
      stage: this.stage,
      hero: this.hero,
      weapons: this.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: w.evo })),
      passives: { ...this.passives },
      dps: Math.round(this.totalDamage / Math.max(1, this.time)),
    });
  }

  // ---------- 테스트/디버그 ----------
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
      kills: this.kills,
      gold: this.gold,
      enemies: this.enemies.length,
      gems: this.pickups.filter((x) => x.type === 'gem').length,
      chests: this.pickups.filter((x) => x.type === 'chest').length,
      projectiles: this.projectiles.length,
      weapons: this.wpns.map((w) => ({ id: w.id, lv: w.lv, evo: w.evo })),
      passives: { ...this.passives },
      boss: this.boss ? { id: this.boss.def.id, hp: Math.round(this.boss.hp), maxHp: Math.round(this.boss.maxHp) } : null,
      bossIndex: this.bossIndex,
      finalPhase: this.finalPhase,
      speed: this.speed,
      player: { x: Math.round(p.x), y: Math.round(p.y) },
      stage: this.stage?.id,
      hero: this.hero?.id,
      levelQueue: this.levelQueue,
    };
  }

  debug = {
    addXp: (n) => this.addXp(n),
    spawnBoss: (id) => this.spawnBoss(id || this.stage.bosses[0]),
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
        this.addWeapon(id, true);
        w = this.wpns.find((x) => x.id === id);
      }
      w.lv = 5;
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
    choose: (c) => this.applyCard(c),
    step: (seconds, dt = 1 / 60) => {
      const n = Math.round(seconds / dt);
      for (let i = 0; i < n; i++) {
        if (this.phase !== 'playing') break;
        this.update(dt);
      }
    },
  };
}
