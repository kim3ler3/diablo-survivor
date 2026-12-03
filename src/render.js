// 다크 서바이버스 — Canvas 2D 렌더러 (던전 바닥 · 캐릭터 스프라이트 · 이펙트 · 피해 숫자)
import { HEROES, WEAPONS, MOBS, BOSSES, WORLD } from './data.js';
import { weaponStats, orbitLayout } from './weapons.js';
import { FX, WEAPON_FX, WEAPON_ART, ALLY_STYLE, ENEMY_STYLE, STATUS_FX, EVO_LAYER, ART_LAYER_ALPHA_MAX } from './fx.js';
import { SPRITE_BODY, SPRITE_DRAW_H, SHEET_FPS, heroSheets, frameRect, ATTACK_HOLD, HIT_HOLD, mobSheets, bossSheets, enemyFrameAt, ENEMY_SHEET_FPS } from './sprites.js';
// PHASE G — 전장(바이옴) 3종 정의(바닥 재질·장식·조명·파티클). 그리기 전용 데이터.
import { biomeFor } from './biomes.js';
// PHASE J — 그래픽 품질 3단계(낮음·보통·높음). 그리기 예산만 바꾼다(전투 시뮬레이션 무관).
import { QUALITY_DEFAULT, profileFor, strideFor, normalizeQuality } from './quality.js';

const TAU = Math.PI * 2;
// import.meta.env 는 Vite 빌드에서만 채워진다 — Node 검증 스크립트에서도 모듈을 읽을 수 있게 가드한다
const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const IMAGES = new Map();
const GLOWS = new Map();

// 레거시 걷기 시트 규격(비활성 직업 paladin·necromancer 전용 — assets/hero-{id}-walk.png = 1024×256, 256×256 4칸)
// PHASE C부터 활성 3직업은 상태별 WebP 시트(src/sprites.js)를 쓰고, 이 경로는 재활성화 대비 폴백으로만 남긴다.
const WALK_FRAME = 256;
const WALK_FRAMES = 4;
// 정지(대기) 자세로 쓰는 칸 — 두 발을 모으고 선 전신 프레임(0부터 세어 2번째 칸)
const WALK_IDLE_FRAME = 1;
// 시트 안 캐릭터의 세로 점유 범위(위 20 ~ 아래 244) — 발높이를 맞추는 데 쓴다
const WALK_BODY_TOP = 20;
const WALK_BODY_BOTTOM = 244;
const WALK_BODY_H = WALK_BODY_BOTTOM - WALK_BODY_TOP;
// 피격 상태로 보여 주는 시간(초) — hurtT는 0.6에서 시작해 줄어든다
const HURT_TOTAL = 0.6;

// 결정론적 2D 해시 — 화면 밖 좌표를 매번 새로 만들지 않고 그리드 셀에서 소품 위치를 정한다
function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

// 부드러운 방사형 광원 스프라이트를 한 번만 만들어 재사용한다(매 프레임 그라디언트 생성 비용 제거)
function glowSprite(color, size = 128) {
  const key = color + '|' + size;
  if (GLOWS.has(key)) return GLOWS.get(key);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, color);
  gr.addColorStop(0.45, hexA(color, 0.45));
  gr.addColorStop(1, hexA(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  GLOWS.set(key, c);
  return c;
}

// PHASE E — 무기 아트 레이어 스프라이트 캐시(매 프레임 경로 재계산 금지).
//   상한을 넘으면 통째로 비운다(메모리 보호). 키는 사양+색이라 무기·초월 합쳐 100여 장 이내다.
const ART_SPRITES = new Map();
function artSprite(key, w, h, draw) {
  const hit = ART_SPRITES.get(key);
  if (hit) return hit;
  if (ART_SPRITES.size > 200) ART_SPRITES.clear();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.globalCompositeOperation = 'lighter';
  draw(g);
  ART_SPRITES.set(key, c);
  return c;
}

export function assetUrl(p) {
  return BASE + p;
}

// ---------- PHASE J: 프리렌더 스프라이트 아틀라스 ----------
//  같은 도형을 화면에 수십 번 그리는 것은 "경로 생성 + 래스터화"를 수십 번 하는 일이다.
//  월드 좌표 크기(w×h)를 S배 해상도로 한 번만 그려 두고, 그릴 때는 drawImage 한 번으로 찍는다.
//  (S=4 → 4배 슈퍼샘플링을 bilinear 로 줄여 그리므로 직접 그린 것과 육안 차이가 없다 — 검증 C절에서 픽셀 차이를 실측한다)
const SPRITE_ATLAS = new Map();
const SPRITE_ATLAS_MAX = 48;

function bakeSprite(key, w, h, s, drawFn) {
  const hit = SPRITE_ATLAS.get(key);
  if (hit) return hit;
  if (SPRITE_ATLAS.size >= SPRITE_ATLAS_MAX) {
    // 가장 오래된 것부터 버린다(Map 은 삽입 순서 유지)
    const first = SPRITE_ATLAS.keys().next().value;
    SPRITE_ATLAS.delete(first);
  }
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(s, s);
  g.translate(w / 2, h / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  drawFn(g);
  const spr = { c, w, h, s };
  SPRITE_ATLAS.set(key, spr);
  return spr;
}

// 보석 — 세 가지 색 × (광채 포함 / 광채 없음) = 최대 6칸을 한 번씩만 래스터한다.
//   예전: 보석마다 [lighter 전환 + 광채 블릿 + 알파 복원 + source-over 복원 + 경로 5회 + fill + stroke] = 상태 변경 6회 + 래스터 2회
//   지금: drawImage 1회(광채+몸통이 이미 한 장에 구워져 있다). 화면에 보석이 100개면 차이가 그대로 100배다.
function gemSprite(color, glow = true) {
  const key = 'gem|' + color + (glow ? '|g' : '|f');
  return bakeSprite(key, 42, 42, 3, (g) => {
    if (glow) {
      // 광채는 원래 규칙 그대로(가산 합성 0.55) 한 장에 구워 둔다. 바닥이 어두우므로
      //  source-over 로 다시 찍어도 밝기 차이는 1/255 수준이다(검증 C절에서 픽셀 차이 실측).
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.55;
      g.drawImage(glowSprite(color, 96), -20, -20, 40, 40);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    g.fillStyle = color;
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5.5, 0);
    g.lineTo(0, 7);
    g.lineTo(-5.5, 0);
    g.closePath();
    g.fill();
    g.stroke();
  });
}

function loadImage(src) {
  if (IMAGES.has(src)) return IMAGES.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.decode) img.decode().catch(() => {});
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = assetUrl(src);
  });
  IMAGES.set(src, p);
  return p;
}

export class Renderer {
  constructor(canvas) {
    this._gradCache = new Map();
    this.artLayerMap = new Map();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.w = 390;
    this.h = 844;
    this.floor = null;
    this.decor = [];
    this.t = 0;
    this.menuEmbers = [];
    this.ambient = [];
    this.stageKey = null;
    this.imgMap = {};
    this.spriteCache = new Map();
    // 상태 시트는 프레임이 많아(직업당 20장) 캐시가 커진다 — 상한을 두고 오래된 것부터 버린다
    this.spriteCacheMax = 48;
    this.propCache = new Map();
    this.walkSheets = 0;
    // PHASE G — 바이옴/바닥 캐시. 바닥 타일(1024²)은 스테이지별로 한 번만 만들어 재사용한다.
    this.biome = null;
    this.floorCache = new Map();
    this.macroCache = new Map();
    this.decorVisible = true;
    this.groundFxVisible = true;
    // 레이어 순서 검증용 — recordLayers 를 켤 때만 채운다(일반 실행 비용 0)
    this.recordLayers = false;
    this.layerLog = null;
    // v2.8.6 PHASE E — 연출 진단/기하 기록(검증용). 기본은 꺼져 있어 런타임 비용이 없다.
    this.recordGeom = false;
    this.geomOut = null;
    this.lastGeom = [];
    this.lastFxAudit = null;
    // PHASE J — 그래픽 품질(낮음·보통·높음). 기본은 '보통' = PHASE I 까지의 연출 그대로.
    this._quality = QUALITY_DEFAULT;
    this.q = profileFor(this._quality);
    this.qualityLog = { set: 0, level: QUALITY_DEFAULT };
    // 프레임 단위 그리기 진단(검증·성능 측정용). recordDraw 를 켤 때만 집계한다.
    this.recordDraw = false;
    this.drawAudit = null;
    this._skipSet = new Set();
    this._particleBuckets = new Map();
    this._bucketOrder = [];
  }

  // ---------- PHASE J: 품질 설정 ----------
  // 그리기 예산만 바꿔다. game/weapons/fx/data 는 이 값을 모르므로 전투 결과는 바꿔지지 않는다.
  setQuality(level) {
    const v = normalizeQuality(level);
    this._quality = v;
    this.q = profileFor(v);
    this.qualityLog.set++;
    this.qualityLog.level = v;
    // 품질에 따라 캐시를 버리지 않는다(같은 스프라이트를 다시 쓴다). 굵직한 것만 정리한다.
    this.boundCaches();
    return v;
  }

  quality() {
    return this._quality;
  }

  // 캐시 상한 — 생성형 캐시가 무한히 자라지 않게 한다(가장 오래된 것부터 버림).
  boundCaches() {
    const trim = (map, max) => {
      while (map.size > max) {
        const k = map.keys().next().value;
        map.delete(k);
      }
    };
    trim(this.propCache, 96);
    trim(this.macroCache, 16);
    trim(this.floorCache, 6);
    trim(GLOWS, 24);
    trim(ART_SPRITES, 160);
    trim(SPRITE_ATLAS, SPRITE_ATLAS_MAX);
    if (this.artLayerMap.size > 240) this.artLayerMap.clear();
  }

  // 캐시·메모리 현황(검증·보고용)
  cacheStats() {
    const bytes = (c) => (c && c.width && c.height ? c.width * c.height * 4 : 0);
    let glowBytes = 0;
    for (const c of GLOWS.values()) glowBytes += bytes(c);
    let sprBytes = 0;
    for (const s of SPRITE_ATLAS.values()) sprBytes += bytes(s && s.c);
    let propBytes = 0;
    for (const v of this.propCache.values()) propBytes += bytes(v && v.c);
    let macroBytes = 0;
    for (const c of this.macroCache.values()) macroBytes += bytes(c);
    return {
      images: IMAGES.size,
      glows: GLOWS.size,
      spriteAtlas: SPRITE_ATLAS.size,
      artSprites: ART_SPRITES.size,
      spriteCache: this.spriteCache.size,
      propCache: this.propCache.size,
      macroCache: this.macroCache.size,
      floorCache: this.floorCache.size,
      estBytes: glowBytes + sprBytes + propBytes + macroBytes,
    };
  }

  /** 판정 반경 = 그리는 반경을 검증할 수 있게, 피해를 주는 도형을 그릴 때 좌표·반경을 남긴다 */
  vis(kind, src, x, y, r, extra = {}) {
    if (!this.geomOut) return;
    this.geomOut.push({
      ...extra,
      kind,
      src: src || null,
      x: +Number(x || 0).toFixed(2),
      y: +Number(y || 0).toFixed(2),
      r: r === undefined || r === null ? null : +Number(r).toFixed(2),
    });
  }

  async preload(onProgress) {
    // PHASE C — 활성 직업은 상태별 시트(걷기·대기 우선, 공격·피격·사망은 뒤이어 비동기),
    //           비활성 직업은 레거시 4프레임 걷기 시트를 그대로 쓴다.
    const walkList = [];
    const primary = [];
    const extra = [];
    for (const h of HEROES) {
      const bag = heroSheets(h.id);
      if (bag) {
        primary.push(bag.walk.src, bag.idle.src);
        extra.push(bag.attack.src, bag.hit.src, bag.death.src);
        walkList.push(bag.walk.src);
      } else {
        const src = h.walkImg || `assets/hero-${h.id}-walk.png`;
        primary.push(src);
        walkList.push(src);
      }
    }
    // PHASE D — 몹 10종은 걷기 시트로 바로 그린다(첫 화면부터 필요). 공격·피격·사망 시트 30장과
    //           보스 4상태 시트 24장은 유휴 시간에 이어 받는다(첫 보스는 60초에 나온다).
    //           보스 단일 일러스트(도감·스테이지 선택)만 첫 로드에 포함한다.
    for (const m of Object.values(MOBS)) {
      const bag = mobSheets(m.id);
      if (bag) primary.push(bag.walk.src);
      if (bag) extra.push(bag.attack.src, bag.hit.src, bag.death.src);
    }
    for (const b of Object.values(BOSSES)) {
      const bag = bossSheets(b.id);
      if (bag) extra.push(bag.idle.src, bag.attack.src, bag.hit.src, bag.death.src);
    }
    const list = [
      ...HEROES.map((h) => h.img),
      ...primary,
      ...Object.values(BOSSES).map((m) => m.img),
    ];
    let done = 0;
    await Promise.all(
      list.map(async (src) => {
        const img = await loadImage(src);
        this.imgMap[src] = img;
        done++;
        onProgress?.(done / list.length);
      })
    );
    this.walkSheets = walkList.filter((src) => this.imgMap[src]).length;
    // 공격·피격·사망 시트 — 첫 화면을 막지 않도록 다음 틱에 이어 받는다(없으면 걷기/대기로 자연 폴백)
    this.extraSheets = extra;
    const idleCb = () => {
      this.extraSheets.forEach((src) => {
        if (!this.imgMap[src]) loadImage(src).then((img) => { this.imgMap[src] = img; });
      });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(idleCb, { timeout: 1200 });
    else setTimeout(idleCb, 60);
    return list.length;
  }

  /** 상태별 시트가 모두 로드됐는지(검증·디버그용) */
  sheetLoaded(src) {
    return !!this.imgMap[src];
  }

  /**
   * v2.8.7 PHASE F — 캔버스 그라디언트 캐시.
   * 그라디언트 좌표는 '그릴 때의 변환'을 따라가므로(픽셀 동일 검증완료), 같은 모양의 투사체·표식은
   * 한 번 만든 그라디언트를 계속 쓸 수 있다. 매 프레임 Skia 셰이더 객체를 새로 만들지 않는다.
   */
  cachedGrad(key, make) {
    let g = this._gradCache.get(key);
    if (!g) {
      g = make();
      this._gradCache.set(key, g);
    }
    return g;
  }

  /** 스프라이트 캐시 상한 — 넘으면 가장 먼저 넣은 항목부터 버린다(모바일 캔버스 메모리 보호) */
  cacheSprite(key, sp) {
    if (this.spriteCache.size >= this.spriteCacheMax) {
      const oldest = this.spriteCache.keys().next().value;
      if (oldest !== undefined && oldest !== key) this.spriteCache.delete(oldest);
    }
    this.spriteCache.set(key, sp);
  }

  getImg(src) {
    return this.imgMap[src] || null;
  }

  walkSrc(hero) {
    return hero.walkImg || `assets/hero-${hero.id}-walk.png`;
  }

  // 상태별 시트의 한 칸을 장치 픽셀 크기로 잘라 캐시한다 — 프레임이 바뀌어도 재샘플링 비용 0
  getSheetSprite(sheet, frame, bodyH) {
    const img = this.imgMap[sheet.src];
    if (!img) return null;
    const q = Math.max(12, Math.round(bodyH / 4) * 4);
    const f = ((frame % sheet.n) + sheet.n) % sheet.n;
    const key = 'sheet|' + sheet.src + '|' + f + '|' + q + '|' + this.dpr;
    let sp = this.spriteCache.get(key);
    if (sp !== undefined) return sp;
    const s = q / (sheet.body || SPRITE_BODY); // 시트 단위 → 화면 단위(시트마다 몸높이 기준이 다르다)
    const wCss = sheet.cw * s;
    const hCss = sheet.ch * s;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(hCss * this.dpr));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const r = frameRect(sheet, f);
    g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    sp = { c, w: wCss, h: hCss, ax: sheet.ax * s, foot: sheet.foot * s };
    this.cacheSprite(key, sp);
    return sp;
  }

  // 레거시 걷기 시트의 한 칸(256×256)을 장치 픽셀로 잘라 캐시한다 — 4프레임 순환 시 재샘플링 비용 0
  getWalkSprite(src, frame, bodyH) {
    const img = this.imgMap[src];
    if (!img) return null;
    const q = Math.max(12, Math.round(bodyH / 4) * 4);
    const f = ((frame % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES;
    const key = 'walk|' + src + '|' + f + '|' + q + '|' + this.dpr;
    let sp = this.spriteCache.get(key);
    if (sp !== undefined) return sp;
    const scale = q / WALK_BODY_H;
    const wCss = WALK_FRAME * scale;
    const hCss = WALK_FRAME * scale;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(hCss * this.dpr));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, f * WALK_FRAME, 0, WALK_FRAME, WALK_FRAME, 0, 0, c.width, c.height);
    sp = {
      c,
      w: wCss,
      h: hCss,
      // 시트 내용 중심/발끝을 캐릭터 기준점에 맞춘다
      cx: (WALK_FRAME / 2) * scale,
      footY: WALK_BODY_BOTTOM * scale,
    };
    this.spriteCache.set(key, sp);
    return sp;
  }

  // 스프라이트를 화면 장치 픽셀 크기로 미리 축소해 캐시한다.
  // (매 프레임 큰 PNG 를 다시 리샘플링하지 않도록 1:1 블릿으로 그린다)
  getSprite(src, heightCss) {
    const q = Math.max(8, Math.round(heightCss / 4) * 4);
    const key = src + '@' + q + '@' + this.dpr;
    let sp = this.spriteCache.get(key);
    if (sp !== undefined) return sp;
    const img = this.imgMap[src];
    if (!img) {
      this.spriteCache.set(key, null);
      return null;
    }
    const wCss = (q * img.width) / img.height;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(q * this.dpr));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    sp = { c, w: wCss, h: q };
    this.spriteCache.set(key, sp);
    return sp;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
    const dpr0 = Math.min(2, window.devicePixelRatio || 1);
    const budget = 1.35e6; // 백킹 스토어 픽셀 상한 — 저사양에서도 프레임 유지
    const fit = Math.sqrt(budget / Math.max(1, w * h));
    this.dpr = Math.max(1, Math.min(dpr0, fit));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.spriteCache.clear();
    this.buildOverlays();
  }

  // 화면 크기에 맞춘 어둠/비네트 레이어를 미리 그려 둔다
  buildOverlays() {
    const w = Math.max(1, Math.round(this.w));
    const h = Math.max(1, Math.round(this.h));
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const m = mask.getContext('2d');
    const g = m.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.16, w / 2, h / 2, Math.max(w, h) * 0.62);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.42, '#c9bfb0');
    g.addColorStop(0.72, '#857b70');
    g.addColorStop(1, '#565048');
    m.fillStyle = g;
    m.fillRect(0, 0, w, h);
    this.lightMask = mask;

    const vg = document.createElement('canvas');
    vg.width = w;
    vg.height = h;
    const v = vg.getContext('2d');
    const g2 = v.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.76);
    g2.addColorStop(0, 'rgba(0,0,0,0)');
    g2.addColorStop(0.7, 'rgba(0,0,0,0.26)');
    g2.addColorStop(1, 'rgba(0,0,0,0.7)');
    v.fillStyle = g2;
    v.fillRect(0, 0, w, h);
    this.vignette = vg;
  }

  // ---------- 스테이지 바닥 (PHASE G — 바이옴별 재질) ----------
  setStage(stage) {
    if (!stage || this.stageKey === stage.id + stage.floor) return;
    this.stageKey = stage.id + stage.floor;
    this.biome = biomeFor(stage.floor);
    if (!this.floorCache.has(stage.floor)) this.floorCache.set(stage.floor, this.makeFloor(stage.floor));
    this.floor = this.floorCache.get(stage.floor);
    this.floorPattern = null;
    this.decor = this.makeDecor(stage);
    // 스테이지가 바뀌면 환경 입자도 새로 만든다(숲의 포자가 지옥에 남지 않게)
    this.ambient.length = 0;
  }

  // 1024² 바닥 타일 — 여러 겹(저주파 얼룩 → 재질 → 그릿)으로 그려 반복을 흐린다.
  //  · 모든 도형은 타일 경계에서 필요한 만큼 되풀이(wrap)해 이음새를 없앤다.
  //  · 재질은 바이옴마다 다르다(숲=흙·이끼·납작한 돌·낙엽 / 지옥=균열 판석·그을음·용암 이음새 /
  //    목초지=짓밟힌 흙·마른 풀·발굽 자국).
  // 주기적 값 노이즈 — 768² 를 만들어 타일에 확대해 깐다(생성 1회 · 스테이지 캐시).
  groundNoise(style, ramp) {
    const key = 'ground:' + style + ':' + ramp.join(',');
    if (this.macroCache.has(key)) return this.macroCache.get(key);
    const N = 768;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const ctx = c.getContext('2d');
    // 픽셀 API 가 없는 환경(구형 검증 스텁 등)에서는 노이즈 층을 건너뛰고 단색 바탕으로 그린다.
    if (!ctx.createImageData || !ctx.putImageData) {
      this.macroCache.set(key, null);
      return null;
    }
    const img = ctx.createImageData(N, N);
    const d = img.data;
    let seed = 0;
    for (let i = 0; i < style.length; i++) seed = (seed * 131 + style.charCodeAt(i)) & 0x7fffffff;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const lattices = [];
    for (const L of [6, 12, 24, 48, 96]) {
      const a = new Float32Array(L * L);
      for (let i = 0; i < a.length; i++) a[i] = rnd();
      lattices.push({ L, a });
    }
    const sample = (lat, fx, fy) => {
      const L = lat.L;
      const x0 = Math.floor(fx) % L;
      const y0 = Math.floor(fy) % L;
      const x1 = (x0 + 1) % L;
      const y1 = (y0 + 1) % L;
      let tx = fx - Math.floor(fx);
      let ty = fy - Math.floor(fy);
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const a = lat.a;
      const v0 = a[y0 * L + x0] * (1 - tx) + a[y0 * L + x1] * tx;
      const v1 = a[y1 * L + x0] * (1 - tx) + a[y1 * L + x1] * tx;
      return v0 * (1 - ty) + v1 * ty;
    };
    const parse = (hex) => {
      const h = hex.replace('#', '');
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    };
    const c0 = parse(ramp[0]);
    const c1 = parse(ramp[1] || ramp[0]);
    const c2 = parse(ramp[2] || ramp[1] || ramp[0]);
    const w = [0.46, 0.27, 0.16, 0.11, 0.06];
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * 1024;
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * 1024;
        let n = 0;
        for (let i = 0; i < lattices.length; i++) n += sample(lattices[i], (fx * lattices[i].L) / 1024, (fy * lattices[i].L) / 1024) * w[i];
        // 두 단계 램프: 어두운 흙 → 중간 → 밝은 흙
        let r;
        let gg;
        let b;
        if (n < 0.5) {
          const k = n / 0.5;
          r = c0[0] + (c1[0] - c0[0]) * k;
          gg = c0[1] + (c1[1] - c0[1]) * k;
          b = c0[2] + (c1[2] - c0[2]) * k;
        } else {
          const k = (n - 0.5) / 0.5;
          r = c1[0] + (c2[0] - c1[0]) * k;
          gg = c1[1] + (c2[1] - c1[1]) * k;
          b = c1[2] + (c2[2] - c1[2]) * k;
        }
        const j = (y * N + x) * 4;
        d[j] = r;
        d[j + 1] = gg;
        d[j + 2] = b;
        d[j + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.macroCache.set(key, c);
    return c;
  }

  makeFloor(kind) {
    const biome = biomeFor(kind);
    const P = biome.palette;
    const F = biome.floor;
    const S = F.tile || 1024;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d');
    let seed = F.style === 'forest' ? 991 : F.style === 'hell' ? 177 : 313;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    // 타일 경계에서 잘리지 않게 필요한 오프셋만 9방향으로 되풀이한다.
    const wrap = (x, y, r, fn) => {
      for (const ox of [-S, 0, S]) {
        if (x + ox + r < 0 || x + ox - r > S) continue;
        for (const oy of [-S, 0, S]) {
          if (y + oy + r < 0 || y + oy - r > S) continue;
          fn(x + ox, y + oy);
        }
      }
    };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const polyPath = (pts, dx = 0, dy = 0) => {
      g.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + dx;
        const py = pts[i][1] + dy;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
    };

    // ⓪ 저해상도 주기 노이즈를 확대해 깔아 '흙'의 결을 만든다(단색 바탕은 판처럼 보인다).
    //    노이즈 격자는 타일 크기와 함께 주기적이라 이음새가 생기지 않는다.
    g.fillStyle = P.base;
    g.fillRect(0, 0, S, S);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const noiseLayer = this.groundNoise(F.style, P.groundRamp || [P.base, P.base, P.base]);
    if (noiseLayer) g.drawImage(noiseLayer, 0, 0, S, S);

    // ① 저주파 얼룩 — 큰 덩어리의 젖은 흙·그늘·그을음(같은 타일이 반복돼도 눈에 띄지 않게)
    const stainSpecs = [];
    for (let i = 0; i < 46; i++) stainSpecs.push({ x: rnd() * S, y: rnd() * S, r: 70 + rnd() * 260, col: pick(P.stains), a: 0.16 + rnd() * 0.2 });
    for (const s of stainSpecs) {
      wrap(s.x, s.y, s.r, (wx, wy) => {
        const gr = g.createRadialGradient(wx, wy, 0, wx, wy, s.r);
        gr.addColorStop(0, hexA(s.col, s.a));
        gr.addColorStop(0.62, hexA(s.col, s.a * 0.35));
        gr.addColorStop(1, hexA(s.col, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(wx, wy, s.r, 0, TAU);
        g.fill();
      });
    }

    // ①-b 밝은 흙덩어리 — 바닥에 '면'을 만들어 준다(어두운 얼룩만 있으면 검은 판처럼 보인다)
    if (P.earth) {
      const earthSpecs = [];
      for (let i = 0; i < 20; i++) earthSpecs.push({ x: rnd() * S, y: rnd() * S, r: 90 + rnd() * 260, a: 0.10 + rnd() * 0.16 });
      for (const s of earthSpecs) {
        wrap(s.x, s.y, s.r, (wx, wy) => {
          const gr = g.createRadialGradient(wx, wy, 0, wx, wy, s.r);
          gr.addColorStop(0, hexA(P.earth, s.a));
          gr.addColorStop(0.6, hexA(P.earth, s.a * 0.4));
          gr.addColorStop(1, hexA(P.earth, 0));
          g.fillStyle = gr;
          g.beginPath();
          g.arc(wx, wy, s.r, 0, TAU);
          g.fill();
        });
      }
    }

    if (F.style === 'forest') this.paintForestFloor(g, S, rnd, wrap, P, F, pick, polyPath);
    else if (F.style === 'hell') this.paintHellFloor(g, S, rnd, wrap, P, F, pick, polyPath);
    else this.paintCowFloor(g, S, rnd, wrap, P, F, pick, polyPath);

    // ⑨ 그릿 — 아주 작은 알갱이(바닥이 '재질'로 읽히게 하는 마지막 겹)
    g.lineCap = 'round';
    for (let i = 0; i < F.gritCount; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 0.5 + rnd() * 1.5;
      const light = rnd() < 0.45;
      const a = 0.04 + rnd() * 0.09;
      g.fillStyle = light ? `rgba(190,196,170,${a})` : `rgba(0,0,0,${a + 0.02})`;
      wrap(x, y, r + 1, (wx, wy) => {
        g.beginPath();
        g.arc(wx, wy, r, 0, TAU);
        g.fill();
      });
    }
    return c;
  }

  paintForestFloor(g, S, rnd, wrap, P, F, pick, polyPath) {
    // ② 이끼 — 돌 홈에 앉은 어두운 초록 덩어리
    const moss = [];
    for (let i = 0; i < 26; i++) moss.push({ x: rnd() * S, y: rnd() * S, rx: 40 + rnd() * 110, ry: 22 + rnd() * 60, rot: rnd() * TAU });
    for (const m of moss) {
      wrap(m.x, m.y, m.rx + 10, (wx, wy) => {
        for (let k = 0; k < 3; k++) {
          g.fillStyle = `rgba(28,40,20,${0.16 + k * 0.05})`;
          g.beginPath();
          g.ellipse(wx + (k - 1) * m.rx * 0.22, wy + (k - 1) * m.ry * 0.2, m.rx * (0.7 + k * 0.1), m.ry * (0.7 + k * 0.1), m.rot, 0, TAU);
          g.fill();
        }
      });
    }
    // ③ 돌 — 바닥에 흩어진 납작한 판(높이 없음). 격자 없이 무리지어 놓아 반복이 보이지 않는다.
    const rocks = [];
    for (let g = 0; g < 22; g++) {
      const gx = rnd() * S;
      const gy = rnd() * S;
      const n = 1 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const rr = 13 + rnd() * 30;
        const nn = 6 + Math.floor(rnd() * 3);
        const pts = [];
        for (let i = 0; i < nn; i++) {
          const a = (i / nn) * TAU;
          const d = rr * (0.62 + rnd() * 0.45);
          pts.push([Math.cos(a) * d, Math.sin(a) * d * (0.5 + rnd() * 0.22)]);
        }
        const specks = [];
        for (let i = 0; i < 7; i++) {
          const ang = rnd() * TAU;
          const dd = rnd() * rr * 0.8;
          specks.push([Math.cos(ang) * dd, Math.sin(ang) * dd * 0.5, 0.6 + rnd() * 1.8, rnd() < 0.5 ? -(0.04 + rnd() * 0.06) : 0.02 + rnd() * 0.05]);
        }
        rocks.push({
          x: gx + (rnd() - 0.5) * 150,
          y: gy + (rnd() - 0.5) * 120,
          rr,
          pts,
          rot: rnd() * TAU,
          col: pick(P.stones),
          a: 0.72 + rnd() * 0.2,
          specks,
          crack: rnd() < 0.35 ? Array.from({ length: 3 }, () => [(rnd() - 0.5) * rr, (rnd() - 0.5) * rr * 0.5]) : null,
        });
      }
    }
    for (const s of rocks) {
      wrap(s.x, s.y, s.rr + 10, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.rotate(s.rot);
        // 땅에 눌린 그림자(아주 얇게)
        g.fillStyle = 'rgba(0,0,0,0.30)';
        polyPath(s.pts, 2.0, 2.6);
        g.fill();
        const lg = g.createLinearGradient(-s.rr * 0.7, -s.rr * 0.7, s.rr * 0.7, s.rr * 0.7);
        lg.addColorStop(0, hexA(P.stoneTop, s.a));
        lg.addColorStop(0.5, hexA(s.col, s.a));
        lg.addColorStop(1, hexA(P.stoneBottom, s.a));
        g.fillStyle = lg;
        polyPath(s.pts);
        g.fill();
        g.save();
        polyPath(s.pts);
        g.clip();
        for (const [sx, sy, sr, sa] of s.specks) {
          g.fillStyle = sa > 0 ? `rgba(196,208,178,${sa})` : `rgba(0,0,0,${-sa})`;
          g.beginPath();
          g.arc(sx, sy, sr, 0, TAU);
          g.fill();
        }
        g.restore();
        g.strokeStyle = 'rgba(172,186,152,0.13)';
        g.lineWidth = 1;
        polyPath(s.pts);
        g.stroke();
        if (s.crack) {
          g.strokeStyle = 'rgba(4,6,3,0.5)';
          g.lineWidth = 1;
          g.beginPath();
          s.crack.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.stroke();
        }
        // 이끼는 돌 가장자리에만 (홈을 따라)
        if (s.a > 0.9) {
          g.fillStyle = 'rgba(40,58,32,0.35)';
          g.beginPath();
          g.ellipse(-s.rr * 0.3, s.rr * 0.28, s.rr * 0.5, s.rr * 0.18, 0.3, 0, TAU);
          g.fill();
        }
        g.restore();
      });
    }
    // ④ 드러난 나무뿌리 — 땅속으로 번지는 검은 갈래(높이 없음 · 충돌 없음)
    const roots = [];
    for (let i = 0; i < F.rootCount; i++) {
      const arms = 3 + Math.floor(rnd() * 3);
      const baseA = rnd() * TAU;
      const list = [];
      for (let k = 0; k < arms; k++) {
        list.push({ a: baseA + (k / arms) * TAU + (rnd() - 0.5) * 0.55, len: 44 + rnd() * 78, w0: 2.6 + rnd() * 2.6 });
      }
      roots.push({ x: rnd() * S, y: rnd() * S, list });
    }
    for (const r of roots) {
      wrap(r.x, r.y, 140, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.lineCap = 'round';
        for (const a of r.list) {
          g.strokeStyle = hexA(P.root, 0.55);
          g.lineWidth = a.w0;
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(Math.cos(a.a) * a.len * 0.5, Math.sin(a.a) * a.len * 0.5 + 5, Math.cos(a.a + 0.2) * a.len, Math.sin(a.a + 0.2) * a.len);
          g.stroke();
          g.strokeStyle = 'rgba(150,162,120,0.045)';
          g.lineWidth = 0.9;
          g.beginPath();
          g.moveTo(Math.cos(a.a) * 2, Math.sin(a.a) * 2 - 1.2);
          g.quadraticCurveTo(Math.cos(a.a) * a.len * 0.5, Math.sin(a.a) * a.len * 0.5 + 3, Math.cos(a.a + 0.2) * a.len, Math.sin(a.a + 0.2) * a.len - 1.2);
          g.stroke();
        }
        g.restore();
      });
    }
    // ⑤ 낙엽 — 마른 잎 조각(작고 어둡게, 바닥에 눌어붙은 느낌)
    const leaves = [];
    for (let i = 0; i < F.leafCount; i++) {
      leaves.push({ x: rnd() * S, y: rnd() * S, rx: 1.6 + rnd() * 4.2, ry: 0.8 + rnd() * 2.2, rot: rnd() * TAU, col: pick(P.litter), a: 0.35 + rnd() * 0.45 });
    }
    for (const l of leaves) {
      g.fillStyle = hexA(l.col, l.a);
      wrap(l.x, l.y, l.rx + 2, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.rotate(l.rot);
        g.beginPath();
        g.ellipse(0, 0, l.rx, l.ry, 0, 0, TAU);
        g.fill();
        g.restore();
      });
    }
    // ⑥ 잔가지
    g.strokeStyle = 'rgba(30,24,14,0.5)';
    for (let i = 0; i < 30; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const a = rnd() * TAU;
      const len = 8 + rnd() * 22;
      g.lineWidth = 0.8 + rnd() * 0.8;
      wrap(x, y, len, (wx, wy) => {
        g.beginPath();
        g.moveTo(wx, wy);
        g.lineTo(wx + Math.cos(a) * len, wy + Math.sin(a) * len);
        g.stroke();
      });
    }
  }

  paintHellFloor(g, S, rnd, wrap, P, F, pick, polyPath) {
    // ② 판석 — 6×6 지터 격자(짝수 행이라 타일 경계에서도 이어진다) + 행마다 반 칸 엇갈림
    const N = F.slabRows || 8;
    const cell = S / N;
    const slabs = [];
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const cx = col * cell + cell * (0.5 + (row % 2) * 0.5) + (rnd() - 0.5) * cell * 0.22;
        const cy = row * cell + cell * 0.5 + (rnd() - 0.5) * cell * 0.22;
        const n = 5;
        const pts = [];
        const rot = (rnd() - 0.5) * 0.4;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + rot + rnd() * 0.42;
          const d = cell * (0.56 + rnd() * 0.14);
          pts.push([Math.cos(a) * d, Math.sin(a) * d * (0.88 + rnd() * 0.12)]);
        }
        const cracks = [];
        if (rnd() < 0.42) {
          let cxp = (rnd() - 0.5) * cell * 0.5;
          let cyp = (rnd() - 0.5) * cell * 0.4;
          const seg = [[cxp, cyp]];
          const cnt = 2 + Math.floor(rnd() * 3);
          for (let k = 0; k < cnt; k++) {
            cxp += (rnd() - 0.5) * cell * 0.36;
            cyp += (rnd() - 0.5) * cell * 0.3;
            seg.push([cxp, cyp]);
          }
          cracks.push(seg);
        }
        const specks = [];
        for (let k = 0; k < 10; k++) {
          const ang = rnd() * TAU;
          const dd = rnd() * cell * 0.4;
          specks.push([Math.cos(ang) * dd, Math.sin(ang) * dd * 0.6, 0.7 + rnd() * 2.2, rnd() < 0.55 ? -(0.05 + rnd() * 0.08) : 0.02 + rnd() * 0.06]);
        }
        slabs.push({ cx, cy, cell, pts, col: pick(P.stones), shade: rnd(), cracks, specks, chipped: rnd() < 0.2 });
      }
    }
    // 판석 사이의 홈은 각 판석의 두꺼운 테두리로 만든다(바탕 얼룩을 지우지 않게)
    // ③ 용암 이음새 — 판석 사이로 스며 나온 붉은 빛(작고 낮게: 화면을 밝히지 않는다)
    for (let i = 0; i < F.seamCount; i++) {
      const x0 = rnd() * S;
      const y0 = rnd() * S;
      const pts = [[0, 0]];
      let px = 0;
      let py = 0;
      const cnt = 4 + Math.floor(rnd() * 3);
      for (let k = 0; k < cnt; k++) {
        px += 26 + rnd() * 54;
        py += (rnd() - 0.5) * 54;
        pts.push([px, py]);
      }
      const wdt = 1.2 + rnd() * 1.4;
      wrap(x0, y0, 260, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.strokeStyle = hexA(P.accent, 0.30);
        g.shadowColor = P.accent;
        g.shadowBlur = 7;
        g.lineWidth = wdt;
        g.beginPath();
        pts.forEach(([qx, qy], k) => (k ? g.lineTo(qx, qy) : g.moveTo(qx, qy)));
        g.stroke();
        g.shadowBlur = 0;
        g.fillStyle = hexA(P.accent, 0.5);
        for (const [qx, qy] of pts) {
          g.beginPath();
          g.arc(qx, qy, 1.5, 0, TAU);
          g.fill();
        }
        g.restore();
      });
    }
    for (const s of slabs) {
      wrap(s.cx, s.cy, s.cell, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        // 홈(모르타르) — 얇게. 넓은 검은 띠는 격자로 보인다.
        g.fillStyle = 'rgba(5,3,2,0.85)';
        polyPath(s.pts.map(([px, py]) => [px * 1.02, py * 1.025]), 0, 0);
        g.fill();
        const lg = g.createLinearGradient(-s.cell * 0.4, -s.cell * 0.4, s.cell * 0.4, s.cell * 0.4);
        lg.addColorStop(0, hexA(P.stoneTop, 0.95));
        lg.addColorStop(0.5, hexA(s.col, 0.95));
        lg.addColorStop(1, hexA(P.stoneBottom, 0.95));
        g.fillStyle = lg;
        polyPath(s.pts);
        g.fill();
        g.save();
        polyPath(s.pts);
        g.clip();
        for (const [sx, sy, sr, sa] of s.specks) {
          g.fillStyle = sa > 0 ? `rgba(224,196,164,${sa})` : `rgba(0,0,0,${-sa})`;
          g.beginPath();
          g.arc(sx, sy, sr, 0, TAU);
          g.fill();
        }
        g.restore();
        g.strokeStyle = 'rgba(226,196,162,0.10)';
        g.lineWidth = 1.2;
        polyPath(s.pts);
        g.stroke();
        // 그을음
        if (s.shade > 0.7) {
          g.fillStyle = 'rgba(0,0,0,0.12)';
          g.beginPath();
          g.ellipse(s.cell * 0.1, s.cell * 0.08, s.cell * 0.24, s.cell * 0.15, 0.4, 0, TAU);
          g.fill();
        }
        // 균열
        g.strokeStyle = 'rgba(6,3,2,0.6)';
        g.lineWidth = 1.5;
        for (const seg of s.cracks) {
          g.beginPath();
          seg.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.stroke();
        }
        // 깨진 모서리 — 한쪽을 덮어 '오래된 바닥'으로
        if (s.chipped) {
          // 깨진 모서리 — 큰 삼각형은 오브제처럼 보인다. 작은 결손만.
          g.fillStyle = 'rgba(6,3,2,0.30)';
          g.beginPath();
          g.moveTo(s.cell * 0.4, s.cell * 0.18);
          g.lineTo(s.cell * 0.3, s.cell * 0.06);
          g.lineTo(s.cell * 0.44, s.cell * 0.02);
          g.closePath();
          g.fill();
        }
        g.restore();
      });
    }
    // ④ 화산재 웅덩이 — 밝은 회갈색 먼지가 얇게 앉은 자리
    const ash = [];
    for (let i = 0; i < 14; i++) ash.push({ x: rnd() * S, y: rnd() * S, rx: 30 + rnd() * 90, ry: 14 + rnd() * 40, rot: rnd() * TAU });
    for (const a of ash) {
      wrap(a.x, a.y, a.rx + 8, (wx, wy) => {
        g.fillStyle = 'rgba(196,176,156,0.045)';
        g.beginPath();
        g.ellipse(wx, wy, a.rx, a.ry, a.rot, 0, TAU);
        g.fill();
      });
    }
  }

  paintCowFloor(g, S, rnd, wrap, P, F, pick, polyPath) {
    // ② 거친 흙덩이 — 작은 각진 덩어리
    const clods = [];
    for (let i = 0; i < F.clodCount; i++) {
      const n = 5 + Math.floor(rnd() * 2);
      const rr = 3 + rnd() * 9;
      const pts = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU;
        pts.push([Math.cos(a) * rr * (0.7 + rnd() * 0.5), Math.sin(a) * rr * (0.5 + rnd() * 0.4)]);
      }
      clods.push({ x: rnd() * S, y: rnd() * S, rr, pts, col: pick(P.stones), rot: rnd() * TAU });
    }
    for (const s of clods) {
      wrap(s.x, s.y, s.rr + 4, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.rotate(s.rot);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        polyPath(s.pts, 1.2, 1.8);
        g.fill();
        g.fillStyle = hexA(s.col, 0.85);
        polyPath(s.pts);
        g.fill();
        g.strokeStyle = 'rgba(220,200,150,0.07)';
        g.lineWidth = 0.9;
        g.stroke();
        g.restore();
      });
    }
    // ②-b 마른 풀밭 얼룩 — 바닥에 누런 결을 만들어 '목초지'로 읽히게
    for (let i = 0; i < 16; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const rx = 40 + rnd() * 130;
      const ry = 20 + rnd() * 60;
      const rot = rnd() * TAU;
      const col = rnd() < 0.5 ? '#3A3018' : '#2E2814';
      wrap(x, y, rx + 10, (wx, wy) => {
        g.fillStyle = hexA(col, 0.16);
        g.beginPath();
        g.ellipse(wx, wy, rx, ry, rot, 0, TAU);
        g.fill();
      });
    }

    // ③ 마른 풀 — 눕혀 그린 포기(높이 없음)
    const tufts = [];
    for (let i = 0; i < F.grassCount; i++) {
      const blades = [];
      const tall = rnd() < 0.3;
      const n = (tall ? 4 : 3) + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) blades.push({ a: -Math.PI * 0.5 + (rnd() - 0.5) * 2.6, len: tall ? 12 + rnd() * 20 : 6 + rnd() * 13, bend: (rnd() - 0.5) * 7 });
      tufts.push({ x: rnd() * S, y: rnd() * S, blades, col: pick(P.litter), a: tall ? 0.16 + rnd() * 0.16 : 0.26 + rnd() * 0.3 });
    }
    for (const t of tufts) {
      g.strokeStyle = hexA(t.col, t.a);
      g.lineWidth = 1.1;
      wrap(t.x, t.y, 22, (wx, wy) => {
        for (const b of t.blades) {
          g.beginPath();
          g.moveTo(wx, wy);
          g.quadraticCurveTo(wx + Math.cos(b.a) * b.len * 0.5, wy + Math.sin(b.a) * b.len * 0.5 + b.bend * 0.3, wx + Math.cos(b.a) * b.len, wy + Math.sin(b.a) * b.len);
          g.stroke();
        }
      });
    }
    // ④ 발굽 자국
    const hoofs = [];
    for (let i = 0; i < F.hoofCount; i++) hoofs.push({ x: rnd() * S, y: rnd() * S, rot: rnd() * TAU, s: 0.8 + rnd() * 0.6 });
    for (const h of hoofs) {
      wrap(h.x, h.y, 20, (wx, wy) => {
        g.save();
        g.translate(wx, wy);
        g.rotate(h.rot);
        g.fillStyle = 'rgba(10,7,3,0.5)';
        g.beginPath();
        g.ellipse(-5 * h.s, 0, 4.2 * h.s, 5.6 * h.s, 0.12, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(5 * h.s, 0.6, 4 * h.s, 5.2 * h.s, -0.12, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(210,190,140,0.06)';
        g.lineWidth = 0.9;
        g.beginPath();
        g.ellipse(-5 * h.s, 0, 4.2 * h.s, 5.6 * h.s, 0.12, 0, TAU);
        g.stroke();
        g.restore();
      });
    }
    // ⑤ 마른 짚
    g.lineWidth = 1;
    for (let i = 0; i < F.strawCount; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const a = rnd() * TAU;
      const len = 5 + rnd() * 14;
      g.strokeStyle = `rgba(196,168,104,${0.10 + rnd() * 0.12})`;
      wrap(x, y, len, (wx, wy) => {
        g.beginPath();
        g.moveTo(wx, wy);
        g.lineTo(wx + Math.cos(a) * len, wy + Math.sin(a) * len);
        g.stroke();
      });
    }
    // ⑥ 오래된 핏자국 — 불길한 농경지의 흔적(아주 낮은 알파, 넓게)
    for (let i = 0; i < 4; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const rx = 34 + rnd() * 70;
      const ry = 18 + rnd() * 34;
      const rot = rnd() * TAU;
      const drops = [];
      for (let k = 0; k < 7; k++) drops.push([(rnd() - 0.5) * rx * 2.2, (rnd() - 0.5) * ry * 2.4, 1.2 + rnd() * 2.4]);
      wrap(x, y, rx + 30, (wx, wy) => {
        g.fillStyle = hexA(P.blood, 0.20);
        g.beginPath();
        g.ellipse(wx, wy, rx, ry, rot, 0, TAU);
        g.fill();
        g.fillStyle = hexA(P.blood, 0.26);
        for (const [dx, dy, r] of drops) {
          g.beginPath();
          g.arc(wx + dx, wy + dy, r, 0, TAU);
          g.fill();
        }
      });
    }
  }

  makeDecor(stage) {
    const b = biomeFor(stage.floor);
    const L = b.lights;
    let seed = L.kind === 'brazier' ? 77 : L.kind === 'vent' ? 9911 : 5150;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const lights = [];
    for (let x = L.cell * 0.5; x < WORLD.w; x += L.cell) {
      for (let y = L.cell * 0.5; y < WORLD.h; y += L.cell) {
        if (rnd() < L.chance) {
          lights.push({
            x: x + (rnd() - 0.5) * L.cell * 0.55,
            y: y + (rnd() - 0.5) * L.cell * 0.5,
            kind: L.kind,
            seed: rnd() * 10,
            radius: L.radius * (0.85 + rnd() * 0.4),
            alpha: L.alpha,
            color: L.color,
          });
        }
      }
    }
    return lights;
  }

  // ---------- 납작한 바닥 디테일 (충돌 없음 · 눕혀서 그린다) ----------
  flatSprite(type) {
    const kind = this.biome ? this.biome.id : 'forest';
    const key = 'flat:' + kind + ':' + type;
    if (this.propCache.has(key)) return this.propCache.get(key);
    const P = biomeFor(kind).palette;
    const SIZES = {
      leafPatch: [96, 52],
      flatRock: [82, 44],
      rootFan: [140, 70],
      grassDry: [56, 30],
      bonePile: [46, 26],
      emberSeam: [118, 48],
      crackFan: [126, 54],
      charSlab: [104, 52],
      sootPatch: [98, 48],
      grassTuftDry: [68, 38],
      mudClod: [50, 30],
      hoofPrint: [34, 24],
      strawPile: [76, 34],
      bloodStain: [96, 54],
    };
    const [wCss, hCss] = SIZES[type] || [60, 34];
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(hCss * this.dpr));
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    g.translate(wCss / 2, hCss / 2);
    let seed = 1;
    for (let i = 0; i < type.length; i++) seed = (seed * 131 + type.charCodeAt(i)) & 0x7fffffff;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

    if (type === 'leafPatch') {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = hexA(pick(P.litter), 0.4 + rnd() * 0.45);
        g.save();
        g.translate((rnd() - 0.5) * wCss * 0.82, (rnd() - 0.5) * hCss * 0.7);
        g.rotate(rnd() * TAU);
        g.beginPath();
        g.ellipse(0, 0, 1.6 + rnd() * 3.6, 0.8 + rnd() * 1.8, 0, 0, TAU);
        g.fill();
        g.restore();
      }
    } else if (type === 'flatRock') {
      const n = 7;
      const pts = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU;
        const d = (wCss * 0.36) * (0.62 + rnd() * 0.5);
        pts.push([Math.cos(a) * d, Math.sin(a) * d * 0.5]);
      }
      g.fillStyle = 'rgba(0,0,0,0.32)';
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px + 1.6, py + 2.2) : g.moveTo(px + 1.6, py + 2.2)));
      g.closePath();
      g.fill();
      g.fillStyle = hexA(pick(P.stones), 0.9);
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(170,182,150,0.10)';
      g.lineWidth = 1;
      g.stroke();
    } else if (type === 'rootFan') {
      g.lineCap = 'round';
      const arms = 4 + Math.floor(rnd() * 3);
      for (let k = 0; k < arms; k++) {
        const a = (k / arms) * TAU + (rnd() - 0.5) * 0.6;
        const len = wCss * (0.22 + rnd() * 0.22);
        g.strokeStyle = hexA(P.root, 0.5);
        g.lineWidth = 2 + rnd() * 2.4;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.45, Math.cos(a + 0.22) * len, Math.sin(a + 0.22) * len * 0.55);
        g.stroke();
        g.strokeStyle = 'rgba(150,162,120,0.05)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(Math.cos(a) * 2, Math.sin(a) * 2 - 1);
        g.quadraticCurveTo(Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.45, Math.cos(a + 0.22) * len, Math.sin(a + 0.22) * len * 0.55 - 1);
        g.stroke();
      }
    } else if (type === 'grassDry') {
      g.strokeStyle = hexA(P.grass, 0.32);
      g.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI * 0.5 + (rnd() - 0.5) * 2.2;
        const len = 8 + rnd() * 12;
        g.beginPath();
        g.moveTo(0, hCss * 0.3);
        g.quadraticCurveTo(Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len);
        g.stroke();
      }
    } else if (type === 'bonePile') {
      g.fillStyle = hexA(P.bone, 0.32);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        g.save();
        g.rotate(-0.5 + i * 0.5);
        g.beginPath();
        g.roundRect(-10 + i * 3, -2 + (i % 2) * 4, 18 - i * 3, 3.2, 1.6);
        g.fill();
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(wCss * 0.22, -2, 4, 0, TAU);
      g.fill();
    } else if (type === 'emberSeam') {
      const pts = [[-wCss * 0.42, -2]];
      let px = -wCss * 0.42;
      let py = -2;
      for (let k = 0; k < 4; k++) {
        px += wCss * (0.12 + rnd() * 0.14);
        py += (rnd() - 0.5) * 12;
        pts.push([px, py]);
      }
      g.strokeStyle = hexA(P.accent, 0.26);
      g.shadowColor = P.accent;
      g.shadowBlur = 5;
      g.lineWidth = 1.3 + rnd();
      g.beginPath();
      pts.forEach(([qx, qy], i) => (i ? g.lineTo(qx, qy) : g.moveTo(qx, qy)));
      g.stroke();
      g.shadowBlur = 0;
      g.fillStyle = hexA(P.accent, 0.4);
      for (const [qx, qy] of pts) {
        g.beginPath();
        g.arc(qx, qy, 1.2, 0, TAU);
        g.fill();
      }
    } else if (type === 'crackFan') {
      g.strokeStyle = 'rgba(5,3,2,0.55)';
      g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = rnd() * TAU;
        const len = wCss * (0.2 + rnd() * 0.2);
        g.lineWidth = 1.4 + rnd();
        g.beginPath();
        g.moveTo(0, 0);
        let px = 0;
        let py = 0;
        for (let k = 0; k < 3; k++) {
          px += Math.cos(a + (rnd() - 0.5) * 0.9) * len * 0.4;
          py += Math.sin(a + (rnd() - 0.5) * 0.9) * len * 0.3;
          g.lineTo(px, py);
        }
        g.stroke();
      }
      g.strokeStyle = hexA(P.accent, 0.10);
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(wCss * 0.16, -hCss * 0.1);
      g.stroke();
    } else if (type === 'charSlab') {
      for (let i = 0; i < 3; i++) {
        const w = wCss * (0.22 + rnd() * 0.16);
        const h = hCss * (0.2 + rnd() * 0.16);
        g.save();
        g.translate((rnd() - 0.5) * wCss * 0.6, (rnd() - 0.5) * hCss * 0.5);
        g.rotate((rnd() - 0.5) * 0.8);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(-w / 2 + 1.5, -h / 2 + 2, w, h);
        g.fillStyle = hexA(pick(P.stones), 0.9);
        g.fillRect(-w / 2, -h / 2, w, h);
        g.strokeStyle = 'rgba(0,0,0,0.45)';
        g.lineWidth = 1.2;
        g.strokeRect(-w / 2, -h / 2, w, h);
        g.restore();
      }
    } else if (type === 'sootPatch') {
      for (let i = 0; i < 3; i++) {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, wCss * 0.4);
        gr.addColorStop(0, 'rgba(0,0,0,0.22)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse((i - 1) * wCss * 0.14, (rnd() - 0.5) * hCss * 0.3, wCss * 0.34, hCss * 0.3, 0, 0, TAU);
        g.fill();
      }
    } else if (type === 'grassTuftDry') {
      g.strokeStyle = hexA(P.litter[1] || P.grass, 0.30);
      g.lineWidth = 1.1;
      for (let i = 0; i < 11; i++) {
        const a = -Math.PI * 0.5 + (rnd() - 0.5) * 2.6;
        const len = 8 + rnd() * 16;
        g.beginPath();
        g.moveTo(0, hCss * 0.34);
        g.quadraticCurveTo(Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len * 0.9);
        g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.ellipse(0, hCss * 0.34, 7, 2.4, 0, 0, TAU);
      g.fill();
    } else if (type === 'mudClod') {
      for (let i = 0; i < 4; i++) {
        const n = 5;
        const rr = 3 + rnd() * 6;
        g.fillStyle = i === 0 ? 'rgba(0,0,0,0.28)' : hexA(pick(P.stones), 0.85);
        g.save();
        g.translate((rnd() - 0.5) * wCss * 0.7 + (i === 0 ? 1.5 : 0), (rnd() - 0.5) * hCss * 0.6 + (i === 0 ? 2 : 0));
        g.beginPath();
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU;
          const px = Math.cos(a) * rr * (0.7 + rnd() * 0.4);
          const py = Math.sin(a) * rr * (0.45 + rnd() * 0.3);
          if (!k) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.restore();
      }
    } else if (type === 'hoofPrint') {
      for (let i = 0; i < 2; i++) {
        g.fillStyle = 'rgba(10,7,3,0.45)';
        g.beginPath();
        g.ellipse((i - 0.5) * 11, (i % 2) * 1.5, 4.4, 5.8, i ? -0.12 : 0.12, 0, TAU);
        g.fill();
      }
      g.strokeStyle = 'rgba(214,194,142,0.07)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.ellipse(-5.5, 0, 4.4, 5.8, 0.12, 0, TAU);
      g.stroke();
    } else if (type === 'strawPile') {
      g.lineWidth = 1;
      for (let i = 0; i < 12; i++) {
        g.strokeStyle = `rgba(200,172,108,${0.10 + rnd() * 0.12})`;
        const a = rnd() * TAU;
        const len = 6 + rnd() * 16;
        const ox = (rnd() - 0.5) * wCss * 0.7;
        const oy = (rnd() - 0.5) * hCss * 0.5;
        g.beginPath();
        g.moveTo(ox, oy);
        g.lineTo(ox + Math.cos(a) * len, oy + Math.sin(a) * len);
        g.stroke();
      }
    } else if (type === 'bloodStain') {
      g.fillStyle = hexA(P.blood, 0.20);
      g.beginPath();
      g.ellipse(0, 0, wCss * 0.32, hCss * 0.3, 0.4, 0, TAU);
      g.fill();
      g.fillStyle = hexA(P.blood, 0.26);
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        g.arc((rnd() - 0.5) * wCss * 0.8, (rnd() - 0.5) * hCss * 0.7, 1 + rnd() * 2.2, 0, TAU);
        g.fill();
      }
    }
    const sprite = { c, w: wCss, h: hCss };
    this.propCache.set(key, sprite);
    return sprite;
  }

  // 저주파 얼룩용 소프트 스프라이트(매 프레임 그라디언트 생성을 피한다)
  macroBlob(color) {
    const key = 'macro:' + color;
    if (this.macroCache.has(key)) return this.macroCache.get(key);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, S / 2);
    gr.addColorStop(0, hexA(color, 0.85));
    gr.addColorStop(0.45, hexA(color, 0.45));
    gr.addColorStop(1, hexA(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    this.macroCache.set(key, c);
    return c;
  }

  // ---------- 스테이지 지형 (바이옴별 · 결정론적 그리드 해시 · 시야 안쪽만) ----------
  //  ① 대형 저주파 얼룩 + 구조물 그늘 — 1024 타일이 반복돼도 같은 무늬가 이어져 보이지 않게
  //     서로 다른 주기(CELL 840~900 ≠ 1024)로 겹친다.
  drawGroundMacro(ctx, game, view) {
    const b = this.biome || biomeFor('forest');
    const M = b.macro;
    const CELL = M.cell;
    const blob = this.macroBlob(M.tint);
    const lightBlob = M.light ? this.macroBlob(M.light) : null;
    const cx0 = Math.floor((view.x - 400) / CELL);
    const cx1 = Math.floor((view.x + view.w + 400) / CELL);
    const cy0 = Math.floor((view.y - 400) / CELL);
    const cy1 = Math.floor((view.y + view.h + 400) / CELL);
    ctx.save();
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const r = hash2(cx, cy, M.seed);
        const x = cx * CELL + (0.1 + 0.8 * hash2(cx, cy, M.seed + 3)) * CELL;
        const y = cy * CELL + (0.1 + 0.8 * hash2(cx, cy, M.seed + 5)) * CELL;
        const size = M.size * (0.7 + 0.6 * hash2(cx, cy, M.seed + 7));
        if (lightBlob && r > 0.62) {
          // 밝은 흙/이끼 얼룩 — 어두운 얼룩만 있으면 큰 덩어리만 보인다
          ctx.globalAlpha = M.alpha * 0.55 * (0.4 + 0.8 * (1 - r));
          ctx.drawImage(lightBlob, x - size * 0.42, y - size * 0.32, size * 0.84, size * 0.6);
        } else {
          ctx.globalAlpha = M.alpha * (0.5 + 0.7 * r);
          ctx.drawImage(blob, x - size / 2, y - size * 0.38, size, size * 0.72);
        }
        ctx.globalAlpha = 1;
        // 구조물 그늘 — 숲은 나뭇가지 그늘, 지옥은 고딕 아치 리브, 목초지는 밭고랑
        if (M.rib === 1 && r > 0.52) {
          const sc = 0.7 + hash2(cx, cy, M.seed + 11) * 0.6;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((hash2(cx, cy, M.seed + 13) - 0.5) * 0.3);
          ctx.scale(sc, sc);
          ctx.strokeStyle = 'rgba(0,0,0,0.16)';
          ctx.lineWidth = 26;
          ctx.beginPath();
          ctx.moveTo(-150, 150);
          ctx.quadraticCurveTo(-150, -60, 0, -210);
          ctx.quadraticCurveTo(150, -60, 150, 150);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(0,0,0,0.10)';
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.moveTo(0, 160);
          ctx.lineTo(0, -150);
          ctx.stroke();
          ctx.restore();
        } else if (M.rib === 2 && r > 0.42) {
          // 밭고랑 — 칸마다 방향이 조금씩 달라 같은 무늬가 반복되지 않는다
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(0.42 + (hash2(cx, cy, M.seed + 23) - 0.5) * 0.5);
          ctx.strokeStyle = 'rgba(0,0,0,0.10)';
          ctx.lineWidth = 10;
          for (let i = -2; i <= 2; i++) {
            ctx.beginPath();
            ctx.moveTo(-260, i * 78);
            ctx.quadraticCurveTo(0, i * 78 + 10, 260, i * 78 - 6);
            ctx.stroke();
          }
          ctx.restore();
        } else if (M.rib === 0 && r > 0.62) {
          // 나뭇가지 그늘 — 길게 누운 어두운 띠
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((hash2(cx, cy, M.seed + 17) - 0.5) * 1.4);
          ctx.fillStyle = 'rgba(0,0,0,0.10)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 210, 34, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        // 지옥 — 아주 옅게 도는 룬 원(마법진이 바닥 무늬처럼 남는다)
        if (b.id === 'hell' && r > 0.82) {
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1, 0.5);
          ctx.rotate(this.t * 0.18 + r * 9);
          ctx.globalAlpha = 0.10;
          ctx.strokeStyle = '#ff6a2a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 92, 0, TAU);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 62, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  //  ② 납작한 바닥 디테일 — 충돌 없음. 대비·알파를 낮춰 '지나갈 수 있는 바닥'으로 읽힌다.
  drawFlatDetails(ctx, game, view) {
    const b = this.biome || biomeFor('forest');
    const list = b.details;
    if (!list || !list.length) return;
    const CELL = 300;
    const seed = b.macro.seed + 7;
    const px = WORLD.w / 2;
    const py = WORLD.h / 2;
    const cx0 = Math.floor((view.x - 100) / CELL);
    const cx1 = Math.floor((view.x + view.w + 100) / CELL);
    const cy0 = Math.floor((view.y - 100) / CELL);
    const cy1 = Math.floor((view.y + view.h + 100) / CELL);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (hash2(cx, cy, seed) > 0.7) continue;
        // QUALITY — 낮음은 납작 디테일을 절반만 깔아 바닥 래스터를 줄인다(해시로 골라 결정적)
        if (this.q.groundDetails < 1 && hash2(cx, cy, seed + 41) > this.q.groundDetails) continue;
        const x = cx * CELL + (0.1 + 0.8 * hash2(cx, cy, seed + 5)) * CELL;
        const y = cy * CELL + (0.1 + 0.8 * hash2(cx, cy, seed + 9)) * CELL;
        if ((x - px) * (x - px) + (y - py) * (y - py) < 150 * 150) continue;
        let t = hash2(cx, cy, seed + 3);
        let chosen = list[list.length - 1];
        let acc = 0;
        for (const d of list) {
          acc += d.weight;
          if (t <= acc) {
            chosen = d;
            break;
          }
        }
        const spr = this.flatSprite(chosen.type);
        const sc = 0.78 + hash2(cx, cy, seed + 13) * 0.5;
        const rot = (hash2(cx, cy, seed + 17) - 0.5) * 0.6;
        ctx.save();
        ctx.globalAlpha = chosen.alpha;
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.drawImage(spr.c, (-spr.w * sc) / 2, (-spr.h * sc) / 2, spr.w * sc, spr.h * sc);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  //  ③ 세워 두는 소품 — 아주 드물고 알파가 낮아 배경으로 물러난다(blocks:false = 통과 가능).
  drawStageProps(ctx, game, view) {
    const b = this.biome || biomeFor('forest');
    const list = b.props;
    if (!list || !list.length) return;
    const CELL = 520;
    const seed = b.macro.seed + 131;
    const px = WORLD.w / 2;
    const py = WORLD.h / 2;
    const cx0 = Math.floor((view.x - 220) / CELL);
    const cx1 = Math.floor((view.x + view.w + 220) / CELL);
    const cy0 = Math.floor((view.y - 260) / CELL);
    const cy1 = Math.floor((view.y + view.h + 220) / CELL);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (hash2(cx, cy, seed) > b.propDensity) continue;
        const x = cx * CELL + (0.1 + 0.8 * hash2(cx, cy, seed + 5)) * CELL;
        const y = cy * CELL + (0.1 + 0.8 * hash2(cx, cy, seed + 9)) * CELL;
        if ((x - px) * (x - px) + (y - py) * (y - py) < 240 * 240) continue;
        let t = hash2(cx, cy, seed + 3);
        let chosen = list[list.length - 1];
        let acc = 0;
        for (const d of list) {
          acc += d.weight;
          if (t <= acc) {
            chosen = d;
            break;
          }
        }
        const spr = this.propSprite(chosen.type);
        const sc = (chosen.scale || 0.8) * (0.85 + hash2(cx, cy, seed + 13) * 0.3);
        const flip = hash2(cx, cy, seed + 17) < 0.5 ? -1 : 1;
        // 발밑 그림자 — 납작하게 붙여 '바닥에 놓인 배경'임을 알린다
        ctx.save();
        ctx.globalAlpha = chosen.alpha * 0.6;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.ellipse(x, y, 26 * sc, 8 * sc, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = chosen.alpha;
        ctx.translate(x, y);
        if (chosen.type === 'deadtree' || chosen.type === 'scarecrow') {
          ctx.rotate(Math.sin(this.t * 0.7 + t * 14) * 0.012);
        }
        ctx.scale(flip * sc, sc);
        ctx.drawImage(spr.c, -spr.w / 2, -spr.h, spr.w, spr.h);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
  // ---------- 스테이지 지형 소품 (결정론적 그리드 해시 · 시야 안쪽만) ----------
  propSprite(type) {
    if (this.propCache.has(type)) return this.propCache.get(type);
    const SIZES = {
      gravestone: [64, 84],
      deadtree: [170, 200],
      slab: [132, 78],
      tuft: [40, 28],
      fence: [170, 64],
      hay: [86, 60],
      obsidian: [74, 64],
      scarecrow: [96, 152],
    };
    const [wCss, hCss] = SIZES[type] || [60, 60];
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(hCss * this.dpr));
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    g.translate(wCss / 2, hCss);
    if (type === 'gravestone') {
      const w = 44;
      const h = 62;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.beginPath();
      g.ellipse(0, 1, 26, 8, 0, 0, TAU);
      g.fill();
      const gr = g.createLinearGradient(-w / 2, -h, w / 2, 0);
      gr.addColorStop(0, '#3e4539');
      gr.addColorStop(0.45, '#2a3027');
      gr.addColorStop(1, '#171b15');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-w / 2, 0);
      g.lineTo(-w / 2, -h + 12);
      g.quadraticCurveTo(-w / 2, -h, -w / 2 + 14, -h);
      g.quadraticCurveTo(w / 2, -h, w / 2, -h + 12);
      g.lineTo(w / 2, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(178,188,164,0.11)';
      g.lineWidth = 1.4;
      g.stroke();
      // 십자 음각
      g.strokeStyle = 'rgba(12,14,11,0.75)';
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(0, -h + 12);
      g.lineTo(0, -18);
      g.moveTo(-9, -h + 25);
      g.lineTo(9, -h + 25);
      g.stroke();
      // 균열 + 이끼
      g.strokeStyle = 'rgba(8,10,8,0.6)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-12, -40);
      g.lineTo(-4, -30);
      g.lineTo(-8, -16);
      g.stroke();
      g.fillStyle = 'rgba(70,104,54,0.26)';
      g.beginPath();
      g.ellipse(-14, -6, 11, 5, 0.3, 0, TAU);
      g.fill();
      g.beginPath();
      g.ellipse(12, -30, 7, 3.4, -0.5, 0, TAU);
      g.fill();
    } else if (type === 'deadtree') {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(0, 2, 34, 9, 0, 0, TAU);
      g.fill();
      const trunk = g.createLinearGradient(-16, -160, 16, 0);
      trunk.addColorStop(0, '#2c231b');
      trunk.addColorStop(0.5, '#1a1511');
      trunk.addColorStop(1, '#0d0a08');
      g.fillStyle = trunk;
      g.beginPath();
      g.moveTo(-13, 0);
      g.quadraticCurveTo(-10, -70, -7, -120);
      g.lineTo(-3, -152);
      g.lineTo(3, -150);
      g.quadraticCurveTo(6, -90, 12, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = '#181310';
      g.lineCap = 'round';
      const branch = (x, y, a, len, wdt, depth) => {
        const x2 = x + Math.cos(a) * len;
        const y2 = y + Math.sin(a) * len;
        g.lineWidth = wdt;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo((x + x2) / 2 + Math.sin(a) * 6, (y + y2) / 2, x2, y2);
        g.stroke();
        if (depth > 0) {
          branch(x2, y2, a - 0.5, len * 0.62, wdt * 0.62, depth - 1);
          branch(x2, y2, a + 0.42, len * 0.55, wdt * 0.58, depth - 1);
        }
      };
      branch(-2, -120, -2.1, 44, 7, 2);
      branch(2, -138, -1.15, 40, 6, 2);
      branch(-4, -96, -2.7, 34, 5, 1);
      g.strokeStyle = 'rgba(150,160,120,0.10)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-6, -34);
      g.quadraticCurveTo(-8, -96, -3, -146);
      g.stroke();
    } else if (type === 'slab') {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.ellipse(0, -6, 58, 26, 0, 0, TAU);
      g.fill();
      const gr = g.createLinearGradient(0, -40, 0, 6);
      gr.addColorStop(0, 'rgba(52,58,44,0.95)');
      gr.addColorStop(1, 'rgba(18,21,16,0.95)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(0, -20, 54, 24, 0.1, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = -1 + i * 0.6;
        g.beginPath();
        g.moveTo(Math.cos(a) * 10, -20 + Math.sin(a) * 5);
        g.lineTo(Math.cos(a) * 26, -20 + Math.sin(a) * 13);
        g.lineTo(Math.cos(a + 0.3) * 44, -20 + Math.sin(a + 0.3) * 20);
        g.stroke();
      }
      g.strokeStyle = 'rgba(200,210,180,0.12)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(-4, -24, 44, 16, 0.1, 0, TAU);
      g.stroke();
    } else if (type === 'tuft') {
      g.strokeStyle = 'rgba(86,110,60,0.55)';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.22;
        g.beginPath();
        g.moveTo((i - 3) * 3, 0);
        g.quadraticCurveTo((i - 3) * 4, -8, (i - 3) * 4 + Math.cos(a) * 6, -14 - (i % 3) * 5);
        g.stroke();
      }
    } else if (type === 'fence') {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.beginPath();
      g.ellipse(0, 0, 76, 9, 0, 0, TAU);
      g.fill();
      const wood = g.createLinearGradient(0, -50, 0, 0);
      wood.addColorStop(0, '#4d361f');
      wood.addColorStop(0.6, '#332316');
      wood.addColorStop(1, '#1d130c');
      g.fillStyle = wood;
      for (const px of [-66, -22, 22, 66]) {
        g.fillRect(px - 5, -52, 10, 52);
        g.fillStyle = 'rgba(255,220,170,0.12)';
        g.fillRect(px - 5, -52, 3, 52);
        g.fillStyle = wood;
      }
      g.fillRect(-78, -42, 156, 8);
      g.fillRect(-78, -20, 156, 8);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 1;
      g.strokeRect(-78, -42, 156, 8);
      g.strokeRect(-78, -20, 156, 8);
    } else if (type === 'hay') {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.beginPath();
      g.ellipse(0, 0, 40, 8, 0, 0, TAU);
      g.fill();
      const hay = g.createLinearGradient(-38, -50, 38, 0);
      hay.addColorStop(0, '#8a6f38');
      hay.addColorStop(0.5, '#6b5628');
      hay.addColorStop(1, '#3d2e16');
      g.fillStyle = hay;
      g.beginPath();
      g.roundRect(-38, -50, 76, 50, 8);
      g.fill();
      g.strokeStyle = 'rgba(60,44,16,0.55)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.roundRect(-38, -50, 76, 50, 8);
      g.stroke();
      g.strokeStyle = 'rgba(232,204,142,0.20)';
      g.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(-34 + i * 12, -48);
        g.lineTo(-30 + i * 12, -2);
        g.stroke();
      }
      g.strokeStyle = 'rgba(50,36,14,0.7)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-36, -34);
      g.lineTo(36, -34);
      g.moveTo(-36, -16);
      g.lineTo(36, -16);
      g.stroke();
    } else if (type === 'obsidian') {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(0, 0, 34, 8, 0, 0, TAU);
      g.fill();
      const shard = (x, h, w2) => {
        const gr = g.createLinearGradient(x - w2, -h, x + w2, 0);
        gr.addColorStop(0, '#2a1a1a');
        gr.addColorStop(0.6, '#150d0d');
        gr.addColorStop(1, '#080505');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x - w2, 0);
        g.lineTo(x - w2 * 0.3, -h);
        g.lineTo(x + w2 * 0.5, -h * 0.55);
        g.lineTo(x + w2, 0);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(255,110,60,0.35)';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x - w2 * 0.3, -h);
        g.lineTo(x + w2 * 0.5, -h * 0.55);
        g.stroke();
      };
      shard(-14, 44, 11);
      shard(10, 60, 13);
      shard(26, 30, 8);
    } else if (type === 'scarecrow') {
      // 목초지의 허수아비 — 삭은 장대와 너덜너덜한 천. 아주 어둡고 채도가 없어 배경으로 물러난다.
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(0, 1, 26, 7, 0, 0, TAU);
      g.fill();
      const wood = g.createLinearGradient(-8, -140, 8, 0);
      wood.addColorStop(0, '#3a2c1b');
      wood.addColorStop(0.6, '#241a10');
      wood.addColorStop(1, '#120c07');
      g.fillStyle = wood;
      g.fillRect(-3.5, -128, 7, 128);
      g.fillRect(-40, -108, 80, 6);
      // 너덜너덜한 조끼
      g.fillStyle = 'rgba(38,32,24,0.95)';
      g.beginPath();
      g.moveTo(-26, -106);
      g.lineTo(24, -106);
      g.lineTo(19, -62);
      g.lineTo(9, -70);
      g.lineTo(4, -56);
      g.lineTo(-6, -68);
      g.lineTo(-14, -54);
      g.lineTo(-21, -64);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 1;
      g.stroke();
      // 머리(자루)와 낡은 모자
      g.fillStyle = '#2c2519';
      g.beginPath();
      g.ellipse(0, -126, 13, 15, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#1a150e';
      g.beginPath();
      g.moveTo(-20, -136);
      g.lineTo(0, -152);
      g.lineTo(20, -136);
      g.lineTo(-20, -136);
      g.closePath();
      g.fill();
      g.fillRect(-13, -140, 26, 4);
      g.strokeStyle = 'rgba(190,170,120,0.10)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, -126, 13, -2.6, -1.2);
      g.stroke();
    }
    const sprite = { c, w: wCss, h: hCss };
    this.propCache.set(type, sprite);
    return sprite;
  }

  mistBlob(color) {
    const key = 'mist:' + color;
    if (this.propCache.has(key)) return this.propCache.get(key);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
    gr.addColorStop(0, hexA(color, 0.5));
    gr.addColorStop(0.45, hexA(color, 0.22));
    gr.addColorStop(1, hexA(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    this.propCache.set(key, c);
    return c;
  }

  drawStageGround(ctx, game, view) {
    if (this.groundFxVisible) {
      if (this.recordLayers && this.layerLog) this.layerLog.push('groundMacro');
      this.drawGroundMacro(ctx, game, view);
      if (this.recordLayers && this.layerLog) this.layerLog.push('flatDetail');
      this.drawFlatDetails(ctx, game, view);
    }
    if (this.decorVisible) {
      if (this.recordLayers && this.layerLog) this.layerLog.push('stageProps');
      this.drawStageProps(ctx, game, view);
    }
  }

  // 스테이지 안개·열기 — 바이옴마다 색·농도·흐름이 다르다(숲은 제한적 옅은 안개)
  drawStageMist(ctx, game, view) {
    const b = this.biome || biomeFor('forest');
    const m = b.mist;
    ctx.save();
    // 아래쪽 낮은 띠 — 지면에 깔린 안개/열기/먼지
    if (m.bottom > 0) {
      const top = view.y + view.h * 0.42;
      const g = ctx.createLinearGradient(0, top, 0, view.y + view.h);
      g.addColorStop(0, hexA(m.color, 0));
      g.addColorStop(0.72, hexA(m.color, m.bottom * 0.7));
      g.addColorStop(1, hexA(m.color, m.bottom * (0.9 + Math.sin(this.t * 0.6) * 0.12)));
      ctx.fillStyle = g;
      ctx.fillRect(view.x, top, view.w, view.h * 0.58);
    }
    // 흐르는 안개 덩어리 — 개수·알파는 바이옴별(숲 2겹·옅게, 지옥 1겹, 목초지 1겹)
    if (m.bands > 0 && m.density > 0) {
      const blob = this.mistBlob(m.color);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < m.bands; i++) {
        const drift = ((this.t * m.drift * (1 + i * 0.6) + i * 900) % (view.w + 960)) - 480;
        const x = view.x + drift;
        const y = view.y + view.h * (0.3 + i * 0.26) + Math.sin(this.t * 0.4 + i * 2) * 24;
        const size = view.w * (0.8 + i * 0.22);
        ctx.globalAlpha = m.density * (0.5 - i * 0.12);
        ctx.drawImage(blob, x - size / 2, y - size * 0.3, size, size * 0.62);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // 배경 색 보정 — 바닥·장식·안개까지만 적용한다(적/보석/투사체/위험 범위는 위에서 원색 유지).
  //   스테이지의 '공기'를 한 번에 통일하고, 비네트로 시야 가장자리를 눌러 중앙을 살린다.
  drawBackgroundGrade(ctx, game, view) {
    const b = this.biome || biomeFor('forest');
    const gr = b.grade;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = gr.alpha;
    ctx.fillStyle = gr.color;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    ctx.restore();
    if (this.vignette) {
      ctx.save();
      ctx.globalAlpha = gr.vignette;
      ctx.drawImage(this.vignette, view.x, view.y, view.w, view.h);
      ctx.restore();
    }
    // 좌상단 한 방향의 주광 — 배경에만 아주 옅게
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createLinearGradient(view.x, view.y, view.x + view.w * 0.8, view.y + view.h * 0.8);
    lg.addColorStop(0, hexA(b.palette.light, 0.045));
    lg.addColorStop(0.4, hexA(b.palette.light, 0.012));
    lg.addColorStop(1, hexA(b.palette.light, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    ctx.restore();
  }
  // ---------- 메인 ----------
  draw(game, dt) {
    this.t += dt;
    // v2.8.6 — 검증 모드에서만 피해 도형의 기하를 기록한다(일반 실행에서는 null → 비용 0)
    this.geomOut = this.recordGeom ? [] : null;
    // PHASE J — 그리기 진단(검증·성능 리포트용). recordDraw 를 켤 때만 계수한다.
    if (this.recordDraw) {
      this.drawAudit = { particlesTotal: 0, particlesDrawn: 0, effectsTotal: 0, effectsDrawn: 0, textsTotal: 0, textsDrawn: 0, gems: 0, projectiles: 0, shadowBlur: 0, shadowBlurUsed: 0 };
    } else this.drawAudit = null;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#070504';
    ctx.fillRect(0, 0, this.w, this.h);
    if (!game.player || !game.stage) {
      this.drawMenuAmbient(dt);
      return;
    }
    this.setStage(game.stage);
    const zoom = game.zoom || 1;
    const shakeX = (Math.random() - 0.5) * game.cam.shake;
    const shakeY = (Math.random() - 0.5) * game.cam.shake;
    const cx = game.cam.x + shakeX;
    const cy = game.cam.y + shakeY;
    const viewW = game.viewW || this.w / zoom;
    const viewH = game.viewH || this.h / zoom;
    const view = { x: cx, y: cy, w: viewW, h: viewH };

    ctx.save();
    // 카메라 줌 — 월드 좌표를 zoom 배율로 그린다(기본 0.5 = 시야 2배)
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);

    // 바닥 (패턴은 스테이지마다 한 번만 만들어 매 프레임 재생성을 피한다)
    if (this.recordLayers) this.layerLog = [];
    const layer = (n) => {
      if (this.recordLayers && this.layerLog) this.layerLog.push(n);
    };
    layer('floor');
    if (!this.floorPattern) this.floorPattern = ctx.createPattern(this.floor, 'repeat');
    ctx.fillStyle = this.floorPattern;
    ctx.fillRect(cx - 2, cy - 2, viewW + 4, viewH + 4);

    // PHASE G — 배경(장식) 레이어는 전부 gameplay(위험 범위·보석·투사체·캐릭터)보다 먼저 그린다.
    this.drawStageGround(ctx, game, view); // groundMacro · flatDetail · stageProps
    if (this.q.lightPools) this.drawWorldDecor(ctx, game, view); // lightPools
    layer('mist');
    if (this.q.mist) this.drawStageMist(ctx, game, view);
    layer('backgroundGrade');
    if (this.q.grade) this.drawBackgroundGrade(ctx, game, view);
    layer('ambient');
    if (this.q.ambient > 0) this.drawAmbient(ctx, game, view, dt);
    layer('hazards');
    this.drawDust(ctx, game, view);
    this.drawHazards(ctx, game, view);
    layer('telegraphs');
    this.drawTelegraphs(ctx, game, view);
    layer('bossTell');
    this.drawBossTell(ctx, game);
    layer('pickups');
    this.drawPickups(ctx, game, view);
    layer('projectiles');
    this.drawProjectiles(ctx, game, view);
    layer('enemyBullets');
    this.drawEnemyBullets(ctx, game, view);
    layer('skillOrbits');
    this.drawSkillOrbits(ctx, game);
    layer('characters');
    this.drawCharacters(ctx, game, view);
    layer('particles');
    this.drawParticles(ctx, game, view);
    layer('effects');
    this.drawEffects(ctx, game, view);
    layer('bossRings');
    this.drawBossRings(ctx, game);
    layer('texts');
    this.drawTexts(ctx, game);
    // v2.8.6 PHASE E 가독성 — 플레이어만 한 번 더 위에 그린다.
    //   폭발·장판·피해 숫자가 겹쳐도 '내 캐릭터'는 항상 보이게(생존 게임에서 가장 중요한 정보).
    layer('playerOverlay');
    if (game.player) this.drawPlayerOverlay(ctx, game);
    layer('bounds');
    this.drawBounds(ctx, game, view);
    ctx.restore();

    this.drawScreenFx(ctx, game);
    this.drawBossAlert(ctx, game);
    this.drawBanner(ctx, game, dt);
    if (this.q.markers) this.drawOffscreenMarkers(ctx, game);
    this.lastGeom = this.geomOut || [];
    if (this.recordDraw) this.lastDrawAudit = this.drawAudit;
  }

  newAmbientParticle(kind, view, b) {
    const x = view.x + Math.random() * view.w;
    const y = view.y + Math.random() * view.h;
    const base = { kind, x, y, rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 2.4 };
    if (kind === 'leaf') {
      const cols = ['122,96,48', '96,84,44', '108,72,38', '78,88,44'];
      return { ...base, r: 1.5 + Math.random() * 1.8, vx: (Math.random() - 0.5) * 20, vy: 9 + Math.random() * 15, a: 0.16 + Math.random() * 0.2, col: cols[Math.floor(Math.random() * cols.length)] };
    }
    if (kind === 'ember') return { ...base, r: 0.7 + Math.random() * 1.3, vx: (Math.random() - 0.5) * 12, vy: -20 - Math.random() * 30, a: 0.25 + Math.random() * 0.3, col: Math.random() < 0.7 ? '255,150,62' : '255,196,120' };
    if (kind === 'ash') return { ...base, r: 0.9 + Math.random() * 1.4, vx: (Math.random() - 0.5) * 14, vy: 7 + Math.random() * 12, a: 0.08 + Math.random() * 0.14, col: '196,190,182' };
    if (kind === 'dust') return { ...base, r: 0.7 + Math.random() * 1.4, vx: (Math.random() - 0.5) * 14, vy: -2 - Math.random() * 7, a: 0.07 + Math.random() * 0.12, col: '214,196,154' };
    if (kind === 'chaff') return { ...base, r: 1.4 + Math.random() * 1.4, vx: (Math.random() - 0.5) * 22, vy: 10 + Math.random() * 14, a: 0.12 + Math.random() * 0.16, col: '186,158,96' };
    // spore(숲)
    return { ...base, r: 0.7 + Math.random() * 1.6, vx: (Math.random() - 0.5) * 11, vy: -5 - Math.random() * 13, a: 0.10 + Math.random() * 0.2, col: Math.random() < 0.5 ? '160,202,146' : '200,216,176' };
  }

  drawAmbient(ctx, game, view, dt) {
    const b = this.biome || biomeFor('forest');
    const spec = b.ambient || {};
    const kinds = [];
    for (const k of Object.keys(spec)) for (let i = 0; i < spec[k]; i++) kinds.push(k);
    if (!kinds.length) {
      this.ambient.length = 0;
      return;
    }
    const ratio = Math.max(0.8, Math.min(1.4, (view.w * view.h) / Math.max(1, this.w * this.h)));
    const target = clamp(Math.round(kinds.length * ratio), 8, 46);
    while (this.ambient.length < target) this.ambient.push(this.newAmbientParticle(kinds[Math.floor(Math.random() * kinds.length)], view, b));
    if (this.ambient.length > target + 8) this.ambient.length = target + 8;
    const pad = 24;
    ctx.save();
    // QUALITY — 그리는 비율만 줄인다(위치 갱신·재활용은 전부 그대로 → 난수 소비 순서 불변)
    const stride = strideFor(this.q.ambient);
    // ① 보통 합성 — 낙엽·재·겨(어두운 부스러기)
    for (let i = 0; i < this.ambient.length; i++) {
      const p = this.ambient[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      if (p.kind === 'leaf' || p.kind === 'chaff') p.x += Math.sin(this.t * 1.3 + p.rot) * 8 * dt;
      if (p.x < view.x - pad || p.x > view.x + view.w + pad || p.y > view.y + view.h + pad || p.y < view.y - pad) {
        const fresh = this.newAmbientParticle(p.kind, view, b);
        Object.assign(p, fresh);
        if (p.vy < 0) p.y = view.y + view.h + 10;
        else p.y = view.y - 10;
      }
      if (stride > 1 && i % stride) continue;
      if (p.kind === 'leaf' || p.kind === 'chaff') {
        ctx.fillStyle = `rgba(${p.col},${p.a})`;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.9, p.r * 0.75, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'ash') {
        ctx.fillStyle = `rgba(${p.col},${p.a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
    }
    // ② 불빛 합성 — 포자·불씨·먼지
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.ambient.length; i++) {
      const p = this.ambient[i];
      if (p.kind === 'leaf' || p.kind === 'chaff' || p.kind === 'ash') continue;
      if (stride > 1 && i % stride) continue;
      const fade = p.kind === 'ember' ? 1 : 0.85;
      ctx.fillStyle = `rgba(${p.col},${p.a * fade})`;
      if (p.kind === 'ember') {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 2, p.r * 0.8, p.r * 2.2, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
      // 높음 — 불빛을 한 겹 더(넓고 옅은 헤일로). 위치·색은 같은 입자에서 파생(난수 없음)
      if (this.q.ambientMirror && i % 2 === 0) {
        const off = Math.sin(this.t * 0.9 + i) * 2.2;
        ctx.fillStyle = `rgba(${p.col},${p.a * 0.34})`;
        ctx.beginPath();
        ctx.arc(p.x + off, p.y - off, p.r * 2.4, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  inView(view, x, y, pad = 80) {
    return x > view.x - pad && x < view.x + view.w + pad && y > view.y - pad && y < view.y + view.h + pad;
  }

  drawMenuAmbient(dt) {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const g = ctx.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h * 0.42, Math.max(w, h) * 0.75);
    g.addColorStop(0, '#2a120c');
    g.addColorStop(0.35, '#150c09');
    g.addColorStop(1, '#050403');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 불티
    if (this.menuEmbers.length < 60) {
      for (let i = this.menuEmbers.length; i < 60; i++) {
        this.menuEmbers.push({ x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.8, s: 6 + Math.random() * 20, a: Math.random() * 0.5 + 0.2 });
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.menuEmbers) {
      e.y -= e.s * dt;
      e.x += Math.sin(this.t * 0.6 + e.y * 0.01) * 6 * dt;
      if (e.y < -10) {
        e.y = h + 10;
        e.x = Math.random() * w;
      }
      ctx.fillStyle = `rgba(255,${120 + Math.floor(e.a * 90)},60,${e.a})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // 거대한 룬 문
    const pulse = 0.55 + Math.sin(this.t * 1.4) * 0.12;
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    ctx.strokeStyle = `rgba(255,110,50,${pulse})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = '#ff6a2a';
    ctx.shadowBlur = 26;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.28, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + this.t * 0.05;
      const r = Math.min(w, h) * 0.28;
      ctx.moveTo(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32);
      ctx.lineTo(Math.cos(a + 1.05) * r * 0.32, Math.sin(a + 1.05) * r * 0.32);
    }
    ctx.stroke();
    ctx.restore();
    ctx.shadowBlur = 0;
  }
  // 광원 — 바닥에 깔린 빛(타원) + 아주 작은 광원 본체. 높이가 낮아 장애물로 읽히지 않는다.
  drawWorldDecor(ctx, game, view) {
    if (!this.decorVisible) return;
    const b = this.biome || biomeFor('forest');
    for (const d of this.decor) {
      if (!this.inView(view, d.x, d.y, 190)) continue;
      const flick = 0.82 + Math.sin(this.t * 7 + d.seed * 3) * 0.12 + Math.sin(this.t * 13 + d.seed) * 0.08;
      const rad = d.radius * flick;
      const spr = glowSprite(d.color, 256);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = d.alpha * flick;
      // 지면에 깔린 빛(납작한 타원) — 캐릭터를 가리지 않고 '빛'으로만 읽힌다
      ctx.drawImage(spr, d.x - rad, d.y - rad * 0.5, rad * 2, rad * 1.0);
      ctx.restore();

      ctx.save();
      ctx.translate(d.x, d.y);
      if (d.kind === 'brazier') {
        // 작은 화로 — 20×14px. 어두운 철 그릇 + 작은 불꽃
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 2, 12, 4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#241d17';
        ctx.beginPath();
        ctx.moveTo(-9, 1);
        ctx.lineTo(9, 1);
        ctx.lineTo(6, -10);
        ctx.lineTo(-6, -10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(190,160,110,0.30)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        const fh = 9 + Math.sin(this.t * 11 + d.seed) * 3;
        const f1 = ctx.createLinearGradient(0, -10, 0, -10 - fh);
        f1.addColorStop(0, 'rgba(255,228,160,0.85)');
        f1.addColorStop(0.55, 'rgba(255,140,40,0.55)');
        f1.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = f1;
        ctx.beginPath();
        ctx.moveTo(-6, -9);
        ctx.quadraticCurveTo(-2, -14, 0, -10 - fh);
        ctx.quadraticCurveTo(3, -14, 6, -9);
        ctx.closePath();
        ctx.fill();
      } else if (d.kind === 'vent') {
        // 용암 구멍 — 검은 흙더미에서 새어 나오는 빛(본체가 납작하다)
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = 'rgba(10,5,4,0.7)';
        ctx.beginPath();
        ctx.ellipse(0, 1, 15, 5, 0, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.55 + Math.sin(this.t * 1.8 + d.seed) * 0.25;
        ctx.strokeStyle = `rgba(255,120,40,${0.35 + pulse * 0.3})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-11, 1);
        ctx.lineTo(-4, -2);
        ctx.lineTo(2, 1);
        ctx.lineTo(9, -1);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const ph = (this.t * 0.7 + i * 1.7 + d.seed) % 1;
          ctx.fillStyle = `rgba(255,150,60,${0.5 * (1 - ph)})`;
          ctx.beginPath();
          ctx.arc(Math.sin(d.seed + i * 2) * 5, -4 - ph * 26, 1.4, 0, TAU);
          ctx.fill();
        }
      } else {
        // 꺼진 모닥불 — 그을린 장작 + 아주 옅은 불씨
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 2, 13, 4, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#1b140f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-9, -2);
        ctx.lineTo(8, 2);
        ctx.moveTo(-7, 3);
        ctx.lineTo(9, -3);
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        const glow = 0.10 + Math.sin(this.t * 2.4 + d.seed) * 0.05;
        ctx.fillStyle = `rgba(255,140,60,${glow})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 3, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  makeRockSprite(b, stage) {
    const pad = b.r * 1.6;
    const wCss = b.r * 3.2;
    const hCss = b.r * 3.2;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(wCss * this.dpr));
    c.height = Math.max(1, Math.round(hCss * this.dpr));
    const ctx = c.getContext('2d');
    ctx.scale(this.dpr, this.dpr);
    ctx.translate(wCss / 2, hCss / 2 + b.r * 0.35);
    const warm = stage.floor === 'hell';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, b.r * 0.15, b.r * 1.1, b.r * 0.4, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createLinearGradient(-b.r, -b.r * 1.3, b.r * 0.6, b.r);
    g.addColorStop(0, warm ? '#4a2f22' : '#333b2e');
    g.addColorStop(0.4, warm ? '#2c1a14' : '#20261d');
    g.addColorStop(1, '#0b0d0a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-b.r, b.r * 0.35);
    ctx.lineTo(-b.r * 0.72, -b.r * 0.85);
    ctx.lineTo(-b.r * 0.1, -b.r * 1.18);
    ctx.lineTo(b.r * 0.62, -b.r * 0.78);
    ctx.lineTo(b.r, b.r * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = warm ? 'rgba(255,170,110,0.22)' : 'rgba(220,230,200,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-b.r * 0.7, -b.r * 0.8);
    ctx.lineTo(-b.r * 0.1, -b.r * 1.12);
    ctx.lineTo(b.r * 0.55, -b.r * 0.74);
    ctx.stroke();
    if (!warm) {
      ctx.fillStyle = 'rgba(78,120,58,0.35)';
      ctx.beginPath();
      ctx.ellipse(-b.r * 0.25, -b.r * 0.55, b.r * 0.36, b.r * 0.16, -0.4, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,110,50,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-b.r * 0.2, -b.r * 0.5);
      ctx.lineTo(b.r * 0.1, -b.r * 0.1);
      ctx.lineTo(-b.r * 0.05, b.r * 0.3);
      ctx.stroke();
    }
    // 돌 표면 잡티
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + b.r;
      ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * b.r * 0.45, Math.sin(a) * b.r * 0.4 - b.r * 0.45, 2 + (i % 3), 1.4 + (i % 2), a, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-b.r, b.r * 0.35);
    ctx.lineTo(-b.r * 0.72, -b.r * 0.85);
    ctx.lineTo(-b.r * 0.1, -b.r * 1.18);
    ctx.lineTo(b.r * 0.62, -b.r * 0.78);
    ctx.lineTo(b.r, b.r * 0.3);
    ctx.stroke();
    return { c, w: wCss, h: hCss };
  }

  drawHazards(ctx, game, view) {
    // v2.8.6 — 같은 종류의 장판이 겹겹이 쌓이면(유성 낙하 불길 등) 화면이 안개가 된다.
    //   · 불길은 최신 8개만 그리고, 겹친 수만큼 불투명도를 낮춘다(피해는 그대로 전부 적용된다)
    const kindOf = (hz) => hz.kind || 'fire';
    let fireTotal = 0;
    for (const hz of game.hazards) if (kindOf(hz) === 'fire') fireTotal++;
    let fireSeen = 0;
    const fireSkip = Math.max(0, fireTotal - 8);
    const fireFade = 1 / Math.sqrt(Math.max(1, fireTotal / 2));
    for (const hz of game.hazards) {
      const kk = kindOf(hz);
      if (kk === 'fire') {
        fireSeen++;
        if (fireSeen <= fireSkip) continue;
      }
      if (!this.inView(view, hz.x, hz.y, hz.r + 40)) continue;
      const fadeIn = Math.min(1, hz.t / 0.22);
      const fadeOut = Math.min(1, (hz.life - hz.t) / 0.5);
      const k = fadeIn * fadeOut;
      // PHASE E — 초월 장판은 '한 겹 더'(무기별 지면 레이어). 그리는 순서는 장판 뒤.
      const hzArt = hz.evo && hz.src ? WEAPON_ART[hz.src] : null;
      if (hzArt && hzArt.evo.hazard) this.drawEvoHazardUnder(ctx, hz, k, hzArt);
      const kind = hz.kind || (hz.color.startsWith('#7b') ? 'poison' : 'fire');
      const ice = kind === 'ice';
      const poison = kind === 'poison';
      if (kind === 'hydra') {
        // v2.8.3 불씨뱀 — 장판이 아니라 '설치물'로 보이게: 마법진 + 불씨 몸통 + 세 갈래 목
        ctx.save();
        const pop = Math.min(1, hz.t / 0.3);
        const sc = 0.62 + pop * 0.38;
        const sway = Math.sin(hz.t * 3.1) * 0.07;
        // 구조선은 뜨거운 주황 고정(초월은 조금 밝게) — 창백한 색으로 그리면 흰 덩어리처럼 보인다
        const col = hz.evo ? '#ffc069' : '#ff8f42';
        const glow = hz.color || '#ffb066';
        ctx.globalAlpha = Math.max(0, Math.min(1, k));
        // 바닥 그림자 · 소환진
        ctx.fillStyle = 'rgba(10,6,4,0.42)';
        ctx.beginPath();
        ctx.ellipse(hz.x, hz.y + 6, 28 * sc, 12 * sc, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(col, 0.55);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(hz.x, hz.y + 5, 25 * sc, 10 * sc, 0, 0, TAU);
        ctx.stroke();
        // 몸통 — 어두운 실루엣 위에 불씨 테두리(작은 크기에서도 '설치물'로 읽히게)
        const bodyTop = hz.y - 30 * sc;
        ctx.fillStyle = '#2b1207';
        ctx.strokeStyle = hexA(col, 0.95);
        ctx.lineWidth = 2 * sc + 0.6;
        ctx.beginPath();
        ctx.moveTo(hz.x - 12 * sc, hz.y + 4 * sc);
        ctx.quadraticCurveTo(hz.x - 16 * sc, hz.y - 18 * sc, hz.x - 7 * sc, bodyTop + 6 * sc);
        ctx.quadraticCurveTo(hz.x, bodyTop, hz.x + 7 * sc, bodyTop + 6 * sc);
        ctx.quadraticCurveTo(hz.x + 16 * sc, hz.y - 18 * sc, hz.x + 12 * sc, hz.y + 4 * sc);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 몸통 안쪽 불씨 줄무늬
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(col, 0.55);
        ctx.lineWidth = 1.6 * sc;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(hz.x + i * 5 * sc, hz.y + 2 * sc);
          ctx.quadraticCurveTo(hz.x + i * 6 * sc, hz.y - 12 * sc, hz.x + i * 3 * sc, hz.y - 22 * sc);
          ctx.stroke();
        }
        ctx.restore();
        // 목 3개 + 머리 — 어두운 목 위에 불씨 테두리, 머리는 삼각형 실루엣
        const heads = [[-0.85, 22], [-0.28, 27], [0.62, 20]];
        for (let i = 0; i < heads.length; i++) {
          const [ang, len] = heads[i];
          const a = -Math.PI / 2 + ang + sway * (i === 1 ? -0.9 : 0.9);
          const bx = hz.x + (i - 1) * 4.5 * sc;
          const by = hz.y - 26 * sc;
          const hx = bx + Math.cos(a) * len * sc;
          const hy = by + Math.sin(a) * len * sc;
          const cx = bx + Math.cos(a) * len * 0.55 * sc;
          const cy = by + Math.sin(a) * len * 0.55 * sc - 4 * sc;
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#2b1207';
          ctx.lineWidth = 6 * sc;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(cx, cy, hx, hy);
          ctx.stroke();
          ctx.strokeStyle = hexA(col, 0.95);
          ctx.lineWidth = 2.2 * sc;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(cx, cy, hx, hy);
          ctx.stroke();
          // 머리(쐐기형) + 눈
          const ha = a;
          ctx.save();
          ctx.translate(hx, hy);
          ctx.rotate(ha);
          ctx.fillStyle = '#2b1207';
          ctx.strokeStyle = hexA(col, 0.95);
          ctx.lineWidth = 1.6 * sc + 0.4;
          ctx.beginPath();
          ctx.moveTo(7 * sc, 0);
          ctx.lineTo(-5 * sc, -4.4 * sc);
          ctx.lineTo(-3 * sc, 0);
          ctx.lineTo(-5 * sc, 4.4 * sc);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffe6b0';
          ctx.beginPath();
          ctx.arc(1.6 * sc, -1.4 * sc, 1.3 * sc, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        // 피어오르는 불티 + 입김
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) {
          const fy = hz.y - 34 * sc - ((hz.t * 24 + i * 13) % 30);
          const fx = hz.x + Math.sin(hz.t * 2.2 + i * 1.7) * 9 * sc;
          ctx.fillStyle = `rgba(255,190,110,${0.5 * Math.max(0, 1 - ((hz.t * 24 + i * 13) % 30) / 30)})`;
          ctx.beginPath();
          ctx.arc(fx, fy, 1.6 * sc, 0, TAU);
          ctx.fill();
        }
        // 몸통 뒤 은은한 열기(과하지 않게)
        const halo = ctx.createRadialGradient(hz.x, hz.y - 18 * sc, 2, hz.x, hz.y - 18 * sc, 26 * sc);
        halo.addColorStop(0, hexA(glow, 0.22));
        halo.addColorStop(1, 'rgba(120,30,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y - 18 * sc, 26 * sc, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.restore();
        continue;
      }
      if (kind === 'frost') {
        // v2.8.3 파열 잔류 서리 — 각진 얼음 균열판(서리 폭풍의 부드러운 원형 장판과 구분)
        ctx.save();
        ctx.globalAlpha = 0.92 * Math.max(0, k);
        const fg = ctx.createRadialGradient(hz.x, hz.y, hz.r * 0.1, hz.x, hz.y, hz.r);
        fg.addColorStop(0, 'rgba(206,242,255,0.32)');
        fg.addColorStop(0.68, 'rgba(120,190,255,0.2)');
        fg.addColorStop(1, 'rgba(40,110,200,0.02)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
        ctx.fill();
        this.vis('hazard', hz.src || 'frostburst', hz.x, hz.y, hz.r, { kind: hz.kind, side: 'ally' });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.32;
          ctx.beginPath();
          for (let s = 0; s <= 4; s++) {
            const t2 = s / 4;
            const rr = hz.r * (0.16 + t2 * 0.8);
            const jit = Math.sin(i * 3.7 + s * 2.1) * hz.r * 0.07;
            const px = hz.x + Math.cos(a) * rr - Math.sin(a) * jit;
            const py = hz.y + Math.sin(a) * rr * 0.72 + Math.cos(a) * jit * 0.72;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = hexA(hz.color || '#e2f8ff', 0.5 + Math.sin(hz.t * 5 + i) * 0.16);
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + hz.t * 0.5;
          const rr = hz.r * (0.3 + ((i * 0.37) % 0.6));
          ctx.fillStyle = `rgba(226,248,255,${0.55 * Math.max(0, k)})`;
          ctx.beginPath();
          ctx.arc(hz.x + Math.cos(a) * rr, hz.y + Math.sin(a) * rr * 0.72 - 2, 1.8, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      if (kind === 'arrowfield') {
        // 화살비(지속 낙하) — 범위 고리 + 그 안에 실제로 떨어지는 화살(피해 범위 = 이 원)
        ctx.save();
        ctx.globalAlpha = 0.95 * Math.max(0, k);
        const ag = ctx.createRadialGradient(hz.x, hz.y, hz.r * 0.15, hz.x, hz.y, hz.r);
        ag.addColorStop(0, hexA(hz.color || '#b9e0ff', 0.2));
        ag.addColorStop(0.7, hexA(hz.color || '#b9e0ff', 0.12));
        ag.addColorStop(1, hexA(hz.color || '#b9e0ff', 0.02));
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(hz.color || '#b9e0ff', 0.45 + Math.sin(hz.t * 7) * 0.12);
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        this.vis('hazard', hz.src || 'arrowstorm', hz.x, hz.y, hz.r, { kind: hz.kind, side: 'ally' });
        // 떨어지는 화살 — 개수 상한(arrows, 최대 14)으로 이펙트 폭주를 막는다
        const n = Math.min(14, hz.arrows || 8);
        for (let i = 0; i < n; i++) {
          const sa = (i / n) * TAU + i * 1.31;
          const ox = Math.cos(sa) * hz.r * (0.18 + ((i * 0.29 + hz.t * 0.17) % 0.68));
          const oy = Math.sin(sa) * hz.r * 0.72 * (0.18 + ((i * 0.43 + hz.t * 0.21) % 0.68));
          const fall = (hz.t * 1.9 + i * 0.23) % 1;
          const len = 22 + (i % 3) * 7;
          ctx.globalAlpha = 0.9 * Math.max(0, k) * (1 - fall * 0.35);
          ctx.strokeStyle = 'rgba(236,250,255,0.92)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(hz.x + ox + 1.5, hz.y + oy - 76 + fall * 76 - len);
          ctx.lineTo(hz.x + ox, hz.y + oy - 76 + fall * 76);
          ctx.stroke();
          // 화살촉
          ctx.fillStyle = 'rgba(255,250,230,0.9)';
          ctx.beginPath();
          const ty2 = hz.y + oy - 76 + fall * 76;
          ctx.moveTo(hz.x + ox, ty2 + 4);
          ctx.lineTo(hz.x + ox - 2.6, ty2 - 3);
          ctx.lineTo(hz.x + ox + 2.6, ty2 - 3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        continue;
      }
      if (kind === 'crack') {
        // 갈라진 대지(초월) — 땅이 벌어진 어두운 틈과 그 안쪽에서 빛나는 열
        ctx.save();
        ctx.globalAlpha = 0.95 * Math.max(0, k);
        for (let i = 0; i < 3; i++) {
          const a0 = (i / 3) * Math.PI + hz.r * 0.017;
          const len = hz.r * (0.72 + (i % 2) * 0.22);
          const steps = 5;
          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const t2 = s / steps;
            const px = hz.x + Math.cos(a0) * len * (t2 - 0.5) * 2;
            const py = hz.y + Math.sin(a0) * len * (t2 - 0.5) * 1.1 + Math.sin(s * 2.6 + i) * 5;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = 'rgba(24,15,8,0.9)';
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.strokeStyle = hexA(hz.color || '#c9965a', 0.55 + Math.sin(hz.t * 6 + i) * 0.18);
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        ctx.globalAlpha *= 0.5;
        const cg = ctx.createRadialGradient(hz.x, hz.y, 2, hz.x, hz.y, hz.r);
        cg.addColorStop(0, hexA(hz.color || '#c9965a', 0.35));
        cg.addColorStop(1, 'rgba(60,30,10,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
        ctx.fill();
        this.vis('hazard', hz.src, hz.x, hz.y, hz.r, { kind: 'crack', side: 'ally' });
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.globalAlpha = 0.9 * Math.max(0, k);
      const g = ctx.createRadialGradient(hz.x, hz.y, hz.r * 0.1, hz.x, hz.y, hz.r);
      if (ice) {
        g.addColorStop(0, 'rgba(210,244,255,0.28)');
        g.addColorStop(0.6, 'rgba(110,190,255,0.2)');
        g.addColorStop(1, 'rgba(40,90,190,0.06)');
      } else if (poison) {
        g.addColorStop(0, 'rgba(70,170,80,0.5)');
        g.addColorStop(0.65, 'rgba(36,110,48,0.42)');
        g.addColorStop(1, 'rgba(12,40,16,0.12)');
      } else {
        g.addColorStop(0, `rgba(255,140,50,${0.42 * fireFade})`);
        g.addColorStop(0.65, `rgba(180,60,20,${0.34 * fireFade})`);
        g.addColorStop(1, 'rgba(60,20,5,0.06)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = ice ? 'rgba(190,240,255,0.6)' : poison ? 'rgba(150,255,160,0.5)' : 'rgba(255,170,90,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
      ctx.stroke();
      if (ice) {
        // 서리 폭풍 — 바닥에 깔린 얼음판(육각 결정)이 서로 맞물려 보이게(단색 원으로 뜨지 않게)
        ctx.strokeStyle = 'rgba(214,246,255,0.34)';
        ctx.lineWidth = 1.2;
        const cells = [{ x: 0, y: 0, s: 0.3 }];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.3;
          cells.push({ x: Math.cos(a) * hz.r * 0.58, y: Math.sin(a) * hz.r * 0.58, s: 0.2 });
        }
        for (const c of cells) {
          const R2 = hz.r * c.s;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + 0.26;
            const px = hz.x + c.x + Math.cos(a) * R2;
            const py = hz.y + c.y + Math.sin(a) * R2;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      // 적이 까는 장판은 경고 줄무늬 + 어두운 내부 — 플레이어 공격(점선)과 한눈에 갈린다
      if (hz.enemySide) {
        this.drawHazardHatch(ctx, hz.x, hz.y, hz.r, hz.t);
        ctx.strokeStyle = ENEMY_STYLE.rim;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
        ctx.stroke();
        // 플레이어가 실제로 다치는 안쪽 반경(0.8r)을 명시 — 바깥 고리와 다른 점선
        ctx.strokeStyle = hexA(ENEMY_STYLE.rim, 0.45);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * 0.8, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = hexA(ALLY_STYLE.rim, 0.5);
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 7]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r + 3, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      this.vis('hazard', hz.src, hz.x, hz.y, hz.r, { kind: hz.kind || (ice ? 'ice' : poison ? 'poison' : 'fire'), side: hz.enemySide ? 'enemy' : 'ally' });
      // 기포 / 서리 결정
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + hz.t * 1.5;
        const rr = hz.r * (0.25 + ((i * 0.17 + hz.t * 0.3) % 0.65));
        ctx.fillStyle = ice ? 'rgba(230,250,255,0.4)' : poison ? 'rgba(170,255,180,0.35)' : 'rgba(255,190,110,0.3)';
        ctx.beginPath();
        ctx.arc(hz.x + Math.cos(a) * rr, hz.y + Math.sin(a) * rr * 0.86, 2.5 + (i % 3), 0, TAU);
        ctx.fill();
      }
      // 서리 폭풍 — 하늘에서 쏟아지는 얼음 기둥
      if (ice) {
        const n = hz.icicles || 8;
        for (let i = 0; i < n; i++) {
          const seedA = (i / n) * TAU + i * 1.7;
          const ox = Math.cos(seedA) * hz.r * (0.2 + ((i * 0.23 + hz.t * 0.25) % 0.7));
          const oy = Math.sin(seedA) * hz.r * 0.7 * (0.2 + ((i * 0.41 + hz.t * 0.3) % 0.7));
          const fall = (hz.t * 2.6 + i * 0.37) % 1;
          const len = 26 + (i % 4) * 9;
          const yy = -70 + fall * 120;
          ctx.globalAlpha = 0.85 * Math.max(0, k) * (1 - fall * 0.4);
          ctx.strokeStyle = 'rgba(226,250,255,0.9)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(hz.x + ox, hz.y + oy + yy - len);
          ctx.lineTo(hz.x + ox + 3, hz.y + oy + yy);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.9 * Math.max(0, k);
      }
      ctx.restore();
    }
  }

  // 적이 까는 장판/예고의 경고 줄무늬 — 플레이어 공격과 색·질감으로 갈린다
  drawHazardHatch(ctx, x, y, r, t = 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    ctx.strokeStyle = ENEMY_STYLE.hatch;
    ctx.lineWidth = 6;
    const gap = 16;
    const off = (t * 14) % gap;
    for (let i = -r - gap; i < r + gap; i += gap) {
      ctx.beginPath();
      ctx.moveTo(x + i + off, y - r);
      ctx.lineTo(x + i + off + r, y + r);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10,0,4,0.16)';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  drawTelegraphs(ctx, game, view) {
    // 같은 자리에 여러 예고가 겹칠 수 있다(유성 낙하 5발 등). '채우는 원'은 종류별로 몇 개만 칠하고
    // 나머지는 테두리·카운트다운만 그린다 — 반투명 채우기가 겹겹이 쌓여 화면이 안개가 되는 것을 막는다.
    const fillBudget = new Map();
    const FILL_MAX = { meteor: 3, seismic: 3, bossZone: 2, bossSlam: 1, default: 3 };
    for (const tg of game.telegraphs) {
      if (!this.inView(view, tg.x, tg.y, tg.radius + 40)) continue;
      const k = clamp(tg.t / tg.delay, 0, 1);
      const enemySide = tg.bossId !== undefined;
      if (tg.type === 'arrowRain') {
        // 화살비 — 떨어지기 직전의 그림자와 아래로 내리꽂히는 화살.
        // 그리는 반경 = 실제 피해 반경(areaDamage 는 radius*0.8 을 쓴다)으로 맞춘다.
        const rr = tg.radius * 0.8;
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = hexA(tg.color || '#b9e0ff', 0.5);
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(tg.x, tg.y, rr, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.92;
        const y0 = tg.y - (1 - k) * 150;
        ctx.strokeStyle = 'rgba(238,250,255,0.9)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tg.x + 1.5, y0 - 32);
        ctx.lineTo(tg.x, y0);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,250,230,0.95)';
        ctx.beginPath();
        ctx.moveTo(tg.x, y0 + 5);
        ctx.lineTo(tg.x - 3, y0 - 4);
        ctx.lineTo(tg.x + 3, y0 - 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        this.vis('telegraph', tg.src, tg.x, tg.y, rr, { kind: 'arrowRain', side: 'ally' });
        continue;
      }
      const col = tg.col || (tg.type === 'meteor' ? '255,120,50' : tg.type === 'fist' ? '255,240,170' : '120,255,140');
      ctx.save();
      ctx.translate(tg.x, tg.y);
      const key = tg.type || 'default';
      const budget = FILL_MAX[key] === undefined ? FILL_MAX.default : FILL_MAX[key];
      const usedFill = fillBudget.get(key) || 0;
      const canFill = usedFill < budget;
      if (canFill) fillBudget.set(key, usedFill + 1);
      // 바닥 대비를 먼저 깔아 밝은 바닥에서도 경계가 보이게 한다(겹쳐도 새까매지지 않게 얇게)
      ctx.fillStyle = enemySide ? 'rgba(14,0,4,0.14)' : 'rgba(0,0,0,0.1)';
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius, 0, TAU);
      ctx.fill();
      if (enemySide) {
        // 보스 공격 예고 = 경고 줄무늬 + 적색 테두리(플레이어 공격의 점선과 명확히 구분)
        this.drawHazardHatch(ctx, 0, 0, tg.radius, this.t);
      }
      // 채워지는 원 — 남은 시간이 눈에 보이게(겹치는 예고는 채우지 않고 테두리로만 보여 준다)
      if (canFill) {
        ctx.fillStyle = enemySide ? `rgba(${col},${0.07 + 0.13 * k})` : `rgba(${col},0.05 + 0.11 * k)`;
        ctx.beginPath();
        ctx.arc(0, 0, tg.radius * k, 0, TAU);
        ctx.fill();
      }
      // 바깥 원 — 적 공격은 두 줄(붉은 실선 + 회전 점선)
      ctx.strokeStyle = enemySide ? ENEMY_STYLE.rim : `rgba(${col},${0.55 + Math.sin(this.t * 18) * 0.2})`;
      ctx.lineWidth = enemySide ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = enemySide ? hexA(ENEMY_STYLE.rim, 0.55) : `rgba(${col},0.7)`;
      ctx.lineWidth = 2;
      ctx.setLineDash(enemySide ? [14, 10] : [8, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius + (enemySide ? 5 : 0), this.t * 0.8, this.t * 0.8 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 카운트다운 틱 — 12칸 중 지나간 칸이 켜진다(남은 시간이 숫자 없이도 읽힌다)
      const ticks = 12;
      for (let i = 0; i < ticks; i++) {
        const a0 = (i / ticks) * TAU;
        const on = i / ticks < k;
        ctx.strokeStyle = on ? (enemySide ? 'rgba(255,220,225,0.9)' : `rgba(${col},0.85)`) : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * tg.radius * 0.9, Math.sin(a0) * tg.radius * 0.9);
        ctx.lineTo(Math.cos(a0) * tg.radius * 0.98, Math.sin(a0) * tg.radius * 0.98);
        ctx.stroke();
      }
      // 중앙 표식 — 적 공격은 X, 플레이어 공격은 십자
      ctx.strokeStyle = enemySide ? 'rgba(255,210,215,0.9)' : `rgba(${col},0.85)`;
      ctx.lineWidth = 2.4;
      const s0 = tg.radius * 0.26;
      ctx.beginPath();
      if (enemySide) {
        ctx.moveTo(-s0, -s0);
        ctx.lineTo(s0, s0);
        ctx.moveTo(s0, -s0);
        ctx.lineTo(-s0, s0);
      } else {
        ctx.moveTo(-s0, 0);
        ctx.lineTo(s0, 0);
        ctx.moveTo(0, -s0);
        ctx.lineTo(0, s0);
      }
      ctx.stroke();
      ctx.restore();
      this.vis('telegraph', tg.src, tg.x, tg.y, tg.radius, { kind: tg.type, side: enemySide ? 'enemy' : 'ally' });
    }
  }

  // ---------- 보스 전조(텔레그래프) · 빈틈 표시 ----------
  drawBossTell(ctx, game) {
    const b = game.boss;
    if (!b || b.dead) return;
    // 공격 후 빈틈 — 보스 몸에 금빛 고리가 맥동해 "지금 딜"을 알린다
    if (b.ai === 'recover') {
      const k = clamp(1 - b.aiT / ((b.cur && b.cur.recover) || 1), 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,214,130,${0.35 + Math.sin(this.t * 12) * 0.18})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + b.size * 0.1, b.r * 1.25, b.r * 0.75, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.22 * (1 - k * 0.4);
      ctx.fillStyle = 'rgba(255,200,110,1)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + b.size * 0.1, b.r * 1.1, b.r * 0.66, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    const tell = b.tell;
    if (!tell || b.ai !== 'telegraph' || !b.cur) return;
    const dur = tell.warn || b.cur.warn || 1;
    const k = clamp(1 - b.aiT / dur, 0, 1);
    const rgb = tell.rgb || '255,138,92';
    const pulse = 0.6 + Math.sin(this.t * 20) * 0.22;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (tell.kind === 'line') {
      const len = tell.len || 600;
      const wid = tell.width || 86;
      ctx.rotate(tell.angle);
      // 어두운 바탕 → 경고 줄무늬 → 밝은 테두리 순서로 깔아 어떤 바닥에서도 경계가 또렷하다
      ctx.fillStyle = 'rgba(12,0,4,0.24)';
      ctx.fillRect(b.r * 0.35, -wid / 2, len, wid);
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.r * 0.35, -wid / 2, len, wid);
      ctx.clip();
      ctx.strokeStyle = hexA(ENEMY_STYLE.rim, 0.22);
      ctx.lineWidth = 9;
      const gap = 26;
      const off = (this.t * 40) % gap;
      for (let x = -wid; x < len + wid; x += gap) {
        ctx.beginPath();
        ctx.moveTo(b.r * 0.35 + x + off, -wid / 2);
        ctx.lineTo(b.r * 0.35 + x + off + wid * 0.6, wid / 2);
        ctx.stroke();
      }
      ctx.restore();
      // 차오르는 돌진 경로 — 끝까지 차면 돌진
      ctx.fillStyle = `rgba(${rgb},${0.16 + 0.24 * k})`;
      ctx.fillRect(b.r * 0.35, -wid / 2, len * k, wid);
      ctx.strokeStyle = `rgba(${rgb},${pulse})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(b.r * 0.35, -wid / 2, len, wid);
      // 진행 방향 셰브론 — 어디로 오는지 한 눈에
      ctx.strokeStyle = `rgba(255,240,240,${0.5 + 0.3 * k})`;
      ctx.lineWidth = 3;
      const chev = 5;
      for (let i = 0; i < chev; i++) {
        const cx0 = b.r * 0.4 + ((len * 0.9) / chev) * i + ((this.t * 120) % ((len * 0.9) / chev));
        ctx.beginPath();
        ctx.moveTo(cx0 - 12, -wid * 0.26);
        ctx.lineTo(cx0, 0);
        ctx.lineTo(cx0 - 12, wid * 0.26);
        ctx.stroke();
      }
      // 경로 화살촉
      const tipX = b.r * 0.35 + len * k;
      ctx.fillStyle = `rgba(255,240,220,${0.5 + 0.3 * k})`;
      ctx.beginPath();
      ctx.moveTo(tipX + 22, 0);
      ctx.lineTo(tipX - 4, -wid * 0.34);
      ctx.lineTo(tipX - 4, wid * 0.34);
      ctx.closePath();
      ctx.fill();
      this.vis('bossTell', 'boss', b.x, b.y, len);
    } else if (tell.kind === 'fan') {
      // 조준 콘 — '면'을 채우지 않는다. 탄은 이 각도 안으로 날아가고, 피해는 탄이 지나간 자리에서만 생긴다.
      const arc = tell.arc || 0.6;
      const len = (tell.len || 640) * (0.45 + 0.55 * k);
      const a0 = tell.angle - arc / 2;
      const a1 = tell.angle + arc / 2;
      ctx.strokeStyle = `rgba(${rgb},${pulse})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([12, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, len, a0, a1);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i <= 4; i++) {
        const a = a0 + (arc * i) / 4;
        ctx.strokeStyle = `rgba(${rgb},${0.3 + 0.22 * k})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(i === 2 ? [] : [6, 10]);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * b.r * 0.5, Math.sin(a) * b.r * 0.5);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // 중앙 조준선 끝의 표적 고리(발사 방향이 고정되었다는 신호)
      const tx = Math.cos(tell.angle) * len;
      const ty = Math.sin(tell.angle) * len;
      ctx.strokeStyle = `rgba(255,235,235,${0.4 + 0.35 * k})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 9 + 3 * k, 0, TAU);
      ctx.moveTo(tx - 14, ty);
      ctx.lineTo(tx - 5, ty);
      ctx.moveTo(tx + 5, ty);
      ctx.lineTo(tx + 14, ty);
      ctx.moveTo(tx, ty - 14);
      ctx.lineTo(tx, ty - 5);
      ctx.moveTo(tx, ty + 5);
      ctx.lineTo(tx, ty + 14);
      ctx.stroke();
      this.vis('bossTell', 'boss', b.x, b.y, len, { arc, kind: 'fan' });
    } else if (tell.kind === 'muzzle') {
      // 사방 탄막 — 시작점(보스 몸)의 총구만 표시한다. 바깥을 '안전지대'로 약속하지 않는다.
      const r = tell.radius || 60;
      ctx.fillStyle = `rgba(${rgb},${0.08 + 0.12 * k})`;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},${pulse})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.7 + 0.3 * k), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 8방향 총구 눈금 — 탄이 사방으로 나간다는 것만 알린다
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + this.t * 0.5;
        ctx.strokeStyle = `rgba(255,240,220,${0.3 + 0.4 * k})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a) * (r + 10 + 6 * k), Math.sin(a) * (r + 10 + 6 * k));
        ctx.stroke();
      }
      this.vis('bossTell', 'boss', b.x, b.y, r, { kind: 'muzzle' });
    } else if (tell.kind === 'ring') {
      // 확산 파동 — 위험은 '띠'다. 안쪽 반경(inner)부터 바깥 반경까지를 함께 그린다(채운 원 = 전체 피해 아님)
      const r = tell.radius || 300;
      const ri = Math.max(0, tell.inner || 0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      if (ri > 0) ctx.arc(0, 0, ri, 0, TAU, true);
      ctx.clip('evenodd');
      this.drawHazardHatch(ctx, 0, 0, r, this.t);
      ctx.restore();
      // 바깥 테두리(적 위협 단일색) — 남은 시간만큼 밝아진다
      ctx.strokeStyle = hexA(ENEMY_STYLE.rim, pulse);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      // 남은 시간 게이지 — 테두리 위를 도는 호
      ctx.strokeStyle = 'rgba(255,235,235,0.85)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
      ctx.stroke();
      if (ri > 0) {
        ctx.strokeStyle = 'rgba(255,240,220,0.45)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 9]);
        ctx.beginPath();
        ctx.arc(0, 0, ri, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      this.vis('bossTell', 'boss', b.x, b.y, r, { inner: ri, kind: 'ring' });
    } else if (tell.kind === 'summon') {
      const r = tell.radius || 110;
      ctx.fillStyle = `rgba(${rgb},${0.1 + 0.18 * k})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.5 + 0.5 * k), 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r, -this.t * 0.8, -this.t * 0.8 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 소환 문양
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + this.t * 0.6;
        ctx.fillStyle = `rgba(${rgb},${0.5 + 0.3 * k})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, 5 + 3 * k, 0, TAU);
        ctx.fill();
      }
      this.vis('bossTell', 'boss', b.x, b.y, r);
    } else if (tell.kind === 'zone' || tell.kind === 'slam') {
      // 바닥 예고는 drawTelegraphs 가 그린다 — 여기서는 보스 몸의 준비 자세만 강조
      ctx.strokeStyle = `rgba(${rgb},${0.35 + 0.35 * k})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * (1.1 + 0.2 * k), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    // 공격 이름 + 남은 시간 막대 — 보스 이름 아래(월드 좌표)
    if (b.cur && b.cur.name) {
      const tx = b.x;
      const ty = b.y + b.size * 0.62;
      const frac = clamp(b.aiT / dur, 0, 1);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `800 ${Math.max(11, b.size * 0.085)}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,0,4,0.9)';
      ctx.strokeText(b.cur.name, tx, ty);
      ctx.fillStyle = ENEMY_STYLE.label;
      ctx.fillText(b.cur.name, tx, ty);
      const bw = b.size * 0.66;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(tx - bw / 2, ty + 6, bw, 4);
      ctx.fillStyle = ENEMY_STYLE.rim;
      ctx.fillRect(tx - bw / 2, ty + 6, bw * (1 - frac), 4);
      ctx.restore();
    }
  }

  // 적(보스) 탄환 — 플레이어 탄환(흰 심 + 청록 테)과 다르게 '가시 달린 검붉은 알맹이'로 그린다
  drawEnemyBullets(ctx, game, view) {
    const list = game.eBullets;
    if (!list || !list.length) return;
    let drawn = 0;
    this.vis('enemyBulletLayer', 'boss', 0, 0, null, { side: 'enemy', count: list.length });
    for (const b of list) {
      if (drawn >= FX.enemyBulletMax) break;
      if (!this.inView(view, b.x, b.y, 48)) continue;
      drawn++;
      const spin = this.t * 3 + b.x * 0.01;
      ctx.save();
      ctx.translate(b.x, b.y);
      // 은은한 적색 후광(크지 않게)
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5;
      ctx.drawImage(glowSprite(ENEMY_STYLE.glow, 96), -b.r * 2.2, -b.r * 2.2, b.r * 4.4, b.r * 4.4);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // 4갈래 가시 — 구르는 모양이라 탄환의 진행 방향과 무관하게 위협으로 읽힌다
      ctx.rotate(spin);
      ctx.fillStyle = ENEMY_STYLE.core;
      ctx.strokeStyle = ENEMY_STYLE.rim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a2 = (i / 8) * TAU;
        const rr = i % 2 === 0 ? b.r * 1.55 : b.r * 0.72;
        if (i === 0) ctx.moveTo(Math.cos(a2) * rr, Math.sin(a2) * rr);
        else ctx.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 테마색은 안쪽 점으로만(불·냉기 구분은 유지, 위험 신호는 검붉음)
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 0.52, 0, TAU);
      ctx.fill();
      ctx.fillStyle = ENEMY_STYLE.core;
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 0.26, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  // 보스 확산 파동(충격 고리)
  drawBossRings(ctx, game) {
    const list = game.bossRings;
    if (!list || !list.length) return;
    for (const rg of list) {
      const a = clamp(1 - rg.r / (rg.maxR * 1.05), 0, 1);
      ctx.save();
      // 파동의 띠 자체가 피해 범위(band) — 안쪽·바깥쪽 경계선을 함께 그려 폭을 보이게 한다
      ctx.strokeStyle = hexA(rg.color || '#ff8a45', 0.28 * a + 0.12);
      ctx.lineWidth = rg.band;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, TAU);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hexA(ENEMY_STYLE.rim, 0.55 * a);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r - rg.band / 2, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r + rg.band / 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPickups(ctx, game, view) {
    for (const g of game.pickups) {
      if (!this.inView(view, g.x, g.y, 40)) continue;
      const bob = Math.sin(this.t * 4 + g.bob) * 3;
      if (g.type === 'gem') {
        const col = g.xp >= 3 ? '#ffd166' : g.xp >= 2 ? '#b98cff' : '#6fe6ff';
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        // PHASE J — 광채까지 한 장에 구운 아틀라스에서 drawImage 한 번(상태 전환·경로 생성 0)
        const spr = this.q.gemSprite ? gemSprite(col, this.q.gemGlow) : null;
        if (spr) {
          ctx.drawImage(spr.c, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
          // 높음 — 광휘를 한 겹 더 넣게(보석이 바닥에서 떠 보인다)
          if (this.q.extraHalo) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.18;
            ctx.drawImage(glowSprite(col, 96), -34, -34, 68, 68);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
          }
        } else if (this.q.gemGlow) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.55;
          ctx.drawImage(glowSprite(col, 96), -20, -20, 40, 40);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = col;
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(5.5, 0);
          ctx.lineTo(0, 7);
          ctx.lineTo(-5.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = col;
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(5.5, 0);
          ctx.lineTo(0, 7);
          ctx.lineTo(-5.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // 높음 — 보석 위 반짝임(시간 기반·난수 없음)
        if (this.q.gemSparkle) {
          const ph = this.t * 1.7 + (g.x + g.y) * 0.037;
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 2; i++) {
            const a = ph + i * 2.1;
            const rr = 6 + Math.sin(ph * 1.3 + i) * 1.5;
            const sx = Math.cos(a) * rr;
            const sy = Math.sin(a) * rr * 0.7;
            const s = 1.4 + Math.sin(ph * 2.3 + i) * 0.5;
            ctx.globalAlpha = 0.5 + 0.35 * Math.sin(ph * 3 + i);
            ctx.fillStyle = '#fffdf0';
            ctx.beginPath();
            ctx.moveTo(sx, sy - s * 1.6);
            ctx.lineTo(sx + s, sy);
            ctx.lineTo(sx, sy + s * 1.6);
            ctx.lineTo(sx - s, sy);
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.restore();
        if (this.drawAudit) this.drawAudit.gems++;
      } else if (g.type === 'meat') {
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        if (this.q.pickupGlow) {
          ctx.shadowColor = '#ff5a6a';
          ctx.shadowBlur = 12;
        }
        ctx.fillStyle = '#a8262f';
        ctx.beginPath();
        ctx.ellipse(0, 0, 11, 8, -0.4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#d8455a';
        ctx.beginPath();
        ctx.ellipse(-2, -2, 6, 4, -0.4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#f3ead7';
        ctx.fillRect(4, 2, 9, 3.5);
        ctx.restore();
      } else if (g.type === 'magnet') {
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        if (this.q.pickupGlow) {
          ctx.shadowColor = '#6fd8ff';
          ctx.shadowBlur = 14;
        }
        ctx.strokeStyle = '#8fe4ff';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-9, -11);
        ctx.lineTo(-9, 1);
        ctx.quadraticCurveTo(-9, 9, 0, 9);
        ctx.quadraticCurveTo(9, 9, 9, 1);
        ctx.lineTo(9, -11);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#e6f8ff';
        ctx.fillRect(-12, -15, 6.5, 7);
        ctx.fillRect(5.5, -15, 6.5, 7);
        ctx.restore();
      } else if (g.type === 'bomb') {
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        if (this.q.pickupGlow) {
          ctx.shadowColor = '#ffb347';
          ctx.shadowBlur = 16;
        }
        ctx.fillStyle = '#141414';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ff9a3c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#c8b48a';
        ctx.beginPath();
        ctx.moveTo(2, -9);
        ctx.quadraticCurveTo(8, -15, 4, -19);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(4, -20, 2.4 + Math.sin(this.t * 20) * 1, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (g.type === 'chest') {
        const pulse = 0.6 + Math.sin(this.t * 5) * 0.25;
        ctx.save();
        ctx.translate(g.x, g.y + bob * 0.5);
        if (this.q.pickupGlow) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.55 * pulse;
          ctx.drawImage(glowSprite('#ffd26b', 160), -52, -58, 104, 104);
          if (this.q.extraHalo) {
            ctx.globalAlpha = 0.18 * pulse;
            ctx.drawImage(glowSprite('#ffd26b', 160), -78, -84, 156, 156);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 13, 20, 7, 0, 0, TAU);
        ctx.fill();
        // PHASE G — 보급 상자(+)처럼 보이던 상자를 뚜껑이 덮인 보물상자 실루엣으로.
        //   뚜껑 호 · 나무 몸통 · 금속 테 두 줄 · 열쇠구멍(원 + 홈)로 '상자'를 분명히 읽힌다.
        //   그리기만 바꾸며 판정·크기·난수는 그대로다.
        const wood = '#6a4522';
        const woodLit = '#8a5c2f';
        const brass = '#e0ad4a';
        // 몸통
        ctx.fillStyle = wood;
        ctx.beginPath();
        ctx.moveTo(-16, -6);
        ctx.lineTo(16, -6);
        ctx.lineTo(15, 11);
        ctx.lineTo(-15, 11);
        ctx.closePath();
        ctx.fill();
        // 뚜껑(둥근 호)
        ctx.fillStyle = woodLit;
        ctx.beginPath();
        ctx.moveTo(-16, -6);
        ctx.lineTo(-16, -12);
        ctx.quadraticCurveTo(0, -22, 16, -12);
        ctx.lineTo(16, -6);
        ctx.closePath();
        ctx.fill();
        // 금속 테 — 뚜껑 경계 · 세로 두 줄
        ctx.strokeStyle = brass;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-16, -6);
        ctx.lineTo(16, -6);
        ctx.stroke();
        ctx.lineWidth = 1.3;
        for (const bx of [-16, 16]) {
          ctx.beginPath();
          ctx.moveTo(bx * 0.6, -12);
          ctx.lineTo(bx * 0.6, 11);
          ctx.stroke();
        }
        // 뚜껑 리벳
        ctx.fillStyle = '#f3d08a';
        for (const rx of [-9, 0, 9]) {
          ctx.beginPath();
          ctx.arc(rx, -11 - (rx === 0 ? 4 : 1), 1.2, 0, TAU);
          ctx.fill();
        }
        // 열쇠구멍 — 금색 판 + 구멍(원 + 세로 홈)
        ctx.fillStyle = brass;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = '#2a1a0c';
        ctx.beginPath();
        ctx.arc(0, -1.4, 1.5, 0, TAU);
        ctx.fill();
        ctx.fillRect(-0.9, -1.4, 1.8, 3.6);
        ctx.strokeStyle = '#7a5320';
        ctx.lineWidth = 1;
        ctx.strokeRect(-16, -6, 32, 17);
        ctx.restore();
      }
    }
  }

  drawProjectiles(ctx, game, view) {
    // 진영 표시(검증용) — 플레이어 공격은 'ally' 한 겹으로 기록한다
    this.vis('projectileLayer', 'ally', 0, 0, null, { side: 'ally', count: game.projectiles.length });
    const lod = game.projectiles.length > 48;
    // QUALITY — 낮음은 투사체 장식(궤적 아트)을 절반만 그린다. 탄의 본체·판정은 100% 그대로.
    const artStride = strideFor(this.q.projectileArt);
    const audit = this.drawAudit;
    let pIdx = 0;
    for (const pr of game.projectiles) {
      if (!this.inView(view, pr.x, pr.y, 60)) continue;
      if (audit) audit.projectiles++;
      pIdx++;
      if (pr.trail && pr.trail.length > 1) {
        // QUALITY — 잔상 길이를 줄인다(낮음 0.55배). 점 사이를 건너뛰지 않고 '짧게' 잘라 냅다.
        const tlen = pr.trail.length;
        const useLen = this.q.trails >= 1 ? tlen : Math.max(2, Math.ceil(tlen * this.q.trails));
        const start = tlen - useLen;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = start; i < tlen; i++) {
          const t = pr.trail[i];
          const a = ((i - start + 1) / useLen) * 0.55;
          ctx.fillStyle = hexA(pr.color || '#9ff', a);
          ctx.beginPath();
          ctx.arc(t.x, t.y, pr.r * ((i - start + 1) / useLen) * 0.9, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      // PHASE E — 무기별 궤적·표식 레이어(투사체 뒤). 화면이 빽빽하면(lod) 겹 수를 줄인다.
      if (artStride && (!artStride || pIdx % artStride === 0)) this.drawWeaponArtOnProjectile(ctx, pr, this.t, lod, !this.q.projectileSigil);
      ctx.save();
      ctx.translate(pr.x, pr.y);
      // v2.8.6 — 초월 투사체는 크기·바깥 고리·룬으로 '한 겹 더' 보인다(일반과 같은 무기라도 바로 구분)
      if (pr.evo && this.q.evoFlare) {
        ctx.save();
        ctx.scale(EVO_LAYER.sizeMul, EVO_LAYER.sizeMul);
        ctx.globalCompositeOperation = 'lighter';
        // PHASE E — 초월 광휘는 '작고 은은하게'. 큰 흰 덩어리는 적 탄·위험과 헷갈리고 화면을 하얗게 만든다.
        ctx.globalAlpha = 0.14;
        ctx.drawImage(glowSprite(pr.color || '#ffe9b0', 96), -pr.r * 1.7, -pr.r * 1.7, pr.r * 3.4, pr.r * 3.4);
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = EVO_LAYER.aura;
        ctx.lineWidth = 1.4;
        for (let i = 0; i < EVO_LAYER.ringCount; i++) {
          ctx.beginPath();
          ctx.arc(0, 0, pr.r * (1.5 + i * 0.45), 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
        ctx.scale(EVO_LAYER.sizeMul, EVO_LAYER.sizeMul);
      }
      if (pr.kind === 'arrow' || pr.kind === 'windArrow') {
        ctx.rotate(pr.angle);
        const len = pr.kind === 'windArrow' ? 40 : 26;
        const col = pr.kind === 'windArrow' ? '#9bffbd' : '#f0d9a8';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gr = this.cachedGrad(pr.kind === 'windArrow' ? 'windArrowTrail' : 'arrowTrail', () => {
          const g2 = ctx.createLinearGradient(-len, 0, 6, 0);
          g2.addColorStop(0, 'rgba(0,0,0,0)');
          g2.addColorStop(1, pr.kind === 'windArrow' ? 'rgba(140,255,170,0.9)' : 'rgba(255,220,150,0.8)');
          return g2;
        });
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(-len, -4);
        ctx.lineTo(4, 0);
        ctx.lineTo(-len, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -3.2);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 3.2);
        ctx.closePath();
        ctx.fill();
      } else if (pr.kind === 'homingArrow') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gl = this.cachedGrad('homingTrail', () => {
          const g2 = ctx.createLinearGradient(-36, 0, 8, 0);
          g2.addColorStop(0, 'rgba(255,220,140,0)');
          g2.addColorStop(1, 'rgba(255,236,170,0.85)');
          return g2;
        });
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.moveTo(-36, -4.5);
        ctx.lineTo(6, 0);
        ctx.lineTo(-36, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-2, -4);
        ctx.lineTo(1, 0);
        ctx.lineTo(-2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,190,0.8)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();
      } else if (pr.kind === 'fireArrow') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = this.cachedGrad('fireArrowTrail', () => {
          const g2 = ctx.createLinearGradient(-30, 0, 8, 0);
          g2.addColorStop(0, 'rgba(255,80,20,0)');
          g2.addColorStop(0.6, 'rgba(255,140,40,0.6)');
          g2.addColorStop(1, 'rgba(255,230,160,0.9)');
          return g2;
        });
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(-30, -5);
        ctx.lineTo(8, 0);
        ctx.lineTo(-30, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffd9a0';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, -3.4);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 3.4);
        ctx.closePath();
        ctx.fill();
      } else if (pr.kind === 'javelin') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.shadowColor = pr.color;
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#d9ecff';
        ctx.beginPath();
        ctx.moveTo(26, 0);
        ctx.lineTo(2, -4);
        ctx.lineTo(-20, -1.6);
        ctx.lineTo(-20, 1.6);
        ctx.lineTo(2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(190,220,255,0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(16, 0);
        ctx.stroke();
        ctx.strokeStyle = `rgba(200,180,255,${0.4 + Math.sin(this.t * 40) * 0.25})`;
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.moveTo(-8 + k * 12, -5);
          ctx.lineTo(-2 + k * 12, 0);
          ctx.lineTo(-8 + k * 12, 5);
          ctx.stroke();
        }
      } else if (pr.kind === 'axe') {
        ctx.rotate(pr.angle + Math.sin(this.t * 26 + pr.x) * 0.5);
        ctx.strokeStyle = '#5a3a1c';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-14, 6);
        ctx.lineTo(4, -4);
        ctx.stroke();
        const ag = ctx.createLinearGradient(-4, -12, 12, 6);
        ag.addColorStop(0, '#fff0c4');
        ag.addColorStop(0.5, '#d8a34e');
        ag.addColorStop(1, '#7a4f1c');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.quadraticCurveTo(12, -12, 16, -2);
        ctx.quadraticCurveTo(8, 4, 0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,200,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (pr.kind === 'tooth') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.shadowColor = '#fff6e0';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#f4eedb';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-2, -4.4);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-2, 4.4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(120,100,80,0.5)';
        ctx.fillRect(-4, -0.9, 9, 1.8);
        ctx.restore();
      } else if (pr.kind === 'holyBolt') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createLinearGradient(-46, 0, 12, 0);
        hg.addColorStop(0, 'rgba(255,240,180,0)');
        hg.addColorStop(0.55, 'rgba(255,236,150,0.55)');
        hg.addColorStop(1, 'rgba(255,255,240,0.95)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(-46, -7);
        ctx.lineTo(12, 0);
        ctx.lineTo(-46, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.ellipse(4, 0, 9, 3.4, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (pr.kind === 'poisonBolt') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pg = ctx.createRadialGradient(0, 0, 1, 0, 0, pr.r * 2.2);
        pg.addColorStop(0, 'rgba(210,255,190,0.9)');
        pg.addColorStop(0.4, 'rgba(110,220,110,0.5)');
        pg.addColorStop(1, 'rgba(30,120,40,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 2.2, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#c8ffb8';
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 0.55, 0, TAU);
        ctx.fill();
      } else if (pr.kind === 'hammerProj') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.75;
        ctx.drawImage(glowSprite('#ffd98a', 96), -30, -30, 60, 60);
        ctx.globalAlpha = 1;
        ctx.restore();
        // 손잡이
        ctx.strokeStyle = '#6b4826';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-17, 0);
        ctx.lineTo(-2, 0);
        ctx.stroke();
        // 머리
        const hg = ctx.createLinearGradient(-4, -11, 12, 11);
        hg.addColorStop(0, '#fff3c4');
        hg.addColorStop(0.5, '#e8b955');
        hg.addColorStop(1, '#8a6224');
        ctx.fillStyle = hg;
        ctx.strokeStyle = 'rgba(255,250,220,0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-2, -11, 16, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(2, -8, 3, 16);
      } else if (pr.kind === 'spear') {
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.shadowColor = '#e6e1d0';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#efe8d2';
        ctx.beginPath();
        ctx.moveTo(26, 0);
        ctx.lineTo(4, -6);
        ctx.lineTo(-22, -3);
        ctx.lineTo(-26, 0);
        ctx.lineTo(-22, 3);
        ctx.lineTo(4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(120,100,80,0.6)';
        ctx.fillRect(-18, -1.2, 30, 2.4);
        ctx.restore();
      } else if (pr.kind === 'chakram') {
        // 회전 표창 — 톱니 원판이 빠르게 돌며 날아간다(왕복 궤적은 궤적으로 보인다)
        ctx.rotate(pr.angle);
        const R = pr.r + 5;
        ctx.save();
        // 바깥 잔상 — 회전하는 둥근 날의 공기 흔적
        ctx.globalAlpha = 0.32;
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.34, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.12, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(20,44,38,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.62, 0, TAU);
        ctx.stroke();
        // 톱니 6개 — 회전각(pr.angle)은 스핀 때문에 빠르게 돈다
        const teeth = 6;
        ctx.fillStyle = '#eafff8';
        for (let i = 0; i < teeth; i++) {
          const a = pr.angle * 0.5 + (i / teeth) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a - 0.18) * R * 0.62, Math.sin(a - 0.18) * R * 0.62);
          ctx.lineTo(Math.cos(a) * R * 1.28, Math.sin(a) * R * 1.28);
          ctx.lineTo(Math.cos(a + 0.18) * R * 0.62, Math.sin(a + 0.18) * R * 0.62);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.66, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (pr.kind === 'piercerArrow') {
        // 관통 사격 — 길고 밝은 직선 화살(갈래 사격의 짧은 부채 화살과 확실히 다르게)
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const len = 66;
        const lg = ctx.createLinearGradient(-len, 0, 10, 0);
        lg.addColorStop(0, 'rgba(255,236,160,0)');
        lg.addColorStop(0.55, hexA(pr.color, 0.55));
        lg.addColorStop(1, 'rgba(255,252,226,0.95)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(-len, -6);
        ctx.lineTo(10, 0);
        ctx.lineTo(-len, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#fffbe6';
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.lineTo(2, -5);
        ctx.lineTo(6, 0);
        ctx.lineTo(2, 5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = hexA(pr.color, 0.9);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(-30, 0);
        ctx.stroke();
      } else if (pr.kind === 'burstArrow') {
        // 확산탄 — 끝이 둥글게 부푼 짧은 폭발 화살(부딪히면 터진다)
        ctx.rotate(pr.angle);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 2.2, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#fff4cf';
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-2, -5);
        ctx.lineTo(-2, 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = hexA(pr.color, 0.85);
        ctx.beginPath();
        ctx.arc(1, 0, pr.r * 0.62, 0, TAU);
        ctx.fill();
      } else if (pr.kind === 'metalShard') {
        // 확산탄 파편 — 작은 금속 조각(재분열·재폭발 없음)
        ctx.rotate(pr.angle);
        ctx.fillStyle = hexA(pr.color, 0.95);
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-5, -4.2);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,248,220,0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-2, 0);
        ctx.stroke();
      } else if (pr.kind === 'hydraShell') {
        // v2.8.3 불씨뱀 화염탄 — 작은 불덩이(그라디언트 없이 단색 층으로 그려 비용을 억제)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = hexA(pr.color || '#ffb066', 0.32);
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 2.1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,186,104,0.95)';
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 0.86, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff4d6';
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 0.42, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (pr.kind === 'orb') {
        // 얼음 구체 — 각진 얼음 구체(파편과 확실히 다른 한 덩이 실루엣)
        const r = pr.r;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.34;
        ctx.drawImage(glowSprite('#bfe9ff', 96), -r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(140,215,255,0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(214,246,255,0.95)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a1 = (i / 6) * TAU + pr.angle * 0.6;
          const px = Math.cos(a1) * r;
          const py = Math.sin(a1) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        // 안쪽 결정면 — 구체가 '각진 얼음'으로 읽히게
        ctx.strokeStyle = 'rgba(240,252,255,0.65)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const a1 = (i / 3) * TAU + pr.angle * 0.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a1) * r * 0.9, Math.sin(a1) * r * 0.9);
          ctx.stroke();
        }
        ctx.fillStyle = '#f2fbff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (pr.kind === 'shard') {
        // 얼음 구체 파편 — 얇은 얼음 바늘(많이 날아도 하얗게 뭉치지 않게 낮은 불투명도)
        ctx.rotate(pr.angle);
        ctx.fillStyle = hexA('#d6f3ff', 0.66);
        ctx.beginPath();
        ctx.moveTo(pr.r * 1.15, 0);
        ctx.lineTo(-pr.r * 0.4, -pr.r * 0.34);
        ctx.lineTo(-pr.r * 0.9, 0);
        ctx.lineTo(-pr.r * 0.4, pr.r * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(236,252,255,0.7)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawSkillOrbits(ctx, game) {
    const p = game.player;
    for (const wpn of game.wpns || []) {
      if (wpn.id === 'whirlwind') {
        this.drawWhirlwind(ctx, game, wpn);
        continue;
      }
      if (wpn.id !== 'blessedHammer') continue;
      const def = WEAPONS.blessedHammer;
      const stats = weaponStats(game, wpn);
      const layout = orbitLayout(wpn, stats);
      for (let i = 0; i < layout.length; i++) {
        const a = layout[i].a;
        const hx = p.x + Math.cos(a) * layout[i].r;
        const hy = p.y + Math.sin(a) * layout[i].r - 16;
        ctx.save();
        ctx.translate(hx, hy - Math.sin(this.t * 6 + i) * 3);
        ctx.rotate(a + Math.PI / 2);
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(0, 0, 2, 0, 0, stats.size * 1.5);
        gr.addColorStop(0, wpn.evo ? 'rgba(255,240,180,0.55)' : 'rgba(255,210,120,0.4)');
        gr.addColorStop(1, 'rgba(255,160,40,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(0, 0, stats.size * 1.5, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // 손잡이
        ctx.strokeStyle = '#3f2a14';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, stats.size * 1.15);
        ctx.lineTo(0, -stats.size * 0.1);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(226,186,120,0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-1.4, stats.size * 1.1);
        ctx.lineTo(-1.4, -stats.size * 0.05);
        ctx.stroke();
        // 머리(쇠)
        const hw = stats.size * 0.85;
        const hh = stats.size * 0.62;
        const headY = -stats.size * 0.34;
        const grd = ctx.createLinearGradient(-hw / 2, headY - hh / 2, hw / 2, headY + hh / 2);
        grd.addColorStop(0, '#fff3c8');
        grd.addColorStop(0.35, '#e3bb6a');
        grd.addColorStop(0.75, '#9c7434');
        grd.addColorStop(1, '#5b3d18');
        ctx.fillStyle = grd;
        ctx.strokeStyle = 'rgba(40,26,10,0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-hw / 2, headY - hh / 2, hw, hh, 5);
        ctx.fill();
        ctx.stroke();
        // 가운데 띠 + 광택
        ctx.fillStyle = 'rgba(90,60,24,0.55)';
        ctx.fillRect(-hw * 0.12, headY - hh / 2 + 1, hw * 0.24, hh - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(-hw / 2 + 3, headY - hh / 2 + 2.5, hw - 6, 2);
        if (wpn.evo) {
          ctx.strokeStyle = 'rgba(255,250,200,0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-hw / 2, headY - hh / 2, hw, hh, 5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  drawWhirlwind(ctx, game, wpn) {
    const p = game.player;
    const def = WEAPONS.whirlwind;
    const s = weaponStats(game, wpn);
    const n = Math.round(s.blades);
    const col = wpn.evo ? def.evo.color : def.color;
    // 피해 판정 띠 — 화면의 띠 폭 = |d - radius| <= band (실제 hit 범위와 같은 값)
    const inner = Math.max(6, s.radius - s.band);
    const outer = s.radius + s.band;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(p.x, p.y, inner, p.x, p.y, outer);
    gr.addColorStop(0, 'rgba(255,160,60,0)');
    gr.addColorStop(0.5, hexA(col, 0.07));
    gr.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(p.x, p.y, outer, 0, TAU);
    ctx.arc(p.x, p.y, inner, 0, TAU, true);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // 띠 경계 — 획이 지나가는 자리(플레이어가 믿을 수 있는 범위)
    ctx.strokeStyle = hexA(col, 0.22);
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 8]);
    for (const rr of [inner, outer]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (let i = 0; i < n; i++) {
      const a = wpn.orbit + (i / n) * TAU;
      const spread = 0.62;
      const bg = ctx.createLinearGradient(
        p.x + Math.cos(a - spread) * (s.radius - s.band),
        p.y + Math.sin(a - spread) * (s.radius - s.band),
        p.x + Math.cos(a + spread) * (s.radius + s.band),
        p.y + Math.sin(a + spread) * (s.radius + s.band)
      );
      bg.addColorStop(0, 'rgba(255,200,120,0)');
      bg.addColorStop(0.5, hexA(col, 0.7));
      bg.addColorStop(1, 'rgba(255,255,220,0.9)');
      ctx.strokeStyle = bg;
      ctx.lineWidth = s.band * 0.55;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.radius, a - spread, a + spread);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,250,225,0.9)';
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a + spread) * s.radius, p.y + Math.sin(a + spread) * s.radius, 3.2, 0, TAU);
      ctx.fill();
    }
    // 초월(폭군의 선풍) — 바깥 고리와 룬이 한 겹 더 돈다 + 칼날 잔상이 뒤따라 돈다
    if (wpn.evo) {
      // 지면 레이어('blades') — 반대로 도는 두 칼날 호가 회전 궤적의 바탕을 만든다
      const wArt = WEAPON_ART.whirlwind;
      if (wArt && wArt.evo.hazard) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(wpn.orbit * 0.8);
        ctx.translate(-p.x, -p.y);
        this.drawEvoHazardUnder(ctx, { x: p.x, y: p.y, r: s.radius, color: col, t: wpn.orbit, src: 'whirlwind', evo: true }, 1, wArt);
        ctx.restore();
      }
      this.vis('whirlEcho', wpn.id, p.x, p.y, s.radius, { echoes: 2, evo: true });
      // PHASE E — 회전 궤적의 잔상: 칼날마다 뒤처진 호 2겹(회오리 베기만의 실루엣)
      for (let i = 0; i < n; i++) {
        const a = wpn.orbit + (i / n) * TAU;
        for (let j = 1; j <= 2; j++) {
          ctx.strokeStyle = hexA(col, 0.3 - j * 0.1);
          ctx.lineWidth = Math.max(1, s.band * 0.4 - j);
          ctx.beginPath();
          ctx.arc(p.x, p.y, s.radius, a - 0.62 - j * 0.22, a - 0.62 + 0.3 - j * 0.18);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = hexA(EVO_LAYER.aura, 0.4);
      ctx.lineWidth = 2;
      for (let i = 0; i < EVO_LAYER.ringCount; i++) {
        const rr = outer + 8 + i * 9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, wpn.orbit * 0.6 + i, wpn.orbit * 0.6 + i + TAU * 0.78);
        ctx.stroke();
      }
    }
    ctx.restore();
    this.vis('whirlwind', wpn.id, p.x, p.y, outer, { inner, band: s.band, evo: !!wpn.evo });
  }

  drawCharacters(ctx, game, view) {
    // v2.8.7 PHASE F — 정렬용 항목을 매 프레임 새로 만들지 않는다(재사용 배열 + 항목 풀).
    //   삽입 순서·정렬 규칙(y 오름차순)·그리는 순서는 이전과 같다(적 → 플레이어 → 기둥).
    const list = this._charBuf || (this._charBuf = []);
    const pool = this._charPool || (this._charPool = []);
    list.length = 0;
    let n = 0;
    const push = (y, kind, e, b) => {
      let it = pool[n];
      if (!it) it = pool[n] = { y: 0, kind: '', e: null, b: null };
      it.y = y;
      it.kind = kind;
      it.e = e;
      it.b = b;
      list.push(it);
      n++;
    };
    for (const e of game.enemies) {
      if (!this.inView(view, e.x, e.y, e.size)) continue;
      push(e.y, 'enemy', e, null);
    }
    if (this.inView(view, game.player.x, game.player.y, 120)) push(game.player.y, 'player', null, null);
    for (const b of game.barriers) {
      if (this.inView(view, b.x, b.y, b.r + 60)) push(b.y, 'rock', null, b);
    }
    // 사망 연출 — 죽은 개체는 배열에서 즉시 빠지지만, 사망 시트는 y 순서에 맞춰 자리에 남는다
    if (game.deathFx) {
      for (const d of game.deathFx) {
        if (this.inView(view, d.x, d.y, d.size)) push(d.y, 'corpse', d, null);
      }
    }
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.kind === 'enemy') this.drawEnemy(ctx, it.e, game);
      else if (it.kind === 'corpse') this.drawDeathFx(ctx, it.e);
      else if (it.kind === 'rock') {
        if (!it.b._spr) it.b._spr = this.makeRockSprite(it.b, game.stage);
        const spr = it.b._spr;
        ctx.drawImage(spr.c, it.b.x - spr.w / 2, it.b.y - spr.h * 0.62, spr.w, spr.h);
      } else this.drawPlayer(ctx, game);
    }
  }

  /** 사망 시트 재생 — 몹은 0.6초, 보스는 1.5초에 걸쳐 4프레임을 다 보여 주고 마지막 프레임에서 사라진다 */
  drawDeathFx(ctx, d) {
    const bag = d.boss ? bossSheets(d.id) : mobSheets(d.id);
    const sheet = bag && bag.death;
    if (!sheet) return;
    const frame = Math.min(sheet.n - 1, Math.floor(d.t * (d.fps || 9)));
    const h = d.size * (d.boss ? 1.0 : 1.05);
    const sp = this.getSheetSprite(sheet, frame, h);
    if (!sp) return;
    const k = clamp(d.t / d.dur, 0, 1);
    ctx.save();
    ctx.globalAlpha = k > 0.7 ? clamp((1 - k) / 0.3, 0, 1) : 1;
    ctx.translate(d.x, d.y + d.size * 0.26);
    ctx.scale(d.dir || 1, 1);
    ctx.drawImage(sp.c, -sp.ax, -sp.foot, sp.w, sp.h);
    ctx.restore();
  }

  drawShadow(ctx, x, y, w, h = 0.34) {
    if (!this.q.shadows) return;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * h, 0, 0, TAU);
    ctx.fill();
  }

  // 상태 아이콘 — 글자(이모지)·폰트에 기대지 않고 도형으로 그린다(작은 화면에서도 형태가 남는다)
  drawStatusIcon(ctx, kind, x, y, s, color, alpha = 0.9) {
    const r = Math.max(4, s);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.2, r * 0.28);
    ctx.lineCap = 'round';
    if (kind === 'flake') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
        for (const sgn of [-1, 1]) {
          const bx = Math.cos(a) * r * 0.6 * sgn;
          const by = Math.sin(a) * r * 0.6 * sgn;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a + 2.2) * r * 0.4, by + Math.sin(a + 2.2) * r * 0.4);
          ctx.stroke();
        }
      }
    } else if (kind === 'swirl') {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.9, 0.4, Math.PI * 1.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.9, 0, r * 0.22, 0, TAU);
      ctx.fill();
    } else if (kind === 'star') {
      // 4각 별(기절) — 원보다 '돌고 있다'가 잘 읽힌다
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU - Math.PI / 2;
        const rr = i % 2 === 0 ? r : r * 0.38;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // 둔화 — 아래로 향한 두 겹 셰브론
      for (const dy of [-r * 0.35, r * 0.35]) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, dy - r * 0.3);
        ctx.lineTo(0, dy + r * 0.35);
        ctx.lineTo(r * 0.8, dy - r * 0.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** 몹·보스의 표시 상태 — 우선순위: 사망 > 피격 > 공격 > 걷기(보스는 대기) */
  enemyState(e) {
    if (e.dead) return 'death';
    if ((e.hurtT || 0) > 0.02) return 'hit';
    if (e.boss) {
      if (e.ai === 'telegraph' || e.ai === 'active') return 'attack';
      return 'idle';
    }
    if ((e.atkAnimT || 0) > 0.02) return 'attack';
    return 'walk';
  }

  /** 상태 시트에서 그릴 프레임 — 공격·피격은 타이머 진행도에 맞춰 순서대로, 걷기는 위상 순환 */
  enemyFrame(e, bag, state) {
    if (!bag) return 0;
    const sheet = bag[state] || bag.walk || bag.idle;
    if (!sheet) return 0;
    if (state === 'attack') {
      // 보스는 전조(준비) 2프레임 → 발동 2프레임으로 나눠 쓴다
      if (e.boss) {
        const cur = e.cur || {};
        if (e.ai === 'telegraph') {
          const k = 1 - clamp(e.aiT / (cur.warn || 1), 0, 1);
          return k < 0.55 ? 0 : 1;
        }
        const k = 1 - clamp(e.aiT / (cur.active || 0.2), 0, 1);
        return 2 + (k < 0.5 ? 0 : 1);
      }
      const dur = e.atkAnimDur || 0.34;
      const k = 1 - clamp((e.atkAnimT || 0) / dur, 0, 1);
      return Math.min(sheet.n - 1, Math.floor(k * sheet.n));
    }
    if (state === 'hit') {
      const dur = e.hurtDur || 0.26;
      const k = 1 - clamp((e.hurtT || 0) / dur, 0, 1);
      return Math.min(sheet.n - 1, Math.floor(k * sheet.n));
    }
    return enemyFrameAt(sheet, state, e.animT || 0);
  }

  /**
   * 몹 역할별 '지면 예고' — 공격이 오기 전에 무엇이 올지 바닥에서 먼저 읽히게 한다.
   *   charger  돌진 직선(실제 돌진 판정 폭과 같은 폭)
   *   shooter  조준선(탄이 날아갈 방향) + 사격 직전 손의 불씨
   * 색은 적 위협 단일색(ENEMY_STYLE.rim)만 쓴다 — 아군 공격(점선·청록)과 섞이지 않는다.
   */
  drawEnemyTell(ctx, e, game) {
    const size = e.size;
    const trait = e.def && e.def.trait;
    if (!trait || e.boss || e.dead) return;
    const p = game.player;
    if (!p) return;
    if (trait === 'charger' && e.chargeWind > 0) {
      const cfg = e.def.charge || {};
      const wind = cfg.wind || 0.32;
      const k = clamp(1 - e.chargeWind / wind, 0, 1);
      const runSpeed = e.speed * (cfg.mul || 2.8);
      const len = runSpeed * (cfg.dur || 0.3);
      // 판정 폭 = 접촉 피해 반경(둘 다 e.r + p.r) — 보이는 폭과 실제 부딪히는 폭을 같게 둔다
      const wid = (e.r + p.r) * 2;
      const a = e.angle;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(a);
      ctx.fillStyle = `rgba(12,0,4,0.20)`;
      ctx.fillRect(e.r * 0.6, -wid / 2, len, wid);
      ctx.fillStyle = `rgba(255,59,92,${0.06 + 0.14 * k})`;
      ctx.fillRect(e.r * 0.6, -wid / 2, len * k, wid);
      ctx.strokeStyle = hexA(ENEMY_STYLE.rim, 0.45 + 0.4 * k);
      ctx.lineWidth = 2;
      ctx.strokeRect(e.r * 0.6, -wid / 2, len, wid);
      // 진행 방향 셰브론
      ctx.strokeStyle = `rgba(255,225,230,${0.35 + 0.4 * k})`;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const cx0 = e.r * 0.7 + (len * 0.85 * (i + 1)) / 4;
        ctx.beginPath();
        ctx.moveTo(cx0 - 8, -wid * 0.28);
        ctx.lineTo(cx0, 0);
        ctx.lineTo(cx0 - 8, wid * 0.28);
        ctx.stroke();
      }
      ctx.restore();
      this.vis('mobTell', 'mob', e.x, e.y, len, { kind: 'charge', width: wid, srcId: e.typeId });
    } else if (trait === 'shooter' && e.shotCd !== undefined && e.shotCd < 0.45) {
      const k = clamp(1 - e.shotCd / 0.45, 0, 1);
      const cfg = e.def.shot || {};
      const muzzleY = e.y - size * 0.42;
      const a = Math.atan2(p.y - muzzleY, p.x - e.x);
      ctx.save();
      ctx.globalAlpha = 0.2 + 0.5 * k;
      ctx.strokeStyle = hexA(ENEMY_STYLE.rim, 0.85);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 9]);
      ctx.lineDashOffset = -this.t * 40;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(a) * size * 0.4, muzzleY + Math.sin(a) * size * 0.4);
      ctx.lineTo(p.x, p.y - 12);
      ctx.stroke();
      ctx.setLineDash([]);
      // 사격 직전 총구 불씨 — 발사 프레임이 가까울수록 밝다
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = cfg.color || '#e6dfc6';
      ctx.globalAlpha = 0.35 + 0.5 * k;
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * size * 0.42, muzzleY + Math.sin(a) * size * 0.42, 2 + 3 * k, 0, TAU);
      ctx.fill();
      ctx.restore();
      this.vis('mobTell', 'mob', e.x, e.y, null, { kind: 'aim', target: e.typeId });
    }
  }

  /** 빠른 몹의 잔상 줄무늬 — 이동 방향 반대로 짧은 선 2~3개(스프라이트 복사 없이 싸게) */
  drawEnemyTrail(ctx, e) {
    if (e.boss) return;
    const fast = e.def && (e.def.speed >= 84 || e.def.trait === 'charger');
    if (!fast || (e.dead)) return;
    const a = e.angle + Math.PI;
    const len = e.size * (e.dash ? 1.15 : 0.55);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(190,205,220,0.16)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * e.size * 0.16;
      const y = e.y - e.size * 0.4 + off;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(a) * e.size * 0.3, y);
      ctx.lineTo(e.x + Math.cos(a) * (e.size * 0.3 + len), y + Math.sin(a) * len * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 정예 표식 — 일반 몹과 확실히 갈리도록 '발밑 룬 고리 + 머리 위 불씨 왕관'을 함께 쓴다 */
  drawEliteMark(ctx, e) {
    const size = e.size;
    const zoom = 1;
    ctx.save();
    // 발밑 고리(어두운 바탕 + 금빛 눈금) — 일반 몹에는 없는 표식
    const r = size * 0.52;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = 'rgba(20,8,0,0.55)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + size * 0.2, r, r * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#ffb44d';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + size * 0.2, r, r * 0.42, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,180,77,0.7)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 8; i++) {
      const a = this.t * 0.9 + (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(a) * r * 0.86, e.y + size * 0.2 + Math.sin(a) * r * 0.36);
      ctx.lineTo(e.x + Math.cos(a) * r * 1.06, e.y + size * 0.2 + Math.sin(a) * r * 0.44);
      ctx.stroke();
    }
    // 머리 위 불씨 왕관 — 3개의 작은 조각이 천천히 돈다
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = this.t * 1.6 + (i / 3) * TAU;
      const cx = e.x + Math.cos(a) * size * 0.16;
      const cy = e.y - size * 0.98 + Math.sin(a * 1.7) * 2.5;
      ctx.fillStyle = 'rgba(255,190,90,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 4.5);
      ctx.lineTo(cx + 2.6, cy);
      ctx.lineTo(cx, cy + 4.5);
      ctx.lineTo(cx - 2.6, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** 보스 등장 연출 — 바닥이 갈라지고 어둠이 솟아오르며 보스가 올라온다(공격 판정과 무관한 연출) */
  drawBossEntrance(ctx, b) {
    const k = clamp(1 - b.spawnT / 1.2, 0, 1);
    const size = b.size;
    ctx.save();
    // 균열 — 방사형 6갈래
    ctx.globalAlpha = 0.75 * (1 - k * 0.55);
    ctx.strokeStyle = 'rgba(255,90,50,0.9)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + b.bob;
      const r1 = size * (0.5 + 0.35 * k);
      const r2 = size * (0.75 + 0.5 * k) * (0.8 + 0.2 * Math.sin(i * 3.1));
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(a) * r1, b.y + size * 0.16 + Math.sin(a) * r1 * 0.5);
      ctx.lineTo(b.x + Math.cos(a) * r2, b.y + size * 0.16 + Math.sin(a) * r2 * 0.5);
      ctx.stroke();
    }
    // 검은 소용돌이 + 솟는 불씨
    ctx.globalCompositeOperation = 'lighter';
    const g = this.cachedGrad('bossPortal', () => {
      const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, size * 0.9);
      gr.addColorStop(0, 'rgba(255,110,60,0.65)');
      gr.addColorStop(0.55, 'rgba(120,20,10,0.35)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      return gr;
    });
    ctx.globalAlpha = 0.6 * (1 - k * 0.6);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + size * 0.18, size * 0.95, size * 0.42, 0, 0, TAU);
    ctx.fill();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + this.t * 0.8;
      const rr = size * (0.35 + 0.4 * ((i * 7) % 5) / 5);
      const yy = b.y + size * 0.2 - k * size * (0.5 + ((i * 3) % 4) * 0.18);
      ctx.fillStyle = `rgba(255,${140 + (i * 13) % 60},70,${0.5 * (1 - k * 0.4)})`;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * rr, yy, 2 + (i % 3), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEnemy(ctx, e, game) {
    const size = e.size;
    const bob = Math.sin(e.bob) * (e.boss ? 2.5 : 2);
    const spawnScale = e.spawnT > 0 ? 1 - e.spawnT / 1.2 : 1;
    const bag = e.boss ? bossSheets(e.def.id) : mobSheets(e.def.id);
    const state = this.enemyState(e);
    const sheet = bag ? (bag[state] || bag.walk || bag.idle) : null;
    // 지면 예고(몹 역할) — 스프라이트보다 먼저 그려 발밑에 깔린다
    if (!e.boss) this.drawEnemyTell(ctx, e, game);
    if (e.boss && e.spawnT > 0) this.drawBossEntrance(ctx, e);
    if (!e.boss) this.drawEnemyTrail(ctx, e);
    // 그림자 — 보스는 더 크고 진하게(무게가 읽힌다)
    this.drawShadow(ctx, e.x, e.y + size * 0.28, size * (e.boss ? 0.46 : 0.36), e.boss ? 0.3 : 0.34);
    if (e.boss || e.elite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const col = e.boss ? '#ff5028' : '#ffaa46';
      const r = size * (e.boss ? 1.7 : 1.25);
      ctx.globalAlpha = e.boss ? 0.5 : 0.36;
      ctx.drawImage(glowSprite(col, 128), e.x - r / 2, e.y - r * 0.35, r, r * 0.7);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    if (e.elite) this.drawEliteMark(ctx, e);
    if (sheet) {
      const h = size * (e.boss ? 1.0 : 1.05) * clamp(spawnScale, 0.3, 1);
      const frame = this.enemyFrame(e, bag, state);
      const sprite = this.getSheetSprite(sheet, frame, h);
      const flip = Math.cos(e.angle) < 0 ? -1 : 1;
      // PHASE F — 강한 피해를 받은 순간 몸이 아주 짧게 부풀었다 돌아온다(발끝 기준, 0.15초)
      const pop = 1 + (e.hitPop || 0);
      ctx.save();
      ctx.translate(e.x, e.y + size * 0.26 + bob);
      ctx.scale(flip * pop, pop);
      // 빙결·기절 중에는 몸이 살짝 흔들린다(상태가 '보이고' 움직임이 멈춘 것이 읽힌다)
      if ((e.freezeT || 0) > 0.05) ctx.rotate(Math.sin(this.t * 9 + e.bob) * 0.035);
      else if ((e.stun || 0) > 0.05) ctx.rotate(Math.sin(this.t * 16 + e.bob) * 0.05);
      // 공격 중에는 진행 방향으로 살짝 기운다(준비 → 발동의 무게 이동)
      if (state === 'attack' && !e.boss) ctx.rotate(flip * 0.06);
      if (sprite) ctx.drawImage(sprite.c, -sprite.ax, -sprite.foot, sprite.w, sprite.h);
      ctx.restore();
      this.lastEnemySprite = { state, frame, sheet: sheet.src };
      // PHASE F — 히트 플래시의 세기·지속·색은 이벤트가 정한다(일반/보스/강타/치명타가 갈린다)
      const hfMax = e.hitFlashMax || 0.08;
      const hfPower = e.flashPower === undefined ? 0.6 : e.flashPower;
      const hf = e.hitFlash > 0 ? clamp(e.hitFlash / hfMax, 0, 1) : 0;
      if (hf > 0 && sprite) {
        // 피격 순간 — 스프라이트를 밝게 덧그려 백색 섬광 + 이벤트 색 틴트
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.36 * hf * (0.7 + hfPower * 0.6);
        ctx.translate(e.x, e.y + size * 0.26 + bob);
        ctx.scale(flip * pop, pop);
        ctx.drawImage(sprite.c, -sprite.ax, -sprite.foot, sprite.w, sprite.h);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 0.24 * hf * (0.6 + hfPower);
        ctx.fillStyle = e.hitTint || '#ff5032';
        ctx.beginPath();
        ctx.ellipse(e.x, e.y - size * 0.32, size * 0.33, size * 0.48, 0, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 * hf;
        ctx.strokeStyle = 'rgba(255,230,190,1)';
        ctx.lineWidth = 2.5 * hf + 0.6;
        const hd = e.hitDir === undefined ? 0 : e.hitDir;
        ctx.beginPath();
        ctx.ellipse(e.x + Math.cos(hd) * size * 0.12, e.y - size * 0.34, size * (0.2 + 0.16 * (1 - hf)), size * (0.28 + 0.16 * (1 - hf)), 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (e.flash > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(e.x, e.y - size * 0.3, size * 0.3, size * 0.45, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    } else {
      const img = this.getImg(e.def.img);
      const sprite = img ? this.getSprite(e.def.img, size * (e.boss ? 1 : 1.05)) : null;
      if (sprite) {
        ctx.save();
        ctx.translate(e.x, e.y + size * 0.26 + bob);
        ctx.scale(Math.cos(e.angle) < 0 ? -1 : 1, 1);
        ctx.drawImage(sprite.c, -sprite.w * 0.46, -sprite.h, sprite.w, sprite.h);
        ctx.restore();
      } else {
        ctx.fillStyle = e.boss ? '#8a2a1a' : '#5a3a2a';
        ctx.beginPath();
        ctx.arc(e.x, e.y, size * 0.34, 0, TAU);
        ctx.fill();
      }
    }
    // ---------- v2.8.6 PHASE E: 상태이상 표시(빙결 · 기절 · 둔화는 서로 다른 모양) ----------
    const frozen = (e.freezeT || 0) > 0.05;
    const stunned = !frozen && (e.stun || 0) > 0.05;
    const slowed = (e.slow || 0) > 0.2;
    if (slowed || frozen) {
      // 발밑 고리 — 둔화는 청록 반투명, 빙결은 얼음판
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = frozen ? 0.4 : 0.26;
      ctx.fillStyle = frozen ? STATUS_FX.freeze.shell : STATUS_FX.slow.shell;
      ctx.beginPath();
      ctx.arc(e.x, e.y + size * 0.16, size * 0.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    if (frozen) {
      // 얼음 껍질 — 각진 결정면으로 감싸 '기절'과 확실히 구분한다
      const h = size * 1.05;
      ctx.save();
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = STATUS_FX.freeze.shell;
      ctx.strokeStyle = hexA(STATUS_FX.freeze.color, 0.9);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - h * 0.86);
      ctx.lineTo(e.x + size * 0.3, e.y - h * 0.5);
      ctx.lineTo(e.x + size * 0.25, e.y + size * 0.16);
      ctx.lineTo(e.x, e.y + size * 0.26);
      ctx.lineTo(e.x - size * 0.25, e.y + size * 0.16);
      ctx.lineTo(e.x - size * 0.3, e.y - h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(e.x - size * 0.2, e.y - h * 0.6);
      ctx.lineTo(e.x + size * 0.08, e.y - h * 0.15);
      ctx.lineTo(e.x - size * 0.12, e.y + size * 0.18);
      ctx.stroke();
      ctx.restore();
    } else if (stunned) {
      // 머리 위로 도는 별 — 기절의 고전적 표식(작은 4각 별 3개가 궤도를 돈다)
      //   화면 배율이 작아도(줌 0.5 등) 읽히도록 아이콘 크기에 최소 화면 크기를 둔다
      const zoom = game.zoom || 1;
      const orbitR = Math.max(size * 0.3, 26 / zoom);
      const starR = Math.max(6, 8 / zoom);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + (i / 3) * TAU;
        const sx = e.x + Math.cos(a) * orbitR;
        const sy = e.y - size * 0.86 + Math.sin(a) * orbitR * 0.32;
        this.drawStatusIcon(ctx, 'star', sx, sy, starR, STATUS_FX.stun.color, 0.9);
      }
      ctx.restore();
    }
    if (e.poisonT > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.18 + Math.sin(this.t * 8) * 0.05;
      ctx.fillStyle = '#7dff8a';
      ctx.beginPath();
      ctx.arc(e.x, e.y - size * 0.15, size * 0.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // 상태 아이콘 줄 — 한 눈에 상태를 읽을 수 있게 머리 위에 최대 2개
    const icons = [];
    if (frozen) icons.push(STATUS_FX.freeze);
    else if (stunned) icons.push(STATUS_FX.stun);
    if (slowed) icons.push(STATUS_FX.slow);
    if (icons.length) {
      const zoom = game.zoom || 1;
      const iconS = Math.max(size * 0.16, 13 / zoom); // 화면에서 최소 13px
      const gapI = Math.max(size * 0.34, iconS * 2.1);
      const iy = e.y - size * (frozen || stunned ? 1.16 : 1.02) - (iconS - size * 0.1);
      for (let i = 0; i < Math.min(2, icons.length); i++) {
        this.drawStatusIcon(ctx, icons[i].icon, e.x + (i - (icons.length - 1) / 2) * gapI, iy, iconS, icons[i].color, 0.95);
      }
    }
    // 정예 체력바
    if (e.elite && e.hp < e.maxHp) {
      const w = size * 0.7;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(e.x - w / 2, e.y - size * 0.95, w, 4);
      ctx.fillStyle = '#ffab4d';
      ctx.fillRect(e.x - w / 2, e.y - size * 0.95, w * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
    if (e.boss) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ffce8a';
      ctx.font = `600 ${Math.max(11, size * 0.09)}px "Noto Serif KR", "Noto Serif CJK KR", serif`;
      ctx.textAlign = 'center';
      ctx.fillText(e.def.name, e.x, e.y - size * 0.82);
      ctx.restore();
    }
  }

  /**
   * 플레이어 애니메이션 상태 — 우선순위: 사망 > 피격 > 공격/시전 > 이동 > 대기.
   *
   * 자동 공격 게임이라 '이동'과 '공격'이 동시에 성립한다. 상·하체 분리 합성은 무기 궤적이
   * 낮게 지나가는 프레임(광전사 강타·추적자 사격)에서 무기를 잘라 먹어 오히려 어색해지므로,
   *   · 상태는 위 우선순위로 하나만 그린다(겹쳐 그리지 않는다)
   *   · 걷기 위상(p.walkPhase)은 상태와 무관하게 계속 흐른다 → 공격이 끝나면 다리 자세가 이어져 끊기지 않는다
   *   · 모든 상태가 같은 골반 앵커(ax)·발끝(foot)을 공유한다 → 상태가 바뀌어도 캐릭터가 튀지 않는다
   *   · 달리며 공격할 때는 진행 방향으로 3° 기울여 '달리며 휘두르는' 인상을 준다
   * 라는 규칙으로 정리했다.
   */
  heroAnimState(p) {
    if ((p.deathT || 0) > 0 || p.hp <= 0) return 'death';
    if (p.hurtT > HURT_TOTAL - HIT_HOLD) return 'hit';
    if ((p.atkT || 0) > 0) return 'attack';
    if (p.moving) return 'walk';
    return 'idle';
  }

  /** 상태 안에서의 프레임 — 걷기는 위상, 나머지는 상태 경과 시간으로 고른다 */
  heroAnimFrame(sheet, p, state) {
    if (state === 'walk') {
      const w = Math.floor(p.walkPhase || 0);
      return ((w % sheet.n) + sheet.n) % sheet.n;
    }
    const fps = SHEET_FPS[state] || 8;
    let t = 0;
    if (state === 'death') t = p.deathT || 0;
    else if (state === 'hit') t = HURT_TOTAL - p.hurtT;
    else if (state === 'attack') t = ATTACK_HOLD - (p.atkT || 0);
    else t = p.idleTime || 0;
    const k = Math.floor(t * fps);
    // 공격·피격·사망은 마지막 프레임에서 멈춘다(순환하지 않는다)
    if (state === 'attack' || state === 'hit' || state === 'death') return Math.max(0, Math.min(sheet.n - 1, k));
    return ((k % sheet.n) + sheet.n) % sheet.n;
  }

  /** 상태 시트 중 실제로 로드된 것 — 없으면 걷기 → 대기 순으로 자연 폴백 */
  pickSheet(bag, state) {
    const order = [state, state === 'death' ? 'hit' : null, 'walk', 'idle'].filter(Boolean);
    for (const k of order) {
      const sh = bag[k];
      if (sh && this.imgMap[sh.src]) return { state: k, sheet: sh };
    }
    return null;
  }

  /** 직업 캐릭터 그리기 — 상태 시트(활성 3직업) 또는 레거시 4프레임 걷기(비활성 직업) */
  drawHeroSprite(ctx, p, hero) {
    const breathe = p.moving ? 0 : Math.sin((p.idleTime || 0) * 3);
    const stride = p.moving ? Math.abs(Math.sin(p.walkPhase * Math.PI * 0.5)) : 0;
    const bob = p.moving ? -stride * 2.4 : breathe * 0.9;
    const state0 = this.heroAnimState(p);
    // 피격 직후엔 피격 자세를 보여 주고, 그 뒤에 무적 깜빡임을 켠다(자세가 가려지지 않게)
    const hurtElapsed = HURT_TOTAL - p.hurtT;
    const blink = p.invuln > 0 && p.hurtT > 0 && hurtElapsed > HIT_HOLD && Math.floor(this.t * 26) % 2 === 0;
    if (blink) return;
    this.lastPlayerState = state0;
    const bag = heroSheets(hero.id);
    const pick = bag && this.pickSheet(bag, state0);
    const fx = p.facing < 0 ? -1 : 1;
    if (pick) {
      const { state, sheet } = pick;
      const frame = this.heroAnimFrame(sheet, p, state);
      const sprite = this.getSheetSprite(sheet, frame, SPRITE_DRAW_H);
      if (sprite) {
        this.lastPlayerMode = state;
        this.lastWalkFrame = frame;
        this.lastSheet = { src: sheet.src, state, frame, n: sheet.n, w: sprite.w, h: sprite.h };
        if (state === 'idle') {
          this.lastBreath = breathe;
          // 검증용 — 대기 스프라이트의 실체(전신 여부·발끝 기준)를 들여다볼 수 있게 캔버스까지 노출
          this.lastIdleSheet = { src: sheet.src, frame, w: sprite.w, h: sprite.h, footY: sprite.foot, c: sprite.c };
        }
        ctx.save();
        ctx.translate(p.x, p.y + 8 + bob);
        if (state === 'attack' && p.moving) ctx.rotate(fx * 0.05);
        ctx.scale(fx, state === 'idle' ? 1 + breathe * 0.014 : 1);
        ctx.drawImage(sprite.c, -sprite.ax, -sprite.foot, sprite.w, sprite.h);
        ctx.restore();
        return;
      }
    }
    // ---- 레거시: 비활성 직업(성기사·강령술사) 4프레임 걷기 시트 ----
    const walkImg = this.getImg(this.walkSrc(hero));
    if (p.moving && walkImg) {
      const frame = Math.floor(((p.walkPhase % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES);
      this.lastPlayerMode = 'walk';
      this.lastWalkFrame = frame;
      const sprite = this.getWalkSprite(this.walkSrc(hero), frame, 124);
      if (sprite) {
        ctx.save();
        ctx.translate(p.x, p.y + 8 + bob);
        ctx.scale(fx, 1);
        ctx.drawImage(sprite.c, -sprite.cx, -sprite.footY, sprite.w, sprite.h);
        ctx.restore();
      }
      return;
    }
    if (walkImg) {
      this.lastPlayerMode = 'idle-walk';
      this.lastWalkFrame = WALK_IDLE_FRAME;
      this.lastBreath = breathe;
      const sprite = this.getWalkSprite(this.walkSrc(hero), WALK_IDLE_FRAME, 124);
      if (sprite) {
        this.lastIdleSheet = { src: this.walkSrc(hero), frame: WALK_IDLE_FRAME, w: sprite.w, h: sprite.h, footY: sprite.footY };
        ctx.save();
        ctx.translate(p.x, p.y + 8 + bob);
        ctx.scale(fx, 1 + breathe * 0.014);
        ctx.drawImage(sprite.c, -sprite.cx, -sprite.footY, sprite.w, sprite.h);
        ctx.restore();
      }
      return;
    }
    const img = this.getImg(hero.img);
    if (img) {
      this.lastPlayerMode = 'idle';
      this.lastBreath = breathe;
      const sprite = this.getSprite(hero.img, 92);
      ctx.save();
      ctx.translate(p.x, p.y + 8 + bob);
      ctx.scale(fx, 1 + breathe * 0.014);
      if (sprite) ctx.drawImage(sprite.c, -sprite.w * 0.45, -sprite.h, sprite.w, sprite.h);
      ctx.restore();
      return;
    }
    ctx.fillStyle = hero.aura;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 10, 16, 0, TAU);
    ctx.fill();
  }

  drawPlayer(ctx, game) {
    const p = game.player;
    const hero = game.hero;
    const stride = p.moving ? Math.abs(Math.sin(p.walkPhase * Math.PI * 0.5)) : 0;
    const breathe = p.moving ? 0 : Math.sin((p.idleTime || 0) * 3);
    // 오라 + 횃불빛
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glowSprite(hero.aura, 128), p.x - 74, p.y - 52, 148, 104);
    ctx.globalAlpha = 1;
    ctx.restore();
    // 보폭에 맞춰 그림자가 늘었다 줄었다
    const shadowW = 26 * (1 + stride * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 6, shadowW, shadowW * 0.38, 0, 0, TAU);
    ctx.fill();
    // 이동 잔상
    if (p.moving) {
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = hero.aura;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(p.x - p.vx * 0.02 * (i + 1), p.y - p.vy * 0.02 * (i + 1) + 4, 10, 4, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    this.drawHeroSprite(ctx, p, hero);
    if (p.hurtT > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.18;
      ctx.drawImage(glowSprite('#ff3b3b', 128), p.x - 45, p.y - 80, 90, 100);
      ctx.restore();
    }
    // 발밑 잔불 — 달릴 때 살짝 튀는 불티
    if (p.moving) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22 + stride * 0.18;
      ctx.fillStyle = hexA(hero.aura, 0.5);
      ctx.beginPath();
      ctx.ellipse(p.x - p.facing * 6, p.y + 7, 13 + stride * 4, 5 + stride * 2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // 회복 이펙트
    if (p.healFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.healFlash * 0.5;
      ctx.fillStyle = '#7dff9b';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 30, 26, 44, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // 발밑 체력바 — 그림자 아래, 캐릭터 발끝 바로 밑 (사망 연출 중에는 그리지 않는다)
    if (this.heroAnimState(p) !== 'death') this.drawPlayerHpBar(ctx, p);
  }

  // 플레이어 위쪽 재그리기 — 스프라이트와 체력바만(오라·그림자 중복 없이)
  drawPlayerOverlay(ctx, game) {
    const p = game.player;
    const hero = game.hero;
    if (!p || !hero) return;
    this.drawHeroSprite(ctx, p, hero);
    if (this.heroAnimState(p) !== 'death') this.drawPlayerHpBar(ctx, p);
  }

  roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // 캐릭터 발밑 체력바 — 초록(60% 초과) → 주황(30~60%) → 빨강(30% 이하)
  drawPlayerHpBar(ctx, p) {
    const w = 42;
    const h = 7;
    const x = p.x - w / 2;
    const y = p.y + 18;
    const k = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
    const col = k > 0.6 ? ['#37b45c', '#8dffa8'] : k > 0.3 ? ['#c8821c', '#ffc15c'] : ['#8f1a14', '#ff5a4a'];
    ctx.save();
    // 바탕 + 테두리
    this.roundRectPath(ctx, x - 1.5, y - 1.5, w + 3, h + 3, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,186,0.4)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // 현재 체력
    const inner = w - 2;
    const fillW = inner * k;
    if (fillW > 0.4) {
      const g = ctx.createLinearGradient(x, y, x, y + h - 2);
      g.addColorStop(0, col[1]);
      g.addColorStop(1, col[0]);
      this.roundRectPath(ctx, x, y, fillW, h - 2, 2.5);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
    // 검증용으로 마지막으로 그린 체력바의 기하·값을 남긴다
    this.lastHpBar = { x: +x.toFixed(1), y: +y.toFixed(1), w, h: h - 2, pct: +(k * 100).toFixed(1), color: col[0] };
  }

  // 발밑 먼지 — 캐릭터 뒤 레이어
  drawDust(ctx, game, view) {
    const list = game.particles;
    if (!list || !list.length) return;
    const stride = strideFor(this.q.dust);
    if (!stride) return;
    ctx.save();
    for (let i = 0; i < list.length; i++) {
      if (stride > 1 && i % stride) continue;
      const pt = list[i];
      if (pt.type !== 'dust') continue;
      if (!this.inView(view, pt.x, pt.y, 50)) continue;
      const k = clamp(pt.t / pt.life, 0, 1);
      const a = (1 - k) * (pt.a || 0.3);
      if (a <= 0.005) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      const r = pt.r * (1 + k * 1.9);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r, r * 0.58, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // 피격 파편 · 화면 파티클 — 캐릭터 위 레이어
  drawParticles(ctx, game, view) {
    const list = game.particles;
    if (!list || !list.length) return;
    const audit = this.drawAudit;
    if (audit) audit.particlesTotal += list.length;
    const stride = strideFor(this.q.particles);
    if (!stride) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    let drawn = 0;
    for (let i = 0; i < list.length; i++) {
      // QUALITY — 그리는 개수만 줄인다(파티클 생성·감쇠는 game.js 가 이미 진행했다)
      if (stride > 1 && i % stride) continue;
      const pt = list[i];
      if (pt.type === 'dust') continue;
      if (!this.inView(view, pt.x, pt.y, 60)) continue;
      const k = clamp(pt.t / pt.life, 0, 1);
      const a = 1 - k;
      if (a <= 0.01) continue;
      ctx.globalAlpha = a * (pt.a || 0.9);
      ctx.fillStyle = pt.color;
      if (pt.type === 'shard') {
        // 파편은 회전한 직사각형 — 변환은 이 경우에만 건다(원은 좌표로 바로 그린다)
        const ang = pt.ang || 0;
        if (ang) {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(ang);
          ctx.fillRect(-pt.len * 0.5, -pt.r * 0.5, pt.len, pt.r);
          ctx.restore();
        } else {
          ctx.fillRect(pt.x - pt.len * 0.5, pt.y - pt.r * 0.5, pt.len, pt.r);
        }
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * (1 + k * 0.6), 0, TAU);
        ctx.fill();
      }
      drawn++;
    }
    if (audit) audit.particlesDrawn += drawn;
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawEffects(ctx, game, view) {
    const list = game.effects;
    if (!list || !list.length) return;
    // ---------- v2.8.6 PHASE E: 연출 예산 / PHASE J: 품질별 예산 ----------
    // ① 한 프레임에 그리는 개체 수를 품질 예산(낮음 44 · 보통 120 · 높음 120) 으로 제한(낮은 우선순위부터 생략)
    // ② 플레이어 중심을 덮는 큰 이펙트는 불투명도를 낮춰 시야를 가리지 않는다
    const BUDGET = this.q.effectBudget;
    const lowCap = Math.round(BUDGET * this.q.effectLowFrac);
    // 프레임마다 Set 을 새로 만들지 않는다(GC 압력) — 비우고 다시 쓴다
    const skip = this._skipSet;
    skip.clear();
    const audit = this.drawAudit;
    if (audit) audit.effectsTotal += list.length;
    let kept = 0;
    let expl = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      const low = e.type === 'spark' || e.type === 'dust';
      if (kept >= BUDGET || (low && kept >= lowCap)) {
        skip.add(e);
        continue;
      }
      // 폭발은 반경이 커서 여러 개가 겹치면 화면을 덮는다 — 품질별 상한(보통 3 · 낮음 2)
      if (e.type === 'explosion') {
        if (expl >= this.q.explosionCap) {
          skip.add(e);
          continue;
        }
        expl++;
      }
      kept++;
    }
    let maxCenter = 0;
    const px = game.player ? game.player.x : null;
    const py = game.player ? game.player.y : null;
    let drawnCount = 0;
    for (const e of list) {
      if (skip.has(e)) continue;
      drawnCount++;
      if (e.x !== undefined && !this.inView(view, e.x, e.y, (e.radius || 200) + 80)) continue;
      // 예약 효과(연속 강타) — delay 전에는 그리지 않는다
      if (e.delay && e.t < e.delay) continue;
      const k = clamp(e.t / e.life, 0, 1);
      let fade = 1 - k;
      // 시야 보호 — 반경 110 이상이 플레이어 중심 반경 64를 덮으면 불투명도를 절반으로
      const reach = e.radius || e.to || e.size || 0;
      if (px !== null && reach > 110 && Math.hypot(e.x - px, e.y - py) < FX.centerGuardRadius) {
        fade *= 0.5;
        // 실제로 칠하는 가장 진한 채우기(0.55 * fade)의 상한을 기록한다 — 검증은 이 값으로 판정한다
        maxCenter = Math.max(maxCenter, Math.min(FX.centerGuardAlpha, 0.55 * fade));
      }
      if (e.type === 'cast') {
        this.drawCastFx(ctx, e, k, fade, game);
        continue;
      }
      if (e.type === 'hitMark') {
        this.drawHitMark(ctx, e, k, fade);
        continue;
      }
      // ---------- PHASE F 전투 피드백 3종 ----------
      if (e.type === 'combatRipple') {
        // 타격 링 — 맞은 자리에서 짧게 퍼지는 타원 링(이벤트마다 반지름·색이 다르다)
        const r = (e.r || 20) * (0.35 + k * 0.9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(e.color || '#fff1d6', (e.a || 0.3) * fade);
        ctx.lineWidth = (e.width || 2) * (1 - k) + 0.6;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, r, r * 0.62, 0, 0, TAU);
        ctx.stroke();
        // 맞은 방향으로 짧은 4점 섬광 — 링만으로는 '어디서 맞았는지'가 약하다
        if (e.dir !== undefined) {
          ctx.strokeStyle = hexA(e.color || '#fff1d6', (e.a || 0.3) * 0.8 * fade);
          ctx.lineWidth = 1.4 * fade + 0.5;
          for (const o of [-0.5, 0, 0.5]) {
            const a = e.dir + o;
            ctx.beginPath();
            ctx.moveTo(e.x + Math.cos(a) * r * 0.55, e.y + Math.sin(a) * r * 0.34);
            ctx.lineTo(e.x + Math.cos(a) * r * 1.15, e.y + Math.sin(a) * r * 0.72);
            ctx.stroke();
          }
        }
        ctx.restore();
        continue;
      }
      if (e.type === 'groundShock') {
        // 지면 충격 — 강타·처형·정예/보스 처치·레벨업이 땅에 남기는 고리 + 방사 눈금
        const r = (e.r || 60) * (0.25 + k * 0.85);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) {
          ctx.strokeStyle = hexA(e.color || '#ffd08a', (e.a || 0.4) * (0.55 - i * 0.2) * fade);
          ctx.lineWidth = (3 - i) * (1 - k) + 0.8;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, r * (1 - i * 0.16), r * (1 - i * 0.16) * 0.55, 0, 0, TAU);
          ctx.stroke();
        }
        const ticks = e.ticks || 8;
        ctx.strokeStyle = hexA(e.color || '#ffd08a', (e.a || 0.4) * 0.5 * fade);
        ctx.lineWidth = 1.6 * fade + 0.5;
        for (let i = 0; i < ticks; i++) {
          const a = (i / ticks) * TAU + 0.2;
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * r * 0.82, e.y + Math.sin(a) * r * 0.45);
          ctx.lineTo(e.x + Math.cos(a) * r * 1.02, e.y + Math.sin(a) * r * 0.56);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      if (e.type === 'swingAfter') {
        // 공격 잔상 — 때린 방향으로 남는 2~3겹 호(강한 공격·치명타·처형만)
        const dx = e.tx - e.x;
        const dy = e.ty - e.y;
        const R = Math.hypot(dx, dy) || 1;
        const base = Math.atan2(dy, dx);
        const arcs = e.arcs || 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < arcs; i++) {
          const t = arcs > 1 ? i / (arcs - 1) : 0;
          const rr = R * (0.55 + 0.42 * t) * (0.9 + k * 0.2);
          ctx.strokeStyle = hexA(e.color || '#ffd08a', (0.40 - 0.10 * i) * fade);
          ctx.lineWidth = (e.width || 3) * (1 - t * 0.35) * (1 - k) + 0.6;
          ctx.beginPath();
          ctx.arc(e.x, e.y, rr, base - 0.58 + 0.1 * i, base + 0.58 + 0.1 * i);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      if (e.type === 'executeFlash') {
        // 처형 — 섬광이 아니라 주위가 한 번 어두워지는 원 + 세로 칼날
        ctx.save();
        const R = (e.radius || 40) * 2.2;
        const g = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, R);
        g.addColorStop(0, `rgba(10,0,2,${0.32 * fade})`);
        g.addColorStop(0.7, `rgba(30,0,6,${0.18 * fade})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(e.x, e.y, R, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(e.color || '#ffd6a0', 0.85 * fade);
        ctx.lineWidth = 3 * fade + 1;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - e.radius * 2.4);
        ctx.lineTo(e.x, e.y + e.radius * 1.1);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (e.type === 'explosion') {
        this.vis('explosion', e.src || 'explode', e.x, e.y, e.radius || 80);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // 그리는 반지름의 최대치 = 실제 피해 반경(연출이 판정보다 커지지 않게)
        const r = (e.radius || 80) * (0.35 + k * 0.65);
        const gr = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r);
        // 코어만 밝게, 바깥은 옅게 — 여러 발이 겹쳐도 화면이 주황 안개로 덮이지 않게
        gr.addColorStop(0, `rgba(255,250,214,${0.5 * fade})`);
        gr.addColorStop(0.28, hexA(e.color, 0.26 * fade));
        gr.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(e.color, 0.8 * fade);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.stroke();
        // 파편
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + e.t * 2;
          const rr = r * (0.4 + k * 0.55);
          ctx.fillStyle = `rgba(255,190,120,${fade})`;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr * 0.65, 2.5 * fade + 1, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'ring' || e.type === 'holyRing' || e.type === 'shockRing') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const from = e.from || 10;
        const to = (e.to || e.radius || 200) * (0.5 + k * 0.7);
        ctx.strokeStyle = hexA(e.color, 0.8 * fade);
        ctx.lineWidth = (e.type === 'holyRing' ? 7 : 4) * fade + 1;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, lerp(from, to, k), lerp(from, to, k) * 0.62, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'slash') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r0 = (e.radius || 100) * (0.35 + k * 0.75);
        const a0 = e.angle - e.arc / 2;
        const a1 = e.angle + e.arc / 2;
        const sg = ctx.createRadialGradient(e.x, e.y, r0 * 0.15, e.x, e.y, r0);
        sg.addColorStop(0, hexA(e.color, 0.05 * fade));
        sg.addColorStop(0.7, hexA(e.color, 0.5 * fade));
        sg.addColorStop(1, `rgba(255,255,240,${0.85 * fade})`);
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, r0, a0, a1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = hexA(e.color, 0.9 * fade);
        ctx.lineWidth = 3 * fade + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r0, a0, a1);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'warcry') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          const rr = (e.radius || 160) * (0.35 + k * 0.75 + i * 0.12);
          ctx.strokeStyle = hexA(e.color, (0.5 - i * 0.13) * fade);
          ctx.lineWidth = (5 - i) * fade + 1;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, rr, rr * 0.7, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.strokeStyle = hexA(e.color, 0.4 * fade);
        ctx.lineWidth = 2;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          const r1 = e.radius * (0.4 + k * 0.4);
          const r2 = e.radius * (0.55 + k * 0.45);
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1 * 0.7);
          ctx.lineTo(e.x + Math.cos(a) * r2, e.y + Math.sin(a) * r2 * 0.7);
          ctx.stroke();
        }
        ctx.restore();
      } else if (e.type === 'pillar') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pw = (e.radius || 60) * (0.75 + Math.sin(e.t * 30) * 0.12);
        const pg2 = ctx.createLinearGradient(e.x, e.y - 520, e.x, e.y + 20);
        pg2.addColorStop(0, hexA(e.color, 0));
        pg2.addColorStop(0.45, hexA(e.color, 0.55 * fade));
        pg2.addColorStop(1, `rgba(255,255,250,${0.9 * fade})`);
        ctx.fillStyle = pg2;
        ctx.fillRect(e.x - pw * 0.42, e.y - 520, pw * 0.84, 540);
        ctx.fillStyle = hexA(e.color, 0.25 * fade);
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, pw, pw * 0.4, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,240,${0.85 * fade})`;
        ctx.lineWidth = 3 * fade + 1;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, pw * (0.6 + k * 0.5), pw * (0.24 + k * 0.2), 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'corpseBurst') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cr = (e.radius || 90) * (0.3 + k * 0.85);
        const cg = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, cr);
        cg.addColorStop(0, `rgba(255,220,220,${0.55 * fade})`);
        cg.addColorStop(0.5, hexA(e.color, 0.45 * fade));
        cg.addColorStop(1, 'rgba(90,0,0,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(e.x, e.y, cr, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(240,230,210,${0.75 * fade})`;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + 0.6;
          const rr2 = cr * (0.5 + (i % 3) * 0.2);
          ctx.fillRect(e.x + Math.cos(a) * rr2, e.y + Math.sin(a) * rr2 * 0.8, 3.4, 3.4);
        }
        ctx.restore();
      } else if (e.type === 'frostField') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(e.color, 0.3 * fade);
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, (e.radius || 120) * (0.98 + Math.sin(e.t * 3) * 0.02), (e.radius || 120) * 0.86, 0, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (e.type === 'bolt') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(e.color, fade);
        ctx.lineWidth = (e.width || 3) * fade + 1;
        ctx.shadowColor = e.color;
        ctx.shadowBlur = 18;
        ctx.lineJoin = 'round';
        for (let pass = 0; pass < 2; pass++) {
          ctx.beginPath();
          const pts = e.points;
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            const mx = (a.x + b.x) / 2 + (Math.sin(i * 12.9 + e.t * 60) * 14);
            const my = (a.y + b.y) / 2 + (Math.cos(i * 7.3 + e.t * 50) * 10);
            ctx.quadraticCurveTo(mx, my, b.x, b.y);
          }
          ctx.stroke();
          ctx.lineWidth = Math.max(1, (e.width || 3) * 0.4 * fade);
          ctx.strokeStyle = 'rgba(255,255,255,' + 0.75 * fade + ')';
        }
        ctx.restore();
      } else if (e.type === 'hammerSlam') {
        // 고대의 망치 — 두꺼운 호 + 착지 충격(일반 베기(slash)와 구분되는 '무거운' 강타)
        this.vis('hammerSlam', e.src || 'hammerOfAncients', e.x, e.y, e.radius, { arc: e.arc, angle: e.angle });
        const kk = clamp((e.t - (e.delay || 0)) / Math.max(0.001, e.life - (e.delay || 0)), 0, 1);
        const f = 1 - kk;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const R = (e.radius || 150) * (0.72 + kk * 0.3);
        const a0 = e.angle - e.arc / 2;
        const a1 = e.angle + e.arc / 2;
        // 안쪽 기운 — 채우지 않고 은은하게(흰색으로 뜨지 않게)
        const gr = ctx.createRadialGradient(e.x, e.y, R * 0.25, e.x, e.y, R);
        gr.addColorStop(0, hexA(e.color, 0));
        gr.addColorStop(0.72, hexA(e.color, 0.18 * f));
        gr.addColorStop(1, hexA(e.color, 0.04 * f));
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, R, a0, a1);
        ctx.closePath();
        ctx.fill();
        // 망치 머리 궤적 — 두꺼운 색 호
        ctx.strokeStyle = hexA(e.color, 0.8 * f);
        ctx.lineWidth = 13 * f + 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(e.x, e.y, R, a0, a1);
        ctx.stroke();
        // 그 안의 흰 심 — 앞전만 밝게
        ctx.strokeStyle = `rgba(255,248,232,${0.55 * f * (0.5 + kk * 0.5)})`;
        ctx.lineWidth = 2.6 * f + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, R * 0.98, a0 + 0.06, a1 - 0.06);
        ctx.stroke();
        // 착지 지점 먼지·파편
        for (let i = 0; i < 6; i++) {
          const aa = a0 + 0.12 + (i / 5) * (e.arc - 0.24);
          const rr = R * (0.93 + (i % 2) * 0.05);
          ctx.fillStyle = `rgba(214,178,128,${0.5 * f})`;
          ctx.beginPath();
          ctx.ellipse(e.x + Math.cos(aa) * rr, e.y + Math.sin(aa) * rr * 0.7, 7 * (0.4 + kk), 4 * (0.4 + kk), aa, 0, TAU);
          ctx.fill();
        }
        // 바깥 충격 테 — 강타가 지나간 자리
        ctx.strokeStyle = hexA(e.color, 0.3 * f);
        ctx.lineWidth = 2 * f + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, R * 1.08, a0, a1);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'frostNova') {
        // v2.8.3 파열 — 자기 중심에서 사방으로 퍼지는 서릿조각 + 6갈래 눈송이 테
        this.vis('frostNova', e.src || 'frostburst', e.x, e.y, e.radius);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const R = (e.radius || 160) * (0.28 + kk * 0.72);
        const col = e.color || '#a8e4ff';
        const ng = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, R);
        ng.addColorStop(0, `rgba(226,250,255,${0.55 * f})`);
        ng.addColorStop(0.55, hexA(col, 0.3 * f));
        ng.addColorStop(1, 'rgba(60,120,220,0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, R, R * 0.66, 0, 0, TAU);
        ctx.fill();
        // 6갈래 서릿조각(각 갈래는 3단)
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.26;
          const len = R * (0.72 + (i % 2) * 0.28);
          ctx.strokeStyle = hexA(col, 0.85 * f);
          ctx.lineWidth = 3.2 * f + 1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * R * 0.12, e.y + Math.sin(a) * R * 0.12 * 0.7);
          ctx.lineTo(e.x + Math.cos(a) * len, e.y + Math.sin(a) * len * 0.7);
          ctx.stroke();
          for (const sgn of [-1, 1]) {
            const ba = a + sgn * 0.6;
            const bl = len * 0.34;
            ctx.lineWidth = 1.8 * f + 0.6;
            ctx.beginPath();
            ctx.moveTo(e.x + Math.cos(a) * len * 0.62, e.y + Math.sin(a) * len * 0.62 * 0.7);
            ctx.lineTo(e.x + Math.cos(ba) * (len * 0.62 + bl), e.y + Math.sin(ba) * (len * 0.62 + bl) * 0.7);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (e.type === 'hydraSpit') {
        // v2.8.3 불씨뱀 발사 불티 — 입에서 뻗는 짧은 화염 쐐기
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle || 0);
        ctx.fillStyle = hexA(e.color || '#ffb066', 0.7 * f);
        ctx.beginPath();
        ctx.moveTo(0, -5 * f - 1);
        ctx.lineTo(20 + 10 * kk, 0);
        ctx.lineTo(0, 5 * f + 1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = `rgba(255,244,214,${0.85 * f})`;
        ctx.beginPath();
        ctx.arc(2, 0, 3.4 * (1 - kk * 0.5), 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (e.type === 'stompWave') {
        // 발 구르기 — 지면을 따라 퍼지는 납작한 이중 파형 + 가장자리 먼지
        this.vis('stompWave', e.src || 'groundStomp', e.x, e.y, e.to);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const rr = lerp(e.from || 14, e.to || 180, kk);
        ctx.strokeStyle = hexA(e.color, 0.75 * f);
        ctx.lineWidth = (e.last ? 7 : 5) * f + 1;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, rr, rr * 0.5, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = hexA(e.color, 0.35 * f);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, rr * 0.66, rr * 0.33, 0, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + (e.x % 1);
          ctx.fillStyle = `rgba(196,164,120,${0.45 * f})`;
          ctx.beginPath();
          ctx.ellipse(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr * 0.5, 5 * (0.4 + kk), 3 * (0.4 + kk), a, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'quakeBurst') {
        // 대지 강타 폭발 — 납작한 황토색 기둥과 파편(투사체 폭발과 다른 지면 느낌)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const R = (e.radius || 70) * (0.35 + kk * 0.65);
        this.vis('quakeBurst', e.src, e.x, e.y, e.radius || 70);
        const gr = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, R);
        gr.addColorStop(0, `rgba(255,238,196,${0.75 * f})`);
        gr.addColorStop(0.45, hexA(e.color || '#c9965a', 0.5 * f));
        gr.addColorStop(1, 'rgba(90,56,24,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, R, R * 0.62, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(118,78,40,${0.7 * f})`;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + 0.4;
          const rr = R * (0.4 + (i % 3) * 0.22);
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr * 0.55, 3.4 * f + 1.4, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'quakeLine') {
        // 대지 강타 예고 — 발밑에서 전방으로 갈라지는 귀열선
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        ctx.strokeStyle = hexA(e.color || '#c9965a', 0.7 * f);
        ctx.lineWidth = 3 * f + 1;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        const seg = 6;
        for (let i = 1; i <= seg; i++) {
          const t2 = i / seg;
          const px = lerp(e.x, e.x2, t2);
          const py = lerp(e.y, e.y2, t2);
          const off = Math.sin(i * 2.3) * 9 * (1 - t2 * 0.4);
          ctx.lineTo(px + Math.cos(e.angle + Math.PI / 2) * off, py + Math.sin(e.angle + Math.PI / 2) * off * 0.7);
        }
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'thrust') {
        // 결정타 — 한 점으로 꿉는 얇은 일자 궤적과 끝점 충격
        this.vis('thrust', e.src, e.x, e.y, e.radius || Math.hypot(e.x2 - e.x, e.y2 - e.y), { arc: e.arc });
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const lg = ctx.createLinearGradient(e.x, e.y, e.x2, e.y2);
        lg.addColorStop(0, hexA(e.color, 0.1 * f));
        lg.addColorStop(0.45, hexA(e.color, 0.85 * f));
        lg.addColorStop(1, `rgba(255,250,225,${0.95 * f})`);
        ctx.strokeStyle = lg;
        ctx.lineWidth = 11 * f + 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - 6);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        // 중심의 흰 심 — 한 점으로 꿿히는 선
        ctx.strokeStyle = `rgba(255,252,240,${0.9 * f})`;
        ctx.lineWidth = 3 * f + 1;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - 6);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        if (e.hit) {
          ctx.fillStyle = `rgba(255,240,200,${0.85 * f})`;
          ctx.beginPath();
          ctx.arc(e.x2, e.y2, 12 * (0.4 + kk), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'executeMark') {
        // 결정타 처치 → 대기 초기화 표시 — 시전자 발밑의 얇은 금빛 고리
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        ctx.strokeStyle = hexA(e.color, 0.8 * f);
        ctx.lineWidth = 2.5 * f + 1;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, (e.radius || 46) * (0.6 + kk * 0.7), (e.radius || 46) * (0.3 + kk * 0.35), 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'executeBurst') {
        // 처형 — 세로로 내리꽃는 한 칼날과 붉은 섬광
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const R = (e.radius || 44) * (0.4 + kk * 0.9);
        const gr = ctx.createRadialGradient(e.x, e.y - 10, 2, e.x, e.y - 10, R);
        gr.addColorStop(0, `rgba(255,245,225,${0.9 * f})`);
        gr.addColorStop(0.5, hexA(e.color || '#ffb070', 0.55 * f));
        gr.addColorStop(1, 'rgba(120,20,10,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(e.x, e.y - 10, R, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,250,235,${0.9 * f})`;
        ctx.lineWidth = 4 * f + 1;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - 10 - R * 1.4);
        ctx.lineTo(e.x, e.y - 10 + R * 0.8);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'arrowImpact') {
        // 화살비 낙하 명중 — 바닥에 퍼지는 작은 먼지 고리(낙하 지점 = 피해 지점)
        this.vis('arrowImpact', e.src, e.x, e.y, e.radius);
        const kk = clamp(e.t / e.life, 0, 1);
        const f = 1 - kk;
        const R = e.radius || 30;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = hexA(e.color || '#b9e0ff', 0.8 * f);
        ctx.lineWidth = 2 * f + 1;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, R * (0.35 + kk), R * (0.35 + kk) * 0.55, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,250,230,${0.7 * f})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 4 * (1 - kk) + 1.5, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + 0.4;
          ctx.strokeStyle = hexA(e.color || '#b9e0ff', 0.5 * f);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * R * 0.55 * kk, e.y + Math.sin(a) * R * 0.38 * kk);
          ctx.lineTo(e.x + Math.cos(a) * R * 0.95 * kk, e.y + Math.sin(a) * R * 0.6 * kk);
          ctx.stroke();
        }
        ctx.restore();
      } else if (e.type === 'spark') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = hexA(e.color, fade);
        for (let i = 0; i < (e.n || 4); i++) {
          const a = (i / (e.n || 4)) * TAU + e.t * 12;
          const r = 4 + k * 16;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, 1.6 * fade + 3 * fade, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'death') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r = (e.size || 40) * (0.3 + k * 0.9);
        const gr = ctx.createRadialGradient(e.x, e.y - 10, 2, e.x, e.y - 10, r);
        gr.addColorStop(0, `rgba(180,90,50,${0.5 * fade})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(e.x, e.y - 10, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(60,40,30,${0.35 * fade})`;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + 1;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(a) * r * 0.7, e.y - 10 + Math.sin(a) * r * 0.5, 4 * fade + 2, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.type === 'levelPulse' || e.type === 'evolveBurst' || e.type === 'chestBurst' || e.type === 'bossArrive' || e.type === 'gemSpark' || e.type === 'hurtBurst') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const maxR = e.type === 'evolveBurst' ? 260 : e.type === 'bossArrive' ? 320 : e.type === 'chestBurst' ? 130 : 90;
        const r = maxR * (0.2 + k * 0.9);
        const gr = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r);
        gr.addColorStop(0, hexA(e.color, 0.55 * fade));
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(e.color, 0.7 * fade);
        ctx.lineWidth = 3 * fade + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'poisonBurst') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r = e.radius * (0.45 + k * 0.55);
        this.vis('poisonBurst', e.src, e.x, e.y, e.radius);
        const gr = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r);
        gr.addColorStop(0, `rgba(140,255,150,${0.5 * fade})`);
        gr.addColorStop(1, 'rgba(30,120,40,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, r, r * 0.65, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    // 검증용 진단(가독성): 그린 개수·생략 개수·중심 최대 불투명도
    this.lastFxAudit = { total: list.length, drawn: kept, skipped: skip.size, centerAlpha: +maxCenter.toFixed(3), budget: BUDGET, level: this._quality };
    if (audit) audit.effectsDrawn += drawnCount;
  }

  // ---------- v2.8.6 PHASE E: 무기별 시전 표식 ----------
  // 같은 '플레이어 공격' 문법(청록 테두리 + 흰 심)을 공유하면서, 무기마다 다른 모양으로 갈린다.
  // ==================================================================================
  // PROJECT 3 PHASE E — 무기 아트 레이어 (그리기 전용)
  //   사양은 fx.js WEAPON_ART 한 곳에 있고, 여기서는 그 사양을 해석해 그린다.
  //   피해·판정·발사 수·사거리에는 관여하지 않는다(수치는 weapons.js/game.js 에만 있다).
  // ==================================================================================
  /** 무기 표식의 도형 14종 — 반지름 r 기준으로 그린다(호출부가 이미 translate/rotate를 마쳤다) */
  drawGlyphShape(ctx, shape, r, tSec) {
    const t = tSec || 0;
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = 'round';
    switch (shape) {
      case 'chevron':
        for (let i = 0; i < 3; i++) {
          const rr = r * (1 - i * 0.24);
          const dx = -r * 0.32 + i * r * 0.16;
          ctx.beginPath();
          ctx.moveTo(dx - rr * 0.3, -rr * 0.52);
          ctx.lineTo(dx + rr * 0.26, 0);
          ctx.lineTo(dx - rr * 0.3, rr * 0.52);
          ctx.stroke();
        }
        break;
      case 'bolt': {
        const seg = 4;
        ctx.beginPath();
        for (let i = 0; i <= seg; i++) {
          const u = i / seg;
          const y = (i % 2 ? -1 : 1) * r * 0.34 * (1 - Math.abs(u - 0.5) * 1.2);
          if (i === 0) ctx.moveTo(-r, y);
          else ctx.lineTo(-r + 2 * r * u, y);
        }
        ctx.stroke();
        break;
      }
      case 'wedge':
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(-r * 0.62, -r * 0.58);
        ctx.lineTo(-r * 0.34, 0);
        ctx.lineTo(-r * 0.62, r * 0.58);
        ctx.closePath();
        ctx.stroke();
        break;
      case 'star':
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, TAU);
        ctx.stroke();
        break;
      case 'spiral':
        ctx.beginPath();
        for (let i = 0; i <= 22; i++) {
          const u = i / 22;
          const a = u * TAU * 1.65;
          const rr = r * u;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.82);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.82);
        }
        ctx.stroke();
        break;
      case 'knot':
        ctx.beginPath();
        for (let i = 0; i <= 28; i++) {
          const u = i / 28;
          const a = u * TAU;
          const x = Math.sin(a) * r * 0.92;
          const y = Math.sin(a) * Math.cos(a) * r * 0.8;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        break;
      case 'triad':
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i - 1) * 0.58;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.22);
          ctx.quadraticCurveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r, r * 0.15, 0, TAU);
          ctx.stroke();
        }
        break;
      case 'arc':
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0, 0, r * (1 - i * 0.25), -0.92, 0.92);
          ctx.stroke();
        }
        break;
      case 'ring':
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, 0, TAU);
        ctx.stroke();
        break;
      case 'axe':
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, r * 0.12);
          ctx.lineTo(s * r * 0.68, -r * 0.52);
          ctx.quadraticCurveTo(s * r * 1.04, -r * 0.04, s * r * 0.58, r * 0.46);
          ctx.quadraticCurveTo(s * r * 0.26, r * 0.14, 0, r * 0.12);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(-r * 0.1, r * 0.12);
        ctx.lineTo(r * 0.12, -r * 0.72);
        ctx.stroke();
        break;
      case 'hammer':
        ctx.strokeRect(-r * 0.26, -r * 0.92, r * 0.52, r * 0.46);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.46);
        ctx.lineTo(0, r * 0.92);
        ctx.stroke();
        break;
      case 'stomp':
        for (let i = 0; i < 2; i++) {
          ctx.beginPath();
          ctx.ellipse(0, 0, r * (1 - i * 0.36), r * (1 - i * 0.36) * 0.6, 0, 0, TAU);
          ctx.stroke();
        }
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.5);
          ctx.lineTo(Math.cos(a) * r * 1.14, Math.sin(a) * r * 0.68);
          ctx.stroke();
        }
        break;
      case 'fissure':
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + 0.35;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let s = 1; s <= 4; s++) {
            const jag = 0.22 * Math.sin(s * 2.3 + i * 1.7);
            ctx.lineTo(Math.cos(a + jag) * r * (s / 4), Math.sin(a + jag) * r * (s / 4) * 0.78);
          }
          ctx.stroke();
        }
        break;
      case 'flake':
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
          ctx.lineTo(Math.cos(a + 0.52) * r * 0.86, Math.sin(a + 0.52) * r * 0.86);
          ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
          ctx.lineTo(Math.cos(a - 0.52) * r * 0.86, Math.sin(a - 0.52) * r * 0.86);
          ctx.stroke();
        }
        break;
      default:
        break;
    }
  }

  /**
   * 표식 사양의 '겹 수' — 검증·디버그용(그리기 결과와 같은 규칙으로 센다).
   * 도형 1 + 방사살(n>0) 1 + 눈금(ticks>0) 1 + 고리(ring) 1
   */
  sigilLayers(spec) {
    if (!spec) return 0;
    return 1 + (spec.n > 0 && spec.r1 > 0 ? 1 : 0) + (spec.ticks > 0 ? 1 : 0) + (spec.ring ? 1 : 0);
  }

  /** 표식 사양을 '한 장의 스프라이트'로 굽는다 — 매 프레임 경로를 다시 그리지 않는다(예산 보호) */
  sigilSprite(spec, color) {
    const R = 48;
    const size = Math.round(R * 2.9);
    const key = `sig|${spec.shape}|${spec.n}|${spec.r0}|${spec.r1}|${spec.ticks}|${spec.ring}|${color}`;
    const spr = artSprite(key, size, size, (g) => {
      g.translate(size / 2, size / 2);
      g.strokeStyle = color;
      g.fillStyle = color;
      // 도형은 ring 안쪽에서 최대한 크게 — 표식이 '도형'으로 읽히게(고리·눈금에 묻히지 않게)
      this.drawGlyphShape(g, spec.shape, R * (spec.glyphScale || 0.9), 0);
      const n = spec.n || 0;
      if (n > 0 && spec.r1 > 0) {
        g.lineWidth = Math.max(1, R * 0.045);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          g.beginPath();
          g.moveTo(Math.cos(a) * (spec.r0 || 0), Math.sin(a) * (spec.r0 || 0));
          g.lineTo(Math.cos(a) * spec.r1, Math.sin(a) * spec.r1);
          g.stroke();
        }
      }
      const ticks = spec.ticks || 0;
      if (ticks > 0) {
        g.lineWidth = Math.max(1, R * 0.045);
        for (let i = 0; i < ticks; i++) {
          const a = (i / ticks) * TAU;
          const r0 = spec.r1 * 1.02;
          const r1 = r0 + R * (spec.tickLen || 0.1);
          g.beginPath();
          g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
          g.stroke();
        }
      }
      if (spec.ring) {
        g.lineWidth = Math.max(1, R * 0.05);
        g.beginPath();
        g.arc(0, 0, spec.r1 * (spec.ringScale || 1.12), 0, TAU);
        g.stroke();
      }
    });
    return { spr, size, R };
  }

  /** 표식 사양(sigil) 1개를 그린다 — 미리 구운 스프라이트를 회전·확대해 얹는다 */
  drawSigilSpec(ctx, spec, r, tSec, color, alpha) {
    if (!spec) return 0;
    const layers = this.sigilLayers(spec);
    const { spr, size, R } = this.sigilSprite(spec, color);
    if (!spr) return layers;
    const s = r / R;
    ctx.save();
    ctx.globalAlpha = Math.min(ART_LAYER_ALPHA_MAX, alpha);
    ctx.rotate((spec.spin || 0) * (tSec || 0));
    ctx.drawImage(spr, (-size / 2) * s, (-size / 2) * s, size * s, size * s);
    ctx.restore();
    return layers;
  }

  /**
   * 궤적 레이어 1겹을 굽는다 — 원점은 용지의 (W-12, H/2), 진행 방향 +x.
   * 레이어 종류 15종: fan · ribbon · twin · spiral · flake · bolt · arc · shard · dust · smoke · ring · rain · crack · lance · comet
   */
  trailSprite(L, color, lod, sx = 1) {
    const W = 132;
    const H = 64;
    // PHASE J — "크게 구워 두고 매번 줄여 찍기"를 버린다.
    //  예전: 132×64 스프라이트를 투사체마다 19×64 로 축소 블릿(픽셀당 재샘플링).
    //  지금: 그리는 크기 그대로 구워 1:1 블릿 — 투사체 400기에서 래스터 비용이 크게 줄어든다.
    const w = Math.max(8, Math.round(W * sx));
    const h = H;
    const key = `tr|${L.k}|${L.len}|${L.w}|${L.a}|${L.n}|${L.spread}|${L.twist}|${L.seg}|${L.amp}|${L.gap}|${L.sweep}|${color}|${lod ? 1 : 0}|${sx.toFixed(3)}`;
    const spr = artSprite(key, w, h, (g) => {
      g.scale(sx, 1);
      g.translate(W - 12, H / 2);
      this.drawTrailOps(g, L, color, 0, lod);
    });
    return spr;
  }

  /**
   * 궤적 레이어의 실제 획 — ctx 원점 = 투사체 중심, +x = 진행 방향.
   * 스프라이트로 구울 때와(정적) 그대로 그릴 때 둘 다 같은 함수를 쓴다.
   */
  drawTrailOps(ctx, L, color, tSec, lod) {
    const t = tSec || 0;
    const n = lod ? Math.max(1, Math.round((L.n || 3) * 0.6)) : (L.n || 3);
    const len = L.len || 24;
    const a = Math.min(ART_LAYER_ALPHA_MAX, L.a || 0.28);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(color, a);
    ctx.fillStyle = hexA(color, a * 0.8);
    ctx.lineWidth = Math.max(1, L.w || 2);
    ctx.lineCap = 'round';
    switch (L.k) {
      case 'fan':
        for (let i = 0; i < n; i++) {
          const u = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
          const ang = u * (L.spread || 0.4) * 0.5;
          ctx.beginPath();
          ctx.moveTo(-2, 0);
          ctx.lineTo(-len * Math.cos(ang), -len * Math.sin(ang));
          ctx.stroke();
        }
        break;
      case 'ribbon':
        ctx.beginPath();
        ctx.moveTo(2, -L.w * 0.6);
        ctx.quadraticCurveTo(-len * 0.6, -L.w * 1.4, -len, 0);
        ctx.quadraticCurveTo(-len * 0.6, L.w * 1.4, 2, L.w * 0.6);
        ctx.closePath();
        ctx.fill();
        break;
      case 'twin': {
        const gap = (L.gap || 6) * 0.5;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, s * gap);
          ctx.lineTo(-len, s * gap * (1 + len / 60));
          ctx.stroke();
        }
        break;
      }
      case 'spiral': {
        const twist = L.twist || 2.4;
        for (let b = 0; b < Math.max(1, n); b++) {
          ctx.beginPath();
          for (let i = 0; i <= 10; i++) {
            const u = i / 10;
            const x = -len * u;
            const y = Math.sin(u * Math.PI * twist + b * Math.PI + t * 6) * L.w * 1.8;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        break;
      }
      case 'flake':
        for (let i = 1; i <= n; i++) {
          const x = -(len / (n + 1)) * i;
          const s = L.w * (1.4 - (i / (n + 1)));
          ctx.beginPath();
          for (let j = 0; j < 3; j++) {
            const ang = (j / 3) * Math.PI;
            ctx.moveTo(x - Math.cos(ang) * s, -Math.sin(ang) * s);
            ctx.lineTo(x + Math.cos(ang) * s, Math.sin(ang) * s);
          }
          ctx.stroke();
        }
        break;
      case 'bolt': {
        const seg = Math.max(2, L.seg || 4);
        const amp = L.amp || 6;
        ctx.beginPath();
        for (let i = 0; i <= seg; i++) {
          const u = i / seg;
          const x = -len * u;
          const y = (i % 2 ? -1 : 1) * amp * (1 - u * 0.5);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        break;
      }
      case 'arc':
        for (let i = 0; i < n; i++) {
          ctx.beginPath();
          ctx.arc(-len * 0.35, 0, len * (0.45 + i * 0.16), -0.55 - (L.sweep || 1.2) * 0.5, -0.55 + (L.sweep || 1.2) * 0.5);
          ctx.stroke();
        }
        break;
      case 'shard':
        for (let i = 0; i < n; i++) {
          const x = -(len / n) * (i + 0.5);
          const s = L.w * (1.5 - i / n);
          ctx.beginPath();
          ctx.moveTo(x + s, (i % 2 ? -1 : 1) * s * 0.8);
          ctx.lineTo(x - s, 0);
          ctx.lineTo(x + s, (i % 2 ? 1 : -1) * s * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case 'dust':
        for (let i = 0; i < n; i++) {
          const x = -(len / n) * (i + 0.5);
          ctx.beginPath();
          ctx.arc(x, -i * 1.6, L.w * (1.5 - i / n), 0, TAU);
          ctx.fill();
        }
        break;
      case 'smoke':
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          ctx.beginPath();
          ctx.arc(-len * u, -u * L.w * 2, L.w * (1.7 - u), 0, TAU);
          ctx.fill();
        }
        break;
      case 'ring':
        for (let i = 0; i < n; i++) {
          const x = -(L.gap || 12) * (i + 1);
          ctx.beginPath();
          ctx.ellipse(x, 0, L.w * 1.6, L.w * 2.6, 0, 0, TAU);
          ctx.stroke();
        }
        break;
      case 'rain':
        for (let i = 0; i < n; i++) {
          const x = -(len / n) * (i + 0.5);
          ctx.beginPath();
          ctx.moveTo(x + 3, -8 - (i * 9) % 16);
          ctx.lineTo(x - 3, -8 - (i * 9) % 16 + len * 0.6);
          ctx.stroke();
        }
        break;
      case 'crack':
        for (let i = 0; i < n; i++) {
          const a0 = (i / n - 0.5) * 1.5;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let s = 1; s <= 3; s++) {
            const jag = 0.3 * Math.sin(s * 2.7 + i * 1.3);
            ctx.lineTo(-Math.cos(a0 + jag) * len * (s / 3), -Math.sin(a0 + jag) * len * (s / 3));
          }
          ctx.stroke();
        }
        break;
      case 'lance':
        ctx.lineWidth = Math.max(1.2, L.w * 0.45);
        ctx.strokeStyle = hexA('#fffdf0', Math.min(ART_LAYER_ALPHA_MAX, a * 0.9));
        ctx.beginPath();
        ctx.moveTo(2, 0);
        ctx.lineTo(-len, 0);
        ctx.stroke();
        ctx.lineWidth = Math.max(1, L.w * 1.1);
        ctx.strokeStyle = hexA(color, a * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, -L.w * 0.8);
        ctx.lineTo(-len * 0.8, 0);
        ctx.lineTo(0, L.w * 0.8);
        ctx.stroke();
        break;
      case 'comet':
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.quadraticCurveTo(-len * 0.5, -L.w * 1.5, -len, 0);
        ctx.quadraticCurveTo(-len * 0.5, L.w * 1.5, 4, 0);
        ctx.fill();
        break;
      default:
        break;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /**
   * 투사체 1개에 무기 아트를 입힌다(투사체 뒤에 그려 실루엣을 가리지 않는다).
   * evo 면 궤적 2겹 이상 + 잔상(echo) + 큰 표식 → 일반과 한눈에 구분된다.
   */
  drawWeaponArtOnProjectile(ctx, pr, tSec, lod, noSigil) {
    const art = WEAPON_ART[pr.src];
    if (!art) return;
    const evo = !!pr.evo;
    const spec = evo ? art.evo : art;
    const layers = spec.trail || [];
    const col = pr.color || '#ffe9b0';
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle || 0);
    ctx.globalCompositeOperation = 'lighter';
    // QUALITY — 낮음은 투사체 아트를 일부만 그린다(화면에 탄이 수백 개일 때 가장 비싼 축)
    const artSpr = this.artLayerSprite(pr, lod);
    if (artSpr) ctx.drawImage(artSpr.spr, -(artSpr.w - 12 * artSpr.sx), -artSpr.h / 2, artSpr.w, artSpr.h);
    ctx.restore();
    const echo = evo && !lod ? art.evo.echo || 0 : 0;
    if (echo > 0) {
      const { spr, size, R } = this.sigilSprite(spec.sigil, col);
      if (spr) {
        const s = (pr.r * 1.15) / R;
        const ca = Math.cos(pr.angle || 0);
        const sa = Math.sin(pr.angle || 0);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 1; i <= echo; i++) {
          const off = i * (pr.r * 1.25 + 2);
          ctx.globalAlpha = Math.max(0.05, 0.2 - i * 0.035);
          ctx.drawImage(spr, pr.x - ca * off - (size / 2) * s, pr.y - sa * off - (size / 2) * s, size * s, size * s);
        }
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(pr.x, pr.y);
    // 투사체 위 표식은 '도형 + 방사살'만 — 눈금·고리를 두르면 작은 탄이 '빛나는 구슬'로 보여
    // 적 탄과 헷갈린다(아트디렉션 §6: 밝은 부분은 촉·충돌점에만).
    if (!noSigil) {
      const ps = spec.sigil;
      const simple = { shape: ps.shape, n: Math.min(5, ps.n || 0), r0: ps.r0, r1: ps.r1, spin: ps.spin, ticks: 0, ring: 0, glyphScale: 0.95 };
      this.drawSigilSpec(ctx, simple, pr.r * (evo ? 1.5 : 1.25), tSec, col, evo ? 0.2 : 0.14);
    }
    ctx.restore();
    if (this.geomOut) this.vis('weaponArt', pr.src, pr.x, pr.y, pr.r, { trail: layers.length, echo, evo, sigil: spec.sigil.shape });
    }

  /**
   * PHASE J — 한 무기의 모든 궤적 레이어를 **한 장의 스프라이트로** 구워 둔다.
   *  · 레이어는 모두 'lighter'(가산) 합성이라 합쳐 구우면 결과가 수학적으로 같다(더하기는 순서·묶음 무관).
   *  · 투사체 400기에서 blit 이 800회에서 400회로 준다 — 소프트웨어 래스터에서 가장 큰 축.
   *  · 예전에는 투사체 × 레이어마다 `{...L}` 객체 + 13항 문자열 키를 만들었다(프레임당 수백 개 쓰레기). 이제 한 번만 만든다.
   */
  artLayerSprite(pr, lod) {
    const evo = !!pr.evo;
    const key = pr.src + '|' + (evo ? 1 : 0) + '|' + (lod ? 1 : 0) + '|' + (pr.color || '');
    const hit = this.artLayerMap.get(key);
    if (hit !== undefined) return hit;
    const art = WEAPON_ART[pr.src];
    if (!art) {
      this.artLayerMap.set(key, null);
      return null;
    }
    const spec = evo ? art.evo : art;
    const layers = spec.trail || [];
    const col = pr.color || '#ffe9b0';
    const list = [];
    let maxSx = 0;
    for (const L of layers) {
      const Lp = { ...L, len: (L.len || 24) * 0.62, n: Math.min(3, L.n || 3), a: (L.a || 0.28) * 0.82 };
      const sx = (Lp.len || 24) / 120;
      if (sx > maxSx) maxSx = sx;
      list.push({ Lp, sx });
    }
    let out = null;
    if (list.length && maxSx > 0) {
      const W = 132;
      const H = 64;
      const w = Math.max(8, Math.round(W * maxSx));
      const cs = w / (W * maxSx); // 캔버스 배율(반올림 보정)
      const key2 = key + '|' + w + '|' + lod;
      const spr = artSprite(key2, w, H, (g) => {
        g.scale(cs, 1);
        for (const it of list) {
          g.save();
          g.scale(it.sx, 1);
          g.translate(W - 12, H / 2);
          this.drawTrailOps(g, it.Lp, col, 0, lod);
          g.restore();
        }
      });
      if (spr) out = { spr, sx: maxSx, w, h: H };
    }
    if (this.artLayerMap.size > 240) this.artLayerMap.clear();
    this.artLayerMap.set(key, out);
    return out;
  }

  /** 시전 표식 위에 얹는 무기 표식 — 초월은 두 겹(표식 + 강화 호)으로 시전이 커진다 */
  drawCastArt(ctx, e, k, life, col, art) {
    const evo = !!e.evo;
    const spec = evo ? art.evo : art;
    const R = (evo ? 30 + k * 16 : 20 + k * 10) * (1 - k * 0.18);
    const layers = this.drawSigilSpec(ctx, spec.sigil, R, e.t, col, (evo ? 0.4 : 0.26) * life);
    let total = layers;
    if (evo) {
      ctx.save();
      ctx.globalAlpha = 0.34 * life;
      ctx.strokeStyle = hexA(col, 0.8);
      ctx.lineWidth = 1.6;
      ctx.rotate(-e.t * 1.5);
      for (let i = 0; i < (art.evo.rings || 2); i++) {
        ctx.beginPath();
        ctx.arc(0, 0, R * (0.62 + i * 0.34), 0.42, 2.36);
        ctx.stroke();
        total++;
      }
      ctx.restore();
      // 안쪽으로 모여드는 룬 점 — '힘이 모인다'는 초월 시전의 공통 신호
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexA(col, 0.5 * life);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + e.t * 2.2;
        const rr = R * (1.05 - k * 0.55);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr * 0.82, 2.1, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      total++;
    }
    if (this.geomOut) this.vis('castArt', e.src, e.x, e.y, R, { sigil: spec.sigil.shape, evo, layers: total });
  }

  /**
   * 초월 장판의 지면 레이어 — 장판 종류(kind)는 그대로 두고 '한 겹 더'만 얹는다.
   * 스프라이트로 구워 두고(불투명도 상한 0.26 · 얇은 선) 매 프레임 다시 그리지 않는다.
   */
  drawEvoHazardUnder(ctx, hz, k, art) {
    const style = art.evo.hazard;
    if (!style) return;
    const R = 72;
    const col = hz.color || '#ffd9a0';
    const spr = artSprite(`hz|${style}|${col}`, R * 2.6, R * 2.6, (g) => {
      g.translate((R * 2.6) / 2, (R * 2.6) / 2);
      this.drawHazardOps(g, style, R, 0, col);
    });
    if (!spr) return;
    const s = (hz.r || 60) / R;
    const size = R * 2.6;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.26, 0.3 * Math.max(0, k));
    ctx.drawImage(spr, hz.x - (size / 2) * s, hz.y - (size / 2) * s, size * s, size * s);
    ctx.restore();
    if (this.geomOut) this.vis('hazardArt', hz.src, hz.x, hz.y, hz.r || 60, { style, evo: true });
  }

  /** 초월 장판 지면 레이어의 실제 획(스프라이트용) — 원점 = 장판 중심 */
  drawHazardOps(ctx, style, R, tSec, col) {
    const t = tSec || 0;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(col, 0.85);
    ctx.fillStyle = hexA(col, 0.7);
    ctx.lineWidth = 1.4;
    switch (style) {
      case 'whiteout': // 서리 폭풍 — 회전하는 냉기 나선 두 겹
        for (let arm = 0; arm < 2; arm++) {
          ctx.beginPath();
          for (let i = 0; i <= 20; i++) {
            const u = i / 20;
            const a = u * TAU * 1.15 + arm * Math.PI;
            const rr = R * (0.18 + u * 0.82);
            if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.72);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.72);
          }
          ctx.stroke();
        }
        break;
      case 'requiem': // 화살비 — 위에서 내려오는 다발 + 하단 룬 고리
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          const rr = R * 0.86;
          const x = Math.cos(a) * rr;
          const y = Math.sin(a) * rr * 0.7;
          ctx.beginPath();
          ctx.moveTo(x, y - 26 - (i * 7) % 22);
          ctx.lineTo(x, y - 4);
          ctx.stroke();
        }
        this.drawGlyphShape(ctx, 'ring', R * 0.9, 0);
        break;
      case 'pillar': // 유성 낙하 잔불 — 솟는 불기둥 3개
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          const bx = Math.cos(a) * R * 0.42;
          const by = Math.sin(a) * R * 0.3;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx + Math.sin(i * 2) * 8, by - R * 0.45, bx + Math.sin(i * 3) * 4, by - R * 0.8);
          ctx.stroke();
        }
        break;
      case 'scales': // 불씨뱀 — 비늘 테두리 두 겹
        for (let ring = 0; ring < 2; ring++) {
          ctx.beginPath();
          for (let i = 0; i <= 18; i++) {
            const a = (i / 18) * TAU;
            const rr = R * (0.55 + ring * 0.32) * (1 + 0.06 * Math.sin(i * 2.4 + ring));
            if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.62);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.62);
          }
          ctx.stroke();
        }
        break;
      case 'glacier': // 파열 — 솟은 얼음 결정 6개
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.4;
          const rr = R * (0.34 + (i % 3) * 0.2);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * rr * 0.7, Math.sin(a) * rr * 0.5);
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.7 - 14);
          ctx.lineTo(Math.cos(a) * rr * 1.14, Math.sin(a) * rr * 0.72);
          ctx.stroke();
        }
        break;
      case 'rift': // 대지 강타 — 방사형 균열
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + 0.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let s = 1; s <= 4; s++) {
            const jag = 0.26 * Math.sin(s * 2.1 + i);
            ctx.lineTo(Math.cos(a + jag) * R * (s / 4), Math.sin(a + jag) * R * (s / 4) * 0.72);
          }
          ctx.stroke();
        }
        break;
      case 'shock': // 발 구르기 — 동심 충격 고리 3겹
        for (let i = 0; i < 3; i++) {
          const p = i / 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, R * (0.25 + p * 0.8), R * (0.25 + p * 0.8) * 0.62, 0, 0, TAU);
          ctx.stroke();
        }
        break;
      case 'blades': // 회오리 베기 — 반대로 도는 두 칼날 호
        for (const dir of [1, -1]) {
          ctx.beginPath();
          ctx.arc(0, 0, R * 0.82, dir > 0 ? 0 : Math.PI, dir > 0 ? 1.5 : Math.PI + 1.5);
          ctx.stroke();
        }
        break;
      default:
        break;
    }
    ctx.globalCompositeOperation = 'source-over';
    void t;
  }

  drawCastFx(ctx, e, k, fade, game) {
    const p = game.player;
    const a = e.angle || 0;
    const R = e.radius || 90;
    const col = e.color || '#fff0c8';
    const evo = !!e.evo;
    const life = clamp(fade * 1.4, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(life, 0, FX.effectAlphaMax);
    ctx.translate(e.x, e.y);
    // 모든 시전 표식의 공통부 — 플레이어 공짜 표시(얇은 청록 테) + 무기 색
    ctx.strokeStyle = ALLY_STYLE.accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, -6, 18 + k * 8, 0, TAU);
    ctx.stroke();
    ctx.rotate(a);
    const fl = 1 - k * 0.55;
    switch (e.shape) {
      case 'fanFlash': {
        for (let i = -1; i <= 1; i++) {
          ctx.strokeStyle = hexA(col, 0.8 * life);
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.lineTo(20 + R * 0.28 * fl, i * 20 * fl);
          ctx.stroke();
        }
        break;
      }
      case 'spearGlint': {
        ctx.strokeStyle = hexA(col, 0.85 * life);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(58 * fl, 0);
        ctx.stroke();
        ctx.strokeStyle = hexA('#ffffff', 0.7 * life);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(30 * fl, -7);
        ctx.lineTo(52 * fl, 0);
        ctx.lineTo(30 * fl, 7);
        ctx.stroke();
        break;
      }
      case 'reelSpin': {
        for (const dir of [1, -1]) {
          ctx.strokeStyle = hexA(col, 0.7 * life);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(12, 0, 20 + k * 10, -0.9 * dir + k * dir * 1.6, 0.9 * dir + k * dir * 1.6);
          ctx.stroke();
        }
        break;
      }
      case 'chargePop': {
        ctx.fillStyle = hexA(col, 0.5 * life);
        ctx.beginPath();
        ctx.arc(16, 0, 6 + k * 4, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * TAU + 0.6;
          ctx.strokeStyle = hexA(col, 0.6 * life);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(16 + Math.cos(ang) * 8, Math.sin(ang) * 8);
          ctx.lineTo(16 + Math.cos(ang) * 20, Math.sin(ang) * 20);
          ctx.stroke();
        }
        break;
      }
      case 'rainCall': {
        // 하늘을 부르는 표식 — 위로 향한 셰브론 + 표적지로 내려가는 점선
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = hexA(col, (0.7 - i * 0.16) * life);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-6, -34 - i * 9 - k * 10);
          ctx.lineTo(0, -26 - i * 9 - k * 10);
          ctx.lineTo(6, -34 - i * 9 - k * 10);
          ctx.stroke();
        }
        break;
      }
      case 'lanceCharge': {
        ctx.strokeStyle = hexA(col, 0.9 * life);
        ctx.lineWidth = 2.4;
        ctx.setLineDash([16, 9]);
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(24 + R * 0.6, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case 'orbCharge': {
        ctx.strokeStyle = hexA(col, 0.8 * life);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(14, 0, 10 + k * 14, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = hexA('#eaf8ff', 0.7 * life);
        ctx.beginPath();
        ctx.arc(14, 0, 3.4, 0, TAU);
        ctx.fill();
        break;
      }
      case 'stormCall': {
        ctx.strokeStyle = hexA(col, 0.65 * life);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -34, 22 + k * 6, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.setLineDash([5, 7]);
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 10, -30 + k * 24);
          ctx.lineTo(i * 10, 10 + k * 26);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        break;
      }
      case 'chainCall': {
        ctx.strokeStyle = hexA(col, 0.85 * life);
        ctx.lineWidth = 2;
        ctx.beginPath();
        let x0 = 10;
        ctx.moveTo(x0, 0);
        for (let i = 0; i < 4; i++) {
          x0 += 12;
          ctx.lineTo(x0, (i % 2 ? 1 : -1) * (7 + (i % 2) * 3));
        }
        ctx.stroke();
        break;
      }
      case 'meteorCall': {
        // 불덩이가 하늘에서 떨어지는 궤적 + 착지 예정 고리
        const tgt = e.target;
        if (tgt) {
          const dx = tgt.x - e.x;
          const dy = tgt.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          ctx.strokeStyle = hexA(col, 0.7 * life);
          ctx.lineWidth = 3 * life + 1;
          ctx.beginPath();
          ctx.moveTo(dx * 0.55, dy * 0.55 - 90);
          ctx.lineTo(dx * 0.72, dy * 0.72 - 40);
          ctx.stroke();
          ctx.strokeStyle = hexA(col, 0.45 * life);
          ctx.lineWidth = 2;
          ctx.setLineDash([9, 8]);
          ctx.beginPath();
          ctx.ellipse(dx, dy, R * 0.5, R * 0.5 * 0.7, 0, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }
      case 'burstCall': {
        ctx.strokeStyle = hexA(col, 0.75 * life);
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * TAU + 0.3;
          const r0 = 12 + k * 10;
          const r1 = 26 + k * 26;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0 * 0.7);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1 * 0.7);
          ctx.stroke();
        }
        break;
      }
      case 'turretCall': {
        const tgt = e.target;
        if (tgt) {
          const dx = tgt.x - e.x;
          const dy = tgt.y - e.y;
          ctx.strokeStyle = hexA(col, 0.6 * life);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(dx, dy);
          ctx.stroke();
          ctx.strokeStyle = hexA(col, 0.8 * life);
          ctx.setLineDash([7, 6]);
          ctx.beginPath();
          ctx.ellipse(dx, dy, 30 * (1 - k * 0.3), 22 * (1 - k * 0.3), 0, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }
      case 'whirlStart': {
        for (const dir of [1, -1]) {
          ctx.strokeStyle = hexA(col, 0.55 * life);
          ctx.lineWidth = 4 * life + 1;
          ctx.beginPath();
          ctx.arc(0, 0, (e.radius || 96) * (0.7 + k * 0.3), -0.6 * dir, 0.6 * dir);
          ctx.stroke();
        }
        break;
      }
      case 'twinTwirl': {
        for (const dir of [1, -1]) {
          ctx.strokeStyle = hexA(col, 0.7 * life);
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(10, 0, 22, -0.7 * dir + k * dir, 0.7 * dir + k * dir);
          ctx.stroke();
        }
        break;
      }
      case 'hammerLift': {
        ctx.strokeStyle = hexA(col, 0.7 * life);
        ctx.lineWidth = 7 * life + 2;
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.62, -0.5, 0.5);
        ctx.stroke();
        ctx.strokeStyle = hexA('#ffffff', 0.55 * life);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(R * 0.9, 0);
        ctx.stroke();
        break;
      }
      case 'groundLift': {
        ctx.strokeStyle = hexA(col, 0.7 * life);
        ctx.lineWidth = 3;
        for (let i = 1; i <= 3; i++) {
          const d0 = (R / 3.4) * i * 0.7;
          ctx.beginPath();
          ctx.arc(d0, 0, 9, -2.6, 2.6);
          ctx.stroke();
        }
        break;
      }
      case 'thrustLunge': {
        ctx.fillStyle = hexA(col, 0.35 * life);
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(R * (0.5 + 0.3 * (1 - k)), -(e.arc || 1) * 16);
        ctx.lineTo(R * (0.5 + 0.3 * (1 - k)), (e.arc || 1) * 16);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'stompKick': {
        ctx.strokeStyle = hexA(col, 0.75 * life);
        ctx.lineWidth = 3 * life + 1;
        ctx.beginPath();
        ctx.ellipse(0, 4, 22 + k * 18, (22 + k * 18) * 0.5, 0, 0, TAU);
        ctx.stroke();
        break;
      }
      default:
        break;
    }
    // 초월 층 — 모든 무기에 같은 문법(바깥 고리 2겹 + 룬)으로 '초월했다'를 보인다
    if (evo) {
      ctx.strokeStyle = hexA(col, 0.55 * life);
      ctx.lineWidth = 2;
      for (let i = 0; i < EVO_LAYER.ringCount; i++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, 34 + i * 12 + k * 10, (34 + i * 12 + k * 10) * 0.72, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = hexA('#fffbef', 0.75 * life);
      ctx.save();
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(2, -2, 4, 4);
      ctx.restore();
    }
    // PHASE E — 무기 표식 + (초월) 강화 시전 레이어. 시전이 '어떤 무기인지'를 문양으로 남긴다.
    const castArt = e.src ? WEAPON_ART[e.src] : null;
    if (castArt) this.drawCastArt(ctx, e, k, life, col, castArt);
    ctx.restore();
    if (p) this.vis('cast', e.src, e.x, e.y, e.radius || 0, { shape: e.shape, evo });
  }

  // ---------- v2.8.6 PHASE E: 타격 표식 ----------
  drawHitMark(ctx, e, k, fade) {
    const life = clamp(fade, 0, FX.effectAlphaMax);
    // PHASE F — 강한 공격·치명타의 타격 표식은 처음 한순간 더 크게(순간 강조), 0.2초 안에 원래 크기로
    const s = (e.size || 44) * 0.22 * (1 + (e.punch || 0) * 2.2 * (1 - k));
    const c = e.color || '#fff1d6';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = life;
    ctx.translate(e.x, e.y);
    ctx.rotate(e.dir || 0);
    switch (e.shape) {
      case 'arrowHit':
        ctx.strokeStyle = c;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-s * 1.6, 0);
        ctx.lineTo(s * 1.6, 0);
        ctx.stroke();
        break;
      case 'pierceHit':
        ctx.strokeStyle = '#fffdf0';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-s * 2.4, 0);
        ctx.lineTo(s * 2.4, 0);
        ctx.stroke();
        break;
      case 'sliceHit':
        for (const ang of [-0.7, 0.7]) {
          ctx.strokeStyle = c;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-s * 1.2 * Math.cos(ang), -s * 1.2 * Math.sin(ang));
          ctx.lineTo(s * 1.2 * Math.cos(ang), s * 1.2 * Math.sin(ang));
          ctx.stroke();
        }
        break;
      case 'cleaveHit':
        ctx.strokeStyle = '#fff5ea';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-s * 1.9, -s * 0.8);
        ctx.lineTo(s * 1.9, s * 0.8);
        ctx.stroke();
        break;
      case 'boltSplit':
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 3; i++) {
          const ang = -0.6 + i * 0.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * s * 1.4, Math.sin(ang) * s * 1.4);
          ctx.lineTo(Math.cos(ang + 0.25) * s * 2, Math.sin(ang + 0.25) * s * 2);
          ctx.stroke();
        }
        break;
      case 'frostHit':
        ctx.strokeStyle = '#dff6ff';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * TAU;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * s * 1.5, Math.sin(ang) * s * 1.5);
          ctx.stroke();
        }
        break;
      case 'burnHit':
        ctx.fillStyle = c;
        for (let i = 0; i < 4; i++) {
          const ang = -0.9 + i * 0.6;
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * s, Math.sin(ang) * s - k * 10, 1.8, 0, TAU);
          ctx.fill();
        }
        break;
      case 'hammerHit':
      case 'quakeHit':
        ctx.strokeStyle = c;
        ctx.lineWidth = 2.4;
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * TAU + 0.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * s * 0.5, Math.sin(ang) * s * 0.5);
          ctx.lineTo(Math.cos(ang) * s * 1.6, Math.sin(ang) * s * 1.6);
          ctx.stroke();
        }
        break;
      case 'axeHit':
        ctx.strokeStyle = c;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.2, -1.2, 1.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.2, Math.PI - 1.2, Math.PI + 1.2);
        ctx.stroke();
        break;
      case 'shardHit':
        ctx.fillStyle = c;
        for (let i = 0; i < 3; i++) {
          const ang = -0.5 + i * 0.5;
          ctx.save();
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(s * 1.6, 0);
          ctx.lineTo(s * 0.8, -3);
          ctx.lineTo(s * 0.8, 3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        break;
      default:
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, 2.4 + k * 2, 0, TAU);
        ctx.fill();
    }
    // PHASE E — 무기 표식의 타격 흔적. 초월은 두 번째 표식이 겹친다(같은 무기라도 한 겹 더).
    const hitArt = e.src ? WEAPON_ART[e.src] : null;
    let hitLayers = 1;
    if (hitArt && hitArt.impactExtra) {
      ctx.save();
      ctx.globalAlpha = Math.min(ART_LAYER_ALPHA_MAX, (hitArt.impactExtra.a || 0.4) * 0.8) * (1 - k * 0.6);
      const ir = (hitArt.impactExtra.r || 9) * 0.68 * (1 + k * 0.3);
      this.drawGlyphShape(ctx, hitArt.impactExtra.shape, ir, this.t);
      ctx.restore();
      if (e.evo) {
        ctx.save();
        ctx.globalAlpha = 0.22 * (1 - k);
        this.drawSigilSpec(ctx, hitArt.evo.sigil, ir * 1.7, this.t, c, 0.22 * (1 - k));
        ctx.restore();
        hitLayers = 2;
      }
    }
    // 치명타 — 무기 모양 위에 금색 고리(모양은 유지하고 '치명'만 더한다)
    if (e.crit) {
      ctx.strokeStyle = 'rgba(255,222,110,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 2.1 + k * 6, (s * 2.1 + k * 6) * 0.72, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,200,0.75)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU + 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * s * 2.3, Math.sin(ang) * s * 2.3);
        ctx.lineTo(Math.cos(ang) * s * 3, Math.sin(ang) * s * 3);
        ctx.stroke();
      }
    }
    ctx.restore();
    this.vis('hitMark', e.src, e.x, e.y, s * 2, { shape: e.shape, crit: !!e.crit, layers: hitLayers, evo: !!e.evo });
  }

  drawTexts(ctx, game) {
    const list = game.texts;
    if (!list || !list.length) return;
    const zoom = game.zoom || 1;
    const inv = Math.min(2.4, Math.max(1, 1 / zoom));
    const camX = game.cam.x;
    const camY = game.cam.y;
    const vw = game.viewW || this.w;
    const vh = game.viewH || this.h;
    // 보스 경고·등장/처치 배너가 떠 있는 화면 띠에는 피해 숫자를 그리지 않는다(중요 UI 가림 방지)
    const bands = [];
    if (game.bossAlert) {
      const cy = Math.max(86, this.h * 0.155);
      bands.push([cy - 64, cy + 60]);
    }
    if (game.banner) {
      const by = this.h * 0.24;
      bands.push([by - 36, by + 42]);
    }
    // 하단 보스 체력바(HUD)가 떠 있으면 그 띠에는 피해 숫자를 그리지 않는다
    if (game.boss && !game.boss.dead) bands.push([this.h - 104, this.h]);
    const edge = 70;
    // QUALITY — 한 프레임에 그리는 피해 숫자 상한(낮음 48 · 보통 120 · 높음 160).
    //   숫자 객체는 그대로 있고 '그리는 개수'만 줄어든다(피해 계산·병합 무관).
    const cap = this.q.textCap;
    let drawnCount = 0;
    if (this.drawAudit) this.drawAudit.textsTotal += list.length;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    // 일반 → 치명타 → 강력 스킬 → 보스 피해 순으로 그려 중요한 숫자가 위에 남는다
    for (const pass of ['normal', 'crit', 'heavy', 'boss']) {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const kind = t.kind || (t.crit ? 'crit' : 'normal');
        if (kind !== pass) continue;
        if (t.x < camX - edge || t.x > camX + vw + edge || t.y < camY - edge || t.y > camY + vh + edge) continue;
        const sy = (t.y - camY) * zoom;
        let hidden = false;
        for (const b of bands) {
          if (sy > b[0] && sy < b[1]) {
            hidden = true;
            break;
          }
        }
        if (hidden) continue;
        if (drawnCount >= cap) continue;
        const k = clamp(t.t / t.life, 0, 1);
        const a = k < 0.72 ? 1 : 1 - (k - 0.72) / 0.28;
        if (a <= 0.02) continue;
        drawnCount++;
        ctx.globalAlpha = clamp(a, 0, 1);
        if (kind === 'normal') {
          const pop = 1 + Math.max(0, 0.16 - k * 1.0);
          const size = 14.5 * inv * pop;
          ctx.font = `800 ${size}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
          ctx.lineWidth = 3.4 * Math.min(1.6, inv);
          ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText(t.v, t.x, t.y);
          ctx.fillStyle = t.color || '#fff1d6';
          ctx.fillText(t.v, t.x, t.y);
          continue;
        }
        if (kind === 'crit') {
          const pop = 1 + Math.max(0, 0.4 - k * 1.5);
          const size = 31 * inv * pop;
          ctx.font = `900 ${size}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
          ctx.lineWidth = 6.2 * Math.min(1.6, inv);
          ctx.strokeStyle = 'rgba(46,14,0,0.92)';
          ctx.strokeText(t.v, t.x, t.y);
          if (this.q.textGlow) {
            const g = ctx.createLinearGradient(0, t.y - size * 0.8, 0, t.y + size * 0.2);
            g.addColorStop(0, '#fffbd2');
            g.addColorStop(0.42, '#ffd23f');
            g.addColorStop(1, '#ff7a14');
            ctx.fillStyle = g;
            ctx.shadowColor = 'rgba(255,140,30,0.95)';
            ctx.shadowBlur = 14 * Math.min(1.6, inv);
            ctx.fillText(t.v, t.x, t.y);
            ctx.shadowBlur = 0;
          } else {
            // 낮음 — 그라디언트·shadowBlur 없이 단색(가독성은 유지)
            ctx.fillStyle = '#ffd23f';
            ctx.fillText(t.v, t.x, t.y);
          }
          ctx.globalAlpha = clamp(a, 0, 1) * 0.55;
          ctx.fillStyle = '#fffdf0';
          ctx.fillText(t.v, t.x, t.y - 1.6);
          continue;
        }
        if (kind === 'heavy') {
          // 강력한 스킬 — 스킬 색 광채 + 흰 코어(치명타 금색과 구분)
          const pop = 1 + Math.max(0, 0.3 - k * 1.2);
          const size = 24 * inv * pop;
          const c = t.color || '#ffd08a';
          ctx.font = `900 ${size}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
          // 스킬 색 두꺼운 광채 위에 흰 코어 — 금색 그라디언트 치명타와 확실히 갈린다
          if (this.q.textGlow) {
            ctx.lineWidth = 10 * Math.min(1.6, inv);
            ctx.strokeStyle = hexA(c, 0.62);
            ctx.strokeText(t.v, t.x, t.y);
          }
          ctx.lineWidth = 2.6 * Math.min(1.6, inv);
          ctx.strokeStyle = 'rgba(22,6,0,0.9)';
          ctx.strokeText(t.v, t.x, t.y);
          ctx.fillStyle = '#fffdf2';
          ctx.fillText(t.v, t.x, t.y);
          ctx.globalAlpha = clamp(a, 0, 1) * 0.3;
          ctx.fillStyle = c;
          ctx.fillText(t.v, t.x, t.y);
          continue;
        }
        // 보스에게 가한 피해 — 보랏빛 다이아 표식 + 밝은 숫자
        const pop = 1 + Math.max(0, 0.26 - k * 1.1);
        const size = (t.crit ? 25 : 21) * inv * pop;
        ctx.font = `900 ${size}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
        const label = '◆ ' + t.v;
        ctx.lineWidth = 5 * Math.min(1.6, inv);
        ctx.strokeStyle = 'rgba(30,4,40,0.94)';
        ctx.strokeText(label, t.x, t.y);
        const bg = this.q.textGlow ? ctx.createLinearGradient(0, t.y - size * 0.8, 0, t.y + size * 0.2) : null;
        if (bg) {
          bg.addColorStop(0, '#fff4ff');
          bg.addColorStop(0.5, '#f0b8ff');
          bg.addColorStop(1, '#b06bff');
          ctx.fillStyle = bg;
          ctx.shadowColor = 'rgba(190,110,255,0.95)';
          ctx.shadowBlur = 12 * Math.min(1.6, inv);
        } else {
          ctx.fillStyle = '#f0b8ff';
        }
        ctx.fillText(label, t.x, t.y);
        ctx.shadowBlur = 0;
      }
    }
    if (this.drawAudit) this.drawAudit.textsDrawn += drawnCount;
    ctx.restore();
  }

  drawLights(ctx, game, view) {
    const p = game.player;
    // 미리 그린 어둠 레이어를 플레이어 위치에 곱하기 블렌드
    if (this.lightMask) {
      const sx = p.x - this.w / 2;
      const sy = p.y - this.h / 2;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.lightMask, sx, sy, this.w, this.h);
      ctx.restore();
    }
  }

  drawBounds(ctx, game, view) {
    const p = game.player;
    const m = 190;
    let near = null;
    if (p.x < m) near = { x: 4, y: p.y };
    else if (p.x > WORLD.w - m) near = { x: WORLD.w - 4, y: p.y };
    if (p.y < m) near = near ? near : { x: p.x, y: 4 };
    else if (p.y > WORLD.h - m) near = near ? near : { x: p.x, y: WORLD.h - 4 };
    if (!near) return;
    const xs = Math.min(p.x, WORLD.w - p.x, m);
    const ys = Math.min(p.y, WORLD.h - p.y, m);
    const a = clamp(1 - Math.min(xs, ys) / m, 0, 1);
    const pulse = 0.5 + Math.sin(this.t * 6) * 0.3;
    ctx.save();
    ctx.strokeStyle = `rgba(255,70,50,${0.35 + a * 0.5 + pulse * 0.1})`;
    ctx.lineWidth = 5;
    ctx.shadowColor = '#ff3b2a';
    ctx.shadowBlur = 24;
    if (p.x < m) {
      ctx.beginPath();
      ctx.moveTo(6, view.y);
      ctx.lineTo(6, view.y + view.h);
      ctx.stroke();
    }
    if (p.x > WORLD.w - m) {
      ctx.beginPath();
      ctx.moveTo(WORLD.w - 6, view.y);
      ctx.lineTo(WORLD.w - 6, view.y + view.h);
      ctx.stroke();
    }
    if (p.y < m) {
      ctx.beginPath();
      ctx.moveTo(view.x, 6);
      ctx.lineTo(view.x + view.w, 6);
      ctx.stroke();
    }
    if (p.y > WORLD.h - m) {
      ctx.beginPath();
      ctx.moveTo(view.x, WORLD.h - 6);
      ctx.lineTo(view.x + view.w, WORLD.h - 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawScreenFx(ctx, game) {
    // 보스 경고 시 붉은 테두리
    if (game.bossWarn > 0) {
      const a = 0.35 + Math.sin(this.t * 8) * 0.2;
      ctx.save();
      ctx.strokeStyle = `rgba(255,50,30,${a})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, this.w - 10, this.h - 10);
      ctx.restore();
    }
    // 보스 출현 경고 중에는 화면 가장자리가 더 붉게 맥동한다
    if (game.bossAlert) {
      const k = clamp(game.bossAlert.t / game.bossAlert.life, 0, 1);
      const a = (1 - k) * (0.15 + Math.sin(this.t * 20) * 0.05);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.3, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.7);
      g.addColorStop(0, 'rgba(255,40,20,0)');
      g.addColorStop(1, `rgba(255,40,20,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.restore();
    }
    // PHASE F — 이벤트 섬광(치명타·처형·정예/보스 처치·레벨업). 가장자리만 옅게 밝힌다.
    const sf = game.screenFlash;
    if (sf) {
      const k = clamp(sf.t / Math.max(0.001, sf.life), 0, 1);
      const a = sf.a * (1 - k) * (1 - k);
      if (a > 0.002) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.28, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.72);
        g.addColorStop(0, hexA(sf.color, a * 0.30));
        g.addColorStop(0.6, hexA(sf.color, a * 0.10));
        g.addColorStop(1, hexA(sf.color, a * 0.55));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.restore();
      }
    }
  }

  // 보스 출현 — 1.8초 붉은 경고 배너 + 충격파 링
  drawBossAlert(ctx, game) {
    const b = game.bossAlert;
    if (!b) return;
    const k = clamp(b.t / b.life, 0, 1);
    const fadeIn = clamp(b.t / 0.16, 0, 1);
    const fadeOut = clamp((b.life - b.t) / 0.42, 0, 1);
    const a = Math.min(fadeIn, fadeOut);
    const w = this.w;
    const h = this.h;
    const cy = Math.max(86, h * 0.155);
    ctx.save();
    // 화면 충격파 링
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const rk = clamp(k * 1.5 - i * 0.16, 0, 1);
      if (rk <= 0) continue;
      ctx.strokeStyle = `rgba(255,64,36,${(1 - rk) * 0.45 * a})`;
      ctx.lineWidth = (5 - i) * (1 - rk) + 1;
      ctx.beginPath();
      ctx.ellipse(w / 2, cy + 10, rk * w * 0.58, rk * w * 0.2, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // 어두운 띠
    const bandH = Math.min(104, h * 0.145);
    const g = ctx.createLinearGradient(0, cy - bandH / 2, 0, cy + bandH / 2);
    g.addColorStop(0, 'rgba(46,0,0,0)');
    g.addColorStop(0.3, `rgba(52,4,2,${0.6 * a})`);
    g.addColorStop(0.72, `rgba(86,6,2,${0.6 * a})`);
    g.addColorStop(1, 'rgba(46,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, cy - bandH / 2, w, bandH);
    ctx.strokeStyle = `rgba(255,72,40,${0.7 * a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.06, cy - bandH * 0.28);
    ctx.lineTo(w * 0.94, cy - bandH * 0.28);
    ctx.moveTo(w * 0.06, cy + bandH * 0.3);
    ctx.lineTo(w * 0.94, cy + bandH * 0.3);
    ctx.stroke();
    // 경고 삼각형
    const pulse = 1 + Math.sin(b.t * 22) * 0.03;
    const fs = Math.min(28, w * 0.068) * pulse;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = 'BOSS APPEAR';
    ctx.font = `900 ${fs}px "Noto Serif KR", "Noto Serif CJK KR", serif`;
    const labelW = ctx.measureText(label).width;
    const iconR = fs * 0.52;
    const totalW = labelW + iconR * 2.6;
    const left = w / 2 - totalW / 2;
    const ix = left + iconR;
    const iy = cy - 2;
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffd7b0';
    ctx.strokeStyle = 'rgba(60,6,0,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ix, iy - iconR);
    ctx.lineTo(ix + iconR * 1.05, iy + iconR * 0.82);
    ctx.lineTo(ix - iconR * 1.05, iy + iconR * 0.82);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,70,36,0.9)';
    ctx.fill();
    ctx.fillStyle = '#fff2df';
    ctx.font = `900 ${fs * 0.72}px "Noto Sans KR", system-ui, sans-serif`;
    ctx.fillText('!', ix, iy + iconR * 0.12);
    // 배너 텍스트
    ctx.font = `900 ${fs}px "Noto Serif KR", "Noto Serif CJK KR", serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(30,0,0,0.9)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.strokeText(label, ix + iconR * 1.5, iy);
    const tg = ctx.createLinearGradient(0, iy - fs * 0.7, 0, iy + fs * 0.6);
    tg.addColorStop(0, '#fff0d6');
    tg.addColorStop(0.45, '#ff9d5c');
    tg.addColorStop(1, '#ff3b1a');
    ctx.fillStyle = tg;
    ctx.shadowColor = '#ff3b1a';
    ctx.shadowBlur = 16;
    ctx.fillText(label, ix + iconR * 1.5, iy);
    ctx.shadowBlur = 0;
    // 보스 이름
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.min(15, w * 0.037)}px "Noto Sans KR", system-ui, sans-serif`;
    ctx.fillStyle = `rgba(255,226,206,${0.92 * a})`;
    ctx.fillText(b.name ? `${b.name} 강림` : '강력한 적이 다가온다', w / 2, cy + fs * 0.85);
    ctx.restore();
  }

  drawBanner(ctx, game, dt) {
    const b = game.banner;
    if (!b) return;
    b.t = (b.t || 0) + dt;
    if (b.t > b.life) {
      game.banner = null;
      return;
    }
    const k = b.t / b.life;
    const a = k < 0.15 ? k / 0.15 : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    const y = this.h * 0.24;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.font = `800 ${Math.min(38, this.w * 0.085)}px "Noto Serif KR", "Noto Serif CJK KR", serif`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(b.text, this.w / 2, y);
    ctx.fillStyle = b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 22;
    ctx.fillText(b.text, this.w / 2, y);
    ctx.shadowBlur = 0;
    if (b.sub) {
      ctx.font = `600 ${Math.min(16, this.w * 0.038)}px "Noto Sans KR", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,235,205,0.85)';
      ctx.fillText(b.sub, this.w / 2, y + 24);
    }
    ctx.restore();
  }

  drawOffscreenMarkers(ctx, game) {
    const camX = game.cam.x;
    const camY = game.cam.y;
    const zoom = game.zoom || 1;
    const list = [];
    if (game.boss && !game.boss.dead) list.push(game.boss);
    for (const e of game.enemies) {
      if (e.elite && !e.dead) list.push(e);
      if (list.length > 8) break;
    }
    for (const e of list) {
      const sx = (e.x - camX) * zoom;
      const sy = (e.y - camY) * zoom;
      const pad = 30;
      if (sx > -40 && sx < this.w + 40 && sy > -40 && sy < this.h + 40) continue;
      const cx = this.w / 2;
      const cy = this.h / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const rx = this.w / 2 - pad;
      const ry = this.h / 2 - pad;
      const t = Math.min(Math.abs(rx / (Math.cos(ang) || 0.0001)), Math.abs(ry / (Math.sin(ang) || 0.0001)));
      const mx = cx + Math.cos(ang) * t;
      const my = cy + Math.sin(ang) * t;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      const col = e.boss ? 'rgba(255,60,40,0.95)' : 'rgba(255,160,60,0.85)';
      ctx.fillStyle = col;
      ctx.shadowColor = e.boss ? '#ff3b2a' : '#ffa040';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(e.boss ? 16 : 10, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function hexA(hex, a) {
  if (!hex) return `rgba(255,255,255,${a})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
