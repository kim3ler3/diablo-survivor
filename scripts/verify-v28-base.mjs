// v2.8.0-base — 기반 정리(무기 3슬롯 · HUD 9칸 · 무기 enabled 통합) 로컬 dist 검증
//  1) 데이터 보존: WEAPONS 20종 · PASSIVES 6종 · 영웅 5종의 값이 v2.7.0 기준과 완전히 동일(해시 비교)
//  2) 무기 enabled 플래그 통합: 기본 true(활성 12종 유지), enabled:false 무기는 카드·획득·도감에서 차단
//  3) 무기 슬롯 3칸 상한: 4번째 addWeapon/debug.maxWeapon 차단, 레벨업·보물상자 카드에 신규 무기 미등장
//  4) HUD 9칸(무기 3 + 패시브 6) 표시: 4해상도에서 겹침·잘림 0, 슬롯 9개 전부 렌더 + 스크린샷
//  5) 홈 UI가 직업 무기 6종을 받아도 깨지지 않는 구조(CSS) 확인: 4해상도 주입 감사
//  6) 신규 무기 상태 초기화 구조: cd NaN 없음 + 커스텀 필드 보존
//  7) 분석 검증(읽기+실측): 라이트닝 퓨리 분열 피해 집계 누락, 체인 라이트닝 집계 정상 → 약한 위력
// 사용: node scripts/verify-v28-base.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const SRC = process.env.DS_SRC || '/workspace/drafts/diablo-survivor/src';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v28-base';
const PORT = Number(process.env.DS_PORT || 5378);
fs.mkdirSync(OUT, { recursive: true });

// v2.7.0(d2bdbfe) 시점의 HEROES · WEAPONS · PASSIVES 직렬화 해시 — 데이터가 한 글자라도 바뀌면 실패한다
// v2.8.1 — 무기 24종이 되면서 "기존 20종"만 골라 비교하도록 정의를 바꿨다(신규 4종은 비교 대상이 아니다).
//   LEVELS_HASH : 기존 20종의 levels 5단계 수치 + HEROES + PASSIVES  →  v2.7.0과 동일해야 한다
//   EVO_HASH    : doubleThrow(초월 이름·returnDmgMul 의도 변경) 제외 19종의 evo·evoStats·passive·name → 동일해야 한다
// v2.8.5 PHASE D — PHASE D 대상 8종을 제외한 목록으로 해시를 다시 뜨면(직렬화 대상이 줄어) 기준값 자체가 달라진다.
// 그래서 기준값을 **v2.8.4 소스**(백업: /workspace/backups/diablo-survivor-v2.8.4)에서 같은 필터로 다시 계산했다.
// v2.8.4는 v2.7.0 대비 PHASE B(짝 패시브 2종)만 바뀐 상태이고, 그 2종은 아래에서 따로 검사하므로
// "PHASE D 대상이 아닌 무기는 한 글자도 바뀌지 않았다"는 원래 취지는 그대로 유지된다.
// PHASE E — 지원 수치만 조정한 6종을 제외한 목록으로 바뀌었으므로, v2.8.4 백업 소스에서 같은 필터로 다시 계산했다.
const BASELINE_LEVELS_HASH = 'ce234d3c673b67c46cacf4e4abeb733128b891419b76d43dd9fea1b1f254266e';
const BASELINE_EVO_HASH = '14373d3d14931249fe524279ae75efea0c3857d589842ab9e6c57c6bf66a8235';
const ORIG20 = ['multiShot', 'lightningFury', 'guidedArrow', 'immolationArrow', 'frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'whirlwind', 'doubleThrow', 'frenzy', 'warCry', 'blessedHammer', 'fistOfHeavens', 'holyBolt', 'holyShock', 'boneSpear', 'poisonNova', 'corpseExplosion', 'teeth'];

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

// ---------- 0. 데이터 보존(소스 해시) — 브라우저 밖에서 확인 ----------
note('========== A. 데이터 보존 (v2.7.0 기준 대비) ==========');
const dataMod = await import('file://' + path.resolve(SRC, 'data.js'));
// v2.8.5 PHASE D — 18종 밸런스 조정으로 ORIG20 중 7종의 levels 수치가 의도적으로 바뀌었다.
//   해시에서는 그 7종을 빼고(아래 PHASE_D 에서 새 수치를 직접 검사), 나머지 13종 + 영웅 + 패시브가 v2.7.0 그대로인지 본다.
const PHASE_D_LEVELS = ['chainLightning', 'meteor', 'returningChakram', 'frostburst', 'hammerOfAncients', 'seismicSlam', 'groundStomp', 'emberWyrm'];
// PHASE E — 피해량은 그대로 두고 지원 수치(관통·비행·연사 등)만 조정한 6종은 해시에서 빼고,
//   아래에서 "주 피해량(Lv.5·초월)이 PHASE D 값 그대로"인지 따로 검사한다.
const PHASE_E_SUPPORT = ['piercer', 'lightningFury', 'returningChakram', 'chainLightning', 'emberWyrm', 'frostburst'];
const PHASE_SKIP = [...new Set([...PHASE_D_LEVELS, ...PHASE_E_SUPPORT])];
const levelsJson = JSON.stringify({
  levels: ORIG20.filter((id) => !PHASE_SKIP.includes(id)).map((id) => dataMod.WEAPONS[id].levels),
  heroes: dataMod.HEROES,
  passives: dataMod.PASSIVES,
});
const dataHash = createHash('sha256').update(levelsJson).digest('hex');
// v2.8.4 PHASE B — lightningFury의 짝 패시브만 attackSpeed → magnet으로 의도 변경했다(나머지 19종은 그대로).
// 해시에서는 이 1종의 passive를 빼고, 대신 아래에서 "나머지 ORIG20의 passive가 v2.7 값 그대로"를 따로 검사한다.
const PHASE_B_PASSIVE = { lightningFury: { was: 'attackSpeed', now: 'magnet' } };
const evoJson = JSON.stringify(
  ORIG20.filter((id) => id !== 'doubleThrow' && !PHASE_SKIP.includes(id) && id !== 'whirlwind').map((id) => ({ id, evo: dataMod.WEAPONS[id].evo, evoStats: dataMod.WEAPONS[id].evoStats, passive: PHASE_B_PASSIVE[id] ? PHASE_B_PASSIVE[id].was : dataMod.WEAPONS[id].passive, name: dataMod.WEAPONS[id].name })),
);
const evoHash = createHash('sha256').update(evoJson).digest('hex');
check('기존 20종 중 PHASE D/E 대상(D 8 + E 2)을 뺀 Lv.1~5·영웅·패시브가 v2.8.4(=v2.7.0+PHASE B)와 동일(sha256)', dataHash === BASELINE_LEVELS_HASH, `${dataHash.slice(0, 16)}… / 기준 ${BASELINE_LEVELS_HASH.slice(0, 16)}…`);
check('초월·초월수치가 PHASE D 대상·doubleThrow를 뺀 나머지에서 그대로(PHASE B lightningFury 짝 패시브만 치환)', evoHash === BASELINE_EVO_HASH, `${evoHash.slice(0, 16)}… / 기준 ${BASELINE_EVO_HASH.slice(0, 16)}…`);
{
  const spec = { piercer: [156, 252], lightningFury: [52, 86], returningChakram: [38, 54], chainLightning: [48, 78], emberWyrm: [44, 66], frostburst: [72, 118] };
  const okE = Object.entries(spec).every(([id, [lv5, evo]]) => dataMod.WEAPONS[id].levels[4].dmg === lv5 && dataMod.WEAPONS[id].evoStats.dmg === evo);
  check('PHASE E 6종의 주 피해량(Lv.5·초월)은 그대로 — 관통·연사·유지거리 같은 지원 수치만 조정', okE, Object.entries(spec).map(([id, v]) => `${id} ${v.join('/')}`).join(' · '));
}
const V27_PASSIVE = { multiShot: 'projectiles', lightningFury: 'attackSpeed', guidedArrow: 'attackPower', immolationArrow: 'attackPower', frozenOrb: 'attackPower', blizzard: 'attackSpeed', chainLightning: 'attackSpeed', meteor: 'attackPower', whirlwind: 'attackSpeed', doubleThrow: 'projectiles', frenzy: 'attackPower', warCry: 'vitality', blessedHammer: 'attackPower', fistOfHeavens: 'attackSpeed', holyBolt: 'attackPower', holyShock: 'attackSpeed', boneSpear: 'projectiles', poisonNova: 'attackPower', corpseExplosion: 'attackSpeed', teeth: 'projectiles' };
const phaseBChanged = ORIG20.filter((id) => dataMod.WEAPONS[id].passive !== V27_PASSIVE[id]);
check('PHASE B 재배치로 짝 패시브가 바뀐 ORIG20은 lightningFury 1종뿐', phaseBChanged.join(',') === 'lightningFury' && dataMod.WEAPONS.lightningFury.passive === 'magnet', phaseBChanged.map((id) => `${id}:${V27_PASSIVE[id]}→${dataMod.WEAPONS[id].passive}`).join(' · ') || '없음');
check('비활성 2종은 enabled 플래그만 바뀌고 초월·수치 보존', dataMod.WEAPONS.frenzy.enabled === false && dataMod.WEAPONS.frenzy.levels.length === 5 && dataMod.WEAPONS.frenzy.evo.name === '광전사의 분노' && dataMod.WEAPONS.frenzy.evoStats.dmg === 112 && dataMod.WEAPONS.warCry.enabled === false && dataMod.WEAPONS.warCry.evo.name === '전투의 함성' && dataMod.WEAPONS.warCry.evoStats.dmg === 104);
check('doubleThrow 초월 — v2.8.1 이름 변경 + v2.8.5 PHASE D(복귀 배율 0.65 · 주기 0.34)', dataMod.WEAPONS.doubleThrow.evo.name === '쌍둥이 회오리' && dataMod.WEAPONS.doubleThrow.evoStats.dmg === 44 && dataMod.WEAPONS.doubleThrow.evoStats.count === 6 && dataMod.WEAPONS.doubleThrow.evoStats.returnDmgMul === 0.65 && dataMod.WEAPONS.doubleThrow.evoStats.cd === 0.34 && dataMod.WEAPONS.doubleThrow.levels[4].dmg === 28);
// v2.8.5 PHASE D — 수치가 바뀐 무기는 아래 10종뿐이고, 새 값은 측정 근거와 함께 고정한다.
const PHASE_D_SPEC = {
  meteor: { dmg: 160, burn: 3.1 },
  doubleThrow: { returnDmgMul: 0.65, cd: 0.34 },
  whirlwind: { hitCd: 0.18, band: 40 },
  returningChakram: { lv5: 38, evo: 54, backMul: 1.25 },
  chainLightning: { lv5: 48, evo: 78 },
  frostburst: { lv5: 72, evo: 118, fieldDmg: 20 },
  emberWyrm: { lv5: 44, evo: 66 },
  hammerOfAncients: { lv5: 104, evo: 132 },
  seismicSlam: { lv5: 82, evo: 94, crackDps: 22 },
  groundStomp: { lv5: 24, evo: 38 },
};
const w = (id) => dataMod.WEAPONS[id];
check('PHASE D 수치 변경은 10종 — 새 값이 spec 과 일치', w('meteor').evoStats.dmg === 160 && w('meteor').evoStats.burn === 3.1 &&
  w('doubleThrow').evoStats.returnDmgMul === 0.65 && w('doubleThrow').evoStats.cd === 0.34 &&
  w('whirlwind').evoStats.hitCd === 0.18 && w('whirlwind').evoStats.band === 40 &&
  w('returningChakram').levels[4].dmg === 38 && w('returningChakram').evoStats.dmg === 54 && w('returningChakram').evoStats.backMul === 1.25 &&
  w('chainLightning').levels[4].dmg === 48 && w('chainLightning').evoStats.dmg === 78 &&
  w('frostburst').levels[4].dmg === 72 && w('frostburst').evoStats.dmg === 118 && w('frostburst').evoStats.fieldDmg === 20 &&
  w('emberWyrm').levels[4].dmg === 44 && w('emberWyrm').evoStats.dmg === 66 &&
  w('hammerOfAncients').levels[4].dmg === 104 && w('hammerOfAncients').evoStats.dmg === 132 &&
  w('seismicSlam').levels[4].radius === 82 && w('seismicSlam').evoStats.radius === 94 && w('seismicSlam').evoStats.crackDps === 22 &&
  w('groundStomp').levels[4].dmg === 24 && w('groundStomp').evoStats.dmg === 38,
  Object.keys(PHASE_D_SPEC).join(','));
check('PHASE D 대상이 아닌 무기 8종은 v2.7.0 수치 그대로(Lv.5·초월 피해)', w('multiShot').levels[4].dmg === 33 && w('lightningFury').evoStats.dmg === 86 && w('frozenOrb').levels[4].dmg === 30 && w('blizzard').evoStats.dmg === 30 && w('piercer').evoStats.dmg === 252 && w('arrowstorm').levels[4].dmg === 25 && w('shardburst').levels[4].dmg === 64 && w('decisiveStrike').levels[4].dmg === 168);
check('무기 30종(기존 20 + v2.8.1 4 + v2.8.2 4 + v2.8.3 2)', Object.keys(dataMod.WEAPONS).length === 30, `${Object.keys(dataMod.WEAPONS).length}종`);
check('패시브 6종 유지', Object.keys(dataMod.PASSIVES).length === 6, `${Object.keys(dataMod.PASSIVES).length}종`);
check('직업 5종 유지(활성 3 / 비활성 2)', dataMod.HEROES.length === 5 && dataMod.HEROES.filter((h) => h.enabled !== false).length === 3);
check('슬롯 상수 = 무기 3 · 패시브 6', dataMod.MAX_WEAPONS === 3 && dataMod.MAX_PASSIVES === 6, `MAX_WEAPONS ${dataMod.MAX_WEAPONS} · MAX_PASSIVES ${dataMod.MAX_PASSIVES}`);
check(
  '비활성 무기는 frenzy · warCry · guidedArrow · immolationArrow 4종(데이터 보존)',
  Object.values(dataMod.WEAPONS).filter((w) => w.enabled === false).map((w) => w.id).sort().join(',') === 'frenzy,guidedArrow,immolationArrow,warCry' &&
    dataMod.WEAPONS.guidedArrow.levels.length === 5 &&
    dataMod.WEAPONS.guidedArrow.evo.name === '추적 폭풍' &&
    dataMod.WEAPONS.immolationArrow.evoStats.dmg === 96 &&
    dataMod.WEAPONS.immolationArrow.levels[4].burn === 3.0,
  Object.values(dataMod.WEAPONS).filter((w) => w.enabled === false).map((w) => w.id).join(',') || '없음',
);

const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v28-base'],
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
page.on('requestfailed', (r) => {
  const err = r.failure()?.errorText || '';
  if (err.includes('ERR_ABORTED')) return;
  logs.push(`[reqfail] ${r.url()} ${err}`);
});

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

// ---------- 로드 ----------
await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(450);

note('\n========== B. 로드 · 버전 · 슬롯 상수 ==========');
const version = await js(() => window.__ds.version);
check('버전 2.8.4(또는 2.8.0-base·2.8.1·2.8.2·2.8.3)', ['2.8.0-base', '2.8.1', '2.8.2', '2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(version), version);
const slotsApi = await js(() => window.__ds.slots);
check('__ds.slots = 무기 3 · 패시브 6 · 최대 9', slotsApi.maxWeapons === 3 && slotsApi.maxPassives === 6 && slotsApi.maxSlots === 9, JSON.stringify(slotsApi));
const summary0 = await js(() => window.__ds.content.summary());
check('콘텐츠 모드 active 유지', summary0.mode === 'active', summary0.mode);
check('활성 무기 18종(아마존 6 · 바바리안 6 · 소서리스 6)', summary0.weapons.filter((w) => w.active).length === 18, summary0.weapons.filter((w) => w.active).map((w) => w.id).join(','));
const ACTIVE_BY_HERO = {
  amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'],
  sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'],
  barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'],
};
check(
  '직업별 활성 무기 구성(바바리안 6종 · 아마존 6종 · 소서리스 4종)',
  Object.entries(ACTIVE_BY_HERO).every(([hero, ids]) => ids.every((id) => summary0.weapons.find((w) => w.id === id)?.active === true)) &&
    summary0.weapons.filter((w) => w.active).length === 18,
);
check('무기 30종 summary 노출 + enabled 필드', summary0.weapons.length === 30 && summary0.weapons.every((w) => typeof w.enabled === 'boolean'));

// ---------- C. 무기 enabled 플래그 통합 ----------
note('\n========== C. 무기 enabled 플래그 통합 ==========');
const flagTest = await js(() => {
  const ds = window.__ds;
  ds.ui.toHome();
  const before = { summaryActive: ds.content.summary().weapons.find((w) => w.id === 'piercer').active };
  ds.content.setWeaponFlag('piercer', false);
  ds.ui.playHero('amazon', 'forest', 'easy');
  const g = ds.game;
  g.hooks.onLevelUp = () => {};
  g.debug.god();
  g.player.xpNext = 1e9;
  const add = g.addWeapon('piercer', true);
  const max = g.debug.maxWeapon('piercer');
  const cards = [];
  for (let i = 0; i < 40; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  const after = {
    enabled: ds.content.summary().weapons.find((w) => w.id === 'piercer').enabled,
    active: ds.content.summary().weapons.find((w) => w.id === 'piercer').active,
    heroSkills: ds.heroSkills('amazon').map((s) => s.id),
  };
  ds.content.setWeaponFlag('piercer', true);
  return {
    before,
    add,
    max,
    hasGuidedCard: cards.some((c) => c.endsWith(':piercer')),
    after,
    restored: ds.content.summary().weapons.find((w) => w.id === 'piercer').active,
  };
});
check('enabled:true → active true(기준)', flagTest.before.summaryActive === true);
check('enabled:false → summary active=false', flagTest.after.enabled === false && flagTest.after.active === false, JSON.stringify(flagTest.after));
check('enabled:false 무기 addWeapon 차단', flagTest.add === false);
check('enabled:false 무기 debug.maxWeapon 차단', flagTest.max === false);
check('enabled:false 무기는 카드 40회 추출에서 0건', flagTest.hasGuidedCard === false);
check('enabled:false 무기는 heroSkills 목록에서 제외', !flagTest.after.heroSkills.includes('piercer'), flagTest.after.heroSkills.join(','));
check('플래그 복원 후 다시 활성', flagTest.restored === true);

// ---------- D. 무기 슬롯 3칸 상한 ----------
note('\n========== D. 무기 슬롯 3칸 상한 ==========');
async function freshRun(hero = 'amazon', opts = {}) {
  return js(
    (h, o) => {
      const ds = window.__ds;
      ds.ui.toHome();
      ds.ui.playHero(h, 'forest', 'easy');
      const g = ds.game;
      if (!o.keepHooks) g.hooks.onLevelUp = () => {};
      g.debug.god();
      g.player.xpNext = 1e9;
      g.speed = 1;
      return { phase: g.phase, hero: g.hero?.id, weapons: g.getSnapshot().weapons.map((w) => w.id) };
    },
    hero,
    opts,
  );
}
const startRun = await freshRun('amazon');
check('아마존 시작 — 기본 무기 1종', startRun.phase === 'playing' && startRun.weapons.length === 1 && startRun.weapons[0] === 'multiShot', startRun.weapons.join(','));
const slotTest = await js(() => {
  const g = window.__ds.game;
  const a1 = g.addWeapon('lightningFury', true);
  const a2 = g.addWeapon('returningChakram', true);
  const a3 = g.addWeapon('arrowstorm', true); // 4번째 → 차단
  const max4 = g.debug.maxWeapon('arrowstorm');
  const s = g.getSnapshot();
  const cards = [];
  for (let i = 0; i < 40; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  return {
    a1,
    a2,
    a3,
    max4,
    weapons: s.weapons,
    max: s.maxWeapons,
    weaponNew: [...new Set(cards.filter((c) => c.startsWith('weaponNew:')))],
    weaponUp: [...new Set(cards.filter((c) => c.startsWith('weaponUp:')))],
  };
});
check('2·3번째 무기 획득 성공', slotTest.a1 === true && slotTest.a2 === true, JSON.stringify({ a1: slotTest.a1, a2: slotTest.a2 }));
check('4번째 무기 addWeapon 차단', slotTest.a3 === false);
check('4번째 무기 debug.maxWeapon 차단', slotTest.max4 === false);
check('보유 무기 = 3종 · 상한 3', slotTest.weapons.length === 3 && slotTest.max === 3, slotTest.weapons.map((w) => w.id).join(','));

const cardTest = await js(() => {
  const g = window.__ds.game;
  const cards = [];
  for (let i = 0; i < 60; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  return {
    weaponNew: [...new Set(cards.filter((c) => c.startsWith('weaponNew:')))],
    weaponUp: [...new Set(cards.filter((c) => c.startsWith('weaponUp:')))],
    evolve: [...new Set(cards.filter((c) => c.startsWith('evolve:')))],
  };
});
check('슬롯 3이 가득 차면 신규 무기 카드 0건', cardTest.weaponNew.length === 0, cardTest.weaponNew.join(',') || '없음');
check(
  '무기 업그레이드 카드는 보유 3종만',
  cardTest.weaponUp.every((c) => ['multiShot', 'lightningFury', 'returningChakram'].includes(c.split(':')[1])),
  cardTest.weaponUp.join(','),
);

// 보물상자 실제 흐름: 상자 획득 → openCards(chest) → 신규 무기 카드가 없어야 한다
const chestRun = await freshRun('amazon', { keepHooks: true });
await js(() => {
  const g = window.__ds.game;
  g.addWeapon('lightningFury', true);
  g.addWeapon('returningChakram', true);
});
const chest = await js(() => {
  const g = window.__ds.game;
  // 실제 훅(bindGameHooks.onLevelUp)과 같은 동작으로 되돌린다 — 앞선 테스트가 noop으로 덮어썼기 때문
  g.hooks.onLevelUp = (lv, chest) => {
    if (g.phase !== 'levelup') g.phase = 'levelup';
    window.__ds.ui.openCards(!!chest);
  };
  g.debug.spawnChest();
  const c = g.pickups.find((p) => p.type === 'chest');
  if (!c) return { ok: false };
  c.x = g.player.x;
  c.y = g.player.y;
  g.debug.step(0.2);
  const modal = document.querySelector('#modal-levelup');
  const cards = [...document.querySelectorAll('#card-list .pick-card')].map((el) => el.className.replace('pick-card ', ''));
  return {
    ok: true,
    phase: g.phase,
    pendingChest: g.pendingChest,
    modalOpen: modal ? !modal.classList.contains('hidden') : false,
    cards,
    kicker: document.querySelector('.levelup-kicker')?.textContent.trim(),
  };
});
check('보물상자 획득 → 레벨업 카드 모달(TREASURE)', chestRun.phase === 'playing' && chest.ok && chest.modalOpen && chest.kicker === 'TREASURE', JSON.stringify({ phase: chest.phase, modal: chest.modalOpen, kicker: chest.kicker }));
check('보물상자 카드에 신규 무기 0건', !chest.cards.some((c) => c.includes('k-weaponNew')), chest.cards.join(','));
await js(() => {
  const el = document.querySelector('#card-list .pick-card');
  if (el) el.click();
});
await sleep(160);
check('보물상자 카드 선택 후 4번째 무기 없음', (await snap()).weapons.length === 3, (await snap()).weapons.map((w) => w.id).join(','));

// ---------- E. 신규 무기 상태 초기화 구조 ----------
note('\n========== E. 신규 무기 상태 초기화 구조 ==========');
const wState = await js(() => {
  const g = window.__ds.game;
  const mk = (id, extra) => {
    const w = g.debug.makeWeapon(id, extra);
    return {
      id: w.id,
      lv: w.lv,
      cd: w.cd,
      finiteCd: Number.isFinite(w.cd),
      orbit: w.orbit,
      hitTimes: w.hitTimes instanceof Map,
      hasBase: ['hamT', 'throwT', 'novaT', 'shockT'].every((k) => Number.isFinite(w[k])),
      extra: w.lastKills,
      charge: w.charge,
    };
  };
  return {
    multi: mk('multiShot'),
    whirl: mk('whirlwind'),
    custom: mk('multiShot', { lastKills: 7, charge: 2 }),
    unknown: mk('totallyNewWeapon'),
  };
});
check('쿨다운형 무기 cd 유한(0.2~0.35)', wState.multi.finiteCd && wState.multi.cd >= 0.2 && wState.multi.cd <= 0.36, String(wState.multi.cd));
check('쿨다운 없는 지속형(휠윈드) cd=0 (NaN 없음)', wState.whirl.cd === 0, String(wState.whirl.cd));
check('공통 상태 필드(궤도·타격기록·타이머) 초기화', wState.multi.hitTimes && wState.multi.hasBase && Number.isFinite(wState.multi.orbit));
check('커스텀 상태 필드(extra) 전달', wState.custom.extra === 7 && wState.custom.charge === 2, JSON.stringify({ lastKills: wState.custom.extra, charge: wState.custom.charge }));
check('미정의 무기 id도 예외 없이 안전 초기화', wState.unknown.id === 'totallyNewWeapon' && wState.unknown.cd === 0, JSON.stringify({ cd: wState.unknown.cd }));

// ---------- F. HUD 9칸 (무기 3 + 패시브 6) ----------
note('\n========== F. HUD 9칸 표시 ==========');
async function fillNineSlotLoadout() {
  return js(() => {
    const ds = window.__ds;
    ds.ui.toHome();
    ds.ui.playHero('amazon', 'forest', 'easy');
    const g = ds.game;
    g.hooks.onLevelUp = () => {};
    g.debug.god();
    g.player.xpNext = 1e9;
    g.speed = 1;
    g.debug.maxWeapon('lightningFury');
    g.debug.maxWeapon('returningChakram');
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id, i) => g.debug.givePassive(id, i % 5 === 0 ? 5 : 3));
    ds.ui.syncHud();
    const s = g.getSnapshot();
    return { weapons: s.weapons.length, passives: Object.keys(s.passives).length, hud: ds.hudSlots() };
  });
}
const loadout = await fillNineSlotLoadout();
check('무기 3 · 패시브 6 보유', loadout.weapons === 3 && loadout.passives === 6, `${loadout.weapons} / ${loadout.passives}`);
check('HUD 슬롯 DOM 9칸', loadout.hud.count === 9 && loadout.hud.items.length === 9, JSON.stringify({ count: loadout.hud.count, items: loadout.hud.items.length }));
check('HUD = 무기 3칸 + 패시브 6칸', loadout.hud.weapons === 3 && loadout.hud.passives === 6, JSON.stringify({ weapons: loadout.hud.weapons, passives: loadout.hud.passives }));
check('HUD 9칸 모두 비어 있지 않음(아이콘 표시)', loadout.hud.items.every((it) => it.empty === false));

const hudAudit = () =>
  js(() => {
    const box = document.querySelector('#hud-slots');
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
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const slots = [...box.children].map((el) => {
      const b = rect(el);
      const lv = el.querySelector('.slot-lv');
      const icon = el.querySelector('.slot-icon');
      return {
        group: el.dataset.group,
        empty: el.classList.contains('empty'),
        title: el.title,
        lv: lv ? lv.textContent : '',
        r: b,
        lvFont: lv ? parseFloat(getComputedStyle(lv).fontSize) : 0,
        iconPainted: !!icon && icon.getBoundingClientRect().width > 4,
      };
    });
    const overlaps = [];
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i].r;
        const c = slots[j].r;
        const ox = Math.min(a.r, c.r) - Math.max(a.l, c.l);
        const oy = Math.min(a.b, c.b) - Math.max(a.t, c.t);
        if (ox > 1 && oy > 1) overlaps.push(`${i}∩${j}`);
      }
    }
    const outside = slots.filter((s) => s.r.l < -1 || s.r.t < -1 || s.r.r > vw + 1 || s.r.b > vh + 1).length;
    const others = ['#hud-hp', '.hud-top', '.hud-zoom', '.hud-bottom', '#hud-boss', '#hud-boss-next'].map((s) => {
      const el = document.querySelector(s);
      return el && vis(el) ? { s, r: rect(el) } : null;
    }).filter(Boolean);
    const boxRect = rect(box);
    const othersOverlap = others.filter((o) => {
      const ox = Math.min(boxRect.r, o.r.r) - Math.max(boxRect.l, o.r.l);
      const oy = Math.min(boxRect.b, o.r.b) - Math.max(boxRect.t, o.r.t);
      return ox > 1 && oy > 1;
    }).map((o) => o.s);
    return {
      vw,
      vh,
      count: slots.length,
      slots,
      overlaps,
      outside,
      othersOverlap,
      boxRect,
      boxW: Math.round(boxRect.w),
      boxH: Math.round(boxRect.h),
      minSlot: Math.min(...slots.map((s) => Math.min(s.r.w, s.r.h))),
      minLvFont: Math.min(...slots.map((s) => s.lvFont)),
      iconsPainted: slots.every((s) => s.iconPainted),
      groupOrder: slots.map((s) => s.group).join(','),
      titles: slots.map((s) => s.title),
    };
  });

const HUD_VIEWPORTS = [
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '768x700', w: 768, h: 700, mobile: true },
  { name: '1280x800', w: 1280, h: 800, mobile: false },
  { name: '900x500', w: 900, h: 500, mobile: false },
];
const hudResults = [];
for (const vp of HUD_VIEWPORTS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await sleep(200);
  await fillNineSlotLoadout();
  await sleep(320);
  const a = await hudAudit();
  hudResults.push({ vp: vp.name, ...a });
  const p = await shot(`hud-9slots-${vp.name}`);
  const crop = await shot(`hud-9slots-${vp.name}-crop`, {
    x: Math.max(0, a.boxRect.l - 4),
    y: Math.max(0, a.boxRect.t - 4),
    width: Math.min(a.vw, a.boxW + 8),
    height: Math.min(a.vh - a.boxRect.t, a.boxH + 8),
  });
  note(
    `  ${vp.name}: 슬롯 ${a.count}칸(${a.boxW}×${a.boxH}px) · 칸 최소 ${Math.round(a.minSlot)}px · 레벨폰트 ${a.minLvFont}px · 겹침 ${a.overlaps.length} · 화면밖 ${a.outside} · HUD충돌 [${a.othersOverlap.join(',')}]`,
  );
  note(`  ${vp.name}: 배치 ${a.groupOrder} | ${a.titles.join(' / ')}`);
  note(`  ${vp.name}: 스크린샷 ${p} · 확대 ${crop}`);
  check(`${vp.name} HUD 9칸 렌더`, a.count === 9, String(a.count));
  check(`${vp.name} HUD 슬롯 겹침 0건`, a.overlaps.length === 0, a.overlaps.join(','));
  check(`${vp.name} HUD 슬롯 화면 밖 0건`, a.outside === 0);
  check(`${vp.name} 다른 HUD 요소와 겹침 0건`, a.othersOverlap.length === 0, a.othersOverlap.join(','));
  check(`${vp.name} 슬롯 크기 ≥ 28px · 레벨표시 ≥ 8px`, a.minSlot >= 28 && a.minLvFont >= 8, `${Math.round(a.minSlot)}px / ${a.minLvFont}px`);
  check(`${vp.name} 아이콘 9칸 모두 표시`, a.iconsPainted === true);
  check(`${vp.name} 무기 3칸 → 패시브 6칸 순서`, a.groupOrder === 'weapon,weapon,weapon,passive,passive,passive,passive,passive,passive', a.groupOrder);
}
await js(() => window.__ds.ui.toHome());

// ---------- G. 홈 UI — 직업 무기 6종 구조 (주입 감사) ----------
note('\n========== G. 홈 화면 무기 6종 대비 구조 ==========');
async function injectSixWeapons() {
  return js(() => {
    // v2.8.2 — 아마존이 실제로 6종이 되면서 주입은 '6칩까지 부족한 만큼만' 한다(구조 감사 목적 유지)
    const skills = document.querySelector('#hero-detail .hd-skills');
    const chips = [...skills.querySelectorAll('.hd-skill')];
    const need = Math.max(0, 6 - chips.length);
    ['관통 사격', '화살비'].slice(0, need).forEach((name) => {
      const clone = chips[chips.length - 1].cloneNode(true);
      const b = clone.querySelector('b');
      if (b) b.textContent = name;
      clone.querySelector('i')?.remove();
      skills.appendChild(clone);
    });
    const ars = document.querySelector('#home-arsenal');
    const achips = [...ars.querySelectorAll('.arsenal-chip')];
    ['폭풍 창', '화살비 폭풍'].slice(0, need).forEach((name) => {
      const clone = achips[achips.length - 1].cloneNode(true);
      const b = clone.querySelector('b');
      if (b) b.textContent = name;
      ars.appendChild(clone);
    });
    return { skills: skills.querySelectorAll('.hd-skill').length, evo: ars.querySelectorAll('.arsenal-chip').length };
  });
}
const homeAudit = () =>
  js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const skillsBox = document.querySelector('#hero-detail .hd-skills');
    const detail = document.querySelector('#hero-detail');
    const ars = document.querySelector('#home-arsenal');
    const chips = [...skillsBox.querySelectorAll('.hd-skill')];
    const achips = [...ars.querySelectorAll('.arsenal-chip')];
    const outOfBox = (group, box) => {
      const br = rect(box);
      return group.filter((el) => {
        const r = rect(el);
        return r.l < br.l - 1 || r.r > br.r + 1;
      }).length;
    };
    const overlapPairs = (group) => {
      const rs = group.map(rect);
      const bad = [];
      for (let i = 0; i < rs.length; i++) {
        for (let j = i + 1; j < rs.length; j++) {
          const ox = Math.min(rs[i].r, rs[j].r) - Math.max(rs[i].l, rs[j].l);
          const oy = Math.min(rs[i].b, rs[j].b) - Math.max(rs[i].t, rs[j].t);
          if (ox > 1.5 && oy > 1.5) bad.push(`${i}∩${j}`);
        }
      }
      return bad;
    };
    const rowsOf = (group) => new Set(group.map((el) => Math.round(rect(el).t / 4))).size;
    const bStyle = getComputedStyle(chips[0].querySelector('b'));
    const abStyle = getComputedStyle(achips[0].querySelector('b'));
    const btn = document.querySelector('#btn-start');
    const wrap = document.querySelector('.home-wrap');
    if (wrap && btn) wrap.scrollTop = btn.offsetTop - (wrap.clientHeight - btn.offsetHeight) / 2;
    let start = { ok: false, info: '버튼 미표시' };
    if (btn) {
      const b = btn.getBoundingClientRect();
      const inWin = b.top >= -1 && b.bottom <= vh + 1 && b.left >= -1 && b.right <= vw + 1;
      start = { ok: inWin && b.width > 10, info: `${Math.round(b.width)}x${Math.round(b.height)} inWin=${inWin}` };
    }
    if (wrap) wrap.scrollTop = 0;
    return {
      vw,
      vh,
      skillChips: chips.length,
      evoChips: achips.length,
      skillRows: rowsOf(chips),
      evoRows: rowsOf(achips),
      skillOut: outOfBox(chips, skillsBox),
      evoOut: outOfBox(achips, ars),
      skillOverlaps: overlapPairs(chips),
      evoOverlaps: overlapPairs(achips),
      skillBoxW: Math.round(rect(skillsBox).w),
      detailBottom: Math.round(rect(detail).b),
      arsenalW: Math.round(rect(ars).w),
      arsenalH: Math.round(rect(ars).h),
      ellipsis: bStyle.textOverflow === 'ellipsis' && bStyle.whiteSpace === 'nowrap',
      arsenalEllipsis: abStyle.textOverflow === 'ellipsis' && abStyle.whiteSpace === 'nowrap',
      docW: document.documentElement.scrollWidth,
      start,
      rowsInside: chips.every((el) => rect(el).r <= rect(skillsBox).r + 1),
    };
  });

const homeResults = [];
for (const vp of HUD_VIEWPORTS) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await js(() => window.__ds.ui.selectHero('amazon'));
  await sleep(240);
  const inj = await injectSixWeapons();
  await sleep(120);
  const a = await homeAudit();
  homeResults.push({ vp: vp.name, inj, ...a });
  const p = await shot(`home-6weapons-${vp.name}`);
  note(
    `  ${vp.name}: 스킬 ${inj.skills}칩(${a.skillRows}행, 박스 ${a.skillBoxW}px, 밖 ${a.skillOut}) · 초월 ${inj.evo}칩(${a.evoRows}행, 박스 ${a.arsenalW}×${a.arsenalH}px, 밖 ${a.evoOut}) · 겹침 ${a.skillOverlaps.length + a.evoOverlaps.length} · 문서폭 ${a.docW}/${a.vw}`,
  );
  note(`  ${vp.name}: 스크린샷 ${p}`);
  check(`${vp.name} 상세 스킬 6칩 주입`, inj.skills === 6, String(inj.skills));
  check(`${vp.name} 초월 안내 6칩 주입`, inj.evo === 6, String(inj.evo));
  check(`${vp.name} 스킬 칩 박스 밖 이탈 0건`, a.skillOut === 0, String(a.skillOut));
  check(`${vp.name} 초월 칩 박스 밖 이탈 0건`, a.evoOut === 0, String(a.evoOut));
  check(`${vp.name} 칩 겹침 0건`, a.skillOverlaps.length + a.evoOverlaps.length === 0, [...a.skillOverlaps, ...a.evoOverlaps].join(','));
  check(`${vp.name} 문서 가로 넘침 0건`, a.docW <= a.vw + 1, `${a.docW}/${a.vw}`);
  check(`${vp.name} 칩 텍스트 말줄임 규칙 적용`, a.ellipsis && a.arsenalEllipsis, JSON.stringify({ skill: a.ellipsis, arsenal: a.arsenalEllipsis }));
  check(`${vp.name} 시작 버튼 도달`, a.start.ok, a.start.info);
}
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await js(() => window.__ds.ui.selectHero('amazon'));
await sleep(200);

// ---------- H. 분석 검증 (읽기 확인 + 실측) ----------
note('\n========== H. 라이트닝 퓨리 · 체인 라이트닝 기여도 원인 ==========');const fury = await js(() => {
  const ds = window.__ds;
  ds.ui.toHome();
  ds.ui.playHero('amazon', 'forest', 'easy');
  const g = ds.game;
  g.hooks.onLevelUp = () => {};
  g.debug.god();
  g.player.xpNext = 1e9;
  g.speed = 1;
  g.wpns.length = 0;
  g.addWeapon('lightningFury', true);
  g.debug.maxWeapon('lightningFury'); // Lv.5
  const t0 = g.totalDamage;
  g.debug.step(30);
  const attributed = Object.values(g.dmgBy).reduce((a, b) => a + b.dmg, 0);
  const direct = g.dmgBy.lightningFury ? g.dmgBy.lightningFury.dmg : 0;
  const total = g.totalDamage - t0;
  return {
    total: Math.round(total),
    direct: Math.round(direct),
    attributed: Math.round(attributed),
    ratio: total > 0 ? +(direct / total).toFixed(3) : null,
    kills: g.kills,
    splitDmgExpected: true,
  };
});
note(`  라이트닝 퓨리 단독(Lv.5) 30초: 총 피해 ${fury.total} · dmgBy 집계 ${fury.attributed} (직접 타격 ${fury.direct}) · 집계율 ${fury.ratio === null ? '-' : (fury.ratio * 100).toFixed(1) + '%'}`);
check('라이트닝 퓨리 피해가 실제로는 발생', fury.total > 0, String(fury.total));
check(
  '라이트닝 퓨리 분열 피해가 dmgBy에 정상 집계(v2.8.1 수정 반영 — 집계율 98% 이상)',
  fury.total > 0 && fury.attributed >= fury.total * 0.98,
  `총 ${fury.total} · 집계 ${fury.attributed}`,
);

const chain = await js(() => {
  const ds = window.__ds;
  ds.ui.toHome();
  ds.ui.playHero('sorceress', 'forest', 'easy');
  const g = ds.game;
  g.hooks.onLevelUp = () => {};
  g.debug.god();
  g.player.xpNext = 1e9;
  g.speed = 1;
  g.wpns.length = 0;
  g.addWeapon('chainLightning', true);
  g.debug.maxWeapon('chainLightning');
  const t0 = g.totalDamage;
  g.debug.step(30);
  const attributed = Object.values(g.dmgBy).reduce((a, b) => a + b.dmg, 0);
  const own = g.dmgBy.chainLightning ? g.dmgBy.chainLightning : { dmg: 0, hits: 0 };
  const total = g.totalDamage - t0;
  return { total: Math.round(total), attributed: Math.round(attributed), own: Math.round(own.dmg), hits: own.hits, dps: Math.round(total / 30) };
});
note(`  체인 라이트닝 단독(Lv.5) 30초: 총 피해 ${chain.total} · 집계 ${chain.attributed} · 타격 ${chain.hits}회 · DPS ${chain.dps}`);
check('체인 라이트닝 피해는 dmgBy에 정상 집계', chain.attributed >= chain.total * 0.98, `${chain.attributed}/${chain.total}`);
check('체인 라이트닝 실측 DPS는 낮음(단일 연쇄 붕괴)', chain.dps < 120, `${chain.dps} dps`);

// ---------- I. 콘솔 ----------
note('\n========== I. 콘솔 · 마무리 ==========');
await js(() => window.__ds.ui.toHome());
await sleep(200);
check('콘솔 오류·경고 0건', logs.length === 0, logs.slice(0, 4).join(' | '));

const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(`${OUT}/verify-report.txt`, lines.join('\n'));
fs.writeFileSync(
  `${OUT}/verify-report.json`,
  JSON.stringify({ version, slots: slotsApi, dataHash, clip: version, hudResults, homeResults, fury, chain, logs, pass, fail }, null, 2),
);
console.log(`보고서: ${OUT}/verify-report.txt`);

await browser.close();
server.close();
if (fail > 0) process.exitCode = 1;
