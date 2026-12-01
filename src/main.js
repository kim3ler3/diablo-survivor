// 디아블로 서바이버 — 부트스트랩 · 화면 UI · 입력
import './style.css';
import { HEROES, STAGES, WEAPONS, WEAPON_IDS, PASSIVES, BOSSES, MOBS, WORLD, weaponsFor, allWeaponsFor, heroById, isHeroEnabled, isWeaponEnabled, activeHeroes, heroesWhereEnabled, resolveHeroId, contentModeOf, setContentMode, DEFAULT_HERO_ID, DIFFICULTIES, DEFAULT_DIFFICULTY, difficultyById, MAX_WEAPONS, MAX_PASSIVES } from './data.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { Audio } from './audio.js';
import { iconSvg } from './icons.js';
import * as Account from './account.js';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const canvas = $('#game');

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
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const renderer = new Renderer(canvas);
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

// ---------- 홈: 영웅 선택 ----------
function renderHeroes() {
  // v2.7 — 비활성 직업이 선택된 상태라면 활성 직업으로 안전하게 전환
  if (!isHeroEnabled(selectedHero)) selectedHero = resolveHeroId(selectedHero);
  const list = $('#hero-list');
  const heroes = activeHeroes();
  list.dataset.count = String(heroes.length);
  list.innerHTML = heroes.map(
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
  renderDifficulty();
  renderRecord();
  renderAccount();
}

// ---------- 홈: 난이도 선택 (쉬움 · 보통 · 어려움) ----------
function renderDifficulty() {
  const box = $('#diff-btns');
  if (!box) return;
  box.innerHTML = DIFFICULTIES.map(
    (d) => `
    <button class="diff-btn ${d.id === selectedDifficulty ? 'sel' : ''}" data-diff="${d.id}" style="--c:${d.color}" title="${d.desc}">
      <b>${d.name}</b>
      <small>${d.sub}</small>
    </button>`
  ).join('');
  box.querySelectorAll('.diff-btn').forEach((el) => {
    el.addEventListener('click', () => {
      if (selectedDifficulty === el.dataset.diff) return;
      selectedDifficulty = el.dataset.diff;
      Audio.play('click');
      renderDifficulty();
      renderStages();
    });
  });
}

function renderArsenal() {
  const box = $('#home-arsenal');
  if (!box) return;
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  box.innerHTML =
    `<span class="arsenal-label">${h.name} 초월 진화 — 스킬 Lv.5 + 짝꿍 패시브 Lv.1</span>` +
    weaponsFor(h.id)
      .map((id) => WEAPONS[id])
      .map(
        (w) =>
          `<span class="arsenal-chip" style="--c:${w.evo.color}" title="${w.name} → ${w.evo.name} — ${w.evo.flavor} · 짝 패시브: ${PASSIVES[w.passive].name} Lv.1">${iconSvg(w.icon, w.evo.color, 16)}<b>${w.evo.name}</b></span>`
      )
      .join('');
}

function renderRecord() {
  const el = $('#home-record');
  if (!el) return;
  const s = Account.state();
  if (s.loggedIn) {
    const best = Account.bestOverall();
    el.innerHTML = best
      ? `<b>${escapeHtml(s.id)}</b> 최고 기록 · 진행도 <b>${best.bestPct}%</b> · 처치 ${best.bestKills} · ${best.cleared ? '클리어' : '미클리어'}`
      : `<b>${escapeHtml(s.id)}</b> — 아직 기록이 없다. 첫 생존을 남겨라.`;
    return;
  }
  let rec = null;
  try {
    rec = JSON.parse(localStorage.getItem('diablo-survivor-best') || 'null');
  } catch {}
  el.textContent = rec
    ? `최고 기록 · ${rec.stage} · 레벨 ${rec.level} · 처치 ${rec.kills} · ${rec.time}`
    : '로그인하면 금전 · 강화 · 기록이 계정에 저장된다. 지금은 게스트로 플레이한다.';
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
    <div class="hd-skills">
      ${skills
        .map(
          (w, i) =>
            `<span class="hd-skill${i === 0 ? ' start' : ''}" style="--c:${w.color}" title="${w.name} — ${w.flavor}">${iconSvg(w.icon, w.color, 15)}<b>${w.name}</b>${i === 0 ? '<i>시작</i>' : ''}</span>`
        )
        .join('')}
    </div>
    <div class="hd-bars">
      ${bars
        .map(
          (b) => `<div class="hd-bar"><span>${b.k}</span><i><em style="width:${Math.round(Math.min(1, b.v) * 100)}%"></em></i></div>`
        )
        .join('')}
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
    nameEl.textContent = '게스트 플레이 중 · 로그인하면 금전·강화·기록 저장';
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
    ? '진행도를 파일로 백업하거나 복원할 수 있다. 비밀번호는 파일에 담기지 않는다.'
    : signup
      ? '아이디와 비밀번호를 만들면 영구 금전 · 강화 · 최고 기록이 이 계정에 저장된다.'
      : '로그인하면 영구 금전 · 강화 · 최고 기록이 이 계정에 저장된다.';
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

// ---------- 데이터 내보내기 · 가져오기 ----------
function dataMsg(text, ok = false) {
  const el = $('#data-msg');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('ok', !!text && ok);
}

/** 진행도 JSON을 파일로 내려받는다(비밀번호 정보 없음). */
function doExport() {
  const res = Account.exportAccount();
  if (!res.ok) {
    dataMsg(res.msg || '내보낼 수 없어요.', false);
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
    dataMsg(`내보냈어요 — ${res.filename} (${Math.max(1, Math.round(res.bytes / 1024))}KB · 비밀번호 미포함)`, true);
  } catch (e) {
    dataMsg('파일을 만들지 못했어요. 브라우저 다운로드 권한을 확인해 주세요.', false);
  }
  return res;
}

/** 파일 내용을 검증 → 요약 확인 → 적용. 검증에 실패하면 기존 데이터는 그대로다. */
function applyImportText(text) {
  const v = Account.validateImport(text);
  if (!v.ok) {
    const first = v.errors && v.errors.length ? ` (${v.errors[0].path}: ${v.errors[0].msg})` : '';
    dataMsg((v.msg || '가져올 수 없어요.') + first, false);
    return v;
  }
  const s = v.summary;
  const ask = `가져오면 지금 계정의 진행도를 덮어씁니다.\n\n· 금전 ${fmtGold(s.gold)}\n· 강화 공 ${s.upgrades.atk} / 방 ${s.upgrades.def} / 체 ${s.upgrades.hp}\n· 클리어 전장 ${s.cleared}/3\n· 도전과제 ${s.challengesDone}/20 (수령 대기 ${s.challengesPending})\n· 도감 ${s.codexWeapons + s.codexEvolved + s.codexPassives}/42\n\n계속할까요?`;
  let ok = true;
  try {
    ok = typeof window.confirm === 'function' ? window.confirm(ask) : true;
  } catch (e) {
    ok = false;
  }
  if (!ok) {
    dataMsg('가져오기를 취소했어요.', false);
    return { ok: false, reason: 'cancel', msg: '가져오기를 취소했어요.' };
  }
  const res = Account.importAccount(text);
  dataMsg(res.msg || (res.ok ? '가져왔어요.' : '가져오지 못했어요.'), !!res.ok);
  if (res.ok) {
    renderAccount();
    renderHeroes();
    renderRecord();
  }
  return res;
}

function doImportFile(file) {
  if (!file) return null;
  if (file.size > 2 * 1024 * 1024) {
    dataMsg('파일이 너무 커요(2MB 이하만 가능).', false);
    return null;
  }
  const reader = new FileReader();
  reader.onload = () => applyImportText(String(reader.result || ''));
  reader.onerror = () => dataMsg('파일을 읽지 못했어요.', false);
  reader.readAsText(file);
  return reader;
}

// ---------- 영구 강화소 ----------
function shopEffHtml(key, lv) {
  if (key === 'atk') return `가하는 피해 <b>+${(Account.statBonus(lv) * 100).toFixed(1)}%</b><br/><small>공격 배율 ×${Account.statMul(lv).toFixed(2)}</small>`;
  if (key === 'def') {
    const red = Account.damageReductionPct(lv);
    return `받는 피해 <b>${lv === 0 ? '0%' : '−' + red.toFixed(1) + '%'}</b><br/><small>피해 배율 ×${Account.damageTakenMul(lv).toFixed(3)}</small>`;
  }
  return `최대 체력 <b>+${(Account.statBonus(lv) * 100).toFixed(1)}%</b><br/><small>체력 배율 ×${Account.statMul(lv).toFixed(2)}</small>`;
}

function renderShop() {
  const s = Account.state();
  const list = $('#shop-list');
  if (!list) return;
  $('#shop-gold b').textContent = fmtGold(s.gold);
  $('#shop-sub').innerHTML =
    `1강 효과는 초반 <b>+1%</b>에서 점점 줄어 <b>100강 +60%</b> · 비용은 <b>${Account.upgradeCost(0)}→${Account.upgradeCost(Account.MAX_UPGRADE - 1)}금전</b> · 항목별 <b>100강</b> · 합계 <b>${fmtGold(s.upgradeGrandTotal)}금전</b>`;
  list.innerHTML = Account.STAT_ORDER.map((key) => {
    const st = Account.STATS[key];
    const lv = s.upgrades[key] || 0;
    const maxed = lv >= Account.MAX_UPGRADE;
    const cost1 = Account.upgradeCost(lv);
    const cost10 = Account.upgradeCostTotal(lv, 10);
    const can1 = s.gold >= cost1 && !maxed;
    const can10 = s.gold >= cost10 && lv <= Account.MAX_UPGRADE - 10;
    const gain = Account.stepGain(lv) * 100;
    return `
      <div class="shop-row ${maxed ? 'maxed' : ''}" data-stat="${key}" style="--c:${st.color}">
        <div class="shop-row-head">
          <span class="shop-ico">${st.short}</span>
          <span class="shop-name">${st.name}</span>
          <span class="shop-lv">Lv.${lv}<small> / ${Account.MAX_UPGRADE}</small></span>
          <span class="shop-eff">${shopEffHtml(key, lv)}</span>
        </div>
        <div class="shop-track"><div class="shop-fill" style="width:${lv}%"></div></div>
        <div class="shop-actions">
          <span class="shop-cost">${maxed ? 'MAX' : `다음 1강 <b>${gain.toFixed(2)}%</b> · <b>${cost1}</b>금전`}</span>
          <button class="shop-buy" data-stat="${key}" data-n="1" ${can1 ? '' : 'disabled'}>+1강 <small>${cost1}</small></button>
          <button class="shop-buy" data-stat="${key}" data-n="10" ${can10 ? '' : 'disabled'}>+10강 <small>${cost10}</small></button>
        </div>
      </div>`;
  }).join('');
  list.querySelectorAll('.shop-buy').forEach((btn) => {
    btn.addEventListener('click', () => buyFromShop(btn.dataset.stat, Number(btn.dataset.n)));
  });
}

function buyFromShop(stat, n = 1) {
  // 한 번의 클릭 = 한 번의 구매. 같은 클릭이 두 번 접수되는 경우는 계정 쪽 재진입 가드가 막는다
  // (연속 클릭은 사용자의 의도된 구매이므로 시간으로 막지 않는다 — v22 검증이 100회 연속 구매를 한다).
  const res = Account.buyUpgrade(stat, n);
  if (res.ok) Audio.play('chest');
  else Audio.play('hurt');
  if (res.ok) renderShop();
  const sub = $('#shop-sub');
  if (sub) sub.innerHTML = res.ok ? `<b style="color:#8dffa8">${res.msg}</b>` : `<b style="color:#ff8f7c">${res.msg}</b>`;
  renderAccount();
  clearTimeout(buyFromShop._t);
  buyFromShop._t = setTimeout(() => {
    if (!$('#modal-shop').classList.contains('hidden')) renderShop();
  }, 1600);
  return res;
}

function openShop() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('영구 강화는 로그인한 계정에만 저장된다. 먼저 로그인해 주세요.', false);
    return false;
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
  list.innerHTML = rows
    .map((c) => {
      const cls = c.claimed ? 'done claimed' : c.done ? 'done' : 'locked';
      const right = c.claimed
        ? '<span class="ch-state">수령 완료</span>'
        : c.done
          ? `<button class="ch-claim" data-ch="${c.id}">+${c.gold} 받기</button>`
          : `<span class="ch-reward">+${c.gold}</span>`;
      // 진행도 — 목표가 1보다 큰 항목만 "347 / 500" 처럼 보여 준다
      const pg = c.progress || { cur: 0, goal: 1 };
      const progTxt = pg.goal > 1 && !c.done ? `<em class="ch-prog">${fmtGold(pg.cur)} / ${fmtGold(pg.goal)}</em>` : '';
      return `<div class="ch-row ${cls}" data-ch="${c.id}">
        <span class="ch-mark">${c.claimed ? '✓' : c.done ? '!' : '·'}</span>
        <span class="ch-body"><b>${escapeHtml(c.name)}${progTxt}</b><small>${escapeHtml(c.desc)}</small></span>
        ${right}
      </div>`;
    })
    .join('');
  list.querySelectorAll('.ch-claim').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = Account.claimChallenge(btn.dataset.ch);
      Audio.play(res.ok ? 'chest' : 'hurt');
      renderChallenges();
      renderAccount();
      if (res.ok) $('#ch-sub').innerHTML = `<b style="color:#8dffa8">${escapeHtml(res.msg)}</b>`;
    });
  });
}

function openChallenges() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('도전과제는 로그인한 계정에 쌓인다. 먼저 로그인해 주세요.', false);
    return false;
  }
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
  if (res.ok) $('#ch-sub').innerHTML = `<b style="color:#8dffa8">${escapeHtml(res.msg)}</b>`;
  return res;
}

// ---------- 무기 도감 ----------
let codexTab = 'weapons';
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
  });
  const items = view[codexTab] || [];
  list.innerHTML = items
    .map((it) => {
      const locked = !it.seen;
      const state = it.kind === 'evolution'
        ? it.done
          ? '<i class="cx-state on">초월 달성</i>'
          : '<i class="cx-state">미달성</i>'
        : it.kind === 'passive'
          ? `<i class="cx-state ${it.seen ? 'on' : ''}">${it.seen ? 'Lv.' + it.lv : '미발견'}</i>`
          : `<i class="cx-state ${it.seen ? 'on' : ''}">${it.seen ? (it.evolved ? '초월 완료' : 'Lv.' + it.maxLv) : '미발견'}</i>`;
      return `<div class="cx-row ${locked ? 'locked' : ''}" style="--c:${it.color}">
        <span class="cx-ico">${locked ? iconSvg('lock', '#6a5a4a', 18) : iconSvg(it.icon, it.color, 18)}</span>
        <span class="cx-body">
          <b>${escapeHtml(it.name)}</b>
          <small>${escapeHtml(it.style || (it.kind === 'evolution' ? it.baseName + '의 초월' : '아직 만나지 못했다'))}</small>
          <em>${escapeHtml(it.role || '')}${it.condition ? ' · 초월 조건: ' + escapeHtml(it.kind === 'weapon' ? it.condition : it.condition) : ''}</em>
        </span>
        ${state}
      </div>`;
    })
    .join('');
}

function openCodex() {
  if (!Account.isLoggedIn()) {
    openAccount('login');
    acctMsg('무기 도감은 로그인한 계정에 기록된다. 먼저 로그인해 주세요.', false);
    return false;
  }
  renderCodex();
  $('#modal-codex').classList.remove('hidden');
  Audio.play('click');
  return true;
}

function closeCodex() {
  hideModal('#modal-codex');
}

// ---------- 스테이지 선택 ----------
function renderStages() {
  const h = heroById(selectedHero) || heroById(DEFAULT_HERO_ID);
  const d = difficultyById(selectedDifficulty);
  $('#stage-hero-line').innerHTML = `<b style="color:${h.aura}">${h.name}</b> · ${h.title} — 전장을 고르면 3분간의 지옥이 시작된다 · 난이도 <b style="color:${d.color}">${d.name}</b>`;
  $('#stage-list').innerHTML = STAGES.map(
    (s) => {
      const rec = Account.isLoggedIn() ? Account.recordFor(s.id, selectedDifficulty) : null;
      const recLine = rec
        ? `<div class="stage-rec ${rec.cleared ? 'cleared' : ''}">${rec.cleared ? '클리어' : '미클리어'} · 최고 진행도 <b>${rec.bestPct}%</b> · 도전 ${rec.runs}회</div>`
        : `<div class="stage-rec">${Account.isLoggedIn() ? '이 난이도 기록 없음' : '로그인하면 기록이 저장된다'}</div>`;
      return `
    <button class="stage-card" data-stage="${s.id}">
      <div class="stage-art stage-art-${s.floor}">
        <img class="stage-art-img" src="${asset(s.art)}" alt="" draggable="false" />
        <span class="stage-time">${Math.round(s.duration / 60)}분</span>
      </div>
      <div class="stage-body">
        <div class="stage-name">${s.name}<span>${s.sub}</span></div>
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
        ${recLine}
      </div>
    </button>`;
    }
  ).join('');
  $('#stage-list').querySelectorAll('.stage-card').forEach((el) => {
    el.addEventListener('click', () => startGame(el.dataset.stage));
  });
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
function startGame(stageId) {
  Audio.init();
  Audio.resume();
  // 계정 영구 강화(공·방·체)를 이번 판 스탯에 반영한다
  game.setPermanent(Account.upgrades());
  selectedHero = resolveHeroId(selectedHero);
  game.start(selectedHero, stageId, selectedDifficulty);
  game.phase = 'playing';
  runSerial++;
  // PHASE F — 이 판을 시작한 계정을 기억한다(다른 탭에서 계정을 바꿔도 보상이 엉뚱한 계정에 가지 않게).
  runAccountId = Account.state().id || null;
  lastPhase = 'playing';
  hideModal('#modal-levelup');
  hideModal('#modal-over');
  hideModal('#modal-pause');
  show('game');
  hudSign = '';
  slotSig = '';
  $('#hud-stage-name').textContent = game.stage.name;
  syncDifficultyBadge();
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
    wItems.push({ html: iconSvg(def.icon, color, 22), lv: w.evo ? '★' : w.lv, color, title: `${name} Lv.${w.lv}`, evo: w.evo, group: 'weapon' });
  }
  const pItems = [];
  for (const [id, lv] of Object.entries(game.passives)) {
    const def = PASSIVES[id];
    if (!def) continue;
    pItems.push({ html: iconSvg(def.icon, def.color, 20), lv, color: def.color, title: `${def.name} Lv.${lv}`, passive: true, group: 'passive' });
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
  $('#hud-speed-chip').textContent = fmtSpeed(game.speed);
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
        txt = `⚠ ${b.cur.name} 준비`;
        cls = 'tell';
      } else if (b.ai === 'active' && b.cur) {
        txt = b.cur.name;
        cls = 'tell';
      } else if (b.ai === 'recover') {
        txt = '빈틈 — 지금 공격하라';
        cls = 'recover';
      }
      if (actEl.textContent !== txt) actEl.textContent = txt;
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

// ---------- 정산 (보상 내역 구조화 · 한 판 1회 · runId 중복 차단) ----------
function settleRun(info) {
  if (info.pct === undefined || info.pct === null) info.pct = game.runProgress(info.victory);
  if (settledSerial === runSerial) {
    info.reward = info.reward || { ok: false, reason: 'already', pct: info.pct, gold: 0, lines: [] };
    return info.reward;
  }
  settledSerial = runSerial;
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
  renderAccount();
  return res;
}

// ---------- 결과 화면 ----------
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
  const wl = info.weapons
    .map((w) => {
      const d = WEAPONS[w.id];
      return `<span class="ov-w" style="--c:${w.evo ? d.evo.color : d.color}">${iconSvg(d.icon, w.evo ? d.evo.color : d.color, 16)}<b>${w.evo ? d.evo.name : d.name}</b><i>${w.evo ? '★' : 'Lv.' + w.lv}</i></span>`;
    })
    .join('');
  $('#over-stats').innerHTML = `
    <div class="ov-grid">
      <div><span>진행도</span><b>${info.pct}%</b></div>
      <div><span>생존 시간</span><b>${fmtTime(info.time)}</b></div>
      <div><span>레벨</span><b>${info.level}</b></div>
      <div><span>처치</span><b>${info.kills}</b></div>
      <div><span>금화</span><b>${info.gold}</b></div>
      <div><span>영웅</span><b>${info.hero.name}</b></div>
    </div>
    <div class="ov-weapons">${wl}</div>`;
  // 영구 금전 정산 표시 — 보상 내역(기본/보스/난이도/전장/최초 클리어) + 도전과제
  const rewardEl = $('#over-reward');
  const r = info.reward || { ok: false, reason: 'login', pct: info.pct, gold: 0, lines: [] };
  if (r.ok) {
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
      `<div class="rw-head"><b>+${fmtGold(r.gold)} 금전</b><span>보유 ${fmtGold(r.totalGold)}금전</span></div>` +
      `<ul class="rw-lines">${rows}${chRows}</ul>` +
      (chRows ? '<p class="rw-note">도전과제 보상은 홈의 <b>도전과제</b>에서 수령한다.</p>' : '') +
      (badges.length ? `<p class="rw-badges">${badges.map((b) => `<i>${escapeHtml(b)}</i>`).join('')}</p>` : '');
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
    rewardEl.innerHTML = `<b>로그인하면 이 보상을 받는다</b><span>이번 판 진행도 ${r.pct}% · 보상 내역은 로그인한 계정에만 남는다</span>`;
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
function doPause() {
  if (game.phase !== 'playing' && game.phase !== 'levelup') return;
  if (game.phase === 'levelup') return;
  game.startPause();
  const p = game.player;
  const pct = game.runProgress(false);
  $('#pause-stats').innerHTML = `
    <div><span>레벨</span><b>${p.level}</b></div>
    <div><span>생존</span><b>${fmtTime(game.time)}</b></div>
    <div><span>처치</span><b>${game.kills}</b></div>
    <div><span>금화</span><b>${game.gold}</b></div>
    <div class="wide"><span>진행도</span><b>${pct}% · 나가면 +${pct}금전</b></div>`;
  $('#modal-pause').classList.remove('hidden');
  syncDmgMode();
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
document.querySelectorAll('#dmg-mode-btns .dmg-mode-btn').forEach((el) => {
  el.addEventListener('click', () => setDamageMode(el.dataset.mode));
});
$('#btn-quit').addEventListener('click', () => {
  hideModal('#modal-pause');
  // 중도 나가기도 그때까지의 진행도만큼 정산한다 (결과 창으로 확인)
  if (!game.quitRun()) toHome();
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
$('#btn-shop').addEventListener('click', openShop);
$('#btn-shop-close').addEventListener('click', closeShop);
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
      settleRun(info);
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
  game.setDamageMode(loadDmgMode());
  syncDmgMode();
  Account.init();
  Account.subscribe(() => renderAccount());
  Account.subscribeHealth(() => renderStorageNotice());
  Account.attachStorageSync(); // 다른 탭의 저장을 따라간다(PHASE F)
  fit();
  renderHeroes();
  renderAccount();
  syncMuteBtn();
  Audio.onMuteChange(syncMuteBtn);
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
    keys,
    audio: Audio,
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
        return selectedDifficulty;
      },
      difficulty: () => selectedDifficulty,
    },
    difficulties: DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, hp: d.hpMul, dmg: d.dmgMul, spawn: d.spawnMul, speed: d.speedMul, gold: d.goldMul })),
    assets: total,
    walkSheets: renderer.walkSheets,
    walkFrames: 4,
    state: () => game.getSnapshot(),
    accountState: () => Account.state(),
    version: '2.11.0',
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
  }
  loadingEl.classList.add('done');
  setTimeout(() => loadingEl.remove(), 600);
  show('home');
  document.body.dataset.ready = '1';
  requestAnimationFrame(loop);
}

boot();
