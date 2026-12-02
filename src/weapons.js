// 다크 서바이버스 — 직업별 고유 스킬 발동 로직 (5직업 × 4스킬 + 전용 초월)
import { WEAPONS, MAX_WEAPONS, WORLD } from './data.js';
import { Audio } from './audio.js';
import { WEAPON_FX, WEAPON_ART } from './fx.js';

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
  // v2.8.2 추적자 신규 — 왕복 표창·확산탄은 개수가 늘면 화면 정리가 급격히 좋아지므로 절반씩만 붙인다
  returningChakram: 0.5,
  shardburst: 0.5,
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
  hamT: 0, // 성스러운 망치 궤도 숨쉬기
  throwT: 1.2, // 망치 투척 타이머
  novaT: 0, // 노바(초월) 타이머
  shockT: 1.4, // 충격파(초월) 타이머
  chainLeft: 0, // 발 구르기 초월(지진의 발) 남은 연속 충격파
  chainT: 0, // 다음 충격파까지 남은 시간
  hitTimes: new Map(), // 대상별 마지막 타격 시각(연속 타격형)
});

/**
 * 무기 런타임 상태 초기화 — 초월·사망·재시작·스테이지 변경에서 대기열/잔여 상태를 반드시 비운다.
 * (createWeapon의 초기값만으로는 이미 돌고 있는 무기의 대기열이 남는다)
 */
export function resetWeaponRuntime(w) {
  if (!w) return;
  if (w.hitTimes && typeof w.hitTimes.clear === 'function') w.hitTimes.clear();
  w.chainLeft = 0;
  w.chainT = 0;
}

export function createWeapon(id, extra = {}) {
  const def = WEAPONS[id];
  const first = def?.levels?.[0] || {};
  return {
    id,
    ...weaponBaseState(),
    // 쿨다운형 무기만 난수 지연으로 시작한다. 쿨다운이 없는 지속형(회오리 베기·신규 지속형)은 0 → NaN 방지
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
  // PHASE E — 추적자 직업 특성('화살 관통', hero.perk)을 실제 효과로 구현한다.
  //   관단 필드가 2 이상인 무기(관통하도록 설계된 무기)만 +1. 관통 1짜리 확산탄은 제동:
  //   확산탄은 '관통을 다 쓴 뒤 폭발'하는 구조라 관통을 늘리면 폭발 자체가 안 일어난다.
  if (base.pierce !== undefined && base.pierce > 1 && base.pierce < 99 && game.hero && game.hero.id === 'amazon') s.pierce = base.pierce + 1;
  // v2.8.2 — 개수 필드가 count가 아닌 무기(화살비 장판 화살 수·확산탄 파편 수)도 '연사' 패시브를 받는다
  if (base.arrows) s.arrows = base.arrows + Math.floor(proj / 2);
  if (base.fragments) s.fragments = base.fragments + Math.floor(proj / 3);
  // v2.8.3 — 불씨뱀의 한 번 사격당 화염탄 수(탑 개수를 늘리면 화면이 폭주하므로 절반씩만 붙인다)
  // v2.8.5 PHASE D — 상한 3발. 단일 표적에서 4발이 모두 꽂혀 연사 효과가 2.3배로 증폭되던 문제를 막는다(§6-7).
  if (base.shells) s.shells = Math.min(3, base.shells + Math.floor(proj / 2));
  if (wpn.id === 'meteor' && base.count) s.countInt = Math.max(1, Math.round(s.count));
  return s;
}

// 회전 궤도(성스러운 망치) — 안밖으로 숨쉬며 밖으로 쏟아지는 궤적(고전 다크 판타지 느낌)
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

/**
 * v2.8.7 PHASE F — 가장 가까운 적 count 마리.
 *  · 후보는 공간 인덱스에서 받는다(전 적 순회 제거). 후보는 id 오름차순이라
 *    동점일 때 "배열에서 먼저 나온 적"이 뽑히는 기존 규칙이 그대로 유지된다.
 *  · count 가 1(가장 흔한 경우)이면 정렬 없이 최소값만 고른다.
 */
export function nearestEnemies(game, x, y, range, count, exclude) {
  const r2 = range * range;
  const cand = game.enemyCandidates ? game.enemyCandidates(x, y, range + game.enemyMaxR) : game.enemies;
  if (count <= 1) {
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < cand.length; i++) {
      const e = cand[i];
      if (e.dead || e.spawnT > 0.05) continue;
      if (exclude && exclude.has(e.id)) continue;
      const d2 = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d2 <= r2 && d2 < bd) {
        bd = d2;
        best = e;
      }
    }
    return best ? [best] : [];
  }
  const found = [];
  for (let i = 0; i < cand.length; i++) {
    const e = cand[i];
    if (e.dead || e.spawnT > 0.05) continue;
    if (exclude && exclude.has(e.id)) continue;
    const d2 = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
    if (d2 <= r2) found.push({ e, d2 });
  }
  found.sort((a, b) => a.d2 - b.d2);
  return found.slice(0, count).map((f) => f.e);
}

const aim = (p, e, fallback) => (e ? Math.atan2(e.y - p.y, e.x - p.x) : fallback ?? p.dir ?? -Math.PI / 2);

// ---------- v2.8.6 PHASE E: 연출 · 음향 연결 ----------
// 수치·판정은 건드리지 않는다. 공격이 나가는 순간 '어떤 무기인지' 보이게 하는 표식과
// 무기별 효과음만 붙인다(fx.js 의 WEAPON_FX 가 단일 기준).
function castFx(game, wpn, def, x, y, angle, extra = {}) {
  if (!game.castFx) return null;
  return game.castFx(wpn.id, x, y, angle, {
    evo: !!wpn.evo,
    color: wpn.evo ? def.evo.color : def.color,
    ...extra,
  });
}

function weaponSfx(wpn, fallback) {
  // PHASE E — 초월 공격은 일반과 다른 합성음(낮은 타격 + 높은 잔향)을 쓴다.
  //   합성 구조·게이트는 그대로(SFX_SPEC 파생 항목), 수치·판정과는 무관하다.
  if (wpn && wpn.evo) {
    const art = WEAPON_ART[wpn.id];
    if (art && art.evo.sound) return art.evo.sound;
  }
  const fx = WEAPON_FX[wpn.id];
  return (fx && fx.sfx) || fallback;
}

/**
 * 부채(콘) 안에서 '한 명'만 고른다 — 결정타 같은 단일 집중 무기용.
 * 부채 안의 적을 모두 같은 피해로 때리지 않기 위해, 각도·거리를 함께 점수화해 가장 정면의 한 마리만 돌려준다.
 */
function pickConeTarget(game, p, angle, range, arc) {
  const half = arc / 2;
  let best = null;
  let bestScore = Infinity;
  const cand = game.enemyCandidates ? game.enemyCandidates(p.x, p.y, range + (game.enemyMaxR || 20)) : game.enemies;
  for (let ci = 0; ci < cand.length; ci++) {
    const e = cand[ci];
    if (e.dead || e.spawnT > 0.05) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > range + e.r) continue;
    let da = Math.atan2(dy, dx) - angle;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    // 각도 밖이라도 몸통이 부채에 닿으면 후보(반지름 보정)
    if (Math.abs(da) > half && d * Math.sin(Math.abs(da)) > e.r + 8) continue;
    const score = d + Math.abs(da) * range * 1.2;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/**
 * 초월/무기 효과로 적을 '처형'한다 — 보스·정예는 절대 대상이 아니다.
 * 남은 체력이 기준 이하일 때만 성립하고, 처치 기여도는 이 무기(src)로 남긴다.
 */
function tryExecute(game, e, src, pct, color) {
  if (!e || e.dead || e.boss || e.elite) return false;
  if (!(pct > 0)) return false;
  if (e.hp > e.maxHp * pct) return false;
  return game.executeEnemy(e, src, { color });
}

// ---------------- 직업별 스킬 ----------------

function fireWhirlwind(game, wpn, s, def, dt) {
  const p = game.player;
  wpn.orbit += s.spin * dt;
  const hit = wpn.hitTimes;
  const now = game.time;
  const n = Math.round(s.blades);
  let hitNow = 0;
  // v2.8.7 PHASE F — 띠(밴드) 안의 후보만 받아 검사한다(회전 날 수 × 전 적 순회 제거)
  const bandPad = s.radius + s.band + (game.enemyMaxR || 20);
  const cand = game.enemyCandidates ? game.enemyCandidates(p.x, p.y, bandPad) : game.enemies;
  for (let i = 0; i < n; i++) {
    const a = wpn.orbit + (i / n) * TAU;
    for (let ci = 0; ci < cand.length; ci++) {
      const e = cand[ci];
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
        hitNow++;
      }
    }
  }
  if (hit.size > 400) hit.clear();
  // v2.8.6 PHASE E — 회전 밴드는 매 프레임 그리므로 '표식·소리'는 0.45초 간격으로만 낸다(중첩 방지)
  if (hitNow > 0) {
    wpn.fxT = (wpn.fxT === undefined ? 0 : wpn.fxT) - dt;
    if (wpn.fxT <= 0) {
      wpn.fxT = 0.45;
      castFx(game, wpn, def, p.x, p.y, wpn.orbit, { radius: s.radius, band: s.band, arc: TAU });
      Audio.play(weaponSfx(wpn, 'hammer'), { pitch: wpn.evo ? 0.94 : 1.06 });
      noteHeroFire(game, wpn);
    }
  }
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
    // v2.8.7 PHASE F — 망치 하나당 주변 후보만(전 적 순회 제거)
    const cand = game.enemyCandidates ? game.enemyCandidates(hx, hy, s.size * 0.62 + (game.enemyMaxR || 20)) : game.enemies;
    for (let ci = 0; ci < cand.length; ci++) {
      const e = cand[ci];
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

// 발 구르기 1회분 — 자기 중심 원형 충격파(낮은 피해·강한 기절·넉백). last=true면 초월의 마지막 강타
function fireStomp(game, wpn, s, def, last = false) {
  const p = game.player;
  const evoCol = def.evo.color;
  const radius = s.radius * (last ? s.lastRadiusMul || 1 : 1);
  const dmg = s.dmg * (last ? s.lastDmgMul || 1 : 1);
  const stun = last ? Math.max(s.stun, s.lastStun || s.stun) : s.stun;
  const color = last ? evoCol : def.color;
  castFx(game, wpn, def, p.x, p.y, p.dir ?? -Math.PI / 2, { radius, ring: true, last });
  game.areaDamage(p.x, p.y, radius, dmg, {
    color,
    knock: s.knock,
    stun,
    // 보스 기절은 짧게만 — 보스 패턴(전조→발동→빈틈)은 멈추지 않는다
    bossStunMul: s.bossStunMul === undefined ? 1 : s.bossStunMul,
    critChance: 0.08,
    heavy: true,
    src: wpn.id,
  });
  game.effects.push({ type: 'stompWave', x: p.x, y: p.y, t: 0, life: last ? 0.52 : 0.4, color, from: 14, to: radius, last: !!last });
  game.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.34, color, from: Math.max(10, radius * 0.35), to: radius });
  game.shake(last ? 12 : 7, last ? 0.4 : 0.26);
  Audio.play(weaponSfx(wpn, 'quake'), { pitch: last ? 0.86 : 1.04 });
}

/**
 * 파열 — 자기 중심 즉발 서릿폭발(근접 자폭·생존 빙결기).
 * · 서리 폭풍와 구분: 서리 폭풍는 '적 무리에 지정하는 원거리 지속 장판', 파열은 '내 발밑에서 즉발로 터지는 빙결'.
 * · 자해 없음: 적만 대상이고, 초월의 잔류 서리는 friendly 장판이라 영웅을 해치지 않는다.
 * · 초월(빙하의 파열)만 2.4초 잔류 서리를 남긴다 — 기본형에는 장판이 없다.
 */
function fireFrostburst(game, wpn, s, def) {
  const p = game.player;
  const r = s.radius;
  const pullR = s.pull || 0;
  const color = wpn.evo ? def.evo.color : def.color;
  castFx(game, wpn, def, p.x, p.y, p.dir ?? -Math.PI / 2, { radius: r, ring: true });
  let hit = 0;
  const cand = game.enemyCandidates ? game.enemyCandidates(p.x, p.y, Math.max(r, pullR) + (game.enemyMaxR || 20)) : game.enemies;
  for (let ci = 0; ci < cand.length; ci++) {
    const e = cand[ci];
    if (e.dead) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const dd = Math.hypot(dx, dy) || 1;
    // PHASE E — 당김: "폭발 반경 밖"의 적만 끌어온다(반경 안은 기존대로 넉백). 보스는 무게 때문에 25%만.
    const rr = r + e.r;
    if (pullR && dd < pullR && dd > rr) {
      const f = (s.pullForce || 220) * (e.boss ? 0.25 : 1);
      e.knockX -= (dx / dd) * f;
      e.knockY -= (dy / dd) * f;
    }
    if (dd * dd > rr * rr) continue;
    game.damageEnemy(e, s.dmg, { color, critChance: 0.08, knock: s.knock, heavy: true, src: wpn.id, tag: 'direct' });
    // 빙결 — 이동·접촉을 멈추는 기존 기절 상태를 쓴다. 보스는 bossStunMul 만큼만(패턴은 계속된다).
    if (s.freeze) {
      const st = e.boss ? s.freeze * (s.bossStunMul === undefined ? 1 : s.bossStunMul) : s.freeze;
      // v2.8.6 — 기절(e.stun)과 별도로 빙결(e.freezeT)을 남겨 화면에서 구분해 표시한다(전투 효과 동일)
      if (st > 0) {
        e.stun = Math.max(e.stun, st);
        e.freezeT = Math.max(e.freezeT || 0, st);
      }
    }
    if (s.slow) {
      e.slow = Math.max(e.slow, s.slow);
      e.slowT = Math.max(e.slowT, (s.slowDur || 1.4) + (e.boss ? 0 : s.freeze || 0));
    }
    hit++;
  }
  game.effects.push({ type: 'frostNova', x: p.x, y: p.y, t: 0, life: 0.5, color, radius: r });
  game.effects.push({ type: 'shockRing', x: p.x, y: p.y, t: 0, life: 0.32, color, from: Math.max(10, r * 0.3), to: r });
  game.shake(wpn.evo ? 8 : 5, 0.24);
  Audio.play(weaponSfx(wpn, wpn.evo ? 'frostburst' : 'freeze'), { pitch: wpn.evo ? 0.9 : 1.1 });
  if (wpn.evo && s.fieldLife) {
    game.addHazard({
      kind: 'frost',
      x: p.x,
      y: p.y,
      r: s.fieldRadius || r * 0.74,
      life: s.fieldLife,
      tickEvery: s.fieldTick || 0.4,
      tickDmg: s.fieldDmg || 0,
      slow: s.slow,
      slowDur: s.slowDur,
      freeze: s.fieldFreeze || 0,
      friendly: true,
      color: def.evo.color,
      src: wpn.id,
    });
  }
  return hit;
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
    if (game.enemyCandidates) {
      const cand = game.enemyCandidates(c.x, c.y, 140 + (game.enemyMaxR || 20));
      for (let ci = 0; ci < cand.length; ci++) {
        const e = cand[ci];
        if (!e.dead && dist2(c.x, c.y, e.x, e.y) < 140 * 140) n++;
      }
    } else {
      for (const e of game.enemies) {
        if (!e.dead && dist2(c.x, c.y, e.x, e.y) < 140 * 140) n++;
      }
    }
    scored.push({ c, n });
  }
  scored.sort((a, b) => b.n - a.n);
  return scored.slice(0, count).map((x) => x.c);
}


// PHASE C — 직업 고유 무기가 발동한 프레임을 게임에 알린다(공격/시전 모션 트리거).
// 다른 무기(레벨업으로 얻은 것)는 캐릭터 모션을 흔들지 않는다 — 직업 정체성이 우선.
function noteHeroFire(game, wpn) {
  if (!game || !game.hero || !wpn || wpn.id !== game.hero.weapon) return;
  game.heroFired = true;
}

export function updateWeapon(game, wpn, dt) {
  const def = WEAPONS[wpn.id];
  if (!def) return;
  const s = weaponStats(game, wpn);
  const p = game.player;

  // ---- 지속형(쿨다운 없이 매 프레임) ----
  if (wpn.id === 'whirlwind') return fireWhirlwind(game, wpn, s, def, dt);
  if (wpn.id === 'blessedHammer') return fireBlessedHammer(game, wpn, s, def, dt);

  // 발 구르기 초월(지진의 발) — 쿨다운과 무관하게 예약된 연속 충격파를 진행한다.
  // 연속 발동 중복 방지: chainLeft는 한 번의 시전에서만 채워지고, 도중에 다시 시전되지 않는다(쿨다운이 길다).
  if (wpn.id === 'groundStomp' && wpn.chainLeft > 0) {
    wpn.chainT -= dt;
    if (wpn.chainT <= 0) {
      wpn.chainLeft -= 1;
      wpn.chainT = wpn.chainLeft > 0 ? s.chainGap || 0.22 : 0;
      fireStomp(game, wpn, s, def, wpn.chainLeft === 0);
    }
  }

  // 쿨다운이 정의되지 않은 무기(신규 지속형 등)는 여기서 멈춘다 — NaN 쿨다운으로 매 프레임 발동하는 사고 방지
  if (!(s.cd > 0)) return;
  wpn.cd -= dt;
  if (wpn.cd > 0) return;
  wpn.cd = s.cd;
  noteHeroFire(game, wpn);

  switch (wpn.id) {
    // ================= 🏹 추적자 =================
    case 'multiShot': {
      const n = Math.round(s.count);
      // 적마다 화살을 하나씩 배분해 부채꼴로 흩뿌린다(한 마리에 몰아 쏘지 않게)
      const targets = nearestEnemies(game, p.x, p.y, 980, n);
      const fallback = p.dir ?? -Math.PI / 2;
      // v2.8.6 — 부채 모양 시전 표식(갈래 사격의 실루엣)
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : fallback, { arc: 0.9, radius: 150 });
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
      Audio.play(weaponSfx(wpn, 'shoot'), { pitch: wpn.evo ? 0.94 : 1.05 });
      return;
    }

    case 'lightningFury': {
      const target = nearestEnemies(game, p.x, p.y, 980, 1)[0];
      if (!target) return;
      const a = aim(p, target);
      castFx(game, wpn, def, p.x, p.y, a, { radius: 120 });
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
        // v2.8.2 — 직접 타격 / 분열 피해를 구분해 집계·검증할 수 있게 태그만 붙인다(수치·확률 불변, 표시 병합 규칙도 그대로)
        tag: 'direct',
        onHit: (g, e, pr) => {
          // 꽂히면 주변 적에게 번개 창이 갈라진다
          const around = nearestEnemies(g, e.x, e.y, s.splitRange, Math.round(s.split), new Set([e.id]));
          const pts = [{ x: e.x, y: e.y - e.size * 0.2 }];
          for (const o of around) {
            // v2.8.1 집계 수정 — onHit는 updateProjectiles에서 불리므로 this.dmgSrc가 이미 null이다.
            // 투사체가 들고 있는 발사 출처(pr.src)를 넘겨 분열 피해도 같은 무기 기여도로 집계한다(피해량은 그대로).
            g.damageEnemy(o, s.dmg * s.splitDmg, { color: def.color, critChance: 0.1, knock: 6, src: pr.src || null, tag: 'split' });
            pts.push({ x: o.x, y: o.y - o.size * 0.25 });
          }
          if (pts.length > 1) {
            g.effects.push({ type: 'bolt', points: pts, t: 0, life: wpn.evo ? 0.3 : 0.2, color: def.color, width: wpn.evo ? 5 : 3.4 });
          }
          Audio.play('bolt');
        },
      });
      Audio.play(weaponSfx(wpn, 'spear'), { pitch: wpn.evo ? 0.92 : 1.08 });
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

    // ---- v2.8.2 추적자 신규 4종 ----
    case 'returningChakram': {
      // 기본 공격부터 왕복한다 — 나가기 1회 + 복귀 1회(같은 대상 최대 2타).
      // 왕복 상태는 game.updateProjectiles의 공용 로직(pr.return)을 그대로 쓰고, 여기서는 값만 넘긴다.
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 860, n);
      const ret = { out: s.out || 0.46, back: s.back || 0.9, dmgMul: wpn.evo ? s.backMul || 1 : 1 };
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : (p.dir ?? -Math.PI / 2), { radius: 90 });
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.22;
        game.fireProjectile({
          kind: 'chakram',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 6,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 14,
          dmg: s.dmg,
          pierce: s.pierce,
          life: s.life || 1.4,
          angle: a,
          spin: 26,
          color: wpn.evo ? def.evo.color : def.color,
          critChance: 0.12,
          knock: 8,
          trail: true, // 왕복 궤적이 보이게(나가는 길·돌아오는 길이 눈에 남는다)
          tag: 'direct',
          return: ret,
        });
      }
      Audio.play(weaponSfx(wpn, 'chakram'), { pitch: wpn.evo ? 0.94 : 1.06 });
      return;
    }

    case 'shardburst': {
      // 명중하면 폭발하고 사방으로 파편 — 기존 pr.boom(폭발)과 pr.shatter(파편) 경로를 그대로 쓴다.
      // 파편에는 shatter/boom을 주지 않으므로 재분열·연쇄 폭발이 구조적으로 불가능하다.
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 880, n + 1);
      const frag = {
        count: Math.max(1, Math.round(s.fragments)),
        dmg: s.dmg * s.fragMul,
        speed: s.fragSpeed || 320,
        life: s.fragLife || 0.6,
        color: wpn.evo ? def.evo.color : def.color,
        tag: 'shard',
        kind: 'metalShard',
      };
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : (p.dir ?? -Math.PI / 2), { radius: s.radius });
      for (let i = 0; i < n; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const a = aim(p, t) + (i - (n - 1) / 2) * 0.16;
        game.fireProjectile({
          kind: 'burstArrow',
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20 - 4,
          vx: Math.cos(a) * s.speed,
          vy: Math.sin(a) * s.speed,
          r: 9,
          dmg: s.dmg,
          pierce: s.pierce || 1,
          life: 1.0,
          angle: a,
          color: wpn.evo ? def.evo.color : def.color,
          critChance: 0.1,
          trail: true,
          knock: 6,
          tag: 'direct',
          // onHitOnly — 빗나가서 수명이 끝난 경우에는 터지지 않는다(명중 시 폭발이 이 무기의 정체성)
          boom: { radius: s.radius, dmg: s.dmg * s.boomMul, color: wpn.evo ? def.evo.color : def.color, onHitOnly: true, tag: 'boom' },
          shatter: frag,
        });
      }
      Audio.play(weaponSfx(wpn, 'meteor'), { pitch: wpn.evo ? 0.9 : 1.08 });
      return;
    }

    case 'arrowstorm': {
      // 가장 밀집한 지점을 골라 화살이 쏟아지는 장판을 만든다(hazards) + 첫 무리는 실제 낙하 예고(telegraphs).
      // 장판 수는 zoneMax(=3)로 제한하고, 넘으면 오래된 장판부터 지운다(무한 중첩 방지).
      const c = pickCluster(game, p, 760, 10);
      const fb = p.dir ?? -Math.PI / 2;
      const tx = clamp(c ? c.x : p.x + Math.cos(fb) * 230, 40, WORLD.w - 40);
      const ty = clamp(c ? c.y : p.y + Math.sin(fb) * 230, 40, WORLD.h - 40);
      const maxZones = Math.max(1, Math.round(s.zoneMax || 3));
      let guard = 0;
      while (game.hazards.filter((h) => h.kind === 'arrowfield').length >= maxZones && guard++ < 16) {
        const idx = game.hazards.findIndex((h) => h.kind === 'arrowfield');
        if (idx < 0) break;
        game.hazards.splice(idx, 1);
      }
      const col = wpn.evo ? def.evo.color : def.color;
      castFx(game, wpn, def, p.x, p.y, Math.atan2(ty - p.y, tx - p.x), { radius: s.radius, target: { x: tx, y: ty } });
      game.addHazard({
        kind: 'arrowfield',
        x: tx,
        y: ty,
        r: s.radius,
        life: s.duration,
        tickEvery: s.tickEvery,
        tickDmg: s.dmg,
        friendly: true, // 자기 피해 없음 — 장판은 적만 맞춘다
        color: col,
        arrows: Math.max(1, Math.round(s.arrows)),
        src: wpn.id,
      });
      const n = Math.max(1, Math.round(s.arrows));
      for (let i = 0; i < n; i++) {
        const aa = Math.random() * TAU;
        const rr = Math.sqrt(Math.random()) * s.radius * 0.82;
        game.telegraphs.push({
          type: 'arrowRain',
          x: clamp(tx + Math.cos(aa) * rr, 20, WORLD.w - 20),
          y: clamp(ty + Math.sin(aa) * rr, 20, WORLD.h - 20),
          radius: 30,
          delay: 0.2 + (i / n) * 0.5 + Math.random() * 0.08,
          t: 0,
          dmg: s.dmg * 0.9,
          color: col,
          src: wpn.id,
        });
      }
      Audio.play(weaponSfx(wpn, 'arrowRain'), { pitch: wpn.evo ? 0.92 : 1.06 });
      return;
    }

    case 'piercer': {
      // 단일 직선 화살 — 관통할 때마다 다음 대상의 피해가 +15%(상한 1.6배).
      // 같은 대상은 pr.hits로 막히므로 중복 타격이 없다.
      const target = nearestEnemies(game, p.x, p.y, 1080, 1)[0];
      const a = aim(p, target);
      castFx(game, wpn, def, p.x, p.y, a, { radius: 160 });
      game.fireProjectile({
        kind: 'piercerArrow',
        x: p.x + Math.cos(a) * 22,
        y: p.y + Math.sin(a) * 22 - 6,
        vx: Math.cos(a) * s.speed,
        vy: Math.sin(a) * s.speed,
        r: s.r || 8,
        dmg: s.dmg,
        dmg0: s.dmg,
        grow: s.grow || 0,
        growCap: s.growCap || 1.6,
        pierce: s.pierce,
        life: s.life || 1.1,
        angle: a,
        color: wpn.evo ? def.evo.color : def.color,
        critChance: 0.14,
        trail: true,
        knock: 10,
        tag: 'direct',
        onHit: (g, e, pr) => {
          pr.growHits = (pr.growHits || 0) + 1;
          const cap = pr.growCap || 1.6;
          pr.dmg = Math.min(pr.dmg0 * cap, pr.dmg0 * (1 + (pr.grow || 0) * pr.growHits));
        },
      });
      Audio.play(weaponSfx(wpn, 'spear'), { pitch: wpn.evo ? 0.9 : 1.1 });
      return;
    }

    // ================= ❄️ 서리술사 =================
    case 'frozenOrb': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 900, n);
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : (p.dir ?? -Math.PI / 2), { radius: s.radius });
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
      Audio.play(weaponSfx(wpn, 'freeze'), { pitch: wpn.evo ? 0.9 : 1.08 });
      return;
    }

    case 'blizzard': {
      const c = pickCluster(game, p, 640, 8);
      const tx = c ? clamp(c.x + (Math.random() - 0.5) * 60, 40, 2800 - 40) : p.x + (Math.random() - 0.5) * 220;
      const ty = c ? clamp(c.y + (Math.random() - 0.5) * 60, 40, 2200 - 40) : p.y + (Math.random() - 0.5) * 220;
      castFx(game, wpn, def, p.x, p.y, Math.atan2(ty - p.y, tx - p.x), { radius: s.radius, target: { x: tx, y: ty } });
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
      Audio.play(weaponSfx(wpn, 'freeze'), { pitch: wpn.evo ? 0.88 : 1.06 });
      return;
    }

    case 'frostburst': {
      fireFrostburst(game, wpn, s, def);
      return;
    }

    case 'emberWyrm': {
      // 설치 위치 — 가장 밀집한 무리 쪽 170px 앞(무리가 없으면 바라보는 방향 130px)
      const c = pickCluster(game, p, 620, 6);
      let tx;
      let ty;
      if (c) {
        const dx = c.x - p.x;
        const dy = c.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const place = Math.min(170, Math.max(80, d));
        tx = p.x + (dx / d) * place;
        ty = p.y + (dy / d) * place;
      } else {
        const a = Number.isFinite(p.dir) ? p.dir : -Math.PI / 2;
        tx = p.x + Math.cos(a) * 130;
        ty = p.y + Math.sin(a) * 130;
      }
      tx = clamp(tx, 30, WORLD.w - 30);
      ty = clamp(ty, 30, WORLD.h - 30);
      castFx(game, wpn, def, p.x, p.y, Math.atan2(ty - p.y, tx - p.x), { radius: 60, target: { x: tx, y: ty } });
      // 설치 수 상한 — 넘으면 가장 오래된 탑을 걷어낸다(무한 증식 방지)
      const mine = game.hazards.filter((h) => h.kind === 'hydra' && h.src === wpn.id);
      const cap = Math.max(1, Math.round(s.towers || 1));
      while (mine.length >= cap && mine.length) {
        const old = mine.shift();
        const idx = game.hazards.indexOf(old);
        if (idx >= 0) game.hazards.splice(idx, 1);
      }
      game.addHazard({
        kind: 'hydra',
        x: tx,
        y: ty,
        r: 26,
        life: s.life,
        friendly: true,
        color: wpn.evo ? def.evo.color : def.color,
        src: wpn.id,
        tickEvery: 5,
        tickDmg: 0,
        evo: !!wpn.evo,
        shoot: {
          every: s.shootEvery,
          dmg: s.dmg,
          range: s.range,
          speed: s.speed,
          shells: Math.max(1, Math.round(s.shells || 1)),
          pierce: s.pierce || 1,
        },
      });
      game.effects.push({ type: 'ring', x: tx, y: ty, t: 0, life: 0.42, color: def.color, from: 6, to: 46 });
      Audio.play(weaponSfx(wpn, 'hydra'), { pitch: wpn.evo ? 0.9 : 1.06 });
      return;
    }

    case 'chainLightning': {
      const beams = s.beams || 1;
      const usedFirst = new Set();
      castFx(game, wpn, def, p.x, p.y, p.dir ?? -Math.PI / 2, { radius: s.range * 0.5 });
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
      Audio.play(weaponSfx(wpn, 'bolt'), { pitch: wpn.evo ? 0.92 : 1.08 });
      return;
    }

    case 'meteor': {
      const n = s.countInt || Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 780, 12);
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : (p.dir ?? -Math.PI / 2), { radius: s.radius });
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
      Audio.play(weaponSfx(wpn, 'meteor'), { pitch: wpn.evo ? 0.9 : 1.05 });
      return;
    }

    // ================= 🪓 광전사 =================
    case 'doubleThrow': {
      const n = Math.round(s.count);
      const targets = nearestEnemies(game, p.x, p.y, 900, n);
      // 초월(쌍둥이 회오리) — 도끼가 전진 후 되돌아오며 진행 방향별 1회씩 더 번다.
      // game.updateProjectiles의 왕복 로직(pr.return)을 그대로 공유한다(추적자 회전 표창 등 후속 무기도 같은 경로 사용).
      const ret = wpn.evo ? { out: 0.42, back: 0.8, dmgMul: s.returnDmgMul === undefined ? 1 : s.returnDmgMul } : null;
      castFx(game, wpn, def, p.x, p.y, targets[0] ? aim(p, targets[0]) : (p.dir ?? -Math.PI / 2), { radius: 80 });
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
          ...(ret ? { return: ret } : {}),
        });
      }
      Audio.play(weaponSfx(wpn, 'spear'), { pitch: wpn.evo ? 0.9 : 1.08 });
      return;
    }

    case 'hammerOfAncients': {
      // 전방 근접 3연타 — 매 타가 조금씩 회전하는 무거운 강타. 초월은 전방·좌우 3방향 동시 강타.
      const target = nearestEnemies(game, p.x, p.y, s.range + 200, 1)[0];
      const base = aim(p, target);
      const dirs = Array.isArray(s.angles) && s.angles.length ? s.angles : null;
      const col = wpn.evo ? def.evo.color : def.color;
      // v2.8.6 — 무거운 망치를 들어올리는 시전 표식
      castFx(game, wpn, def, p.x, p.y, base, { radius: s.range, arc: s.arc });
      if (dirs) {
        // 타격 범위 = 이펙트 범위(같은 range·arc를 coneDamage와 hammerSlam에 그대로 쓴다)
        // 전방은 기본 3연타를 유지하고, 좌우는 각 1대씩 — 초월은 "같은 스킬의 강화판"이라 단일 대상도 더 강해진다.
        const fh = Math.max(1, Math.round(s.frontHits || 1));
        const swing = s.swing || 0.26;
        let seq = 0;
        for (let i = 0; i < dirs.length; i++) {
          const reps = dirs[i] === 0 ? fh : 1;
          for (let h = 0; h < reps; h++) {
            const a = base + dirs[i] + (reps > 1 ? (h - (reps - 1) / 2) * swing : 0);
            game.coneDamage(p.x, p.y, a, s.range, s.arc, s.dmg, { color: col, knock: s.knock, critChance: s.critChance ?? 0.16, heavy: true, src: wpn.id });
            game.effects.push({ type: 'hammerSlam', x: p.x, y: p.y, angle: a, arc: s.arc, radius: s.range, t: 0, life: 0.34, delay: seq * 0.05, color: col });
            seq++;
          }
        }
      } else {
        const hits = Math.max(1, Math.round(s.hits || 3));
        const swing = s.swing || 0.26;
        for (let h = 0; h < hits; h++) {
          const a = base + (h - (hits - 1) / 2) * swing;
          game.coneDamage(p.x, p.y, a, s.range, s.arc, s.dmg, { color: col, knock: s.knock, critChance: s.critChance ?? 0.16, heavy: true, src: wpn.id });
          game.effects.push({ type: 'hammerSlam', x: p.x, y: p.y, angle: a, arc: s.arc, radius: s.range, t: 0, life: 0.26, delay: h * 0.07, color: col });
        }
      }
      game.shake(6, 0.22);
      Audio.play(weaponSfx(wpn, 'slam'), { pitch: wpn.evo ? 0.88 : 1.02 });
      return;
    }

    case 'seismicSlam': {
      // 전방 직선으로 4~5단 지면 폭발 — 가까운 지점부터 순서대로 터진다(진행 방향이 눈에 보이게).
      const target = nearestEnemies(game, p.x, p.y, s.range + 120, 1)[0];
      const a = target ? aim(p, target) : (p.dir ?? -Math.PI / 2);
      const n = Math.max(1, Math.round(s.bursts));
      const step = s.range / n;
      castFx(game, wpn, def, p.x, p.y, a, { radius: s.range, target: { x: p.x + Math.cos(a) * s.range, y: p.y + Math.sin(a) * s.range } });
      for (let i = 0; i < n; i++) {
        const d = step * (i + 0.72);
        const x = clamp(p.x + Math.cos(a) * d, 30, WORLD.w - 30);
        const y = clamp(p.y + Math.sin(a) * d, 30, WORLD.h - 30);
        game.telegraphs.push({
          type: 'seismic',
          x,
          y,
          radius: s.radius,
          delay: s.delay + i * (s.gap || 0.08),
          t: 0,
          dmg: s.dmg,
          color: def.color,
          col: '255,170,90',
          src: wpn.id,
          // 초월(갈라진 대지) — 폭발 지점에 잔류 균열 장판(개수 제한은 game 쪽에서)
          crack: wpn.evo ? { life: s.crackLife || 1.8, dps: s.crackDps || 18, max: s.crackMax || 6 } : null,
        });
      }
      game.effects.push({
        type: 'quakeLine',
        x: p.x,
        y: p.y,
        x2: p.x + Math.cos(a) * s.range,
        y2: p.y + Math.sin(a) * s.range,
        angle: a,
        t: 0,
        life: 0.4,
        color: def.color,
      });
      game.shake(5, 0.18);
      Audio.play(weaponSfx(wpn, 'quake'), { pitch: wpn.evo ? 0.9 : 1.06 });
      return;
    }

    case 'decisiveStrike': {
      // 단일 대상 집중 — 부채 안의 적이 여럿이어도 '한 마리'만 맞는다(광역 피해 금지).
      const near = nearestEnemies(game, p.x, p.y, s.range + 140, 1)[0];
      const base = near ? aim(p, near) : (p.dir ?? -Math.PI / 2);
      const target = pickConeTarget(game, p, base, s.range, s.arc);
      const a = target ? Math.atan2(target.y - p.y, target.x - p.x) : base;
      castFx(game, wpn, def, p.x, p.y, a, { radius: s.range, arc: s.arc, hit: !!target });
      game.effects.push({
        type: 'thrust',
        x: p.x,
        y: p.y,
        x2: p.x + Math.cos(a) * s.range,
        y2: p.y + Math.sin(a) * s.range * 0.75,
        angle: a,
        t: 0,
        life: 0.22,
        color: def.color,
        radius: s.range,
        arc: s.arc,
        src: wpn.id,
        hit: !!target,
      });
      let killedByUs = false;
      if (target) {
        game.damageEnemy(target, s.dmg, {
          color: def.color,
          critChance: s.critChance ?? 0.18,
          knock: s.knock ?? 20,
          dir: a,
          heavy: true,
          src: wpn.id,
        });
        if (target.dead) {
          // 이 무기의 타격으로 직접 처치했을 때만 쿨다운 초기화(타 무기가 막타를 낸 경우 제외)
          killedByUs = target.lastHitSrc === wpn.id;
        } else {
          killedByUs = tryExecute(game, target, wpn.id, s.execute || 0, wpn.evo ? def.evo.color : def.color);
        }
      }
      if (killedByUs) {
        // 무한 연속 발동 방지 — 완전 0이 아니라 최소 재발동 간격(resetCd)을 남긴다.
        wpn.cd = Math.min(s.resetCd === undefined ? 0.36 : s.resetCd, s.cd);
        game.effects.push({ type: 'executeMark', x: p.x, y: p.y - 8, t: 0, life: 0.35, color: def.evo.color, radius: 46 });
        if (wpn.evo && s.blast && target) {
          game.explode(target.x, target.y, s.blastRadius || 110, s.dmg * s.blast, def.evo.color, { src: wpn.id });
        }
      }
      Audio.play(weaponSfx(wpn, 'slam'), { pitch: wpn.evo ? 0.9 : 1.1 });
      return;
    }

    case 'groundStomp': {
      // 기본 시전 1회 — 초월이면 남은 2회를 0.22초 간격으로 예약한다(마지막이 가장 강하고 기절이 길다).
      const chain = Math.max(1, Math.round(s.chain || 1));
      fireStomp(game, wpn, s, def, chain === 1);
      if (wpn.evo && chain > 1) {
        wpn.chainLeft = chain - 1;
        wpn.chainT = s.chainGap || 0.22;
      } else {
        wpn.chainLeft = 0;
        wpn.chainT = 0;
      }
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

    // ================= 🛡️ 성기사 =================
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

    // ================= 💀 강령술사 =================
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
