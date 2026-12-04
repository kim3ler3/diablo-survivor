// DARK SURVIVORS — PROJECT 5 PHASE C(#42780) 분석기
//
// measure-phase-b.mjs 가 남긴 원본(JSON)을 설정 묶음별로 합쳐 레벨업 피로도·전투 몸입도 지표를 낸다.
//  · 선택창 수/분, 창 사이 전투 시간(중앙·평균·3초 미만·10초 이상), 배속별 실시간 간격 환산
//  · 레벨·초월 달성률/첫 초월 시각·보물상자 자동·최대 성장 보상
//  · 승률·생존·클리어·보스 대기열
//  · 3분(180초) vs 5분(300초) 판 비교
//
// 사용:
//   node scripts/analyze-levelup.mjs --out /workspace/reports/diablo-survivor-project5-levelup/analysis.json
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const RAW = arg('raw', '/workspace/reports/diablo-survivor-project5-levelup/raw');
const OUT = arg('out', '/workspace/reports/diablo-survivor-project5-levelup/analysis.json');

const GROUPS = [
  { key: 'manual', label: '수동(기존)', files: ['manual-s00-02.json'] },
  { key: 'growth', label: '간편 성장(기본)', files: ['growth-s00-02.json'] },
  { key: 'auto', label: '자동 성장', files: ['auto-s00-02.json'] },
  { key: 'growth1', label: '간편 성장·1단계(대안)', files: ['growth1-s00-02.json'] },
  { key: 'growthK25', label: '간편 성장·곡선 0.25(대안)', files: ['growth-k25-s00-02.json'] },
  { key: 'manual5m', label: '수동·5분 판', files: ['manual5m-s0.json', 'manual5m-s1.json'] },
  { key: 'growth5m', label: '간편 성장·5분 판', files: ['growth5m-s0.json', 'growth5m-s1.json'] },
];

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pct = (a, f) => (a.length ? (a.filter(f).length / a.length) * 100 : 0);
const med = (a) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  const m = Math.floor(b.length / 2);
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const q = (a, p) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  return b[Math.min(b.length - 1, Math.floor(b.length * p))];
};
const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v === null || v === undefined ? null : Math.round(v * 100) / 100);

function loadGroup(g) {
  const runs = [];
  const missing = [];
  for (const f of g.files) {
    const p = path.join(RAW, f);
    if (!fs.existsSync(p)) {
      missing.push(f);
      continue;
    }
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const r of d.results || []) if (r && r.time !== undefined && r.end !== 'error') runs.push(r);
  }
  return { runs, missing };
}

function analyze(g) {
  const { runs, missing } = loadGroup(g);
  const n = runs.length;
  if (!n) return { key: g.key, label: g.label, runs: 0, missing };
  const times = runs.map((r) => r.time);
  const wins = runs.filter((r) => r.end === 'victory');
  const windows = runs.map((r) => r.windowOpens || 0);
  const picks = runs.map((r) => r.levelPicks || 0);
  const autoPicks = runs.map((r) => r.autoPicks || 0);
  const ivs = [];
  const firstWindow = [];
  for (const r of runs) {
    const ts = (r.windowLog || []).map((w) => w.t);
    if (ts.length) firstWindow.push(ts[0]);
    for (let i = 1; i < ts.length; i++) ivs.push(ts[i] - ts[i - 1]);
  }
  const winPerMin = windows.map((w, i) => (times[i] >= 30 ? w / (times[i] / 60) : null)).filter((v) => v !== null);
  const evoCounts = runs.map((r) => (r.evoCount !== undefined ? r.evoCount : (r.weapons || []).filter((w) => w.evo).length));
  const firstEvo = runs.map((r) => {
    const l = (r.evoLog || []).map((e) => e.t);
    return l.length ? Math.min(...l) : null;
  });
  const queue = runs.map((r) => (r.bossQueueCount !== undefined ? r.bossQueueCount : (r.bossQueue || []).length));
  const byDiff = {};
  for (const d of ['easy', 'normal', 'hard']) {
    const sub = runs.filter((r) => r.diff === d);
    byDiff[d] = { runs: sub.length, winRate: r1(pct(sub, (r) => r.end === 'victory')), level: r1(avg(sub.map((r) => r.level))), windows: r1(avg(sub.map((r) => r.windowOpens || 0))) };
  }
  const byHero = {};
  for (const h of ['amazon', 'sorceress', 'barbarian']) {
    const sub = runs.filter((r) => r.hero === h);
    if (!sub.length) continue;
    byHero[h] = { runs: sub.length, winRate: r1(pct(sub, (r) => r.end === 'victory')), level: r1(avg(sub.map((r) => r.level))) };
  }
  const speeds = {};
  for (const s of [1, 1.5, 2, 3]) {
    const scaled = ivs.map((v) => v / s);
    speeds[s + 'x'] = {
      perMin: r1(med(winPerMin) === null ? null : (med(winPerMin) || 0) * s),
      medianSec: r2(med(scaled)),
      avgSec: r2(avg(scaled)),
      under3: r1(pct(scaled, (v) => v < 3)),
    };
  }
  return {
    key: g.key,
    label: g.label,
    runs: n,
    winRate: r1(pct(runs, (r) => r.end === 'victory')),
    avgTime: r1(avg(times)),
    medianTime: r1(med(times)),
    clearTime: wins.length ? r1(avg(wins.map((r) => r.time))) : null,
    avgLevel: r1(avg(runs.map((r) => r.level))),
    levelMode: runs[0].levelMode || null,
    runLength: runs[0].runLength || null,
    windows: {
      perRun: r1(avg(windows)),
      perMin: r1(avg(winPerMin.map((v) => v))),
      medianPerMin: r1(med(winPerMin)),
      firstAt: r1(med(firstWindow)),
      choicesPerRun: r1(avg(picks)),
      autoRewardsPerRun: r1(avg(autoPicks)),
      chestAutoPerRun: r1(avg(runs.map((r) => r.chestAuto || 0))),
      bonusPerRun: r1(avg(runs.map((r) => r.bonusRewards || 0))),
    },
    intervals: {
      median: r2(med(ivs)),
      avg: r2(avg(ivs)),
      p10: r2(q(ivs, 0.1)),
      p25: r2(q(ivs, 0.25)),
      p75: r2(q(ivs, 0.75)),
      p90: r2(q(ivs, 0.9)),
      under3: r1(pct(ivs, (v) => v < 3)),
      under5: r1(pct(ivs, (v) => v < 5)),
      over10: r1(pct(ivs, (v) => v >= 10)),
      samples: ivs.length,
    },
    speeds,
    evo: {
      avgCount: r2(avg(evoCounts)),
      all3: r1(pct(runs, (r) => evoCounts[runs.indexOf(r)] >= 3)),
      rate: r1(pct(runs, (r) => (r.evoCount !== undefined ? r.evoCount : (r.weapons || []).filter((w) => w.evo).length) >= 1)),
      firstTimeMedian: r1(med(firstEvo.filter((v) => v !== null))),
    },
    bossQueue: { rateRuns: r1(pct(queue, (v) => v > 0)), avg: r1(avg(queue)) },
    kills: r1(avg(runs.map((r) => r.kills))),
    gold: Math.round(avg(runs.map((r) => r.gold))),
    byDiff,
    byHero,
    missing,
  };
}

const out = { generatedAt: new Date().toISOString(), raw: RAW, groups: GROUPS.map(analyze) };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));

// 콘솔 요약
const pad = (s, n) => String(s).padEnd(n);
for (const g of out.groups) {
  if (!g.runs) {
    console.log(`${g.label}: (원본 없음 ${g.missing.join(',')})`);
    continue;
  }
  console.log(
    `${pad(g.label, 22)} 판 ${pad(g.runs, 4)} 승률 ${pad(g.winRate + '%', 7)} 시간 ${pad(g.avgTime, 6)} L ${pad(g.avgLevel, 5)} ` +
      `창/판 ${pad(g.windows.perRun, 6)} 창/분 ${pad(g.windows.perMin, 6)} 간격중앙 ${pad(g.intervals.median, 6)} ` +
      `3초미만 ${pad(g.intervals.under3 + '%', 6)} 10초이상 ${pad(g.intervals.over10 + '%', 6)} 초월 ${pad(g.evo.avgCount, 5)} (${g.evo.firstTimeMedian}s)`
  );
}
console.log(`\nsaved ${OUT}`);
