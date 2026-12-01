// DARK SURVIVORS — PROJECT 2 PHASE A 감사 도구 (재현용)
//
// 목적: PHASE D에서 측정한 원시 JSON만으로 PROJECT 1 보고서의 수치를 다시 계산하고,
//       소스(data.js · account.js)의 성장·보상 상수를 그대로 읽어 표로 출력한다.
//       보고서에 적힌 값과 실제 원시 데이터가 다르면 이 스크립트가 그 차이를 보여 준다.
//
// 사용:
//   node scripts/audit-project2.mjs
//   node scripts/audit-project2.mjs --dir /workspace/reports/ds-v285 --json /workspace/reports/ds-project2/audit.json
//
// 의존성 없음(Node 18+). 게임 코드를 실행하지 않고 데이터·저장 파일만 읽는다(브라우저 불필요).
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const DIR = arg('dir', '/workspace/reports/ds-v285');
const OUT = arg('json', '');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const W = await import(path.join(ROOT, 'src/data.js'));
const A = await import(path.join(ROOT, 'src/account.js'));

// ---------- 계산 유틸 ----------
/** Wilson 95% 신뢰구간(%). Wald 구간은 100%/0% 근처에서 0폭이 되므로 Wilson을 쓴다. */
function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h) * 100, Math.min(1, c + h) * 100];
}
const pct = (k, n) => (n ? (100 * k) / n : 0);
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const rows = [];
const line = (s = '') => rows.push(s);

// ---------- 1. 540판 원시 데이터 ----------
function loadRuns(tag) {
  const out = new Map();
  let files = 0;
  for (const f of fs.readdirSync(DIR).filter((n) => n.startsWith(tag + '-') && n.endsWith('.json')).sort()) {
    let d;
    try {
      d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    } catch (e) {
      continue;
    }
    if (!d || !Array.isArray(d.results)) continue;
    let added = 0;
    for (const r of d.results) {
      if (!r || r.end === 'error' || r.time === undefined) continue;
      out.set(`${r.hero}|${r.diff}|${r.stage}|${r.seed}|${r.perm ? r.perm.join('.') : ''}`, r);
      added += 1;
    }
    // 실제 판이 든 파일만 센다(빈 결과 파일·요약 파일 제외)
    if (added) files += 1;
  }
  return { runs: out, files };
}

function tally(runs, key) {
  const g = new Map();
  for (const r of runs.values()) {
    const k = key(r);
    const t = g.get(k) || [0, 0];
    t[0] += 1;
    if (r.end === 'victory') t[1] += 1;
    g.set(k, t);
  }
  return g;
}
function table(title, runs, key, order) {
  const g = tally(runs, key);
  const keys = order || [...g.keys()].sort();
  line(`### ${title}`);
  line('| 구분 | 판 | 승리 | 승률 | 95% CI |');
  line('|---|---|---|---|---|');
  for (const k of keys) {
    const [n, w] = g.get(k) || [0, 0];
    const [lo, hi] = wilson(w, n);
    line(`| ${k} | ${n} | ${w} | ${fmt(pct(w, n))}% | ${fmt(lo)}~${fmt(hi)} |`);
  }
  const n = [...g.values()].reduce((a, b) => a + b[0], 0);
  const w = [...g.values()].reduce((a, b) => a + b[1], 0);
  const [lo, hi] = wilson(w, n);
  line(`| **전체** | **${n}** | **${w}** | **${fmt(pct(w, n))}%** | **${fmt(lo)}~${fmt(hi)}** |`);
  line('');
  return { n, w };
}

const after = loadRuns('after');
const before = loadRuns('before');

line('# PROJECT 2 PHASE A — 감사 재계산 결과');
line('');
line(`원시 데이터: \`${DIR}\` · after ${after.files}파일/${after.runs.size}판 · before ${before.files}파일/${before.runs.size}판`);
line('');

const totA = table('after 540판 — 직업별', after.runs, (r) => r.hero, ['amazon', 'sorceress', 'barbarian']);
table('after 540판 — 난이도별', after.runs, (r) => r.diff, ['easy', 'normal', 'hard']);
table('after 540판 — 스테이지별', after.runs, (r) => r.stage, ['forest', 'hell', 'cow']);
table('after 540판 — 직업×난이도', after.runs, (r) => `${r.hero}/${r.diff}`, []);
const totB = table('before 540판 — 직업별', before.runs, (r) => r.hero, ['amazon', 'sorceress', 'barbarian']);

// 짝 비교(같은 시드) — 이번 변경으로 뒤집힌 판
const common = [...after.runs.keys()].filter((k) => before.runs.has(k));
let bw = 0;
let aw = 0;
let lose2win = 0;
let win2lose = 0;
for (const k of common) {
  const a = after.runs.get(k).end === 'victory';
  const b = before.runs.get(k).end === 'victory';
  if (b && !a) win2lose += 1;
  if (!b && a) lose2win += 1;
  if (a) aw += 1;
  if (b) bw += 1;
}
line('### 같은 시드 짝 비교(after vs before)');
line(`- 공통 시드 **${common.length}**판 · before ${bw}승 → after ${aw}승`);
line(`- 패→승 **${lose2win}**판 · 승→패 **${win2lose}**판 · 순 **+${lose2win - win2lose}**`);
line(`- 전체 승률 차이: **${fmt(pct(aw, common.length) - pct(bw, common.length), 2)}%p** (${fmt(pct(bw, common.length))}% → ${fmt(pct(aw, common.length))}%)`);
line('');

// ---------- 2. 30조합 (PHASE D 실측) ----------
function loadCombos(tag) {
  const dir = path.join(DIR, 'combo');
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((n) => n.startsWith(tag + '-c') && n.endsWith('.json')).sort()) {
    let d;
    try {
      d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    } catch (e) {
      continue;
    }
    const rs = (d.results || []).filter((r) => r && r.time !== undefined);
    if (!rs.length) continue;
    out.set(d.meta.combo, { combo: d.meta.combo, n: rs.length, wins: rs.filter((r) => r.end === 'victory').length });
  }
  return out;
}
const comboA = loadCombos('after');
const comboB = loadCombos('before');
const owner = {};
for (const id of W.ACTIVE_WEAPON_IDS) owner[id] = W.WEAPONS[id].owner;
const startOf = { amazon: W.HEROES.find((h) => h.id === 'amazon').weapon, sorceress: W.HEROES.find((h) => h.id === 'sorceress').weapon, barbarian: W.HEROES.find((h) => h.id === 'barbarian').weapon };
line('### PHASE D 30조합 실측 (조합당 9판 = 3난이도 × 3스테이지 × 1시드)');
line('| 조합 | 직업 | 시작 무기 포함 | after | before |');
line('|---|---|---|---|---|');
let cw = 0;
let cn = 0;
let cwb = 0;
let cstartW = 0;
let cstartN = 0;
for (const [combo, v] of [...comboA.entries()].sort((a, b) => a[1].wins - b[1].wins)) {
  const ids = combo.split(',');
  const hero = owner[ids[0]] || '?';
  const hasStart = ids.includes(startOf[hero]);
  cw += v.wins;
  cn += v.n;
  if (hasStart) {
    cstartW += v.wins;
    cstartN += v.n;
  }
  const b = comboB.get(combo);
  cwb += b ? b.wins : 0;
  line(`| \`${combo}\` | ${hero} | ${hasStart ? 'O' : 'X'} | ${v.wins}/${v.n} | ${b ? `${b.wins}/${b.n}` : '-'} |`);
}
line('');
line(`- after **${cw}/${cn}** (${fmt(pct(cw, cn))}%) · before ${cwb}/${cn} · 차이 ${cw - cwb}판 (${fmt(pct(cw, cn) - pct(cwb, cn), 1)}%p)`);
line(`- 시작 무기 포함 ${cstartN}판 중 ${cstartW}승(${fmt(pct(cstartW, cstartN))}%) · 제외 ${cn - cstartN}판 중 ${cw - cstartW}승(${fmt(pct(cw - cstartW, cn - cstartN))}%)`);
line(`- 조합 30개 중 승리가 0인 조합: ${[...comboA.values()].filter((v) => v.wins === 0).length}개`);
line('');

// ---------- 3. 무기별 피해 기여(after) ----------
const dmg = new Map();
let totalDmg = 0;
for (const r of after.runs.values()) {
  totalDmg += r.totalDamage || 0;
  for (const [id, v] of Object.entries(r.dmgBy || {})) {
    const t = dmg.get(id) || { dmg: 0, hits: 0, kills: 0, runs: 0 };
    t.dmg += v.dmg;
    t.hits += v.hits;
    t.kills += v.kills;
    t.runs += 1;
    dmg.set(id, t);
  }
}
line('### 무기별 피해 기여 — after 540판 합계(원시 dmgBy)');
line('| 무기 | 피해 | 비중 | 타격 | 처치 | 장착 판 |');
line('|---|---|---|---|---|---|');
for (const [id, v] of [...dmg.entries()].sort((a, b) => b[1].dmg - a[1].dmg)) {
  line(`| ${id} | ${v.dmg.toLocaleString('en-US')} | ${fmt((100 * v.dmg) / totalDmg, 2)}% | ${v.hits.toLocaleString('en-US')} | ${v.kills.toLocaleString('en-US')} | ${v.runs} |`);
}
line('');

// ---------- 4. 성장·보상 상수(소스) ----------
line('### 경험치 곡선 — xpNeeded(level) = round(10 + 6(level-1) + 5⌊level/4⌋)');
line('| 레벨 | 필요 XP | 누적 XP |');
line('|---|---|---|');
let cum = 0;
for (let lv = 1; lv <= 30; lv += 1) {
  const need = W.xpNeeded(lv);
  line(`| ${lv} | ${need} | ${cum} |`);
  cum += need;
}
line(`- Lv.30 도달 누적 **${cum}** XP · Lv.40 도달 누적 **${Array.from({ length: 39 }, (_, i) => W.xpNeeded(i + 1)).reduce((a, b) => a + b, 0)}** XP`);
line('');

line('### 카드 풀 상한(한 판에 얻을 수 있는 최대 성장)');
const maxCards = 2 + 3 * 4 + 3 + 6 * 5; // 새 무기 2 + 무기 강화 12 + 초월 3 + 패시브 30
line(`- 새 무기 2 + 무기 Lv.1→5 12 + 초월 3 + 패시브 6종×5 = **${maxCards}픽** · 이후 카드는 회복/금화만`);
line(`- 무기 슬롯 ${W.MAX_WEAPONS} · 패시브 상한 ${W.MAX_PASSIVES} · 활성 무기 ${W.ACTIVE_WEAPON_IDS.length}종`);
line(`- 초월 조건: 무기 Lv.5 + 짝 패시브 Lv.1 (무기별 \`passive\` 한 값으로만 판정)`);
line('');

line('### 영구 강화(계정) 상수');
line(`- 1강 비용 **${A.UPGRADE_COST}금전** · 항목별 상한 **${A.MAX_UPGRADE}강** · 1강당 **+${(A.UPGRADE_STEP * 100).toFixed(0)}%**`);
line(`- 진행도 1% = **${A.GOLD_PER_PCT}금전**(한 판 최대 100) · 3항목 만강 총 **${A.UPGRADE_COST * A.MAX_UPGRADE * 3}금전**`);
line(`- 공격 100강 ×${A.statMul(100).toFixed(2)} · 체력 100강 ×${A.statMul(100).toFixed(2)} · 방어 100강 받는 피해 ×${A.damageTakenMul(100).toFixed(2)} (경감 ${fmt(A.damageReductionPct(100))}%)`);
line('');

line('### 스테이지 / 난이도');
line('| 스테이지 | 시간 | 보스 순서 | 최종 | 몹 풀 | 정예 |');
line('|---|---|---|---|---|---|');
for (const s of W.STAGES) line(`| ${s.name} (\`${s.id}\`) | ${s.duration}s | ${s.bosses.join(' → ')} | ${s.final} | ${s.mobs.join(', ')} | ${s.elite} |`);
line('');
line('| 난이도 | hp | dmg | spawn | speed | gold(판 내부) |');
line('|---|---|---|---|---|---|');
for (const d of W.DIFFICULTIES) line(`| ${d.name} | ×${d.hpMul} | ×${d.dmgMul} | ×${d.spawnMul} | ×${d.speedMul} | ×${d.goldMul} |`);
line('');

// ---------- 5. 보고서 주장 대조 ----------
line('### PROJECT 1 보고서 수치 ↔ 원시 데이터');
line('| 항목 | 보고서 기재 | 원시 데이터 | 일치 |');
line('|---|---|---|---|');
const rateOf = (runs, f) => {
  const rs = [...runs.values()].filter(f);
  return rs.length ? +((100 * rs.filter((r) => r.end === 'victory').length) / rs.length).toFixed(1) : 0;
};
// 보고서(통합본 §1·§2 D)가 적은 "before" 값과 실제 before 원시 데이터
const claimRows = [
  ['전체 before', 75.4, rateOf(before.runs, () => true)],
  ['전체 after', 77.4, rateOf(after.runs, () => true)],
  ['아마존 before', 69.4, rateOf(before.runs, (r) => r.hero === 'amazon')],
  ['아마존 after', 65.0, rateOf(after.runs, (r) => r.hero === 'amazon')],
  ['소서리스 before', 63.9, rateOf(before.runs, (r) => r.hero === 'sorceress')],
  ['소서리스 after', 72.2, rateOf(after.runs, (r) => r.hero === 'sorceress')],
  ['바바리안 before', 92.8, rateOf(before.runs, (r) => r.hero === 'barbarian')],
  ['바바리안 after', 95.0, rateOf(after.runs, (r) => r.hero === 'barbarian')],
  ['30조합 before(판)', 195, cwb],
  ['30조합 after(판)', 201, cw],
];
let claimBad = 0;
for (const [k, a, b] of claimRows) {
  const ok = Math.abs(a - b) < 0.06;
  if (!ok) claimBad += 1;
  line(`| ${k} | ${a} | ${b} | ${ok ? 'O' : '**X**'} |`);
}
line('');
line(`- 불일치 **${claimBad}건** / ${claimRows.length}건(불일치는 통합보고서 §1·§2 D의 before 값)  `);
line('');

const summary = {
  dir: DIR,
  after: { runs: totA.n, wins: totA.w, rate: +pct(totA.w, totA.n).toFixed(2) },
  before: { runs: totB.n, wins: totB.w, rate: +pct(totB.w, totB.n).toFixed(2) },
  paired: { common: common.length, lose2win, win2lose },
  combos: { after: cw, before: cwb, n: cn, withStart: [cstartW, cstartN], withoutStart: [cw - cstartW, cn - cstartN] },
  weapons: Object.fromEntries([...dmg.entries()].map(([id, v]) => [id, { dmg: v.dmg, share: +(100 * v.dmg / totalDmg).toFixed(2), runs: v.runs }])),
  maxCards,
  totalDmg,
};
if (OUT) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(summary, null, 1));
}
console.log(rows.join('\n'));
