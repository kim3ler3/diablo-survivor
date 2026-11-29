// 디아블로 서바이버 — 부트스트랩 · 화면 UI · 입력
import './style.css';
import { HEROES, STAGES, WEAPONS, PASSIVES, BOSSES, MOBS, WORLD } from './data.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { Audio } from './audio.js';
import { iconSvg } from './icons.js';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const canvas = $('#game');

const BASE = import.meta.env.BASE_URL || '/';
const asset = (p) => BASE + p;

const renderer = new Renderer(canvas);
let game = new Game(renderer, {});
let selectedHero = HEROES[0].id;
let lastPhase = 'menu';
let hudSign = '';
let slotSig = '';
const keys = new Set();
const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

// ---------- 화면 크기 ----------
function fit() {
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  renderer.resize(w, h);
  game.setViewport(w, h);
  const darkSize = Math.round(Math.max(w, h) * 2.7);
  document.documentElement.style.setProperty('--dark-size', darkSize + 'px');
}

// 어둠 레이어를 캐릭터 화면 위치로 이동(CSS 합성 레이어라 캔버스 재래스터 없이 움직인다)
const darkEl = $('#fx-dark');
function updateOverlay() {
  if (!game.player) return;
  const sx = game.player.x - game.cam.x;
  const sy = game.player.y - game.cam.y;
  darkEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
}
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 120));
if (typeof ResizeObserver !== 'undefined') {
  // 주소창·폴드 펼침 등으로 #app 크기가 바뀌어도 캔버스를 정확히 맞춘다
  new ResizeObserver(() => fit()).observe(app);
}

// ---------- 홈: 영웅 선택 ----------
function renderHeroes() {
  const list = $('#hero-list');
  list.innerHTML = HEROES.map(
    (h, i) => `
    <button class="hero-card ${h.id === selectedHero ? 'sel' : ''}" data-hero="${h.id}" style="--aura:${h.aura}">
      <span class="hero-card-glow"></span>
      <img class="hero-card-img" src="${asset(h.img)}" alt="${h.name}" draggable="false" />
      <span class="hero-card-name">${h.name}</span>
      <span class="hero-card-title">${h.title}</span>
    </button>`
  ).join('');
  list.querySelectorAll('.hero-card').forEach((el) => {
    el.addEventListener('click', () => {
      selectedHero = el.dataset.hero;
      Audio.play('click');
      renderHeroes();
      renderHeroDetail();
    });
  });
  renderHeroDetail();
  renderArsenal();
  renderRecord();
}

function renderArsenal() {
  const box = $('#home-arsenal');
  if (!box) return;
  box.innerHTML =
    '<span class="arsenal-label">무기 6종 · 패시브 6종 · 초월 진화</span>' +
    Object.values(WEAPONS)
      .map(
        (w) =>
          `<span class="arsenal-chip" style="--c:${w.color}" title="${w.name} — ${w.flavor}">${iconSvg(w.icon, w.color, 16)}<b>${w.name}</b></span>`
      )
      .join('');
}

function renderRecord() {
  const el = $('#home-record');
  if (!el) return;
  let rec = null;
  try {
    rec = JSON.parse(localStorage.getItem('diablo-survivor-best') || 'null');
  } catch {}
  el.textContent = rec
    ? `최고 기록 · ${rec.stage} · 레벨 ${rec.level} · 처치 ${rec.kills} · ${rec.time}`
    : '아직 기록이 없다. 첫 생존을 남겨라.';
}

function saveRecord(info) {
  try {
    const prev = JSON.parse(localStorage.getItem('diablo-survivor-best') || 'null');
    const score = info.kills + info.level * 8;
    const prevScore = prev ? prev.kills + prev.level * 8 : -1;
    if (score > prevScore) {
      localStorage.setItem(
        'diablo-survivor-best',
        JSON.stringify({ stage: info.stage.name, level: info.level, kills: info.kills, time: fmtTime(info.time) })
      );
    }
  } catch {}
}

function renderHeroDetail() {
  const h = HEROES.find((x) => x.id === selectedHero) || HEROES[0];
  const w = WEAPONS[h.weapon];
  const bars = [
    { k: '체력', v: h.hp / 150 },
    { k: '공격', v: h.dmg / 1.2 },
    { k: '이동', v: h.speed / 230 },
    { k: '흡수', v: h.pickup / 110 },
  ];
  $('#hero-detail').innerHTML = `
    <img class="hd-portrait" src="${asset(h.img)}" alt="${h.name}" draggable="false" />
    <div class="hd-name">${h.name}<span>${h.title}</span></div>
    <div class="hd-perk">${h.perk}</div>
    <div class="hd-start">
      <span class="hd-start-icon" style="color:${w.color}">${iconSvg(w.icon, w.color, 20)}</span>
      <span>시작 무기</span><b>${w.name}</b>
    </div>
    <div class="hd-bars">
      ${bars
        .map(
          (b) => `<div class="hd-bar"><span>${b.k}</span><i><em style="width:${Math.round(Math.min(1, b.v) * 100)}%"></em></i></div>`
        )
        .join('')}
    </div>`;
}

// ---------- 스테이지 선택 ----------
function renderStages() {
  const h = HEROES.find((x) => x.id === selectedHero);
  $('#stage-hero-line').innerHTML = `<b style="color:${h.aura}">${h.name}</b> · ${h.title} — 전장을 고르면 3분간의 지옥이 시작된다`;
  $('#stage-list').innerHTML = STAGES.map(
    (s) => `
    <button class="stage-card" data-stage="${s.id}">
      <div class="stage-art stage-art-${s.floor}">
        <img class="stage-art-img" src="${asset(s.art)}" alt="" draggable="false" />
        <span class="stage-time">${Math.round(s.duration / 60)}분</span>
      </div>
      <div class="stage-body">
        <div class="stage-name">${s.name}<span>${s.sub}</span></div>
        <p class="stage-desc">${s.desc}</p>
        <div class="stage-bosses">
          ${s.bosses
            .map(
              (b, i) =>
                `<span class="stage-boss ${i === s.bosses.length - 1 ? 'final' : ''}" title="${BOSSES[b].name}">
                   <img src="${asset(BOSSES[b].img)}" alt="${BOSSES[b].name}" draggable="false"/><b>${BOSSES[b].name}</b>
                 </span>`
            )
            .join('')}
        </div>
      </div>
    </button>`
  ).join('');
  $('#stage-list').querySelectorAll('.stage-card').forEach((el) => {
    el.addEventListener('click', () => startGame(el.dataset.stage));
  });
}

// ---------- 화면 전환 ----------
function show(name) {
  $('#screen-home').classList.toggle('hidden', name !== 'home');
  $('#screen-stage').classList.toggle('hidden', name !== 'stage');
  $('#hud').classList.toggle('hidden', name !== 'game');
  $('#hud').setAttribute('aria-hidden', name !== 'game' ? 'true' : 'false');
  if (name === 'stage') renderStages();
  if (name === 'home') renderHeroes();
}

// ---------- 게임 시작 ----------
function startGame(stageId) {
  Audio.init();
  Audio.resume();
  game.start(selectedHero, stageId);
  game.phase = 'playing';
  lastPhase = 'playing';
  hideModal('#modal-levelup');
  hideModal('#modal-over');
  hideModal('#modal-pause');
  show('game');
  hudSign = '';
  slotSig = '';
  $('#hud-stage-name').textContent = game.stage.name;
  syncMuteBtn();
  buildSlots();
  updateHud(true);
  Audio.play('click');
}

function toHome() {
  game.phase = 'menu';
  game.reset();
  show('home');
  hideModal('#modal-levelup');
  hideModal('#modal-over');
  hideModal('#modal-pause');
  Audio.setMusicMode(null);
}

// ---------- HUD ----------
function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function buildSlots() {
  const box = $('#hud-slots');
  box.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const d = document.createElement('div');
    d.className = 'slot empty';
    d.dataset.i = i;
    box.appendChild(d);
  }
}

function updateSlots() {
  const sig = game.wpns.map((w) => w.id + w.lv + (w.evo ? 'e' : '')).join(',') + '|' + Object.entries(game.passives).map(([k, v]) => k + v).join(',');
  if (sig === slotSig) return;
  slotSig = sig;
  const box = $('#hud-slots');
  const items = [];
  for (const w of game.wpns) {
    const def = WEAPONS[w.id];
    const name = w.evo ? def.evo.name : def.name;
    const color = w.evo ? def.evo.color : def.color;
    items.push({ html: iconSvg(def.icon, color, 22), lv: w.evo ? '★' : w.lv, color, title: `${name} Lv.${w.lv}`, evo: w.evo });
  }
  for (const [id, lv] of Object.entries(game.passives)) {
    const def = PASSIVES[id];
    items.push({ html: iconSvg(def.icon, def.color, 20), lv, color: def.color, title: `${def.name} Lv.${lv}`, passive: true });
  }
  const slots = box.children;
  for (let i = 0; i < slots.length; i++) {
    const el = slots[i];
    const it = items[i];
    if (!it) {
      el.className = 'slot empty';
      el.innerHTML = '';
      continue;
    }
    el.className = 'slot' + (it.evo ? ' evo' : '') + (it.passive ? ' passive' : '');
    el.style.setProperty('--c', it.color);
    el.innerHTML = `<span class="slot-icon">${it.html}</span><span class="slot-lv">${it.lv}</span>`;
    el.title = it.title;
  }
}

function updateHud(force = false) {
  if (game.phase === 'menu' && !force) return;
  const p = game.player;
  if (!p) return;
  const xpPct = Math.min(100, (p.xp / p.xpNext) * 100);
  const sig = [p.level, Math.round(xpPct), Math.ceil(game.time), game.kills, game.gold, game.speed, game.boss ? game.boss.id + Math.round(game.boss.hp) : 'n', game.finalPhase].join('|');
  if (sig === hudSign) {
    return;
  }
  hudSign = sig;
  $('#hud-level').textContent = p.level;
  $('#hud-xp-fill').style.width = xpPct + '%';
  $('#hud-kills').textContent = game.kills;
  $('#hud-gold').textContent = game.gold;
  $('#hud-speed-chip').textContent = game.speed + 'x';
  $('#btn-speed').textContent = game.speed + 'x';
  const remain = Math.max(0, game.stage.duration - game.time);
  $('#hud-timer').textContent = game.finalPhase ? '최종 결전' : fmtTime(remain);
  $('#hud-timer').classList.toggle('final', game.finalPhase);
  const warn = $('#hud-boss-warn');
  warn.classList.toggle('hidden', !(game.bossWarn > 0));
  document.body.dataset.lowhp = p.hp / p.maxHp < 0.3 ? '1' : '0';
  // 보스 바
  const bb = $('#hud-boss');
  if (game.boss && !game.boss.dead) {
    bb.classList.remove('hidden');
    $('#hud-boss-name').textContent = game.boss.def.name;
    const pct = Math.max(0, (game.boss.hp / game.boss.maxHp) * 100);
    $('#hud-boss-fill').style.width = pct + '%';
    $('#hud-boss-hp-txt').textContent = Math.ceil(pct) + '%';
  } else {
    bb.classList.add('hidden');
  }
  updateSlots();
  if (game.phase !== lastPhase) {
    lastPhase = game.phase;
    document.body.dataset.phase = game.phase;
  }
}
// ---------- 레벨업 카드 ----------
function openCards(chest) {
  game.phase = 'levelup';
  const choices = game.buildChoices(3, chest);
  $('#levelup-level').textContent = game.player.level;
  $('#levelup-sub').textContent = chest ? '보물상자 — 초월의 기회를 잡아라' : '힘을 선택하라';
  document.querySelector('.levelup-kicker').textContent = chest ? 'TREASURE' : 'LEVEL UP';
  const box = $('#card-list');
  box.innerHTML = choices
    .map(
      (c, i) => `
    <button class="pick-card k-${c.kind}" data-idx="${i}" style="--c:${c.color}; animation-delay:${i * 60}ms">
      <div class="pick-top">
        <span class="pick-icon">${iconSvg(c.icon, c.color, 30)}</span>
        <span class="pick-badge">${c.badge}</span>
      </div>
      <div class="pick-title">${c.title}</div>
      <div class="pick-sub">${c.sub}</div>
      <div class="pick-desc">${c.desc}</div>
      <div class="pick-pips">${pips(c)}</div>
    </button>`
    )
    .join('');
  box.querySelectorAll('.pick-card').forEach((el) => {
    el.addEventListener('click', () => pick(choices[Number(el.dataset.idx)]));
  });
  $('#modal-levelup').classList.remove('hidden');
  Audio.play('click');
}

function pips(c) {
  if (c.kind === 'evolve') return '<span class="pip-on">초월 각성</span>';
  if (c.kind === 'heal' || c.kind === 'gold') return '';
  const lv = c.level || 1;
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
}

function pick(card) {
  hideModal('#modal-levelup');
  game.applyCard(card);
}

// ---------- 결과 화면 ----------
function showOver(info) {
  const win = info.victory;
  $('#over-kicker').textContent = win ? 'VICTORY' : 'YOU DIED';
  $('#over-kicker').className = 'levelup-kicker ' + (win ? 'win' : 'lose');
  $('#over-title').textContent = win ? '지옥을 정복했다' : '어둠에 삼켜졌다';
  $('#over-sub').textContent = win
    ? `${info.stage.name}의 군주를 쓰러뜨렸다.`
    : `${info.stage.name}에서 ${fmtTime(info.time)} 동안 버텼다.`;
  const wl = info.weapons
    .map((w) => {
      const d = WEAPONS[w.id];
      return `<span class="ov-w" style="--c:${w.evo ? d.evo.color : d.color}">${iconSvg(d.icon, w.evo ? d.evo.color : d.color, 16)}<b>${w.evo ? d.evo.name : d.name}</b><i>${w.evo ? '★' : 'Lv.' + w.lv}</i></span>`;
    })
    .join('');
  $('#over-stats').innerHTML = `
    <div class="ov-grid">
      <div><span>생존 시간</span><b>${fmtTime(info.time)}</b></div>
      <div><span>레벨</span><b>${info.level}</b></div>
      <div><span>처치</span><b>${info.kills}</b></div>
      <div><span>금화</span><b>${info.gold}</b></div>
      <div><span>초당 피해</span><b>${info.dps}</b></div>
      <div><span>영웅</span><b>${info.hero.name}</b></div>
    </div>
    <div class="ov-weapons">${wl}</div>`;
  $('#modal-over').classList.remove('hidden');
}

// ---------- 모달 ----------
function hideModal(sel) {
  $(sel).classList.add('hidden');
}

function syncMuteBtn() {
  const btn = $('#btn-mute');
  btn.textContent = Audio.isMuted ? '✕' : '♪';
  btn.classList.toggle('off', Audio.isMuted);
}

// ---------- 입력 ----------
function applyInput() {
  if (!game.player) return;
  let ix = 0;
  let iy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
  if (joy.active) {
    ix += joy.dx;
    iy += joy.dy;
  }
  const len = Math.hypot(ix, iy);
  if (len > 1) {
    ix /= len;
    iy /= len;
  }
  game.player.moveX = ix;
  game.player.moveY = iy;
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (game.phase === 'playing') doPause();
    else if (game.phase === 'paused') doResume();
  }
  if (game.phase === 'levelup' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    const idx = Number(e.code.slice(-1)) - 1;
    const btn = document.querySelectorAll('.pick-card')[idx];
    btn?.click();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const joyEl = $('#joystick');
const knob = joyEl.querySelector('.joystick-knob');

function placeJoy() {
  joyEl.style.left = joy.ox + 'px';
  joyEl.style.top = joy.oy + 'px';
  knob.style.transform = `translate(${joy.dx * 52}px, ${joy.dy * 52}px)`;
}

app.addEventListener('pointerdown', (e) => {
  if (game.phase !== 'playing') return;
  if (e.target.closest('button') || e.target.closest('.modal')) return;
  if (joy.active) return;
  joy.active = true;
  joy.id = e.pointerId;
  joy.ox = e.clientX;
  joy.oy = e.clientY;
  joy.dx = 0;
  joy.dy = 0;
  joyEl.classList.remove('hidden');
  placeJoy();
  try {
    app.setPointerCapture(e.pointerId);
  } catch {}
});

app.addEventListener('pointermove', (e) => {
  if (!joy.active || e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox;
  let dy = e.clientY - joy.oy;
  const max = 58;
  const len = Math.hypot(dx, dy);
  if (len > max) {
    dx = (dx / len) * max;
    dy = (dy / len) * max;
  }
  joy.dx = dx / max;
  joy.dy = dy / max;
  placeJoy();
});

function endJoy(e) {
  if (!joy.active) return;
  if (e && joy.id !== null && e.pointerId !== undefined && e.pointerId !== joy.id) return;
  joy.active = false;
  joy.id = null;
  joy.dx = 0;
  joy.dy = 0;
  joyEl.classList.add('hidden');
}
app.addEventListener('pointerup', endJoy);
app.addEventListener('pointercancel', endJoy);
window.addEventListener('pointerup', endJoy);

// ---------- 버튼 ----------
function doPause() {
  if (game.phase !== 'playing' && game.phase !== 'levelup') return;
  if (game.phase === 'levelup') return;
  game.startPause();
  const p = game.player;
  $('#pause-stats').innerHTML = `
    <div><span>레벨</span><b>${p.level}</b></div>
    <div><span>생존</span><b>${fmtTime(game.time)}</b></div>
    <div><span>처치</span><b>${game.kills}</b></div>
    <div><span>금화</span><b>${game.gold}</b></div>`;
  $('#modal-pause').classList.remove('hidden');
}
function doResume() {
  game.resume();
  hideModal('#modal-pause');
}

$('#btn-start').addEventListener('click', () => {
  Audio.init();
  Audio.resume();
  Audio.play('click');
  show('stage');
});
$('#btn-stage-back').addEventListener('click', () => {
  Audio.play('click');
  show('home');
});
$('#btn-pause').addEventListener('click', doPause);
$('#btn-resume').addEventListener('click', doResume);
$('#btn-quit').addEventListener('click', () => {
  hideModal('#modal-pause');
  toHome();
});
$('#btn-speed').addEventListener('click', () => {
  game.speed = game.speed === 1 ? 2 : 1;
  Audio.play('click');
  hudSign = '';
});
$('#btn-mute').addEventListener('click', () => {
  Audio.init();
  Audio.resume();
  Audio.toggleMute();
  syncMuteBtn();
});
$('#btn-retry').addEventListener('click', () => {
  hideModal('#modal-over');
  startGame(game.stage.id);
});
$('#btn-home').addEventListener('click', () => {
  hideModal('#modal-over');
  toHome();
});

// ---------- 게임 훅 ----------
function bindGameHooks() {
  game.hooks = {
    onLevelUp: () => {
      if (game.phase !== 'levelup') game.phase = 'levelup';
      openCards(game.pendingChest);
    },
    onCardsClosed: () => {
      lastPhase = 'playing';
    },
    onHurt: (dmg) => {
      const el = $('#fx-hurt');
      el.classList.remove('on');
      void el.offsetWidth;
      el.classList.add('on');
    },
    onEnd: (info) => {
      saveRecord(info);
      showOver(info);
    },
    onWarn: () => {
      $('#hud-boss-warn').classList.remove('hidden');
    },
    onToast: () => {},
    onEvolve: () => {
      hudSign = '';
    },
  };
}

// ---------- 루프 ----------
let lastTs = 0;
function loop(ts) {
  const dt = lastTs ? Math.min(100, ts - lastTs) : 16;
  lastTs = ts;
  applyInput();
  game.frame(dt);
  if (game.phase !== 'menu') updateHud();
  updateOverlay();
  requestAnimationFrame(loop);
}

// ---------- 부트 ----------
async function boot() {
  bindGameHooks();
  fit();
  renderHeroes();
  syncMuteBtn();
  Audio.onMuteChange(syncMuteBtn);
  const loadingEl = $('#loading');
  const total = await renderer.preload((p) => {
    const t = loadingEl.querySelector('.loading-text');
    if (t) t.textContent = `지옥으로 통하는 문을 여는 중… ${Math.round(p * 100)}%`;
  });
  window.__ds = {
    game,
    renderer,
    keys,
    audio: Audio,
    ui: { show, startGame, toHome, openCards, pick },                             
    assets: total,
    state: () => game.getSnapshot(),
    version: '0.1.0',
  };
  loadingEl.classList.add('done');
  setTimeout(() => loadingEl.remove(), 600);
  show('home');
  document.body.dataset.ready = '1';
  requestAnimationFrame(loop);
}

boot();
