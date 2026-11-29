// 디아블로 서바이버 — Canvas 2D 렌더러 (던전 바닥 · 캐릭터 스프라이트 · 이펙트 · 피해 숫자)
import { HEROES, WEAPONS, MOBS, BOSSES, WORLD } from './data.js';
import { weaponStats, orbitLayout } from './weapons.js';

const TAU = Math.PI * 2;
const BASE = import.meta.env.BASE_URL || '/';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const IMAGES = new Map();
const GLOWS = new Map();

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

export function assetUrl(p) {
  return BASE + p;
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
  }

  async preload(onProgress) {
    const list = [
      ...HEROES.map((h) => h.img),
      ...Object.values(MOBS).map((m) => m.img),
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
    return list.length;
  }

  getImg(src) {
    return this.imgMap[src] || null;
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

  // ---------- 스테이지 바닥 ----------
  setStage(stage) {
    if (!stage || this.stageKey === stage.id + stage.floor) return;
    this.stageKey = stage.id + stage.floor;
    this.floor = this.makeFloor(stage.floor);
    this.decor = this.makeDecor(stage);
  }

  makeFloor(kind) {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d');
    let seed = kind === 'forest' ? 991 : kind === 'hell' ? 177 : 313;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const base = kind === 'forest' ? '#26301e' : kind === 'hell' ? '#301d17' : '#28361c';
    const stoneA = kind === 'forest' ? '#3a4730' : kind === 'hell' ? '#4a3026' : '#3a4a28';
    const stoneB = kind === 'forest' ? '#303c29' : kind === 'hell' ? '#3c2620' : '#314023';
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);

    // 바닥을 이루는 큰 돌 블록(모르타르 줄눈) — 타일이 이어져도 어색하지 않게 정칙 격자
    const cell = 64;
    for (let gy = 0; gy < S; gy += cell) {
      for (let gx = 0; gx < S; gx += cell) {
        const pickBase = rnd() < 0.5 ? stoneA : stoneB;
        g.fillStyle = pickBase;
        g.globalAlpha = 0.55 + rnd() * 0.35;
        g.beginPath();
        g.roundRect(gx + 1.5, gy + 1.5, cell - 3, cell - 3, 6);
        g.fill();
        g.globalAlpha = 1;
        // 윗면 하이라이트
        g.strokeStyle = 'rgba(255,240,210,0.045)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(gx + 4, gy + cell - 5);
        g.lineTo(gx + 4, gy + 4);
        g.lineTo(gx + cell - 5, gy + 4);
        g.stroke();
        // 금
        if (rnd() < 0.3) {
          g.strokeStyle = 'rgba(0,0,0,0.35)';
          g.beginPath();
          g.moveTo(gx + rnd() * cell, gy + rnd() * cell);
          g.lineTo(gx + rnd() * cell, gy + rnd() * cell);
          g.stroke();
        }
      }
    }

    const wrap = (x, y, fn) => {
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) fn(x + ox * S, y + oy * S);
      }
    };

    // 큰 얼룩
    for (let i = 0; i < 46; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 20 + rnd() * 90;
      const col =
        kind === 'forest'
          ? ['#151d13', '#0c110b', '#1a2417', '#182015'][Math.floor(rnd() * 4)]
          : kind === 'hell'
          ? ['#1d1210', '#120909', '#26140f', '#1a0f0c'][Math.floor(rnd() * 4)]
          : ['#161f10', '#0d1309', '#1d2a14', '#151d0e'][Math.floor(rnd() * 4)];
      wrap(x, y, (wx, wy) => {
        const grd = g.createRadialGradient(wx, wy, 0, wx, wy, r);
        grd.addColorStop(0, col);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(wx, wy, r, 0, TAU);
        g.fill();
      });
    }

    // 돌 타일 느낌의 어두운 선
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      let x = rnd() * S;
      let y = rnd() * S;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 90;
        y += (rnd() - 0.5) * 90;
        g.lineTo(x, y);
      }
      g.stroke();
    }

    // 자갈/잔디/재
    for (let i = 0; i < 220; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 0.7 + rnd() * 2.4;
      let col;
      if (kind === 'forest') col = ['rgba(90,120,70,0.20)', 'rgba(40,60,35,0.55)', 'rgba(120,110,80,0.10)'][Math.floor(rnd() * 3)];
      else if (kind === 'hell') col = ['rgba(255,90,30,0.20)', 'rgba(60,30,25,0.6)', 'rgba(200,80,40,0.10)'][Math.floor(rnd() * 3)];
      else col = ['rgba(110,140,60,0.16)', 'rgba(60,75,35,0.5)', 'rgba(130,100,60,0.12)'][Math.floor(rnd() * 3)];
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }

    if (kind === 'hell') {
      // 용암 균열
      for (let i = 0; i < 7; i++) {
        let x = rnd() * S;
        let y = rnd() * S;
        g.strokeStyle = 'rgba(255,90,20,0.5)';
        g.shadowColor = '#ff5a1a';
        g.shadowBlur = 12;
        g.lineWidth = 1 + rnd() * 2;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (rnd() - 0.5) * 60;
          y += (rnd() - 0.5) * 60;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.shadowBlur = 0;
    }
    if (kind === 'cow') {
      // 핏자국
      for (let i = 0; i < 8; i++) {
        const x = rnd() * S;
        const y = rnd() * S;
        g.fillStyle = 'rgba(70,14,14,0.5)';
        g.beginPath();
        g.ellipse(x, y, 10 + rnd() * 22, 6 + rnd() * 14, rnd() * TAU, 0, TAU);
        g.fill();
      }
    }
    return c;
  }

  makeDecor(stage) {
    let seed = stage.id === 'forest' ? 77 : stage.id === 'hell' ? 9911 : 5150;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const lights = [];
    for (let x = 320; x < WORLD.w; x += 460) {
      for (let y = 300; y < WORLD.h; y += 440) {
        if (rnd() < 0.72) {
          lights.push({ x: x + (rnd() - 0.5) * 140, y: y + (rnd() - 0.5) * 120, kind: 'brazier', seed: rnd() * 10 });
        }
      }
    }
    return lights;
  }

  // ---------- 메인 ----------
  draw(game, dt) {
    this.t += dt;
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

    // 바닥
    const pat = ctx.createPattern(this.floor, 'repeat');
    ctx.fillStyle = pat;
    ctx.fillRect(cx - 2, cy - 2, viewW + 4, viewH + 4);

    this.drawWorldDecor(ctx, game, view);
    this.drawAmbient(ctx, game, view, dt);
    this.drawHazards(ctx, game, view);
    this.drawTelegraphs(ctx, game, view);
    this.drawPickups(ctx, game, view);
    this.drawProjectiles(ctx, game, view);
    this.drawSkillOrbits(ctx, game);
    this.drawCharacters(ctx, game, view);
    this.drawEffects(ctx, game, view);
    this.drawTexts(ctx, game);
    this.drawBounds(ctx, game, view);
    ctx.restore();

    this.drawScreenFx(ctx, game);
    this.drawBanner(ctx, game, dt);
    this.drawOffscreenMarkers(ctx, game);
  }

  drawAmbient(ctx, game, view, dt) {
    const ratio = Math.max(1, (view.w * view.h) / Math.max(1, this.w * this.h));
    const target = clamp(Math.round(26 * ratio * 0.7), 22, 48);
    while (this.ambient.length < target) {
      this.ambient.push({
        x: view.x + Math.random() * view.w,
        y: view.y + Math.random() * view.h,
        r: 0.8 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 12,
        vy: -8 - Math.random() * 22,
        a: 0.12 + Math.random() * 0.35,
        hue: Math.random() < 0.7 ? '255,150,70' : '200,220,255',
      });
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.ambient) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a -= dt * 0.02;
      if (p.y < view.y - 20 || p.a <= 0.02) {
        p.x = view.x + Math.random() * view.w;
        p.y = view.y + view.h + 10;
        p.a = 0.12 + Math.random() * 0.35;
        p.vx = (Math.random() - 0.5) * 12;
        p.vy = -8 - Math.random() * 22;
      }
      ctx.fillStyle = `rgba(${p.hue},${Math.max(0, p.a)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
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

  drawWorldDecor(ctx, game, view) {
    const stage = game.stage;
    // 장식 횃불
    for (const d of this.decor) {
      if (!this.inView(view, d.x, d.y, 120)) continue;
      const flick = 0.75 + Math.sin(this.t * 7 + d.seed * 3) * 0.15 + Math.sin(this.t * 13 + d.seed) * 0.1;
      // 불빛
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 * flick;
      ctx.drawImage(glowSprite('#ff9a3c', 256), d.x - 170 * flick, d.y - 26 - 170 * flick, 340 * flick, 340 * flick);
      ctx.globalAlpha = 1;
      ctx.restore();
      // 화로 (돌 받침 + 쇠 그릇 + 불꽃)
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 5, 18, 7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#241c16';
      ctx.beginPath();
      ctx.moveTo(d.x - 13, d.y + 2);
      ctx.lineTo(d.x + 13, d.y + 2);
      ctx.lineTo(d.x + 9, d.y - 20);
      ctx.lineTo(d.x - 9, d.y - 20);
      ctx.closePath();
      ctx.fill();
      const bowl = ctx.createLinearGradient(d.x - 16, d.y - 30, d.x + 16, d.y - 14);
      bowl.addColorStop(0, '#6b5a44');
      bowl.addColorStop(0.5, '#3a2e22');
      bowl.addColorStop(1, '#1a140f');
      ctx.fillStyle = bowl;
      ctx.beginPath();
      ctx.moveTo(d.x - 17, d.y - 24);
      ctx.lineTo(d.x + 17, d.y - 24);
      ctx.lineTo(d.x + 11, d.y - 12);
      ctx.lineTo(d.x - 11, d.y - 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,176,110,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 불씨
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,150,60,0.9)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y - 23, 12, 4, 0, 0, TAU);
      ctx.fill();
      const fh = 22 + Math.sin(this.t * 11 + d.seed) * 6;
      const f1 = ctx.createLinearGradient(d.x, d.y - 24, d.x, d.y - 24 - fh);
      f1.addColorStop(0, 'rgba(255,235,170,0.95)');
      f1.addColorStop(0.45, 'rgba(255,140,40,0.85)');
      f1.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = f1;
      ctx.beginPath();
      ctx.moveTo(d.x - 10, d.y - 22);
      ctx.quadraticCurveTo(d.x - 4, d.y - 30, d.x + 1, d.y - 24 - fh);
      ctx.quadraticCurveTo(d.x + 5, d.y - 30, d.x + 10, d.y - 22);
      ctx.closePath();
      ctx.fill();
      const f2 = ctx.createLinearGradient(d.x, d.y - 24, d.x, d.y - 24 - fh * 0.6);
      f2.addColorStop(0, 'rgba(255,255,230,0.95)');
      f2.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = f2;
      ctx.beginPath();
      ctx.moveTo(d.x - 5, d.y - 23);
      ctx.quadraticCurveTo(d.x - 1, d.y - 28, d.x + 1, d.y - 24 - fh * 0.6);
      ctx.quadraticCurveTo(d.x + 4, d.y - 28, d.x + 5, d.y - 23);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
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
    for (const hz of game.hazards) {
      if (!this.inView(view, hz.x, hz.y, hz.r + 40)) continue;
      const fadeIn = Math.min(1, hz.t / 0.22);
      const fadeOut = Math.min(1, (hz.life - hz.t) / 0.5);
      const k = fadeIn * fadeOut;
      const kind = hz.kind || (hz.color.startsWith('#7b') ? 'poison' : 'fire');
      const ice = kind === 'ice';
      const poison = kind === 'poison';
      ctx.save();
      ctx.globalAlpha = 0.9 * Math.max(0, k);
      const g = ctx.createRadialGradient(hz.x, hz.y, hz.r * 0.1, hz.x, hz.y, hz.r);
      if (ice) {
        g.addColorStop(0, 'rgba(220,248,255,0.42)');
        g.addColorStop(0.6, 'rgba(110,190,255,0.32)');
        g.addColorStop(1, 'rgba(40,90,190,0.08)');
      } else if (poison) {
        g.addColorStop(0, 'rgba(70,170,80,0.5)');
        g.addColorStop(0.65, 'rgba(36,110,48,0.42)');
        g.addColorStop(1, 'rgba(12,40,16,0.12)');
      } else {
        g.addColorStop(0, 'rgba(255,140,50,0.45)');
        g.addColorStop(0.65, 'rgba(180,60,20,0.4)');
        g.addColorStop(1, 'rgba(60,20,5,0.1)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(hz.x, hz.y, hz.r, hz.r * 0.86, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = ice ? 'rgba(190,240,255,0.6)' : poison ? 'rgba(150,255,160,0.5)' : 'rgba(255,170,90,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(hz.x, hz.y, hz.r, hz.r * 0.86, 0, 0, TAU);
      ctx.stroke();
      // 기포 / 서리 결정
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + hz.t * 1.5;
        const rr = hz.r * (0.25 + ((i * 0.17 + hz.t * 0.3) % 0.65));
        ctx.fillStyle = ice ? 'rgba(230,250,255,0.4)' : poison ? 'rgba(170,255,180,0.35)' : 'rgba(255,190,110,0.3)';
        ctx.beginPath();
        ctx.arc(hz.x + Math.cos(a) * rr, hz.y + Math.sin(a) * rr * 0.86, 2.5 + (i % 3), 0, TAU);
        ctx.fill();
      }
      // 블리자드 — 하늘에서 쏟아지는 얼음 기둥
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

  drawTelegraphs(ctx, game, view) {
    for (const tg of game.telegraphs) {
      if (!this.inView(view, tg.x, tg.y, tg.radius + 40)) continue;
      const k = clamp(tg.t / tg.delay, 0, 1);
      const col = tg.type === 'meteor' ? '255,120,50' : tg.type === 'fist' ? '255,240,170' : '120,255,140';
      ctx.save();
      ctx.translate(tg.x, tg.y);
      // 바깥 원
      ctx.strokeStyle = `rgba(${col},${0.55 + Math.sin(this.t * 18) * 0.2})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius, this.t * 0.8, this.t * 0.8 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // 채워지는 원
      ctx.fillStyle = `rgba(${col},0.14)`;
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(${col},0.28)`;
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius * k, 0, TAU);
      ctx.fill();
      // 룬 표식
      ctx.strokeStyle = `rgba(${col},0.85)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-tg.radius * 0.32, 0);
      ctx.lineTo(tg.radius * 0.32, 0);
      ctx.moveTo(0, -tg.radius * 0.32);
      ctx.lineTo(0, tg.radius * 0.32);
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
        if (this.gemGlow !== false) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.55;
          ctx.drawImage(glowSprite(col, 96), -20, -20, 40, 40);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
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
        ctx.restore();
      } else if (g.type === 'meat') {
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        ctx.shadowColor = '#ff5a6a';
        ctx.shadowBlur = 12;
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
        ctx.shadowColor = '#6fd8ff';
        ctx.shadowBlur = 14;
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
        ctx.shadowColor = '#ffb347';
        ctx.shadowBlur = 16;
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
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55 * pulse;
        ctx.drawImage(glowSprite('#ffd26b', 160), -52, -58, 104, 104);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 12, 20, 7, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(-15, -10, 30, 20);
        ctx.fillStyle = '#8a5a2c';
        ctx.fillRect(-15, -10, 30, 7);
        ctx.strokeStyle = '#d9a441';
        ctx.lineWidth = 2;
        ctx.strokeRect(-15, -10, 30, 20);
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(-3, -2, 6, 6);
        ctx.restore();
      }
    }
  }

  drawProjectiles(ctx, game, view) {
    for (const pr of game.projectiles) {
      if (!this.inView(view, pr.x, pr.y, 60)) continue;
      if (pr.trail && pr.trail.length > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < pr.trail.length; i++) {
          const t = pr.trail[i];
          const a = (i / pr.trail.length) * 0.55;
          ctx.fillStyle = hexA(pr.color || '#9ff', a);
          ctx.beginPath();
          ctx.arc(t.x, t.y, pr.r * (i / pr.trail.length) * 0.9, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.save();
      ctx.translate(pr.x, pr.y);
      if (pr.kind === 'arrow' || pr.kind === 'windArrow') {
        ctx.rotate(pr.angle);
        const len = pr.kind === 'windArrow' ? 40 : 26;
        const col = pr.kind === 'windArrow' ? '#9bffbd' : '#f0d9a8';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(-len, 0, 6, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, pr.kind === 'windArrow' ? 'rgba(140,255,170,0.9)' : 'rgba(255,220,150,0.8)');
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
        const gl = ctx.createLinearGradient(-36, 0, 8, 0);
        gl.addColorStop(0, 'rgba(255,220,140,0)');
        gl.addColorStop(1, 'rgba(255,236,170,0.85)');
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
        const fg = ctx.createLinearGradient(-30, 0, 8, 0);
        fg.addColorStop(0, 'rgba(255,80,20,0)');
        fg.addColorStop(0.6, 'rgba(255,140,40,0.6)');
        fg.addColorStop(1, 'rgba(255,230,160,0.9)');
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
      } else if (pr.kind === 'orb' || pr.kind === 'shard') {
        const r = pr.r;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.4);
        gr.addColorStop(0, 'rgba(230,250,255,0.95)');
        gr.addColorStop(0.35, 'rgba(120,210,255,0.6)');
        gr.addColorStop(1, 'rgba(50,120,255,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(0, 0, r * 2.4, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#dff6ff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.6, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(200,245,255,0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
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
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(p.x, p.y, s.radius * 0.45, p.x, p.y, s.radius + s.band);
    gr.addColorStop(0, 'rgba(255,160,60,0)');
    gr.addColorStop(0.6, hexA(col, 0.1));
    gr.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.radius + s.band, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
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
    ctx.restore();
  }

  drawCharacters(ctx, game, view) {
    const list = [];
    for (const e of game.enemies) {
      if (!this.inView(view, e.x, e.y, e.size)) continue;
      list.push({ y: e.y, kind: 'enemy', e });
    }
    if (this.inView(view, game.player.x, game.player.y, 120)) list.push({ y: game.player.y, kind: 'player' });
    for (const b of game.barriers) {
      if (this.inView(view, b.x, b.y, b.r + 60)) list.push({ y: b.y, kind: 'rock', b });
    }
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.kind === 'enemy') this.drawEnemy(ctx, it.e, game);
      else if (it.kind === 'rock') {
        if (!it.b._spr) it.b._spr = this.makeRockSprite(it.b, game.stage);
        const spr = it.b._spr;
        ctx.drawImage(spr.c, it.b.x - spr.w / 2, it.b.y - spr.h * 0.62, spr.w, spr.h);
      } else this.drawPlayer(ctx, game);
    }
  }

  drawShadow(ctx, x, y, w, h = 0.34) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * h, 0, 0, TAU);
    ctx.fill();
  }

  drawEnemy(ctx, e, game) {
    const img = this.getImg(e.def.img);
    const size = e.size;
    const bob = Math.sin(e.bob) * (e.boss ? 2.5 : 2);
    const spawnScale = e.spawnT > 0 ? 1 - e.spawnT / 1.2 : 1;
    // 그림자
    this.drawShadow(ctx, e.x, e.y + size * 0.28, size * 0.36);
    if (e.boss || e.elite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const col = e.boss ? '#ff5028' : '#ffaa46';
      const r = size * (e.boss ? 1.7 : 1.2);
      ctx.globalAlpha = e.boss ? 0.55 : 0.4;
      ctx.drawImage(glowSprite(col, 128), e.x - r / 2, e.y - r * 0.35, r, r * 0.7);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    if (img) {
      const h = size * (e.boss ? 1.0 : 1.05) * clamp(spawnScale, 0.3, 1);
      const sprite = this.getSprite(e.def.img, h);
      const flip = Math.cos(e.angle) < 0 ? -1 : 1;
      ctx.save();
      ctx.translate(e.x, e.y + size * 0.26 + bob);
      ctx.scale(flip, 1);
      if (sprite) ctx.drawImage(sprite.c, -sprite.w * 0.46, -sprite.h, sprite.w, sprite.h);
      ctx.restore();
      if (e.flash > 0) {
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
      ctx.fillStyle = e.boss ? '#8a2a1a' : '#5a3a2a';
      ctx.beginPath();
      ctx.arc(e.x, e.y, size * 0.34, 0, TAU);
      ctx.fill();
    }
    // 냉기/감속 표시
    if (e.slow > 0.2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#9fe4ff';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, size * 0.32, size * 0.46, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // 중독 표시
    if (e.poisonT > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24 + Math.sin(this.t * 8) * 0.06;
      ctx.fillStyle = '#7dff8a';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y - size * 0.15, size * 0.3, size * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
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

  drawPlayer(ctx, game) {
    const p = game.player;
    const hero = game.hero;
    const img = this.getImg(hero.img);
    const size = 92;
    const bob = p.moving ? Math.abs(Math.sin(p.bob)) * -3 : Math.sin(p.bob) * 1.2;
    // 오라 + 횃불빛
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glowSprite(hero.aura, 128), p.x - 74, p.y - 52, 148, 104);
    ctx.globalAlpha = 1;
    ctx.restore();
    this.drawShadow(ctx, p.x, p.y + 6, 26, 0.38);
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
    const blink = p.invuln > 0 && p.hurtT > 0 && Math.floor(this.t * 26) % 2 === 0;
    if (img && !blink) {
      const sprite = this.getSprite(hero.img, size);
      ctx.save();
      ctx.translate(p.x, p.y + 8 + bob);
      ctx.scale(p.facing < 0 ? -1 : 1, 1);
      if (sprite) ctx.drawImage(sprite.c, -sprite.w * 0.45, -sprite.h, sprite.w, sprite.h);
      ctx.restore();
      if (p.hurtT > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.18;
        ctx.drawImage(glowSprite('#ff3b3b', 128), p.x - 45, p.y - 80, 90, 100);
        ctx.restore();
      }
    } else if (!img) {
      ctx.fillStyle = hero.aura;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 10, 16, 0, TAU);
      ctx.fill();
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
  }

  drawEffects(ctx, game, view) {
    for (const e of game.effects) {
      if (e.x !== undefined && !this.inView(view, e.x, e.y, (e.radius || 200) + 80)) continue;
      const k = clamp(e.t / e.life, 0, 1);
      const fade = 1 - k;
      if (e.type === 'explosion') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r = (e.radius || 80) * (0.4 + k * 0.9);
        const gr = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r);
        gr.addColorStop(0, `rgba(255,255,220,${0.9 * fade})`);
        gr.addColorStop(0.35, hexA(e.color, 0.65 * fade));
        gr.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(e.color, 0.8 * fade);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r * 1.02, 0, TAU);
        ctx.stroke();
        // 파편
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + e.t * 2;
          const rr = r * (0.4 + k * 0.8);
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
        const r = e.radius * (0.6 + k * 0.6);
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
  }

  drawTexts(ctx, game) {
    const zoom = game.zoom || 1;
    const inv = Math.min(2.4, Math.max(1, 1 / zoom));
    const camX = game.cam.x;
    const camY = game.cam.y;
    const vw = game.viewW || this.w;
    const vh = game.viewH || this.h;
    ctx.save();
    ctx.textAlign = 'center';
    for (const t of game.texts) {
      if (t.x < camX - 60 || t.x > camX + vw + 60 || t.y < camY - 60 || t.y > camY + vh + 60) continue;
      const k = t.t / t.life;
      const a = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      const size = (t.crit ? 24 : 17) * inv;
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = `800 ${size}px "Noto Sans KR", "Noto Sans CJK KR", system-ui, sans-serif`;
      ctx.lineWidth = 4 * Math.min(1.6, inv);
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.v, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.v, t.x, t.y);
      ctx.globalAlpha = clamp(a, 0, 1) * 0.5;
      ctx.fillStyle = '#fff';
      ctx.fillText(t.v, t.x, t.y - 1);
    }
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
