// v2.7.0 — 초기 출시 콘텐츠 간소화(직업 3종) 로컬 dist 검증
//  1) 활성 직업 3종 정상 선택·플레이
//  2) 비활성 직업 2종 신규 선택 불가 (UI 미노출 + selectHero/playHero 차단)
//  3) 비활성 무기 8종 + 초월 무기 8종 신규 등장/획득 불가
//  4) 활성 무기 12종 + 초월 무기 12종 정상 작동
//  5) 기존 계정·기록 보존 + 비활성 직업이 선택/저장된 상태의 안전 fallback
//  6) enabled 플래그 재활성화 시 5종 복구
//  7) 4해상도(390×844 · 768×700 · 1280×800 · 900×500) 스크린샷 + 레이아웃 감사
// 사용: node scripts/verify-v27.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v27';
const PORT = Number(process.env.DS_PORT || 5377);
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
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v27'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const logs = [];
const lines = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('requestfailed', (r) => {
  const err = r.failure()?.errorText || '';
  if (err.includes('ERR_ABORTED')) return; // 새로고침으로 취소된 프리로드 요청은 오류가 아니다
  logs.push(`[reqfail] ${r.url()} ${err}`);
});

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
const js = (fn, ...a) => page.evaluate(fn, ...a);
const snap = () => js(() => window.__ds.game.getSnapshot());
let shotN = 0;
async function shot(name) {
  shotN += 1;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  lines.push(`SHOT ${p}`);
  console.log('SHOT', p);
  return p;
}

// ---------- src/data.js 기준값 ----------
const ACTIVE_HEROES = [
  { id: 'amazon', name: '아마존', weapon: 'multiShot' },
  { id: 'sorceress', name: '소서리스', weapon: 'frozenOrb' },
  { id: 'barbarian', name: '바바리안', weapon: 'whirlwind' },
];
const DISABLED_HEROES = ['paladin', 'necromancer'];
const ACTIVE_WEAPONS = {
  amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'],
  barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'],
};
const DISABLED_WEAPONS = ['frenzy', 'warCry', 'guidedArrow', 'immolationArrow', 'blessedHammer', 'fistOfHeavens', 'holyBolt', 'holyShock', 'boneSpear', 'poisonNova', 'corpseExplosion', 'teeth'];
const ACTIVE_WEAPON_IDS = Object.values(ACTIVE_WEAPONS).flat();

// ---------- 로드 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(450);

note('\n========== A. 로드 · 버전 ==========');
check('버전 2.7.0 이후(2.8.0-base 포함)', ['2.7.0', '2.8.0-base', '2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(await js(() => window.__ds.version)), await js(() => window.__ds.version));
const summary0 = await js(() => window.__ds.content.summary());
note(`content 기본 모드: ${summary0.mode}`);
check('콘텐츠 모드 기본 = active(출시 콘텐츠)', summary0.mode === 'active');
check('직업 데이터 5종 보존', summary0.heroes.length === 5, summary0.heroes.map((h) => `${h.id}:${h.enabled ? 'T' : 'F'}`).join(','));
check(
  '활성 직업 = 바바리안·소서리스·아마존',
  JSON.stringify(summary0.heroes.filter((h) => h.active).map((h) => h.id).sort()) === JSON.stringify(['amazon', 'barbarian', 'sorceress']),
  summary0.heroes.filter((h) => h.active).map((h) => h.id).join(','),
);
check(
  '비활성 직업 = 팔라딘·네크로맨서(데이터 보존)',
  DISABLED_HEROES.every((id) => summary0.heroes.find((h) => h.id === id)?.enabled === false),
);
check('무기 데이터 30종 보존(기존 20 + 신규 10)', summary0.weapons.length === 30, `무기 ${summary0.weapons.length}종`);
check(
  '활성 무기 18종(바바리안 6 + 아마존 6 + 소서리스 6)',
  summary0.weapons.filter((w) => w.active).length === 18 && ACTIVE_WEAPON_IDS.every((id) => summary0.weapons.find((w) => w.id === id)?.active),
  summary0.weapons.filter((w) => w.active).map((w) => w.id).join(','),
);
check(
  '비활성 무기 12종(바바리안 2 + 아마존 2 + 팔라딘 4 + 네크로맨서 4)',
  summary0.weapons.filter((w) => !w.active).length === 12 && DISABLED_WEAPONS.every((id) => summary0.weapons.find((w) => w.id === id)?.active === false),
);

// ---------- B. 홈 화면: 직업 3종 카드 ----------
note('\n========== B. 홈 화면 — 직업 3종 카드 ==========');
const home0 = await js((disabledIds) => ({
  cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => ({ id: c.dataset.hero, name: c.querySelector('.hero-card-name')?.textContent.trim() })),
  selected: document.querySelector('#hero-list .hero-card.sel')?.dataset.hero,
  detailName: document.querySelector('#hero-detail .hd-name')?.textContent.replace(/\s+/g, ' ').trim(),
  skills: [...document.querySelectorAll('#hero-detail .hd-skill b')].map((b) => b.textContent.trim()),
  evo: [...document.querySelectorAll('#home-arsenal .arsenal-chip b')].map((b) => b.textContent.trim()),
  arsenalLabel: document.querySelector('.arsenal-label')?.textContent.trim(),
  imgs: [...document.querySelectorAll('#hero-list .hero-card-img')].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 200 })),
  disabledCards: disabledIds.filter((id) => document.querySelector(`#hero-list .hero-card[data-hero="${id}"]`)).length,
  count: document.querySelector('#hero-list')?.dataset.count,
}), DISABLED_HEROES);
check('영웅 카드 3장', home0.cards.length === 3, home0.cards.map((c) => `${c.id}/${c.name}`).join(' · '));
check(
  '카드 = 아마존·소서리스·바바리안',
  JSON.stringify(home0.cards.map((c) => c.id).sort()) === JSON.stringify(['amazon', 'barbarian', 'sorceress']),
);
check('비활성 직업 카드 DOM 미노출', home0.disabledCards === 0);
check('data-count=3 (CSS 3열 배치 신호)', home0.count === '3', String(home0.count));
check('기본 선택 = 아마존', home0.selected === 'amazon', String(home0.selected));
check('선택 카드 상세 = 아마존 · 스킬 6종', /아마존/.test(home0.detailName || '') && home0.skills.length === 6, home0.skills.join('/'));
check('홈 초월 진화 안내 6종', home0.evo.length === 6 && /아마존/.test(home0.arsenalLabel || ''), home0.evo.join('/'));
check('직업 초상화 3장 로드', home0.imgs.length === 3 && home0.imgs.every((i) => i.ok), home0.imgs.map((i) => i.src).join(','));
await shot('home-390x844');

// 카드 전환 (활성 3종)
for (const h of ACTIVE_HEROES) {
  const r = await js((id) => {
    const el = document.querySelector(`#hero-list .hero-card[data-hero="${id}"]`);
    if (!el) return null;
    el.click();
    return {
      sel: document.querySelector('#hero-list .hero-card.sel')?.dataset.hero,
      name: document.querySelector('#hero-detail .hd-name')?.textContent.replace(/\s+/g, ' ').trim(),
      skills: [...document.querySelectorAll('#hero-detail .hd-skill b')].map((b) => b.textContent.trim()),
      evo: [...document.querySelectorAll('#home-arsenal .arsenal-chip b')].map((b) => b.textContent.trim()),
    };
  }, h.id);
  check(
    `${h.name} 카드 선택 → 상세·스킬${ACTIVE_WEAPONS[h.id].length}·초월${ACTIVE_WEAPONS[h.id].length} 갱신`,
    r && r.sel === h.id && r.skills.length === ACTIVE_WEAPONS[h.id].length && r.evo.length === ACTIVE_WEAPONS[h.id].length,
    r ? `${r.name} | ${r.skills.join('/')} | ${r.evo.join('/')}` : '카드 없음',
  );
}

// ---------- C. 비활성 직업 차단 ----------
note('\n========== C. 비활성 직업 신규 선택 불가 ==========');
const blockSel = await js(() => {
  window.__ds.ui.selectHero('amazon');
  const before = document.querySelector('#hero-list .hero-card.sel')?.dataset.hero;
  const ret = window.__ds.ui.selectHero('paladin');
  const after = document.querySelector('#hero-list .hero-card.sel')?.dataset.hero;
  return { before, ret, after, hero: window.__ds.content.summary().selected };
});
check('selectHero("paladin") 차단 — 선택 유지', blockSel.ret === 'amazon' && blockSel.after === 'amazon', JSON.stringify(blockSel));
const blockPlay = await js(() => {
  window.__ds.ui.toHome();
  const ret = window.__ds.ui.playHero('necromancer', 'forest', 'easy');
  return { ret, phase: window.__ds.game.phase, hero: window.__ds.game.hero?.id, selected: window.__ds.content.summary().selected };
});
check(
  'playHero("necromancer") 차단 — 게임 시작 안 됨',
  blockPlay.ret && blockPlay.ret.blocked === true && blockPlay.phase === 'menu',
  JSON.stringify(blockPlay),
);
const blockPlay2 = await js(() => {
  const ret = window.__ds.ui.playHero('paladin', 'hell', 'hard');
  return { ret, phase: window.__ds.game.phase };
});
check('playHero("paladin") 차단', blockPlay2.ret && blockPlay2.ret.blocked === true && blockPlay2.phase === 'menu', JSON.stringify(blockPlay2));
const skillsOf = await js(() => ({
  amazon: window.__ds.heroSkills('amazon').length,
  paladin: window.__ds.heroSkills('paladin').length,
  necromancer: window.__ds.heroSkills('necromancer').length,
}));
check('heroSkills: 활성 6종 / 비활성 0종', skillsOf.amazon === 6 && skillsOf.paladin === 0 && skillsOf.necromancer === 0, JSON.stringify(skillsOf));

// ---------- D. 활성 3종 플레이 · 카드 풀 ----------
note('\n========== D. 활성 직업 3종 플레이 · 레벨업 카드 ==========');
async function newRun(hero, stage = 'forest') {
  const r = await js(
    (h, s) => {
      const ds = window.__ds;
      ds.ui.toHome();
      const out = ds.ui.playHero(h, s, 'easy');
      const g = ds.game;
      if (g.phase === 'playing') {
        g.debug.god();
        g.hooks.onLevelUp = () => {};
        g.player.xpNext = 1e9;
        g.speed = 1;
      }
      return out;
    },
    hero,
    stage,
  );
  await sleep(160);
  return r;
}
const cardLog = {};
for (const h of ACTIVE_HEROES) {
  await newRun(h.id);
  const st = await snap();
  check(`${h.name} 시작 — phase playing`, st.phase === 'playing' && st.hero === h.id, `${st.phase} / ${st.hero}`);
  check(`${h.name} 기본 무기 = ${h.weapon}`, st.weapons[0]?.id === h.weapon, JSON.stringify(st.weapons));
  const cards = await js(() => {
    const g = window.__ds.game;
    const out = [];
    for (let i = 0; i < 60; i++) for (const c of g.buildChoices(3, i % 3 === 0)) out.push(`${c.kind}:${c.id}`);
    return [...new Set(out)];
  });
  cardLog[h.id] = cards;
  const weaponCards = cards.filter((c) => ['weaponNew', 'weaponUp', 'evolve'].includes(c.split(':')[0]));
  const ids = weaponCards.map((c) => c.split(':')[1]);
  const disabledLeak = ids.filter((id) => DISABLED_WEAPONS.includes(id));
  const ownMissing = ACTIVE_WEAPONS[h.id].slice(1).filter((id) => !weaponCards.includes(`weaponNew:${id}`));
  check(`${h.name} 레벨업 카드에 비활성 무기 0건`, disabledLeak.length === 0, disabledLeak.join(',') || '없음');
  check(`${h.name} 고유 무기 ${ACTIVE_WEAPONS[h.id].length}종 모두 등장`, ownMissing.length === 0, ownMissing.join(',') || `${ACTIVE_WEAPONS[h.id].length}/${ACTIVE_WEAPONS[h.id].length}`);
  const passiveIds = cards.filter((c) => c.startsWith('passiveNew:') || c.startsWith('passiveUp:')).map((c) => c.split(':')[1]);
  note(`  ${h.id} 카드 종류: 무기 ${weaponCards.length} · 패시브 ${[...new Set(passiveIds)].join(',')}`);
}
const allCards = Object.values(cardLog).flat();
const disabledEvoIds = ['heavenJudgment', 'wrathOfHeaven', 'lightOfSalvation', 'auraOfJustice', 'boneStorm', 'seaOfVenom', 'deathChain', 'abyssFang'];
check('전체 카드에 비활성 초월 8종 미등장', !allCards.some((c) => disabledEvoIds.includes(c.split(':')[1])), allCards.filter((c) => c.startsWith('evolve:')).join(',') || '초월 카드 없음(정상: 조건 미충족)');
check(
  '전체 카드에 비활성 무기 8종 미등장',
  !allCards.some((c) => DISABLED_WEAPONS.includes(c.split(':')[1])),
  DISABLED_WEAPONS.filter((id) => allCards.some((c) => c.split(':')[1] === id)).join(',') || '없음',
);

// v2.8 — 무기 슬롯 상한 3칸: 활성 무기는 3종까지 획득되고 4종째는 차단된다
const slotTest = await js(() => {
  const ds = window.__ds;
  ds.ui.toHome();
  ds.ui.playHero('amazon', 'forest', 'easy');
  const g = ds.game;
  g.hooks.onLevelUp = () => {};
  g.debug.god();
  const added = ['lightningFury', 'returningChakram', 'arrowstorm'].map((id) => g.addWeapon(id, true));
  const disabledAdd = g.addWeapon('boneSpear', true);
  const disabledMax = g.debug.maxWeapon('teeth');
  return { added, disabledAdd, disabledMax, wpns: g.getSnapshot().weapons.map((w) => w.id) };
});
check(
  '활성 무기 추가 2종 성공 → 3슬롯 · 4종째 차단',
  slotTest.added[0] === true && slotTest.added[1] === true && slotTest.added[2] === false && slotTest.wpns.length === 3,
  slotTest.wpns.join(','),
);
check('비활성 무기 addWeapon 차단', slotTest.disabledAdd === false && !slotTest.wpns.includes('boneSpear'));
check('비활성 무기 debug.maxWeapon 무효(예외 없음)', slotTest.disabledMax === false && !slotTest.wpns.includes('teeth'));

// ---------- E. 초월 진화 12종 ----------
note('\n========== E. 활성 초월 진화 14종 ==========');
const evoMatrix = [];
for (const [hero, weapons] of Object.entries(ACTIVE_WEAPONS)) {
  for (const wid of weapons) {
    const r = await js(
      (h, w) => {
        const ds = window.__ds;
        ds.ui.toHome();
        ds.ui.playHero(h, 'forest', 'easy');
        const g = ds.game;
        g.hooks.onLevelUp = () => {};
        g.debug.god();
        const info = window.__ds.content.summary().weapons.find((x) => x.id === w);
        g.debug.maxWeapon(w);
        g.debug.givePassive(info.passive, 1);
        const cards = g.debug.choices(true);
        const evo = cards.find((c) => c.kind === 'evolve' && c.weaponId === w);
        if (!evo) return { ok: false, cards: cards.map((c) => `${c.kind}:${c.id}`) };
        g.debug.choose(evo);
        const owned = g.getSnapshot().weapons.find((x) => x.id === w);
        return { ok: !!owned?.evo, evoId: evo.id, expect: info.evoId };
      },
      hero,
      wid,
    );
    evoMatrix.push({ hero, weapon: wid, ...r });
    check(`${hero} · ${wid} → ${r.expect || '?'} 초월`, r.ok && r.evoId === r.expect, r.ok ? r.evoId : JSON.stringify(r.cards));
  }
}
check(`초월 진화 ${ACTIVE_WEAPON_IDS.length}/${ACTIVE_WEAPON_IDS.length} 성공`, evoMatrix.filter((e) => e.ok).length === ACTIVE_WEAPON_IDS.length, `${evoMatrix.filter((e) => e.ok).length}/${ACTIVE_WEAPON_IDS.length}`);

// ---------- F. 저장 데이터 호환 ----------
note('\n========== F. 기존 계정·기록 호환 ==========');
const su = await js(() => window.__ds.ui.signup('v27compat', '1234'));
check('호환 검증 계정 생성', su && su.ok === true, JSON.stringify(su));
const seeded = await js(() => {
  const ds = window.__ds;
  const r1 = ds.account.settleRun({ stage: 'forest', difficulty: 'normal', pct: 73, victory: false, kills: 321, level: 14, time: 132 });
  const buy = ds.account.buyUpgrade('atk', 1);
  ds.account.settleRun({ stage: 'hell', difficulty: 'hard', pct: 100, victory: true, kills: 999, level: 24, time: 180 });
  const s = ds.account.state();
  localStorage.setItem('diablo-survivor-hero', JSON.stringify('paladin')); // 구버전에서 팔라딘을 골라 두고 저장된 상태
  localStorage.setItem('diablo-survivor-best', JSON.stringify({ stage: '지옥의 심연', level: 24, kills: 999, time: '03:00' }));
  return { r1, buy, state: s, keys: Object.keys(localStorage) };
});
note('  localStorage 키: ' + seeded.keys.join(', '));
check('정산·강화 지급', seeded.r1?.ok === true && seeded.buy?.ok === true, JSON.stringify({ r1: seeded.r1?.gold, buy: seeded.buy?.spent ?? seeded.buy }));
const before = seeded.state;
check('계정 기록 저장됨', Object.keys(before.records).length >= 2 && before.gold > 0, `금전 ${before.gold} · 기록 ${Object.keys(before.records).join(',')}`);

await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(400);
const after = await js(() => ({
  state: window.__ds.account.state(),
  selected: window.__ds.content.summary().selected,
  cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero),
  sel: document.querySelector('#hero-list .hero-card.sel')?.dataset.hero,
  best: localStorage.getItem('diablo-survivor-best'),
}));
check('재접속 후 로그인·금전 유지', after.state.loggedIn && after.state.id === before.id && after.state.gold === before.gold, `${after.state.gold} / ${before.gold}`);
check(
  '영구 강화 유지',
  JSON.stringify(after.state.upgrades) === JSON.stringify(before.upgrades),
  JSON.stringify(after.state.upgrades),
);
check(
  '스테이지·난이도 기록·승리 유지',
  JSON.stringify(after.state.records) === JSON.stringify(before.records),
  `${Object.keys(after.state.records).length}개 스테이지`,
);
check('저장된 비활성 직업 선택 → 활성 직업 fallback', after.selected === 'amazon' && after.sel === 'amazon', `selected ${after.selected} / card ${after.sel}`);
check('fallback 후에도 카드 3장', after.cards.length === 3, after.cards.join(','));
check('게스트 최고 기록 보존', /지옥의 심연/.test(after.best || ''), String(after.best));
const sessionSave = await js(() => {
  const keys = Object.keys(localStorage);
  return { keys, hasRunSave: keys.some((k) => /run|session-progress|resume|ingame|session_?game/i.test(k) && !/diablo_survivor_v22_session/.test(k)) };
});
check('진행 중 게임 저장 기능 없음(세션 복원 키 미존재)', sessionSave.hasRunSave === false, sessionSave.keys.join(','));
note('  계정 세션 키(diablo_survivor_v22_session) 외에 진행 중 판을 저장하는 키는 없다 → 비활성 직업·무기가 섞인 저장 세션도 존재하지 않는다.');

// ---------- G. 재활성화(플래그) ----------
note('\n========== G. enabled 플래그 재활성화 ==========');
const react = await js(() => window.__ds.content.reactivate());
check(
  'reactivate(팔라딘·네크로맨서) → 5종 목록 복구',
  JSON.stringify(react) === JSON.stringify(['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer']),
  JSON.stringify(react),
);
const on = await js(() => {
  const r = window.__ds.content.testMode(true);
  const sum = window.__ds.content.summary();
  return {
    r,
    mode: sum.mode,
    activeHeroes: sum.heroes.filter((x) => x.active).length,
    activeWeapons: sum.weapons.filter((x) => x.active).length,
    cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero),
    paladinSkills: window.__ds.heroSkills('paladin').length,
  };
});
check('testMode(all) → 직업 5종·무기 26종 활성(비활성 4종은 all에서도 차단)', on.mode === 'all' && on.activeHeroes === 5 && on.activeWeapons === 26, `${on.mode} hero ${on.activeHeroes} / weapon ${on.activeWeapons}`);
check('재활성화 시 홈 카드 5장', on.cards.length === 5, on.cards.join(','));
check('재활성화 시 팔라딘 고유 스킬 4종', on.paladinSkills === 4, String(on.paladinSkills));
const paladinRun = await js(() => {
  window.__ds.ui.selectHero('paladin');
  const sel = window.__ds.content.summary().selected;
  const r = window.__ds.ui.playHero('paladin', 'forest', 'easy');
  const g = window.__ds.game;
  return { sel, r, phase: g.phase, hero: g.hero?.id, weapon: g.getSnapshot().weapons[0]?.id };
});
check('재활성화 시 팔라딘 선택·플레이', paladinRun.sel === 'paladin' && paladinRun.phase === 'playing' && paladinRun.hero === 'paladin' && paladinRun.weapon === 'blessedHammer', JSON.stringify(paladinRun));
const off = await js(() => {
  window.__ds.ui.toHome();
  const r = window.__ds.content.testMode(false);
  const sum = window.__ds.content.summary();
  return { r, mode: sum.mode, selected: sum.selected, cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero) };
});
check('testMode(active) 복귀 → 3종', off.mode === 'active' && off.cards.length === 3, off.cards.join(','));
check('복귀 시 선택 직업 fallback', off.selected === 'amazon', String(off.selected));

// ---------- H. 4해상도 화면 ----------
note('\n========== H. 직업 선택 화면 4해상도 ==========');
const audit = () =>
  js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const q = (s) => document.querySelector(s);
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const vis = (el) => {
      if (!el) return false;
      if (el.closest('.hidden')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0.5 && b.height > 0.5;
    };
    const cards = [...document.querySelectorAll('#hero-list .hero-card')].filter(vis);
    const cr = cards.map(rect);
    const overlaps = [];
    for (let i = 0; i < cr.length; i++) {
      for (let j = i + 1; j < cr.length; j++) {
        const a = cr[i];
        const b = cr[j];
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > 1.5 && oy > 1.5) overlaps.push(`card${i}∩card${j}`);
      }
    }
    const sels = ['.account-bar', '.home-head', '.home-select-label', '.hero-list', '.hero-detail', '.home-arsenal', '.diff-select', '.home-foot'];
    const blocks = sels.map((s) => (q(s) && vis(q(s)) ? { s, el: q(s), r: rect(q(s)) } : null)).filter(Boolean);
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l);
        const oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
        if (ox > 1.5 && oy > 1.5) overlaps.push(`${a.s}∩${b.s}`);
      }
    }
    const lb = rect(q('#hero-list'));
    // 선택 카드는 translateY(-2px) 만큼 떠 있으므로 6px 여유를 둔다
    const outside = cr.filter((r) => r.l < lb.l - 6 || r.r > lb.r + 6 || r.t < lb.t - 6 || r.b > lb.b + 6).length;
    const btn = q('#btn-start');
    const wrapEl = q('.home-wrap');
    if (wrapEl && btn) wrapEl.scrollTop = btn.offsetTop - (wrapEl.clientHeight - btn.offsetHeight) / 2; // 접근성: 스크롤 후 도달 확인
    let start = { ok: false, info: '버튼 미표시' };
    if (btn && vis(btn)) {
      const b = btn.getBoundingClientRect();
      const inWin = b.top >= -1 && b.bottom <= vh + 1 && b.left >= -1 && b.right <= vw + 1;
      const hit = document.elementFromPoint(Math.min(vw - 2, b.left + b.width / 2), Math.min(vh - 2, b.top + b.height / 2));
      start = { ok: inWin && !!hit && (hit === btn || btn.contains(hit)), info: `${Math.round(b.width)}x${Math.round(b.height)} inWin=${inWin}` };
    }
    if (wrapEl) wrapEl.scrollTop = 0;
    const overflow = blocks.filter((x) => x.r.l < -1 || x.r.r > vw + 1).map((x) => x.s);
    const wrap = q('.home-wrap');
    const names = cards.map((c) => c.dataset.hero);
    const rowTops = [...new Set(cr.map((r) => Math.round(r.t / 6)))];
    return {
      vw,
      vh,
      cards: cards.length,
      names,
      overlaps,
      outside,
      start,
      overflow,
      listW: Math.round(lb.w),
      listH: Math.round(lb.h),
      cardW: Math.round(cr[0]?.w || 0),
      cardH: Math.round(cr[0]?.h || 0),
      rows: rowTops.length,
      cols: cr.length / Math.max(1, rowTops.length),
      scrollable: wrap ? Math.round(wrap.scrollHeight - wrap.clientHeight) : -1,
      docW: document.documentElement.scrollWidth,
      sel: q('#hero-list .hero-card.sel')?.dataset.hero,
    };
  });

const VIEWPORTS = [
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '768x700', w: 768, h: 700, mobile: true },
  { name: '1280x800', w: 1280, h: 800, mobile: false },
  { name: '900x500', w: 900, h: 500, mobile: false },
];
const layouts = [];
for (const vp of VIEWPORTS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await js(() => window.__ds.ui.toHome());
  await sleep(350);
  await js(() => {
    const w = document.querySelector('.home-wrap');
    if (w) w.scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await sleep(200);
  const a = await audit();
  const p = await shot(`home-${vp.name}`);
  a.shot = p;
  layouts.push(a);
  note(
    `  ${vp.name}: 카드 ${a.cards}장(${a.cols}열×${a.rows}행 ${a.cardW}×${a.cardH}) 목록 ${a.listW}×${a.listH} · 겹침 ${a.overlaps.length} · 목록밖 ${a.outside} · 가로넘침 ${a.overflow.length} · 스크롤여유 ${a.scrollable}px`,
  );
  check(`${vp.name} 카드 3장`, a.cards === 3 && a.names.join(',') === 'amazon,sorceress,barbarian', a.names.join(','));
  check(`${vp.name} 겹침 0건`, a.overlaps.length === 0, a.overlaps.join(','));
  check(`${vp.name} 카드 목록 밖 이탈 0건`, a.outside === 0);
  check(`${vp.name} 가로 넘침 0건`, a.overflow.length === 0 && a.docW <= a.vw + 1, `${a.docW}/${a.vw}`);
  check(`${vp.name} 시작 버튼 도달`, a.start.ok, a.start.info);
  check(`${vp.name} 선택 카드 표시`, a.sel === 'amazon', String(a.sel));
}

// 선택 카드 시각 확인용 스크린샷(소서리스)
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await js(() => {
  window.__ds.ui.toHome();
  document.querySelector('#hero-list .hero-card[data-hero="sorceress"]').click();
});
await sleep(300);
await shot('home-1280x800-sorceress');
await js(() => window.__ds.ui.toHome());

// ---------- I. 시작 버튼 → 전장 선택 ----------
note('\n========== I. 시작 버튼 · 콘솔 ==========');
const startFlow = await js(() => {
  document.querySelector('#btn-start').click();
  return {
    stage: !document.querySelector('#screen-stage').classList.contains('hidden'),
    homeHidden: document.querySelector('#screen-home').classList.contains('hidden'),
    line: document.querySelector('#stage-hero-line')?.textContent.trim(),
  };
});
await sleep(250);
check('시작 버튼 → 전장 선택 화면', startFlow.stage && startFlow.homeHidden, startFlow.line);
await js(() => window.__ds.ui.toHome());
await sleep(200);
check('콘솔 오류·경고 0건', logs.length === 0, logs.slice(0, 4).join(' | '));

// ---------- 요약 ----------
const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(`${OUT}/verify-report.txt`, lines.join('\n'));
fs.writeFileSync(
  `${OUT}/verify-report.json`,
  JSON.stringify({ version: await js(() => window.__ds.version), summary: summary0, layouts, evoMatrix, cardLog, logs, pass, fail }, null, 2),
);
console.log(`보고서: ${OUT}/verify-report.txt`);

await browser.close();
server.close();
if (fail > 0) process.exitCode = 1;
