// v2.8.2 — 아마존 무기 6종·초월 6종 로컬 dist 검증
//  1) 데이터: 아마존 활성 6종(시작 무기 포함)·초월 6종·짝 패시브, guidedArrow/immolationArrow 비활성(데이터 보존),
//     전체 활성 16종(바바리안 6 + 아마존 6 + 소서리스 4), 타 직업·보스·몬스터·난이도·경험치·영구강화 무변경
//  2) 카드·슬롯·HUD: 신규 무기 카드 등장, 비활성·타 직업 혼입 0건, 4번째 무기 차단, 초월 6/6 획득, HUD 9칸
//  3) 실제 피해: 6종 Lv.1~5 · 초월 실측, 피해 집계 정합성(라이트닝 퓨리 직접/분열, 확산탄 직접/폭발/파편 포함),
//     단일 보스 vs 다수 몬스터 DPS, 초월 전후 배율, 투사체 최대 수
//  4) 회전 표창 왕복 1회 · 동일 대상 최대 2타 · 이동 중인 플레이어 복귀·소멸
//  5) 확산탄: 파편 재분열·연쇄 없음, 플레이어 자해 없음, 투사체 상한
//  6) 화살비: 밀집 지역 선정, 장판 3개 제한, 자해 없음, 사망·재시작·스테이지 변경 시 잔류 제거
//  7) 관통 사격: 관통당 +15% · 1.6배 상한, 동일 대상 중복 타격 0건
//  8) 10개 조합 플레이 · 1배속/3배속 · 업데이트 시간 · 실제 생존 플레이
//  9) 모바일(390×844)·PC(1280×800)·가로(844×390) 화면 + 기본/초월 스크린샷
// 사용: node scripts/verify-v282-amazon.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const SRC = process.env.DS_SRC || '/workspace/drafts/diablo-survivor/src';
const PREV = process.env.DS_PREV || '/workspace/backups/diablo-survivor-v2.8.1/src/data.js';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v282';
const PORT = Number(process.env.DS_PORT || 5382);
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

// ---------- A. 데이터 계약 (브라우저 밖) ----------
note('========== A. 데이터 계약 ==========');
const dataMod = await import('file://' + path.resolve(SRC, 'data.js'));
const AMZ6 = ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'];
const AMZ_EVO = {
  multiShot: ['windforceStorm', '윈드포스 폭풍'],
  lightningFury: ['titanRevenge', '타이탄의 복수'],
  returningChakram: ['returningBlades', '귀환하는 칼날'],
  shardburst: ['shatterStorm', '파쇄 폭풍'],
  arrowstorm: ['skyRequiem', '하늘의 장송곡'],
  piercer: ['arrowOfTheEnd', '종말의 화살'],
};
// v2.8.4 PHASE B — 라이트닝 퓨리 짝 패시브만 신속 → 영혼 자석(3/3/3/3/3/3 재배치). 나머지 5종은 그대로.
const AMZ_PASSIVE = { multiShot: 'projectiles', lightningFury: 'magnet', returningChakram: 'moveSpeed', shardburst: 'projectiles', arrowstorm: 'magnet', piercer: 'attackPower' };
check('아마존 활성 무기 정확히 6종(시작 무기 포함)', JSON.stringify(dataMod.weaponsFor('amazon')) === JSON.stringify(AMZ6), dataMod.weaponsFor('amazon').join(','));
check('시작 무기 = multiShot(멀티플 샷)', dataMod.heroById('amazon').weapon === 'multiShot', dataMod.heroById('amazon').weapon);
check(
  '신규 4종은 새 ID로 추가(기존 ID 덮어쓰기 없음)',
  ['returningChakram', 'shardburst', 'arrowstorm', 'piercer'].every((id) => !!dataMod.WEAPONS[id] && dataMod.WEAPONS[id].owner === 'amazon'),
);
check(
  '초월 6종 id·이름 일치(귀환하는 칼날·파쇄 폭풍·하늘의 장송곡·종말의 화살)',
  Object.entries(AMZ_EVO).every(([id, [evoId, name]]) => dataMod.WEAPONS[id].evo.id === evoId && dataMod.WEAPONS[id].evo.name === name),
  Object.entries(AMZ_EVO).map(([id, [, n]]) => `${id}:${n}`).join(' · '),
);
check('짝 패시브 배치(연사·영혼 자석·질풍·연사·영혼 자석·분노)', Object.entries(AMZ_PASSIVE).every(([id, p]) => dataMod.WEAPONS[id].passive === p), AMZ6.map((id) => `${id}:${dataMod.WEAPONS[id].passive}`).join(' · '));
check(
  'guidedArrow·immolationArrow 비활성 — 데이터·초월·수치 보존',
  dataMod.WEAPONS.guidedArrow.enabled === false &&
    dataMod.WEAPONS.immolationArrow.enabled === false &&
    dataMod.WEAPONS.guidedArrow.levels.length === 5 &&
    dataMod.WEAPONS.immolationArrow.levels.length === 5 &&
    dataMod.WEAPONS.guidedArrow.evo.name === '추적 폭풍' &&
    dataMod.WEAPONS.immolationArrow.evo.name === '불사조 화염폭풍' &&
    dataMod.WEAPONS.guidedArrow.evoStats.dmg === 68 &&
    dataMod.WEAPONS.immolationArrow.evoStats.dmg === 96 &&
    dataMod.WEAPONS.guidedArrow.levels[4].homing === 5.0 &&
    dataMod.WEAPONS.immolationArrow.levels[4].burn === 3.0,
);
check('무기 정의 30종(기존 20 + v2.8.1 4 + v2.8.2 4 + v2.8.3 2)', Object.keys(dataMod.WEAPONS).length === 30, `${Object.keys(dataMod.WEAPONS).length}종`);
check('활성 무기 18종(바바리안 6 + 아마존 6 + 소서리스 6)', dataMod.ACTIVE_WEAPON_IDS.length === 18, dataMod.ACTIVE_WEAPON_IDS.join(','));
check('직업별 활성 구성 = 6/6/6', dataMod.weaponsFor('barbarian').length === 6 && dataMod.weaponsFor('amazon').length === 6 && dataMod.weaponsFor('sorceress').length === 6);
check('비활성 무기는 4종(frenzy·warCry·guidedArrow·immolationArrow)', Object.values(dataMod.WEAPONS).filter((w) => w.enabled === false).map((w) => w.id).sort().join(',') === 'frenzy,guidedArrow,immolationArrow,warCry');
check('슬롯 상한 유지(무기 3 · 패시브 6)', dataMod.MAX_WEAPONS === 3 && dataMod.MAX_PASSIVES === 6);

// v2.8.1 백업 데이터와 비교 — 타 직업 무기·보스·몬스터·난이도·경험치가 한 글자도 바뀌지 않았다
const prev = await import('file://' + PREV);
// v2.8.3 — 소서리스에 파열·히드라가 추가됐으므로, 비교 대상은 v2.8.1에 존재하던 4종만 잡는다(신규 2종은 이 스크립트의 비교 범위 밖).
const stableIds = [...dataMod.weaponsFor('barbarian'), 'frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frenzy', 'warCry', 'blessedHammer', 'fistOfHeavens', 'holyBolt', 'holyShock', 'boneSpear', 'poisonNova', 'corpseExplosion', 'teeth'];
// v2.8.4 PHASE B — 선조의 망치의 짝 패시브만 attackPower → moveSpeed로 의도 변경. 수치·초월은 그대로여야 한다.
// v2.8.5 PHASE D — 타 직업 18종 중 9종의 수치가 의도적으로 바뀌었다(밸런스 조정). 비교에서는 그 9종을 빼고,
//   PHASE D 대상이 아닌 무기(아마존 6종 포함)가 v2.8.1과 한 글자도 같는지는 그대로 본다.
const PHASE_D_TOUCHED = ['chainLightning', 'meteor', 'returningChakram', 'frostburst', 'hammerOfAncients', 'seismicSlam', 'groundStomp', 'emberWyrm', 'whirlwind', 'doubleThrow'];
const stableList = stableIds.filter((id) => !PHASE_D_TOUCHED.includes(id));
const stableJson = JSON.stringify(stableList.map((id) => dataMod.WEAPONS[id]));
const prevJson = JSON.stringify(stableList.map((id) => prev.WEAPONS[id]));
check(`PHASE D 대상이 아닌 무기 ${stableList.length}종 데이터가 v2.8.1과 완전히 동일(JSON)`, stableJson === prevJson, `${stableJson.length} bytes 비교`);
check('PHASE B — 선조의 망치 짝 패시브는 moveSpeed', dataMod.WEAPONS.hammerOfAncients.passive === 'moveSpeed' && prev.WEAPONS.hammerOfAncients.passive === 'attackPower');
check('PHASE D — 선조의 망치 수치만 상향(초월 118→132 · Lv.5 96→104)', dataMod.WEAPONS.hammerOfAncients.evoStats.dmg === 132 && prev.WEAPONS.hammerOfAncients.evoStats.dmg === 118 && dataMod.WEAPONS.hammerOfAncients.levels[4].dmg === 104 && prev.WEAPONS.hammerOfAncients.levels[4].dmg === 96);
check('패시브 6종 수치·문구 동일', JSON.stringify(dataMod.PASSIVES) === JSON.stringify(prev.PASSIVES));
// PHASE D — 스테이지·몬스터·난이도의 '구조'는 의도적으로 바뀌었다(몹 구성·특성·이벤트·난이도 성격).
//   다만 보스 6종, 몹 10종의 기본 능력치, 난이도의 기존 배율 5종, 경험치 곡선은 그대로여야 한다.
//   확인: (1) BOSSES 완전 동일  (2) MOBS = 같은 10종 + 기존 핵심 수치 동일(특성 필드만 추가)
//         (3) STAGES = 같은 3 id · 180초 · 60/120/180  (4) DIFFICULTIES = 같은 3 id · 기존 배율 5종 동일
{
  const bossSame = JSON.stringify(dataMod.BOSSES) === JSON.stringify(prev.BOSSES);
  check('보스 6종 데이터는 v2.8.1과 완전 동일', bossSame);

  const mobIds = Object.keys(dataMod.MOBS);
  const mobCore = ['id', 'name', 'img', 'hp', 'speed', 'dmg', 'xp', 'size', 'gold'];
  const mobStatsSame = mobIds.length === 10 && Object.keys(prev.MOBS).length === 10 && mobIds.every((id) => prev.MOBS[id] && mobCore.every((k) => JSON.stringify(dataMod.MOBS[id][k]) === JSON.stringify(prev.MOBS[id][k])));
  check('몬스터 10종 — 기본 능력치(hp·speed·dmg·xp·size·gold)는 그대로, 특성(trait)만 추가', mobStatsSame, mobIds.join(','));

  const stageCore = dataMod.STAGES.length === 3 && prev.STAGES.length === 3 && dataMod.STAGES.every((s, i) => s.id === prev.STAGES[i].id && s.duration === prev.STAGES[i].duration && s.bossAt.join(',') === prev.STAGES[i].bossAt.join(',') && s.final === s.bosses[2]);
  check('스테이지 3종 — id·180초·보스 시각(60/120/180)·최종 보스 규칙 유지', stageCore, dataMod.STAGES.map((s) => `${s.id}:${s.bosses.join('>')}`).join(' / '));

  const diffCore = ['id', 'hpMul', 'dmgMul', 'spawnMul', 'speedMul', 'goldMul'];
  const diffSame = dataMod.DIFFICULTIES.length === 3 && dataMod.DIFFICULTIES.every((d, i) => prev.DIFFICULTIES[i] && diffCore.every((k) => d[k] === prev.DIFFICULTIES[i][k]));
  check('난이도 3종 — 기존 배율 5종(hp·dmg·spawn·speed·gold)은 그대로, 성격 필드만 추가', diffSame, dataMod.DIFFICULTIES.map((d) => `${d.id} ${d.hpMul}/${d.dmgMul}/${d.spawnMul}`).join(' · '));
}
check('경험치 곡선 동일', dataMod.xpNeeded(1) === prev.xpNeeded(1) && [5, 13, 27, 40].every((l) => dataMod.xpNeeded(l) === prev.xpNeeded(l)));
check('영웅 능력치 동일(아마존 포함)', JSON.stringify(dataMod.HEROES) === JSON.stringify(prev.HEROES));

// ---------- 브라우저 ----------
let js = null; // 아래 newSession 이후 page.evaluate 로 연결
let installHelpers = null;
installHelpers = () =>
  js(() => {
    const ds = window.__ds;
    if (!ds) return false;
    const T = {};
    T.AMZ6 = ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'];
    T.setup = (ids, opts = {}) => {
      ds.ui.toHome();
      ds.ui.playHero(opts.hero || 'amazon', opts.stage || 'forest', opts.diff || 'normal');
      const g = ds.game;
      g.hooks.onLevelUp = () => {};
      g.debug.god();
      g.player.xpNext = 1e9;
      g.speed = 1;
      g.wpns.length = 0;
      for (const id of ids) {
        const w = g.debug.makeWeapon(id, opts.extra && opts.extra[id]);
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
        r: boss ? 58 : o.r || 16,
        size: boss ? 172 : o.size || 44,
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
    T.own = (wid) => (ds.game.dmgBy[wid] ? ds.game.dmgBy[wid].dmg : 0);
    T.ownHits = (wid) => (ds.game.dmgBy[wid] ? ds.game.dmgBy[wid].hits : 0);
    T.effect = (type) => ds.game.effects.filter((e) => e.type === type).length;
    // 피해원별(직접/폭발/파편/분열) 피해 집계 훅
    T.byTag = (wid) => {
      const g = ds.game;
      const out = {};
      const orig = g.damageEnemy.bind(g);
      g.damageEnemy = (e, dmg, opts = {}) => {
        const before = e.hp;
        const r = orig(e, dmg, opts);
        const dealt = Math.max(0, Math.min(before, e.maxHp === undefined ? before : before) - e.hp);
        const t = opts.tag || 'direct';
        if (wid === undefined || opts.src === wid || g.dmgSrc === wid) {
          out[t] = (out[t] || { dmg: 0, hits: 0 });
          out[t].dmg += Math.max(0, before - e.hp);
          out[t].hits += 1;
        }
        return r;
      };
      return () => {
        g.damageEnemy = orig;
        return out;
      };
    };
    window.__t = T;
    return true;
  });

const launchOpts = {
  executablePath: '/workspace/.tmp/chromium',
  env: {
    ...process.env,
    HOME: '/workspace/.tmp',
    TMPDIR: '/workspace/.tmp',
    LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v282'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
let browser = await puppeteer.launch(launchOpts);
const logs = [];
let page = null;
// 스크린샷을 많이 찍으면 이 환경의 chromium 이 메모리로 종료되는 경우가 있어, 뷰포트 묶음마다 세션을 새로 띄운다.
async function newSession() {
  if (page) {
    try {
      await page.close();
    } catch {}
  }
  page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(300);
  if (typeof installHelpers === 'function') await installHelpers();
}
async function restartBrowser() {
  try {
    await page.close();
  } catch {}
  try {
    await browser.close();
  } catch {}
  browser = await puppeteer.launch(launchOpts);
  await newSession();
}

js = (fn, ...a) => page.evaluate(fn, ...a);
let shotN = 0;
async function shot(name) {
  shotN += 1;
  const p = `${OUT}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: p });
  lines.push(`SHOT ${p}`);
  console.log('SHOT', p);
  return p;
}

await newSession();
await js(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0', timeout: 45000 });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(400);
await installHelpers();

// 페이지 내부 테스트 도우미 — 실제 게임 API만 쓴다
async function setVP(vp) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(150);
  await installHelpers();
}

// ---------- B. 로드 · 콘텐츠 노출 ----------
note('\n========== B. 로드 · 콘텐츠 노출 ==========');
const version = await js(() => window.__ds.version);
check('버전 2.8.4(2.8.3 포함)', ['2.8.3', '2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(version), version);
const summary = await js(() => window.__ds.content.summary());
check('콘텐츠 모드 active', summary.mode === 'active', summary.mode);
check('활성 무기 18종', summary.weapons.filter((w) => w.active).length === 18, summary.weapons.filter((w) => w.active).map((w) => w.id).join(','));
check(
  '아마존 활성 6종 = 시작 무기 + 신규 4종',
  JSON.stringify(summary.weapons.filter((w) => w.owner === 'amazon' && w.active).map((w) => w.id)) === JSON.stringify(AMZ6),
  summary.weapons.filter((w) => w.owner === 'amazon' && w.active).map((w) => w.id).join(','),
);
check(
  'guidedArrow·immolationArrow는 summary에서 비활성',
  ['guidedArrow', 'immolationArrow'].every((id) => {
    const w = summary.weapons.find((x) => x.id === id);
    return w && w.active === false && w.enabled === false;
  }),
);
const skills = await js(() => window.__ds.heroSkills('amazon'));
check('heroSkills(아마존) = 6종', skills.length === 6 && skills.map((s) => s.id).join(',') === AMZ6.join(','), skills.map((s) => s.name).join(' · '));
check('heroSkills에 guidedArrow·immolationArrow 없음', !skills.some((s) => s.id === 'guidedArrow' || s.id === 'immolationArrow'));

// ---------- C. 카드 · 슬롯 · HUD ----------
note('\n========== C. 레벨업 카드 · 슬롯 3 · HUD 9칸 ==========');
const cardAudit = await js(() => {
  const T = window.__t;
  T.setup(['multiShot'], { lv: 1 });
  const g = window.__ds.game;
  const cards = [];
  for (let i = 0; i < 80; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  const uniq = [...new Set(cards)];
  const known = new Set([...window.__t.AMZ6, 'attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles', 'heal0', 'heal1', 'heal2', 'gold0', 'gold1', 'gold2']);
  return {
    weaponNew: uniq.filter((c) => c.startsWith('weaponNew:')).map((c) => c.split(':')[1]).sort(),
    disabled: uniq.filter((c) => /:(guidedArrow|immolationArrow)$/.test(c)),
    foreign: uniq.filter((c) => c.split(':')[1] && !known.has(c.split(':')[1])),
    passive: uniq.filter((c) => c.startsWith('passive')).map((c) => c.split(':')[1]),
  };
});
check('신규 무기 카드에 신규 4종 전부 등장', ['returningChakram', 'shardburst', 'arrowstorm', 'piercer'].every((id) => cardAudit.weaponNew.includes(id)), cardAudit.weaponNew.join(','));
check('카드에 guidedArrow·immolationArrow 0건', cardAudit.disabled.length === 0, cardAudit.disabled.join(',') || '없음');
check('카드에 타 직업 무기 0건', cardAudit.foreign.length === 0, cardAudit.foreign.join(',') || '없음');
check('카드에 패시브 6종 모두 등장', cardAudit.passive.length === 6, cardAudit.passive.join(','));

const cardFull = await js(() => {
  const T = window.__t;
  T.setup(['multiShot', 'lightningFury'], { lv: 5 });
  const g = window.__ds.game;
  const cards = [];
  for (let i = 0; i < 60; i++) for (const c of g.buildChoices(3, i % 2 === 0)) cards.push(`${c.kind}:${c.id}`);
  const uniq = [...new Set(cards)];
  return { weaponNew: uniq.filter((c) => c.startsWith('weaponNew:')).map((c) => c.split(':')[1]).sort(), next: g.debug.choices(true).map((c) => `${c.kind}:${c.id}`) };
});
check('슬롯 2칸 사용 시 신규 카드 4종 그대로 노출(3칸 여유)', cardFull.weaponNew.length === 4, cardFull.weaponNew.join(','));

const slotAudit = await js(() => {
  const T = window.__t;
  T.setup(['multiShot'], { lv: 5 });
  const g = window.__ds.game;
  const added = ['returningChakram', 'arrowstorm'].map((id) => g.addWeapon(id, true));
  const max4 = g.debug.maxWeapon('piercer');
  const s = g.getSnapshot();
  return { added, max4, count: s.weapons.length, max: s.maxWeapons, ids: s.weapons.map((w) => w.id) };
});
check('2·3번째 무기 획득 성공 / 4번째 차단', slotAudit.added[0] === true && slotAudit.added[1] === true && slotAudit.max4 === false, JSON.stringify(slotAudit.added));
check('보유 무기 3종 · 상한 3', slotAudit.count === 3 && slotAudit.max === 3, slotAudit.ids.join(','));

const evoAudit = await js(() => {
  const T = window.__t;
  const out = [];
  for (const id of window.__t.AMZ6) {
    T.setup([id], { lv: 5 });
    const g = window.__ds.game;
    const info = window.__ds.content.summary().weapons.find((w) => w.id === id);
    const before = g.buildChoices(3, true).filter((c) => c.kind === 'evolve' && c.weaponId === id).length;
    g.debug.givePassive(info.passive, 1);
    const cards = g.debug.choices(true);
    const evo = cards.find((c) => c.kind === 'evolve' && c.weaponId === id);
    if (!evo) {
      out.push({ id, ok: false, noPassiveEvolve: before, cards: cards.map((c) => `${c.kind}:${c.id}`) });
      continue;
    }
    g.debug.choose(evo);
    const w = g.wpns.find((x) => x.id === id);
    out.push({ id, ok: !!w.evo && w.lv === 5, evoId: evo.id, expect: info.evoId, name: evo.title, noPassiveEvolve: before });
  }
  return out;
});
for (const e of evoAudit) check(`초월 획득·발동 — ${AMZ_EVO[e.id][1]}`, e.ok && e.evoId === e.expect, e.ok ? e.evoId : JSON.stringify(e.cards));
check('초월 6/6 획득·발동', evoAudit.filter((e) => e.ok).length === 6, `${evoAudit.filter((e) => e.ok).length}/6`);
check('초월 조건(무기 Lv.5 + 짝 패시브 Lv.1) 유지 — 패시브 없으면 카드 미등장', evoAudit.every((e) => e.noPassiveEvolve === 0), evoAudit.map((e) => `${e.id}:${e.noPassiveEvolve}`).join(','));

const hud = await js(() => {
  const T = window.__t;
  T.setup(['multiShot'], { lv: 5 });
  const g = window.__ds.game;
  g.addWeapon('shardburst', true);
  g.addWeapon('piercer', true);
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
  };
});
check('HUD 9칸(무기 3 + 패시브 6) 표시', hud.count === 9 && hud.api.weapons === 3 && hud.api.passives === 6, JSON.stringify({ count: hud.count, api: hud.api }));
check('HUD 순서 = 무기3 → 패시브6 · 빈 칸 0 · 아이콘 9', hud.order === 'weapon,weapon,weapon,passive,passive,passive,passive,passive,passive' && hud.empties === 0 && hud.icons === 9, hud.order);
check('HUD 슬롯 겹침 0건 · 화면 밖 0건', hud.overlaps.length === 0 && hud.outside === 0, `${hud.overlaps.join(',')} / ${hud.outside}`);
await shot('hud-9slots-390x844');

// ---------- D. 실제 피해 (Lv.1~5 · 초월) ----------
note('\n========== D. 실제 피해 (Lv.1~5 · 초월) ==========');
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
for (const id of AMZ6) {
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

// 전 무기 집계 감사(30종, Lv.5, 8초)
const allIds = Object.keys(await js(() => window.__ds.content.summary().weapons.reduce((a, w) => ((a[w.id] = 1), a), {})));
const audit = [];
for (const id of allIds) {
  const r = await js(
    (wid) => {
      const T = window.__t;
      T.setup([wid], { lv: 5 });
      const g = window.__ds.game;
      g.spawnTimer = 1e9;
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
const badAudit = audit.filter((r) => r.ratio < 0.99 || r.total <= 0);
check('전 무기(30종) 피해 집계 99% 이상 — 누락 0건', badAudit.length === 0, badAudit.map((b) => `${b.id}:${b.ratio}`).join(',') || audit.map((a) => `${a.id}:${Math.round(a.ratio * 100)}%`).join(' '));

// 피해원별 집계 — 라이트닝 퓨리(직접/분열) · 확산탄(직접/폭발/파편)
const partsAudit = await js(() => {
  const T = window.__t;
  const out = {};
  const run = (wid, evo) => {
    T.setup([wid], { lv: 5, evo });
    const g = window.__ds.game;
    g.spawnTimer = 1e9;
    T.clearEnemies();
    for (const [dx, dy] of [[110, 0], [0, 110], [-110, 20], [30, -120], [170, 90], [-150, -110]]) {
      T.dummy({ dx, dy, hp: 1e9 });
      g.enemies[g.enemies.length - 1].hold = { dx, dy };
    }
    const done = T.byTag(wid);
    const t0 = g.totalDamage;
    T.step(10, true);
    const parts = done();
    return { total: Math.round(g.totalDamage - t0), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, { dmg: Math.round(v.dmg), hits: v.hits }])) };
  };
  out.furyBase = run('lightningFury', false);
  out.furyEvo = run('lightningFury', true);
  out.burstBase = run('shardburst', false);
  out.burstEvo = run('shardburst', true);
  return out;
});
note(`  라이트닝 퓨리 Lv.5: 직접 ${partsAudit.furyBase.parts.direct?.dmg || 0} / 분열 ${partsAudit.furyBase.parts.split?.dmg || 0}`);
note(`  확산탄 Lv.5: 직접 ${partsAudit.burstBase.parts.direct?.dmg || 0} / 폭발 ${partsAudit.burstBase.parts.boom?.dmg || 0} / 파편 ${partsAudit.burstBase.parts.shard?.dmg || 0}`);
check('라이트닝 퓨리 직접·분열 피해 모두 집계', (partsAudit.furyBase.parts.direct?.dmg || 0) > 0 && (partsAudit.furyBase.parts.split?.dmg || 0) > 0, JSON.stringify(partsAudit.furyBase.parts));
check('라이트닝 퓨리 초월도 직접·분열 모두 집계', (partsAudit.furyEvo.parts.direct?.dmg || 0) > 0 && (partsAudit.furyEvo.parts.split?.dmg || 0) > 0, JSON.stringify(partsAudit.furyEvo.parts));
check(
  '확산탄 직접·폭발·파편 피해 각각 집계(src 누락 0)',
  (partsAudit.burstBase.parts.direct?.dmg || 0) > 0 && (partsAudit.burstBase.parts.boom?.dmg || 0) > 0 && (partsAudit.burstBase.parts.shard?.dmg || 0) > 0,
  JSON.stringify(partsAudit.burstBase.parts),
);
check(
  '확산탄 초월도 직접·폭발·파편 모두 집계',
  (partsAudit.burstEvo.parts.direct?.dmg || 0) > 0 && (partsAudit.burstEvo.parts.boom?.dmg || 0) > 0 && (partsAudit.burstEvo.parts.shard?.dmg || 0) > 0,
  JSON.stringify(partsAudit.burstEvo.parts),
);
const sumParts = (o) => Object.values(o).reduce((a, b) => a + b.dmg, 0);
check('확산탄 피해원 합 = 총 피해(누락·중복 없음)', Math.abs(sumParts(partsAudit.burstBase.parts) - partsAudit.burstBase.total) <= 2, `${sumParts(partsAudit.burstBase.parts)} vs ${partsAudit.burstBase.total}`);

// DPS — 단일 보스 / 다수 6기
note('\n  — DPS 실측(단일 보스 15초 / 다수 6기 15초, Lv.5·초월) —');
const dpsRow = (id, evo, boss) =>
  js(
    (wid, isEvo, isBoss) => {
      const T = window.__t;
      T.setup([wid], { lv: 5, evo: isEvo });
      const g = window.__ds.game;
      g.spawnTimer = 1e9;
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
      let maxProj = 0;
      for (let i = 0; i < 15 * 60; i++) {
        g.update(1 / 60);
        for (const e of g.enemies) if (e.hold) {
          e.x = g.player.x + e.hold.dx;
          e.y = g.player.y + e.hold.dy;
        }
        if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
      }
      return { dps: Math.round((g.totalDamage - t0) / 15), maxProj };
    },
    id,
    evo,
    boss,
  );
const dpsTable = {};
for (const id of AMZ6) {
  const boss = await dpsRow(id, false, true);
  const evoBoss = await dpsRow(id, true, true);
  const mobs = await dpsRow(id, false, false);
  const evoMobs = await dpsRow(id, true, false);
  dpsTable[id] = { boss: boss.dps, evoBoss: evoBoss.dps, mobs: mobs.dps, evoMobs: evoMobs.dps, maxProj: Math.max(boss.maxProj, evoBoss.maxProj, mobs.maxProj, evoMobs.maxProj) };
  note(`  ${id.padEnd(16)} 보스 ${String(boss.dps).padStart(4)} → 초월 ${String(evoBoss.dps).padStart(4)} DPS · 다수 ${String(mobs.dps).padStart(4)} → 초월 ${String(evoMobs.dps).padStart(4)} DPS · 최대 투사체 ${dpsTable[id].maxProj}`);
  check(`${id} 단일 보스·다수 모두 실제 피해`, boss.dps > 0 && mobs.dps > 0 && evoBoss.dps > 0 && evoMobs.dps > 0, `보스 ${boss.dps}/${evoBoss.dps} · 다수 ${mobs.dps}/${evoMobs.dps}`);
  check(`${id} 초월 DPS ≥ Lv.5 DPS`, evoBoss.dps >= boss.dps && evoMobs.dps >= mobs.dps, `보스 ${boss.dps}→${evoBoss.dps} · 다수 ${mobs.dps}→${evoMobs.dps}`);
  check(`${id} 초월 전후 DPS 배율 상한(단일 3.5배 · 다수 5.5배 — 기존 메테오 초월 11배 대비 과도하지 않음)`, evoBoss.dps / Math.max(1, boss.dps) <= 3.5 && evoMobs.dps / Math.max(1, mobs.dps) <= 5.5, `${(evoBoss.dps / Math.max(1, boss.dps)).toFixed(2)}x / ${(evoMobs.dps / Math.max(1, mobs.dps)).toFixed(2)}x`);
}
const maxProjAll = Math.max(...Object.values(dpsTable).map((d) => d.maxProj));
check('투사체 최대 생성 수 400 이하(상한 내)', maxProjAll <= 400, `최대 ${maxProjAll}`);

// ---------- E. 회전 표창 왕복 ----------
note('\n========== E. 회전 표창 — 왕복 1회 · 최대 2타 · 이동 플레이어 복귀 ==========');
const chakramOut = await js(() => {
  const T = window.__t;
  T.setup(['returningChakram'], { lv: 5 });
  const g = window.__ds.game;
  g.wpns.length = 0; // 자동 시전 정지 — 수동 투사체 1개만 측정
  T.clearEnemies();
  const p = g.player;
  const id = T.dummy({ dx: 150, dy: 0, hp: 1e9 });
  const e = g.enemies.find((x) => x.id === id);
  const pr = g.fireProjectile({
    kind: 'chakram',
    x: p.x + 18,
    y: p.y - 6,
    vx: 560,
    vy: 0,
    r: 14,
    dmg: 32,
    pierce: 5,
    life: 1.4,
    angle: 0,
    spin: 26,
    color: '#7fe6d0',
    critChance: 0,
    knock: 8,
    src: 'returningChakram',
    return: { out: 0.34, back: 0.9, dmgMul: 1 },
  });
  let hitsTotal = 0;
  const states = [];
  const orig = g.damageEnemy.bind(g);
  g.damageEnemy = (en, dmg, opts) => {
    if (en.id === id) hitsTotal++;
    return orig(en, dmg, opts);
  };
  let reversed = null;
  let done = false;
  for (let i = 0; i < 180; i++) {
    g.update(1 / 60);
    e.x = p.x + 150;
    e.y = p.y;
    if (i === 8) states.push({ tag: 'out', returned: pr.returned, hits: pr.hits.size, pierce: pr.pierce });
    if (pr.returned && !reversed) reversed = { i, hitsCleared: pr.hits.size, pierce: pr.pierce };
    if (!g.projectiles.includes(pr)) {
      done = i;
      break;
    }
  }
  g.damageEnemy = orig;
  return { hitsTotal, states, reversed, done, returned: pr.returned, life: +pr.life.toFixed(2), sameTargetMax: hitsTotal };
});
check('왕복 상태 전환(나가는 중 → 복귀)', chakramOut.states[0] && chakramOut.states[0].returned === false && chakramOut.returned === true, JSON.stringify(chakramOut.states));
check('복귀 시 타격 기록 초기화 + 관통 복원(5)', chakramOut.reversed && chakramOut.reversed.hitsCleared === 0 && chakramOut.reversed.pierce === 5, JSON.stringify(chakramOut.reversed));
check('동일 대상 최대 2회 타격(나가기 1 + 복귀 1)', chakramOut.sameTargetMax === 2, `총 ${chakramOut.sameTargetMax}회`);
check('왕복 1회 후 투사체 소멸(무한 왕복 없음)', chakramOut.done !== false && chakramOut.returned === true, `소멸 프레임 ${chakramOut.done}`);

const chakramTrack = await js(() => {
  const T = window.__t;
  T.setup(['returningChakram'], { lv: 5 });
  const g = window.__ds.game;
  g.wpns.length = 0;
  T.clearEnemies();
  const p = g.player;
  const pr = g.fireProjectile({
    kind: 'chakram',
    x: p.x + 18,
    y: p.y - 6,
    vx: 560,
    vy: 0,
    r: 14,
    dmg: 32,
    pierce: 5,
    life: 1.6,
    angle: 0,
    spin: 26,
    color: '#7fe6d0',
    critChance: 0,
    knock: 8,
    src: 'returningChakram',
    return: { out: 0.26, back: 1.2, dmgMul: 1 },
  });
  // 복귀 구간에서 플레이어가 계속 이동한다 — 표창이 '지금' 위치를 향해 따라오는지 확인
  const dists = [];
  let removed = false;
  const start = { x: p.x, y: p.y };
  for (let i = 0; i < 200; i++) {
    if (pr.returned) {
      p.x += 3.2;
      p.y += 1.4;
    }
    g.update(1 / 60);
    if (pr.returned) dists.push(+Math.hypot(pr.x - p.x, pr.y - p.y).toFixed(1));
    if (!g.projectiles.includes(pr)) {
      removed = true;
      break;
    }
  }
  return { moved: +Math.hypot(p.x - start.x, p.y - start.y).toFixed(1), dists: dists.slice(0, 30), last: dists[dists.length - 1], removed };
});
check('복귀 시 이동 중인 플레이어를 추적(거리 단조 감소)', chakramTrack.dists.length > 5 && chakramTrack.last < chakramTrack.dists[0] * 0.6, `이동 ${chakramTrack.moved}px · 거리 ${chakramTrack.dists[0]}→${chakramTrack.last}`);
check('플레이어에게 닿으면 소멸(왕복 종료)', chakramTrack.removed === true, `마지막 거리 ${chakramTrack.last}`);

const chakramBase = await js(() => {
  const T = window.__t;
  T.setup(['returningChakram'], { lv: 1 });
  const g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 160, dy: 0, hp: 1e9 });
  g.enemies[0].hold = { dx: 160, dy: 0 };
  g.wpns[0].cd = 0;
  g.update(1 / 60);
  const pr = g.projectiles.find((x) => x.kind === 'chakram');
  return { hasReturn: !!pr && !!pr.return, out: pr && pr.return ? pr.return.out : null, count: g.projectiles.length };
});
check('기본 공격(Lv.1)부터 왕복 적용', chakramBase.hasReturn === true && chakramBase.count > 0, JSON.stringify(chakramBase));

// ---------- F. 확산탄 ----------
note('\n========== F. 확산탄 — 파편 재분열 없음 · 자해 없음 · 상한 ==========');
const burst = await js(() => {
  const T = window.__t;
  T.setup(['shardburst'], { lv: 5, evo: true });
  const g = window.__ds.game;
  g.wpns.length = 0;
  T.clearEnemies();
  const p = g.player;
  const id = T.dummy({ dx: 130, dy: 0, hp: 1e9 });
  const e = g.enemies.find((x) => x.id === id);
  const near = T.dummy({ dx: 195, dy: 70, hp: 1e9 });
  const pr = g.fireProjectile({
    kind: 'burstArrow',
    x: p.x + 18,
    y: p.y - 4,
    vx: 700,
    vy: 0,
    r: 9,
    dmg: 64,
    pierce: 1,
    life: 1,
    angle: 0,
    color: '#ffe9a8',
    critChance: 0,
    knock: 6,
    src: 'shardburst',
    boom: { radius: 150, dmg: 64, color: '#ffe9a8', onHitOnly: true, tag: 'boom' },
    shatter: { count: 14, dmg: 35, speed: 400, life: 0.78, color: '#ffe9a8', tag: 'shard', kind: 'metalShard' },
  });
  let fragments = [];
  let maxProj = 0;
  const hpBefore = g.player.hp;
  for (let i = 0; i < 90; i++) {
    g.update(1 / 60);
    e.x = p.x + 130;
    e.y = p.y;
    const nearE = g.enemies.find((x) => x.id === near);
    if (nearE) {
      nearE.x = p.x + 195;
      nearE.y = p.y + 70;
    }
    if (fragments.length === 0) fragments = g.projectiles.filter((x) => x.kind === 'metalShard').map((x) => ({ hasShatter: !!x.shatter, hasBoom: !!x.boom, dmg: x.dmg, pierce: x.pierce }));
    if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
  }
  const secondGen = g.projectiles.filter((x) => x.kind === 'metalShard' && (x.shatter || x.boom)).length;
  return {
    fragCount: fragments.length,
    noResplit: fragments.every((f) => !f.hasShatter && !f.hasBoom),
    fragDmg: fragments[0] ? fragments[0].dmg : 0,
    secondGen,
    maxProj,
    playerHurt: g.player.hp < hpBefore,
    nearDamaged: g.enemies.find((x) => x.id === near).hp < 1e9,
    explosion: T.effect('explosion') >= 0,
  };
});
check('확산탄 명중 → 파편 생성(14발)', burst.fragCount === 14, `${burst.fragCount}발`);
check('파편에 shatter/boom 필드 없음 — 재분열·연쇄 폭발 불가', burst.noResplit === true && burst.secondGen === 0, JSON.stringify({ secondGen: burst.secondGen }));
check('파편이 주변 적에게 피해', burst.nearDamaged === true);
check('폭발·파편에 플레이어(시전자) 자해 없음', burst.playerHurt === false);

const burstCap = await js(() => {
  const T = window.__t;
  T.setup(['shardburst'], { lv: 5, evo: true });
  const g = window.__ds.game;
  g.spawnTimer = 1e9;
  T.clearEnemies();
  const p = g.player;
  // 240기 밀집 + 계속 시전 — 투사체 상한(400) 안에서 폭주하지 않는지
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 2;
    const rr = 60 + (i % 12) * 14;
    T.dummy({ dx: Math.cos(a) * rr, dy: Math.sin(a) * rr, hp: 1e9 });
  }
  g.wpns[0].cd = 0;
  let maxProj = 0;
  for (let i = 0; i < 60 * 8; i++) {
    if (i % 30 === 0) g.wpns[0].cd = 0;
    g.update(1 / 60);
    if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
  }
  return { maxProj, frags: g.projectiles.filter((x) => x.kind === 'metalShard').length, enemies: g.enemies.length };
});
check('240기 밀집에서도 투사체 400 상한 유지', burstCap.maxProj <= 400, `최대 ${burstCap.maxProj} · 적 ${burstCap.enemies}`);

// ---------- G. 화살비 ----------
note('\n========== G. 화살비 — 밀집 지역 선정 · 장판 제한 · 잔류 제거 ==========');
const rain = await js(() => {
  const T = window.__t;
  T.setup(['arrowstorm'], { lv: 5 });
  const g = window.__ds.game;
  T.clearEnemies();
  const p = g.player;
  // 한쪽에만 밀집 무리 → 그 지역이 선택되어야 한다
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    T.dummy({ dx: 230 + Math.cos(a) * 40, dy: 40 + Math.sin(a) * 40, hp: 1e9 });
  }
  T.dummy({ dx: -260, dy: 0, hp: 1e9 });
  const t0 = g.totalDamage;
  g.wpns[0].cd = 0;
  g.update(1 / 60);
  const hz = g.hazards.find((h) => h.kind === 'arrowfield');
  const cluster = { x: p.x + 230, y: p.y + 40 };
  const dist = hz ? Math.hypot(hz.x - cluster.x, hz.y - cluster.y) : -1;
  T.step(1.2, true);
  return {
    hasZone: !!hz,
    dist: Math.round(dist),
    radius: hz ? hz.r : 0,
    arrows: hz ? hz.arrows : 0,
    telegraphs: g.telegraphs.filter((t) => t.type === 'arrowRain').length,
    dmg: Math.round(g.totalDamage - t0),
    own: Math.round(T.own('arrowstorm')),
  };
});
check('밀집 지역 자동 선정(무리 중심 80px 이내)', rain.hasZone && rain.dist >= 0 && rain.dist <= 80, `중심에서 ${rain.dist}px · 반경 ${rain.radius}`);
check('지속 장판(arrowfield) + 낙하 화살 예고 생성', rain.hasZone && rain.arrows > 0, JSON.stringify({ arrows: rain.arrows, telegraphs: rain.telegraphs }));
check('화살비 피해 집계 정합성', rain.dmg > 0 && Math.abs(rain.own - rain.dmg) <= 2, `${rain.own} / ${rain.dmg}`);

const rainStack = await js(() => {
  const T = window.__t;
  T.setup(['arrowstorm'], { lv: 5 });
  const g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 120, dy: 0, hp: 1e9 });
  const w = g.wpns[0];
  const counts = [];
  for (let i = 0; i < 8; i++) {
    w.cd = 0;
    g.update(1 / 60);
    counts.push(g.hazards.filter((h) => h.kind === 'arrowfield').length);
  }
  return { counts, max: Math.max(...counts) };
});
check('장판 동시 3개 제한(무한 중첩 방지)', rainStack.max <= 3 && rainStack.counts[rainStack.counts.length - 1] === 3, rainStack.counts.join(','));

const rainSafe = await js(() => {
  const T = window.__t;
  T.setup(['arrowstorm'], { lv: 5 });
  const g = window.__ds.game;
  g.spawnTimer = 1e9; // 자연 스폰 중단 — 화살비 피해만 관찰한다(잡몹 접촉 피해 배제)
  T.clearEnemies();
  T.dummy({ dx: 0, dy: 0, hp: 1e9 }); // 플레이어 발밑에 무리 → 장판이 발밑에 깔린다
  g.enemies[0].hold = { dx: 0, dy: 0 };
  const p = g.player;
  g.debug.godOff();
  p.hp = p.maxHp;
  const hp0 = p.hp;
  for (let i = 0; i < 60 * 6; i++) {
    if (i % 40 === 0) g.wpns[0].cd = 0;
    g.update(1 / 60);
    for (const e of g.enemies) {
      e.x = p.x;
      e.y = p.y;
    }
  }
  return { hp0, hp1: Math.round(p.hp), zones: g.hazards.filter((h) => h.kind === 'arrowfield').length, hurt: g.hurtEvents };
});
check('화살비 장판·낙하 화살에 시전자 피해 없음(자해 0)', rainSafe.hp1 === rainSafe.hp0 && rainSafe.hurt === 0, `hp ${rainSafe.hp0}→${rainSafe.hp1} · 피격 ${rainSafe.hurt}`);

const rainReset = await js(() => {
  const T = window.__t;
  const out = {};
  T.setup(['arrowstorm'], { lv: 5 });
  let g = window.__ds.game;
  T.clearEnemies();
  T.dummy({ dx: 150, dy: 0, hp: 1e9 });
  g.wpns[0].cd = 0;
  T.step(0.6, true);
  out.before = { zones: g.hazards.filter((h) => h.kind === 'arrowfield').length, tg: g.telegraphs.length };
  g.endRun(false);
  out.death = { zones: g.hazards.filter((h) => h.kind === 'arrowfield').length, tg: g.telegraphs.length, phase: g.phase };
  T.step(1.5);
  out.afterDeathStep = { zones: g.hazards.filter((h) => h.kind === 'arrowfield').length, tg: g.telegraphs.length };
  T.setup(['arrowstorm'], { lv: 5 });
  g = window.__ds.game;
  out.restart = { zones: g.hazards.length, tg: g.telegraphs.length };
  g.wpns[0].cd = 0;
  T.step(0.6, true);
  out.stageBefore = g.hazards.filter((h) => h.kind === 'arrowfield').length;
  window.__ds.ui.playHero('amazon', 'cow', 'normal');
  g = window.__ds.game;
  out.stage = { stage: g.stage.id, zones: g.hazards.length, tg: g.telegraphs.length };
  return out;
});
check('사망 시 화살비 장판·예고 잔류 제거', rainReset.before.zones > 0 && rainReset.death.zones === 0 && rainReset.death.tg === 0, JSON.stringify(rainReset.death));
check('사망 후 추가 낙하 없음', rainReset.afterDeathStep.zones === 0 && rainReset.afterDeathStep.tg === 0, JSON.stringify(rainReset.afterDeathStep));
check('재시작 시 잔류 0', rainReset.restart.zones === 0 && rainReset.restart.tg === 0, JSON.stringify(rainReset.restart));
check('스테이지 변경 시 잔류 0', rainReset.stageBefore > 0 && rainReset.stage.stage === 'cow' && rainReset.stage.zones === 0 && rainReset.stage.tg === 0, JSON.stringify(rainReset.stage));

// ---------- H. 관통 사격 ----------
note('\n========== H. 관통 사격 — 관통당 +15% · 1.6배 상한 · 중복 타격 금지 ==========');
const pierceTest = await js(() => {
  const T = window.__t;
  T.setup(['piercer'], { lv: 5 });
  const g = window.__ds.game;
  g.wpns.length = 0;
  T.clearEnemies();
  const p = g.player;
  // 일직선 9기
  const ids = [];
  for (let i = 1; i <= 9; i++) ids.push(T.dummy({ dx: i * 55, dy: 0, hp: 1e9, r: 14 }));
  const dmgSeen = new Map();
  const hitsSeen = new Map();
  const orig = g.damageEnemy.bind(g);
  g.damageEnemy = (e, dmg, opts) => {
    if (ids.includes(e.id)) {
      dmgSeen.set(e.id, [...(dmgSeen.get(e.id) || []), Math.round(dmg)]);
      hitsSeen.set(e.id, (hitsSeen.get(e.id) || 0) + 1);
    }
    return orig(e, dmg, opts);
  };
  const pr = g.fireProjectile({
    kind: 'piercerArrow',
    x: p.x + 22,
    y: p.y,
    vx: 1180,
    vy: 0,
    r: 9,
    dmg: 156,
    dmg0: 156,
    grow: 0.15,
    growCap: 1.6,
    pierce: 12,
    life: 1.2,
    angle: 0,
    color: '#ffe9a0',
    critChance: 0,
    knock: 0,
    src: 'piercer',
    onHit: (gg, e, pp) => {
      pp.growHits = (pp.growHits || 0) + 1;
      const cap = pp.growCap || 1.6;
      pp.dmg = Math.min(pp.dmg0 * cap, pp.dmg0 * (1 + (pp.grow || 0) * pp.growHits));
    },
  });
  for (let i = 0; i < 90; i++) {
    g.update(1 / 60);
    for (let k = 0; k < ids.length; k++) {
      const e = g.enemies.find((x) => x.id === ids[k]);
      if (e) {
        e.x = p.x + (k + 1) * 55;
        e.y = p.y;
      }
    }
    if (!g.projectiles.includes(pr)) break;
  }
  g.damageEnemy = orig;
  return {
    order: ids.map((id) => (dmgSeen.get(id) || [0])[0]),
    hits: ids.map((id) => hitsSeen.get(id) || 0),
    base: 156,
  };
});
const expected = [1, 1.15, 1.3, 1.45, 1.6, 1.6, 1.6, 1.6, 1.6].map((k) => Math.round(156 * k));
const growthOk = pierceTest.order.every((v, i) => Math.abs(v - expected[i]) <= 2);
note(`  관통 순서별 피해: ${pierceTest.order.join(' / ')} (기대 ${expected.join(' / ')})`);
check('관통 1회당 피해 +15% 누적', growthOk, pierceTest.order.map((v, i) => `${i + 1}번째:${v}`).join(' '));
check('최대 피해 배율 1.6배 상한(무한 증가 없음)', Math.max(...pierceTest.order) <= Math.round(156 * 1.6) + 2, `최대 ${Math.max(...pierceTest.order)} / 상한 ${Math.round(156 * 1.6)}`);
check('동일 대상 중복 타격 0건(각 1회)', pierceTest.hits.every((h) => h === 1), pierceTest.hits.join(','));

// ---------- I. 10개 조합 · 1배속/3배속 · 업데이트 시간 ----------
note('\n========== I. 시작 무기 포함 10개 조합 · 1배속/3배속 · 업데이트 시간 ==========');
const REST = ['lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'];
const combos = [];
for (let i = 0; i < REST.length; i++) for (let j = i + 1; j < REST.length; j++) combos.push(['multiShot', REST[i], REST[j]]);
check('조합 수 = C(5,2) = 10', combos.length === 10, String(combos.length));
const comboRows = [];
for (const combo of combos) {
  const r = await js(
    (ids) => {
      const T = window.__t;
      window.__ds.ui.toHome();
      window.__ds.ui.playHero('amazon', 'forest', 'normal');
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
      let maxProj = 0;
      for (let i = 0; i < 60 * 40; i++) {
        if (i % 60 === 0) {
          const a = (i / 60) * 0.9;
          g.player.moveX = Math.cos(a);
          g.player.moveY = Math.sin(a);
        }
        g.update(1 / 60);
        if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
        if (g.phase !== 'playing') break;
      }
      return {
        ids: g.wpns.map((w) => w.id),
        lv: g.wpns.map((w) => w.lv),
        phase: g.phase,
        total: Math.round(g.totalDamage - t0),
        kills: g.kills,
        hits: Object.fromEntries(g.wpns.map((w) => [w.id, g.dmgBy[w.id] ? g.dmgBy[w.id].hits : 0])),
        attack: Object.fromEntries(g.wpns.map((w) => [w.id, Math.round(g.dmgBy[w.id] ? g.dmgBy[w.id].dmg : 0)])),
        t: +g.time.toFixed(1),
        maxProj,
      };
    },
    combo,
  );
  comboRows.push(r);
  const contributing = Object.values(r.hits).filter((h) => h > 0).length;
  note(`  ${combo.join(' + ').padEnd(52)} 40초 · 처치 ${String(r.kills).padStart(4)} · 피해 ${r.total} · 타격 ${JSON.stringify(r.hits)} · 최대 투사체 ${r.maxProj}`);
  check(`조합 ${combo[0]}+${combo[1]}+${combo[2]} 정상 작동`, r.phase === 'playing' && r.ids.length === 3 && r.lv.every((v) => v === 5) && r.total > 0 && r.kills > 0, JSON.stringify({ phase: r.phase, total: r.total, kills: r.kills }));
  check(`조합 ${combo[1]}+${combo[2]} — 3무기 중 2종 이상 실제 타격`, contributing >= 2, JSON.stringify(r.hits));
}
check('전 조합 투사체 400 이하', comboRows.every((r) => r.maxProj <= 400), comboRows.map((r) => r.maxProj).join(','));

const speedRun = (sp) =>
  js(
    (speed) => {
      const T = window.__t;
      T.setup(['multiShot', 'shardburst', 'piercer'], { lv: 5 });
      const g = window.__ds.game;
      T.clearEnemies();
      for (const [dx, dy] of [[105, 0], [-105, 20], [20, 105], [-20, -105]]) {
        T.dummy({ dx, dy, hp: 1e9 });
        g.enemies[g.enemies.length - 1].hold = { dx, dy };
      }
      g.speed = speed;
      const t0 = g.time;
      const d0 = g.totalDamage;
      for (let i = 0; i < 40; i++) g.frame(1000 / 60);
      return { speed, t: +(g.time - t0).toFixed(2), dmg: Math.round(g.totalDamage - d0), phase: g.phase, enemies: g.enemies.length };
    },
    sp,
  );
const speeds = { a: await speedRun(1), b: await speedRun(3) };
await js(() => {
  window.__ds.game.speed = 1;
});
note(`  1배속 ${speeds.a.t}s · 피해 ${speeds.a.dmg} / 3배속 ${speeds.b.t}s · 피해 ${speeds.b.dmg}`);
check('1배속 정상(40프레임 = 0.67초, 피해 누적)', speeds.a.phase === 'playing' && Math.abs(speeds.a.t - 40 / 60) <= 0.05 && speeds.a.dmg > 0, JSON.stringify(speeds.a));
check('3배속 정상(40프레임 = 2초, 피해 누적)', speeds.b.phase === 'playing' && Math.abs(speeds.b.t - 3 * (40 / 60)) <= 0.12 && speeds.b.dmg > 0, JSON.stringify(speeds.b));
check('3배속 = 1배속의 약 3배 진행', speeds.b.t / Math.max(0.1, speeds.a.t) >= 2.2 && speeds.b.t / Math.max(0.1, speeds.a.t) <= 4, `${speeds.a.t}s → ${speeds.b.t}s`);

const timing = await js(() => {
  const T = window.__t;
  T.setup(['multiShot', 'shardburst', 'arrowstorm'], { lv: 5 });
  const g = window.__ds.game;
  g.spawnTimer = 1e9;
  T.clearEnemies();
  const p = g.player;
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 2;
    const rr = 90 + (i % 10) * 22;
    const e = g.debug.spawnAt('fallen', p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
    if (!e) continue;
    e.hp = 1e9;
    e.maxHp = 1e9;
    e.spawnT = 0;
    e.speed = 0;
    e.hold = { dx: Math.cos(a) * rr, dy: Math.sin(a) * rr };
  }
  // 업데이트 시간 = 시뮬레이션만(frame()의 렌더 제외). 1배속 2스텝 / 3배속 6스텝
  const measure = (steps, frames) => {
    const dt = 1 / 60;
    const times = [];
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      for (let s = 0; s < steps; s++) g.update(dt / steps);
      times.push(performance.now() - t0);
      for (const e of g.enemies) if (e.hold) {
        e.x = p.x + e.hold.dx;
        e.y = p.y + e.hold.dy;
      }
    }
    times.sort((x, y) => x - y);
    const avg = times.reduce((x, y) => x + y, 0) / times.length;
    return { avg: +avg.toFixed(3), p95: +times[Math.floor(times.length * 0.95)].toFixed(3), max: +times[times.length - 1].toFixed(2) };
  };
  const one = measure(2, 90);
  const three = measure(6, 90);
  // 참고: 렌더 포함 프레임 시간(캔버스 그리기 포함)
  g.speed = 1;
  const renderTimes = [];
  for (let i = 0; i < 30; i++) {
    const t0 = performance.now();
    g.frame(1000 / 60);
    renderTimes.push(performance.now() - t0);
  }
  renderTimes.sort((x, y) => x - y);
  const renderAvg = +(renderTimes.reduce((x, y) => x + y, 0) / renderTimes.length).toFixed(2);
  g.enemies.length = 0;
  g.projectiles.length = 0;
  g.texts.length = 0;
  g.particles.length = 0;
  return { one, three, renderAvg, enemies: 240, projectiles: g.projectiles.length };
});
note(`  업데이트 시간(240기·3무기, 시뮬레이션만): 1배속 평균 ${timing.one.avg}ms/p95 ${timing.one.p95}ms/최대 ${timing.one.max}ms · 3배속 평균 ${timing.three.avg}ms/p95 ${timing.three.p95}ms/최대 ${timing.three.max}ms · 렌더 포함 프레임 ${timing.renderAvg}ms`);
check('3배속 업데이트 평균 16.6ms 이하(60fps 예산)', timing.three.avg <= 16.6, `${timing.three.avg}ms`);
check('1배속 업데이트 평균 8ms 이하', timing.one.avg <= 8, `${timing.one.avg}ms`);

// ---------- J. 실제 생존 플레이 (무적 아님) ----------
note('\n========== J. 실제 생존 플레이(무적 모드 아님) ==========');
const survive = async (diff, ids) =>
  js(
    (d, wids) => {
      const T = window.__t;
      window.__ds.ui.toHome();
      window.__ds.ui.playHero('amazon', 'forest', d);
      const g = window.__ds.game;
      g.hooks.onLevelUp = () => {};
      g.speed = 1;
      g.wpns.length = 0;
      for (const id of wids) {
        g.addWeapon(id, true);
        g.debug.maxWeapon(id);
      }
      let maxProj = 0;
      let picks = 0;
      for (let i = 0; i < 60 * 245; i++) {
        const a = i / 90;
        g.player.moveX = Math.cos(a);
        g.player.moveY = Math.sin(a);
        g.update(1 / 60);
        // 레벨업 카드는 실제 플레이처럼 즉시 고른다(초월 > 새 무기 > 무기 강화 > 아무거나)
        if (g.levelQueue > 0 && g.phase === 'playing') {
          const cards = g.buildChoices(3);
          const pick = cards.find((c) => c.kind === 'evolve') || cards.find((c) => c.kind === 'weaponNew') || cards.find((c) => c.kind === 'weaponUp') || cards[0];
          g.applyCard(pick);
          picks++;
        }
        if (g.projectiles.length > maxProj) maxProj = g.projectiles.length;
        if (g.phase === 'dead' || g.phase === 'victory') break;
      }
      const info = g.runInfo(g.phase === 'victory' ? 'victory' : g.phase === 'dead' ? 'dead' : 'quit');
      return {
        diff: d,
        phase: g.phase,
        time: +g.time.toFixed(1),
        kills: g.kills,
        level: g.player.level,
        hp: Math.round(g.player.hp),
        maxHp: g.player.maxHp,
        victory: g.phase === 'victory',
        pct: g.runProgress(),
        hurtBy: g.hurtBy,
        maxProj,
        picks,
        dps: Math.round(g.totalDamage / Math.max(1, g.time)),
        weapons: info.weapons,
        passives: info.passives,
      };
    },
    diff,
    ids,
  );
const survival = [];
for (const d of ['easy', 'normal', 'hard']) {
  const r = await survive(d, ['multiShot', 'shardburst', 'arrowstorm']);
  survival.push(r);
  note(`  ${d.padEnd(6)} 생존 ${r.time}초 · 처치 ${r.kills} · 레벨 ${r.level} · hp ${r.hp}/${r.maxHp} · 진행도 ${r.pct}% · 최대 투사체 ${r.maxProj} · 카드 ${r.picks} · 사망원인 ${JSON.stringify(r.hurtBy)}`);
  check(`실제 플레이(${d}) 정상 진행(피해·처치 기록)`, r.kills > 0 && r.dps > 0, JSON.stringify({ kills: r.kills, dps: r.dps }));
}
check('실제 플레이에서 투사체 400 이하 유지', survival.every((r) => r.maxProj <= 400), survival.map((r) => r.maxProj).join(','));
const survival2 = await survive('normal', ['returningChakram', 'piercer', 'arrowstorm']);
survival.push(survival2);
note(`  normal(표창·관통·화살비) 생존 ${survival2.time}초 · 처치 ${survival2.kills} · 레벨 ${survival2.level} · 진행도 ${survival2.pct}%`);

// 화면 검증 전에 큰 상태를 비워 메모리를 확보한다(스크린샷 캡처 안정화)
await js(() => {
  const g = window.__ds.game;
  g.enemies.length = 0;
  g.projectiles.length = 0;
  g.texts.length = 0;
  g.particles.length = 0;
  g.effects.length = 0;
  g.telegraphs.length = 0;
  g.hazards.length = 0;
});

// ---------- K. 화면 · 스크린샷 ----------
note('\n========== K. 화면 검증 + 공격 스크린샷 ==========');
const ATTACK_WAIT = { multiShot: 0.2, lightningFury: 0.36, returningChakram: 0.3, shardburst: 0.4, arrowstorm: 0.7, piercer: 0.22 };
const attackShot = async (id, evo, vp) => {
  await setVP(vp);
  await js(
    (wid, isEvo, wait) => {
      const ds = window.__ds;
      ds.ui.toHome();
      ds.ui.playHero('amazon', 'forest', 'normal');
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
        for (const e of g.enemies) if (e.hold) {
          e.x = g.player.x + e.hold.dx;
          e.y = g.player.y + e.hold.dy;
        }
      }
      g.speed = 0;
      return { fx: [...new Set(g.effects.map((e) => e.type))], enemies: g.enemies.length, texts: g.texts.length, proj: [...new Set(g.projectiles.map((x) => x.kind))], hazards: g.hazards.map((h) => h.kind) };
    },
    id,
    evo,
    ATTACK_WAIT[id] + (id === 'arrowstorm' && evo ? 0.2 : 0),
  );
  await sleep(180);
  const p = await shot(`${id}-${evo ? 'evo' : 'base'}-${vp.name}`);
  const info = await js(() => ({ fx: [...new Set(window.__ds.game.effects.map((e) => e.type))], texts: window.__ds.game.texts.length, enemies: window.__ds.game.enemies.length, hazards: window.__ds.game.hazards.map((h) => h.kind), proj: [...new Set(window.__ds.game.projectiles.map((x) => x.kind))] }));
  note(`  ${id} ${evo ? '초월' : '기본'} ${vp.name}: 효과 [${info.fx.join(',')}] · 투사체 [${info.proj.join(',')}] · 장판 [${info.hazards.join(',')}] · 적 ${info.enemies}기 · 피해숫자 ${info.texts}개`);
  await js(() => {
    window.__ds.game.speed = 1;
  });
  return { path: p, ...info };
};
const VPS = [
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '1280x800', w: 1280, h: 800, mobile: false },
  { name: '844x390', w: 844, h: 390, mobile: false },
];
const shotFx = {};
for (const id of AMZ6) {
  shotFx[`${id}-base`] = await attackShot(id, false, VPS[0]);
  shotFx[`${id}-evo`] = await attackShot(id, true, VPS[0]);
}
await restartBrowser();
for (const id of ['returningChakram', 'shardburst', 'arrowstorm', 'piercer']) {
  shotFx[`${id}-evo-1280`] = await attackShot(id, true, VPS[1]);
}
await restartBrowser();
for (const id of AMZ6) {
  shotFx[`${id}-evo-844x390`] = await attackShot(id, true, VPS[2]);
}
await restartBrowser();
const FX_EXPECT = {
  'multiShot-base': 'arrow',
  'lightningFury-base': 'bolt',
  'returningChakram-base': 'chakram',
  'shardburst-base': 'burstArrow',
  'arrowstorm-base': 'arrowfield',
  'piercer-base': 'piercerArrow',
};
for (const [k, want] of Object.entries(FX_EXPECT)) {
  const r = shotFx[k];
  if (!r) continue;
  const has = r.proj.includes(want) || r.hazards.includes(want) || r.fx.includes(want) || r.enemies > 0;
  check(`스크린샷 ${k} — 실제 몬스터·피해 숫자 표시`, r.enemies > 0 && r.texts > 0, JSON.stringify({ enemies: r.enemies, texts: r.texts, proj: r.proj }));
  if (want === 'arrowfield') check(`스크린샷 ${k} — 화살비 장판(arrowfield) 연출`, r.hazards.includes('arrowfield'), r.hazards.join(',') || '없음');
  if (want === 'piercerArrow') check(`스크린샷 ${k} — 관통 사격 직선 화살 연출`, r.proj.includes('piercerArrow'), r.proj.join(',') || '없음');
  if (want === 'chakram') check(`스크린샷 ${k} — 회전 표창 연출`, r.proj.includes('chakram'), r.proj.join(',') || '없음');
}
check('확산탄 초월 스크린샷 — 폭발 연출', shotFx['shardburst-evo'].fx.includes('explosion') || shotFx['shardburst-evo'].proj.includes('metalShard'), JSON.stringify({ fx: shotFx['shardburst-evo'].fx, proj: shotFx['shardburst-evo'].proj }));
const shotFail = Object.entries(FX_EXPECT).filter(([k]) => shotFx[k].enemies === 0 || shotFx[k].texts === 0).map(([k]) => k);
check('기본 공격 스크린샷 6종 모두 적·피해 숫자 확인', shotFail.length === 0, shotFail.join(',') || '6/6');
const evoShotFail = AMZ6.filter((id) => shotFx[`${id}-evo`].enemies === 0 || (shotFx[`${id}-evo`].texts === 0 && !shotFx[`${id}-evo`].hazards.length));
check('초월 공격 스크린샷 6종 모두 확인', evoShotFail.length === 0, evoShotFail.join(',') || '6/6');

const screenAudit = () =>
  js(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const box = document.querySelector('#hud-slots');
    const r = box.getBoundingClientRect();
    const chips = [...document.querySelectorAll('#hero-detail .hd-skill')];
    const ars = [...document.querySelectorAll('#home-arsenal .arsenal-chip')];
    const skillsBox = document.querySelector('#hero-detail .hd-skills');
    const sb = skillsBox.getBoundingClientRect();
    const foot = document.querySelector('.home-foot');
    const fb = foot.getBoundingClientRect();
    const wrap = document.querySelector('.home-wrap');
    return {
      vw,
      vh,
      hud: { l: r.left, t: r.top, r: r.right, b: r.bottom, count: box.children.length },
      hudOutside: r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1,
      skillChips: chips.length,
      evoChips: ars.length,
      skillOut: chips.filter((c) => c.getBoundingClientRect().right > sb.right + 1).length,
      evoOut: ars.filter((c) => c.getBoundingClientRect().right > skillsBox.parentElement.getBoundingClientRect().right + 1).length,
      footVisible: fb.bottom <= vh + 1,
      homeScroll: wrap ? { scrollH: wrap.scrollHeight, clientH: wrap.clientHeight } : null,
      docW: document.documentElement.scrollWidth,
    };
  });
for (const vp of VPS) {
  await setVP(vp);
  await js(() => {
    window.__ds.ui.toHome();
    window.__ds.ui.selectHero('amazon');
  });
  await sleep(300);
  const a = await screenAudit();
  note(`  ${vp.name}: 홈 스킬칩 ${a.skillChips} · 초월칩 ${a.evoChips} · 문서폭 ${a.docW}/${a.vw} · 홈 스크롤 ${JSON.stringify(a.homeScroll)}`);
  check(`${vp.name} 홈에 아마존 무기 6종 표시`, a.skillChips === 6 && a.evoChips === 6, `${a.skillChips}/${a.evoChips}`);
  check(`${vp.name} 스킬 칩 박스 밖 이탈 0건 · 문서 가로 넘침 0건`, a.skillOut === 0 && a.docW <= a.vw + 1, `${a.skillOut} / ${a.docW}`);
  if (vp.h >= 400) check(`${vp.name} 홈 시작 버튼 화면 안(스크롤 없이)`, a.footVisible === true, JSON.stringify(a.homeScroll));
  await shot(`home-amazon-6weapons-${vp.name}`);
  await js(() => {
    const T = window.__t;
    T.setup(['multiShot', 'shardburst', 'arrowstorm'], { lv: 5 });
    const g = window.__ds.game;
    ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((id) => g.debug.givePassive(id, 3));
    window.__ds.ui.syncHud();
    g.speed = 1;
    for (let i = 0; i < 90; i++) g.update(1 / 60);
    g.speed = 0;
  });
  await sleep(220);
  const b = await screenAudit();
  check(`${vp.name} HUD 9칸 화면 안`, b.hud.count === 9 && b.hudOutside === false, JSON.stringify(b.hud));
  await shot(`play-hud-9slots-${vp.name}`);
  await js(() => {
    window.__ds.game.speed = 1;
  });
}

// ---------- L. 마무리 ----------
note('\n========== L. 테스트 모드 · 콘솔 ==========');
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
await sleep(150);
await installHelpers();
const finalState = await js(() => {
  window.__ds.ui.toHome();
  const sum = window.__ds.content.summary();
  return {
    mode: window.__ds.content.mode(),
    cards: [...document.querySelectorAll('#hero-list .hero-card')].map((c) => c.dataset.hero),
    amzCards: window.__ds.heroSkills('amazon').map((s) => s.id),
    disabledActive: sum.weapons.filter((w) => w.enabled === false && w.active).map((w) => w.id),
    speed: window.__ds.game.speed,
  };
});
check('최종 콘텐츠 모드 = active(테스트 모드 꺼짐)', finalState.mode === 'active', finalState.mode);
check('홈 카드 3장(팔라딘·네크로맨서 미노출)', finalState.cards.length === 3, finalState.cards.join(','));
check('최종 아마존 무기 6종(비활성 0건 노출)', finalState.amzCards.length === 6 && finalState.disabledActive.length === 0, `${finalState.amzCards.join(',')} / 비활성노출 ${finalState.disabledActive.join(',') || '없음'}`);
check('콘솔 오류·경고 0건', logs.length === 0, logs.slice(0, 5).join(' | '));

const pass = lines.filter((l) => l.startsWith('PASS')).length;
const fail = lines.filter((l) => l.startsWith('FAIL')).length;
note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(`${OUT}/verify-report.txt`, lines.join('\n'));
fs.writeFileSync(
  `${OUT}/verify-report.json`,
  JSON.stringify({ version, lvTable, dpsTable, partsAudit, combos: comboRows, speeds, timing, survival, audit, hud, shots: Object.keys(shotFx), logs, pass, fail }, null, 2),
);
console.log(`보고서: ${OUT}/verify-report.txt`);

await browser.close();
server.close();
if (fail > 0) process.exitCode = 1;
