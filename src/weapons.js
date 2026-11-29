// 디아블로 서바이버 — 무기 발동 로직 (6종 + 초월 무기)
import { WEAPONS } from './data.js';
import { Audio } from './audio.js';

export const maxWeaponSlots = 6;
const TAU = Math.PI * 2;

export function createWeapon(id) {
  return {
    id,
    lv: 1,
    evo: false,
    cd: 0.2 + Math.random() * 0.15,
    orbit: Math.random() * TAU,
    hitTimes: new Map(),
    novaT: 0,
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
  if (base.count) {
    if (wpn.id === 'hammer') s.count = base.count + (proj >= 3 ? 1 : 0);
    else s.count = base.count + proj;
  }
  if (base.chains) s.chains = base.chains + proj;
  if (wpn.id === 'meteor') {
    // 메테오는 투사체 +1당 0.5발
    s.count = Math.round((base.count + proj * 0.5) * 10) / 10;
    s.countInt = Math.max(1, Math.round(s.count));
  }
  return s;
}

// 회전 망치의 배치 — 안밖으로 숨쉬며 밖으로 쏟아지는 궤적(디아블로 II 블레시드 해머 느낌)
export function hammerLayout(wpn, stats) {
  const n = Math.max(1, Math.round(stats.count));
  const maxR = stats.radius + 44;
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = 0.5 + 0.5 * Math.sin((wpn.hamT || 0) * 2.1 + (i / n) * TAU * 0.85);
    out.push({
      a: wpn.orbit + (i / n) * TAU,
      r: 34 + (maxR - 34) * u,
      k: 0.85 + u * 0.3,
    });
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

export function updateWeapon(game, wpn, dt) {
  const def = WEAPONS[wpn.id];
  const s = weaponStats(game, wpn);
  const p = game.player;

  if (wpn.id === 'hammer') {
    wpn.orbit += s.spin * dt;
    wpn.hamT = (wpn.hamT || 0) + dt;
    const hit = wpn.hitTimes;
    const now = game.time;
    const layout = hammerLayout(wpn, s);
    for (const h of layout) {
      const hx = p.x + Math.cos(h.a) * h.r;
      const hy = p.y + Math.sin(h.a) * h.r - 16;
      for (const e of game.enemies) {
        if (e.dead) continue;
        const rr = e.r + s.size * 0.62;
        if ((e.x - hx) * (e.x - hx) + (e.y - hy) * (e.y - hy) < rr * rr) {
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
    wpn.throwT = (wpn.throwT || 0) - dt;
    if (wpn.throwT <= 0) {
      const target = nearestEnemies(game, p.x, p.y, 820, 1)[0];
      if (target) {
        wpn.throwT = wpn.evo ? 0.85 : 1.35;
        const a = Math.atan2(target.y - p.y, target.x - p.x);
        game.fireProjectile({
          kind: 'hammerProj',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 10,
          vx: Math.cos(a) * 470,
          vy: Math.sin(a) * 470,
          r: 16,
          dmg: s.dmg * 0.9,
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
        game.effects.push({ type: 'holyRing', x: p.x, y: p.y, t: 0, life: 0.6, color: def.evo.color, radius: s.radius + 90 });
        for (const e of game.enemies) {
          if (e.dead) continue;
          const d2 = (e.x - p.x) * (e.x - p.x) + (e.y - p.y) * (e.y - p.y);
          if (d2 < (s.radius + 90) * (s.radius + 90)) {
            game.damageEnemy(e, s.dmg * 0.6, { color: def.evo.color, knock: 30 });
          }
        }
        Audio.play('hammer');
      }
    }
    return;
  }

  wpn.cd -= dt;
  if (wpn.cd > 0) return;
  wpn.cd = s.cd;

  if (wpn.id === 'multiArrow') {
    const targets = nearestEnemies(game, p.x, p.y, 980, Math.round(s.count));
    const fallback = p.dir || -Math.PI / 2;
    for (let i = 0; i < Math.round(s.count); i++) {
      const t = targets[i % Math.max(1, targets.length)];
      const baseA = t ? Math.atan2(t.y - p.y, t.x - p.x) : fallback + (i - (s.count - 1) / 2) * 0.1;
      const a = baseA + (targets.length ? (i - (Math.round(s.count) - 1) / 2) * 0.055 : 0) + (Math.random() - 0.5) * 0.04;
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

  if (wpn.id === 'frozenOrb') {
    const targets = nearestEnemies(game, p.x, p.y, 900, Math.round(s.count));
    const fallback = p.dir || -Math.PI / 2;
    for (let i = 0; i < Math.round(s.count); i++) {
      const t = targets[i % Math.max(1, targets.length)];
      const a = (t ? Math.atan2(t.y - p.y, t.x - p.x) : fallback) + (i - (Math.round(s.count) - 1) / 2) * 0.28;
      game.fireProjectile({
        kind: 'orb',
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18 - 6,
        vx: Math.cos(a) * s.speed,
        vy: Math.sin(a) * s.speed,
        r: s.radius,
        dmg: s.dmg,
        pierce: s.pierce,
        life: 3.2,
        angle: a,
        spin: 3,
        color: def.color,
        slow: s.slow,
        slowDur: s.slowDur,
        shatter: s.shatter || 0,
        trail: true,
        critChance: 0.06,
      });
    }
    Audio.play('freeze');
    return;
  }

  if (wpn.id === 'chainLightning') {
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
        game.damageEnemy(cur, dmg, { color: def.color, critChance: 0.08, knock: 6 });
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

  if (wpn.id === 'boneSpear') {
    const targets = nearestEnemies(game, p.x, p.y, 1000, Math.round(s.count));
    const fallback = p.dir || -Math.PI / 2;
    for (let i = 0; i < Math.round(s.count); i++) {
      const t = targets[i % Math.max(1, targets.length)];
      const a = (t ? Math.atan2(t.y - p.y, t.x - p.x) : fallback) + (i - (Math.round(s.count) - 1) / 2) * 0.16;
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

  if (wpn.id === 'meteor') {
    const n = s.countInt || Math.round(s.count);
    const targets = nearestEnemies(game, p.x, p.y, 760, 12);
    for (let i = 0; i < n; i++) {
      let tx;
      let ty;
      if (targets.length > 0 && Math.random() < 0.8) {
        const t = targets[Math.floor(Math.random() * targets.length)];
        tx = t.x + (Math.random() - 0.5) * 60;
        ty = t.y + (Math.random() - 0.5) * 60;
      } else {
        const a = Math.random() * TAU;
        const r = 40 + Math.random() * 240;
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
        color: '#ff8a45',
      });
    }
    Audio.play('meteor');
  }
}
