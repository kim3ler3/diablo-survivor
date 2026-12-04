// 다크 서바이버스 — 부트스트랩 · 화면 UI · 입력
import './style.css';
// PROJECT 4 PHASE B — ASHCUT 통합 디자인 시스템(토큰·컴포넌트·터치/타이포 바닥)
import './design-system.css';
// PROJECT 4 PHASE C — 메인 로비(레이아웃·계정 바·출격 패널)
import './lobby.css';
import { HEROES, STAGES, WEAPONS, WEAPON_IDS, PASSIVES, BOSSES, MOBS, WORLD, weaponsFor, allWeaponsFor, heroById, isHeroEnabled, isWeaponEnabled, activeHeroes, heroesWhereEnabled, resolveHeroId, contentModeOf, setContentMode, DEFAULT_HERO_ID, DIFFICULTIES, DEFAULT_DIFFICULTY, difficultyById, MAX_WEAPONS, MAX_PASSIVES, LEVEL_MODES, DEFAULT_LEVEL_MODE, normalizeLevelMode, GROWTH_STEPS } from './data.js';
// PHASE G — 전장 바이옴 정의(검증 스크립트가 디버그 번들에서 직접 읽는다)
import { BIOMES, BIOME_IDS, LAYER_ORDER, BACKGROUND_LAYERS, GAMEPLAY_LAYERS, biomeSummary, layerOrderValid } from './biomes.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { DEATH_HOLD } from './sprites.js';
import { Audio } from './audio.js';
import { WEAPON_ART, FX, FX_PREF_KEY, reseedFxRand } from './fx.js';
import { iconSvg, weaponIconSvg, ICON_META } from './icons.js';
// PHASE J — 그래픽 품질 3단계(낮음·보통·높음) 정의·저장
import { QUALITY_INFO, QUALITY_LEVELS, normalizeQuality, readQuality, writeQuality } from './quality.js';
import * as Account from './account.js';
// PHASE G — 도감의 미발견 칸에 역할 힌트(광역·단일 등)를 붙이기 위해 정적 설명표를 읽는다(읽기 전용)
import { WEAPON_CODEX } from './codex.js';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const canvas = $('#game');

// ---------- PHASE I — 공용 아이콘 도우미 ----------
/** 텍스트 없이 아이콘만 보이는 버튼 — 스크린리더용 글자는 sr-only 로 남긴다 */
function setGlyphButton(btn, icon, label, size = 16) {
  if (!btn) return;
  btn.innerHTML = iconSvg(icon, 'currentColor', size) + `<span class="sr-only">${label}</span>`;
}
/** 아이콘 + 라벨 한 줄 (통계 칸 등) */
const icoLabel = (icon, color = 'currentColor', size = 12) => `<i class="stat-ico">${iconSvg(icon, color, size)}</i>`;
/** 무기/초월 아이콘 — 무기 정의에서 바로 */
const wIcon = (id, evo, color, size) => weaponIconSvg(id, !!evo, color, size);
/** 도전과제 아이콘 */
const chIcon = (id, color, size = 15) => iconSvg(`challenge.${id}`, color, size);
const chMeta = (id) => ICON_META[`challenge.${id}`] || { color: '#d6b06e' };

const BASE = import.meta.env.BASE_URL || '/';
const asset = (p) => BASE + p;

// PHASE F — 디버그 API/테스트 모드는 개발 서버와 명시적 플래그 빌드에서만 열린다.
// 운영 빌드(dist 기본)에는 window.__ds가 없고, 테스트 전용 직업 5종 모드도 열리지 않는다.
const DEBUG_API = !!import.meta.env.DEV || import.meta.env.VITE_DS_DEBUG === '1';

// v2.2 — 배속 순환 (최대 3배속)
const SPEEDS = [1, 1.5, 2, 3];
// v2.4 — 데미지 표시 모드 (전체 · 간략 · 끄기), localStorage에 저장
const DMG_KEY = 'diablo-survivor-dmg-mode';
const DMG_MODES = ['full', 'brief', 'off'];
const DMG_DESC = {
  full: '모든 피해를 그대로 표시 (상한만 적용)',
  brief: '중요 피해 강조 · 반복 피해 병합',
  off: '숫자를 만들지 않아 가장 가볍다',
};
const fmtSpeed = (v) => `${v}x`;
const fmtGold = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');
// PHASE C — 배율은 소수 둘째 자리까지만(1 → '1', 1.95 → '1.95')
const fmtMul = (n) => (Math.round((Number(n) || 0) * 100) / 100).toString();
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const renderer = new Renderer(canvas);
// PHASE J — 저장된 그래픽 품질을 첫 프레임 전에 적용한다(기본 '보통' = 기존 연출 그대로).
let qualityLevel = renderer.setQuality(readQuality());
let game = new Game(renderer, {});
// v2.7 — 예전에 저장된 직업 선택이 있으면 존중하되, 비활성 직업이면 활성 직업으로 fallback
const HERO_STORE_KEY = 'diablo-survivor-hero';
function loadHeroPreference() {
  try {
    const raw = localStorage.getItem(HERO_STORE_KEY);
    if (!raw) return DEFAULT_HERO_ID;
    const v = JSON.parse(raw);
    return typeof v === 'string' ? resolveHeroId(v) : DEFAULT_HERO_ID;
  } catch {
    return DEFAULT_HERO_ID;
  }
}
let selectedHero = loadHeroPreference();
let selectedDifficulty = DEFAULT_DIFFICULTY;
// PHASE E — 이번 세션에서 마지막으로 출격한 전장(저장하지 않는다). 로비 상태 칩에만 쓴다.
let lastStageId = null;
let lastPhase = 'menu';
let hudSign = '';
let slotSig = '';
// v2.5 — 보스 체력바 부드러운 감소(지연 트레일)
let bossBarId = null;
let bossBarPct = 100;
let bossBarTrail = 100;
// v2.2 — 한 판 정산은 한 번만 (계정 금전 중복 지급 방지)
let runSerial = 0;
let settledSerial = -1;
let runAccountId = null; // 이 판을 시작한 계정 아이디(정산 대상 확인용)
let acctMode = 'login';
const keys = new Set();
const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
const pointers = new Map();
let pinch = null;

// ---------- 화면 크기 ----------
function fit() {
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  renderer.resize(w, h);
  game.setViewport(w, h);
  updateDarkSize();
}

// 줌아웃할수록 훨팅 넓게 밝히는 어둠 범위도 넓힌다
function updateDarkSize() {
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  const z = game.zoom || 1;
  const darkSize = Math.round(Math.max(w, h) * 2.7 * Math.pow(1 / z, 0.45));
  document.documentElement.style.setProperty('--dark-size', darkSize + 'px');
}

// 어둠 레이어를 캐릭터 화면 위치로 이동(CSS 합성 레이어라 캔버스 재래스터 없이 움직인다)
const darkEl = $('#fx-dark');
let lastZoomCss = 0;
function updateOverlay() {
  if (!game.player) return;
  const z = game.zoom || 1;
  const sx = (game.player.x - game.cam.x) * z;
  const sy = (game.player.y - game.cam.y) * z;
  darkEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
  if (Math.abs(z - lastZoomCss) > 0.02) {
    lastZoomCss = z;
    updateDarkSize();
  }
}
window.addEventListener('resize', () => {
  fit();
  setTimeout(fit, 120);
});
window.addEventListener('orientationchange', () => setTimeout(fit, 120));
if (typeof ResizeObserver !== 'undefined') {
  // 주소창·폴드 펼침 등으로 #app 크기가 바뀌어도 캔버스를 정확히 맞춘다
  new ResizeObserver(() => fit()).observe(app);
}

// ---------- PHASE D — 영웅 전술 요약(표시 전용 문구) ----------
// 수치·능력치·무기는 data.js에서 그대로 읽는다. 여기 문구는 '어떻게 싸우는가'만 설명한다.
const HERO_TACTICS = {
  amazon: {
    role: '원거리 · 기동',
    style: '부채꼴 화살로 넓게 견제하고, 거리를 벌려 싸운다.',
    edge: '화살 관통 · 다수 적중',
    caution: '단일 화력이 낮다',
  },
  sorceress: {
    role: '원거리 · 광역',
    style: '얼음과 번개로 무리를 묶고, 한 번에 지운다.',
    edge: '광역 · 연쇄 냉기',
    caution: '붙으면 무너진다',
  },
  barbarian: {
    role: '근접 · 돌파',
    style: '회오리와 망치로 적진을 갈아버린다.',
    edge: '근접 광역 · 밀어내기',
    caution: '원거리 견제가 없다',
  },
};
const tacticsOf = (h) => HERO_TACTICS[h.id] || { role: h.title, style: h.perk, edge: '', caution: '' };

// 대표 스탯 4종 — 막대 폭은 기존 기준값(최대치)을 그대로 쓰고, 순위만 활성 직업 사이에서 계산한다.
const STAT_ROWS = [
  { k: '체력', key: 'hp', max: 150, fmt: (v) => String(Math.round(v)) },
  { k: '공격', key: 'dmg', max: 1.2, fmt: (v) => String(+Number(v).toFixed(2)) },
  { k: '이동', key: 'speed', max: 230, fmt: (v) => String(Math.round(v)) },
  { k: '흡수', key: 'pickup', max: 110, fmt: (v) => String(Math.round(v)) },
];
/** 활성 직업(2~5명) 사이의 스탯 순위 — 같은 값은 같은 순위 */
function statRanks(heroes = activeHeroes()) {
  const out = {};
  for (const s of STAT_ROWS) {
    const vals = [...new Set(heroes.map((h) => h[s.key]))].sort((a, b) => b - a);
    out[s.key] = new Map(heroes.map((h) => [h.id, vals.indexOf(h[s.key]) + 1]));
  }
  return out;
}
function rankedStats(h, ranks) {
  return STAT_ROWS.map((s) => {
    const rank = (ranks[s.key] && ranks[s.key].get(h.id)) || 1;
    return { ...s, rank, n: s.fmt(h[s.key]), pct: Math.round(Math.min(1, Math.max(0.02, h[s.key] / s.max)) * 100) };
  });
}

// ---------- 홈: 영웅 선택 ----------
function renderHeroes() {
  // v2.7 — 비활성 직업이 선택된 상태라면 활성 직업으로 안전하게 전환
  if (!isHeroEnabled(selectedHero)) selectedHero = resolveHeroId(selectedHero);
  const list = $('#hero-list');
  const heroes = activeHeroes();
  const ranks = statRanks(heroes);
  list.dataset.count = String(heroes.length);
  list.innerHTML = heroes.map(
    (h) => {
      const tac = tacticsOf(h);
      const top = rankedStats(h, ranks).find((s) => s.rank === 1) || rankedStats(h, ranks)[0];
      return `
    <button class="hero-card ${h.id === selectedHero ? 'sel' : ''}" data-hero="${h.id}" style="--aura:${h.aura}" aria-pressed="${h.id === selectedHero ? 'true' : 'false'}" title="${h.name} — ${h.title} · ${tac.role}">
      <span class="hero-card-glow"></span>
      <span class="hero-card-sigil" title="${h.name} · ${h.title}">${iconSvg('class.' + h.id, h.aura, 17)}</span>
      <img class="hero-card-img" src="${asset(h.img)}" alt="${h.name}" draggable="false" />
      <span class="hero-card-body">
        <span class="hero-card-name">${h.name}</span>
        <span class="hero-card-title">${h.title}</span>
        <span class="hero-card-roleline">${tac.role}</span>
        <span class="hero-card-meta">
          <span class="hero-card-role">${tac.role}</span>
          <span class="hero-card-top" title="3직업 중 ${top.k} 1위 — ${top.n}">${iconSvg('ui.star', '#ffd166', 10)}<b>${top.k} 1위</b></span>
        </span>
        <span class="hero-card-perk">${h.perk}</span>
        <span class="hero-card-kit" aria-hidden="true">${weaponsFor(h.id).map((id) => wIcon(id, false, WEAPONS[id].color, 13)).join('')}</span>
      </span>
      <span class="hero-card-mark" aria-hidden="true">선택</span>
    </button>`;
    }
  ).join('');
  list.querySelectorAll('.hero-card').forEach((el) => {
    el.addEventListener('click', () => {
      if (selectedHero === el.dataset.hero) return;
      selectedHero = el.dataset.hero;
      Audio.play('click');
      renderHeroes();
      renderHeroDetail();
    });
  });
  renderHeroDetail();
  renderArsenal();
  renderDifficulty();
  renderRecord();
  renderAccount();
  renderLaunchState();
}

/**
 * PHASE C/D — 출격 상태(영웅·난이도·전장)를 시작 버튼 위에 한 줄로.
 * PHASE E — 전장 칸이 '미선택'이 아니라 '다음 단계'를 가리키고, 이번 세션에 출격한 전장이 있으면 그 이름을 남긴다.
 */
const STAGE_TINT = { forest: '#a8e08e', hell: '#ff8a52', cow: '#c8df7a' };
function renderLaunchState() {
  const box = $('#launch-state');
  if (!box) return;
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  const d = difficultyById(selectedDifficulty);
  const st = lastStageId ? STAGES.find((s) => s.id === lastStageId) || null : null;
  box.innerHTML =
    `<span class="ls-chip" style="--c:${h.aura}" title="선택한 영웅 — ${h.name} · ${h.title}">${iconSvg('class.' + h.id, h.aura, 13)}<b>${h.name}</b></span>` +
    `<span class="ls-chip" style="--c:${d.color}" title="선택한 난이도 — ${d.desc}"><i class="ls-dot" aria-hidden="true"></i><b>${d.name}</b></span>` +
    (st
      ? `<span class="ls-chip ls-stage" style="--c:${STAGE_TINT[st.id] || '#d6b06e'}" title="지난 출격 전장 — ${st.name}. 시작을 누르면 전장·난이도를 다시 고른다">${iconSvg('stage.' + st.id, STAGE_TINT[st.id] || '#d6b06e', 13)}<b>${st.name}</b></span>`
      : `<span class="ls-chip ls-pending" title="시작을 누르면 전장 3곳 중 하나를 고른다">${iconSvg('ui.progress', '#a08a67', 13)}<b>전장 선택</b></span>`);
  const sub = $('#btn-start .bs-sub');
  if (sub) sub.textContent = st ? `${st.name} · 3분 생존` : `전장 3곳 · 3분 생존`;
}

// ---------- 홈: 난이도 선택 (쉬움 · 보통 · 어려움) ----------
/** PHASE E — 난이도는 로비와 전장 선택 화면이 같은 값을 본다 */
function pickDifficulty(id) {
  if (!DIFFICULTIES.some((d) => d.id === id) || id === selectedDifficulty) return selectedDifficulty;
  selectedDifficulty = id;
  Audio.play('click');
  renderDifficulty();
  renderLaunchState();
  renderStages();
  return selectedDifficulty;
}

function renderDifficulty() {
  const box = $('#diff-btns');
  if (!box) return;
  box.innerHTML = DIFFICULTIES.map(
    (d) => `
    <button class="diff-btn ${d.id === selectedDifficulty ? 'sel' : ''}" data-diff="${d.id}" style="--c:${d.color}" title="${d.desc}" aria-pressed="${d.id === selectedDifficulty ? 'true' : 'false'}">
      <b>${d.name}</b>
      <small>${d.sub}</small>
      <em class="diff-mul">적×${fmtMul(d.hpMul)} · 금화×${fmtMul(d.goldMul)}</em>
    </button>`
  ).join('');
  box.querySelectorAll('.diff-btn').forEach((el) => {
    el.addEventListener('click', () => {
      if (selectedDifficulty === el.dataset.diff) return;
      selectedDifficulty = el.dataset.diff;
      Audio.play('click');
      renderDifficulty();
      renderLaunchState();
      renderStages();
    });
  });
}

function renderArsenal() {
  const box = $('#home-arsenal');
  if (!box) return;
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  const sig = WEAPONS[h.weapon] || WEAPONS[weaponsFor(h.id)[0]] || null;
  const sigPassive = sig && PASSIVES[sig.passive] ? PASSIVES[sig.passive].name : '';
  const sigLabel = sig
    ? `${h.name} 주력 <b>${sig.name}</b><i aria-hidden="true">→</i><b class="evo">${sig.evo.name}</b><em>${sigPassive}</em>`
    : `${h.name} 초월 진화`;
  box.innerHTML =
    `<span class="arsenal-label" title="초월 진화 — 스킬 Lv.5 + 짝꿍 패시브 Lv.1이면 열린다">${sigLabel}</span>` +
    weaponsFor(h.id)
      .map((id) => WEAPONS[id])
      .map(
        (w) =>
          `<span class="arsenal-chip" style="--c:${w.evo.color}" title="${w.name} → ${w.evo.name} — ${w.evo.flavor} · 짝 패시브: ${PASSIVES[w.passive].name} Lv.1">${wIcon(w.id, true, w.evo.color, 16)}<b>${w.evo.name}</b></span>`
      )
      .join('');
}

function renderRecord() {
  const el = $('#home-record');
  if (!el) return;
  const s = Account.state();
  if (s.loggedIn) {
    const best = Account.bestOverall();
    const v = recordsView();
    const tail = `<span class="rec-extra"> · 최초 클리어 <b>${v.cleared}/${v.total}</b></span>`;
    el.innerHTML = best
      ? `최고 기록 · 진행도 <b>${best.bestPct}%</b>${tail}`
      : `아직 기록이 없다 · 첫 생존을 남겨라${tail}`;
    renderHomeLinks();
    return;
  }
  let rec = null;
  try {
    rec = JSON.parse(localStorage.getItem('diablo-survivor-best') || 'null');
  } catch {}
  el.textContent = rec
    ? `최고 기록 · ${rec.stage} · 레벨 ${rec.level} · 처치 ${rec.kills} · ${rec.time}`
    : '아직 기록이 없다 · 첫 생존을 남겨라';
  renderHomeLinks();
}

/** 홈의 작은 링크(전적·저장·안내) 상태 — 처음 쓰는 사람에게 “안내”를 깜박이게 한다 */
function renderHomeLinks() {
  const guide = $('#btn-guide');
  if (guide) guide.classList.toggle('new', !guideSeen());
  const rec = $('#btn-records');
  if (rec) rec.classList.toggle('has', Account.state().loggedIn);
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
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  const skills = weaponsFor(h.id).map((id) => WEAPONS[id]);
  const tac = tacticsOf(h);
  const bars = rankedStats(h, statRanks());
  const top = bars.find((b) => b.rank === 1) || bars[0];
  const low = bars.reduce((m, b) => (b.rank > m.rank ? b : m), bars[0]);
  const sig = WEAPONS[h.weapon] || skills[0];
  const sigPassive = PASSIVES[sig.passive].name;
  $('#hero-detail').innerHTML = `
    <div class="hd-art" style="--aura:${h.aura}">
      <img class="hd-portrait" src="${asset(h.img)}" alt="${h.name}" draggable="false" />
    </div>
    <div class="hd-info">
      <div class="hd-name">${h.name}<span class="hd-sigil">${iconSvg('class.' + h.id, h.aura, 22)}</span><span class="hd-title">${h.title}</span></div>
      <p class="hd-style">${tac.style}</p>
      <div class="hd-perk">${h.perk}</div>
      <div class="hd-bars" aria-label="대표 능력치 — 3직업 비교">
        ${bars
          .map(
            (b) => `<div class="hd-bar${b.rank === 1 ? ' top' : ''}${b.rank === low.rank && b.k === low.k ? ' low' : ''}" title="${b.k} ${b.n} — 활성 직업 중 ${b.rank}위"><span>${b.k}</span><i><em style="width:${b.pct}%"></em></i><b>${b.n}</b></div>`
          )
          .join('')}
      </div>
      <div class="hd-sig" title="주력 무기 — ${sig.name} → ${sig.evo.name} · 짝 패시브 ${sigPassive}">
        <span class="hd-sig-k">주력</span>${wIcon(sig.id, false, sig.color, 14)}<b>${sig.name}</b><i aria-hidden="true">→</i>${wIcon(sig.id, true, sig.evo.color, 14)}<b class="evo">${sig.evo.name}</b><u>${sigPassive}</u>
      </div>
      <div class="hd-skills">
        ${skills
          .map(
            (w, i) =>
              `<span class="hd-skill${i === 0 ? ' start' : ''}" style="--c:${w.color}" title="${w.name} — ${w.flavor} · 초월 ${w.evo.name} · 짝 패시브 ${PASSIVES[w.passive].name}">${wIcon(w.id, false, w.color, 15)}<b>${w.name}</b>${i === 0 ? '<i>시작</i>' : ''}</span>`
          )
          .join('')}
      </div>
    </div>
    <div class="hd-tactics" style="--aura:${h.aura}">
      <span class="hd-tac role" title="전투 스타일 — ${tac.style}">${iconSvg('class.' + h.id, h.aura, 12)}<b>${tac.role}</b><em>${tac.style}</em></span>
      <span class="hd-tac good" title="강점 — ${tac.edge}">${iconSvg('ui.star', '#ffd166', 11)}<b>강점 ${top.k} 1위</b><em>${tac.edge}</em></span>
      <span class="hd-tac bad" title="약점 — ${tac.caution}">${iconSvg('ui.alert', '#ff9a86', 11)}<b>약점 ${low.k} 최저</b><em>${tac.caution}</em></span>
    </div>`;
}

// ---------- 계정 (로그인 · 영구 금전 · 강화) ----------
function renderAccount() {
  const bar = $('#account-bar');
  if (!bar) return;
  const s = Account.state();
  const badge = $('#acct-badge');
  const nameEl = $('#acct-name');
  const goldEl = $('#acct-gold');
  if (s.loggedIn) {
    badge.textContent = 'ACCOUNT';
    badge.classList.add('on');
    nameEl.innerHTML = `<b>${escapeHtml(s.id)}</b> <em>공 ${s.upgrades.atk} · 방 ${s.upgrades.def} · 체 ${s.upgrades.hp}</em>`;
    goldEl.querySelector('b').textContent = fmtGold(s.gold);
    goldEl.classList.remove('hidden');
    $('#btn-shop').classList.remove('hidden');
    $('#btn-login').classList.add('hidden');
    $('#btn-logout').classList.remove('hidden');
    const acctBtn = $('#btn-account');
    if (acctBtn) acctBtn.classList.remove('hidden');
    $('#btn-challenges').classList.remove('hidden');
    $('#btn-codex').classList.remove('hidden');
    const chBadge = $('#ch-badge');
    if (chBadge) {
      const p = s.challenges.pending;
      chBadge.textContent = String(p);
      chBadge.classList.toggle('hidden', p <= 0);
    }
    const chBtn = $('#btn-challenges');
    if (chBtn) chBtn.title = `도전과제 ${s.challenges.done}/${s.challenges.total} 달성 · 받을 보상 ${s.challenges.pending}건`;
  } else {
    badge.textContent = 'GUEST';
    badge.classList.remove('on');
    nameEl.textContent = '게스트 — 로그인하면 기록이 저장됩니다';
    goldEl.classList.add('hidden');
    $('#btn-shop').classList.add('hidden');
    $('#btn-login').classList.remove('hidden');
    $('#btn-logout').classList.add('hidden');
    const acctBtn = $('#btn-account');
    if (acctBtn) acctBtn.classList.add('hidden');
    $('#btn-challenges').classList.add('hidden');
    $('#btn-codex').classList.add('hidden');
  }
  const dataBox = $('#acct-data');
  if (dataBox && $('#modal-account') && !$('#modal-account').classList.contains('hidden')) dataBox.classList.toggle('hidden', !s.loggedIn);
  renderHomeLinks();
  renderStorageNotice();
}

function setAcctMode(mode = 'login') {
  acctMode = mode === 'signup' || mode === 'manage' ? mode : 'login';
  const signup = acctMode === 'signup';
  const manage = acctMode === 'manage';
  const s = Account.state();
  $('#acct-kicker').textContent = manage ? 'ACCOUNT' : signup ? 'NEW ACCOUNT' : 'ACCOUNT';
  $('#acct-title').textContent = manage ? s.id || '계정' : signup ? '회원가입' : '로그인';
  $('#acct-sub').textContent = manage
    ? '진행도를 파일로 백업하거나 복원할 수 있다. 비밀번호는 파일에 담기지 않는다. 저장은 이 브라우저에만 있고 외부로 전송되지 않는다(비밀번호는 해시).'
    : signup
      ? '아이디와 비밀번호를 만들면 영구 금전 · 강화 · 최고 기록이 이 계정에 저장된다. 저장은 이 브라우저에만 있고 외부로 전송되지 않는다(비밀번호는 해시).'
      : '로그인하면 영구 금전 · 강화 · 최고 기록이 이 계정에 저장된다. 저장은 이 브라우저에만 있고 외부로 전송되지 않는다.';
  $('#acct-submit').textContent = signup ? '가입하고 시작' : '로그인';
  $('#acct-switch').textContent = signup ? '이미 계정이 있다면 → 로그인' : '처음이라면 → 회원가입';
  $('#acct-form').classList.toggle('hidden', manage);
  $('#acct-switch').classList.toggle('hidden', manage);
  const dataBox = $('#acct-data');
  if (dataBox) dataBox.classList.toggle('hidden', !s.loggedIn);
  acctMsg('', false);
}

function acctMsg(text, ok = false) {
  const el = $('#acct-msg');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!text && ok);
}

function openAccount(mode = 'login') {
  setAcctMode(mode);
  $('#acct-pw').value = '';
  dataMsg('');
  $('#modal-account').classList.remove('hidden');
  setTimeout(() => {
    try {
      if (!$('#acct-id').value) $('#acct-id').focus();
      else $('#acct-pw').focus();
    } catch {}
  }, 60);
}

function closeAccount() {
  hideModal('#modal-account');
}

function submitAccount() {
  const id = $('#acct-id').value.trim();
  const pw = $('#acct-pw').value;
  const res = acctMode === 'signup' ? Account.signUp(id, pw) : Account.signIn(id, pw);
  if (!res.ok) {
    acctMsg(res.msg, false);
    Audio.play('hurt');
    return res;
  }
  closeAccount();
  Audio.play('levelup');
  renderHeroes();
  renderAccount();
  if (game.phase === 'menu' && !$('#screen-stage').classList.contains('hidden')) renderStages();
  return res;
}

function doLogout() {
  Account.signOut();
  renderHeroes();
  renderAccount();
  hideModal('#modal-account');
  Audio.play('click');
}

// ---------- 저장 상태 안내 (PHASE F) ----------
let storageNoticeTimer = null;
function renderStorageNotice() {
  const el = $('#storage-notice');
  if (!el) return;
  const h = Account.storageHealth();
  const problem = h.status !== 'ok' && !!(h.notice || h.guide);
  el.classList.toggle('hidden', !problem);
  el.classList.toggle('error', h.status === 'error');
  if (!problem) {
    el.textContent = '';
    return;
  }
  el.innerHTML = `<b>${escapeHtml(h.notice || '저장 상태를 확인해 주세요')}</b><span>${escapeHtml(h.guide || '')}</span>`;
  // 이전 버전 이전·값 정리 안내는 한 번 알리고 조용히 사라진다(오류는 계속 보인다).
  if (h.status !== 'error' && (h.kind === 'migrated' || h.kind === 'out-of-range')) {
    clearTimeout(storageNoticeTimer);
    storageNoticeTimer = setTimeout(() => {
      const again = Account.storageHealth();
      if (again.kind === h.kind) el.classList.add('hidden');
    }, 9000);
  }
}

// ==========================================================================
// PROJECT 2 PHASE G — 시스템 UI · 사용 편의성
//   · 확인 모달(기본 window.confirm 대체) · 조작/성장 안내 · 전적 · 저장/복구
//   · 영구 강화 전후 효과/상한 · 도전과제 진행도·필터 · 도감 상세 · 결과 보상 계산
// ==========================================================================

// ---------- 화면 설정 저장(안내를 봤는지 등) ----------
const UI_PREFS_KEY = 'diablo-survivor-ui-prefs';
function readStore(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function uiPrefs() {
  try {
    const v = JSON.parse(readStore(UI_PREFS_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function setUiPrefs(patch) {
  const next = { ...uiPrefs(), ...patch };
  writeStore(UI_PREFS_KEY, JSON.stringify(next));
  return next;
}
const guideSeen = () => !!uiPrefs().guideSeen;
const hintsSeen = () => !!uiPrefs().hintsSeen;

// ---------- PROJECT 5 PHASE C — 레벨업 방식 3종 (#42780) ----------
//  사용자 설정은 기존 화면 설정 키(ui-prefs)에 함께 저장한다 — 계정 저장 스키마(v4)는 건드리지 않는다.
const LEVEL_MODE_INFO = {
  manual: { name: '수동', desc: '매 레벨업마다 카드 3장 중 직접 고른다', short: '카드 직접 선택' },
  growth: { name: '간편 성장', desc: `레벨업은 적게, 한 장이 ${GROWTH_STEPS}단계 · 보물상자는 자동`, short: `한 장 ${GROWTH_STEPS}단계` },
  auto: { name: '자동 성장', desc: '선택창 없이 우선순위대로 즉시 성장', short: '창 없이 자동' },
};
/** 저장된 레벨업 방식(없으면 간편 성장) */
const levelModePref = () => normalizeLevelMode(uiPrefs().levelMode || DEFAULT_LEVEL_MODE);
function setLevelModePref(mode) {
  const next = normalizeLevelMode(mode);
  setUiPrefs({ levelMode: next });
  game.setLevelMode(next);
  if (next === 'auto') hideModal('#modal-levelup');
  syncLevelModeSetting();
  return next;
}

// ---------- 확인 모달 (window.confirm 대체) ----------
let confirmResolve = null;
function askConfirm({ kicker = 'CONFIRM', title = '확인', body = '', okText = '확인', cancelText = '취소', tone = '' } = {}) {
  const el = $('#modal-confirm');
  if (!el) return Promise.resolve(false);
  $('#confirm-kicker').textContent = kicker;
  $('#confirm-title').textContent = title;
  $('#confirm-body').innerHTML = body;
  $('#confirm-ok').textContent = okText;
  $('#confirm-cancel').textContent = cancelText;
  el.dataset.tone = tone;
  el.classList.remove('hidden');
  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}
function answerConfirm(result) {
  const el = $('#modal-confirm');
  if (el) el.classList.add('hidden');
  const r = confirmResolve;
  confirmResolve = null;
  if (r) r(!!result);
}

// ---------- 조작 · 성장 안내 ----------
const GUIDE_STEPS = [
  {
    n: '01',
    key: '이동',
    icon: 'passive.moveSpeed',
    color: '#8ee0c0',
    body: '화면을 <b>드래그</b>하면 그 방향으로 움직인다. PC는 <b>WASD</b> 또는 방향키.\n<b>두 손가락</b>(마우스 휠)로 시야를 넓히고 좁힌다 — 넓게 보면 위험을 먼저 본다.',
    bodyTouch: '화면을 <b>드래그</b>하면 그 방향으로 움직인다.\n<b>두 손가락</b>으로 시야를 넓히고 좁힌다 — 넓게 보면 위험을 먼저 본다.',
    tip: '공격은 자동이다. 조준하지 않아도 알아서 쏜다.',
  },
  {
    n: '02',
    key: '레벨업 · 3지선다',
    icon: 'ui.cards',
    color: '#ff7a5c',
    body: '적을 처치하면 경험치가 떨어진다. 레벨이 오르면 <b>카드 3장</b> 중 하나를 고른다(PC는 <b>1·2·3</b> 키).',
    bodyTouch: '적을 처치하면 경험치가 떨어진다. 레벨이 오르면 <b>카드 3장</b> 중 하나를 골라 세력을 키운다 — 카드를 누르면 바로 선택된다.',
    tip: '같은 무기를 다시 고르면 레벨이 올라간다 (최대 Lv.5).',
  },
  {
    n: '03',
    key: '초월',
    icon: 'ui.awaken',
    color: '#c98bff',
    body: '무기를 <b>Lv.5</b>까지 올리고 그 무기의 <b>짝 패시브 Lv.1</b>을 얻으면 초월의 기회가 열린다.\n보물상자·레벨업 카드에 <b>초월</b> 카드가 나타나면 성능이 크게 바뀐다.',
    tip: '무기 도감에서 무기별 짝 패시브와 초월 조건을 확인할 수 있다.',
  },
  {
    n: '04',
    key: '전장 · 난이도 · 금전',
    icon: 'currency.gold',
    color: '#ffd679',
    body: '전장 <b>3곳 × 난이도 3단계</b>. 어려울수록 금전을 더 준다.\n한 판이 끝나면 <b>진행도 · 보스 · 난이도 배율 · 최초 클리어</b>로 금전을 받는다.',
    tip: '중도 나가기는 진행도만 — 보스·배율 보상이 없다.',
  },
  {
    n: '05',
    key: '영구 강화 · 저장',
    icon: 'ui.forge',
    color: '#ffb066',
    body: '홈의 <b>영구 강화소</b>에서 금전으로 공·방·체를 <b>100강</b>까지 영구 강화한다 — 다음 판이 확실히 강해진다.\n계정에 저장되고, <b>저장</b>에서 내보내기·가져오기로 백업한다.',
    tip: '도전과제 20종은 달성 후 “받기”를 눌러 금전 보상을 받는다.',
  },
];
let guideStep = 0;

function renderGuide() {
  const step = GUIDE_STEPS[guideStep];
  if (!step) return;
  // PHASE G — 손가락만 있는 기기에 "PC는 WASD · 1·2·3 키"를 안내하지 않는다
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  const bodyText = coarse && !fine && step.bodyTouch ? step.bodyTouch : step.body;
  const dots = $('#guide-dots');
  if (dots) {
    dots.innerHTML = GUIDE_STEPS.map((s, i) => `<button type="button" class="guide-dot${i === guideStep ? ' on' : ''}" data-step="${i}" aria-label="${i + 1}단계 ${escapeHtml(s.key)}">${s.n}</button>`).join('');
    dots.querySelectorAll('.guide-dot').forEach((el) => {
      el.addEventListener('click', () => {
        guideStep = Number(el.dataset.step) || 0;
        renderGuide();
      });
    });
  }
  const body = $('#guide-body');
  if (body) {
    body.innerHTML =
      `<div class="guide-head" style="--c:${step.color}"><span class="guide-ico">${iconSvg(step.icon, step.color, 26)}</span>` +
      `<span class="guide-titles"><b>${escapeHtml(step.key)}</b><small>${step.n} / ${String(GUIDE_STEPS.length).padStart(2, '0')}</small></span></div>` +
      `<p class="guide-text">${bodyText.replace(/\n/g, '<br/>')}</p>` +
      `<p class="guide-tip">${step.tip}</p>`;
  }
  const prev = $('#guide-prev');
  const next = $('#guide-next');
  if (prev) prev.disabled = guideStep === 0;
  if (next) next.textContent = guideStep >= GUIDE_STEPS.length - 1 ? '알겠다' : '다음';
  const never = $('#guide-never');
  if (never) never.classList.toggle('hidden', guideStep < GUIDE_STEPS.length - 1);
}

function openGuide(step = 0) {
  guideStep = Math.max(0, Math.min(GUIDE_STEPS.length - 1, Number(step) || 0));
  renderGuide();
  $('#modal-guide').classList.remove('hidden');
  Audio.play('click');
  return guideStep;
}

function closeGuide(markSeen = true) {
  hideModal('#modal-guide');
  if (markSeen) {
    setUiPrefs({ guideSeen: true });
    renderHomeLinks();
  }
}

// ---------- 전적 (3전장 × 3난이도 · 최초 클리어) ----------
function recordsView() {
  const s = Account.state();
  const rows = STAGES.map((st) => ({
    id: st.id,
    name: st.name,
    sub: st.sub,
    floor: st.floor,
    diffs: DIFFICULTIES.map((d) => {
      const r = (s.records && s.records[st.id] && s.records[st.id][d.id]) || null;
      return {
        id: d.id,
        name: d.name,
        color: d.color,
        rec: r
          ? {
              bestPct: Number(r.bestPct) || 0,
              bestKills: Number(r.bestKills) || 0,
              bestLevel: Number(r.bestLevel) || 0,
              runs: Number(r.runs) || 0,
              victories: Number(r.victories) || 0,
              cleared: !!r.cleared,
              clearedAt: Number(r.clearedAt) || 0,
              updatedAt: Number(r.updatedAt) || 0,
            }
          : null,
      };
    }),
  }));
  const all = rows.flatMap((r) => r.diffs);
  const cleared = all.filter((c) => c.rec && c.rec.cleared).length;
  const best = all.reduce((m, c) => Math.max(m, c.rec ? c.rec.bestPct : 0), 0);
  const runs = all.reduce((n, c) => n + (c.rec ? c.rec.runs : 0), 0);
  const victories = all.reduce((n, c) => n + (c.rec ? c.rec.victories : 0), 0);
  return { loggedIn: s.loggedIn, id: s.id, rows, total: all.length, cleared, best, runs, victories };
}

function fmtDate(ts) {
  if (!ts) return '—';
  try {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch {
    return '—';
  }
}

function renderRecords() {
  const v = recordsView();
  const box = $('#rec-body');
  if (!box) return;
  const sub = $('#rec-sub');
  if (sub) {
    sub.innerHTML = v.loggedIn
      ? `<b>${escapeHtml(v.id)}</b> · 클리어 <b>${v.cleared} / ${v.total}</b> · 최고 진행도 <b>${v.best}%</b> · 총 도전 <b>${fmtGold(v.runs)}회</b>`
      : '로그인하면 전장·난이도별 기록과 최초 클리어 보상이 계정에 남는다';
  }
  const foot = $('#rec-foot b');
  if (foot) foot.textContent = `${v.cleared} / ${v.total}`;
  box.innerHTML =
    v.rows
      .map(
        (r) => `
      <section class="rec-stage" data-stage="${r.id}">
        <div class="rec-stage-head">
          <i class="rec-stage-dot stage-art-${r.floor}"></i>
          <b>${escapeHtml(r.name)}</b><small>${escapeHtml(r.sub || '')}</small>
          <span class="rec-stage-n">${r.diffs.filter((c) => c.rec && c.rec.cleared).length}<i>/3 클리어</i></span>
        </div>
        <div class="rec-cells">
          ${r.diffs
            .map((c) => {
              const rec = c.rec;
              const cls = !rec ? 'none' : rec.cleared ? 'cleared' : 'open';
              const badge = rec && rec.cleared ? '<i class="rec-first">최초 클리어 ✓</i>' : rec ? '<i class="rec-first off">최초 클리어 —</i>' : '<i class="rec-first off">기록 없음</i>';
              return `<div class="rec-cell ${cls}" style="--c:${c.color}" data-diff="${c.id}">
                <span class="rec-diff">${c.name}</span>
                <b class="rec-pct">${rec ? rec.bestPct + '%' : '—'}</b>
                <span class="rec-state">${rec ? (rec.cleared ? '클리어' : '미클리어') : '도전 없음'}</span>
                ${badge}
                <small>${rec ? `도전 ${rec.runs}회 · 처치 ${fmtGold(rec.bestKills)}` : ''}</small>
              </div>`;
            })
            .join('')}
        </div>
      </section>`
      )
      .join('') +
    (v.loggedIn
      ? '<p class="rec-note">최초 클리어는 전장×난이도마다 한 번뿐이며 보너스 <b>+150금전</b>이 함께 들어온다.</p>'
      : '<p class="rec-note">로그인하면 기록이 저장된다 · <button type="button" class="link-btn" data-act="login">로그인</button></p>');
  // 범례는 스크롤 목록 밖(고정 바 위)에 둔다 — 목록 끝까지 내려야 보이는 안내가 되지 않게
  let legend = document.querySelector('#modal-records .rec-legend');
  if (!legend) {
    legend = document.createElement('p');
    legend.className = 'rec-legend';
    box.parentElement.insertBefore(legend, box.nextSibling);
  }
  legend.innerHTML = '<i class="rec-legend-seal">최초 클리어 ✓</i>난이도별로 처음 깰 때 +150금전 · 9칸 = 전장 3 × 난이도 3';
  box.querySelectorAll('[data-act="login"]').forEach((el) => el.addEventListener('click', () => openAccount('login')));
  return v;
}

function openRecords() {
  renderRecords();
  $('#modal-records').classList.remove('hidden');
  Audio.play('click');
  return true;
}

// ---------- 저장 · 복구 화면 ----------
const ST_KIND_LABEL = {
  '': '정상',
  ok: '정상',
  migrated: '이전 버전 → 새 형식',
  'migrated-saved': '이전 버전 → 새 형식',
  'corrupt-json': '손상 원본 보존',
  'corrupt-reset': '손상 → 빈 계정',
  'backup-restore': '직전 정상본으로 복구',
  'out-of-range': '비정상 값 정리',
  'missing-fields': '필수 값 복구',
  quota: '저장 공간 부족',
  security: '저장소 차단',
  unavailable: '저장소 사용 불가',
  compacted: '오래된 기록 정리',
  conflict: '다른 탭과 동시 저장',
  'future-version': '더 새 버전 저장본',
  unknown: '알 수 없는 오류',
};
const ST_STATUS_LABEL = { ok: '정상', warn: '주의', error: '오류' };

function storageView() {
  const h = Account.storageHealth();
  const s = Account.state();
  return {
    status: h.status || 'ok',
    kind: h.kind || '',
    kindLabel: ST_KIND_LABEL[h.kind || ''] || h.kind || '정상',
    notice: h.notice || '',
    guide: h.guide || '',
    version: h.version,
    rev: h.rev,
    backupAt: h.backupAt || 0,
    failures: h.failures || 0,
    quota: !!h.quota,
    conflicts: h.conflicts || 0,
    syncs: h.syncs || 0,
    recoveries: Array.isArray(h.recoveries) ? h.recoveries.slice(-4).reverse() : [],
    futureVersion: !!h.futureVersion,
    loggedIn: s.loggedIn,
    id: s.id,
    gold: s.gold,
    runs: s.runs,
  };
}

function renderStorage() {
  const v = storageView();
  const box = $('#st-health');
  if (!box) return;
  box.dataset.status = v.status;
  const rec = v.recoveries
    .map((r) => `<li>${escapeHtml(fmtDate(r.at))} · ${escapeHtml(ST_KIND_LABEL[r.kind] || r.kind || '기록')}</li>`)
    .join('');
  box.innerHTML = `
    <div class="st-rows">
      <div><span>상태</span><b class="st-status ${v.status}">${ST_STATUS_LABEL[v.status] || '정상'}${v.kind ? ' · ' + escapeHtml(v.kindLabel) : ''}</b></div>
      <div><span>저장 형식</span><b>v${v.version} · rev ${v.rev}</b></div>
      <div><span>마지막 백업</span><b>${fmtDate(v.backupAt)}</b></div>
      <div><span>계정</span><b>${v.loggedIn ? escapeHtml(v.id) + ' · ' + fmtGold(v.gold) + '금전 · ' + v.runs + '판' : '게스트(저장 없음)'}</b></div>
      <div><span>저장 실패</span><b>${v.failures}회${v.quota ? ' · 공간 부족 있음' : ''}</b></div>
      <div><span>다른 탭 동기화</span><b>${v.syncs}회${v.conflicts ? ' · 충돌 ' + v.conflicts + '회' : ''}</b></div>
    </div>
    ${v.notice ? `<p class="st-notice">${escapeHtml(v.notice)}${v.guide ? '<span>' + escapeHtml(v.guide) + '</span>' : ''}</p>` : ''}
    ${rec ? `<ul class="st-recoveries">${rec}</ul>` : ''}`;
  const sub = $('#st-sub');
  if (sub) sub.innerHTML = '계정 저장 상태와 백업·복구를 한 곳에서 관리한다. 저장은 <b>이 브라우저</b>에만 있다.';
  const state = $('#st-state b');
  if (state) state.textContent = ST_STATUS_LABEL[v.status] || '정상';
  const data = $('#st-data');
  if (data) data.classList.toggle('guest', !v.loggedIn);
  $('#st-export').disabled = !v.loggedIn;
  $('#st-import').disabled = !v.loggedIn;
  const loginBtn = $('#st-login');
  if (loginBtn) loginBtn.classList.toggle('hidden', v.loggedIn);
  if (!v.loggedIn) stMsg('게스트는 저장되지 않는다 · 로그인하면 진행도를 파일로 백업할 수 있다.', false);
  else if (!/\S/.test($('#st-msg').textContent)) stMsg('', false);
  return v;
}

function openStorage() {
  renderStorage();
  $('#modal-storage').classList.remove('hidden');
  Audio.play('click');
  return true;
}

function stMsg(text, ok = false) {
  const el = $('#st-msg');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!text && ok);
}

// ---------- 데이터 내보내기 · 가져오기 ----------
function reportMsg(sel, text, ok = false) {
  const el = $(sel);
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!text && ok);
}
function dataMsg(text, ok = false) {
  reportMsg('#data-msg', text, ok);
}

/** 진행도 JSON을 파일로 내려받는다(비밀번호 정보 없음). */
function doExport(report = dataMsg) {
  const res = Account.exportAccount();
  if (!res.ok) {
    report(res.msg || '내보낼 수 없어요.', false);
    return res;
  }
  try {
    const blob = new Blob([res.text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    report(`내보냈어요 — ${res.filename} (${Math.max(1, Math.round(res.bytes / 1024))}KB · 비밀번호 미포함)`, true);
  } catch (e) {
    report('파일을 만들지 못했어요. 브라우저 다운로드 권한을 확인해 주세요.', false);
  }
  return res;
}

/**
 * 파일 내용을 검증 → 게임 스타일 확인 모달 → 적용. 검증에 실패하면 기존 데이터는 그대로다.
 * (PHASE G — 기본 window.confirm 대신 앱 안의 확인 모달을 쓴다)
 */
async function applyImportText(text, report = dataMsg) {
  const v = Account.validateImport(text);
  if (!v.ok) {
    const first = v.errors && v.errors.length ? ` (${v.errors[0].path}: ${v.errors[0].msg})` : '';
    report((v.msg || '가져올 수 없어요.') + first, false);
    return v;
  }
  const s = v.summary;
  const body =
    `<ul class="cf-list">` +
    `<li><span>금전</span><b>${fmtGold(s.gold)}</b></li>` +
    `<li><span>강화</span><b>공 ${s.upgrades.atk} · 방 ${s.upgrades.def} · 체 ${s.upgrades.hp}</b></li>` +
    `<li><span>클리어 전장</span><b>${s.cleared}/3</b></li>` +
    `<li><span>도전과제</span><b>${s.challengesDone}/20 (수령 대기 ${s.challengesPending})</b></li>` +
    `<li><span>도감</span><b>${s.codexWeapons + s.codexEvolved + s.codexPassives}/42</b></li>` +
    `</ul><p class="cf-note">가져오면 지금 계정의 진행도를 덮어씁니다. 아이디·비밀번호는 그대로 유지된다.</p>`;
  const ok = await askConfirm({ kicker: 'IMPORT SAVE', title: '진행도를 덮어쓸까요?', body, okText: '가져오기', cancelText: '취소', tone: 'warn' });
  if (!ok) {
    report('가져오기를 취소했어요.', false);
    return { ok: false, reason: 'cancel', msg: '가져오기를 취소했어요.' };
  }
  const res = Account.importAccount(text);
  report(res.msg || (res.ok ? '가져왔어요.' : '가져오지 못했어요.'), !!res.ok);
  if (res.ok) {
    renderAccount();
    renderHeroes();
    renderRecord();
    if ($('#modal-storage') && !$('#modal-storage').classList.contains('hidden')) renderStorage();
  }
  return res;
}

function doImportFile(file, report = dataMsg) {
  if (!file) return null;
  if (file.size > 2 * 1024 * 1024) {
    report('파일이 너무 커요(2MB 이하만 가능).', false);
    return null;
  }
  const reader = new FileReader();
  reader.onload = () => applyImportText(String(reader.result || ''), report);
  reader.onerror = () => report('파일을 읽지 못했어요.', false);
  reader.readAsText(file);
  return reader;
}

// ---------- 영구 강화소 ----------
function shopEffHtml(key, lv) {
  if (key === 'atk') return `가하는 피해 <b>+${(Account.statBonus(lv) * 100).toFixed(1)}%</b> <small>×${Account.statMul(lv).toFixed(2)}</small>`;
  if (key === 'def') {
    const red = Account.damageReductionPct(lv);
    return `받는 피해 <b>${lv === 0 ? '0%' : red.toFixed(1) + '% 감소'}</b> <small>×${Account.damageTakenMul(lv).toFixed(3)}</small>`;
  }
  return `최대 체력 <b>+${(Account.statBonus(lv) * 100).toFixed(1)}%</b> <small>×${Account.statMul(lv).toFixed(2)}</small>`;
}

function renderShop() {
  const s = Account.state();
  const list = $('#shop-list');
  if (!list) return;
  $('#shop-gold b').textContent = fmtGold(s.gold);
  $('#shop-sub').innerHTML =
    `1강 <b>+1%</b> → 100강 <b>+60%</b> · 강화값 <b>${Account.upgradeCost(0)}→${Account.upgradeCost(Account.MAX_UPGRADE - 1)}금전</b> · 항목 <b>100강</b> · 합계 <b>${fmtGold(s.upgradeGrandTotal)}금전</b>`;
  list.innerHTML = Account.STAT_ORDER.map((key) => {
    const st = Account.STATS[key];
    const lv = s.upgrades[key] || 0;
    const maxed = lv >= Account.MAX_UPGRADE;
    const cost1 = Account.upgradeCost(lv);
    const cost10 = Account.upgradeCostTotal(lv, 10);
    const can10 = s.gold >= cost10 && lv <= Account.MAX_UPGRADE - 10;
    const can1 = s.gold >= cost1 && !maxed;
    return `
      <div class="shop-row ${maxed ? 'maxed' : ''}" data-stat="${key}" style="--c:${st.color}">
        <div class="shop-row-head">
          <span class="shop-ico" title="${st.name}">${iconSvg('upgrade.' + key, st.color, 15)}<span class="sr-only">${st.short}</span></span>
          <span class="shop-name">${st.name}</span>
          <span class="shop-lv">Lv.${lv}<small> / ${Account.MAX_UPGRADE}</small></span>
          <span class="shop-eff">${shopEffHtml(key, lv)}</span>
        </div>
        <div class="shop-track"><div class="shop-fill" style="width:${lv}%"></div></div>
        <div class="shop-delta">${shopDeltaHtml(key, lv, maxed)}
          <span class="sd-cap">${maxed ? '<b class="sd-maxed">상한 도달</b>' : `상한까지 <b>${Account.MAX_UPGRADE - lv}강</b>`}</span>
        </div>
        <div class="shop-actions">
          <span class="shop-cost">${maxed ? 'MAX' : `1강 <b>${cost1}</b>금전`}</span>
          <button class="shop-buy" data-stat="${key}" data-n="1" ${can1 ? '' : 'disabled'}>+1강<small>${cost1}금전</small></button>
          <button class="shop-buy" data-stat="${key}" data-n="10" ${can10 ? '' : 'disabled'}>+10강<small>${cost10}금전</small></button>
        </div>
        ${maxed || can1 ? '' : `<p class="shop-lack">보유 <b>${fmtGold(s.gold)}</b> · 1강에 <b>${cost1 - s.gold}</b>금전 부족</p>`}
      </div>`;
  }).join('');
  list.querySelectorAll('.shop-buy').forEach((btn) => {
    btn.addEventListener('click', () => buyFromShop(btn.dataset.stat, Number(btn.dataset.n)));
  });
}

/** 강화 효과 수치 — 방어력은 "받는 피해 감소"로 보여 준다 */
function shopVal(key, lv) {
  // 방어력은 "받는 피해 감소"이므로 0강을 −0.0% 로 적지 않는다(위 효과 줄과 같은 표기)
  if (key === 'def') {
    const red = Account.damageReductionPct(lv);
    return red <= 0 ? '0%' : `${red.toFixed(1)}%`;
  }
  return `+${(Account.statBonus(lv) * 100).toFixed(1)}%`;
}

/** 현재 → 1강 후 / 10강 후 효과 (PHASE G: 강화 전후 효과 표시) */
function shopDeltaHtml(key, lv, maxed) {
  if (maxed) return `<span class="sd-now">현재 <b>${shopVal(key, lv)}</b></span><span class="sd-n1">최대치 · 더 올릴 수 없다</span>`;
  const n10 = Math.min(Account.MAX_UPGRADE, lv + 10);
  const add10 = n10 - lv;
  return (
    `<span class="sd-now">현재 <b>${shopVal(key, lv)}</b></span>` +
    `<span class="sd-arrow">→</span>` +
    `<span class="sd-n1">+1강 <b>${shopVal(key, lv + 1)}</b></span>` +
    (add10 > 1 ? `<span class="sd-sep">·</span><span class="sd-n10">+${add10}강 <b>${shopVal(key, n10)}</b></span>` : '')
  );
}

let shopVisitSpent = 0;
let shopVisitBuys = 0;

function shopFeedback(res) {
  const el = $('#shop-feedback');
  if (!el) return;
  if (!res || res.ok) {
    if (res && res.ok) {
      shopVisitSpent += res.spent || 0;
      shopVisitBuys += res.added || 0;
    }
    el.className = 'shop-feedback';
    el.innerHTML =
      `<b>${escapeHtml(res.msg)}</b>` +
      `<span>이번 방문 +${shopVisitBuys}강 · ${fmtGold(shopVisitSpent)}금전 사용 · 남은 ${fmtGold(res.gold)}금전${res.reachedMax ? ' · 상한 도달' : ''}</span>`;
  } else {
    el.className = 'shop-feedback err';
    el.innerHTML = `<b>${escapeHtml(res.msg || '강화할 수 없어요.')}</b><span>${fmtGold(Account.state().gold)}금전 보유</span>`;
  }
  el.classList.remove('hidden');
}

function buyFromShop(stat, n = 1) {
  // 한 번의 클릭 = 한 번의 구매. 같은 클릭이 두 번 접수되는 경우는 계정 쪽 재진입 가드가 막는다
  // (연속 클릭은 사용자의 의도된 구매이므로 시간으로 막지 않는다 — v22 검증이 100회 연속 구매를 한다).
  const res = Account.buyUpgrade(stat, n);
  if (res.ok) Audio.play('chest');
  else Audio.play('hurt');
  if (res.ok) {
    renderShop();
    const row = document.querySelector(`#shop-list .shop-row[data-stat="${stat}"]`);
    if (row) {
      row.classList.add('flash');
      setTimeout(() => row.classList.remove('flash'), 420);
    }
  }
  shopFeedback(res);
  renderAccount();
  return res;
}

function openShop() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('영구 강화는 로그인한 계정에만 저장된다. 먼저 로그인해 주세요.', false);
    return false;
  }
  shopVisitSpent = 0;
  shopVisitBuys = 0;
  const fb = $('#shop-feedback');
  if (fb) {
    fb.className = 'shop-feedback hidden';
    fb.textContent = '';
  }
  renderShop();
  $('#modal-shop').classList.remove('hidden');
  Audio.play('click');
  return true;
}

function closeShop() {
  hideModal('#modal-shop');
}

// ---------- 도전과제 ----------
let chFilter = 'all';
const CH_FILTERS = ['all', 'claim', 'done', 'locked'];

function chRowsFor(rows) {
  if (chFilter === 'claim') return rows.filter((c) => c.done && !c.claimed);
  if (chFilter === 'done') return rows.filter((c) => c.done);
  if (chFilter === 'locked') return rows.filter((c) => !c.done);
  return rows;
}

function chFeedback(text, ok = true) {
  const el = $('#ch-feedback');
  if (!el) return;
  el.className = 'ch-feedback' + (ok ? '' : ' err');
  el.innerHTML = text;
  el.classList.remove('hidden');
  clearTimeout(chFeedback._t);
  chFeedback._t = setTimeout(() => el.classList.add('hidden'), 4200);
}

function renderChallenges() {
  const acc = Account.state();
  const list = $('#ch-list');
  if (!list) return;
  const rows = Account.challenges();
  const done = rows.filter((c) => c.done).length;
  const pending = rows.filter((c) => c.done && !c.claimed);
  const pendingGold = pending.reduce((s, c) => s + c.gold, 0);
  $('#ch-sub').innerHTML = acc.loggedIn
    ? `달성 <b>${done} / ${rows.length}</b> · 받을 보상 <b>${pending.length}건 ${fmtGold(pendingGold)}금전</b> · 보상은 한 번만 받을 수 있다`
    : '로그인하면 도전과제 달성과 보상이 계정에 저장된다';
  $('#ch-gold b').textContent = fmtGold(pendingGold);
  $('#btn-claim-all').disabled = pending.length === 0;
  // 진행도 요약 (PHASE G)
  const prog = $('#ch-progress');
  if (prog) {
    const claimed = rows.filter((c) => c.claimed).length;
    prog.innerHTML =
      `<div class="chbar"><i style="width:${Math.round((done / Math.max(1, rows.length)) * 100)}%"></i></div>` +
      `<span>달성 <b>${done}</b> / ${rows.length} · 수령 <b>${claimed}</b> · 대기 <b>${pending.length}</b></span>`;
  }
  // 필터 탭 — 항목 수를 탭에 같이 보여 준다
  document.querySelectorAll('#ch-tabs .ch-tab').forEach((el) => {
    const f = el.dataset.filter;
    const on = f === chFilter;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    const n = f === 'claim' ? pending.length : f === 'done' ? done : f === 'locked' ? rows.length - done : rows.length;
    el.textContent = `${f === 'claim' ? '수령 가능' : f === 'done' ? '달성' : f === 'locked' ? '미달성' : '전체'} ${n}`;
  });
  const shown = chRowsFor(rows);
  list.innerHTML =
    shown
      .map((c) => {
        const cls = c.claimed ? 'done claimed' : c.done ? 'done' : 'locked';
        const right = c.claimed
          ? '<span class="ch-state">수령 완료 ✓</span>'
          : c.done
            ? `<button class="ch-claim" data-ch="${c.id}">+${c.gold} 받기</button>`
            : `<span class="ch-reward">+${c.gold}</span>`;
        // 진행도 — 목표가 1보다 큰 항목만 "347 / 500" 처럼 보여 준다
        const pg = c.progress || { cur: 0, goal: 1 };
        const pct = Math.round((pg.cur / Math.max(1, pg.goal)) * 100);
        const progTxt = pg.goal > 1 && !c.done ? `<em class="ch-prog">${fmtGold(pg.cur)} / ${fmtGold(pg.goal)}</em>` : '';
        const bar = pg.goal > 1 ? `<span class="ch-bar"><i style="width:${c.done ? 100 : pct}%"></i></span>` : '';
        const markColor = c.claimed ? '#7dffa8' : c.done ? '#0c1a12' : chMeta(c.id).color;
        return `<div class="ch-row ${cls}" data-ch="${c.id}">
        <span class="ch-mark" title="${escapeHtml(c.name)}">${chIcon(c.id, markColor, 15)}</span>
        <span class="ch-body"><b>${escapeHtml(c.name)}${progTxt}</b><small>${escapeHtml(c.desc)}</small>${bar}</span>
        ${right}
      </div>`;
      })
      .join('') || `<p class="ch-empty">${escapeHtml(chFilter === 'claim' ? '받을 보상이 없다 — 달성한 도전과제의 “받기”를 모두 눌렀다.' : '해당하는 도전과제가 없다.')}</p>`;
  list.querySelectorAll('.ch-claim').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = Account.claimChallenge(btn.dataset.ch);
      Audio.play(res.ok ? 'chest' : 'hurt');
      renderChallenges();
      renderAccount();
      if (res.ok) chFeedback(`<b>${escapeHtml(res.msg)}</b><span>보유 ${fmtGold(res.totalGold)}금전</span>`, true);
      else chFeedback(`<b>${escapeHtml(res.msg || '받을 수 없어요.')}</b>`, false);
    });
  });
}

function openChallenges() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('도전과제는 로그인한 계정에 쌓인다. 먼저 로그인해 주세요.', false);
    return false;
  }
  chFilter = 'all';
  const fb = $('#ch-feedback');
  if (fb) fb.classList.add('hidden');
  renderChallenges();
  $('#modal-challenges').classList.remove('hidden');
  Audio.play('click');
  return true;
}

function claimAllChallenges() {
  const res = Account.claimAllChallenges();
  Audio.play(res.ok ? 'chest' : 'hurt');
  renderChallenges();
  renderAccount();
  if (res.ok) chFeedback(`<b>${escapeHtml(res.msg)}</b><span>보유 ${fmtGold(res.totalGold)}금전</span>`, true);
  else chFeedback(`<b>${escapeHtml(res.msg || '받을 보상이 없어요.')}</b>`, false);
  return res;
}

// ---------- 무기 도감 ----------
let codexTab = 'weapons';
let codexSel = null; // `${kind}:${id}` — 상세를 연 칸

function codexItems(tab, view) {
  return (view && view[tab]) || [];
}

function codexKey(it) {
  return `${it.kind}:${it.kind === 'evolution' ? it.weaponId : it.id}`;
}

/** 도감 상세 — 해금 조건·시너지·설명 (PHASE G) */
function codexDetailHtml(it) {
  if (!it) return '';
  const kindLabel = it.kind === 'evolution' ? '초월 무기' : it.kind === 'passive' ? '패시브' : '일반 무기';
  const rows = [];
  const lock = it.kind === 'evolution' ? !it.done : !it.seen;
  if (it.kind === 'weapon') {
    const w = WEAPONS[it.id];
    const p = PASSIVES[w.passive];
    rows.push(['공격 방식', it.seen ? it.style : '획득하면 공개']);
    rows.push(['역할', it.seen ? it.role : '획득하면 공개']);
    rows.push(['해금 조건', it.seen ? '획득 완료 · 레벨업 카드·보물상자에서 등장' : '판을 진행해 레벨업 카드에 등장하면 자동 발견']);
    // PHASE G — 잠긴 칸에서는 짝 패시브 이름을 미리 알려 주지 않는다(발견의 재미)
    rows.push(['초월 조건', it.seen ? `${it.name === '???' ? '이 무기' : it.name} Lv.5 + ${p.name} Lv.1` : '이 무기 Lv.5 + 짝 패시브 Lv.1 (획득 후 공개)']);
    rows.push(['시너지', it.seen ? `짝 패시브 <b>${p.name}</b> — ${p.desc(1)}` : '획득 후 공개']);
    rows.push(['최고 기록', it.seen ? `Lv.${it.maxLv} / 5${it.evolved ? ' · 초월 달성' : ''}` : '—']);
  } else if (it.kind === 'evolution') {
    const w = WEAPONS[it.weaponId];
    const p = PASSIVES[w.passive];
    rows.push(['설명', it.done ? it.style : '초월하면 공개되는 효과']);
    rows.push(['기본 무기', it.done ? it.baseName : '???']);
    rows.push(['초월 조건', it.done ? `${it.baseName} Lv.5 + ${p.name} Lv.1` : '기본 무기 Lv.5 + 짝 패시브 Lv.1 (기본 무기를 획득하면 공개)']);
    rows.push(['시너지', it.done ? `짝 패시브 <b>${p.name}</b> — ${p.desc(1)}` : '초월 후 공개']);
    rows.push(['상태', it.done ? `초월 달성 · ${fmtDate(it.evolvedAt)}` : '미달성']);
  } else {
    const p = PASSIVES[it.id];
    rows.push(['공격 방식', it.seen ? it.style : '획득하면 공개']);
    rows.push(['역할', it.seen ? it.role : '획득하면 공개']);
    rows.push(['해금 조건', it.seen ? '발견 완료 · 레벨업 카드에서 등장' : '레벨업 카드에서 패시브로 등장하면 자동 발견']);
    rows.push(['효과', `${p.desc(Math.max(1, it.lv))} (Lv.1 기준 · 최대 Lv.5)`]);
    rows.push(['시너지', it.pairs && it.pairs.length ? `초월 짝 무기 · <b>${escapeHtml(it.pairs.join(' · '))}</b>` : '짝 무기 없음']);
    rows.push(['최고 레벨', it.seen ? `Lv.${it.lv} / 5` : '—']);
  }
  return `
    <div class="cxd" style="--c:${it.color || '#d6b06e'}">
      <div class="cxd-head">
        <span class="cxd-ico">${lock ? iconSvg('ui.lock', '#6a5a4a', 20) : it.kind === 'evolution' ? wIcon(it.weaponId, true, it.color, 20) : iconSvg(it.icon, it.color, 20)}</span>
        <span class="cxd-title"><b>${escapeHtml(it.name)}</b><small>${kindLabel}${it.tag ? ' · ' + escapeHtml(it.tag) : ''}</small></span>
        <button type="button" class="cxd-close" id="codex-detail-close" aria-label="상세 닫기">×</button>
      </div>
      ${lock ? '<p class="cxd-lock">아직 발견하지 못한 칸이다. 조건을 채우면 이름과 효과가 공개된다.</p>' : ''}
      <div class="cxd-rows">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    </div>`;
}

/**
 * PHASE G — 도감 묶음. 무기·초월은 직업(무기군)별로, 패시브는 한 묶음으로 보여 준다.
 * 잠긴 칸에는 이름 대신 역할 힌트(무기 태그)만 남긴다.
 */
function codexGroupsOf(tab, items) {
  if (tab === 'passives') {
    return [{ key: 'passive', label: '패시브', sub: '모든 직업 공용', color: '#d6b06e', icon: iconSvg('passive.attackPower', '#d6b06e', 14), items }];
  }
  const groups = activeHeroes().map((h) => ({
    key: h.id,
    label: h.name,
    sub: h.title,
    color: h.aura,
    icon: iconSvg('class.' + h.id, h.aura, 14),
    items: items.filter((it) => {
      const w = WEAPONS[it.kind === 'evolution' ? it.weaponId : it.id];
      return !!w && w.owner === h.id;
    }),
  }));
  const rest = items.filter((it) => !groups.some((g) => g.items.includes(it)));
  if (rest.length) groups.push({ key: 'etc', label: '기타', sub: '다른 무기군', color: '#a89478', icon: iconSvg('ui.book', '#a89478', 14), items: rest });
  return groups.filter((g) => g.items.length);
}

/** 도감 한 칸 — 잠긴 칸은 실루엣 + 역할 힌트만 남기고 이름·설명은 감춘다 */
function codexRowHtml(it) {
  const locked = it.kind === 'evolution' ? !it.done : !it.seen;
  const state =
    it.kind === 'evolution'
      ? it.done
        ? '<i class="cx-state on">초월 달성</i>'
        : '<i class="cx-state">미달성</i>'
      : it.kind === 'passive'
        ? `<i class="cx-state ${it.seen ? 'on' : ''}">${it.seen ? 'Lv.' + it.lv : '미발견'}</i>`
        : `<i class="cx-state ${it.seen ? 'on' : ''}">${it.seen ? (it.evolved ? '초월 완료' : 'Lv.' + it.maxLv) : '미발견'}</i>`;
  const sel = codexSel === codexKey(it) ? ' sel' : '';
  // 조건 줄 — 잠긴 칸에는 "초월 조건: 무기를 획득하면 공개" 같은 어색한 문장을 쓰지 않는다
  const cond =
    it.kind === 'passive'
      ? ''
      : it.kind === 'evolution'
        ? it.done
          ? ` · 초월 조건: ${it.condition}`
          : ' · 미달성 — 무기 Lv.5 + 짝 패시브 Lv.1'
        : it.seen
          ? ` · 초월 조건: ${it.condition}`
          : ' · 미발견 — 레벨업 카드에서 획득';
  const meta = WEAPON_CODEX[it.kind === 'evolution' ? it.weaponId : it.id];
  const tag = locked && meta && meta.tag ? `${meta.tag}형` : '';
  const sub = it.style || (it.kind === 'evolution' ? (it.done ? it.baseName + '의 초월' : '아직 만나지 못했다') : '아직 만나지 못했다');
  const em = [tag, it.role || '', (cond || '').replace(/^ · /, '')].filter(Boolean).join(' · ');
  return `<button type="button" class="cx-row ${locked ? 'locked' : ''}${sel}" style="--c:${it.color}" data-cx="${codexKey(it)}" aria-label="${escapeHtml(it.name)} 상세">
    <span class="cx-ico ${locked ? 'silh' : ''}">${it.kind === 'evolution' ? wIcon(it.weaponId, true, it.color, 18) : iconSvg(it.icon, it.color, 18)}${locked ? '<i class="cx-lockdot">' + iconSvg('ui.lock', '#e8d6b0', 9) + '</i>' : ''}</span>
    <span class="cx-body">
      <b>${escapeHtml(it.name)}</b>
      <small>${escapeHtml(sub)}</small>
      <em>${escapeHtml(em)}</em>
    </span>
    ${state}
  </button>`;
}

function renderCodex() {
  const list = $('#codex-list');
  if (!list) return;
  const view = Account.codex();
  const s = view.summary;
  $('#codex-sub').innerHTML = Account.isLoggedIn()
    ? `무기 <b>${s.weaponsSeen}/${s.weaponsTotal}</b> · 초월 <b>${s.evolved}/${s.evolvedTotal}</b> · 패시브 <b>${s.passivesSeen}/${s.passivesTotal}</b> — 판에서 써 본 무기와 초월이 기록된다`
    : '로그인하면 판마다 써 본 무기·초월·패시브가 기록된다';
  $('#codex-count b').textContent = `${s.discovered} / ${s.total}`;
  document.querySelectorAll('#codex-tabs .codex-tab').forEach((el) => {
    const on = el.dataset.tab === codexTab;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    const n = el.dataset.tab === 'weapons' ? s.weaponsSeen : el.dataset.tab === 'evolutions' ? s.evolved : s.passivesSeen;
    const total = el.dataset.tab === 'passives' ? s.passivesTotal : s.weaponsTotal;
    el.textContent = `${el.dataset.tab === 'weapons' ? '무기' : el.dataset.tab === 'evolutions' ? '초월' : '패시브'} ${n}/${total}`;
  });
  const items = codexItems(codexTab, view);
  // PHASE G — 18칸을 한 줄씩 내리는 대신 직업(무기군)별로 묶는다. 머리에는 그 묶음의 발견 수가 보인다.
  list.innerHTML = codexGroupsOf(codexTab, items)
    .map((g) => {
      const got = g.items.filter((it) => (it.kind === 'evolution' ? it.done : it.seen)).length;
      return `<section class="cx-group" data-group="${g.key}">
        <header class="cx-group-head" style="--c:${g.color}">
          <span class="cx-group-ico">${g.icon}</span>
          <b>${escapeHtml(g.label)}</b>
          <small>${escapeHtml(g.sub || '')}</small>
          <span class="cx-group-n"><b>${got}</b> / ${g.items.length}</span>
        </header>
        <div class="cx-group-body">${g.items.map(codexRowHtml).join('')}</div>
      </section>`;
    })
    .join('');
  list.querySelectorAll('.cx-row').forEach((el) => {
    el.addEventListener('click', () => {
      const key = el.dataset.cx;
      codexSel = codexSel === key ? null : key;
      Audio.play('click');
      renderCodex();
    });
  });
  const detail = $('#codex-detail');
  const card = $('#modal-codex');
  if (detail) {
    const all = [...codexItems('weapons', view), ...codexItems('evolutions', view), ...codexItems('passives', view)];
    const it = all.find((x) => codexKey(x) === codexSel);
    if (it) {
      detail.innerHTML = codexDetailHtml(it);
      detail.classList.remove('hidden');
      if (card) card.classList.add('detail-open');
      const close = $('#codex-detail-close');
      if (close)
        close.addEventListener('click', () => {
          codexSel = null;
          renderCodex();
        });
    } else {
      detail.classList.add('hidden');
      detail.innerHTML = '';
      if (card) card.classList.remove('detail-open');
    }
  }
}

function openCodex() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('무기 도감은 로그인한 계정에 기록된다. 먼저 로그인해 주세요.', false);
    return false;
  }
  codexSel = null;
  renderCodex();
  $('#modal-codex').classList.remove('hidden');
  Audio.play('click');
  return true;
}

function closeCodex() {
  hideModal('#modal-codex');
}

// ---------- 스테이지 선택 (PHASE E — 전장·난이도 통합 선택) ----------
/**
 * PHASE E — 전장 선택 화면의 상단 바(영웅 줄 + 전적 버튼)와 난이도 레일을 조립한다.
 * index.html은 그대로 두고 여기서 DOM을 만든다 — PHASE C의 E11/B1 구조 비교가
 * '로비 밖 화면이 조용히 바뀌는 것'을 계속 막을 수 있도록, 이 화면의 틀은 이 파일이 소유한다.
 */
function buildStageChrome() {
  const head = document.querySelector('.stage-head');
  const line = $('#stage-hero-line');
  const rec = $('#btn-stage-records');
  if (!head || !line || !rec || $('#stage-diff')) return;
  const bar = document.createElement('div');
  bar.className = 'stage-bar';
  head.insertBefore(bar, line);
  bar.append(line, rec);
  rec.innerHTML = `전적<span class="stage-rec-more"> · 최초 클리어</span>`;
  const rail = document.createElement('div');
  rail.id = 'stage-diff';
  rail.className = 'stage-diff';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', '난이도 선택 — 고르면 아래 전장 카드의 기록과 배율이 바뀐다');
  head.appendChild(rail);
}

/** 전장 선택 화면의 난이도 레일 — 로비의 난이도 버튼과 같은 값을 본다 */
function renderStageDiff() {
  const box = $('#stage-diff');
  if (!box) return;
  box.innerHTML = DIFFICULTIES.map(
    (x) => `<button type="button" class="sd-btn${x.id === selectedDifficulty ? ' sel' : ''}" data-diff="${x.id}" style="--c:${x.color}" aria-pressed="${x.id === selectedDifficulty ? 'true' : 'false'}" title="난이도 ${x.name} — ${x.desc}">
      <b><i class="sd-dot" aria-hidden="true"></i>${x.name}</b>
      <em>적×${fmtMul(x.hpMul)} · 금화×${fmtMul(x.goldMul)}</em>
    </button>`
  ).join('');
  box.querySelectorAll('.sd-btn').forEach((el) => {
    el.addEventListener('click', () => pickDifficulty(el.dataset.diff));
  });
}

function renderStages() {
  buildStageChrome();
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  const d = difficultyById(selectedDifficulty);
  // 좁은 화면에서는 한 줄로 줄인 문장(전장 카드가 화면에 들어오게)
  const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 520px)').matches;
  const heroIco = `<span class="hd-sigil">${iconSvg('class.' + h.id, h.aura, 18)}</span>`;
  $('#stage-hero-line').innerHTML = narrow
    ? `${heroIco}<b style="color:${h.aura}">${h.name}</b> — 난이도를 고르고 전장을 눌러라`
    : `${heroIco}<b style="color:${h.aura}">${h.name}</b> · ${h.title} — 난이도를 고르고, 전장을 누르면 3분의 생존이 시작된다`;
  $('#stage-list').innerHTML = STAGES.map(
    (s) => {
      const recs = DIFFICULTIES.map((df) => ({
        df,
        rec: Account.isLoggedIn() ? Account.recordFor(s.id, df.id) : null,
      }));
      const rec = (recs.find((x) => x.df.id === selectedDifficulty) || {}).rec || null;
      const recLine = rec
        ? `<div class="stage-rec ${rec.cleared ? 'cleared' : ''}" id="stage-rec-${s.id}">${rec.cleared ? '클리어' : '미클리어'} · 최고 진행도 <b>${rec.bestPct}%</b> · 도전 ${rec.runs}회</div>`
        : `<div class="stage-rec" id="stage-rec-${s.id}">${Account.isLoggedIn() ? '이 난이도 기록 없음' : '로그인하면 기록이 저장된다'}</div>`;
      // 3난이도 기록을 카드 안에서 한눈에 (PHASE G) — PHASE E: 칩 툴팁에 난이도 배율을 더한다
      const chips = recs
        .map(
          ({ df, rec: r }) =>
            `<span class="diff-chip${r ? (r.cleared ? ' cleared' : ' open') : ''}${df.id === selectedDifficulty ? ' sel' : ''}" style="--c:${df.color}" title="${df.name} — 적×${fmtMul(df.hpMul)} · 금화×${fmtMul(df.goldMul)} · ${
              r ? `최고 ${r.bestPct}% · 도전 ${r.runs}회${r.cleared ? ' · 클리어' : ''}` : '기록 없음'
            }">${df.name} <b>${r ? r.bestPct + '%' : '—'}</b>${r && r.cleared ? '<i>✓</i>' : ''}</span>`
        )
        .join('');
      const cleared = !!(rec && rec.cleared);
      return `
    <button class="stage-card${cleared ? ' cleared' : ''}" data-stage="${s.id}" data-floor="${s.floor}" aria-label="${s.name} — ${d.name} 난이도로 출격" aria-describedby="stage-rec-${s.id}" title="${s.name} · ${d.name} — 적×${fmtMul(d.hpMul)} · 금화×${fmtMul(d.goldMul)}로 출격">
      <div class="stage-art stage-art-${s.floor}">
        <img class="stage-art-img" src="${asset(s.art)}" alt="" draggable="false" />
        <span class="stage-time">${Math.round(s.duration / 60)}분</span>
        ${cleared ? '<span class="stage-seal" aria-hidden="true">클리어</span>' : ''}
      </div>
      <div class="stage-body">
        <div class="stage-name"><span class="stage-sigil">${iconSvg('stage.' + s.id, STAGE_TINT[s.id] || '#d6b06e', 17)}</span>${s.name}<span>${s.sub}</span></div>
        <p class="stage-desc">${s.desc}</p>
        ${s.mood ? `<div class="stage-mood">${s.mood}</div>` : ''}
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
        <div class="stage-diffs">${chips}</div>
        ${recLine}
        <span class="stage-go" aria-hidden="true">출격</span>
        <div class="stage-run" aria-hidden="true"><i>출격</i><b>${d.name}</b><em>적×${fmtMul(d.hpMul)} · 금화×${fmtMul(d.goldMul)}</em></div>
      </div>
    </button>`;
    }
  ).join('');
  $('#stage-list').querySelectorAll('.stage-card').forEach((el) => {
    el.addEventListener('click', () => startGame(el.dataset.stage));
  });
  renderStageDiff();
}

// ---------- 데미지 표시 설정 ----------
function loadDmgMode() {
  try {
    const v = localStorage.getItem(DMG_KEY);
    if (DMG_MODES.includes(v)) return v;
  } catch {}
  return 'brief';
}

function syncDmgMode() {
  const mode = game.dmgMode;
  document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn').forEach((el) => {
    const on = el.dataset.mode === mode;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const desc = $('#dmg-mode-desc');
  if (desc) desc.textContent = DMG_DESC[mode] || '';
}

function setDamageMode(mode) {
  if (!DMG_MODES.includes(mode)) return game.dmgMode;
  game.setDamageMode(mode);
  try {
    localStorage.setItem(DMG_KEY, mode);
  } catch {}
  syncDmgMode();
  Audio.play('click');
  return game.dmgMode;
}

// ---------- 화면 흔들림 설정 (PHASE F) ----------
//  0% = 끄기. 값은 game.fxPrefs(localStorage)에 저장되고 실제 셰이크 진폭에 곱해진다.
const SHAKE_DESC = (pct) => {
  if (pct <= 0) return '끄기 · 화면이 흔들리지 않는다';
  if (pct < 45) return '약하게 · 타격의 울림만 남긴다';
  if (pct < 95) return '보통 · 조금 가볍게';
  return '기본 · 원래의 타격감 그대로';
};

function syncShakeSetting() {
  const pct = (game.fxPrefs && game.fxPrefs.shakePct) || 0;
  document.querySelectorAll('#shake-presets .dmg-mode-btn').forEach((el) => {
    const on = Number(el.dataset.shake) === pct;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const range = $('#shake-range');
  if (range) {
    range.value = String(pct);
    range.style.setProperty('--shake-fill', pct + '%');
  }
  const val = $('#shake-val');
  if (val) val.textContent = pct + '%';
  const desc = $('#shake-desc');
  if (desc) desc.textContent = SHAKE_DESC(pct);
}

function setShakePct(pct) {
  const n = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  game.setFxPrefs({ shakePct: n });
  syncShakeSetting();
  return game.fxPrefs.shakePct;
}

// ---------- 접근성 — OS '움직임 줄이기' (PROJECT 5 PHASE A) ----------
//  prefers-reduced-motion: reduce 이면 화면 흔들림을 기본 '끄기'로 시작한다.
//  사용자가 일시정지 설정에서 고른 값이 저장돼 있으면 그 값을 그대로 존중한다(덮어쓰지 않는다).
//  CSS 전환·애니메이션은 design-system.css의 같은 미디어 쿼리가 이미 1ms로 줄인다.
function applyReducedMotionDefault() {
  try {
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!mq || !mq.matches) return false;
    if (localStorage.getItem(FX_PREF_KEY)) return false;
    game.setFxPrefs({ shakePct: 0 });
    syncShakeSetting();
    return true;
  } catch {
    return false;
  }
}

// ---------- 그래픽 품질 설정 (PHASE J) ----------
//  낮음·보통·높음 3단계 · 일시정지 화면에서 고르고 localStorage 에 저장한다.
//  index.html(메뉴 구조·레이아웃 계약)은 건드리지 않고 여기서 DOM 을 붙인다 — 화면 구조는 PHASE I 그대로.
let qualityUi = null;
function ensureQualityUi() {
  if (qualityUi) return qualityUi;
  const host = document.querySelector('#modal-pause .pause-card');
  if (!host) return null;
  const box = document.createElement('div');
  box.className = 'dmg-setting quality-setting';
  box.id = 'quality-setting';
  const btns = QUALITY_LEVELS.map(
    (id) => `<button type="button" class="dmg-mode-btn" data-quality="${id}" aria-pressed="false">${QUALITY_INFO[id].name}</button>`
  ).join('');
  box.innerHTML = `
    <div class="dmg-setting-head">
      <span>그래픽 품질</span>
      <small id="quality-desc">${QUALITY_INFO[qualityLevel].desc}</small>
    </div>
    <div id="quality-btns" class="dmg-mode-btns quality-btns" role="group" aria-label="그래픽 품질">${btns}</div>
    <p class="quality-note" id="quality-note">전투 판정·난이도는 어느 단계에서나 같다 · 자동 저장</p>`;
  // 화면 흔들림 설정 바로 뒤에 놓는다(같은 '설정' 묶음)
  //  PHASE F — 설정 묶음이 .pause-settings 로 묶이므로 부모를 가리지 않고 형제로 붙인다.
  const shakeBox = host.querySelector('.shake-setting');
  if (shakeBox) shakeBox.insertAdjacentElement('afterend', box);
  else host.insertBefore(box, host.querySelector('.pause-buttons'));
  box.querySelectorAll('.dmg-mode-btn').forEach((el) => {
    el.addEventListener('click', () => setQualityLevel(el.dataset.quality));
  });
  qualityUi = box;
  return box;
}

function syncQualitySetting() {
  const box = ensureQualityUi();
  if (!box) return;
  box.querySelectorAll('#quality-btns .dmg-mode-btn').forEach((el) => {
    const on = el.dataset.quality === qualityLevel;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const desc = box.querySelector('#quality-desc');
  if (desc) desc.textContent = QUALITY_INFO[qualityLevel].desc;
}

function setQualityLevel(level) {
  const v = normalizeQuality(level);
  qualityLevel = renderer.setQuality(v);
  writeQuality(qualityLevel);
  syncQualitySetting();
  try {
    Audio.play('click');
  } catch {}
  return qualityLevel;
}

// ---------- 레벨업 방식 설정 (PROJECT 5 PHASE C · #42780) ----------
//  로비 '설정'과 인게임 '일시정지'가 같은 카드를 쓰므로, 여기서 한 번만 만들어 두면 양쪽에 함께 보인다.
//  판 도중에 바꿔도 즉시 적용된다(다음 레벨부터 새 곡선).
let levelModeUi = null;
function ensureLevelModeUi() {
  if (levelModeUi) return levelModeUi;
  const host = document.querySelector('#modal-pause .pause-card');
  if (!host) return null;
  const box = document.createElement('div');
  box.className = 'dmg-setting level-mode-setting';
  box.id = 'level-mode-setting';
  const btns = LEVEL_MODES.map(
    (id) => `<button type="button" class="dmg-mode-btn" data-level-mode="${id}" aria-pressed="false">${LEVEL_MODE_INFO[id].name}</button>`
  ).join('');
  box.innerHTML = `
    <div class="dmg-setting-head">
      <span>레벨업 방식</span>
      <small id="level-mode-desc">${LEVEL_MODE_INFO[levelModePref()].desc}</small>
    </div>
    <div id="level-mode-btns" class="dmg-mode-btns level-mode-btns" role="group" aria-label="레벨업 방식">${btns}</div>
    <p class="quality-note" id="level-mode-note">${LEVEL_MODE_INFO[levelModePref()].short} · 자동 저장</p>`;
  const group = host.querySelector('.pause-settings');
  const anchor = group ? group.querySelector('.dmg-setting') : null;
  if (anchor) anchor.insertAdjacentElement('beforebegin', box);
  else host.insertBefore(box, host.querySelector('.pause-buttons'));
  box.querySelectorAll('.dmg-mode-btn').forEach((el) => {
    el.addEventListener('click', () => {
      const before = levelModePref();
      const next = setLevelModePref(el.dataset.levelMode);
      Audio.play('click');
      if (game.phase === 'playing' || game.phase === 'paused') {
        if (next !== before) hudHint(`레벨업 방식 — <b>${LEVEL_MODE_INFO[next].name}</b> · ${LEVEL_MODE_INFO[next].desc}`, 3600);
      }
    });
  });
  levelModeUi = box;
  return box;
}

function syncLevelModeSetting() {
  const box = ensureLevelModeUi();
  const mode = levelModePref();
  if (box) {
    box.querySelectorAll('#level-mode-btns .dmg-mode-btn').forEach((el) => {
      const on = el.dataset.levelMode === mode;
      el.classList.toggle('sel', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const desc = box.querySelector('#level-mode-desc');
    if (desc) desc.textContent = LEVEL_MODE_INFO[mode].desc;
    const note = box.querySelector('#level-mode-note');
    if (note) note.textContent = `${LEVEL_MODE_INFO[mode].short} · 자동 저장`;
  }
  return mode;
}

// ---------- 사운드 설정 (PHASE H) ----------
//  배경음·효과음 음량(0~100%)과 음소거를 각각 저장한다. 실제 음량은 Audio 가 버스 게인으로 적용한다.
function audioPct(v) {
  return Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100);
}

function syncAudioSettings() {
  const p = Audio.audioPrefs();
  const rows = [
    { ch: 'bgm', range: '#bgm-range', val: '#bgm-val', mute: '#bgm-mute', level: p.bgm, muted: p.bgmMuted },
    { ch: 'sfx', range: '#sfx-range', val: '#sfx-val', mute: '#sfx-mute', level: p.sfx, muted: p.sfxMuted },
  ];
  for (const r of rows) {
    const pct = audioPct(r.level);
    const range = $(r.range);
    if (range) {
      range.value = String(pct);
      range.style.setProperty('--shake-fill', pct + '%');
      range.setAttribute('aria-valuetext', pct + '%');
    }
    const val = $(r.val);
    if (val) val.textContent = pct + '%';
    const btn = $(r.mute);
    if (btn) {
      btn.innerHTML = iconSvg(r.muted ? 'ui.mute' : 'ui.sound', 'currentColor', 14) + `<span class="sr-only" aria-hidden="true">${r.muted ? '✕' : '소리 켜짐'}</span>`;
      btn.classList.toggle('off', r.muted);
      btn.setAttribute('aria-pressed', r.muted ? 'true' : 'false');
      btn.setAttribute('aria-label', `${r.ch === 'bgm' ? '배경음' : '효과음'} ${r.muted ? '음소거 해제' : '음소거'}`);
    }
  }
  const desc = $('#audio-desc');
  if (desc) {
    const off = [p.bgmMuted ? '배경음' : '', p.sfxMuted ? '효과음' : ''].filter(Boolean);
    desc.textContent = off.length ? `${off.join('·')} 끔 · 자동 저장` : '배경음과 효과음을 따로 조절한다 · 자동 저장';
  }
  document.querySelectorAll('#audio-presets [data-audio]').forEach((el) => {
    const on = el.dataset.audio === 'all' ? !p.bgmMuted && !p.sfxMuted : el.dataset.audio === 'bgmOff' ? p.bgmMuted : p.sfxMuted;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function setAudioVolume(ch, pct) {
  const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0))) / 100;
  if (ch === 'bgm') Audio.setBgmVolume(v);
  else Audio.setSfxVolume(v);
  syncAudioSettings();
  return v;
}

function toggleAudioChannel(ch) {
  Audio.toggleChannel(ch);
  syncAudioSettings();
  Audio.play('click');
  return Audio.audioPrefs();
}

// ---------- 화면 전환 ----------
function show(name) {
  $('#screen-home').classList.toggle('hidden', name !== 'home');
  $('#screen-stage').classList.toggle('hidden', name !== 'stage');
  $('#hud').classList.toggle('hidden', name !== 'game');
  $('#hud').setAttribute('aria-hidden', name !== 'game' ? 'true' : 'false');
  if (name === 'stage') renderStages();
  if (name === 'home') renderHeroes();
  fit();
  setTimeout(fit, 80);
}

// ---------- 게임 시작 ----------
let overTimer = null; // 사망 연출 뒤 결과 화면을 띄우는 타이머(PHASE C)
function clearOverTimer() {
  if (overTimer) { clearTimeout(overTimer); overTimer = null; }
}

function startGame(stageId) {
  clearOverTimer();
  Audio.init();
  Audio.resume();
  // 계정 영구 강화(공·방·체)를 이번 판 스탯에 반영한다
  game.setPermanent(Account.upgrades());
  selectedHero = resolveHeroId(selectedHero);
  // PHASE H — 이 전장의 BGM 테마를 먼저 정한다(game.start 가 'battle' 을 요청한다)
  Audio.setStageTheme(stageId);
  game.start(selectedHero, stageId, selectedDifficulty);
  game.phase = 'playing';
  // PHASE E — 마지막 출격 전장을 로비 상태 칩에 남긴다(저장하지 않는 세션 기억)
  lastStageId = game.stage.id;
  runSerial++;
  // PHASE F — 이 판을 시작한 계정을 기억한다(다른 탭에서 계정을 바꿔도 보상이 엉뚱한 계정에 가지 않게).
  runAccountId = Account.state().id || null;
  lastPhase = 'playing';
  clearFeed();
  hideModal('#modal-levelup');
  hideModal('#modal-over');
  hideModal('#modal-pause');
  show('game');
  hudSign = '';
  slotSig = '';
  const stageIcon = { forest: '#a8e08e', hell: '#ff8a52', cow: '#c8df7a' }[game.stage.id] || '#d6b06e';
  $('#hud-stage-name').innerHTML = iconSvg('stage.' + game.stage.id, stageIcon, 12) + `<span>${game.stage.name}</span>`;
  syncDifficultyBadge();
  syncMuteBtn();
  buildSlots();
  updateHud(true);
  Audio.play('click');
  if (!hintsSeen()) hudHint('화면을 드래그해 이동 · 공격은 자동 — 3분을 버텨라', 6500);
}

function toHome() {
  clearOverTimer();
  game.phase = 'menu';
  game.reset();
  show('home');
  hideModal('#modal-levelup');
  hideModal('#modal-over');
  hideModal('#modal-pause');
  // PHASE H — 홈은 메뉴 테마. 첫 제스처 전에는 AudioContext 가 없어 조용히 넘어간다.
  if (Audio.ready) Audio.setMusicMode('menu');
}

// HUD 난이도 배지 — 스테이지 이름 옆에 현재 난이도
function syncDifficultyBadge() {
  const el = $('#hud-diff-badge');
  if (!el) return;
  const d = game.difficulty || difficultyById(selectedDifficulty);
  el.textContent = d.name;
  el.dataset.diff = d.id;
  el.title = `난이도 ${d.name} — 체력 ×${d.hpMul} · 공격력 ×${d.dmgMul} · 스폰 ×${d.spawnMul} · 금화 ×${d.goldMul}`;
}

// ---------- HUD ----------
function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// v2.8 — HUD 슬롯: 무기 MAX_WEAPONS칸 + 패시브 MAX_PASSIVES칸(최대 9칸)을 모두 그린다.
// 무기 칸은 3개를 항상 자리로 보여 주고(빈 칸 포함), 패시브 칸은 보유한 만큼만 늘린다.
// 슬롯 DOM은 필요한 수만큼만 추가해 9칸이 넘치지 않는다.
function ensureSlot(box, i, group) {
  let el = box.children[i];
  if (!el) {
    el = document.createElement('div');
    el.dataset.i = String(i);
    box.appendChild(el);
  }
  if (el.dataset.group !== group) el.dataset.group = group;
  return el;
}

function buildSlots() {
  const box = $('#hud-slots');
  if (!box) return;
  box.innerHTML = '';
  box.dataset.max = String(MAX_WEAPONS + MAX_PASSIVES);
  for (let i = 0; i < MAX_WEAPONS; i++) {
    const d = document.createElement('div');
    d.className = 'slot empty';
    d.dataset.i = String(i);
    d.dataset.group = 'weapon';
    box.appendChild(d);
  }
  box.dataset.count = String(MAX_WEAPONS);
  slotSig = '';
  updateSlots(true);
}

function updateSlots(force = false) {
  const box = $('#hud-slots');
  if (!box) return;
  // 무기 칸(항상 MAX_WEAPONS칸) → 패시브 칸(보유한 만큼) 순서로 배치한다
  const wItems = [];
  for (const w of game.wpns) {
    const def = WEAPONS[w.id];
    if (!def) continue;
    const name = w.evo ? def.evo.name : def.name;
    const color = w.evo ? def.evo.color : def.color;
    wItems.push({ html: wIcon(w.id, w.evo, color, 22), lv: w.evo ? iconSvg('ui.star', '#ffe0a0', 8) : w.lv, color, title: `${name} Lv.${w.lv}`, evo: w.evo, group: 'weapon' });
  }
  const pItems = [];
  for (const [id, lv] of Object.entries(game.passives)) {
    const def = PASSIVES[id];
    if (!def) continue;
    pItems.push({ html: iconSvg('passive.' + id, def.color, 20), lv, color: def.color, title: `${def.name} Lv.${lv}`, passive: true, group: 'passive' });
  }
  const wSlots = Math.max(MAX_WEAPONS, wItems.length);
  const need = wSlots + pItems.length;
  const sig = need + '|' + wItems.map((it) => `${it.title}:${it.lv}`).join(',') + '|' + pItems.map((it) => `${it.title}:${it.lv}`).join(',');
  if (!force && sig === slotSig) return;
  slotSig = sig;
  while (box.children.length > need) box.removeChild(box.lastElementChild);
  for (let i = 0; i < need; i++) {
    const group = i < wSlots ? 'weapon' : 'passive';
    const it = i < wSlots ? wItems[i] : pItems[i - wSlots];
    const el = ensureSlot(box, i, group);
    if (!it) {
      if (el.className !== 'slot empty') {
        el.className = 'slot empty';
        el.innerHTML = '';
        el.removeAttribute('title');
        el.style.removeProperty('--c');
      }
      continue;
    }
    const cls = 'slot' + (it.evo ? ' evo' : '') + (it.passive ? ' passive' : '');
    if (el.className !== cls) el.className = cls;
    el.style.setProperty('--c', it.color);
    el.innerHTML = `<span class="slot-icon">${it.html}</span><span class="slot-lv">${it.lv}</span>`;
    el.title = it.title;
  }
  box.dataset.count = String(need);
  box.dataset.weapons = String(wItems.length);
  box.dataset.passives = String(pItems.length);
}

function updateHud(force = false) {
  if (game.phase === 'menu' && !force) return;
  const p = game.player;
  if (!p) return;
  const xpPct = Math.min(100, (p.xp / p.xpNext) * 100);
  const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
  const sig = [p.level, Math.round(xpPct), Math.ceil(p.hp), Math.round(p.maxHp), Math.round(hpPct), Math.ceil(game.time), game.kills, game.gold, game.speed, Math.round((game.zoomTarget || game.zoom || 1) * 100), game.boss ? game.boss.id + Math.round(game.boss.hp) : 'n', game.bossStatus, (game.bossQueue || []).map((q) => q.id).join(','), game.boss && game.boss.cur ? game.boss.cur.name + ':' + game.boss.ai : '', game.finalPhase].join('|');
  if (sig === hudSign) {
    return;
  }
  hudSign = sig;
  $('#hud-level').textContent = p.level;
  $('#hud-xp-fill').style.width = xpPct + '%';
  $('#hud-kills').textContent = game.kills;
  $('#hud-gold').textContent = game.gold;
  const speedChip = $('#hud-speed-chip');
  if (speedChip) speedChip.textContent = fmtSpeed(game.speed);
  $('#btn-speed').textContent = fmtSpeed(game.speed);
  // 내 캐릭터 체력바 (상단 HUD) — 초록 → 주황 → 빨강
  const hpEl = $('#hud-hp');
  if (hpEl) {
    hpEl.dataset.state = hpPct > 60 ? 'high' : hpPct > 30 ? 'mid' : 'low';
    $('#hud-hp-fill').style.width = hpPct.toFixed(1) + '%';
    $('#hud-hp-txt').textContent = `HP ${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
  }
  const zoomEl = $('#hud-zoom-val');
  if (zoomEl) zoomEl.textContent = Math.round((game.zoomTarget || game.zoom || 1) * 100) + '%';
  const remain = Math.max(0, game.stage.duration - game.time);
  $('#hud-timer').textContent = game.finalPhase ? '최종 결전' : fmtTime(remain);
  $('#hud-timer').classList.toggle('final', game.finalPhase);
  const warn = $('#hud-boss-warn');
  warn.classList.toggle('hidden', !(game.bossWarn > 0));
  // 다음 보스 대기 안내 — 대기열이 있으면 이름을 보여 준다
  const nextEl = $('#hud-boss-next');
  if (nextEl) {
    const q = game.bossQueueInfo ? game.bossQueueInfo() : game.bossQueue || [];
    const showNext = q.length > 0 && ['playing', 'levelup', 'paused'].includes(game.phase);
    nextEl.classList.toggle('hidden', !showNext);
    if (showNext) nextEl.innerHTML = `다음 보스 <b>${escapeHtml(q[0].name)}</b> 대기${q.length > 1 ? ` +${q.length - 1}` : ''}`;
    else if (nextEl.textContent !== '') nextEl.textContent = '';
  }
  document.body.dataset.lowhp = p.hp / p.maxHp < 0.3 ? '1' : '0';
  // 보스 바 (수치·이름·행동) — 게이지 폭은 updateBossBarSmooth가 매 프레임 부드럽게 채운다
  const bb = $('#hud-boss');
  const bossVisible = game.boss && !game.boss.dead && ['playing', 'levelup', 'paused'].includes(game.phase);
  if (bossVisible) {
    bb.classList.remove('hidden');
    $('#hud-boss-name').textContent = game.boss.def.name;
    // PHASE F — 보스 패턴 태그(데이터 def.style). 이름·%와 함께 한 줄에 보여 판단을 돕는다.
    const tag = $('#hud-boss-tag');
    if (tag) {
      const st = game.boss.def.style || '';
      tag.textContent = st;
      tag.classList.toggle('hidden', !st);
    }
    if (bossBarId !== game.boss.id) {
      bossBarId = game.boss.id;
      bossBarPct = 100;
      bossBarTrail = 100;
    }
    const pct = Math.max(0, (game.boss.hp / game.boss.maxHp) * 100);
    $('#hud-boss-hp-txt').textContent = Math.ceil(pct) + '%';
    const actEl = $('#hud-boss-act');
    if (actEl) {
      const b = game.boss;
      let txt = '';
      let cls = '';
      if (b.ai === 'telegraph' && b.cur) {
        txt = `${b.cur.name} 준비`;
        cls = 'tell';
      } else if (b.ai === 'active' && b.cur) {
        txt = b.cur.name;
        cls = 'tell';
      } else if (b.ai === 'recover') {
        txt = '빈틈 — 지금 공격하라';
        cls = 'recover';
      }
      const actHtml = (cls === 'tell' ? iconSvg('ui.alert', '#ffb060', 11) : '') + escapeHtml(txt);
      if (actEl.dataset.html !== actHtml) {
        actEl.innerHTML = actHtml;
        actEl.dataset.html = actHtml;
      }
      actEl.className = 'hud-boss-act' + (cls ? ' ' + cls : '');
    }
  } else {
    bb.classList.add('hidden');
    bossBarId = null;
  }
  updateSlots();
  if (game.phase !== lastPhase) {
    lastPhase = game.phase;
    document.body.dataset.phase = game.phase;
  }
}
// ---------- 보스 체력바 — 게이지가 줄어든 뒤 트레일이 천천히 따라 내려간다 ----------
function updateBossBarSmooth(dt) {
  const bb = $('#hud-boss');
  if (!bb || bb.classList.contains('hidden')) return;
  const b = game.boss;
  if (!b || b.dead) return;
  if (!['playing', 'levelup', 'paused'].includes(game.phase)) return;
  // 게이지: 최대 120%/초로 부드럽게 줄고, 트레일은 그보다 느린 45%/초로 따라 내려간다
  const pct = Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100));
  if (bossBarId !== b.id) {
    bossBarId = b.id;
    bossBarPct = 100;
    bossBarTrail = 100;
  }
  bossBarPct = Math.max(pct, bossBarPct - dt * 120);
  if (bossBarTrail < bossBarPct) bossBarTrail = bossBarPct;
  else bossBarTrail = Math.max(bossBarPct, bossBarTrail - dt * 45);
  const fill = $('#hud-boss-fill');
  const trail = $('#hud-boss-trail');
  if (fill) fill.style.width = bossBarPct.toFixed(2) + '%';
  if (trail) trail.style.width = bossBarTrail.toFixed(2) + '%';
}

// ---------- 레벨업 카드 ----------
function openCards(chest) {
  game.phase = 'levelup';
  const choices = game.buildChoices(3, chest);
  // PHASE F — 보물상자에서 열렸는데 제목이 '레벨 N'이면 맥락이 어긋난다. 제목은 무엇을 고르는지,
  //  레벨은 작은 칩으로 옮긴다(레벨업 때는 기존처럼 레벨이 제목).
  const lvl = game.player.level;
  // 간편 성장 — 여러 레벨이 한꺼번에 쌓이면 창을 닫았다 열지 않고 한 창에서 연속 선택한다(팝업 억제)
  const pending = Math.max(1, game.levelQueue);
  const titleEl = document.querySelector('#modal-levelup .levelup-title');
  if (titleEl) {
    titleEl.innerHTML = chest
      ? `보물상자<span class="lv-chip">레벨 <b id="levelup-level">${lvl}</b></span>`
      : `레벨 <span id="levelup-level">${lvl}</span>${pending > 1 ? `<span class="lv-chip lv-queue" id="levelup-pending">연속 <b>×${pending}</b></span>` : ''}`;
  }
  const subEl = $('#levelup-sub');
  if (subEl) {
    const modeNow = game.levelMode;
    subEl.textContent = chest
      ? '상자에서 나온 힘 — 초월의 기회를 잡아라'
      : modeNow === 'growth'
        ? `힘을 선택하라 — 한 장이 ${GROWTH_STEPS}단계 성장한다`
        : '힘을 선택하라';
  }
  document.querySelector('#modal-levelup').dataset.mode = game.levelMode;
  document.querySelector('.levelup-kicker').textContent = chest ? 'TREASURE' : 'LEVEL UP';
  const box = $('#card-list');
  box.innerHTML = choices
    .map(
      (c, i) => `
    <button class="pick-card k-${c.kind}" data-idx="${i}" style="--c:${c.color}; animation-delay:${i * 60}ms">
      <div class="pick-top">
        <span class="pick-icon">${c.kind === 'evolve' && c.weaponId ? wIcon(c.weaponId, true, c.color, 30) : iconSvg(c.icon, c.color, 30)}</span>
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
  syncLevelupTip();
  Audio.play('click');
}

function pips(c) {
  if (c.kind === 'evolve') return '<span class="pip-on">초월 각성</span>';
  if (c.kind === 'heal' || c.kind === 'gold') return '';
  const lv = c.level || 1;
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
}

function pick(card) {
  // 간편 성장에서 큐가 남아 있으면 창을 그대로 둔 채 다음 선택을 이어 받는다(닫았다 열지 않는다)
  const keepOpen = game.levelQueue > 1;
  if (!keepOpen) hideModal('#modal-levelup');
  game.applyCard(card);
  if (game.phase !== 'levelup') hideModal('#modal-levelup');
  syncLevelupTip();
  if (!evoHintShown && game.wpns.some((w) => w.lv >= 5 && !w.evo)) {
    evoHintShown = true;
    hudHint('무기 <b>Lv.5</b> — 그 무기의 <b>짝 패시브 Lv.1</b>을 얻으면 초월 기회가 열린다', 6500);
  }
}

// ---------- 정산 (보상 내역 구조화 · 한 판 1회 · runId 중복 차단) ----------
function settleRun(info) {
  if (info.pct === undefined || info.pct === null) info.pct = game.runProgress(info.victory);
  if (settledSerial === runSerial) {
    info.reward = info.reward || { ok: false, reason: 'already', pct: info.pct, gold: 0, lines: [] };
    return info.reward;
  }
  settledSerial = runSerial;
  const firstRunReward = !hintsSeen();
  const res = Account.settleRun({
    runId: info.runId,
    accountId: runAccountId,
    stage: info.stage.id,
    difficulty: (info.difficulty && info.difficulty.id) || selectedDifficulty,
    pct: info.pct,
    victory: info.victory,
    quit: !!info.quit,
    kills: info.kills,
    level: info.level,
    time: info.time,
    hero: info.hero && info.hero.id,
    weapons: info.weapons,
    passives: info.passives,
    bosses: info.bosses,
    perm: info.perm,
    coins: info.coins,
  });
  info.reward = res;
  info.firstRunReward = firstRunReward && !!res.ok;
  if (res.ok && firstRunReward) setUiPrefs({ hintsSeen: true });
  renderAccount();
  return res;
}

// ---------- HUD 안내(첫 판 튜토리얼 힌트) ----------
let hudHintTimer = null;
function hudHint(html, ms = 5200) {
  const el = $('#hud-hint');
  if (!el) return;
  clearTimeout(hudHintTimer);
  el.innerHTML = html;
  el.classList.remove('hidden', 'fade');
  hudHintTimer = setTimeout(() => {
    el.classList.add('fade');
    hudHintTimer = setTimeout(() => el.classList.add('hidden'), 420);
  }, ms);
}
function hideHudHint() {
  const el = $('#hud-hint');
  if (!el) return;
  clearTimeout(hudHintTimer);
  el.classList.add('hidden');
}
let evoHintShown = false;

// ---------- 전투 피드 (PROJECT 5 PHASE C) ----------
//  자동 성장·보물상자 자동 보상·최대 성장 보상을 전투를 끊지 않고 한 줄씩 알린다(선택창 대신).
//  #hud 안에 넣으면 HUD 요소 겹침 감사에 걸리므로 화면(#app)에 띄우고, 판 밖에서는 비워 둔다.
let feedHost = null;
function ensureFeedHost() {
  if (feedHost && document.body.contains(feedHost)) return feedHost;
  feedHost = document.createElement('div');
  feedHost.id = 'hud-feed';
  feedHost.className = 'hud-feed hidden';
  feedHost.setAttribute('aria-live', 'polite');
  feedHost.setAttribute('aria-atomic', 'false');
  app.appendChild(feedHost);
  return feedHost;
}
function showFeed(text, color = '#ffe28a') {
  const host = ensureFeedHost();
  if (!host || !text) return;
  host.classList.remove('hidden');
  const line = document.createElement('div');
  line.className = 'hud-feed-line';
  line.style.setProperty('--c', color);
  line.textContent = text;
  host.appendChild(line);
  while (host.children.length > 3) host.removeChild(host.firstChild);
  setTimeout(() => {
    line.classList.add('out');
    setTimeout(() => {
      line.remove();
      if (!host.children.length) host.classList.add('hidden');
    }, 380);
  }, 2100);
}
function clearFeed() {
  if (!feedHost) return;
  feedHost.innerHTML = '';
  feedHost.classList.add('hidden');
}

function syncLevelupTip() {
  const el = $('#levelup-tip');
  if (!el) return;
  const first = !hintsSeen();
  const lv = game.player ? game.player.level : 0;
  el.classList.toggle('hidden', !(first || lv <= 3));
  // 기기별 안내 — 폰에서 PC 키를 안내하지 않는다(터치 전용 기기면 키 안내 생략)
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  el.innerHTML = game.pendingChest
    ? '보물상자 — <b>초월</b> 카드가 보이면 성능이 크게 바뀐다'
    : coarse && !fine
      ? '카드를 누르면 선택된다'
      : '카드를 누르면 선택된다 · 키보드 <b>1·2·3</b>';
}

// ---------- 결과 화면 ----------
/** 보상 계산식을 그대로 보여 준다(항목별 합이 합계와 맞는지 눈으로 확인된다) */
function rewardCalcHtml(r) {
  const base = Number(r.base) || 0;
  const boss = Number(r.boss) || 0;
  const db = Number(r.difficultyBonus) || 0;
  const sb = Number(r.stageBonus) || 0;
  const dm = Number(r.difficultyMul) || 1;
  const sm = Number(r.stageMul) || 1;
  const fc = Number(r.firstClearGold) || 0;
  let txt = `(진행도 ${fmtGold(base)}`;
  if (boss) txt += ` + 보스 ${fmtGold(boss)}`;
  txt += `)`;
  if (dm !== 1 || sm !== 1) txt += ` ×${dm} 난이도 ×${sm} 전장`;
  txt += ` = ${fmtGold(base + boss + db + sb)}`;
  if (fc) txt += ` · 최초 클리어 +${fmtGold(fc)}`;
  return `<b>계산</b> ${txt} · 합계 <b>${fmtGold(r.gold)}</b>금전`;
}

/** 다음에 노릴 목표 — 아직 클리어하지 않은 전장·난이도 */
function nextGoalHtml() {
  if (!Account.isLoggedIn()) return '로그인하면 기록·보상이 계정에 남는다 — 보상이 사라지기 전에 로그인하자.';
  const v = recordsView();
  const open = [];
  for (const row of v.rows) for (const c of row.diffs) if (!(c.rec && c.rec.cleared)) open.push(`${row.name} ${c.name}`);
  if (!open.length) return '모든 전장·난이도를 클리어했다 — 더 높은 기록으로 도전하자.';
  return `다음 목표 — <b>${escapeHtml(open[0])}</b> 클리어 (최초 클리어 +150금전) · 남은 칸 <b>${open.length}</b> (전장 3 × 난이도 3)`;
}

/**
 * PHASE G — 결과 화면 상단: 누가 어디서 싸웠는지 한 줄.
 * 영웅 이름을 능력치 칸 하나로 쓰지 않고, 초상·전장·난이도를 따로 묶어 결과의 맥락을 먼저 보여 준다.
 */
function overHeroHtml(info, r) {
  const h = info.hero || {};
  const st = info.stage || {};
  const d = info.difficulty || {};
  const goldMul = r && r.ok && Number(r.difficultyMul) ? Number(r.difficultyMul) : 0;
  const stageTint = STAGE_TINT[st.id] || '#d6b06e';
  return `<div class="ov-hero" style="--c:${h.aura || '#d6b06e'}">
    <span class="ov-hero-img">${h.img ? `<img src="${asset(h.img)}" alt="" draggable="false" />` : iconSvg('class.' + h.id, h.aura || '#d6b06e', 26)}</span>
    <span class="ov-hero-main"><b>${escapeHtml(h.name || '영웅')}</b><i>${escapeHtml(h.title || '')}</i></span>
    <span class="ov-hero-meta">
      <span class="ov-chip" style="--c:${stageTint}">${iconSvg('stage.' + st.id, stageTint, 12)}${escapeHtml(st.name || '')}</span>
      <span class="ov-chip" style="--c:${d.color || '#d6b06e'}">${escapeHtml(d.name || '')}${goldMul ? ` · 금전 ×${fmtMul(goldMul)}` : ''}</span>
    </span>
  </div>`;
}

/**
 * PHASE G — 무기별 기여도: 이번 판에서 각 무기가 넣은 피해 비중.
 * 값은 game.dmgBy(이미 전투가 집계한 피해)를 그대로 읽기만 한다 — 전투 계산은 건드리지 않는다.
 */
function overContribHtml(info) {
  const by = (game && game.dmgBy) || {};
  const dmgOf = (id) => Math.max(0, Number(by[id] && by[id].dmg) || 0);
  const total = info.weapons.reduce((n, w) => n + dmgOf(w.id), 0);
  const rows = info.weapons
    .map((w) => {
      const d = WEAPONS[w.id] || {};
      const dmg = dmgOf(w.id);
      return { w, d, dmg, pct: total > 0 ? (dmg / total) * 100 : null };
    })
    .sort((a, b) => b.dmg - a.dmg);
  const items = rows
    .map(({ w, d, pct }) => {
      const color = w.evo ? (d.evo && d.evo.color) || d.color : d.color;
      const name = w.evo ? (d.evo && d.evo.name) || d.name : d.name;
      const lv = w.evo ? '초월' : `Lv.${w.lv}`;
      const pctTxt = pct === null ? '—' : pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`;
      const barW = pct === null ? 0 : pct <= 0 ? 0 : Math.max(2, Math.round(pct));
      return `<li class="ov-crow${w.evo ? ' evo' : ''}" style="--c:${color}" title="${escapeHtml(name)} · 피해 비중 ${pctTxt}">
        <span class="ov-cico ov-w">${wIcon(w.id, w.evo, color, 16)}</span>
        <span class="ov-cbody">
          <span class="ov-cname"><b>${escapeHtml(name)}</b><i>${lv}</i></span>
          <span class="ov-cbar" aria-hidden="true"><i style="width:${barW}%"></i></span>
        </span>
        <span class="ov-cpct">${pctTxt}</span>
      </li>`;
    })
    .join('');
  return `<div class="ov-contrib">
    <div class="ov-contrib-head"><b>무기 기여도</b><span>이번 판 피해 비중${total > 0 ? '' : ' · 집계 없음'}</span></div>
    <ul class="ov-clist">${items}</ul>
  </div>`;
}

function showOver(info) {
  const win = info.victory;
  const quit = !!info.quit;
  $('#over-kicker').textContent = win ? 'VICTORY' : quit ? 'RETREAT' : 'YOU DIED';
  $('#over-kicker').className = 'levelup-kicker ' + (win ? 'win' : quit ? '' : 'lose');
  $('#over-title').textContent = win ? '지옥을 정복했다' : quit ? '전장에서 물러났다' : '어둠에 삼켜졌다';
  $('#over-sub').textContent = win
    ? `${info.stage.name}의 군주를 쓰러뜨렸다. 진행도 100% 달성.`
    : quit
      ? `${info.stage.name}에서 ${fmtTime(info.time)} · 진행도 ${info.pct}% 지점에서 철수했다.`
      : `${info.stage.name}에서 ${fmtTime(info.time)} 동안 버텼다 · 진행도 ${info.pct}%.`;
  const r = info.reward || { ok: false, reason: 'login', pct: info.pct, gold: 0, lines: [] };
  $('#over-stats').innerHTML = `
    ${overHeroHtml(info, r)}
    <div class="ov-grid">
      <div><span>${icoLabel('ui.progress', '#ffd79a')}진행도</span><b>${info.pct}%</b></div>
      <div><span>${icoLabel('ui.time', '#cdb995')}생존 시간</span><b>${fmtTime(info.time)}</b></div>
      <div><span>${icoLabel('ui.kill', '#ff9a7a')}처치</span><b>${fmtGold(info.kills)}</b></div>
      <div><span>${icoLabel('currency.xp', '#b9a6ff')}레벨</span><b>${info.level}</b></div>
      <div><span>${icoLabel('currency.gold', '#ffd166')}금화</span><b>${fmtGold(info.gold)}</b></div>
      <div><span>${icoLabel('ui.forge', '#ffb0a0')}초당 피해</span><b>${fmtGold(Math.round(Number(info.dps) || 0))}</b></div>
    </div>
    ${overContribHtml(info)}`;
  // 영구 금전 정산 표시 — 보상 내역(기본/보스/난이도/전장/최초 클리어) + 도전과제
  const rewardEl = $('#over-reward');
  // PHASE G — 보상이 0금전이면 큰 금빛 카드(+"+"0 금전")를 띄우지 않는다. 짧은 줄 + 다음 목표만.
  if (r.ok && Number(r.gold) === 0) {
    rewardEl.className = 'over-reward none';
    rewardEl.innerHTML =
      `<p class="rw-none">${icoLabel('currency.gold', '#c9b18c')}이번 판 보상 <b>0금전</b></p>` +
      `<p class="rw-nonehint">${win ? '정산할 금전이 없었다' : '진행도가 쌓이면 금전이 된다 — 보스 처치·최초 클리어가 큰 몫이다'}</p>` +
      `<p class="rw-next">${nextGoalHtml()}</p>`;
  } else if (r.ok) {
    const rows = (r.lines || [])
      .map((l) => `<li class="rw-line rw-${l.kind}"><span>${escapeHtml(l.label)}</span><b>+${fmtGold(l.gold)}</b></li>`)
      .join('');
    const chRows = (r.challenges || [])
      .map((c) => `<li class="rw-line rw-challenge"><span>도전과제 · ${escapeHtml(c.name)}</span><b>+${fmtGold(c.gold)}</b></li>`)
      .join('');
    const codexNews = r.codexNews || {};
    const codexBits = [
      (codexNews.weapons || []).length ? `새 무기 ${codexNews.weapons.length}` : '',
      (codexNews.evolutions || []).length ? `새 초월 ${codexNews.evolutions.length}` : '',
      (codexNews.passives || []).length ? `새 패시브 ${codexNews.passives.length}` : '',
    ].filter(Boolean);
    const badges = [
      r.firstClear ? '최초 클리어' : '',
      r.isBest ? '최고 진행도 갱신' : '',
      r.cleared ? '클리어 기록' : '',
      codexBits.length ? '도감 ' + codexBits.join(' · ') : '',
    ].filter(Boolean);
    rewardEl.className = 'over-reward';
    rewardEl.innerHTML =
      `<div class="rw-head"><b>${iconSvg('currency.gold', '#ffd166', 16)} +${fmtGold(r.gold)} 금전</b><span>보유 ${fmtGold(r.totalGold)}금전</span></div>` +
      `<ul class="rw-lines">${rows}${chRows}</ul>` +
      `<p class="rw-calc">${rewardCalcHtml(r)}</p>` +
      `<p class="rw-coins">전투 중 금화 <b>${fmtGold(info.gold || 0)}</b> · 처치 <b>${fmtGold(info.kills || 0)}</b> · 레벨 <b>${info.level}</b><span> — 금화는 이 판에서만 쓰인다 · 결과 금전은 계정에 남는다</span></p>` +
      (chRows ? '<p class="rw-note">도전과제 보상은 홈의 <b>도전과제</b>에서 수령한다 — “받기”를 눌러야 들어온다.</p>' : '') +
      (badges.length ? `<p class="rw-badges">${badges.map((b) => `<i>${escapeHtml(b)}</i>`).join('')}</p>` : '') +
      `<p class="rw-next">${nextGoalHtml()}</p>` +
      (info.firstRunReward ? '<button type="button" class="rw-cta" id="over-shop">영구 강화소에서 금전을 힘으로 바꾸기</button>' : '');
    if (info.firstRunReward) {
      const cta = $('#over-shop');
      if (cta)
        cta.addEventListener('click', () => {
          hideModal('#modal-over');
          toHome();
          openShop();
        });
    }
  } else if (r.reason === 'duplicate' || r.reason === 'already') {
    rewardEl.className = 'over-reward guest';
    rewardEl.innerHTML = `<b>이미 정산된 판이다</b><span>같은 판은 두 번 정산되지 않는다 · 보유 ${fmtGold(r.totalGold || 0)}금전</span>`;
  } else if (r.reason === 'storage') {
    rewardEl.className = 'over-reward guest';
    rewardEl.innerHTML = `<b>저장하지 못해 보상을 남기지 못했다</b><span>${escapeHtml(r.msg || '브라우저 저장 공간을 확인해 주세요.')}</span>`;
  } else if (r.reason === 'version') {
    rewardEl.className = 'over-reward guest';
    rewardEl.innerHTML = `<b>더 새 버전의 저장 데이터가 있다</b><span>${escapeHtml(r.msg || '페이지를 새로고침해 주세요.')}</span>`;
  } else if (r.reason === 'account-changed') {
    rewardEl.className = 'over-reward guest';
    rewardEl.innerHTML = `<b>계정이 바뀌어 이 판은 정산하지 않았다</b><span>다른 탭에서 로그아웃·계정 전환이 있었다 · 보유 ${fmtGold(r.totalGold || 0)}금전</span>`;
  } else {
    rewardEl.className = 'over-reward guest';
    rewardEl.innerHTML = `<b>로그인하면 이 보상을 받는다</b><span>이번 판 진행도 ${r.pct}% · 보상 내역은 로그인한 계정에만 남는다</span><button type="button" class="rw-cta" id="over-login">로그인하고 보상 받기</button>`;
    const loginCta = $('#over-login');
    if (loginCta)
      loginCta.addEventListener('click', () => {
        hideModal('#modal-over');
        toHome();
        openAccount('login');
      });
  }
  rewardEl.classList.remove('hidden');
  $('#modal-over').classList.remove('hidden');
}

// ---------- 모달 ----------
function hideModal(sel) {
  $(sel).classList.add('hidden');
}

function syncMuteBtn() {
  const btn = $('#btn-mute');
  if (!btn) return;
  const muted = Audio.isMuted;
  btn.innerHTML = iconSvg(muted ? 'ui.mute' : 'ui.sound', 'currentColor', 17) + `<span class="sr-only">${muted ? '✕' : '소리 켜짐'}</span>`;
  btn.classList.toggle('off', muted);
  btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  btn.setAttribute('aria-label', muted ? '음소거 해제' : '음소거');
}

// ---------- PHASE I — 정적 버튼·HUD 글리프를 아이콘으로 (한 번만) ----------
function decorateStaticIcons() {
  setGlyphButton($('#btn-pause'), 'ui.pause', 'Ⅱ', 14);
  setGlyphButton($('#btn-zoom-in'), 'ui.zoomIn', '+', 15);
  setGlyphButton($('#btn-zoom-out'), 'ui.zoomOut', '−', 15);
  const labels = document.querySelectorAll('.hud-stat-k');
  if (labels[0]) labels[0].innerHTML = iconSvg('ui.kill', '#ffb59a', 11) + '<span>처치</span>';
  if (labels[1]) labels[1].innerHTML = iconSvg('currency.gold', '#ffd166', 11) + '<span>금화</span>';
  const warn = $('#hud-boss-warn');
  if (warn) warn.innerHTML = iconSvg('ui.alert', '#ffb060', 12) + '<span>보스 접근 중</span>';
  const acctGold = $('#acct-gold i');
  if (acctGold) acctGold.innerHTML = iconSvg('currency.gold', '#ffd166', 12) + '<span>금전</span>';
  decorateHomeMenu();
  syncMuteBtn();
}

/* ==========================================================================
   PROJECT 4 PHASE F — 전투 HUD · 일시정지 카드 구조 조립
   --------------------------------------------------------------------------
   index.html 은 이 단계에서 건드리지 않는다(phase-i E11 / phase-j B1 의 DOM 구조 비교 유지).
   기존 노드의 id·클래스·이벤트를 그대로 두고, 부트에서 한 번만 묶어 새 틀을 만든다.
   ========================================================================== */
/** 전투 HUD — 레벨·HP·XP를 하나의 상태 패널로 묶고, 보스 바에 패턴 태그 자리를 만든다 */
function buildHudChrome() {
  const hud = $('#hud');
  if (!hud || hud.dataset.chrome === 'f') return;
  const hp = $('#hud-hp');
  const xp = hud.querySelector('.hud-xp');
  const level = hud.querySelector('.hud-level');
  const top = hud.querySelector('.hud-top');
  if (hp && xp && level && top) {
    const status = document.createElement('div');
    status.className = 'hud-status';
    const bars = document.createElement('div');
    bars.className = 'hud-bars';
    status.appendChild(level); // .hud-level (원래 .hud-xp 안에 있었다)
    bars.appendChild(hp);
    bars.appendChild(xp); // 트랙만 남는다
    status.appendChild(bars);
    hud.insertBefore(status, top);
  }
  // 보스 바: 이름과 % 사이에 패턴 태그(데이터 def.style)를 한 칸 둔다
  const head = hud.querySelector('.hud-boss-head');
  if (head && !$('#hud-boss-tag')) {
    const tag = document.createElement('span');
    tag.id = 'hud-boss-tag';
    tag.className = 'hud-boss-tag hidden';
    tag.setAttribute('aria-hidden', 'true');
    head.insertBefore(tag, head.children[1] || null);
  }
  hud.dataset.chrome = 'f';
}

/** 일시정지 카드 — 설정 4묶음을 한 덩어리로 묶어 가로 화면에서 2단으로 놀 수 있게 한다 */
function buildPauseChrome() {
  const card = document.querySelector('#modal-pause .pause-card');
  if (!card || card.dataset.chrome === 'f') return;
  const footer = card.querySelector('.pause-buttons');
  if (!footer) return;
  const groups = [...card.querySelectorAll(':scope > .dmg-setting')];
  const box = document.createElement('div');
  box.className = 'pause-settings';
  card.insertBefore(box, footer);
  groups.forEach((g) => box.appendChild(g));
  const guide = $('#btn-pause-guide');
  if (guide) card.insertBefore(guide, footer);
  card.dataset.chrome = 'f';
}

/** PHASE C — 상단 메뉴 버튼에 아이콘을 붙인다(라벨은 HTML에 그대로 있어 JS가 없어도 읽힌다) */
function decorateHomeMenu() {
  const map = [
    ['#btn-shop', 'ui.forge'],
    ['#btn-challenges', 'ui.star'],
    ['#btn-codex', 'ui.book'],
    ['#btn-settings', 'ui.gear'],
    ['#btn-login', 'ui.enter'],
    ['#btn-account', 'ui.user'],
    ['#btn-logout', 'ui.exit'],
  ];
  for (const [sel, icon] of map) {
    const btn = $(sel);
    if (!btn || btn.querySelector('.acct-ico')) continue;
    btn.insertAdjacentHTML('afterbegin', `<i class="acct-ico" aria-hidden="true">${iconSvg(icon, 'currentColor', 16)}</i>`);
  }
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
  if (e.code === 'Equal' || e.code === 'NumpadAdd') game.zoomBy(0.08);
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') game.zoomBy(-0.08);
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
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    // 두 손가락 → 가상 조이스틱을 멈추고 핀치 줌 시작
    endJoy();
    pinch = { d0: Math.max(24, pinchDist()), z0: game.zoomTarget };
    return;
  }
  if (pointers.size > 2) return;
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

function pinchDist() {
  const pts = [...pointers.values()];
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

app.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  // 두 손가락 핀치 인/아웃
  if (pinch && pointers.size >= 2) {
    const d = Math.max(24, pinchDist());
    game.setZoom(pinch.z0 * (d / pinch.d0));
    return;
  }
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

function onPointerEnd(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  endJoy(e);
}
app.addEventListener('pointerup', onPointerEnd);
app.addEventListener('pointercancel', onPointerEnd);
window.addEventListener('pointerup', onPointerEnd);

// PC 마우스 휠로도 줌 인/아웃
app.addEventListener(
  'wheel',
  (e) => {
    if (!game.player) return;
    e.preventDefault();
    game.zoomBy(e.deltaY > 0 ? -0.06 : 0.06);
  },
  { passive: false }
);

// ---------- 버튼 ----------
// PHASE C — 일시정지 카드 하나를 '일시정지'와 '설정' 두 모드로 쓴다(설정 UI를 두 벌 만들지 않는다)
let pauseMode = 'pause';
function syncPauseMode(mode) {
  pauseMode = mode === 'settings' ? 'settings' : 'pause';
  const modal = $('#modal-pause');
  if (!modal) return;
  const settings = pauseMode === 'settings';
  modal.classList.toggle('settings-mode', settings);
  const kicker = modal.querySelector('.levelup-kicker');
  const title = modal.querySelector('.screen-title');
  if (kicker) kicker.textContent = settings ? 'SETTINGS' : 'PAUSED';
  if (title) title.textContent = settings ? '설정' : '일시정지';
  const resume = $('#btn-resume');
  if (resume) resume.textContent = settings ? '닫기' : '계속하기';
  const stats = $('#pause-stats');
  if (stats && settings) stats.innerHTML = '';
  // PHASE F — 설정 모드(로비에서 열기)에서는 '나가기'(판 포기)가 의미가 없다.
  const quit = $('#btn-quit');
  if (quit) quit.classList.toggle('hidden', settings);
}

/** 로비에서 설정을 연다 — 전투 중이면 일시정지 상태로 들어간다 */
function openSettings() {
  if (game.phase === 'playing') game.startPause();
  syncPauseMode('settings');
  syncDmgMode();
  syncShakeSetting();
  syncAudioSettings();
  syncQualitySetting();
  syncLevelModeSetting();
  $('#modal-pause').classList.remove('hidden');
  Audio.play('click');
}

function doPause() {
  if (game.phase !== 'playing' && game.phase !== 'levelup') return;
  if (game.phase === 'levelup') return;
  game.startPause();
  syncPauseMode('pause');
  const p = game.player;
  const pct = game.runProgress(false);
  $('#pause-stats').innerHTML = `
    <div><span>${icoLabel('currency.xp', '#b9a6ff')}레벨</span><b>${p.level}</b></div>
    <div><span>${icoLabel('ui.time', '#cdb995')}생존</span><b>${fmtTime(game.time)}</b></div>
    <div><span>${icoLabel('ui.kill', '#ff9a7a')}처치</span><b>${game.kills}</b></div>
    <div><span>${icoLabel('currency.gold', '#ffd166')}금화</span><b>${game.gold}</b></div>
    <div class="wide"><span>${icoLabel('ui.progress', '#ffd79a')}진행도</span><b>${pct}% · 나가면 +${pct}금전</b></div>`;
  $('#modal-pause').classList.remove('hidden');
  syncDmgMode();
  syncShakeSetting();
  syncAudioSettings();
  syncQualitySetting();
  syncLevelModeSetting();
}
function doResume() {
  if (pauseMode === 'settings') {
    syncPauseMode('pause');
    hideModal('#modal-pause');
    Audio.play('click');
    return;
  }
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
document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn').forEach((el) => {
  el.addEventListener('click', () => setDamageMode(el.dataset.mode));
});
document.querySelectorAll('#shake-presets .dmg-mode-btn').forEach((el) => {
  el.addEventListener('click', () => {
    setShakePct(el.dataset.shake);
    Audio.play('click');
  });
});
$('#shake-range').addEventListener('input', (e) => setShakePct(e.target.value));
$('#shake-range').addEventListener('change', () => Audio.play('click'));
// PHASE H — 사운드 설정 슬라이더·음소거
if ($('#bgm-range')) {
  $('#bgm-range').addEventListener('input', (e) => setAudioVolume('bgm', e.target.value));
  $('#bgm-range').addEventListener('change', () => Audio.play('click'));
}
if ($('#sfx-range')) {
  $('#sfx-range').addEventListener('input', (e) => setAudioVolume('sfx', e.target.value));
  $('#sfx-range').addEventListener('change', () => Audio.play('click'));
}
if ($('#bgm-mute')) $('#bgm-mute').addEventListener('click', () => toggleAudioChannel('bgm'));
if ($('#sfx-mute')) $('#sfx-mute').addEventListener('click', () => toggleAudioChannel('sfx'));
document.querySelectorAll('#audio-presets [data-audio]').forEach((el) => {
  el.addEventListener('click', () => {
    const mode = el.dataset.audio;
    if (mode === 'all') {
      Audio.setChannelMuted('bgm', false);
      Audio.setChannelMuted('sfx', false);
    } else if (mode === 'bgmOff') {
      Audio.setChannelMuted('bgm', true);
    } else if (mode === 'sfxOff') {
      Audio.setChannelMuted('sfx', true);
    }
    syncAudioSettings();
    Audio.play('click');
  });
});
$('#btn-quit').addEventListener('click', () => {
  hideModal('#modal-pause');
  // 중도 나가기도 그때까지의 진행도만큼 정산한다 (결과 창으로 확인)
  if (!game.quitRun()) toHome();
});
// PHASE C — 로비에서 설정 열기(일시정지 카드의 설정 그룹을 그대로 쓴다)
$('#btn-settings').addEventListener('click', openSettings);
$('#btn-settings').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openSettings();
  }
});
$('#btn-speed').addEventListener('click', () => {
  const i = SPEEDS.indexOf(game.speed);
  game.speed = SPEEDS[(i + 1) % SPEEDS.length];
  Audio.play('click');
  hudSign = '';
  if (game.player) updateHud(true);
});
$('#btn-mute').addEventListener('click', () => {
  Audio.init();
  Audio.resume();
  Audio.toggleMute();
  syncMuteBtn();
});
$('#btn-zoom-in').addEventListener('click', () => {
  game.zoomBy(0.08);
  Audio.play('click');
  hudSign = '';
});
$('#btn-zoom-out').addEventListener('click', () => {
  game.zoomBy(-0.08);
  Audio.play('click');
  hudSign = '';
});
$('#btn-retry').addEventListener('click', () => {
  hideModal('#modal-over');
  startGame(game.stage.id);
});
$('#btn-home').addEventListener('click', () => {
  hideModal('#modal-over');
  toHome();
});
// v2.2 — 계정 · 영구 강화소
$('#btn-login').addEventListener('click', () => {
  Audio.play('click');
  openAccount('login');
});
$('#btn-logout').addEventListener('click', doLogout);
$('#btn-account').addEventListener('click', () => {
  Audio.play('click');
  openAccount('manage');
});
$('#btn-shop').addEventListener('click', openShop);$('#btn-shop-close').addEventListener('click', closeShop);
$('#btn-challenges').addEventListener('click', openChallenges);
$('#btn-ch-close').addEventListener('click', () => hideModal('#modal-challenges'));
$('#btn-claim-all').addEventListener('click', claimAllChallenges);
$('#btn-codex').addEventListener('click', openCodex);
$('#btn-codex-close').addEventListener('click', closeCodex);
document.querySelectorAll('#codex-tabs .codex-tab').forEach((el) => {
  el.addEventListener('click', () => {
    codexTab = el.dataset.tab;
    Audio.play('click');
    renderCodex();
  });
});
$('#acct-close').addEventListener('click', closeAccount);
$('#acct-switch').addEventListener('click', () => {
  setAcctMode(acctMode === 'login' ? 'signup' : 'login');
  $('#acct-pw').value = '';
  setTimeout(() => {
    try {
      $('#acct-pw').focus();
    } catch {}
  }, 40);
});
$('#acct-form').addEventListener('submit', (e) => {
  e.preventDefault();
  submitAccount();
});
// PHASE F — 데이터 백업
$('#btn-export').addEventListener('click', () => {
  Audio.play('click');
  doExport();
});
$('#btn-import').addEventListener('click', () => {
  Audio.play('click');
  const input = $('#file-import');
  if (input) input.click();
});
$('#file-import').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  doImportFile(file);
  e.target.value = '';
});

// PHASE G — 전적 · 저장/복구 · 확인 모달 · 조작 안내
$('#btn-records').addEventListener('click', openRecords);
$('#btn-stage-records').addEventListener('click', openRecords);
$('#btn-rec-close').addEventListener('click', () => hideModal('#modal-records'));
$('#btn-storage').addEventListener('click', openStorage);
$('#btn-st-close').addEventListener('click', () => hideModal('#modal-storage'));
$('#st-export').addEventListener('click', () => {
  Audio.play('click');
  doExport(stMsg);
});
$('#st-import').addEventListener('click', () => {
  Audio.play('click');
  const input = $('#st-file');
  if (input) input.click();
});
$('#st-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  doImportFile(file, stMsg);
  e.target.value = '';
});
$('#st-login').addEventListener('click', () => {
  hideModal('#modal-storage');
  openAccount('login');
});
$('#btn-guide').addEventListener('click', () => openGuide(0));
$('#btn-pause-guide').addEventListener('click', () => openGuide(0));
const homeSteps = $('#home-steps');
if (homeSteps) {
  homeSteps.addEventListener('click', () => openGuide(0));
  homeSteps.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openGuide(0);
    }
  });
}
$('#guide-prev').addEventListener('click', () => {
  if (guideStep > 0) {
    guideStep -= 1;
    renderGuide();
    Audio.play('click');
  }
});
$('#guide-next').addEventListener('click', () => {
  Audio.play('click');
  if (guideStep < GUIDE_STEPS.length - 1) {
    guideStep += 1;
    renderGuide();
  } else closeGuide(true);
});
$('#guide-close').addEventListener('click', () => closeGuide(true));
$('#guide-never').addEventListener('click', () => {
  setUiPrefs({ guideSeen: true, hintsSeen: true });
  closeGuide(false);
});
$('#confirm-ok').addEventListener('click', () => {
  Audio.play('click');
  answerConfirm(true);
});
$('#confirm-cancel').addEventListener('click', () => {
  Audio.play('click');
  answerConfirm(false);
});
$('#modal-confirm').addEventListener('click', (e) => {
  if (e.target === $('#modal-confirm')) answerConfirm(false);
});
document.querySelectorAll('#ch-tabs .ch-tab').forEach((el) => {
  el.addEventListener('click', () => {
    chFilter = CH_FILTERS.includes(el.dataset.filter) ? el.dataset.filter : 'all';
    Audio.play('click');
    renderChallenges();
  });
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
      // 정산·기록은 즉시(보상 유실 없이), 결과 화면만 사망 연출(4프레임) 뒤에 띄운다.
      // 다른 화면으로 나갔거나 새 판을 시작했으면 띄우지 않는다.
      settleRun(info);
      saveRecord(info);
      // PHASE H — 승리 팡파르. 패배음('die')은 game.endRun 이 이미 냈다.
      if (info.victory) Audio.play('victory');
      if (!info.victory && !info.quit) {
        overTimer = setTimeout(() => {
          overTimer = null;
          if (game.phase === 'dead') showOver(info);
        }, DEATH_HOLD * 1000 + 220);
      } else showOver(info);
    },
    onWarn: () => {
      $('#hud-boss-warn').classList.remove('hidden');
    },
    onToast: () => {},
    onFeed: (item) => showFeed(item.text, item.color),
    onEvolve: () => {
      hudSign = '';
    },
  };
}

function updateZoomChip() {
  const el = $('#hud-zoom-val');
  if (!el) return;
  const txt = Math.round((game.zoomTarget || game.zoom || 1) * 100) + '%';
  if (el.textContent !== txt) el.textContent = txt;
}

// ---------- 루프 ----------
let lastTs = 0;
function loop(ts) {
  const dt = lastTs ? Math.min(100, ts - lastTs) : 16;
  lastTs = ts;
  applyInput();
  game.frame(dt);
  if (game.phase !== 'menu') updateHud();
  updateBossBarSmooth(dt / 1000);
  updateZoomChip();
  updateOverlay();
  requestAnimationFrame(loop);
}

// ---------- 부트 ----------
async function boot() {
  bindGameHooks();
  // PROJECT 5 PHASE C — 저장된 레벨업 방식(기본 간편 성장)을 첫 판 전에 적용한다
  game.setLevelMode(levelModePref());
  game.setDamageMode(loadDmgMode());
  syncDmgMode();
  syncShakeSetting();
  applyReducedMotionDefault();
  Account.init();
  Account.subscribe(() => renderAccount());
  Account.subscribeHealth(() => renderStorageNotice());
  Account.attachStorageSync(); // 다른 탭의 저장을 따라간다(PHASE F)
  fit();
  decorateStaticIcons();
  // PHASE F — 인게임 HUD · 일시정지 카드 틀(기존 노드는 그대로 두고 묶기만 한다)
  buildHudChrome();
  buildPauseChrome();
  ensureLevelModeUi();
  syncLevelModeSetting();
  renderHeroes();
  renderAccount();
  renderHomeLinks();
  syncMuteBtn();
  Audio.onMuteChange(syncMuteBtn);
  syncAudioSettings();
  Audio.onPrefsChange(syncAudioSettings);
  // PHASE H — 첫 제스처에서 오디오를 열고 메뉴 BGM 을 시작한다(모바일 자동재생 정책).
  const unlockAudio = () => {
    Audio.init();
    Audio.resume();
    if (game.phase === 'menu') Audio.setMusicMode('menu');
  };
  window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  window.addEventListener('keydown', unlockAudio, { once: true, capture: true });
  const loadingEl = $('#loading');
  const total = await renderer.preload((p) => {
    const t = loadingEl.querySelector('.loading-text');
    if (t) t.textContent = `지옥으로 통하는 문을 여는 중… ${Math.round(p * 100)}%`;
  });
  /**
   * 디버그 API — 개발 서버(import.meta.env.DEV) 또는 명시적 빌드 플래그(VITE_DS_DEBUG=1)에서만 만든다.
   * 운영 빌드에는 window.__ds가 없다(계정 조작·테스트 콘텐츠 활성화 경로를 배포물에서 없앤다).
   * 검증 스크립트는 `VITE_DS_DEBUG=1 vite build` 결과로 돌린다.
   */
  // 운영 빌드에서는 이 블록을 통째로 건너뛴다(window.__ds 없음).
  if (DEBUG_API) window.__ds = {
    game,
    renderer,
    // PHASE G — 전장 바이옴(검증·스크린샷용)
    biomes: BIOMES,
    biomeIds: BIOME_IDS,
    biomeSummary,
    layerOrder: LAYER_ORDER,
    backgroundLayers: BACKGROUND_LAYERS,
    gameplayLayers: GAMEPLAY_LAYERS,
    layerOrderValid,
    // PHASE E — 무기 아트 사양(디버그 빌드 전용 · 스크린샷/검증이 표식을 직접 그려 확인한다)
    art: WEAPON_ART,
    fxConst: FX,
    // PHASE J — 연출 난수 재시드(검증이 품질별 '연출 스트림까지 동일'을 확인한다)
    reseedFx: (seed) => reseedFxRand(seed),
    keys,
    audio: Audio,
    // PHASE H — 사운드 설정 UI(검증·스크린샷용)
    audioUi: { setAudioVolume, toggleAudioChannel, syncAudioSettings },
    account: Account,
    ui: {
      show,
      startGame,
      toHome,
      openCards,
      pick,
      openAccount,
      closeAccount,
      openShop,
      closeShop,
      renderShop,
      buyFromShop,
      openChallenges,
      closeChallenges: () => hideModal('#modal-challenges'),
      renderChallenges,
      claimChallenge: (id) => {
        const res = Account.claimChallenge(id);
        renderChallenges();
        renderAccount();
        return res;
      },
      claimAllChallenges,
      challenges: () => Account.challenges(),
      openCodex,
      closeCodex,
      renderCodex,
      setCodexTab: (tab) => {
        if (['weapons', 'evolutions', 'passives'].includes(tab)) codexTab = tab;
        renderCodex();
        return codexTab;
      },
      codex: () => Account.codex(),
      settleRun,
      // PHASE G — 전적 · 저장/복구 · 안내 · 확인 모달
      openRecords,
      closeRecords: () => hideModal('#modal-records'),
      renderRecords,
      records: () => recordsView(),
      openStorage,
      closeStorage: () => hideModal('#modal-storage'),
      renderStorage,
      storage: () => storageView(),
      openGuide,
      closeGuide,
      guide: () => ({ step: guideStep, steps: GUIDE_STEPS.map((s) => s.key), seen: guideSeen(), hintsSeen: hintsSeen() }),
      setGuideSeen: (v) => {
        setUiPrefs({ guideSeen: !!v });
        renderHomeLinks();
        return guideSeen();
      },
      confirmOpen: () => !$('#modal-confirm').classList.contains('hidden'),
      answerConfirm,
      challengeFilter: (f) => {
        if (CH_FILTERS.includes(f)) chFilter = f;
        if ($('#modal-challenges')) renderChallenges();
        return chFilter;
      },
      codexSelect: (key) => {
        codexSel = key || null;
        if ($('#modal-codex')) renderCodex();
        return codexSel;
      },
      hudHintText: () => {
        const el = $('#hud-hint');
        return el && !el.classList.contains('hidden') ? el.textContent : '';
      },
      accountUi: () => renderAccount(),
      login: (id, pw) => {
        setAcctMode('login');
        $('#acct-id').value = id;
        $('#acct-pw').value = pw;
        return submitAccount();
      },
      signup: (id, pw) => {
        setAcctMode('signup');
        $('#acct-id').value = id;
        $('#acct-pw').value = pw;
        return submitAccount();
      },
      logout: doLogout,
      setSpeed: (v) => {
        game.speed = v;
        hudSign = '';
        if (game.player) updateHud(true);
        return game.speed;
      },
      setDamageMode: (m) => setDamageMode(m),
      damageMode: () => game.dmgMode,
      // PROJECT 5 PHASE C — 레벨업 방식 3종(검증·측정용): 저장값과 엔진 값을 함께 바꾼다
      setLevelMode: (m) => {
        const next = setLevelModePref(m);
        syncLevelModeSetting();
        return next;
      },
      levelMode: () => ({ saved: levelModePref(), engine: game.levelMode, options: LEVEL_MODES.slice(), info: LEVEL_MODE_INFO }),
      levelModeButtons: () =>
        [...document.querySelectorAll('#level-mode-btns .dmg-mode-btn')].map((el) => ({
          mode: el.dataset.levelMode,
          sel: el.classList.contains('sel'),
          pressed: el.getAttribute('aria-pressed'),
          h: Math.round(el.getBoundingClientRect().height),
        })),
      feed: () => [...document.querySelectorAll('#hud-feed .hud-feed-line')].map((el) => el.textContent),
      // PHASE F — 화면 흔들림 설정(디버그 빌드 전용)
      setShakePct: (p) => setShakePct(p),
      shakePrefs: () => ({ ...game.fxPrefs }),
      syncShake: () => syncShakeSetting(),
      syncHud: () => {
        hudSign = '';
        if (game.player) updateHud(true);
      },
      quit: () => game.quitRun(),
      pause: doPause,
      resume: doResume,
      selectHero: (id) => {
        // v2.7 — 비활성 직업은 선택할 수 없다(선택 상태 유지)
        if (isHeroEnabled(id)) {
          selectedHero = id;
          renderHeroes();
        }
        return selectedHero;
      },
      playHero: (heroId, stageId, difficulty) => {
        // v2.7 — 비활성 직업으로는 새 판을 시작할 수 없다
        if (!isHeroEnabled(heroId)) {
          return { blocked: true, reason: 'hero-disabled', hero: selectedHero, stage: stageId, difficulty: selectedDifficulty };
        }
        selectedHero = heroId;
        if (DIFFICULTIES.some((d) => d.id === difficulty)) selectedDifficulty = difficulty;
        startGame(stageId);
        return { hero: selectedHero, stage: stageId, difficulty: game.difficulty?.id };
      },
      setDifficulty: (id) => {
        if (DIFFICULTIES.some((d) => d.id === id)) selectedDifficulty = id;
        renderDifficulty();
        renderLaunchState();
        renderStages();
        return selectedDifficulty;
      },
      difficulty: () => selectedDifficulty,
    },
    difficulties: DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, hp: d.hpMul, dmg: d.dmgMul, spawn: d.spawnMul, speed: d.speedMul, gold: d.goldMul })),
    assets: total,
    walkSheets: renderer.walkSheets,
    walkFrames: 8,
    // PHASE C — 현재 그려진 캐릭터 상태(검증·디버그용)
    anim: () => ({
      state: renderer.lastPlayerState || null,
      mode: renderer.lastPlayerMode || null,
      frame: renderer.lastWalkFrame,
      sheet: renderer.lastSheet || null,
    }),
    sheetLoaded: (src) => renderer.sheetLoaded(src),
    state: () => game.getSnapshot(),
    accountState: () => Account.state(),
    // 디버그 API 계약값 — 릴리스 버전의 단일 기준은 package.json(3.3.0)이다.
    // 이 문자열은 이력 화이트리스트로 기대값을 잡는 기존 검증 스위트들이 참조하므로, 바꾸려면
    // 그 기대값과 프로젝트3 PHASE J 기준선을 함께 갱신해야 한다(PROJECT 5 PHASE A 판단: 유지).
    version: '3.0.0',
    // 접근성 — OS 설정과 현재 흔들림 값(검증용 · 읽기 전용)
    reducedMotion: () => ({ reduce: !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), shakePct: game.fxPrefs.shakePct }),
    // v2.8 — 슬롯 상한(검증·HUD 공통 기준). 무기 3 · 패시브 6 = 최대 9칸
    slots: { maxWeapons: MAX_WEAPONS, maxPassives: MAX_PASSIVES, maxSlots: MAX_WEAPONS + MAX_PASSIVES },
    content: {
      mode: () => contentModeOf(),
      selected: () => selectedHero,
      summary: () => ({
        mode: contentModeOf(),
        selected: selectedHero,
        maxWeapons: MAX_WEAPONS,
        maxPassives: MAX_PASSIVES,
        heroes: HEROES.map((h) => ({ id: h.id, name: h.name, enabled: h.enabled !== false, active: isHeroEnabled(h.id) })),
        weapons: WEAPON_IDS.map((id) => ({ id, owner: WEAPONS[id].owner, active: isWeaponEnabled(id), enabled: WEAPONS[id].enabled !== false, passive: WEAPONS[id].passive, evoId: WEAPONS[id].evo.id })),
      }),
      // enabled: true 한 줄로 복구되는지 — 플래그 목록을 복사해 활성 목록을 다시 계산한다(순수 플래그 검증)
      reactivate: (ids = ['paladin', 'necromancer']) => heroesWhereEnabled(HEROES.map((h) => (ids.includes(h.id) ? { ...h, enabled: true } : h))).map((h) => h.id),
      // 검증 스크립트 전용 — 전체 데이터(직업 5종) 모드. 출시 화면·API는 기본 'active' 모드로 동작한다.
      testMode: (on = true) => {
        if (!DEBUG_API) return contentModeOf();
        const mode = setContentMode(on ? 'all' : 'active');
        if (!isHeroEnabled(selectedHero)) selectedHero = resolveHeroId(selectedHero);
        renderHeroes();
        return mode;
      },
      // 검증 스크립트 전용 — 무기 항목의 enabled 플래그를 메모리에서만 바꿔 차단 동작을 확인한다(저장 안 됨)
      setWeaponFlag: (id, on = false) => {
        if (!DEBUG_API) return null;
        const w = WEAPONS[id];
        if (!w) return null;
        w.enabled = on !== false;
        return w.enabled;
      },
      allWeaponsFor: (id) => allWeaponsFor(id),
    },
    zoom: {
      get: () => game.zoom,
      target: () => game.zoomTarget,
      set: (z) => game.setZoom(z),
      by: (d) => game.zoomBy(d),
    },
    heroSkills: (id) => weaponsFor(id).map((k) => ({ id: k, name: WEAPONS[k].name, evo: WEAPONS[k].evo.name })),
    // HUD 슬롯 상태(검증용) — 개수·배치·칸 크기를 DOM에서 읽어 온다
    hudSlots: () => {
      const box = $('#hud-slots');
      if (!box) return null;
      return {
        count: Number(box.dataset.count || 0),
        max: Number(box.dataset.max || 0),
        weapons: Number(box.dataset.weapons || 0),
        passives: Number(box.dataset.passives || 0),
        items: [...box.children].map((el) => ({ group: el.dataset.group, empty: el.classList.contains('empty'), title: el.title || '' })),
      };
    },
  };
  // 도전과제·도감 화면(검증용)
  if (DEBUG_API) {
    window.__ds.challengeState = () => Account.challenges();
    window.__ds.codexState = () => Account.codex();
    window.__ds.reward = (input) => Account.settleRun(input);
    // PHASE J — 그래픽 품질(검증·성능 측정용)
    window.__ds.quality = {
      get: () => qualityLevel,
      set: (level) => setQualityLevel(level),
      levels: QUALITY_LEVELS.slice(),
      info: QUALITY_INFO,
      ui: () => {
        const box = document.querySelector('#quality-setting');
        if (!box) return null;
        return {
          exists: true,
          current: qualityLevel,
          desc: (box.querySelector('#quality-desc') || {}).textContent || '',
          buttons: [...box.querySelectorAll('#quality-btns .dmg-mode-btn')].map((el) => ({
            level: el.dataset.quality,
            label: el.textContent.trim(),
            sel: el.classList.contains('sel'),
            pressed: el.getAttribute('aria-pressed'),
          })),
        };
      },
      sync: () => syncQualitySetting(),
      stored: () => readQuality(),
    };
  }
  loadingEl.classList.add('done');
  setTimeout(() => loadingEl.remove(), 600);
  show('home');
  document.body.dataset.ready = '1';
  requestAnimationFrame(loop);
}

boot();
