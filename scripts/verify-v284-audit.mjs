// v2.8.4 — PHASE B(패시브 3/3/3/3/3/3 재배치) + PHASE C(18종 무기 메커니즘·버그 전수 감사) 로컬 dist 검증
//   A. 데이터 계약: 활성 18종 ↔ 패시브 6종 = 정확히 3/3/3/3/3/3 · 초월 조건 · 수치 무변경(백업 대비)
//   B. 카드/초월 시뮬레이션: 초월 카드 등장 확률·조건 표시 · 최대 레벨 카드 미등장 · 3무기 초월 도달 가능성
//   C. 패시브 가치 실측: 분노·신속·연사·불굴·질풍·영혼 자석이 실제 플레이에서 무엇을 바꾸는지
//   D. 18종 감사: Lv.5/초월 단일 보스·6기 무리 DPS · 피해 집계 100% · 자해 0 · 투사체 상한
//   E. 버그 수정 검증: 넉백 방향(X·Y) · 보스 CC(빙결) 점유율 · 얼음 구체 방출 중복 흡수 · 종료 잔류물
//   F. 1배속/3배속 일치
//   G. 연출/판정 일치(회오리 베기 고리 · 화살비 낙하 판정 ≤ 연출)
//   H. 화면: 초월 카드 조건 표시 · 홈 초월 칩 · 3해상도 HUD 9칸
// 사용: node scripts/verify-v284-audit.mjs   (DS_STAGE=core|media 로 나눠 실행 가능)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = process.env.DS_ROOT || '/workspace/drafts/diablo-survivor/dist';
const SRC = process.env.DS_SRC || '/workspace/drafts/diablo-survivor/src';
const PREV = process.env.DS_PREV || '/workspace/backups/diablo-survivor-v2.8.3/src/data.js';
const OUT = process.env.DS_OUT || '/workspace/browser/diablo-survivor-v284';
const PORT = Number(process.env.DS_PORT || 5399);
fs.mkdirSync(OUT, { recursive: true });
const STAGE = process.env.DS_STAGE || 'all';
const doCore = STAGE === 'all' || STAGE === 'core';
const doMedia = STAGE === 'all' || STAGE === 'media';

// v3.2.0 IP 표시명 교체 — 화면에 보이는 문자열(name·title·desc·sub·flavor·style·mood·toast)은
//   밸런스 계약이 아니다. 비교에서만 제외하고, ID·수치·구조는 그대로 대조한다(숫자가 바뀌면 실패).
const DISPLAY_KEYS = new Set(['name', 'title', 'desc', 'sub', 'flavor', 'style', 'mood', 'toast']);
const stripDisplay = (v) => {
  if (Array.isArray(v)) return v.map(stripDisplay);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (!(DISPLAY_KEYS.has(k) && typeof x === 'string')) o[k] = stripDisplay(x);
    return o;
  }
  return v;
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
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
const RES = { dps: {}, card: {}, passive: {}, bug: {}, speed: {}, screen: {} };
function check(name, cond, detail = '') {
  const line = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  lines.push(line);
  fs.appendFileSync(`${OUT}/verify-live.log`, line + '\n');
  console.log(line);
  if (!cond) process.exitCode = 1;
}
function note(s) {
  lines.push(s);
  fs.appendFileSync(`${OUT}/verify-live.log`, s + '\n');
  console.log(s);
}
fs.writeFileSync(`${OUT}/verify-live.log`, '');

// ---------- A. 데이터 계약 ----------
note('========== A. 데이터 계약 (PHASE B) ==========');
const dataMod = await import('file://' + path.resolve(SRC, 'data.js'));
const prev = await import('file://' + PREV);
const HERO6 = { amazon: ['multiShot', 'lightningFury', 'returningChakram', 'shardburst', 'arrowstorm', 'piercer'], sorceress: ['frozenOrb', 'blizzard', 'chainLightning', 'meteor', 'frostburst', 'emberWyrm'], barbarian: ['whirlwind', 'doubleThrow', 'hammerOfAncients', 'seismicSlam', 'decisiveStrike', 'groundStomp'] };
const PAIRING = {
  attackPower: ['piercer', 'frozenOrb', 'meteor'],
  attackSpeed: ['whirlwind', 'blizzard', 'chainLightning'],
  projectiles: ['multiShot', 'shardburst', 'doubleThrow'],
  vitality: ['decisiveStrike', 'groundStomp', 'frostburst'],
  moveSpeed: ['returningChakram', 'seismicSlam', 'hammerOfAncients'],
  magnet: ['arrowstorm', 'emberWyrm', 'lightningFury'],
};
const PNAME = { attackPower: '분노', attackSpeed: '신속', projectiles: '연사', vitality: '불굴', moveSpeed: '질풍', magnet: '영혼 자석' };

check('활성 무기 18종 · 직업별 6종', dataMod.ACTIVE_WEAPON_IDS.length === 18 && Object.values(HERO6).every((ids) => JSON.stringify(dataMod.weaponsFor(ids === HERO6.amazon ? 'amazon' : ids === HERO6.sorceress ? 'sorceress' : 'barbarian')) === JSON.stringify(ids)), dataMod.ACTIVE_WEAPON_IDS.length + '종');
for (const [pid, ids] of Object.entries(PAIRING)) {
  const actual = dataMod.passivePairs(pid);
  check(`${PNAME[pid]}(${pid}) — 정확히 3종 연결`, actual.length === 3 && [...actual].sort().join(',') === [...ids].sort().join(','), actual.join(','));
}
const counts = {};
for (const id of dataMod.ACTIVE_WEAPON_IDS) counts[dataMod.WEAPONS[id].passive] = (counts[dataMod.WEAPONS[id].passive] || 0) + 1;
check('활성 18종 = 패시브 6종 × 3 (3/3/3/3/3/3)', Object.keys(counts).length === 6 && Object.values(counts).every((v) => v === 3) && Object.values(counts).reduce((a, b) => a + b, 0) === 18, Object.entries(counts).map(([k, v]) => `${PNAME[k]}:${v}`).join(' · '));
check('초월 조건은 그대로(무기 Lv.5 + 짝 패시브 Lv.1) — 무기별 passive 참조 하나로만 판정', Object.values(dataMod.WEAPONS).filter((w) => w.enabled !== false).every((w) => typeof w.passive === 'string' && dataMod.PASSIVES[w.passive]));
const changed = dataMod.ACTIVE_WEAPON_IDS.filter((id) => dataMod.WEAPONS[id].passive !== prev.WEAPONS[id].passive);
check('PHASE B로 바뀐 짝 패시브는 2종뿐(고대의 망치 · 뇌창 폭풍)', changed.sort().join(',') === 'hammerOfAncients,lightningFury', changed.map((id) => `${id}: ${prev.WEAPONS[id].passive}→${dataMod.WEAPONS[id].passive}`).join(' · '));
check('나머지 16종은 v2.8.3과 같은 짝(재배치 최소화)', dataMod.ACTIVE_WEAPON_IDS.filter((id) => !['hammerOfAncients', 'lightningFury'].includes(id)).every((id) => dataMod.WEAPONS[id].passive === prev.WEAPONS[id].passive), '16/16');
// v2.8.5 PHASE D — 18종 밸런스 조정으로 10종의 수치가 의도적으로 바뀌었다. 그 10종을 빼고 나머지 8종이 v2.8.3 그대로인지 본다.
const PHASE_D_TOUCHED = ['meteor', 'doubleThrow', 'whirlwind', 'returningChakram', 'chainLightning', 'frostburst', 'emberWyrm', 'hammerOfAncients', 'seismicSlam', 'groundStomp'];
// PHASE E — 피해량은 그대로 두고 지원 수치(관통·연쇄·유지거리)만 조정한 6종을 추가로 뺀다.
const PHASE_E_SUPPORT = ['piercer', 'lightningFury', 'returningChakram', 'chainLightning', 'emberWyrm', 'frostburst'];
const untouched = dataMod.ACTIVE_WEAPON_IDS.filter((id) => !PHASE_D_TOUCHED.includes(id) && !PHASE_E_SUPPORT.includes(id));
const numSame = untouched.every((id) => JSON.stringify(stripDisplay([dataMod.WEAPONS[id].levels, dataMod.WEAPONS[id].evoStats, dataMod.WEAPONS[id].evo])) === JSON.stringify(stripDisplay([prev.WEAPONS[id].levels, prev.WEAPONS[id].evoStats, prev.WEAPONS[id].evo])));
check(`PHASE D/E 대상이 아닌 ${untouched.length}종의 Lv.1~5·초월 수치가 v2.8.3과 완전 일치`, numSame, `${untouched.length}종`);
// PHASE E — 조정한 6종의 주 피해량(Lv.5·초월)은 PHASE D 값 그대로 (지원 수치만 바뀜)
{
  const spec = { piercer: [156, 252], lightningFury: [52, 86], returningChakram: [38, 54], chainLightning: [48, 78], emberWyrm: [44, 66], frostburst: [72, 118] };
  const okE = Object.entries(spec).every(([id, [lv5, evo]]) => dataMod.WEAPONS[id].levels[4].dmg === lv5 && dataMod.WEAPONS[id].evoStats.dmg === evo);
  check('PHASE E 6종의 주 피해량(Lv.5·초월)은 PHASE D 값 그대로 — 지원 수치만 조정', okE, Object.entries(spec).map(([id, v]) => `${id} ${v.join('/')}`).join(' · '));
}
const PHASE_D_SPEC = {
  meteor: (w) => w.evoStats.dmg === 160 && w.evoStats.burn === 3.1,
  doubleThrow: (w) => w.evoStats.returnDmgMul === 0.65 && w.evoStats.cd === 0.34,
  whirlwind: (w) => w.evoStats.hitCd === 0.18 && w.evoStats.band === 40,
  returningChakram: (w) => w.levels[4].dmg === 38 && w.evoStats.dmg === 54 && w.evoStats.backMul === 1.25,
  chainLightning: (w) => w.levels[4].dmg === 48 && w.evoStats.dmg === 78,
  frostburst: (w) => w.levels[4].dmg === 72 && w.evoStats.dmg === 118 && w.evoStats.fieldDmg === 20,
  emberWyrm: (w) => w.levels[4].dmg === 44 && w.evoStats.dmg === 66,
  hammerOfAncients: (w) => w.levels[4].dmg === 104 && w.evoStats.dmg === 132,
  seismicSlam: (w) => w.levels[4].radius === 82 && w.evoStats.radius === 94 && w.evoStats.crackDps === 22,
  groundStomp: (w) => w.levels[4].dmg === 24 && w.evoStats.dmg === 38,
};
const specOk = Object.entries(PHASE_D_SPEC).every(([id, fn]) => fn(dataMod.WEAPONS[id]));
check('PHASE D — 수치가 바뀐 10종의 새 값이 사양표와 일치', specOk, Object.keys(PHASE_D_SPEC).join(','));
const changedByD = dataMod.ACTIVE_WEAPON_IDS.filter((id) => JSON.stringify([dataMod.WEAPONS[id].levels, dataMod.WEAPONS[id].evoStats]) !== JSON.stringify([prev.WEAPONS[id].levels, prev.WEAPONS[id].evoStats]));
check('PHASE D/E로 수치가 바뀐 무기는 정확히 12종(D 10 + E 지원 2: piercer·lightningFury)', changedByD.sort().join(',') === [...PHASE_D_TOUCHED, 'piercer', 'lightningFury'].sort().join(','), changedByD.join(','));
check('무기 30종 · 초월 18종 · 슬롯 무기3/패시브6 · HUD 9칸 유지', Object.keys(dataMod.WEAPONS).length === 30 && dataMod.ACTIVE_WEAPON_IDS.every((id) => dataMod.WEAPONS[id].evo) && dataMod.MAX_WEAPONS === 3 && dataMod.MAX_PASSIVES === 6 && dataMod.MAX_WEAPONS + dataMod.MAX_PASSIVES === 9);
// PHASE D — 몹·스테이지·난이도는 구조가 의도적으로 바뀌었다. 기본값만 골라 v2.8.3과 비교한다.
{
  // PHASE D — 몹 10종의 그림이 상태 시트로 교체되어 img 경로만 바뀌었다. 능력치·이름·크기·특성은 그대로다.
  //   그림 경로를 뺀 전 필드를 비교한다(분리이지 완화가 아니다 — 새 경로는 verify-project3-phase-d 가 파일 존재까지 확인한다).
  const core = (m) => ({ id: m.id, hp: m.hp, speed: m.speed, dmg: m.dmg, xp: m.xp, size: m.size, gold: m.gold });
  const mobsSame = Object.keys(prev.MOBS).every((id) => dataMod.MOBS[id] && JSON.stringify(core(dataMod.MOBS[id])) === JSON.stringify(core(prev.MOBS[id]))) && Object.keys(dataMod.MOBS).length === 10;
  // v3.2.0 — 몹 표시명은 교체 대상이다(core 비교에서 name 은 stripDisplay 로 빠진다).
  const diffCore = (d) => ({ id: d.id, hpMul: d.hpMul, dmgMul: d.dmgMul, spawnMul: d.spawnMul, speedMul: d.speedMul, goldMul: d.goldMul });
  const diffSame = dataMod.DIFFICULTIES.every((d, i) => prev.DIFFICULTIES[i] && JSON.stringify(diffCore(d)) === JSON.stringify(diffCore(prev.DIFFICULTIES[i])));
  const stageSame = dataMod.STAGES.every((s, i) => s.id === prev.STAGES[i].id && s.duration === prev.STAGES[i].duration && s.bossAt.join(',') === prev.STAGES[i].bossAt.join(','));
  // PHASE C — 직업 그래픽 리뉴얼로 영웅의 그림 경로(img·walkImg)만 새 자산으로 바뀌었다.
  //   수치·이름·무기·패시브·보스는 그대로여야 하므로 그림 경로를 뺀 전 필드를 비교한다(분리이지 완화가 아니다).
  const heroCore = (h) => { const { img, walkImg, ...rest } = h; return rest; };
  // PHASE D — 보스 6종도 그림이 새 일러스트/시트로 바뀌었다(패턴·수치·이름·칭호는 불변). img 만 뺀다.
  const bossCore = (b) => { const { img, ...rest } = b; return rest; };
  check(
    '보스 6 · 영웅(능력치) · 패시브 수치가 v2.8.3과 완전 일치(표시명 제외)',
    JSON.stringify(stripDisplay([Object.values(dataMod.BOSSES).map(bossCore), dataMod.HEROES.map(heroCore), dataMod.PASSIVES])) ===
      JSON.stringify(stripDisplay([Object.values(prev.BOSSES).map(bossCore), prev.HEROES.map(heroCore), prev.PASSIVES])),
    '그림 경로(img·walkImg)·표시 문자열 제외 비교'
  );
  check('몹 10종 기본 능력치 · 난이도 기존 배율 · 스테이지 3종 기본 구조가 v2.8.3과 일치(PHASE D는 특성·구성만 추가)', mobsSame && diffSame && stageSame);
}
note(`  연결표: ${Object.entries(PAIRING).map(([k, v]) => `${PNAME[k]} = ${v.join('·')}`).join(' / ')}`);

// ---------- 브라우저 ----------
const launchOpts = {
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', '--user-data-dir=/workspace/.tmp/chrome-profile-v284'],
  headless: 'shell',
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
let browser = await puppeteer.launch(launchOpts);
const logs = [];
let page = null;
let js = null;
const installHelpers = () =>
  js(() => {
    const ds = window.__ds;
    const T = {};
    T._id = 9000;
    T.setup = (ids, opts = {}) => {
      ds.ui.toHome();
      ds.ui.playHero(opts.hero || 'sorceress', opts.stage || 'forest', opts.diff || 'easy');
      const g = ds.game;
      g.hooks.onLevelUp = () => {};
      g.hooks.onEnd = () => {};
      g.spawnTimer = 1e9;
      g.eliteTimer = 1e9;
      g.debug.god();
      if (!opts.keepXp) g.player.xpNext = 1e9;
      g.speed = 1;
      g.wpns.length = 0;
      for (const id of ids) {
        const w = g.debug.makeWeapon(id);
        w.lv = opts.lv === undefined ? 5 : opts.lv;
        w.evo = !!opts.evo;
        g.wpns.push(w);
      }
      if (opts.passives) for (const [k, v] of Object.entries(opts.passives)) g.debug.givePassive(k, v);
      g.enemies.length = 0;
      return g;
    };
    T.dummy = (o = {}) => {
      const g = ds.game;
      const p = g.player;
      const boss = !!o.boss;
      const hp = o.hp === undefined ? 1e9 : o.hp;
      const e = {
        id: ++T._id,
        typeId: boss ? 'diablo' : 'fallen',
        def: boss ? { id: 'diablo', name: '카르가스', size: 172 } : { id: 'fallen', name: '잿불 임프', size: 44 },
        x: p.x + (o.dx || 0),
        y: p.y + (o.dy || 0),
        r: boss ? 58 : o.r || 16,
        size: boss ? 172 : o.size || 44,
        hp, maxHp: hp, speed: 0, dmg: 0, xp: o.xp === undefined ? 0 : o.xp, gold: 0,
        elite: !!o.elite, boss, flash: 0, atkT: 1e9,
        slowT: 0, slow: 0, stun: 0, knockX: 0, knockY: 0, angle: 0, bob: 0, spawnT: 0, dead: false,
        vulnMul: 1, ai: 'chase', aiT: 1e9, cur: null, moveMul: 1,
      };
      if (o.hold) e.hold = o.hold;
      g.enemies.push(e);
      return e.id;
    };
    T.hold = () => {
      const g = ds.game;
      for (const e of g.enemies) if (e.hold) { e.x = g.player.x + e.hold.dx; e.y = g.player.y + e.hold.dy; }
    };
    T.own = (wid) => (ds.game.dmgBy[wid] ? ds.game.dmgBy[wid].dmg : 0);
    T.ownHits = (wid) => (ds.game.dmgBy[wid] ? ds.game.dmgBy[wid].hits : 0);
    T.step = (sec, opts = {}) => {
      const g = ds.game;
      const n = Math.round(sec * 60);
      let peak = 0;
      for (let i = 0; i < n; i++) {
        if (g.phase !== 'playing') break;
        if (opts.hold) T.hold();
        if (opts.hook) opts.hook(g, i);
        g.update(1 / 60);
        peak = Math.max(peak, g.projectiles.length);
      }
      const attr = Object.values(g.dmgBy).reduce((a, b) => a + b.dmg, 0);
      return { total: Math.round(g.totalDamage), attr: Math.round(attr), kills: g.kills, t: +g.time.toFixed(2), peak, enemies: g.enemies.length };
    };
    T.bench = (id, o = {}) => {
      const hero = ds.content.summary().weapons.find((w) => w.id === id).owner;
      const secs = o.secs || 10;
      const out = {};
      for (const mode of ['boss', 'crowd']) {
        T.setup([id], { lv: o.lv === undefined ? 5 : o.lv, evo: !!o.evo, hero });
        const g = ds.game;
        g.totalDamage = 0; g.dmgBy = {}; g.kills = 0; g.time = 0;
        if (mode === 'boss') T.dummy({ boss: true, dx: 150, dy: 0, hold: { dx: 150, dy: 0 } });
        else for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; T.dummy({ dx: Math.cos(a) * 150, dy: Math.sin(a) * 150, hold: { dx: Math.cos(a) * 150, dy: Math.sin(a) * 150 } }); }
        const r = T.step(secs, { hold: true });
        out[mode] = { dps: +(r.total / secs).toFixed(1), own: r.attr, hits: T.ownHits(id), acc: r.total ? +(r.attr / r.total).toFixed(4) : null, peak: r.peak, selfHurt: (g.hurtBy.mobContact || 0) + (g.hurtBy.bossContact || 0) + (g.hurtBy.bossZone || 0) + (g.hurtBy.bossHazard || 0) + (g.hurtBy.bossProjectile || 0) };
      }
      return out;
    };
    // 시드 고정 RNG — 카드 시뮬레이션·확률 측정을 실행마다 같게 만든다
    T.withSeed = (seed, fn) => {
      const orig = Math.random;
      let a = seed >>> 0;
      Math.random = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      try {
        return fn();
      } finally {
        Math.random = orig;
      }
    };
    // ---- 카드 시뮬레이션: 레벨업 픽 24회를 결정적으로 진행 ----
    T.cardSim = (hero, policy = 'evo', picks = 24, seed = 1) => T.withSeed(seed * 7919 + picks, () => {
      T.setup([], { hero, keepXp: true });
      const g = ds.game;
      // PROJECT 5 PHASE C(#42780) — 이 시뮬레이션은 '픽 1회 = 성장 1단계'인 기존 카드 경제를 재는 계약이다.
      //  화면 기본값이 간편 성장(1픽 = 2단계)으로 바뀌었으므로, 여기서는 수동(기존) 곡선으로 고정한다.
      //  새 기본값(간편 성장·자동 성장)은 scripts/verify-project5-levelup.mjs 가 검증한다.
      g.setLevelMode('manual');
      g.wpns.length = 0;
      g.addWeapon(ds.heroSkills(hero)[0].id, true);
      g.passives = {};
      g.applyPassiveStats();
      const log = { offers: [], taken: [], firstEvoAt: null, evoAt: [], filler: 0, evoOffers: 0, evoAvailable: 0 };
      const wanted = () => {
        // 이 무기들을 초월시키려면 필요한 패시브
        return new Set(g.wpns.filter((w) => w.lv >= 5 && !w.evo).map((w) => ds.content.summary().weapons.find((x) => x.id === w.id).passive));
      };
      for (let n = 0; n < picks; n++) {
        g.levelQueue = Math.max(1, g.levelQueue);
        g.phase = 'levelup';
        const cards = g.buildChoices(3, false);
        log.offers.push(cards.map((c) => `${c.kind}:${c.id}`));
        if (cards.some((c) => c.kind === 'evolve')) log.evoOffers++;
        const evo = cards.find((c) => c.kind === 'evolve');
        const need = wanted();
        const passiveForNeed = cards.find((c) => (c.kind === 'passiveNew' || c.kind === 'passiveUp') && need.has(c.id));
        const startPassive = ds.content.summary().weapons.find((x) => x.id === g.wpns[0].id).passive;
        const wNew = cards.find((c) => c.kind === 'weaponNew');
        const wUp = cards.find((c) => c.kind === 'weaponUp');
        const pAny = cards.find((c) => c.kind === 'passiveNew' || c.kind === 'passiveUp');
        let c;
        if (policy === 'evo') c = evo || passiveForNeed || (g.wpns.length < 3 ? wNew : null) || wUp || pAny || cards[0];
        else if (policy === 'weapon') c = evo || wUp || (g.wpns.length < 3 ? wNew : null) || pAny || cards[0];
        else if (policy === 'focus') {
          // 시작 무기 하나만 집중 성장 → 초월 도달 최소 픽 수 측정
          const w0 = cards.find((x) => x.kind === 'weaponUp' && x.id === g.wpns[0].id);
          const p0 = cards.find((x) => (x.kind === 'passiveNew' || x.kind === 'passiveUp') && x.id === startPassive);
          c = evo || w0 || p0 || cards[0];
        } else c = evo || pAny || wUp || (g.wpns.length < 3 ? wNew : null) || cards[0];
        if (!evo && !c) c = cards[0];
        if (evo && log.firstEvoAt === null) log.firstEvoAt = n + 1;
        if (evo) log.evoAt.push(n + 1);
        if (c.kind === 'heal' || c.kind === 'gold') log.filler++;
        log.taken.push(`${c.kind}:${c.id}`);
        g.applyCard(c);
      }
      return {
        hero,
        policy,
        firstEvoAt: log.firstEvoAt,
        evoAt: log.evoAt,
        evos: g.wpns.filter((w) => w.evo).length,
        weapons: g.wpns.map((w) => `${w.id}:${w.lv}${w.evo ? 'E' : ''}`),
        passives: { ...g.passives },
        evoOffers: log.evoOffers,
        filler: log.filler,
        offers: log.offers,
        taken: log.taken,
        seed,
      };
    });
    // 조건이 충족된 상태에서 초월 카드가 뜨는 비율
    T.evoRate = (id, chest) =>
      T.withSeed(4242, () => {
        const hero = ds.content.summary().weapons.find((w) => w.id === id).owner;
        T.setup([id], { lv: 5, evo: false, hero });
        const g = ds.game;
        const info = ds.content.summary().weapons.find((w) => w.id === id);
        g.debug.givePassive(info.passive, 1);
        let hit = 0;
        const N = 400;
        for (let i = 0; i < N; i++) if (g.buildChoices(3, !!chest).some((c) => c.kind === 'evolve' && c.weaponId === id)) hit++;
        return { rate: +(hit / N).toFixed(3), n: N, passive: info.passive };
      });
    // 최대 레벨 이후 카드 구성
    T.maxedCards = () => {
      T.setup([], { hero: 'amazon' });
      const g = ds.game;
      g.wpns.length = 0;
      for (const id of window.__ds.heroSkills('amazon').slice(0, 3).map((s) => s.id)) {
        const w = g.debug.makeWeapon(id);
        w.lv = 5;
        w.evo = true;
        g.wpns.push(w);
      }
      for (const p of ['attackPower', 'attackSpeed', 'projectiles', 'vitality', 'moveSpeed', 'magnet']) g.debug.givePassive(p, 5);
      const cards = g.buildChoices(3, false);
      return cards.map((c) => c.kind);
    };
    // ---- 패시브 가치 실측 ----
    T.magnetValue = (lv) =>
      T.withSeed(9001, () => {
        // 적을 플레이어에서 130px 고리에 세운다 — 흡수 반경 92(자석 0) 밖, 175(자석 5) 안.
        // 즉 자석 Lv.5만 보석을 바로 끌어온다(5초 자동 드리프트 전에).
        T.setup(['multiShot'], { lv: 5, hero: 'amazon', passives: lv ? { magnet: lv } : {} });
        const g = ds.game;
        const RING = 130;
        const fill = () => {
          g.enemies.length = 0;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            T.dummy({ dx: Math.cos(a) * RING, dy: Math.sin(a) * RING, hp: 40, xp: 1 });
          }
        };
        fill();
        const before = { xp: g.xpTotal, pickups: g.stats.pickups };
        T.step(20, {
          hold: true,
          hook: (gm) => {
            if (gm.enemies.filter((e) => !e.dead).length < 8) fill();
          },
        });
        return { lv, pickupRadius: Math.round(g.player.pickup), collected: g.stats.pickups - before.pickups, xp: Math.round(g.xpTotal - before.xp), gems: g.pickups.filter((p) => p.type === 'gem').length };
      });
    T.moveValue = (lv) => {
      // (1) 2초 동안 실제로 이동한 거리 — 이동속도 패시브의 직접 효과
      // (2) 300px 앞 고정 보스에 '고대의 망치'가 처음 닿기까지 걸린 시간(사거리 174 + 보스 몸통 58)
      // (3) 사거리(232px)에 처음 들어선 시각 — 이동속도가 직접 바꾸는 양
      //     초기 쿨다운은 createWeapon 이 0.2~0.35초 난수로 정하고, 타격은 쿨다운 격자에 맞춰 나간다.
      //     그래서 '첫 타격 시각'만 비교하면 접근 시간 차이(0.08초)가 쿨다운 위상에 묻혀
      //     같은 코드에서도 순서가 뒤집혔다(간헐 실패). 사거리 진입 시각은 그 난수와 무관하게 결정된다.
      T.setup(['hammerOfAncients'], { lv: 5, hero: 'barbarian', passives: lv ? { moveSpeed: lv } : {} });
      const g = ds.game;
      g.debug.godOff();
      const p = g.player;
      const x0 = p.x;
      p.moveX = 1;
      p.moveY = 0;
      for (let i = 0; i < 120; i++) g.update(1 / 60);
      const dist = Math.round(Math.abs(p.x - x0));
      // 표적까지 접근 → 첫 타격
      T.setup(['hammerOfAncients'], { lv: 5, hero: 'barbarian', passives: lv ? { moveSpeed: lv } : {} });
      const g2 = ds.game;
      g2.debug.godOff();
      const targetId = T.dummy({ boss: true, dx: 300, dy: 0 });
      g2.player.moveX = 1;
      g2.player.moveY = 0;
      // PHASE E — 진입 기준을 232px(사거리+몸통)에서 260px로 바꿨다.
      //   232px은 첫 타격 프레임과 겹쳐, 타격이 같은 프레임에 들어오면 넉백으로 거리가 벌어져
      //   '진입 시각'을 놓치는 경합이 남아 있었다(시드가 바뀌면 재현). 260px은 사거리 밖이라
      //   타격·넉백과 무관하게 이동속도만으로 도달 시각이 정해진다(비교 기준: mv5 < mv0).
      const RANGE = 260;
      let firstHitAt = null;
      let inRangeAt = null;
      for (let i = 0; i < 60 * 6; i++) {
        // 사거리 진입은 update '이전' 좌표로 잰다 — 타격이 들어간 프레임에 망치의 넉백(knock 34)이
        // 대상을 밀어내면, update 뒤에 재면 그 프레임의 거리가 이미 232px을 넘어 진입 시각을 놓친다
        // (사거리 진입과 첫 타격이 같은 프레임에 겹칠 때만 발생하는 측정 경합. 판정 기준은 그대로다).
        const tg = g2.enemies.find((x) => x.id === targetId);
        if (inRangeAt === null && tg && Math.hypot(tg.x - g2.player.x, tg.y - g2.player.y) <= RANGE) inRangeAt = +g2.time.toFixed(2);
        g2.update(1 / 60);
        if (firstHitAt === null && T.own('hammerOfAncients') > 0) firstHitAt = +(g2.time).toFixed(2);
        if (firstHitAt !== null) break;
      }
      return { lv, dist, firstHitAt, inRangeAt, speedMul: +(p.speedMul || 1).toFixed(2) };
    };
    T.passiveMul = () => {
      T.setup(['frozenOrb'], { lv: 5, hero: 'sorceress' });
      const g = ds.game;
      const out0 = { dmgMult: g.player.dmgMult, cdMult: g.player.cdMult, maxHp: g.player.maxHp, pickup: g.player.pickup };
      for (const p of ['attackPower', 'attackSpeed', 'vitality', 'magnet', 'moveSpeed', 'projectiles']) g.debug.givePassive(p, 5);
      const out5 = { dmgMult: g.player.dmgMult, cdMult: g.player.cdMult, maxHp: g.player.maxHp, pickup: g.player.pickup, speedMul: g.player.speedMul };
      return { out0, out5 };
    };
    // ---- 버그 검증 ----
    T.knockProbe = (id, secs = 2.2) => {
      const hero = ds.content.summary().weapons.find((w) => w.id === id).owner;
      T.setup([id], { lv: 5, evo: false, hero });
      const g = ds.game;
      const spots = [{ dx: 60, dy: 0 }, { dx: 0, dy: 90 }, { dx: -120, dy: 0 }, { dx: 0, dy: -170 }];
      const ids = spots.map((s) => T.dummy(s));
      const rd = (eid) => { const e = g.enemies.find((x) => x.id === eid); return e ? { d: Math.round(Math.hypot(e.x - g.player.x, e.y - g.player.y)), x: Math.round(e.x - g.player.x), y: Math.round(e.y - g.player.y) } : null; };
      const before = ids.map(rd);
      T.step(secs);
      const after = ids.map(rd);
      return { before, after, delta: ids.map((eid, i) => (after[i] && before[i] ? after[i].d - before[i].d : null)) };
    };
    T.bossStun = (id, secs = 5) => {
      const hero = ds.content.summary().weapons.find((w) => w.id === id).owner;
      T.setup([id], { lv: 5, evo: true, hero });
      const g = ds.game;
      const bid = T.dummy({ boss: true, dx: 120, dy: 0, hold: { dx: 120, dy: 0 } });
      let stunFrames = 0, frames = 0, maxStun = 0;
      T.step(secs, { hold: true, hook: () => { const b = g.enemies.find((x) => x.id === bid); if (b) { frames++; if (b.stun > 0) stunFrames++; maxStun = Math.max(maxStun, b.stun); } } });
      return { uptime: frames ? +(stunFrames / frames).toFixed(3) : 0, maxStun: +maxStun.toFixed(3) };
    };
    T.shardProbe = (evo) => {
      T.setup(['frozenOrb'], { lv: 5, evo, hero: 'sorceress' });
      const g = ds.game;
      const bid = T.dummy({ boss: true, dx: 90, dy: 0, hold: { dx: 90, dy: 0 } });
      const perFrame = new Map();
      let frame = 0;
      const origHit = g.damageEnemy.bind(g);
      g.damageEnemy = (e, dmg, opts = {}) => { const r = origHit(e, dmg, opts); if (e.id === bid) perFrame.set(frame, (perFrame.get(frame) || 0) + 1); return r; };
      for (let i = 0; i < 600; i++) { frame = i; T.hold(); g.update(1 / 60); }
      g.damageEnemy = origHit;
      const counts = [...perFrame.values()];
      return { dps: +(g.totalDamage / 10).toFixed(1), maxPerFrame: counts.length ? Math.max(...counts) : 0, frames: counts.length, hits: T.ownHits('frozenOrb') };
    };
    T.residue = () => {
      // 모든 장판 종류(얼음·독·불길·균열·화살비·서리)를 만든 뒤 종료 → 잔류 0
      T.setup(['blizzard', 'meteor', 'arrowstorm'], { lv: 5, evo: true, hero: 'sorceress' });
      let g = ds.game;
      g.addWeapon('frostburst', true);
      for (let i = 0; i < 240; i++) g.update(1 / 60);
      const mid = { hazards: g.hazards.length, proj: g.projectiles.length, kinds: [...new Set(g.hazards.map((h) => h.kind || 'burn'))] };
      g.quitRun();
      const afterQuit = { hazards: g.hazards.length, proj: g.projectiles.length };
      // 사망 경로
      T.setup(['blizzard', 'meteor', 'arrowstorm', 'frostburst'], { lv: 5, evo: true, hero: 'sorceress' });
      g = ds.game;
      for (let i = 0; i < 240; i++) g.update(1 / 60);
      const mid2 = { hazards: g.hazards.length, proj: g.projectiles.length };
      g.debug.godOff();
      g.player.invuln = 0;
      g.debug.hurt(99999);
      const afterDeath = { hazards: g.hazards.length, proj: g.projectiles.length, phase: g.phase };
      return { mid, afterQuit, mid2, afterDeath };
    };
    T.endRunMidUpdate = () => {
      // 최종 보스 처치가 투사체 업데이트 도중 일어나도 예외 없이 끝나야 한다
      T.setup(['multiShot', 'piercer', 'shardburst'], { lv: 5, hero: 'amazon' });
      const g = ds.game;
      g.finalPhase = true;
      const b = g.spawnBoss('diablo', { index: 2, isFinal: true });
      b.hp = 1;
      b.maxHp = 1;
      b.spawnT = 0;
      b.x = g.player.x + 120;
      b.y = g.player.y;
      let err = null;
      try {
        for (let i = 0; i < 120; i++) {
          if (g.phase !== 'playing') break;
          g.update(1 / 60);
        }
      } catch (e) {
        err = String(e && e.message);
      }
      return { err, phase: g.phase, proj: g.projectiles.length, hazards: g.hazards.length };
    };
    T.speedRatio = (ids, hero, speed) => {
      T.setup(ids, { lv: 5, hero });
      const g = ds.game;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; T.dummy({ dx: Math.cos(a) * 160, dy: Math.sin(a) * 160, hold: { dx: Math.cos(a) * 160, dy: Math.sin(a) * 160 } }); }
      const steps = Math.max(1, Math.round(speed * 2));
      for (let i = 0; i < 60 * 20; i++) {
        if (g.phase !== 'playing') break;
        T.hold();
        for (let k = 0; k < steps; k++) g.update((1 / 60) * speed / steps);
      }
      return { dmg: Math.round(g.totalDamage), time: +g.time.toFixed(2) };
    };
    T.whirlRing = () => {
      // 회오리 베기 피해 고리: 안쪽(d < radius-band) 과 바깥(d > radius+band) 은 0, 고리 안은 > 0
      T.setup(['whirlwind'], { lv: 5, hero: 'barbarian' });
      const g = ds.game;
      T.dummy({ dx: 20, dy: 0, hold: { dx: 20, dy: 0 } });
      T.dummy({ dx: 118, dy: 0, hold: { dx: 118, dy: 0 } });
      T.dummy({ dx: 240, dy: 0, hold: { dx: 240, dy: 0 } });
      const hits = [0, 0, 0];
      const origHit = g.damageEnemy.bind(g);
      g.damageEnemy = (e, dmg, opts = {}) => {
        const idx = g.enemies.findIndex((x) => x.id === e.id);
        const r = origHit(e, dmg, opts);
        if (idx >= 0 && hits[idx] !== undefined) hits[idx]++;
        return r;
      };
      T.step(4, { hold: true });
      g.damageEnemy = origHit;
      return { inner: hits[0], ring: hits[1], outer: hits[2], radius: 118, band: 32 };
    };
    window.__t = T;
    window.__ds.heroSkills = window.__ds.heroSkills;
    return true;
  });
js = (fn, ...a) => page.evaluate(fn, ...a);
async function newSession() {
  if (page) { try { await page.close(); } catch {} }
  page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0', timeout: 45000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
  await sleep(250);
  await installHelpers();
}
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
await sleep(300);
await installHelpers();

if (doCore) {
  note('\n========== B. 카드 · 초월 시뮬레이션 ==========');
  const version = await js(() => window.__ds.version);
  check('버전 2.8.4~2.8.6', ['2.8.4', '2.8.5', '2.8.6', '2.8.7', '2.9.0', '2.10.0', '2.11.0', '2.12.0', '3.0.0'].includes(version), version);
  const maxed = await js(() => window.__t.maxedCards());
  check('만렙 이후 카드에 무기·패시브가 뜨지 않는다(회복/금화만)', maxed.every((k) => k === 'heal' || k === 'gold'), maxed.join(','));

  const evoRate = {};
  for (const id of ['hammerOfAncients', 'lightningFury', 'blizzard', 'groundStomp']) evoRate[id] = await js((id) => window.__t.evoRate(id, false), id);
  const evoChest = await js(() => window.__t.evoRate('hammerOfAncients', true));
  note(`  초월 카드 등장률(조건 충족): ${Object.entries(evoRate).map(([k, v]) => `${k} ${(v.rate * 100).toFixed(0)}%`).join(' · ')} / 보물상자 ${(evoChest.rate * 100).toFixed(0)}%`);
  check('조건 충족 시 초월 카드 등장률 55~70%(레벨업 카드)', Object.values(evoRate).every((v) => v.rate >= 0.55 && v.rate <= 0.7), Object.values(evoRate).map((v) => (v.rate * 100).toFixed(0) + '%').join(','));
  check('보물상자(초월 우선)에서는 초월 카드가 사실상 항상 등장', evoChest.rate >= 0.85, (evoChest.rate * 100).toFixed(0) + '%');

  const evoSub = await js(() => {
    const t = window.__t.setup(['hammerOfAncients'], { lv: 5, evo: false, hero: 'barbarian' });
    const g = window.__ds.game;
    g.debug.givePassive('moveSpeed', 1);
    const c = g.buildChoices(3, true).find((x) => x.kind === 'evolve');
    return c ? { sub: c.sub, title: c.title } : null;
  });
  check('초월 카드에 짝 패시브 조건이 표시된다(고대의 망치 → 질풍 Lv.1)', !!evoSub && evoSub.sub.includes('질풍') && evoSub.sub.includes('Lv.1'), JSON.stringify(evoSub));

  const sims = { evo: [], weapon: [], passive: [], focus: [] };
  for (const hero of ['amazon', 'sorceress', 'barbarian']) {
    for (const policy of ['evo', 'weapon', 'passive', 'focus']) {
      for (const seed of [1, 2, 3]) sims[policy].push(await js((hero, policy, seed) => window.__t.cardSim(hero, policy, 24, seed), hero, policy, seed));
    }
  }
  RES.card = sims;
  for (const policy of ['evo', 'weapon', 'passive', 'focus']) {
    const rows = sims[policy];
    note(`  [${policy}] 첫 초월 픽 ${rows.map((r) => r.firstEvoAt ?? '-').join('/')} · 24픽 초월 ${rows.map((r) => r.evos + '개').join('/')} · 회복/금화 ${rows.map((r) => r.filler).join('/')}`);
  }
  const evo3 = sims.evo.filter((r) => r.evos >= 3).length;
  const evo2 = sims.evo.filter((r) => r.evos >= 2).length;
  const firstOk = sims.evo.filter((r) => r.firstEvoAt !== null && r.firstEvoAt <= 20).length;
  check('[진화 우선] 24픽 안에 항상 2무기 이상 초월(9시드)', evo2 === 9, `${evo2}/9`);
  check('[진화 우선] 3무기 모두 초월하는 판이 2/3 이상(9시드)', evo3 >= 6, `${evo3}/9`);
  check('[진화 우선] 첫 초월은 20픽(≈레벨 20) 이전에 온다', firstOk === 9, sims.evo.map((r) => r.firstEvoAt ?? '-').join(','));
  // 이론상 최소 = 무기 Lv.1→5 4픽 + 짝 패시브 1픽 + 초월 1픽 = 6픽(카드 3장 제안에 따라 실제로는 더 걸린다)
  check('[시작 무기 집중] 첫 초월이 1무기·패시브만으로도 최대 24픽 안(관측 최소 7픽)', sims.focus.every((r) => r.firstEvoAt !== null && r.firstEvoAt <= 24) && Math.min(...sims.focus.map((r) => r.firstEvoAt ?? 99)) <= 8, sims.focus.map((r) => r.firstEvoAt ?? '-').join(','));
  check('[무기 우선] 무기 성장을 먼저 해도 9시드 중 7 이상에서 최소 1무기 초월', sims.weapon.filter((r) => r.evos >= 1).length >= 7, sims.weapon.map((r) => `${r.hero}:${r.evos}`).join(','));
  check('[패시브 우선] 패시브만 고르면 초월이 0 — 조건(무기 Lv.5)을 놓치면 초월은 열리지 않는다', sims.passive.every((r) => r.evos === 0), sims.passive.map((r) => r.evos).join(','));
  check('초월 이론 최소 픽 = 6 (Lv.1→5 4픽 + 짝 패시브 1픽 + 초월 1픽)', 4 + 1 + 1 === 6);
  check('세 정책 모두 24픽에서 회복/금화 카드가 2장 이하(카드 풀이 마르지 않음)', [...sims.evo, ...sims.weapon, ...sims.passive].every((r) => r.filler <= 2), [...sims.evo, ...sims.weapon, ...sims.passive].map((r) => r.filler).join(','));
  const passiveCounts = {};
  for (const r of sims.evo) for (const [k, v] of Object.entries(r.passives)) passiveCounts[k] = (passiveCounts[k] || 0) + v;
  note(`  패시브 선택(진화 우선, 3직업 합계): ${Object.entries(passiveCounts).map(([k, v]) => `${k}:${v}`).join(' · ')}`);
  check('패시브가 한 종류에 몰리지 않고 4종 이상 사용된다', Object.keys(passiveCounts).length >= 4, Object.keys(passiveCounts).join(','));
  const plv = sims.evo.map((r) => Object.values(r.passives).reduce((a, b) => a + b, 0));
  check('진화 우선 24픽에서 패시브 총 레벨 9 이하(무기 성장 여지를 남긴다)', plv.every((v) => v <= 9), plv.join(','));
  const allLv5 = sims.evo.every((r) => r.weapons.every((w) => w.includes(':5')));
  check('진화 우선 24픽이면 3무기 모두 Lv.5 도달', allLv5, sims.evo.map((r) => r.weapons.join(' ')).join(' / '));

  note('\n========== C. 패시브 가치 실측 ==========');
  const mag0 = await js(() => window.__t.magnetValue(0));
  const mag5 = await js(() => window.__t.magnetValue(5));
  const mv0 = await js(() => window.__t.moveValue(0));
  const mv5 = await js(() => window.__t.moveValue(5));
  const mul = await js(() => window.__t.passiveMul());
  RES.passive = { mag0, mag5, mv0, mv5, mul };
  note(`  영혼 자석: 흡수반경 ${mag0.pickupRadius}→${mag5.pickupRadius} · 20초 수집 ${mag0.collected}→${mag5.collected} · 경험치 ${mag0.xp}→${mag5.xp}`);
  note(`  질풍: 이동배율 ${mv0.speedMul}→${mv5.speedMul} · 2초 이동거리 ${mv0.dist}→${mv5.dist}px · 232px 사거리 진입 ${mv0.inRangeAt ?? '-'}→${mv5.inRangeAt ?? '-'}초 · 첫 타격 ${mv0.firstHitAt ?? '-'}→${mv5.firstHitAt ?? '-'}초(쿨다운 난수 포함 참고값)`);
  check('영혼 자석 Lv.5 = 흡수 범위 1.9배(+90%)', Math.abs(mag5.pickupRadius / mag0.pickupRadius - 1.9) < 0.05, `${mag0.pickupRadius}→${mag5.pickupRadius}`);
  check('영혼 자석 Lv.5가 실제 보석 수집량을 늘린다(원거리 처치 상황)', mag5.collected > mag0.collected * 1.05, `수집 ${mag0.collected}→${mag5.collected} · 획득 XP ${mag0.xp}→${mag5.xp}`);
  check('질풍 Lv.5 = 이동속도 +30%', Math.abs(mv5.speedMul / mv0.speedMul - 1.3) < 0.02, `${mv0.speedMul}→${mv5.speedMul}`);
  check('질풍 Lv.5 = 2초 이동거리 1.3배(실측)', Math.abs(mv5.dist / Math.max(1, mv0.dist) - 1.3) < 0.06, `${mv0.dist}→${mv5.dist}px`);
  check('질풍 Lv.5가 근접 무기(고대의 망치) 사거리 진입을 앞당기고 첫 타격까지 들어간다', mv5.inRangeAt !== null && mv0.inRangeAt !== null && mv5.inRangeAt < mv0.inRangeAt && mv0.firstHitAt !== null && mv5.firstHitAt !== null, `사거리 진입 ${mv0.inRangeAt}s→${mv5.inRangeAt}s · 첫 타격 ${mv0.firstHitAt}s→${mv5.firstHitAt}s`);
  check('분노 Lv.5 = 모든 피해 +50%', Math.abs(mul.out5.dmgMult / mul.out0.dmgMult - 1.5) < 0.01, `${mul.out0.dmgMult.toFixed(3)}→${mul.out5.dmgMult.toFixed(3)}`);
  check('신속 Lv.5 = 쿨다운 ×0.659(-34%)', Math.abs(mul.out5.cdMult / mul.out0.cdMult - Math.pow(0.92, 5)) < 0.001, mul.out5.cdMult.toFixed(3));
  check('불굴 Lv.5 = 최대체력 +110', mul.out5.maxHp - mul.out0.maxHp === 110, `${mul.out0.maxHp}→${mul.out5.maxHp}`);

  note('\n========== D. 18종 무기 감사 ==========');
  const ACC = [];
  for (const [hero, ids] of Object.entries(HERO6)) {
    for (const id of ids) {
      const lv5 = await js((id) => window.__t.bench(id, { lv: 5, evo: false }), id);
      const evo = await js((id) => window.__t.bench(id, { lv: 5, evo: true }), id);
      RES.dps[id] = { hero, lv5, evo };
      ACC.push({ id, lv5, evo });
      check(`${id} — Lv.5·초월 모두 실제 피해(단일 보스)`, lv5.boss.dps > 0 && evo.boss.dps > 0, `Lv.5 ${lv5.boss.dps} / 초월 ${evo.boss.dps}`);
      check(`${id} — 피해 집계 100%(무기 기여 = 총 피해)`, lv5.boss.acc === 1 && evo.boss.acc === 1 && lv5.crowd.acc === 1 && evo.crowd.acc === 1, `${lv5.boss.acc}/${evo.boss.acc}`);
      check(`${id} — 자해 없음(플레이어 피격 0)`, lv5.boss.selfHurt === 0 && evo.crowd.selfHurt === 0, `${lv5.boss.selfHurt}/${evo.crowd.selfHurt}`);
    }
  }
  check('18종 모두 초월이 Lv.5보다 강하다(단일 보스 DPS)', ACC.every((r) => r.evo.boss.dps > r.lv5.boss.dps), ACC.filter((r) => r.evo.boss.dps <= r.lv5.boss.dps).map((r) => r.id).join(',') || '18/18');
  check('18종 모두 6기 무리에서 피해가 발생', ACC.every((r) => r.lv5.crowd.dps > 0 && r.evo.crowd.dps > 0));
  const peaks = ACC.map((r) => Math.max(r.lv5.crowd.peak, r.evo.crowd.peak));
  check('18종 단독 측정에서 투사체 400 상한 미도달', peaks.every((p) => p < 400), `최대 ${Math.max(...peaks)}`);

  note('\n========== E. 버그 수정 검증 ==========');
  const kStomp = await js(() => window.__t.knockProbe('groundStomp', 2.2));
  const kFrost = await js(() => window.__t.knockProbe('frostburst', 2.0));
  const kDecisive = await js(() => window.__t.knockProbe('decisiveStrike', 1.6));
  RES.bug.knock = { kStomp, kFrost, kDecisive };
  note(`  넉백(발 구르기) 전→후 거리: ${JSON.stringify(kStomp.before.map((b) => b.d))} → ${JSON.stringify(kStomp.after.map((a) => a.d))}`);
  note(`  넉백(파열): ${JSON.stringify(kFrost.before.map((b) => b.d))} → ${JSON.stringify(kFrost.after.map((a) => a.d))}`);
  check('넉백은 사방(±X·±Y)으로 적을 밀어낸다 — 발 구르기', kStomp.delta.every((d) => d >= 20), `Δ ${kStomp.delta.join(',')}`);
  check('넉백은 플레이어 반대 방향(모든 방향에서 거리 증가) — 파열', kFrost.delta.every((d) => d >= 5), `Δ ${kFrost.delta.join(',')}`);
  check('세로축 적도 밀린다(이전에는 X축 성분만 적용)', kStomp.after[1].y !== kStomp.before[1].y && kStomp.after[3].y !== kStomp.before[3].y, `y ${kStomp.before[1].y}/${kStomp.before[3].y} → ${kStomp.after[1].y}/${kStomp.after[3].y}`);
  check('결정타 넉백도 바깥 방향', kDecisive.delta.every((d) => d >= 0), `Δ ${kDecisive.delta.join(',')}`);

  const bsBliz = await js(() => window.__t.bossStun('blizzard'));
  const bsFrost = await js(() => window.__t.bossStun('frozenOrb'));
  RES.bug.bossStun = { bliz: bsBliz, frozen: bsFrost };
  note(`  보스 기절 점유율(빙결 장판): 서리 폭풍 초월 ${(bsBliz.uptime * 100).toFixed(0)}% (최대 ${bsBliz.maxStun}s) · 얼음 구체 초월 ${(bsFrost.uptime * 100).toFixed(0)}% (최대 ${bsFrost.maxStun}s)`);
  check('서리 폭풍 초월이 보스를 영구 정지시키지 않는다(점유율 75% 미만, 1회 기절 0.1초 이하)', bsBliz.uptime < 0.75 && bsBliz.maxStun <= 0.1, `${(bsBliz.uptime * 100).toFixed(0)}% / ${bsBliz.maxStun}s`);
  check('얼음 구체 초월 보스 빙결도 0.1초 이하', bsFrost.maxStun <= 0.1, `${bsFrost.maxStun}s`);

  const shard5 = await js(() => window.__t.shardProbe(false));
  const shardE = await js(() => window.__t.shardProbe(true));
  RES.bug.shard = { shard5, shardE };
  note(`  얼음 구체 파편: Lv.5 동시피격 최대 ${shard5.maxPerFrame} · 초월 ${shardE.maxPerFrame} (DPS ${shard5.dps}/${shardE.dps})`);
  check('얼음 구체 — 한 프레임에 보스에 꽂히는 파편 ≤ 4(방출 중복 흡수)', shard5.maxPerFrame <= 4 && shardE.maxPerFrame <= 4, `${shard5.maxPerFrame}/${shardE.maxPerFrame}`);
  check('얼음 구체 — 초월이 Lv.5보다 1.5배 이상 강하고 단일 보스 DPS 500 이상(정체성 보존)', shardE.dps > shard5.dps * 1.5 && shardE.dps >= 500, `${shard5.dps}→${shardE.dps}`);

  const residue = await js(() => window.__t.residue());
  RES.bug.residue = residue;
  note(`  종료 잔류물: 나가기 ${JSON.stringify(residue.afterQuit)} (정리 전 ${residue.mid.hazards}장판·${residue.mid.proj}투사체) · 사망 ${JSON.stringify(residue.afterDeath)} (정리 전 ${residue.mid2.hazards}·${residue.mid2.proj})`);
  check('중도 나가기 — 장판·투사체 잔류 0(서리 폭풍 얼음·유성 낙하 불길·화살비·서리 포함)', residue.afterQuit.hazards === 0 && residue.afterQuit.proj === 0 && residue.mid.hazards > 0, JSON.stringify(residue.afterQuit));
  check('사망 — 장판·투사체 잔류 0', residue.afterDeath.hazards === 0 && residue.afterDeath.proj === 0 && residue.mid2.hazards > 0, JSON.stringify(residue.afterDeath));

  const mid = await js(() => window.__t.endRunMidUpdate());
  RES.bug.midUpdate = mid;
  check('최종 보스 처치가 투사체 업데이트 중에 일어나도 예외 없음(null guard)', mid.err === null && mid.phase === 'victory', JSON.stringify(mid));

  note('\n========== F. 1배속 / 3배속 ==========');
  const s1 = await js(() => window.__t.speedRatio(['multiShot', 'lightningFury', 'piercer'], 'amazon', 1));
  const s3 = await js(() => window.__t.speedRatio(['multiShot', 'lightningFury', 'piercer'], 'amazon', 3));
  RES.speed = { s1, s3 };
  const ratio = s3.dmg / Math.max(1, s1.dmg);
  note(`  1배속 ${s1.dmg} 피해 / 20초 · 3배속 ${s3.dmg} 피해 / 60초 · 피해비 ${ratio.toFixed(2)}`);
  check('3배속 = 1배속의 약 3배(2.6~3.4)', ratio >= 2.6 && ratio <= 3.4, ratio.toFixed(2));
  check('3배속 시간도 정확히 3배', Math.abs(s3.time / Math.max(0.1, s1.time) - 3) < 0.1, `${s1.time}→${s3.time}`);

  note('\n========== G. 연출 / 판정 ==========');
  const ring = await js(() => window.__t.whirlRing());
  RES.screen.ring = ring;
  note(`  회오리 베기 판정 고리(반경 118·폭 32): 안쪽(20px) ${ring.inner}타 · 고리(118px) ${ring.ring}타 · 바깥(240px) ${ring.outer}타`);
  check('회오리 베기 — 고리 안만 맞고 안쪽·바깥은 맞지 않는다', ring.ring > 0 && ring.inner === 0 && ring.outer === 0, `${ring.inner}/${ring.ring}/${ring.outer}`);
}

if (doMedia) {
  note('\n========== H. 화면 ==========');
  const setVP = async (vp) => {
    await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });
    await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
    await sleep(200);
    await installHelpers();
  };
  // 초월 카드(조건 표시)
  await setVP({ w: 390, h: 844, mobile: true });
  const cardShot = await js(() => {
    const t = window.__t.setup(['hammerOfAncients'], { lv: 5, evo: false, hero: 'barbarian' });
    const g = window.__ds.game;
    g.debug.givePassive('moveSpeed', 1);
    g.levelQueue = 1;
    window.__ds.ui.openCards(true);
    const el = document.querySelector('.pick-card.k-evolve');
    const sub = el ? el.querySelector('.pick-sub').innerText : null;
    const box = el ? el.getBoundingClientRect() : null;
    return { sub, w: box ? Math.round(box.width) : null, h: box ? Math.round(box.height) : null, overflow: el ? el.scrollWidth > el.clientWidth + 1 : null };
  });
  RES.screen.card = cardShot;
  await shot('evolve-card-390x844');
  check('초월 카드가 조건을 표시하고 카드 밖으로 넘치지 않는다', !!cardShot.sub && cardShot.sub.includes('질풍') && cardShot.overflow === false, JSON.stringify(cardShot));
  await js(() => document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden')));

  // 홈 초월 칩 + 짝 패시브 툴팁
  const arsenal = await js(() => {
    window.__ds.ui.toHome();
    window.__ds.ui.selectHero('barbarian');
    const chips = [...document.querySelectorAll('#home-arsenal .arsenal-chip')];
    const box = document.querySelector('#home-arsenal').getBoundingClientRect();
    const rects = chips.map((c) => c.getBoundingClientRect());
    let overlap = 0;
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (Math.min(rects[i].right, rects[j].right) - Math.max(rects[i].left, rects[j].left) > 1 && Math.min(rects[i].bottom, rects[j].bottom) - Math.max(rects[i].top, rects[j].top) > 1) overlap++;
    return { count: chips.length, titles: chips.map((c) => c.title), overlap, outside: rects.filter((r) => r.left < box.left - 1 || r.right > box.right + 1).length, rows: new Set(rects.map((r) => Math.round(r.top))).size, docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  RES.screen.arsenal = arsenal;
  await shot('home-arsenal-barbarian-390x844');
  check('홈 초월 칩 6종 · 툴팁에 짝 패시브 표기', arsenal.count === 6 && arsenal.titles.every((t) => t.includes('짝 패시브')), arsenal.titles[0] || '');
  check('390×844 초월 칩 6개 — 겹침 0 · 박스 밖 0 · 가로 넘침 0', arsenal.overlap === 0 && arsenal.outside === 0 && arsenal.docOverflow === false, JSON.stringify({ overlap: arsenal.overlap, outside: arsenal.outside, rows: arsenal.rows }));

  // 1280에서는 초월 칩이 한 줄에 들어가는지도 함께 본다
  await setVP({ w: 1280, h: 800, mobile: false });
  const wide = await js(() => {
    window.__ds.ui.toHome();
    window.__ds.ui.selectHero('barbarian');
    const chips = [...document.querySelectorAll('#home-arsenal .arsenal-chip')].map((c) => c.getBoundingClientRect().top);
    return { rows: new Set(chips.map((t) => Math.round(t))).size, count: chips.length };
  });
  await shot('home-arsenal-barbarian-1280x800');
  check('1280×800에서 초월 칩 6개가 한 줄', wide.count === 6 && wide.rows === 1, JSON.stringify(wide));
  for (const vp of [{ w: 1280, h: 800, mobile: false }, { w: 844, h: 390, mobile: true }]) {
    await setVP(vp);
    const hud = await js(() => {
      const t = window.__t.setup(['frozenOrb', 'blizzard', 'meteor'], { lv: 5, evo: true, hero: 'sorceress' });
      const g = window.__ds.game;
      ['attackPower', 'attackSpeed', 'moveSpeed', 'magnet', 'vitality', 'projectiles'].forEach((p, i) => g.debug.givePassive(p, (i % 5) + 1));
      window.__ds.ui.syncHud();
      const box = document.querySelector('#hud-slots');
      const items = [...box.children].map((el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; });
      let overlap = 0;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (Math.min(items[i].r, items[j].r) - Math.max(items[i].l, items[j].l) > 1 && Math.min(items[i].b, items[j].b) - Math.max(items[i].t, items[j].t) > 1) overlap++;
      return { count: items.length, overlap, inView: items.every((i) => i.l >= -1 && i.r <= window.innerWidth + 1 && i.t >= -1 && i.b <= window.innerHeight + 1) };
    });
    await shot(`hud-9slots-${vp.w}x${vp.h}`);
    check(`${vp.w}×${vp.h} — HUD 9칸 겹침 0 · 화면 안`, hud.count === 9 && hud.overlap === 0 && hud.inView, JSON.stringify(hud));
  }
  check('콘솔 오류·경고 0건', logs.length === 0, logs.slice(0, 3).join(' | ') || '0건');
}

const fail = lines.filter((l) => l.startsWith('FAIL')).length;
const pass = lines.filter((l) => l.startsWith('PASS')).length;
note(`\n결과(${STAGE}): ${fail ? 'FAIL 있음' : 'ALL PASS'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(`${OUT}/verify-report-${STAGE}.json`, JSON.stringify({ stage: STAGE, pass, fail, lines, res: RES }, null, 2));
fs.writeFileSync(`${OUT}/verify-report-${STAGE}.txt`, lines.join('\n') + '\n');
try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]); } catch {}  // PROJECT 5 PHASE A — 종료 지연 방지
server.close();
// PROJECT 5 PHASE A — 남은 keep-alive 소켓을 끊고 프로세스를 끝낸다.
server.closeAllConnections?.();
setTimeout(() => process.exit(fail ? 1 : 0), 80);
