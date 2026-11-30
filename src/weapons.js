// 디아블로 서바이버 — 직업별 고유 스킬 발동 로직 (5직업 × 4스킬 + 전용 초월)
import { WEAPONS, MAX_WEAPONS } from './data.js';
import { Audio } from './audio.js';

// 무기 슬롯 상한 — v2.8부터 3칸(MAX_WEAPONS). 값은 data.js 한 곳에서만 정의한다.
export const maxWeaponSlots = MAX_WEAPONS;
const TAU = Math.PI * 2;
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// 투사체 패시브('연사')가 개수에 얼마나 붙는지 (다중 개체 스킬은 절반씩)
const PROJ_STEP = {
  multiShot: 1,
  guidedArrow: 1,
  doubleThrow: 1,
  teeth: 1,
  poisonNova: 1,
  frozenOrb: 0.5,
  meteor: 0.5,
  immolationArrow: 0.6,
  fistOfHeavens: 0.5,
  corpseExplosion: 0.5,
};

// v2.8 — 무기 상태 초기화 공통 구조
// 모든 무기가 공유하는 상태를 한 곳에서 만들고, 무기별 커스텀 상태(예: lastKills, charge 등)는
// createWeapon(id, extra)의 extra로 넘겨 "필드가 빠져 NaN이 되는" 문제를 막는다.
const weaponBaseState = () => ({
  lv: 1,
  evo: false,
  orbit: Math.random() * TAU, // 회전/궤도 시작각
  hamT: 0, // 블레시드 해머 궤도 숨쉬기
  throwT: 1.2, // 망치 투척 타이머
  novaT: 0, // 노바(초월) 타이머
  shockT: 1.4, // 충격파(초월) 타이머
  hitTimes: new Map(), // 대상별 마지막 타격 시각(연속 타격형)
});

export function createWeapon(id, extra = {}) {
  const def = WEAPONS[id];
  const first = def?.levels?.[0] || {};
  return {
    id,
    ...weaponBaseState(),
    // 쿨다운형 무기만 난수 지연으로 시작한다. 쿨다운이 없는 지속형(휠윈드·신규 지속형)은 0 → NaN 방지
    cd: Number.isFinite(first.cd) ? 0.2 + Math.random() * 0.15 : 0,
    ...extra,
  };
}

export function weaponStats(game, wpn) {
  const def = WEAPONS[wpn.id];
  const base = wpn.evo ? def.evoStats : def.levels[Math.min(4, Math.max(0, wpn.lv - 1))];
  const proj = game.passiveLv('projectiles');
  const p = game.player;
  const s = { ...base };
  s.dmg = base.dmg * p.dmgMult;
  if (base.cd) s.cd = Math.max(0.12, base.cd * p.cdMult);
  if (base.hitCd) s.hitCd = Math.max(0.08, base.hitCd * p.cdMult);
  if (base.throwCd) s.throwCd = Math.max(0.2, base.throwCd * p.cdMult);
  if (base.count) {
    const step = PROJ_STEP[wpn.id] ?? 1;
    s.count = base.count + Math.round(proj * step);
  }
  if (base.chains) s.chains = base.chains + proj;
  if (base.cross) s.cross = base.cross + Math.floor(proj / 2);
  if (base.blades) s.blades = base.blades + (proj >= 3 ? 1 : 0);
  if (base.shards) s.shards = base.shards + Math.floor(proj / 3);
  if (base.arcs) s.arcs = base.arcs + Math.floor(proj / 2);
  if (wpn.id === 'meteor' && base.count) s.countInt = Math.max(1, Math.round(s.count));
  return s;
}

// 회전 궤도(블레시드 해머) — 안밖으로 숨쉬며 밖으로 쏟아지는 궤적(디아블로 II 느낌)
export function orbitLayout(wpn, stats) {
  const n = Math.max(1, Math.round(stats.count));
  const maxR = stats.radius + 40;
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = 0.5 + 0.5 * Math.sin((wpn.hamT || 0) * 2.1 + (i / n) * TAU * 0.85);
    out.push({ a: wpn.orbit + (i / n) * TAU, r: 30 + (maxR - 30) * u, k: 0.85 + u * 0.3 });
  }
  return out;
}

export function nearestEnemies(game, x, y, range, count, exclude) {
  const r2 = range * range;
  const found = [];
  for (const e of game.enemies) {
    if (e.dead || e.spawnT > 0.05) continue;
    if (exclude && exclude.has(e.id)) continue;
    const d2 = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
    if (d2 <= r2) found.push({ e, d2 });
  }
  found.sort((a, b) => a.d2 - b.d2);
  return found.slice(0, count).map((f) => f.e);
}

const aim = (p, e, fallback) => (e ? Math.atan2(e.y - p.y, e.x - p.x) : fallback ?? p.dir ?? -Math.PI / 2);

// ---------------- 직업별 스킬 ----------------

function fireWhirlwind(game, wpn, s, def, dt) {
  const p = game.player;
  wpn.orbit += s.spin * dt;
  const hit = wpn.hitTimes;
  const now = game.time;
  const n = Math.round(s.blades);
  for (let i = 0; i < n; i++) {
    const a = wpn.orbit + (i / n) * TAU;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (Math.abs(d - s.radius) > s.band + e.r) continue;
      // 날이 지나가는 각도 부근만 타격
      let da = Math.atan2(e.y - p.y, e.x - p.x) - a;
      while (da > Math.PI) da -= TAU;
      while (da < -Math.PI) da += TAU;
      if (Math.abs(da) > 0.7) continue;
      const last = hit.get(e.id) || -999;
      if (now - last >= s.hitCd) {
        hit.set(e.id, now);
        game.damageEnemy(e, s.dmg, { color: def.color, knock: 12, critChance: 0.12 });
      }
    }
  }
  if (hit.size > 400) hit.clear();
  if (wpn.evo && s.shockwave) {
    wpn.shockT -= dt;
    if (wpn.shockT <= 0) {
      wpn.shockT = s.shockwave;
      const r = s.radius + 50;
      game.areaDamage(p.x, p.y, r, s.dmg * s.shockDmg, { color: def.evo.color, knock: 60, critChance: 0.15, heavy: true });
      game.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.5, color: def.evo.color, from: 20, to: r });
      game.shake?.(7, 0.28);
    }
  }
}

function fireBlessedHammer(game, wpn, s, def, dt) {
  const p = game.player;
  wpn.orbit += s.spin * dt;
  wpn.hamT += dt;
  const hit = wpn.hitTimes;
  const now = game.time;
  const layout = orbitLayout(wpn, s);
  for (const h of layout) {
    const hx = p.x + Math.cos(h.a) * h.r;
    const hy = p.y + Math.sin(h.a) * h.r - 16;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const rr = e.r + s.size * 0.62;
      if (dist2(e.x, e.y, hx, hy) < rr * rr) {
        const last = hit.get(e.id) || -999;
        if (now - last >= s.hitCd) {
          hit.set(e.id, now);
          game.damageEnemy(e, s.dmg, { color: def.color, knock: 14, critChance: 0.12 });
        }
      }
    }
  }
  if (hit.size > 400) hit.clear();
  // 멀리 있는 적에게는 망치를 던진다(원거리 보완)
  wpn.throwT -= dt;
  if (wpn.throwT <= 0) {
    const target = nearestEnemies(game, p.x, p.y, 900, 1)[0];
    if (target) {
      wpn.throwT = s.throwCd;
      const a = aim(p, target);
      game.fireProjectile({
        kind: 'hammerProj',
        x: p.x + Math.cos(a) * 20,
        y: p.y + Math.sin(a) * 20 - 10,
        vx: Math.cos(a) * 480,
        vy: Math.sin(a) * 480,
        r: 16,
        dmg: s.dmg * s.throwDmg,
        pierce: 2,
        life: 0.95,
        angle: a,
        spin: 16,
        color: def.color,
        critChance: 0.15,
        knock: 10,
      });
    }
  }
  if (wpn.evo && s.nova) {
    wpn.novaT -= dt;
    if (wpn.novaT <= 0) {
      wpn.novaT = s.nova;
      const R = s.radius + 90;
      game.effects.push({ type: 'holyRing', x: p.x, y: p.y, t: 0, life: 0.6, color: def.evo.color, radius: R });
      game.areaDamage(p.x, p.y, R, s.dmg * 0.6, { color: def.evo.color, knock: 30, heavy: true });
      Audio.play('hammer');
    }
  }
}

function pickCluster(game, p, range, sample) {
  const targets = nearestEnemies(game, p.x, p.y, range, sample || 8);
  if (!targets.length) return null;
  let sx = 0;
  let sy = 0;
  for (const t of targets) {
    sx += t.x;
    sy += t.y;
  }
  return { x: sx / targets.length, y: sy / targets.length };
}

function corpseTargets(game, count) {
  // 가장 많은 적이 모인 시체부터 고른다
  const scored = [];
  for (const c of game.corpses) {
    if (c.used) continue;
    let n = 0;
    for (const e of game.enemies) {
      if (!e.dead && dist2(c.x, c.y, e.x, e.y) < 140 * 140) n++;
    }
    scored.push({ c, n });
  }
  scored.sort((a, b) => b.n - a.n);
  return scored.slice(0, count).map((x) => x.c);
}

export function updateWeapon(game, wpn, dt) {
  const def = WEAPONS[wpn.id];
  if (!def) return;
  const s = weaponStats(game, wpn);
  const p = game.player;

  // ---- 지속형(쿨다운 없이 매 프레임) ----
  if (wpn.id === 'whirlwind') return fireWhirlwind(game, wpn, s, def, dt);
  if (wpn.id === 'blessedHammer') return fireBlessedHammer(game, wpn, s, def, dt);

  // 쿨다운이 정의되지 않은 무기(신규 지속형 등)는 여기서 멈춘다 — NaN 쿨다운으로 매 프레임 발동하는 사고 방지
  if (!(s.cd > 0)) return;
  wpn.cd -= dt;
  if (wpn.cd > 0) return;
  wpn.cd = s.cd;

  switch (wpn.id) {
    // ================= 🏹 아마존 =================
    case 'multiShot': {
      const n = Math.round(s.count);
      // 적마다 화살을 하나씩 배분해 부채꼴로 흩뿌린다(한 마리에 몰아 쏘지 않게)
      const targets = nearestEnemies(game, p.x, p.y, 980, n);
      const fallback = p.dir ?? -Math.PI / 2;
      for (let i = 0; i < n; i++) {
        const t = targets[i];
        const fan = (i - (n - 1) / 2) * (0.16 + s.spread * 0.5);
        const a = t ? Math.atan2(t.y - p.y, t.x - p.x) + (Math.random() - 0.5) * 0.05 : fallback + fan;
        game.fireProjectile({
          kind: wpn.evo ? 'windArrow' : 'arrow',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 4,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: wpn.evo ? 11 : 8,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.5,
          angle: a,
          color: def.color,
          critChance: 0.1,
          trail: wpn.evo,
          knock: 4,
        });
      }
      Audio.play('shoot');
      return;
    }

    case 'lightningFury': {
      const target = nearestEnemies(game, p.x, p.y, 980, 1)[0];
      if (!target) return;
      const a = aim(p, target);
      game.fireProjectile({
        kind: 'javelin',
        x: p.x + Math.cos(a) * 22,
        y: p.y + Math.sin(a) * 22 - 6,
        vx: Math.cos(a) * s.speed,
        vy: Math.sin(a) * s.speed,
        r: 11,
        dmg: s.dmg,
        pierce: s.pierce,
        life: 1.4,
        angle: a,
        color: def.color,
        critChance: 0.12,
        knock: 8,
        onHit: (g, e, pr) => {
          // 꽂히면 주변 적에게 번개 창이 갈라진다
          const around = nearestEnemies(g, e.x, e.y, s.splitRange, Math.round(s.split), new Set([e.id]));
          const pts = [{ x: e.x, y: e.y - e.size * 0.2 }];
          for (const o of around) {
            // v2.8.1 집계 수정 — onHit는 updateProjectiles에서 불리므로 this.dmgSrc가 이미 null이다.
            // 투사체가 들고 있는 발사 출처(pr.src)를 넘겨 분열 피해도 같은 무기 기여도로 집계한다(피해량은 그대로).
            g.damageEnemy(o, s.dmg * s.splitDmg, { color: def.color, critChance: 0.1, knock: 6, src: pr.src || null });
            pts.push({ x: o.x, y: o.y - o.size * 0.25 });
          }
          if (pts.length > 1) {
            g.effects.push({ type: 'bolt', points: pts, t: 0, life: wpn.evo ? 0.3 : 0.2, color: def.color, width: wpn.evo ? 5 : 3.4 });
          }
          Audio.play('bolt');
        },
      });
      Audio.play('spear');
      return;
    }

    case 'guidedArrow': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 900, n);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)] || null;
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.24;
        const pr = game.fireProjectile({
          kind: 'homingArrow',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 4,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 9,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 2.4,
          angle: a,
          color: def.color,
          critChance: 0.12,
          trail: true,
          homing: s.homing,
        });
        if (pr) pr.target = t;
      }
      Audio.play('shoot');
      return;
    }

    case 'immolationArrow': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 880, n + 2);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.18;
        game.fireProjectile({
          kind: 'fireArrow',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 4,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 10,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.6,
          angle: a,
          color: def.color,
          critChance: 0.1,
          trail: true,
          knock: 6,
          boom: { radius: s.radius, dmg: s.dmg * 0.8, color: def.color, burn: s.burn },
        });
      }
      Audio.play('meteor');
      return;
    }

    // ================= ❄️ 소서리스 =================
    case 'frozenOrb': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 900, n);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.5;
        game.fireProjectile({
          kind: 'orb',
          x: p.x + Math.cos(a) * 18,
          y: p.y + Math.sin(a) * 18 - 6,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: s.radius,
          dmg: s.dmg,
          pierce: s.pierce,
          life: s.life,
          angle: a,
          spin: 3,
          color: def.color,
          slow: s.slow,
          slowDur: s.slowDur,
          freeze: s.freeze,
          shatter: 0,
          trail: true,
          critChance: 0.06,
          blockable: false,
          emit: { every: s.shardEvery, count: s.shards, dmg: s.dmg * s.shardDmg },
        });
      }
      Audio.play('freeze');
      return;
    }

    case 'blizzard': {
      const c = pickCluster(game, p, 640, 8);
      const tx = c ? clamp(c.x + (Math.random() - 0.5) * 60, 40, 2800 - 40) : p.x + (Math.random() - 0.5) * 220;
      const ty = c ? clamp(c.y + (Math.random() - 0.5) * 60, 40, 2200 - 40) : p.y + (Math.random() - 0.5) * 220;
      game.addHazard({
        kind: 'ice',
        x: tx,
        y: ty,
        r: s.radius,
        life: s.duration,
        tickEvery: s.tickEvery,
        tickDmg: s.dmg,
        slow: s.slow,
        slowDur: s.slowDur,
        freeze: s.freeze,
        friendly: true,
        color: def.color,
        icicles: s.icicles,
      });
      game.effects.push({ type: 'frostField', x: tx, y: ty, t: 0, life: s.duration, color: def.color, radius: s.radius });
      Audio.play('freeze');
      return;
    }

    case 'chainLightning': {
      const beams = s.beams || 1;
      const usedFirst = new Set();
      for (let b = 0; b < beams; b++) {
        const first = nearestEnemies(game, p.x, p.y, s.range, 1, usedFirst)[0];
        if (!first) continue;
        usedFirst.add(first.id);
        const hit = new Set();
        const pts = [{ x: p.x, y: p.y - 8 }];
        let cur = first;
        let dmg = s.dmg;
        for (let c = 0; c < s.chains; c++) {
          if (!cur) break;
          hit.add(cur.id);
          pts.push({ x: cur.x, y: cur.y - cur.size * 0.3 });
          game.damageEnemy(cur, dmg, { color: def.color, critChance: 0.08, knock: 6, tag: 'chain' });
          if (s.stun) cur.stun = Math.max(cur.stun, s.stun);
          dmg *= 0.9;
          const next = nearestEnemies(game, cur.x, cur.y, s.jump, 4, hit).filter((e) => !hit.has(e.id));
          cur = next[0];
        }
        game.effects.push({
          type: 'bolt',
          points: pts,
          t: 0,
          life: wpn.evo ? 0.26 : 0.18,
          color: def.color,
          width: wpn.evo ? 5 : 3.2,
        });
      }
      Audio.play('bolt');
      return;
    }

    case 'meteor': {
      const n = s.countInt || Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 780, 12);
      for (let i = 0; i < n; i++) {
        let tx;
        let ty;
        if (targets.length > 0 && Math.random() < 0.82) {
          const t = targets[Math.floor(Math.random() * targets.length)];
          tx = t.x + (Math.random() - 0.5) * 60;
          ty = t.y + (Math.random() - 0.5) * 60;
        } else {
          const a = Math.random() * TAU;
          const r = 40 + Math.random() * 260;
          tx = p.x + Math.cos(a) * r;
          ty = p.y + Math.sin(a) * r;
        }
        game.telegraphs.push({
          type: 'meteor',
          x: tx,
          y: ty,
          radius: s.radius,
          delay: s.delay,
          t: 0,
          dmg: s.dmg,
          burn: s.burn,
          color: def.color,
          src: game.dmgSrc || wpn.id,
        });
      }
      Audio.play('meteor');
      return;
    }

    // ================= 🪓 바바리안 =================
    case 'doubleThrow': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 900, n);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const side = i % 2 === 0 ? 1 : -1;
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.12;
        const px = p.x + Math.cos(a) * 18 + Math.cos(a + Math.PI / 2) * side * 12;
        const py = p.y + Math.sin(a) * 18 - 10 + Math.sin(a + Math.PI / 2) * side * 12;
        game.fireProjectile({
          kind: 'axe',
          x: px,
          y: py,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 13,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.4,
          angle: a,
          spin: (side > 0 ? 1 : -1) * 22,
          color: def.color,
          critChance: 0.14,
          knock: 10,
        });
      }
      Audio.play('spear');
      return;
    }

    case 'frenzy': {
      const target = nearestEnemies(game, p.x, p.y, s.range + 160, 1)[0];
      const base = aim(p, target);
      const hits = Math.max(1, s.hits || 1);
      for (let h = 0; h < hits; h++) {
        const a = base + (h - (hits - 1) / 2) * 0.62;
        game.coneDamage(p.x, p.y, a, s.range, s.arc, s.dmg, { color: def.color, knock: s.knock, critChance: 0.16 });
        game.effects.push({ type: 'slash', x: p.x, y: p.y, angle: a, arc: s.arc, radius: s.range, t: 0, life: 0.22, color: def.color });
      }
      game.shake?.(4, 0.18);
      Audio.play('hammer');
      return;
    }

    case 'warCry': {
      game.areaDamage(p.x, p.y, s.radius, s.dmg, { color: def.color, knock: s.knock, stun: s.stun, critChance: 0.1, heavy: true });
      game.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.6, color: def.color, from: 20, to: s.radius });
      game.effects.push({ type: 'warcry', x: p.x, y: p.y, t: 0, life: 0.5, color: def.color, radius: s.radius });
      game.shake?.(10, 0.42);
      Audio.play('warn');
      return;
    }

    // ================= 🛡️ 팔라딘 =================
    case 'fistOfHeavens': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 820, n);
      if (!targets.length) return;
      for (let i = 0; i < n; i++) {
        const t = targets[i % targets.length];
        game.telegraphs.push({
          type: 'fist',
          x: t.x + (Math.random() - 0.5) * 40,
          y: t.y + (Math.random() - 0.5) * 40,
          radius: s.radius,
          delay: s.delay,
          t: 0,
          dmg: s.dmg,
          cross: Math.round(s.cross),
          crossDmg: s.dmg * s.crossDmg,
          color: def.color,
          src: game.dmgSrc || wpn.id,
        });
      }
      Audio.play('bolt');
      return;
    }

    case 'holyBolt': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 1000, n);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.12;
        game.fireProjectile({
          kind: 'holyBolt',
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22 - 8,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 12,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.2,
          angle: a,
          color: def.color,
          critChance: 0.12,
          trail: true,
          blockable: false,
          knock: 4,
        });
      }
      Audio.play('hammer');
      return;
    }

    case 'holyShock': {
      const R = s.radius;
      const hits = game.areaDamage(p.x, p.y, R, s.dmg, { color: def.color, stun: s.stun, critChance: 0.1, knock: 8, heavy: true });
      game.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.45, color: def.color, from: 14, to: R });
      const arcs = nearestEnemies(game, p.x, p.y, R, Math.round(s.arcs || 4));
      for (const e of arcs) {
        game.effects.push({
          type: 'bolt',
          points: [
            { x: p.x, y: p.y - 10 },
            { x: e.x, y: e.y - e.size * 0.3 },
          ],
          t: 0,
          life: 0.16,
          color: def.color,
          width: 2.6,
        });
      }
      if (hits) Audio.play('bolt');
      return;
    }

    // ================= 💀 네크로맨서 =================
    case 'boneSpear': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 1020, n);
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.14;
        game.fireProjectile({
          kind: 'spear',
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22 - 4,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: wpn.evo ? 15 : 11,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.8,
          angle: a,
          color: def.color,
          critChance: 0.12,
          knock: 8,
        });
      }
      Audio.play('spear');
      return;
    }

    case 'poisonNova': {
      const n = Math.round(s.count);
      const start = Math.random() * TAU;
      const dot = s.dmg * s.dot;
      for (let i = 0; i < n; i++) {
        const a = start + (i / n) * TAU;
        game.fireProjectile({
          kind: 'poisonBolt',
          x: p.x + Math.cos(a) * 18,
          y: p.y + Math.sin(a) * 18 - 6,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 11,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.3,
          angle: a,
          color: def.color,
          critChance: 0.05,
          dot,
          dotDur: s.dotDur,
          blockable: false,
        });
      }
      if (s.pool) {
        game.addHazard({
          kind: 'poison',
          x: p.x,
          y: p.y,
          r: 96,
          life: 1.8,
          tickEvery: 0.4,
          tickDmg: s.dmg * 0.35,
          friendly: true,
          color: def.color,
        });
      }
      Audio.play('freeze');
      return;
    }

    case 'corpseExplosion': {
      const wanted = Math.max(1, Math.round(s.corpses || 1));
      const targets = corpseTargets(game, wanted);
      const chainMax = 1 + (s.chain || 0);
      if (!targets.length) {
        // 시체가 없으면 가장 가까운 적 자리에서 작게 터진다
        const t = nearestEnemies(game, p.x, p.y, 620, 1)[0];
        if (!t) return;
        game.explode(t.x, t.y, s.radius * 0.7, s.dmg * 0.5, def.color);
        return;
      }
      for (const c of targets) {
        const queue = [c];
        let left = chainMax;
        while (queue.length && left-- > 0) {
          const cur = queue.shift();
          if (cur.used) continue;
          cur.used = true;
          game.explode(cur.x, cur.y, s.radius, s.dmg * (left === chainMax - 1 ? 1 : 0.8), def.color);
          game.effects.push({ type: 'corpseBurst', x: cur.x, y: cur.y, t: 0, life: 0.5, color: def.color, radius: s.radius });
          for (const o of game.corpses) {
            if (o.used) continue;
            if (dist2(o.x, o.y, cur.x, cur.y) < (s.radius * 1.5) * (s.radius * 1.5)) queue.push(o);
          }
        }
      }
      game.corpses = game.corpses.filter((c) => !c.used);
      Audio.play('chest');
      return;
    }

    case 'teeth': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 700, n);
      const fallback = p.dir ?? -Math.PI / 2;
      for (let i = 0; i < n; i++) {
        const t = targets[i];
        const fan = (i - (n - 1) / 2) * (0.16 + s.spread * 0.5);
        const a = t ? Math.atan2(t.y - p.y, t.x - p.x) + (Math.random() - 0.5) * 0.05 : fallback + fan;
        game.fireProjectile({
          kind: 'tooth',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 6,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 9,
          dmg: s.dmg,
          pierce: s.pierce,
          life: 1.1,
          angle: a,
          spin: 8,
          color: def.color,
          critChance: 0.08,
          knock: 4,
        });
      }
      Audio.play('spear');
      return;
    }

    default:
      return;
  }
}
