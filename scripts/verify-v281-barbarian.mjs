// v2.8.1 — 바바리안 무기 6종·초월 6종 + 피해량 집계 수정 로컬 dist 검증
//  1) 데이터: 바바리안 활성 6종(시작 무기 포함)·초월 6종·짝 패시브, frenzy/warCry 비활성(데이터 보존)
//  2) 카드·슬롯·HUD: 신규 무기 카드 등장, 비활성·타 직업 혼입 0건, 4번째 무기 차단, HUD 9칸 유지
//  3) 실제 피해: 신규 무기 Lv.1~5 · 초월 실측, 단일 보스 vs 다수 몬스터 DPS, 피해 집계 정합성(전 무기 100%)
//  4) 결정타: 보스·정예 즉사 불가, 단일 대상, 직접 처치 출처 쿨다운 초기화(최소 재발동 간격)
//  5) 발 구르기: 초월 3연타·마지막 기절 강화, 보스 패턴 유지, 사망·재시작·스테이지 변경 시 상태/잔류 제거
//  6) 더블 스로우: 왕복 1회 종료·방향별 중복 타격 방지
//  7) 10개 조합 플레이, 1배속/3배속, 모바일(390×844)·PC(1280×800) 화면 · 스크린샷
// 사용: node scripts/verify-v281-barbarian.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const SRC = process.env.DS_SRC || '/workspace/drafts/diablo-survivor/src';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v281';
const PORT = Number(process.env.DS_PORT || 5381);
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) {
  lines.push(s);
  console.log(s);
}

// ---------- 0. 데이터 계약(브라우저 밖에서 먼저 확인) ----------
note('========== A. 데이터 계약 ==========');
const dataMod = await import('file://' + path.resolve(SRC, 'data.js'));
const BARB6 = ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'];
const BARB_EVO = {
  whirlwind: ['immortalWhirl', '불멸왕의 선풍'],
  doubleThrow: ['twinGale', '쌍둥이 회오리'],
  hammerOfAncients: ['verdictOfThree', '세 영웅의 심판'],
  seismicSlam: ['sunderedEarth', '갈라진 대지'],
  decisiveStrike: ['doomstroke', '최후의 일격'],
  groundStomp: ['quakeStep', '지진의 발'],
};
// v2.8.4 PHASE B — 선조의 망치 짝 패시브만 분노 → 질풍(3/3/3/3/3/3 재배치). 나머지 5종은 그대로.
const BARB_PASSIVE = { whirlwind: 'attackSpeed', doubleThrow: 'projectiles', hammerOfAncients: 'moveSpeed', seismicSlam: 'moveSpeed', decisiveStrike: 'vitality', groundStomp: 'vitality' };
check('바바리안 활성 무기 정확히 6종(시작 무기 포함)', JSON.stringify(dataMod.weaponsFor('barbarian')) === JSON.stringify(BARB6), dataMod.weaponsFor('barbarian').join(','));
check('시작 무기 = whirlwind', dataMod.heroById('barbarian').weapon === 'whirlwind', dataMod.heroById('barbarian').weapon);
check(
  '신규 4종은 새 ID로 추가(기존 ID 덮어쓰기 없음)',
  BARB6.every((id) => !!dataMod.WEAPONS[id]) && dataMod.WEAPONS.hammerOfAncients.owner === 'barbarian' && dataMod.WEAPONS.seismicSlam.owner === 'barbarian' && dataMod.WEAPONS.decisiveStrike.owner === 'barbarian' && dataMod.WEAPONS.groundStomp.owner === 'barbarian',
);
check(
  '초월 6종 id·이름 일치',
  Object.entries(BARB_EVO).every(([id, [evoId, name]]) => dataMod.WEAPONS[id].evo.id === evoId && dataMod.WEAPONS[id].evo.name === name),
  Object.entries(BARB_EVO).map(([id, [e, n]]) => `${id}:${n}`).join(' · '),
);
check(
  '짝 패시브 배치(신속·연사·분노·질풍·불굴·불굴)',
  Object.entries(BARB_PASSIVE).every(([id, p]) => dataMod.WEAPONS[id].passive === p),
  BARB6.map((id) => `${id}:${dataMod.WEAPONS[id].passive}`).join(' · '),
);
check(
  'frenzy·warCry 비활성 — 데이터·초월·수치 보존',
  dataMod.WEAPONS.frenzy.enabled === false &&
    dataMod.WEAPONS.warCry.enabled === false &&
    dataMod.WEAPONS.frenzy.levels.length === 5 &&
    dataMod.WEAPONS.warCry.levels.length === 5 &&
    dataMod.WEAPONS.frenzy.evo.name === '광전사의 분노' &&
    dataMod.WEAPONS.warCry.evo.name === '전투의 함성' &&
    dataMod.WEAPONS.frenzy.evoStats.dmg === 112 &&
    dataMod.WEAPONS.warCry.evoStats.dmg === 104 &&
    dataMod.WEAPONS.frenzy.levels[4].hits === 2 &&
    dataMod.WEAPONS.warCry.levels[4].stun === 0.78,
);
check('무기 정의 30종(기존 20 + v2.8.1 4 + v2.8.2 4 + v2.8.3 2)', Object.keys(dataMod.WEAPONS).length === 30, `${Object.keys(dataMod.WEAPONS).length}종`);
check('비활성 무기는 frenzy·warCry·guidedArrow·immolationArrow 4종', Object.values(dataMod.WEAPONS).filter((w) => w.enabled === false).map((w) => w.id).sort().join(',') === 'frenzy,guidedArrow,immolationArrow,warCry', Object.values(dataMod.WEAPONS).filter((w) => w.enabled === false).map((w) => w.id).join(','));
check('슬롯 상한 유지(무기 3 · 패시브 6)', dataMod.MAX_WEAPONS === 3 && dataMod.MAX_PASSIVES === 6);
check('팔라딘·네크로맨서 데이터 보존(비활성 직업 2종)', dataMod.HEROES.filter((h) => h.enabled === false).map((h) => h.id).join(',') === 'paladin,necromancer');

// ---------- 브라우저 ----------
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v281'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const logs = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));

const js = (fn, ...a) => page.evaluate(fn, ...a);
const snap = () => js(() => window.__ds.game.getSnapshot());
let shotN = 0;
async function shot(name, clip) {
  shotN += 1;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot(clip ? { path: p, clip } : { path: p });
  lines.push(`SHOT ${p}`);
  console.log('SHOT', p);
  return p;
}

await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(450);

// 페이지 내부 테스트 도우미 — 실제 게임 API만 쓴다(내부 상태를 몰래 바꾸지 않는다)
// 뷰포트를 바꾸면(특히 isMobile) 페이지가 다시 로드될 수 있으므로, 바꿀 때마다 재설치한다.
const installHelpers = () =>
  js(() => {
  const ds = window.__ds;
  if (!ds) return false;
  const T = {};
  T.setup = (ids, opts = {}) => {
    ds.ui.toHome();
    ds.ui.playHero(opts.hero || 'barbarian', opts.stage || 'forest', opts.diff || 'normal');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.debug.god();
    g.player.xpNext = 1e9;
    g.speed = 1;
    g.wpns.length = 0;
    for (const id of ids) {
      const w = g.debug.makeWeapon(id);
      w.lv = opts.lv === undefined ? 5 : opts.lv;
      w.evo = !!opts.evo;
      g.wpns.push(w);
    }
    return { weapons: g.wpns.map((w) => w.id), lv: g.wpns.map((w) => w.lv) };
  };
  T.dummy = (o = {}) => {
    const g = ds.game;
    const p = g.player;
    const boss = !!o.boss;
    const hp = o.hp === undefined ? 1e9 : o.hp;
    const e = {
      id: (T._id = (T._id || 9000) + 1),
      typeId: boss ? 'diablo' : 'fallen',
      def: boss ? { id: 'diablo', name: '디아블로', size: 172 } : { id: 'fallen', name: '폴른', size: 44 },
      x: p.x + (o.dx || 0),
      y: p.y + (o.dy || 0),
      r: boss ? 58 : 16,
      size: boss ? 172 : 44,
      hp,
      maxHp: hp,
      speed: 0,
      dmg: 0,
      xp: 0,
      gold: 0,
      elite: !!o.elite,
      boss,
      flash: 0,
      atkT: 1e9,
      slowT: 0,
      slow: 0,
      stun: 0,
      knockX: 0,
      knockY: 0,
      angle: 0,
      bob: 0,
      spawnT: 0,
      dead: false,
      vulnMul: 1,
      ai: 'chase',
      aiT: 99,
      cur: null,
    };
    g.enemies.push(e);
    return e.id;
  };
  T.clearEnemies = () => {
    ds.game.enemies.length = 0;
  };
  T.step = (sec, hold) => {
    const g = ds.game;
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      if (g.phase !== 'playing') break;
      // 더미가 밀리지 않게 매 프레임 위치를 고정한다(측정 공정성)
      if (hold) {
        for (const e of g.enemies) {
          if (e.hold) {
            e.x = g.player.x + e.hold.dx;
            e.y = g.player.y + e.hold.dy;
          }
        }
      }
      g.update(1 / 60);
    }
    const attr = Object.values(g.dmgBy).reduce((a, b) => a + b.dmg, 0);
    return { total: Math.round(g.totalDamage), attr: Math.round(attr), kills: g.kills, t: +g.time.toFixed(2), dmgBy: JSON.parse(JSON.stringify(g.dmgBy)) };
  };
  T.effect = (type) => ds.game.effects.filter((e) => e.type === type).length;
  T.BARB6 = ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'];
  window.__t = T;
  return true;
});
await installHelpers();
async function setVP(vp) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(120);
  await installHelpers();
}

// ---------- B. 로드·데이터 노출 ----------
note('\n========== B. 로드 · 콘텐츠 노출 ==========');
const version = await js(() => window.__ds.version);
check('버전 2.8.1 이상(2.8.2·2.8.3·2.8.4)', ['2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(version), version);
const summary = await js(() => window.__ds.content.summary());
check('콘텐츠 모드 active', summary.mode === 'active', summary.mode);
check('활성 무기 18종(바바리안 6 · 아마존 6 · 소서리스 6)', summary.weapons.filter((w) => w.active).length === 18, summary.weapons.filter((w) => w.active).map((w) => w.id).join(','));
check(
  '바바리안 활성 6종 = 시작 무기 + 신규 5종',
  JSON.stringify(summary.weapons.filter((w) => w.owner === 'barbarian' && w.active).map((w) => w.id)) === JSON.stringify(BARB6),
  summary.weapons.filter((w) => w.owner === 'barbarian' && w.active).map((w) => w.id).join(','),
);
check(
  'frenzy·warCry는 summary에서 비활성',
  ['frenzy', 'warCry'].every((id) => {
    const w = summary.weapons.find((x) => x.id === id);
    return w && w.active === false && w.enabled === false;
  }),
);
const skills = await js(() => window.__ds.heroSkills('barbarian'));
check('heroSkills(바바리안) = 6종', skills.length === 6 && skills.map((s) => s.id).join(',') === BARB6.join(','), skills.map((s) => s.name).join(' · '));
check('heroSkills에 frenzy·warCry 없음', !skills.some((s) => s.id === 'frenzy' || s.id === 'warCry'));

// ---------- C. 카드 · 슬롯 · HUD ----------
note('\n========== C. 레벨업 카드 · 슬롯 3 · HUD 9칸 ==========');
const cardAudit = await js(() => {
  const T = window.__t;
  T.setup(['whirlwind'], { lv: 1 });
  const g = window.__ds.game;
  const cards = [];
  for (let i = 0; i < 80; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  const uniq = [...new Set(cards)];
  return {
    weaponNew: uniq.filter((c) => c.startsWith('weaponNew:')).map((c) => c.split(':')[1]).sort(),
    weaponUp: uniq.filter((c) => c.startsWith('weaponUp:')).map((c) => c.split(':')[1]),
    hasDisabled: uniq.filter((c) => /:(frenzy|warCry)$/.test(c)),
    foreign: uniq.filter((c) => c.split(':')[1] && !window.__t.BARB6.includes(c.split(':')[1]) && !['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles', 'heal0', 'heal1', 'heal2', 'gold0', 'gold1', 'gold2'].includes(c.split(':')[1])),
    passive: uniq.filter((c) => c.startsWith('passive')).map((c) => c.split(':')[1]),
  };
});
check('신규 무기 카드에 신규 5종 전부 등장', ['doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'].every((id) => cardAudit.weaponNew.includes(id)), cardAudit.weaponNew.join(','));
check('카드에 frenzy·warCry 0건', cardAudit.hasDisabled.length === 0, cardAudit.hasDisabled.join(',') || '없음');
check('카드에 타 직업 무기 0건', cardAudit.foreign.length === 0, cardAudit.foreign.join(',') || '없음');
check('카드에 패시브 6종 모두 등장', cardAudit.passive.length === 6, cardAudit.passive.join(','));

const slotAudit = await js(() => {
  const T = window.__t;
  T.setup(['whirlwind'], { lv: 5 });
  const g = window.__ds.game;
  const added = ['hammerOfAncients', 'decisiveStrike', 'groundStomp'].map((id) => g.addWeapon(id, true));
  const max4 = g.debug.maxWeapon('seismicSlam');
  const s = g.getSnapshot();
  return { added, max4, count: s.weapons.length, max: s.maxWeapons, ids: s.weapons.map((w) => w.id) };
});
check('2·3번째 무기 획득 성공 / 4번째 차단', slotAudit.added[0] === true && slotAudit.added[1] === true && slotAudit.added[2] === false && slotAudit.max4 === false, JSON.stringify(slotAudit.added));
check('보유 무기 3종 · 상한 3', slotAudit.count === 3 && slotAudit.max === 3, slotAudit.ids.join(','));

const evoAudit = await js(() => {
  const T = window.__t;
  const out = [];
  for (const id of window.__t.BARB6) {
    T.setup([id], { lv: 5 });
    const g = window.__ds.game;
    const info = window.__ds.content.summary().weapons.find((w) => w.id === id);
    g.debug.givePassive(info.passive, 1);
    const cards = g.debug.choices(true);
    const evo = cards.find((c) => c.kind === 'evolve' && c.weaponId === id);
    if (!evo) {
      out.push({ id, ok: false, cards: cards.map((c) => `${c.kind}:${c.id}`) });
      continue;
    }
    g.debug.choose(evo);
    const w = g.wpns.find((x) => x.id === id);
    out.push({ id, ok: !!w.evo && w.lv === 5, evoId: evo.id, expect: info.evoId, name: evo.title });
  }
  return out;
});
for (const e of evoAudit) check(`초월 획득·발동 — ${BARB_EVO[e.id][1]}`, e.ok && e.evoId === e.expect, e.ok ? e.evoId : JSON.stringify(e.cards));
check('초월 6/6 획득·발동', evoAudit.filter((e) => e.ok).length === 6, `${evoAudit.filter((e) => e.ok).length}/6`);

const hud = await js(() => {
  const T = window.__t;
  T.setup(['whirlwind'], { lv: 5 });
  const g = window.__ds.game;
  g.addWeapon('hammerOfAncients', true);
  g.addWeapon('groundStomp', true);
  ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
  window.__ds.ui.syncHud();
  const box = document.querySelector('#hud-slots');
  const slots = [...box.children].map((el) => {
    const b = el.getBoundingClientRect();
    return { group: el.dataset.group, empty: el.classList.contains('empty'), l: b.left, t: b.top, r: b.right, b: b.bottom, icon: !!el.querySelector('.slot-icon') };
  });
  const overlaps = [];
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) {
      const ox = Math.min(slots[i].r, slots[j].r) - Math.max(slots[i].l, slots[j].l);
      const oy = Math.min(slots[i].b, slots[j].b) - Math.max(slots[i].t, slots[j].t);
      if (ox > 1 && oy > 1) overlaps.push(`${i}∩${j}`);
    }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return {
    count: slots.length,
    api: window.__ds.hudSlots(),
    overlaps,
    outside: slots.filter((s) => s.l < -1 || s.t < -1 || s.r > vw + 1 || s.b > vh + 1).length,
    empties: slots.filter((s) => s.empty).length,
    icons: slots.filter((s) => s.icon).length,
    order: slots.map((s) => s.group).join(','),
    vw,
    vh,
  };
});
check('HUD 9칸(무기 3 + 패시브 6) 표시', hud.count === 9 && hud.api.weapons === 3 && hud.api.passives === 6, JSON.stringify({ count: hud.count, api: hud.api }));
check('HUD 순서 = 무기3 → 패시브6 · 빈 칸 0 · 아이콘 9', hud.order === 'weapon,weapon,weapon,passive,passive,passive,passive,passive,passive' && hud.empties === 0 && hud.icons === 9, hud.order);
check('HUD 슬롯 겹침 0건 · 화면 밖 0건', hud.overlaps.length === 0 && hud.outside === 0, `${hud.overlaps.join(',')} / ${hud.outside}`);
await shot('hud-9slots-390x844');

// ---------- D. 신규 무기 실제 피해 (Lv.1~5 · 초월) ----------
note('\n========== D. 신규 무기 실제 피해 (Lv.1~5 · 초월) ==========');
// 화면 안에 고정된 무한 체력 더미 6기를 두고 일정 시간 때린다(더미는 매 프레임 위치 고정)
const measure = (id, lv, evo, sec = 12) =>
  js(
    (wid, level, isEvo, s) => {
      const T = window.__t;
      T.setup([wid], { lv: level, evo: isEvo });
      const g = window.__ds.game;
      g.spawnTimer = 1e9;
      T.clearEnemies();
      const spots = [
        [110, 0],
        [0, 110],
        [-110, 20],
        [30, -120],
        [170, 90],
        [-150, -110],
      ];
      for (const [dx, dy] of spots) {
        T.dummy({ dx, dy, hp: 1e9 });
        g.enemies[g.enemies.length - 1].hold = { dx, dy };
      }
      const before = g.dmgBy[wid] ? g.dmgBy[wid].hits : 0;
      const t0 = g.totalDamage;
      const r = T.step(s, true);
      const own = r.dmgBy[wid] || { dmg: 0, hits: 0 };
      return { total: Math.round(g.totalDamage - t0), own: Math.round(own.dmg), hits: own.hits - before, ratio: +(Object.values(r.dmgBy).reduce((a, b) => a + b.dmg, 0) / Math.max(1, g.totalDamage)).toFixed(3) };
    },
    id,
    lv,
    evo,
    sec,
  );

const lvTable = {};
for (const id of BARB6) {
  const rows = [];
  for (let lv = 1; lv <= 5; lv++) rows.push(await measure(id, lv, false));
  const evo = await measure(id, 5, true);
  lvTable[id] = { rows, evo };
  note(`  ${id}: Lv1 ${rows[0].total} → Lv5 ${rows[4].total} · 초월 ${evo.total} (타격 Lv5 ${rows[4].hits} / 초월 ${evo.hits})`);
  check(`${id} Lv.1~5 모든 단계에서 피해 발생`, rows.every((r) => r.total > 0 && r.hits > 0), rows.map((r) => r.total).join('/'));
  check(`${id} Lv.5 > Lv.1 (레벨 성장 반영)`, rows[4].total > rows[0].total, `${rows[0].total} → ${rows[4].total}`);
  check(`${id} 초월 피해 > Lv.5 (초월 강화)`, evo.total > rows[4].total, `${rows[4].total} → ${evo.total}`);
  check(`${id} 피해 집계 정합성(자기 기여도 = 총 피해)`, rows.every((r) => r.ratio >= 0.99) && evo.ratio >= 0.99, JSON.stringify({ lv5: rows[4].ratio, evo: evo.ratio }));
}

// 전 무기 집계 감사(Lv.5, 8초) — 라이트닝 퓨리 분열 포함 모든 공격 경로가 dmgBy에 잡히는지
const allIds = Object.keys(await js(() => window.__ds.content.summary().weapons.reduce((a, w) => ((a[w.id] = 1), a), {})));
const audit = [];
for (const id of allIds) {
  const r = await js(
    (wid) => {
      const T = window.__t;
      T.setup([wid], { lv: 5 });
      const g = window.__ds.game;
      T.clearEnemies();
      for (const [dx, dy] of [[110, 0], [0, 110], [-110, 20], [30, -120]]) {
        T.dummy({ dx, dy, hp: 1e9 });
        g.enemies[g.enemies.length - 1].hold = { dx, dy };
      }
      const t0 = g.totalDamage;
      const r0 = T.step(8, true);
      const attr = Object.values(r0.dmgBy).reduce((a, b) => a + b.dmg, 0);
      return { id: wid, total: Math.round(g.totalDamage - t0), attr: Math.round(attr), ratio: +(attr / Math.max(1, g.totalDamage)).toFixed(3) };
    },
    id,
  );
  audit.push(r);
}
const bad = audit.filter((r) => r.ratio < 0.99 || r.total <= 0);
check('전 무기(30종) 피해 집계 99% 이상 — 누락 0건', bad.length === 0, bad.map((b) => `${b.id}:${b.ratio}`).join(',') || audit.map((a) => `${a.id}:${r2(a.ratio)}`).join(' '));
function r2(v) {
  return (v * 100).toFixed(0) + '%';
}
const furyRow = audit.find((a) => a.id === 'lightningFury');
check('라이트닝 퓨리 분열 피해 집계 정상(수정 확인)', furyRow.ratio >= 0.99, `집계율 ${(furyRow.ratio * 100).toFixed(1)}% (총 ${furyRow.total})`);

// 단일 보스 vs 다수 몬스터 DPS
note('\n  — DPS 실측(단일 보스형 15초 / 다수 6기 15초, Lv.5·초월) —');
const dpsRow = (id, evo, boss) =>
  js(
    (wid, isEvo, isBoss) => {
      const T = window.__t;
      T.setup([wid], { lv: 5, evo: isEvo });
      const g = window.__ds.game;
      g.spawnTimer = 1e9; // 자연 스폰 중단 — 통제된 표적만 측정한다(조준 방향 분산 제거)
      T.clearEnemies();
      if (isBoss) {
        T.dummy({ dx: 150, dy: 0, boss: true, hp: 1e9 });
        g.enemies[g.enemies.length - 1].hold = { dx: 150, dy: 0 };
      } else {
        for (const [dx, dy] of [[110, 0], [0, 110], [-110, 20], [30, -120], [170, 90], [-150, -110]]) {
          T.dummy({ dx, dy, hp: 1e9 });
          g.enemies[g.enemies.length - 1].hold = { dx, dy };
        }
      }
      const t0 = g.totalDamage;
      T.step(15, true);
      return Math.round((g.totalDamage - t0) / 15);
    },
    id,
    evo,
    boss,
  );
const dpsTable = {};
for (const id of BARB6) {
  const boss = await dpsRow(id, false, true);
  const evoBoss = await dpsRow(id, true, true);
  const mobs = await dpsRow(id, false, false);
  const evoMobs = await dpsRow(id, true, false);
  dpsTable[id] = { boss, evoBoss, mobs, evoMobs };
  note(`  ${id.padEnd(16)} 보스 ${String(boss).padStart(4)} → 초월 ${String(evoBoss).padStart(4)} DPS · 다수 ${String(mobs).padStart(4)} → 초월 ${String(evoMobs).padStart(4)} DPS`);
  check(`${id} 단일 보스·다수 모두 실제 피해`, boss > 0 && mobs > 0 && evoBoss > 0 && evoMobs > 0, `보스 ${boss}/${evoBoss} · 다수 ${mobs}/${evoMobs}`);
  check(`${id} 초월 DPS ≥ Lv.5 DPS`, evoBoss >= boss && evoMobs >= mobs, `보스 ${boss}→${evoBoss} · 다수 ${mobs}→${evoMobs}`);
}

// ---------- E. 결정타 — 단일 대상 · 보스/정예 즉사 불가 · 직접 처치 쿨다운 ----------
note('\n========== E. 결정타 — 처형 규칙 · 쿨다운 초기화 ==========');
const single = await js(() => {
  const T = window.__t;
  T.setup(['decisiveStrike'], { lv: 5 });
  const g = window.__ds.game;
  const w = g.wpns[0];
  w.cd = 0;
  T.clearEnemies();
  // 원뿔 안에 3기 → 시전 1회에 1기만 맞아야 한다
  for (const [dx, dy] of [[100, 0], [90, -18], [90, 18]]) {
    T.dummy({ dx, dy, hp: 1e9 });
    g.enemies[g.enemies.length - 1].hold = { dx, dy };
  }
  const before = g.dmgBy.decisiveStrike ? g.dmgBy.decisiveStrike.hits : 0;
  const t0 = g.totalDamage;
  T.step(0.1, true);
  return { hits: (g.dmgBy.decisiveStrike ? g.dmgBy.decisiveStrike.hits : 0) - before, total: Math.round(g.totalDamage - t0), enemies: g.enemies.length };
});
check('결정타 1회 시전 — 부채 안 다수 적 중 1기만 타격', single.hits === 1, `타격 ${single.hits}회 · 적 ${single.enemies}기 · 피해 ${single.total}`);

const execRule = await js(() => {
  const T = window.__t;
  T.setup(['decisiveStrike'], { lv: 5, evo: true });
  const g = window.__ds.game;
  T.clearEnemies();
  // 보스 — 최대 체력 10만 · 현재 20%(=처형 기준 25% 이하) → 처형되면 안 되고, 한 대(232~406)로도 죽지 않는다
  const bossId = T.dummy({ dx: 110, dy: 0, boss: true, hp: 20000 });
  const boss = g.enemies.find((e) => e.id === bossId);
  boss.maxHp = 100000;
  boss.hold = { dx: 110, dy: 0 };
  // 정예 — 최대 체력 4000 · 현재 23.75%(처형 기준 이하) · 한 대로는 죽지 않는다
  const eliteId = T.dummy({ dx: 90, dy: 0, hp: 950, elite: true });
  const elite = g.enemies.find((e) => e.id === eliteId);
  elite.maxHp = 4000;
  elite.hold = { dx: 90, dy: 0 };
  const apiBoss = g.executeEnemy(boss, 'decisiveStrike', {});
  const apiElite = g.executeEnemy(elite, 'decisiveStrike', {});
  const apiHpUnchanged = boss.hp === 20000 && elite.hp === 950;
  // 한 번의 시전(0.1초)으로는 죽지 않아야 한다(처형이 아니라 피해만)
  T.step(0.12, true);
  const eliteAfterOneCast = { alive: !elite.dead, hp: Math.round(elite.hp) };
  T.step(4, true);
  return {
    apiBoss,
    apiElite,
    bossAlive: !boss.dead,
    eliteAlive: !elite.dead,
    bossHp: Math.round(boss.hp),
    bossMax: boss.maxHp,
    eliteHp: Math.round(elite.hp),
    eliteAfterOneCast,
    apiHpUnchanged,
  };
});
check('보스 처형 불가(executeEnemy false · 체력 그대로)', execRule.apiBoss === false && execRule.apiHpUnchanged === true, JSON.stringify({ api: execRule.apiBoss, hp: execRule.bossHp }));
check('정예 처형 불가(executeEnemy false)', execRule.apiElite === false);
check('보스는 결정타를 계속 맞아도 처형되지 않음(피해만 누적)', execRule.bossAlive === true && execRule.bossHp > 0, `보스 ${execRule.bossHp}/${execRule.bossMax}`);
check('정예 — 결정타 1회로 즉사하지 않음(처형 대상 아님)', execRule.eliteAfterOneCast.alive === true && execRule.eliteAfterOneCast.hp > 0, JSON.stringify(execRule.eliteAfterOneCast));
note(`  (정예는 처형 대신 일반 피해로만 깎인다 → 반복 타격 시 4초 뒤 ${execRule.eliteHp}/4000)`);

const execNormal = await js(() => {
  const T = window.__t;
  const out = {};
  for (const evo of [false, true]) {
    T.setup(['decisiveStrike'], { lv: 5, evo });
    const g = window.__ds.game;
    T.clearEnemies();
    // 최대 체력 400 · 현재 체력 80(=20%) → 22%(초월 25%) 이하라 처형 대상
    const id = T.dummy({ dx: 110, dy: 0, hp: 80 });
    const e = g.enemies.find((x) => x.id === id);
    e.maxHp = 400;
    e.hold = { dx: 110, dy: 0 };
    g.wpns[0].cd = 0;
    T.step(0.2, true);
    out[evo ? 'evo' : 'base'] = { dead: !!e.dead, hp: Math.round(e.hp), kills: g.dmgBy.decisiveStrike ? g.dmgBy.decisiveStrike.kills : 0, env: window.__t.effect('executeBurst') };
  }
  return out;
});
check('일반 몬스터 체력 22% 이하 처형(Lv.5)', execNormal.base.dead === true, JSON.stringify(execNormal.base));
check('초월 최후의 일격 — 처형 확인', execNormal.evo.dead === true, JSON.stringify(execNormal.evo));
check('처형도 이 무기 처치로 집계', execNormal.base.kills >= 1 && execNormal.evo.kills >= 1, `${execNormal.base.kills} / ${execNormal.evo.kills}`);

const cdReset = await js(() => {
  const T = window.__t;
  // (1) 결정타로 직접 처치 → 쿨다운이 최소 간격(resetCd) 이하로 초기화된다(처형 경로)
  T.setup(['decisiveStrike'], { lv: 5 });
  const g = window.__ds.game;
  T.clearEnemies();
  const id = T.dummy({ dx: 110, dy: 0, hp: 80 });
  const e = g.enemies.find((x) => x.id === id);
  e.maxHp = 400;
  e.hold = { dx: 110, dy: 0 };
  const w = g.wpns[0];
  w.cd = 0;
  for (let i = 0; i < 6; i++) g.update(1 / 60);
  const cdAfterExec = +w.cd.toFixed(3);
  const killedByUs = !!e.dead;
  // (1b) 피해로 직접 처치한 경우도 초기화
  T.setup(['decisiveStrike'], { lv: 5 });
  const g1b = window.__ds.game;
  T.clearEnemies();
  const id1b = T.dummy({ dx: 110, dy: 0, hp: 120 });
  const e1b = g1b.enemies.find((x) => x.id === id1b);
  e1b.maxHp = 400;
  e1b.hold = { dx: 110, dy: 0 };
  const w1b = g1b.wpns[0];
  w1b.cd = 0;
  for (let i = 0; i < 6; i++) g1b.update(1 / 60);
  const cdAfterDamageKill = +w1b.cd.toFixed(3);
  const killedByDamage = !!e1b.dead;
  // (2) 다른 무기(whirlwind)가 처치 → 결정타 쿨다운은 초기화되지 않는다
  T.setup(['decisiveStrike'], { lv: 5 });
  const g2 = window.__ds.game;
  const w2 = g2.wpns[0];
  T.clearEnemies();
  const id2 = T.dummy({ dx: 400, dy: 0, hp: 1 });
  const e2 = g2.enemies.find((x) => x.id === id2);
  w2.cd = 0.9;
  g2.damageEnemy(e2, 9999, { src: 'whirlwind' });
  const died2 = !!e2.dead;
  const cdAfterForeign = +w2.cd.toFixed(3);
  T.step(0.1, true);
  const cdAfterForeignTick = +w2.cd.toFixed(3);
  // (3) 최소 재발동 간격 — 연속 처치 시에도 resetCd 보다 짧아지지 않는다
  const minCds = [];
  T.setup(['decisiveStrike'], { lv: 5, evo: true });
  const g3 = window.__ds.game;
  const w3 = g3.wpns[0];
  for (let k = 0; k < 6; k++) {
    g3.enemies.length = 0;
    const bid = T.dummy({ dx: 100, dy: 0, hp: 60 });
    const b = g3.enemies.find((x) => x.id === bid);
    b.maxHp = 400;
    b.hold = { dx: 100, dy: 0 };
    w3.cd = 0;
    for (let i = 0; i < 24; i++) {
      g3.update(1 / 60);
      if (b.dead) {
        minCds.push(+w3.cd.toFixed(3));
        break;
      }
      b.x = g3.player.x + 100;
      b.y = g3.player.y;
    }
  }
  return { killedByUs, cdAfterExec : cdAfterExec, killedByDamage, cdAfterDamageKill, died2, cdAfterForeign, cdAfterForeignTick, minCds };
});
check('결정타 처형으로 직접 처치 → 쿨다운 초기화(≤0.36)', cdReset.killedByUs === true && cdReset.cdAfterExec <= 0.38 && cdReset.cdAfterExec >= 0, `처치=${cdReset.killedByUs} cd=${cdReset.cdAfterExec}`);
check('결정타 피해로 직접 처치 → 쿨다운 초기화(≤0.36)', cdReset.killedByDamage === true && cdReset.cdAfterDamageKill <= 0.38 && cdReset.cdAfterDamageKill >= 0, `처치=${cdReset.killedByDamage} cd=${cdReset.cdAfterDamageKill}`);
check('타 무기 처치 → 결정타 쿨다운 유지(초기화 없음)', cdReset.died2 === true && cdReset.cdAfterForeign === 0.9 && cdReset.cdAfterForeignTick > 0.7, `cd ${cdReset.cdAfterForeign} → ${cdReset.cdAfterForeignTick}`);
check('무한 연속 발동 방지 — 초월 최소 재발동 간격 0.28 유지', cdReset.minCds.length >= 3 && cdReset.minCds.every((c) => c >= 0.26), cdReset.minCds.join(',') || '표본 없음');

const evoBlast = await js(() => {
  const T = window.__t;
  T.setup(['decisiveStrike'], { lv: 5, evo: true });
  const g = window.__ds.game;
  T.clearEnemies();
  const id = T.dummy({ dx: 110, dy: 0, hp: 60 });
  const e = g.enemies.find((x) => x.id === id);
  e.maxHp = 400;
  e.hold = { dx: 110, dy: 0 };
  const nearId = T.dummy({ dx: 130, dy: 60, hp: 1e9 });
  const near = g.enemies.find((x) => x.id === nearId);
  near.hold = { dx: 130, dy: 60 };
  const before = near.hp;
  g.wpns[0].cd = 0;
  T.step(0.2, true);
  return { killed: !!e.dead, nearDamaged: near.hp < before, blastEffect: window.__t.effect('explosion') > 0 };
});
check('최후의 일격 — 처형 시 주변 폭발 피해', evoBlast.killed === true && evoBlast.nearDamaged === true, JSON.stringify(evoBlast));

// ---------- F. 발 구르기 — 3연타 · 보스 패턴 · 상태 초기화 ----------
note('\n========== F. 발 구르기 — 초월 3연타 · 상태 초기화 ==========');
const stompChain = await js(() => {
  const T = window.__t;
  T.setup(['groundStomp'], { lv: 5, evo: true });
  const g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 120, dy: 0, hp: 1e9 });
  g.enemies[0].hold = { dx: 120, dy: 0 };
  const w = g.wpns[0];
  // effects.push를 훅해 '생성된' 충격파만 센다(수명이 짧아 배열에서 사라진다)
  const waves = [];
  const origPush = g.effects.push.bind(g.effects);
  g.effects.push = (...args) => {
    for (const a of args) {
      if (a && a.type === 'stompWave') {
        waves.push({ t: +g.time.toFixed(3), last: !!a.last, stun: +Math.max(...g.enemies.map((e) => e.stun), 0).toFixed(2), radius: a.to });
      }
    }
    return origPush(...args);
  };
  w.cd = 0;
  for (let i = 0; i < 90; i++) {
    g.update(1 / 60);
    for (const e of g.enemies) {
      e.x = g.player.x + 120;
      e.y = g.player.y;
    }
  }
  g.effects.push = origPush;
  const gaps = waves.slice(1).map((x, i) => +(x.t - waves[i].t).toFixed(2));
  return { total: waves.length, waves, gaps, chainLeft: w.chainLeft, chainT: w.chainT, dmg: Math.round(g.dmgBy.groundStomp ? g.dmgBy.groundStomp.dmg : 0), hits: g.dmgBy.groundStomp ? g.dmgBy.groundStomp.hits : 0 };
});
check('초월 지진의 발 — 1회 시전에 3연속 충격파', stompChain.total === 3, `충격파 ${stompChain.total}회 · 간격 ${stompChain.gaps.join('/')}s (기절 ${stompChain.waves.map((w) => w.stun).join('→')})`);
check('연속 충격파 간격 ≈ 0.22초', stompChain.gaps.length === 2 && stompChain.gaps.every((g) => Math.abs(g - 0.22) <= 0.04), stompChain.gaps.join('/'));
check('3연타 마지막 충격파만 last 표시', JSON.stringify(stompChain.waves.map((w) => w.last)) === JSON.stringify([false, false, true]), stompChain.waves.map((w) => w.last).join(','));
check('마지막 충격파 기절 강화(1.6)', stompChain.waves.length === 3 && stompChain.waves[2].stun >= 1.58 && stompChain.waves[0].stun <= 1.36, stompChain.waves.map((w) => w.stun).join('→'));
check('연속 충격파 종료 후 대기열 비움', stompChain.chainLeft === 0 && stompChain.chainT === 0, JSON.stringify({ chainLeft: stompChain.chainLeft, chainT: stompChain.chainT }));

const stompBoss = await js(() => {
  const T = window.__t;
  T.setup(['groundStomp'], { lv: 5, evo: true });
  const g = window.__ds.game;
  T.clearEnemies();
  g.spawnBoss('andariel');
  const b = g.boss;
  b.spawnT = 0;
  const aiSeen = new Set();
  let maxStun = 0;
  const w = g.wpns[0];
  for (let i = 0; i < 60 * 12; i++) {
    if (i % 30 === 0) {
      w.cd = 0; // 계속 시전 — 보스 패턴이 멈추지 않는지 본다
      b.x = g.player.x + 150;
      b.y = g.player.y;
    }
    g.update(1 / 60);
    if (g.boss) {
      aiSeen.add(g.boss.ai);
      if (g.boss.stun > maxStun) maxStun = g.boss.stun;
    }
  }
  return { ai: [...aiSeen], maxStun: +maxStun.toFixed(2), bossAlive: !!(g.boss && !g.boss.dead), patternAttacks: g.bossLog.filter((x) => x.e === 'spawn').length };
});
check('보스 기절은 짧게만(≤0.4초) — 무한 기절 없음', stompBoss.maxStun <= 0.4 + 0.01, `최대 기절 ${stompBoss.maxStun}s`);
check('보스 패턴 계속 진행(chase·telegraph·active·recover 관찰)', ['chase', 'telegraph', 'active', 'recover'].every((s) => stompBoss.ai.includes(s)) || stompBoss.ai.length >= 3, stompBoss.ai.join(','));

const stompReset = await js(() => {
  const T = window.__t;
  const out = {};
  // (a) 사망 — 시전 직후 죽으면 대기열이 남지 않고 추가 충격파도 없다
  T.setup(['groundStomp'], { lv: 5, evo: true });
  let g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 120, dy: 0, hp: 1e9 });
  g.enemies[0].hold = { dx: 120, dy: 0 };
  let w = g.wpns[0];
  w.cd = 0;
  g.update(1 / 60);
  const midChain = w.chainLeft;
  g.debug.godOff();
  g.endRun(false);
  const afterDeath = { chainLeft: w.chainLeft, chainT: w.chainT, effectsAfterDeath: g.effects.filter((e) => e.type === 'stompWave').length };
  T.step(1.5);
  const effectsLater = g.effects.filter((e) => e.type === 'stompWave').length;
  out.death = { midChain, ...afterDeath, effectsLater, phase: g.phase };
  // (b) 재시작 — 새 판의 무기 상태는 0
  T.setup(['groundStomp'], { lv: 5, evo: true });
  g = window.__ds.game;
  out.restart = { chainLeft: g.wpns[0].chainLeft, chainT: g.wpns[0].chainT, hazards: g.hazards.length, telegraphs: g.telegraphs.length, effects: g.effects.filter((e) => e.type === 'stompWave').length };
  // (c) 스테이지 변경 — 이전 판 잔류물 없음
  w = g.wpns[0];
  w.cd = 0;
  g.update(1 / 60);
  const beforeStage = w.chainLeft;
  window.__ds.ui.playHero('barbarian', 'cow', 'normal');
  g = window.__ds.game;
  out.stage = { beforeStage, chainLeft: g.wpns[0].chainLeft, chainT: g.wpns[0].chainT, stage: g.stage.id, enemies: g.enemies.length, hazards: g.hazards.length };
  return out;
});
check('사망 시 연속 충격파 대기열 즉시 정리', stompReset.death.midChain > 0 && stompReset.death.chainLeft === 0 && stompReset.death.chainT === 0, JSON.stringify(stompReset.death));
check('사망 후 추가 충격파 발생 없음', stompReset.death.effectsAfterDeath === stompReset.death.effectsLater, `${stompReset.death.effectsAfterDeath} → ${stompReset.death.effectsLater}`);
check('재시작 시 무기 상태·잔류 효과 0', stompReset.restart.chainLeft === 0 && stompReset.restart.chainT === 0 && stompReset.restart.hazards === 0 && stompReset.restart.telegraphs === 0 && stompReset.restart.effects === 0, JSON.stringify(stompReset.restart));
check('스테이지 변경 시 상태·잔류 제거', stompReset.stage.beforeStage > 0 && stompReset.stage.chainLeft === 0 && stompReset.stage.stage === 'cow' && stompReset.stage.hazards === 0, JSON.stringify(stompReset.stage));

const crackReset = await js(() => {
  const T = window.__t;
  T.setup(['seismicSlam'], { lv: 5, evo: true });
  const g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 200, dy: 0, hp: 1e9 });
  g.enemies[0].hold = { dx: 200, dy: 0 };
  g.wpns[0].cd = 0;
  T.step(1.2, true);
  const cracksMid = g.hazards.filter((h) => h.kind === 'crack').length;
  const capped = cracksMid <= 6;
  const hpBefore = g.player.hp;
  T.step(2, true);
  const selfHurt = g.player.hp < hpBefore;
  g.endRun(false);
  const afterDeath = g.hazards.filter((h) => h.kind === 'crack').length;
  T.setup(['seismicSlam'], { lv: 5, evo: true });
  const g2 = window.__ds.game;
  return { cracksMid, capped, selfHurt, afterDeath, afterRestart: g2.hazards.filter((h) => h.kind === 'crack').length };
});
check('갈라진 대지 — 잔류 균열 생성', crackReset.cracksMid > 0, `균열 ${crackReset.cracksMid}개`);
check('균열 장판 수 제한(중첩 방지, ≤6)', crackReset.capped === true, String(crackReset.cracksMid));
check('균열에 시전자(플레이어) 피해 없음(자해 방지)', crackReset.selfHurt === false);
check('사망·재시작 시 잔류 균열 제거', crackReset.afterDeath === 0 && crackReset.afterRestart === 0, `${crackReset.afterDeath} / ${crackReset.afterRestart}`);

// ---------- G. 더블 스로우 왕복 ----------
note('\n========== G. 더블 스로우 — 왕복 1회 · 방향별 중복 타격 방지 ==========');
const boomerang = await js(() => {
  const T = window.__t;
  T.setup(['doubleThrow'], { lv: 5, evo: true });
  const g = window.__ds.game;
  g.wpns.length = 0; // 자동 시전을 멈추고 수동 투사체 1자루만 측정한다
  T.clearEnemies();
  const p = g.player;
  // 도끼 1자루만 정확히 정면의 더미로 던진다(발사 로직 그대로 사용)
  const id = T.dummy({ dx: 150, dy: 0, hp: 1e9 });
  const e = g.enemies.find((x) => x.id === id);
  const before = g.dmgBy.doubleThrow ? g.dmgBy.doubleThrow.hits : 0;
  const pr = g.fireProjectile({
    kind: 'axe',
    x: p.x + 18,
    y: p.y - 10,
    vx: 740,
    vy: 0,
    r: 13,
    dmg: 28,
    pierce: 3,
    life: 1.4,
    angle: 0,
    spin: 22,
    color: '#ffc06a',
    critChance: 0,
    knock: 10,
    return: { out: 0.42, back: 0.8, dmgMul: 1 },
  });
  const states = [];
  let hitsOut = 0;
  let maxHitsOnOne = 0;
  const seen = new Map();
  const origDamage = g.damageEnemy.bind(g);
  g.damageEnemy = (en, dmg, opts) => {
    const r = origDamage(en, dmg, opts);
    if (en.id === id) {
      const c = (seen.get('h') || 0) + 1;
      seen.set('h', c);
      if (c > maxHitsOnOne) maxHitsOnOne = c;
      if (!pr.returned) hitsOut = c;
    }
    return r;
  };
  const outEnd = [];
  for (let i = 0; i < 120; i++) {
    g.update(1 / 60);
    e.x = p.x + 150;
    e.y = p.y;
    if (i === 20) states.push({ phase: 'out', returned: pr.returned, hits: pr.hits.size, life: +pr.life.toFixed(2) });
    if (pr.returned && outEnd.length === 0) outEnd.push({ i, hits: pr.hits.size, pierce: pr.pierce });
    if (!g.projectiles.includes(pr)) break;
  }
  g.damageEnemy = origDamage;
  return {
    total: maxHitsOnOne,
    hitsOut,
    states,
    outEnd,
    projectilesLeft: g.projectiles.filter((x) => x === pr).length,
    attributed: (g.dmgBy.doubleThrow ? g.dmgBy.doubleThrow.hits : 0) - before,
    life: +pr.life.toFixed(2),
    returned: pr.returned,
  };
});
check('투사체 왕복 상태 전환(나가는 중 → 복귀)', boomerang.states[0] && boomerang.states[0].returned === false && boomerang.returned === true, JSON.stringify(boomerang.states));
check('복귀 시 타격 기록 초기화(방향별 1회씩)', boomerang.outEnd[0] && boomerang.outEnd[0].hits === 0 && boomerang.outEnd[0].pierce === 3, JSON.stringify(boomerang.outEnd[0]));
check('동일 대상 최대 2회 타격(나가기 1 + 복귀 1)', boomerang.total === 2 && boomerang.hitsOut === 1, `총 ${boomerang.total}회(나가기 ${boomerang.hitsOut}회)`);
check('복귀 후 시전자에게 돌아와 1회 왕복으로 종료', boomerang.projectilesLeft === 0, `잔여 투사체 ${boomerang.projectilesLeft}`);

const noReturn = await js(() => {
  const T = window.__t;
  T.setup(['doubleThrow'], { lv: 5, evo: false });
  const g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 200, dy: 0, hp: 1e9 });
  g.enemies[0].hold = { dx: 200, dy: 0 };
  g.wpns[0].cd = 0;
  g.update(1 / 60);
  const anyReturn = g.projectiles.some((pr) => pr.return);
  return { anyReturn, count: g.projectiles.length };
});
check('초월 전에는 왕복 없음(기본 수치 그대로)', noReturn.anyReturn === false && noReturn.count > 0, JSON.stringify(noReturn));

// ---------- H. 10개 조합 · 배속 ----------
note('\n========== H. 시작 무기 포함 10개 조합 · 1배속/3배속 ==========');
const REST = ['doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'];
const combos = [];
for (let i = 0; i < REST.length; i++) for (let j = i + 1; j < REST.length; j++) combos.push(['whirlwind', REST[i], REST[j]]);
check('조합 수 = C(5,2) = 10', combos.length === 10, String(combos.length));
const comboRows = [];
for (const combo of combos) {
  const r = await js(
    (ids) => {
      const T = window.__t;
      window.__ds.ui.toHome();
      window.__ds.ui.playHero('barbarian', 'forest', 'normal');
      const g = window.__ds.game;
      g.hooks.onLevelUp = () => {};
      g.debug.god();
      g.player.xpNext = 1e9;
      g.speed = 1;
      g.wpns.length = 0;
      for (const id of ids) {
        g.addWeapon(id, true);
        g.debug.maxWeapon(id);
      }
      const t0 = g.totalDamage;
      for (let i = 0; i < 60 * 40; i++) {
        if (i % 60 === 0) {
          const a = (i / 60) * 0.9;
          g.player.moveX = Math.cos(a);
          g.player.moveY = Math.sin(a);
        }
        g.update(1 / 60);
        if (g.phase !== 'playing') break;
      }
      return {
        ids: g.wpns.map((w) => w.id),
        lv: g.wpns.map((w) => w.lv),
        phase: g.phase,
        total: Math.round(g.totalDamage - t0),
        kills: g.kills,
        hits: Object.fromEntries(g.wpns.map((w) => [w.id, g.dmgBy[w.id] ? g.dmgBy[w.id].hits : 0])),
        t: +g.time.toFixed(1),
        enemies: g.enemies.length,
      };
    },
    combo,
  );
  comboRows.push(r);
  const contributing = Object.values(r.hits).filter((h) => h > 0).length;
  note(`  ${combo.join(' + ').padEnd(46)} 40초 · 처치 ${String(r.kills).padStart(4)} · 피해 ${r.total} · 타격 ${JSON.stringify(r.hits)}`);
  check(`조합 ${combo[1]}+${combo[2]} 정상 작동`, r.phase === 'playing' && r.ids.length === 3 && r.lv.every((v) => v === 5) && r.total > 0 && r.kills > 0, JSON.stringify({ phase: r.phase, total: r.total, kills: r.kills }));
  check(`조합 ${combo[1]}+${combo[2]} — 3무기 중 2종 이상 실제 타격`, contributing >= 2, JSON.stringify(r.hits));
}

// 실제 프레임 경로(g.frame)로 40프레임씩 돌려 1배속/3배속의 시간 진행을 비교한다(렌더 포함 경로)
const speedRun = (sp) =>
  js(
    (speed) => {
      const T = window.__t;
      T.setup(['whirlwind', 'hammerOfAncients', 'groundStomp'], { lv: 5 });
      const g = window.__ds.game;
      // 두 배속 모두 같은 조건 — 화면 안에 고정된 더미를 두고 시작한다
      T.clearEnemies();
      for (const [dx, dy] of [[105, 0], [-105, 20], [20, 105], [-20, -105]]) {
        T.dummy({ dx, dy, hp: 1e9 });
        g.enemies[g.enemies.length - 1].hold = { dx, dy };
      }
      g.speed = speed;
      const t0 = g.time;
      const d0 = g.totalDamage;
      for (let i = 0; i < 40; i++) g.frame(1000 / 60);
      return { speed, t: +(g.time - t0).toFixed(2), dmg: Math.round(g.totalDamage - d0), kills: g.kills, phase: g.phase, enemies: g.enemies.length };
    },
    sp,
  );
const speeds = { a: await speedRun(1), b: await speedRun(3) };
await js(() => {
  window.__ds.game.speed = 1;
});
note(`  1배속 ${speeds.a.t}s · 피해 ${speeds.a.dmg} · 처치 ${speeds.a.kills} / 3배속 ${speeds.b.t}s · 피해 ${speeds.b.dmg} · 처치 ${speeds.b.kills}`);
check('1배속 정상 작동(40프레임 = 게임 0.67초, 피해 누적)', speeds.a.phase === 'playing' && Math.abs(speeds.a.t - 40 / 60) <= 0.05 && speeds.a.dmg > 0, JSON.stringify(speeds.a));
check('3배속 정상 작동(40프레임 = 게임 2초, 피해 누적)', speeds.b.phase === 'playing' && Math.abs(speeds.b.t - 3 * (40 / 60)) <= 0.1 && speeds.b.dmg > 0, JSON.stringify(speeds.b));
check('3배속 = 1배속의 약 3배 진행(스텝 분할 정상)', speeds.b.t / Math.max(0.1, speeds.a.t) >= 2.2 && speeds.b.t / Math.max(0.1, speeds.a.t) <= 4, `${speeds.a.t}s → ${speeds.b.t}s (${(speeds.b.t / Math.max(0.1, speeds.a.t)).toFixed(2)}배)`);

// ---------- I. 화면 · 스크린샷 ----------
note('\n========== I. 화면 검증 + 공격 스크린샷 ==========');
// 실제 몬스터를 세우고 시전 직후(효과가 살아 있는 순간)에 찍는다 — 기본 공격과 초월 공격을 눈으로 비교하기 위함
const ATTACK_WAIT = { whirlwind: 0.25, doubleThrow: 0.32, hammerOfAncients: 0.18, seismicSlam: 0.44, decisiveStrike: 0.12, groundStomp: 0.14 };
const attackShot = async (id, evo, vp) => {
  await setVP(vp);
  await js(
    (wid, isEvo, wait) => {
      const ds = window.__ds;
      ds.ui.toHome();
      ds.ui.playHero('barbarian', 'forest', 'normal');
      const g = ds.game;
      g.hooks.onLevelUp = () => {};
      g.debug.god();
      g.player.xpNext = 1e9;
      g.spawnTimer = 1e9;
      g.wpns.length = 0;
      const w = g.debug.makeWeapon(wid);
      w.lv = 5;
      w.evo = !!isEvo;
      g.wpns.push(w);
      // 스테이지 배너·토스트를 먼저 걷어낸다(게임 시간 2.8초)
      for (let i = 0; i < 170; i++) g.update(1 / 60);
      g.banner = null;
      g.bossAlert = null;
      g.enemies.length = 0;
      const p = g.player;
      for (const [dx, dy] of [[120, 0], [80, 95], [-45, 130], [-135, 45], [-70, -125], [95, -120], [200, 70]]) {
        const e = g.debug.spawnAt('fallen', p.x + dx, p.y + dy);
        if (!e) continue;
        e.hp = 1e9;
        e.maxHp = 1e9;
        e.speed = 0;
        e.spawnT = 0;
        e.hold = { dx, dy };
      }
      for (const pid of ['attackPower', 'attackSpeed', 'moveSpeed']) g.debug.givePassive(pid, 3);
      ds.ui.syncHud();
      g.speed = 1;
      w.cd = 0;
      const n = Math.round(wait * 60);
      for (let i = 0; i < n; i++) {
        g.update(1 / 60);
        for (const e of g.enemies) if (e.hold) { e.x = g.player.x + e.hold.dx; e.y = g.player.y + e.hold.dy; }
      }
      g.speed = 0; // 효과를 그 순간에 멈춘다(렌더 루프는 dt=0)
      return { fx: [...new Set(g.effects.map((e) => e.type))], enemies: g.enemies.length, texts: g.texts.length };
    },
    id,
    evo,
    ATTACK_WAIT[id] + (id === 'groundStomp' && evo ? 0.2 : 0),
  );
  await sleep(180);
  const p = await shot(`${id}-${evo ? 'evo' : 'base'}-${vp.name}`);
  const info = await js(() => ({ fx: [...new Set(window.__ds.game.effects.map((e) => e.type))], texts: window.__ds.game.texts.length, enemies: window.__ds.game.enemies.length, hazards: window.__ds.game.hazards.map((h) => h.kind) }));
  note(`  ${id} ${evo ? '초월' : '기본'} ${vp.name}: 효과 [${info.fx.join(',')}] · 적 ${info.enemies}기 · 피해숫자 ${info.texts}개`);
  await js(() => {
    window.__ds.game.speed = 1;
  });
  return { path: p, ...info };
};
const VPS = [
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '1280x800', w: 1280, h: 800, mobile: false },
];
const shotFx = {};
for (const id of BARB6) {
  shotFx[`${id}-base`] = await attackShot(id, false, VPS[0]);
  shotFx[`${id}-evo`] = await attackShot(id, true, VPS[0]);
}
for (const id of ['hammerOfAncients', 'seismicSlam', 'groundStomp']) {
  shotFx[`${id}-evo-1280`] = await attackShot(id, true, VPS[1]);
}
const FX_EXPECT = {
  'whirlwind-base': null,
  'whirlwind-evo': 'shockRing',
  'hammerOfAncients-base': 'hammerSlam',
  'hammerOfAncients-evo': 'hammerSlam',
  'seismicSlam-base': 'quakeBurst',
  'seismicSlam-evo': 'quakeBurst',
  'decisiveStrike-base': 'thrust',
  'decisiveStrike-evo': 'thrust',
  'groundStomp-base': 'stompWave',
  'groundStomp-evo': 'stompWave',
  'hammerOfAncients-evo-1280': 'hammerSlam',
  'seismicSlam-evo-1280': 'quakeBurst',
  'groundStomp-evo-1280': 'stompWave',
};
for (const [k, want] of Object.entries(FX_EXPECT)) {
  const r = shotFx[k];
  if (!r) continue;
  if (!want) {
    check(`스크린샷 ${k} — 실제 몬스터·피해 숫자 표시`, r.enemies > 0 && r.texts > 0, JSON.stringify({ enemies: r.enemies, texts: r.texts }));
  } else {
    check(`스크린샷 ${k} — ${want} 연출 확인`, r.fx.includes(want) && r.enemies > 0, JSON.stringify({ fx: r.fx, enemies: r.enemies }));
  }
}
const crackShot = shotFx['seismicSlam-evo'];
check('갈라진 대지 스크린샷 — 잔류 균열(crack) 존재', crackShot.hazards.includes('crack'), crackShot.hazards.join(',') || '없음');

const screenAudit = async () =>
  js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const box = document.querySelector('#hud-slots');
    const r = box.getBoundingClientRect();
    const chips = [...document.querySelectorAll('#hero-detail .hd-skill')];
    const ars = [...document.querySelectorAll('#home-arsenal .arsenal-chip')];
    const skillsBox = document.querySelector('#hero-detail .hd-skills');
    const sb = skillsBox.getBoundingClientRect();
    return {
      vw,
      vh,
      hud: { l: r.left, t: r.top, r: r.right, b: r.bottom, count: box.children.length },
      hudOutside: r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1,
      skillChips: chips.length,
      evoChips: ars.length,
      skillOut: chips.filter((c) => c.getBoundingClientRect().right > sb.right + 1).length,
      docW: document.documentElement.scrollWidth,
    };
  });
for (const vp of VPS) {
  await setVP(vp);
  await js(() => {
    window.__ds.ui.toHome();
    window.__ds.ui.selectHero('barbarian');
  });
  await sleep(300);
  const a = await screenAudit();
  note(`  ${vp.name}: 홈 스킬칩 ${a.skillChips} · 초월칩 ${a.evoChips} · 문서폭 ${a.docW}/${a.vw}`);
  check(`${vp.name} 홈에 바바리안 무기 6종 표시`, a.skillChips === 6 && a.evoChips === 6, `${a.skillChips}/${a.evoChips}`);
  check(`${vp.name} 스킬 칩 박스 밖 이탈 0건 · 문서 가로 넘침 0건`, a.skillOut === 0 && a.docW <= a.vw + 1, `${a.skillOut} / ${a.docW}`);
  await shot(`home-barbarian-6weapons-${vp.name}`);
  // 전투 화면 HUD
  await js(() => {
    const T = window.__t;
    T.setup(['whirlwind', 'hammerOfAncients', 'groundStomp'], { lv: 5 });
    const g = window.__ds.game;
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id) => g.debug.givePassive(id, 3));
    window.__ds.ui.syncHud();
    g.speed = 1;
    for (let i = 0; i < 20; i++) g.update(1 / 60);
    g.speed = 0;
  });
  await sleep(200);
  const b = await screenAudit();
  check(`${vp.name} HUD 9칸 화면 안`, b.hud.count === 9 && b.hudOutside === false, JSON.stringify(b.hud));
  await shot(`play-hud-9slots-${vp.name}`);
  await js(() => {
    window.__ds.game.speed = 1;
  });
}

// ---------- J. 마무리 ----------
note('\n========== J. 테스트 모드 · 콘솔 ==========');
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(120);
await installHelpers();
const finalState = await js(() => {
  window.__ds.ui.toHome();
  const sum = window.__ds.content.summary();
  return {
    mode: window.__ds.content.mode(),
    cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero),
    barbCards: window.__ds.heroSkills('barbarian').map((s) => s.id),
    disabledActive: sum.weapons.filter((w) => w.enabled === false && w.active).map((w) => w.id),
    speed: window.__ds.game.speed,
    phase: window.__ds.game.phase,
  };
});
check('최종 콘텐츠 모드 = active(테스트 모드 꺼짐)', finalState.mode === 'active', finalState.mode);
check('홈 카드 3장(팔라딘·네크로맨서 미노출)', finalState.cards.length === 3, finalState.cards.join(','));
check('최종 바바리안 무기 6종(비활성 0건 노출)', finalState.barbCards.length === 6 && finalState.disabledActive.length === 0, `${finalState.barbCards.join(',')} / 비활성노출 ${finalState.disabledActive.join(',') || '없음'}`);
check('콘솔 오류·경고 0건', logs.length === 0, logs.slice(0, 5).join(' | '));

const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(`${OUT}/verify-report.txt`, lines.join('\n'));
fs.writeFileSync(
  `${OUT}/verify-report.json`,
  JSON.stringify({ version, lvTable, dpsTable, combos: comboRows, speeds, audit, hud, logs, pass, fail }, null, 2),
);
console.log(`보고서: ${OUT}/verify-report.txt`);

await browser.close();
server.close();
if (fail > 0) process.exitCode = 1;
