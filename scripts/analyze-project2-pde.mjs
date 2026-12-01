// DARK SURVIVORS — PROJECT 2 PHASE D/E 측정 집계기
//
// measure-v285-node.mjs 가 남긴 원시 JSON(수정 전/후 540판, 신규 시드, 30조합, 영구강화 5단계)을 읽어
//   · 전체·직업·난이도·스테이지 승률(95% Wilson 구간)
//   · 무기별 선택률·피해 비중·장착 대비 기여·초월 달성률/시점·보스 처치 시간
//   · 같은 시드 짝 비교(전→후 승/패 전환)
//   · 영구 강화 0/25/50/75/100 승률과 만강까지 예상 판 수
// 를 계산해 JSON + Markdown 표로 남긴다. 게임 코드를 실행하지 않는다(원시 데이터만 읽음).
//
// 사용: node scripts/analyze-project2-pde.mjs --before <glob...> --after <glob...> --out /workspace/reports/ds-project2/pde
import fs from 'node:fs';
import path from 'node:path';
import { rewardBreakdown } from '../src/rewards.js';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const argsAll = (name) => {
  const out = [];
  argv.forEach((a, i) => {
    if (a === '--' + name && argv[i + 1] !== undefined) out.push(argv[i + 1]);
  });
  return out;
};
const OUT = arg('out', '/workspace/reports/ds-project2/pde');
const BEFORE = argsAll('before');
const AFTER = argsAll('after');
const NEWSEED = argsAll('newseed');
const COMBO = argsAll('combo');
const PERM = argsAll('perm');

function load(patterns) {
  const runs = new Map();
  const files = [];
  const expand = (p) => {
    const dir = path.dirname(p);
    const base = path.basename(p);
    const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    try {
      return fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)).sort();
    } catch (e) {
      return [];
    }
  };
  for (const pat of patterns) {
    for (const f of expand(pat)) {
      if (files.includes(f)) continue;
      let d;
      try {
        d = JSON.parse(fs.readFileSync(f, 'utf8'));
      } catch (e) {
        continue;
      }
      if (!d || !Array.isArray(d.results)) continue;
      files.push(f);
      for (const r of d.results) {
        if (!r || r.time === undefined || r.end === 'error') continue;
        const key = `${r.hero}|${r.diff}|${r.stage}|${r.seed}|${(r.perm || [0, 0, 0]).join('.')}|${r.combo || ''}`;
        runs.set(key, r);
      }
    }
  }
  return { runs, files };
}

const wilson = (k, n, z = 1.96) => {
  if (!n) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (p ? 1 - p : 1)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h) * 100, Math.min(1, c + h) * 100];
};
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-');

function group(runs, keyFn) {
  const g = new Map();
  for (const r of runs) {
    const k = keyFn(r);
    if (!g.has(k)) g.set(k, { n: 0, w: 0, t: 0, gold: 0, level: 0 });
    const o = g.get(k);
    o.n++;
    if (r.end === 'victory') o.w++;
    o.t += r.time;
    o.gold += r.gold;
    o.level += r.level;
  }
  for (const o of g.values()) {
    o.pct = (100 * o.w) / o.n;
    o.ci = wilson(o.w, o.n);
    o.avgT = o.t / o.n;
    o.avgGold = o.gold / o.n;
    o.avgLevel = o.level / o.n;
  }
  return g;
}

function weapons(runs) {
  const out = {};
  const byHero = {};
  for (const r of runs) {
    const h = r.hero;
    const tot = Object.values(r.dmgBy || {}).reduce((a, b) => a + b.dmg, 0) || 1;
    const kills = Object.values(r.dmgBy || {}).reduce((a, b) => a + b.kills, 0) || 1;
    for (const w of r.weapons || []) {
      const o = (out[w.id] = out[w.id] || { id: w.id, hero: h, owned: 0, evo: 0, evoAt: [], dmg: 0, kills: 0, evoLv: [] });
      o.owned++;
      if (w.evo) o.evo++;
      o.dmg += (r.dmgBy && r.dmgBy[w.id] ? r.dmgBy[w.id].dmg : 0);
      o.kills += (r.dmgBy && r.dmgBy[w.id] ? r.dmgBy[w.id].kills : 0);
      byHero[h] = byHero[h] || { dmg: 0, kills: 0 };
    }
    for (const [id, v] of Object.entries(r.dmgBy || {})) {
      const o = out[id] = out[id] || { id, hero: h, owned: 0, evo: 0, evoAt: [], dmg: 0, kills: 0, evoLv: [] };
      o.dmg = o.dmg; // 누적은 무기 순회에서
    }
    for (const e of r.evoLog || []) {
      const o = out[e.id];
      if (o) {
        o.evoAt.push(e.t);
        o.evoLv.push(e.level);
      }
    }
    byHero[h] = byHero[h] || { dmg: 0, kills: 0 };
    byHero[h].dmg += tot;
    byHero[h].kills += kills;
  }
  const heroTot = {};
  for (const r of runs) {
    const h = r.hero;
    heroTot[h] = (heroTot[h] || 0) + (Object.values(r.dmgBy || {}).reduce((a, b) => a + b.dmg, 0) || 0);
  }
  for (const o of Object.values(out)) {
    o.dmgShare = heroTot[o.hero] ? (100 * o.dmg) / heroTot[o.hero] : 0;
    o.ownedShare = o.owned ? o.dmgShare / o.owned * runs.filter((r) => r.hero === o.hero).length : 0;
    o.evoRate = o.owned ? (100 * o.evo) / o.owned : 0;
    o.evoAvgT = o.evoAt.length ? o.evoAt.reduce((a, b) => a + b, 0) / o.evoAt.length : null;
    o.evoAvgLv = o.evoLv.length ? o.evoLv.reduce((a, b) => a + b, 0) / o.evoLv.length : null;
    o.dmgPerOwned = o.owned ? o.dmg / o.owned : 0;
  }
  return { out, heroTot };
}

const md = [];
const line = (s = '') => md.push(s);

const before = load(BEFORE);
const after = load(AFTER);
const runsBefore = [...before.runs.values()];
const runsAfter = [...after.runs.values()];

const summary = { before: { files: before.files, n: runsBefore.length }, after: { files: after.files, n: runsAfter.length } };

function tableFor(label, runs) {
  const all = group(runs, () => '전체');
  const hero = group(runs, (r) => r.hero);
  const diff = group(runs, (r) => r.diff);
  const stage = group(runs, (r) => r.stage);
  line(`\n**${label}** — ${runs.length}판`);
  line('');
  line('| 구분 | 판 | 승 | 승률 | 95% CI | 평균 길이 |');
  line('|---|---|---|---|---|---|');
  for (const [k, o] of [...all, ...hero, ...diff, ...stage]) {
    line(`| ${k} | ${o.n} | ${o.w} | **${f1(o.pct)}%** | ${f1(o.ci[0])}~${f1(o.ci[1])} | ${f1(o.avgT)}초 |`);
  }
  return { all: [...all.values()][0], hero: Object.fromEntries(hero), diff: Object.fromEntries(diff), stage: Object.fromEntries(stage) };
}

const bSum = tableFor('수정 전 (PHASE D/E 이전 코드, 같은 시드)', runsBefore);
const aSum = tableFor('수정 후 (PHASE D/E 적용)', runsAfter);
summary.before.table = bSum;
summary.after.table = aSum;

// 같은 시드 짝 비교
{
  const key = (r) => `${r.hero}|${r.diff}|${r.stage}|${r.seed}`;
  const bm = new Map(runsBefore.map((r) => [key(r), r]));
  let both = 0;
  let p2w = 0;
  let w2p = 0;
  const flips = [];
  for (const r of runsAfter) {
    const b = bm.get(key(r));
    if (!b) continue;
    both++;
    const bw = b.end === 'victory';
    const aw = r.end === 'victory';
    if (!bw && aw) {
      p2w++;
      flips.push({ hero: r.hero, diff: r.diff, stage: r.stage, seed: r.seed, from: '패', to: '승' });
    }
    if (bw && !aw) {
      w2p++;
      flips.push({ hero: r.hero, diff: r.diff, stage: r.stage, seed: r.seed, from: '승', to: '패' });
    }
  }
  line('');
  line(`같은 시드 짝 비교: 공통 **${both}판** · 패→승 **${p2w}** · 승→패 **${w2p}** (순 ${p2w - w2p >= 0 ? '+' : ''}${p2w - w2p})`);
  summary.pair = { both, p2w, w2p, net: p2w - w2p, flips };
}

// 무기 기여도
const wBefore = weapons(runsBefore);
const wAfter = weapons(runsAfter);
summary.weapons = { before: wBefore.out, after: wAfter.out };
line('');
line('### 무기별 피해 비중(직업 합계 대비) · 장착 대비 · 초월');
line('');
line('| 무기 | 직업 | 수정 전 비중 | 수정 후 비중 | 수정 후 장착 판 | 장착당 기여 | 초월률 | 평균 초월 시각 |');
line('|---|---|---|---|---|---|---|---|');
for (const id of Object.keys(wAfter.out)) {
  const a = wAfter.out[id];
  const b = wBefore.out[id] || { dmgShare: 0 };
  line(`| ${id} | ${a.hero.slice(0, 4)} | ${f1(b.dmgShare)}% | **${f1(a.dmgShare)}%** | ${a.owned} | ${f1(a.dmgPerOwned / Math.max(1, a.owned ? 1 : 1) / 1000)}k | ${f1(a.evoRate)}% | ${a.evoAvgT ? f1(a.evoAvgT) + '초' : '-'} |`);
}

// 보스 처치 시간·초월 시점·금전
function bossTimes(runs) {
  const out = {};
  for (const r of runs) {
    for (const [idx, t] of Object.entries(r.bossTimes || {})) {
      (out[idx] = out[idx] || []).push(t);
    }
  }
  for (const k of Object.keys(out)) out[k] = out[k].reduce((a, b) => a + b, 0) / out[k].length;
  return out;
}
const btB = bossTimes(runsBefore);
const btA = bossTimes(runsAfter);
summary.bossTimes = { before: btB, after: btA };
line('');
line(`보스 처치까지 걸린 시간(보스 등장→처치 평균): 수정 전 ${Object.entries(btB).map(([k, v]) => `${k}번째 ${f1(v)}초`).join(' · ')} / 수정 후 ${Object.entries(btA).map(([k, v]) => `${k}번째 ${f1(v)}초`).join(' · ')}`);

// 만강까지 예상 판 수 — PHASE C 보상식으로 재정산(첫 클리어 보너스는 제외한 반복 플레이 기준)
function goldPerRun(runs) {
  let sum = 0;
  for (const r of runs) {
    const pct = r.end === 'victory' ? 100 : Math.min(99, Math.floor((r.time / 180) * 100));
    const b = rewardBreakdown({ pct, victory: r.end === 'victory', difficulty: r.diff, stage: r.stage, firstClear: false });
    sum += b.gold;
  }
  return sum / Math.max(1, runs.length);
}
const gB = goldPerRun(runsBefore);
const gA = goldPerRun(runsAfter);
const TOTAL_UPGRADE = 13410;
summary.gold = { before: gB, after: gA, runsToMax: TOTAL_UPGRADE / gA, hoursToMax: (TOTAL_UPGRADE / gA) * (runsAfter.reduce((a, r) => a + r.time, 0) / Math.max(1, runsAfter.length)) / 3600 };
line(`영구 금전(첫 클리어 제외, PHASE C 보상식): 수정 전 ${f1(gB)}/판 → 수정 후 **${f1(gA)}/판** · 만강(13,410금전)까지 **${f1(TOTAL_UPGRADE / gA)}판 ≈ ${f1(summary.gold.hoursToMax)}시간**(평균 ${f1(runsAfter.reduce((a, r) => a + r.time, 0) / Math.max(1, runsAfter.length))}초/판)`);

// 신규 시드
if (NEWSEED.length) {
  const ns = load(NEWSEED);
  const runs = [...ns.runs.values()];
  line('');
  line(`### 별도 신규 시드 검증 (${runs.length}판)`);
  const t = group(runs, () => '전체');
  const h = group(runs, (r) => r.hero);
  const d = group(runs, (r) => r.diff);
  const s = group(runs, (r) => r.stage);
  line('');
  line('| 구분 | 판 | 승률 |');
  line('|---|---|---|');
  for (const [k, o] of [...t, ...h, ...d, ...s]) line(`| ${k} | ${o.n} | ${f1(o.pct)}% |`);
  summary.newSeed = { n: runs.length, all: [...t.values()][0], hero: Object.fromEntries(h), diff: Object.fromEntries(d), stage: Object.fromEntries(s) };
}

// 영구 강화 단계
if (PERM.length) {
  const p = load(PERM);
  const runs = [...p.runs.values()];
  const g = group(runs, (r) => (r.perm || [0, 0, 0]).join('/'));
  line('');
  line('### 영구 강화 0/25/50/75/100강 (같은 시드 3×3×3×3 = 81판/단계)');
  line('');
  line('| 강화 | 판 | 승 | 승률 | 95% CI | 평균 길이 |');
  line('|---|---|---|---|---|---|');
  for (const [k, o] of [...g].sort((a, b) => parseInt(a[0]) - parseInt(b[0]))) line(`| ${k} | ${o.n} | ${o.w} | **${f1(o.pct)}%** | ${f1(o.ci[0])}~${f1(o.ci[1])} | ${f1(o.avgT)}초 |`);
  summary.perm = Object.fromEntries(g);
}

// 30조합
if (COMBO.length) {
  const c = load(COMBO);
  const runs = [...c.runs.values()];
  const g = group(runs, (r) => r.combo || '-');
  line('');
  line(`### 30조합 (${runs.length}판)`);
  line('');
  line('| 조합 | 판 | 승 | 승률 | 평균 길이 |');
  line('|---|---|---|---|---|');
  let blocked = 0;
  for (const [k, o] of [...g].sort()) {
    if (o.w === 0) blocked++;
    line(`| ${k} | ${o.n} | ${o.w} | ${f1(o.pct)}% | ${f1(o.avgT)}초 |`);
  }
  const wins = [...g.values()].map((o) => o.pct);
  line('');
  line(`조합 승률 범위 ${f1(Math.min(...wins))}%~${f1(Math.max(...wins))}% · 한 번도 이기지 못한 조합 **${blocked}개**`);
  summary.combo = { n: runs.length, combos: Object.fromEntries(g), blocked, min: Math.min(...wins), max: Math.max(...wins) };
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'analyze.md'), md.join('\n'));
fs.writeFileSync(path.join(OUT, 'analyze.json'), JSON.stringify(summary, null, 1));
console.log(md.join('\n'));
