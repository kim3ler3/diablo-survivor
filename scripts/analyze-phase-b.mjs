// DARK SURVIVORS PROJECT 5 PHASE B — 측정 결과 분석기
//
// 입력: measure-phase-b.mjs 가 남긴 결과 JSON(여러 구간 파일을 합쳐서 분석)
// 출력: analysis.json (모든 지표 원값) — 보고서 작성용
//
// 사용 예
//   node scripts/analyze-phase-b.mjs \
//     --base '/workspace/reports/diablo-survivor-project5-phase-b/raw/baseline-*.json' \
//     --speed '/workspace/reports/diablo-survivor-project5-phase-b/speeds/*.json' \
//     --legacy '/workspace/reports/ds-v285/before-r*.json,/workspace/reports/ds-v285/before-n*.json' \
//     --out /workspace/reports/diablo-survivor-project5-phase-b/analysis.json
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

function expand(pattern) {
  if (!pattern) return [];
  const out = [];
  for (const pat of pattern.split(',').filter(Boolean)) {
    const dir = path.dirname(pat);
    const base = path.basename(pat);
    const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)).sort();
    } catch (e) {
      files = [];
    }
    out.push(...files);
  }
  return out;
}

function load(pattern) {
  const seen = new Set();
  const rows = [];
  const files = expand(pattern);
  for (const f of files) {
    let d;
    try {
      d = JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (e) {
      continue;
    }
    for (const r of d.results || []) {
      if (!r || r.time === undefined || r.end === 'error') continue;
      const key = `${r.hero}|${r.diff}|${r.stage}|${r.seed}|${r.combo || ''}|${(r.perm || [0, 0, 0]).join('.')}|${r.speed || 1}|${r.mode || 'fixed'}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ ...r, _file: path.basename(f) });
    }
  }
  return { rows, files };
}

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a, p) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const i = Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))));
  return s[i];
};
const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
const rp = (x) => (x === null || x === undefined ? null : Math.round(x * 1000) / 10); // 비율 → %

function groupBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

// ---------- 1. 기본·승률 ----------
function basics(rows) {
  const n = rows.length;
  const win = rows.filter((r) => r.end === 'victory').length;
  const dead = rows.filter((r) => r.end === 'dead').length;
  const timeout = rows.filter((r) => r.end === 'timeout').length;
  const winRows = rows.filter((r) => r.end === 'victory');
  return {
    n,
    win,
    dead,
    timeout,
    winRate: rp(win / n),
    meanTime: r1(mean(rows.map((r) => r.time))),
    medianTime: r1(median(rows.map((r) => r.time))),
    meanClearTime: r1(mean(winRows.map((r) => r.time))),
    medianClearTime: r1(median(winRows.map((r) => r.time))),
    meanLevel: r1(mean(rows.map((r) => r.level))),
    meanLevelWin: r1(mean(winRows.map((r) => r.level))),
    meanKills: Math.round(mean(rows.map((r) => r.kills))),
    meanGold: Math.round(mean(rows.map((r) => r.gold))),
    meanDps: Math.round(mean(rows.map((r) => r.dps || 0))),
    bossKillRate: rp(mean(rows.map((r) => (r.bossCount || 0) / 3))),
  };
}

// ---------- 2. 시간대별 사망률 ----------
const BUCKETS = [
  [0, 30, '0~30초'],
  [30, 60, '30~60초'],
  [60, 120, '60~120초'],
  [120, 180, '120~180초'],
  [180, Infinity, '180초+'],
];
function deathBuckets(rows) {
  const reach = BUCKETS.map(([lo, hi]) => rows.filter((r) => r.time > lo).length);
  const deaths = BUCKETS.map(([lo, hi]) => rows.filter((r) => r.end === 'dead' && r.time > lo && r.time <= hi).length);
  const totalDeaths = rows.filter((r) => r.end === 'dead').length;
  return BUCKETS.map(([lo, hi, label], i) => ({
    bucket: label,
    reached: reach[i],
    deaths: deaths[i],
    shareOfDeaths: rp(totalDeaths ? deaths[i] / totalDeaths : 0),
    deathRateOfReached: rp(reach[i] ? deaths[i] / reach[i] : 0),
  }));
}

// ---------- 3. 보스별 처치 시간 ----------
function bossStats(rows) {
  const byBoss = new Map();
  const queueByBoss = new Map();
  let runsWithQueue = 0;
  const waits = [];
  const queueCounts = [];
  for (const r of rows) {
    const ids = r.bossKillIds || {};
    for (const [idx, t] of Object.entries(r.bossTimes || {})) {
      const id = ids[idx] || `idx${idx}`;
      if (!byBoss.has(id)) byBoss.set(id, { id, kills: 0, times: [], wins: 0 });
      const b = byBoss.get(id);
      b.kills++;
      b.times.push(t);
    }
    const q = r.bossQueue || [];
    if (q.length) runsWithQueue++;
    queueCounts.push(q.length);
    for (const item of q) {
      waits.push(item.wait === null ? null : item.wait);
      if (!queueByBoss.has(item.id)) queueByBoss.set(item.id, { id: item.id, count: 0, waits: [] });
      const b = queueByBoss.get(item.id);
      b.count++;
      if (item.wait !== null) b.waits.push(item.wait);
    }
  }
  const perBoss = [...byBoss.values()].map((b) => ({
    id: b.id,
    kills: b.kills,
    killShare: rp(b.kills / rows.length),
    meanKillTime: r1(mean(b.times)),
    medianKillTime: r1(median(b.times)),
    p90KillTime: r1(pct(b.times, 90)),
    maxKillTime: r1(Math.max(...b.times)),
    queuedCount: queueByBoss.get(b.id)?.count || 0,
    queuedShareOfEngagements: rp((queueByBoss.get(b.id)?.count || 0) / Math.max(1, b.kills + (queueByBoss.get(b.id)?.count || 0))),
    meanQueueWait: r1(mean((queueByBoss.get(b.id)?.waits) || [])),
  })).sort((a, b) => b.kills - a.kills);
  const validWaits = waits.filter((w) => w !== null);
  return {
    perBoss,
    queue: {
      runsWithQueue,
      runRate: rp(runsWithQueue / rows.length),
      meanPerRun: r2(mean(queueCounts)),
      totalEvents: waits.length,
      meanWait: r1(mean(validWaits)),
      medianWait: r1(median(validWaits)),
      p90Wait: r1(pct(validWaits, 90)),
      maxWait: r1(validWaits.length ? Math.max(...validWaits) : null),
    },
  };
}

// ---------- 3-1. 전장별 보스 순서별 ----------
const STAGE_BOSSES = {
  forest: ['andariel', 'duriel', 'diablo'],
  hell: ['mephisto', 'baal', 'diablo'],
  cow: ['duriel', 'andariel', 'cowKing'],
};
function bossByStage(rows) {
  const out = [];
  for (const [stage, ids] of Object.entries(STAGE_BOSSES)) {
    const sr = rows.filter((r) => r.stage === stage);
    ids.forEach((id, idx) => {
      const times = [];
      let kills = 0;
      let queued = 0;
      let waitN = 0;
      let waitSum = 0;
      for (const r of sr) {
        const t = (r.bossTimes || {})[idx];
        if (t !== undefined) { kills++; times.push(t); }
        for (const q of r.bossQueue || []) if (q.index === idx) { queued++; if (q.wait !== null) { waitN++; waitSum += q.wait; } }
      }
      out.push({
        stage,
        idx,
        order: idx === 2 ? '최종' : `${idx + 1}번째`,
        id,
        runs: sr.length,
        kills,
        killRate: rp(kills / Math.max(1, sr.length)),
        meanKillTime: r1(mean(times)),
        medianKillTime: r1(median(times)),
        p90KillTime: r1(pct(times, 90)),
        queued,
        queueRate: rp(queued / Math.max(1, sr.length)),
        meanQueueWait: waitN ? r1(waitSum / waitN) : null,
      });
    });
  }
  return out;
}

// ---------- 4. 무기·패시브·초월 ----------
const WEAPON_NAMES = {
  multiShot: '갈래 사격', lightningFury: '뇌창 폭풍', returningChakram: '회전 표창', shardburst: '확산탄', piercer: '관통 사격', arrowstorm: '화살비',
  frozenOrb: '얼음 구체', frostburst: '파열', blizzard: '서리 폭풍', emberWyrm: '불씨뱀', meteor: '유성 낙하', chainLightning: '연쇄 번개',
  whirlwind: '회오리 베기', groundStomp: '발 구르기', decisiveStrike: '결정타', hammerOfAncients: '고대의 망치', seismicSlam: '대지 강타', doubleThrow: '쌍도끼 투척',
  blessedHammer: '성스러운 망치', guidedArrow: '추적 사격', immolationArrow: '불꽃 사격', frenzy: '광폭 연격', warCry: '전장의 외침',
};
const PASSIVE_NAMES = { attackPower: '분노', attackSpeed: '신속', moveSpeed: '질풍', magnet: '영혼 자석', vitality: '불굴', projectiles: '연사(패시브)' };

function weaponStats(rows) {
  const offered = {};
  const picked = {};
  const owned = {};
  const evo = {};
  const evoTimes = {};
  const dmg = {};
  const hits = {};
  const kills = {};
  const evoIds = {};
  for (const r of rows) {
    for (const [id, c] of Object.entries(r.offered || {})) offered[id] = (offered[id] || 0) + c;
    for (const p of r.picked || []) if (p.kind === 'weaponNew' || p.kind === 'weaponUp') picked[p.id] = (picked[p.id] || 0) + 1;
    for (const w of r.weapons || []) {
      owned[w.id] = (owned[w.id] || 0) + 1;
      if (w.evo) evo[w.id] = (evo[w.id] || 0) + 1;
    }
    for (const e of r.evoLog || []) {
      if (!evoTimes[e.id]) evoTimes[e.id] = [];
      evoTimes[e.id].push(e.t);
      evoIds[e.id] = e.evo;
    }
    for (const [id, v] of Object.entries(r.dmgBy || {})) {
      dmg[id] = (dmg[id] || 0) + v.dmg;
      hits[id] = (hits[id] || 0) + v.hits;
      kills[id] = (kills[id] || 0) + v.kills;
    }
  }
  const totalDmg = Object.values(dmg).reduce((s, x) => s + x, 0);
  const totalKills = Object.values(kills).reduce((s, x) => s + x, 0);
  const ids = new Set([...Object.keys(offered), ...Object.keys(owned), ...Object.keys(dmg)]);
  return [...ids].map((id) => ({
    id,
    name: WEAPON_NAMES[id] || id,
    offered: offered[id] || 0,
    picked: picked[id] || 0,
    pickRate: rp((picked[id] || 0) / Math.max(1, offered[id] || 0)),
    ownedRuns: owned[id] || 0,
    ownerRate: rp((owned[id] || 0) / rows.length),
    evoRuns: evo[id] || 0,
    evoRate: rp((evo[id] || 0) / Math.max(1, owned[id] || 0)),
    firstEvoMean: r1(mean(evoTimes[id] || [])),
    dmg: dmg[id] || 0,
    dmgShare: rp(totalDmg ? (dmg[id] || 0) / totalDmg : 0),
    dmgPerOwnRun: Math.round((dmg[id] || 0) / Math.max(1, owned[id] || 0)),
    hits: hits[id] || 0,
    kills: kills[id] || 0,
    killShare: rp(totalKills ? (kills[id] || 0) / totalKills : 0),
    evoId: evoIds[id] || null,
  })).sort((a, b) => b.dmg - a.dmg);
}

function passiveStats(rows) {
  const picked = {};
  const finalLv = {};
  const adopted = {};
  for (const r of rows) {
    for (const p of r.picked || []) if (p.kind === 'passiveNew' || p.kind === 'passiveUp') picked[p.id] = (picked[p.id] || 0) + 1;
    for (const [id, lv] of Object.entries(r.passives || {})) {
      finalLv[id] = (finalLv[id] || 0) + lv;
      if (lv > 0) adopted[id] = (adopted[id] || 0) + 1;
    }
  }
  const totalPicked = Object.values(picked).reduce((s, x) => s + x, 0);
  return Object.keys(PASSIVE_NAMES).map((id) => ({
    id,
    name: PASSIVE_NAMES[id],
    picked: picked[id] || 0,
    pickShare: rp((picked[id] || 0) / Math.max(1, totalPicked)),
    adoptedRuns: adopted[id] || 0,
    adoptRate: rp((adopted[id] || 0) / rows.length),
    meanFinalLv: r2((finalLv[id] || 0) / rows.length),
  })).sort((a, b) => b.picked - a.picked);
}

function evoStats(rows) {
  const withEvo = rows.filter((r) => (r.evoCount || 0) > 0);
  const firstTimes = rows.filter((r) => (r.evoLog || []).length).map((r) => r.evoLog[0].t);
  return {
    anyEvoRate: rp(withEvo.length / rows.length),
    meanEvoCount: r2(mean(rows.map((r) => r.evoCount || 0))),
    fullEvo3Rate: rp(rows.filter((r) => (r.evoCount || 0) >= 3).length / rows.length),
    firstEvoMean: r1(mean(firstTimes)),
    firstEvoMedian: r1(median(firstTimes)),
    firstEvoP10: r1(pct(firstTimes, 10)),
    firstEvoP90: r1(pct(firstTimes, 90)),
  };
}

function buildStats(rows) {
  const m = new Map();
  for (const r of rows) {
    const key = (r.weapons || []).map?.((w) => `${w.id}${w.evo ? '*' : ''}`).sort().join('+') || (r.weapons || []).map((w) => w.id).sort().join('+');
    if (!m.has(key)) m.set(key, { build: key, n: 0 });
    m.get(key).n++;
  }
  const list = [...m.values()].sort((a, b) => b.n - a.n);
  return list.slice(0, 20).map((x) => ({ ...x, share: rp(x.n / rows.length) }));
}

// ---------- 5. 레벨업 빈도(피로도) ----------
function levelBuckets60(rows) {
  return rows.map((r) => (r.picked || []).filter((w) => w.t <= 60).length);
}
// ---------- 5-1. 레벨업만 따로(보물상자 제외) — v2.8.5 비교용 ----------
function levelOnlyStats(rows) {
  const iv = [];
  const perRun = [];
  const perMin = [];
  for (const r of rows) {
    const log = r.levelUpLog || [];
    const ts = [...new Set(log.map((x) => x.t))].sort((a, b) => a - b);
    perRun.push(log.length);
    perMin.push(log.length / Math.max(1, r.time / 60));
    for (let i = 1; i < ts.length; i++) iv.push(+(ts[i] - ts[i - 1]).toFixed(2));
  }
  const nz = iv.filter((d) => d > 0);
  return {
    levelUpsPerRun: r1(mean(perRun)),
    levelUpsPerMinute: r1(mean(perMin)),
    intervalMean: r2(mean(nz)),
    intervalMedian: r2(median(nz)),
    intervalP90: r2(pct(nz, 90)),
    under3sShare: rp(nz.filter((d) => d < 3).length / Math.max(1, nz.length)),
    n: nz.length,
  };
}

function levelStats(rows) {
  const windowsPerRun = [];
  const windowsPerMin = [];
  const finalLevels = [];
  const intervals = [];       // 초 단위 전투 지속(선택창 사이)
  const intervalsCombat = []; // 0초(연속) 제외
  const hist = { '~1초': 0, '1~2초': 0, '2~3초': 0, '3~5초': 0, '5~8초': 0, '8~12초': 0, '12초+': 0 };
  const firstWindowAt = [];
  const burstSizes = [];
  const burstLevelUps = [];
  const noGrowthPerRun = [];
  const chestPerRun = [];
  const bucketWindows = BUCKETS.map(() => 0);
  const bucketTimes = BUCKETS.map(() => 0);
  const firstNoGrowth = [];
  let levelUps = 0;
  let burstLevelUpTotal = 0;
  let totalWindows = 0;
  let totalChest = 0;
  let runsWithNoGrowth = 0;
  for (const r of rows) {
    const wins = r.picked || [];
    totalWindows += wins.length;
    windowsPerRun.push(wins.length);
    finalLevels.push(r.level);
    windowsPerMin.push(wins.length / Math.max(1, r.time / 60));
    const times = [...new Set(wins.map((w) => w.t))].sort((a, b) => a - b);
    if (times.length) firstWindowAt.push(times[0]);
    const runIntervals = [];
    for (let i = 1; i < times.length; i++) runIntervals.push(+(times[i] - times[i - 1]).toFixed(2));
    for (const d of runIntervals) {
      intervals.push(d);
      if (d > 0) {
        intervalsCombat.push(d);
        if (d < 1) hist['~1초']++;
        else if (d < 2) hist['1~2초']++;
        else if (d < 3) hist['2~3초']++;
        else if (d < 5) hist['3~5초']++;
        else if (d < 8) hist['5~8초']++;
        else if (d < 12) hist['8~12초']++;
        else hist['12초+']++;
      }
    }
    // 같은 update 안에서 연달아 소비된 창 = 연속 레벨업
    const byTime = new Map();
    for (const w of wins) byTime.set(w.t, (byTime.get(w.t) || 0) + 1);
    for (const [, c] of byTime) if (c >= 2) { burstSizes.push(c); burstLevelUpTotal += c; }
    levelUps += (r.levelUpLog || []).length;
    const ng = wins.filter((w) => w.growth === false);
    noGrowthPerRun.push(ng.length);
    if (ng.length) { runsWithNoGrowth++; firstNoGrowth.push(ng[0].t); }
    totalChest += wins.filter((w) => w.chest).length;
    chestPerRun.push(wins.filter((w) => w.chest).length);
    for (const w of wins) {
      for (let b = 0; b < BUCKETS.length; b++) {
        if (w.t > BUCKETS[b][0] && w.t <= BUCKETS[b][1]) { bucketWindows[b]++; break; }
      }
    }
    for (let b = 0; b < BUCKETS.length; b++) {
      const [lo, hi] = BUCKETS[b];
      bucketTimes[b] += Math.max(0, Math.min(r.time, hi) - lo);
    }
  }
  const byBucket = BUCKETS.map(([, , label], i) => ({
    bucket: label,
    windows: bucketWindows[i],
    perRun: r1(bucketWindows[i] / rows.length),
    perMinute: r1(bucketTimes[i] ? bucketWindows[i] / (bucketTimes[i] / 60) : 0),
  }));
  return {
    totalWindows,
    meanWindowsPerRun: r1(mean(windowsPerRun)),
    meanWindowsPerMinute: r1(mean(windowsPerMin)),
    meanFinalLevel: r1(mean(finalLevels)),
    levelUps,
    meanLevelUpsPerRun: r1(levelUps / rows.length),
    chestWindows: totalChest,
    meanChestWindowsPerRun: r2(mean(chestPerRun)),
    chestShareOfWindows: rp(totalChest / Math.max(1, totalWindows)),
    interval: {
      n: intervals.length,
      mean: r2(mean(intervals)),
      median: r2(median(intervals)),
      p10: r2(pct(intervals, 10)),
      p25: r2(pct(intervals, 25)),
      p75: r2(pct(intervals, 75)),
      p90: r2(pct(intervals, 90)),
      min: intervals.length ? Math.min(...intervals) : null,
      max: intervals.length ? Math.max(...intervals) : null,
    },
    intervalCombat: { n: intervalsCombat.length, mean: r2(mean(intervalsCombat)), median: r2(median(intervalsCombat)), p90: r2(pct(intervalsCombat, 90)) },
    intervalsUnder3s: rp(intervalsCombat.filter((d) => d < 3).length / Math.max(1, intervalsCombat.length)),
    intervalsUnder5s: rp(intervalsCombat.filter((d) => d < 5).length / Math.max(1, intervalsCombat.length)),
    hist: Object.fromEntries(Object.entries(hist).map(([k, v]) => [k, rp(v / Math.max(1, intervalsCombat.length))])),
    firstWindowAtMean: r1(mean(firstWindowAt)),
    firstWindowAtMedian: r1(median(firstWindowAt)),
    windowsInFirst60: r1(mean(levelBuckets60(rows))),
    burst: {
      bursts: burstSizes.length,
      burstsPerRun: r2(burstSizes.length / rows.length),
      levelUpsInBurst: burstLevelUpTotal,
      shareOfLevelUpsInBurst: rp(levelUps ? burstLevelUpTotal / levelUps : 0),
      maxSize: burstSizes.length ? Math.max(...burstSizes) : 0,
      sizeHist: burstSizes.reduce((m, c) => { m[c] = (m[c] || 0) + 1; return m; }, {}),
    },
    noGrowth: {
      total: noGrowthPerRun.reduce((s, x) => s + x, 0),
      runsWith: runsWithNoGrowth,
      runRate: rp(runsWithNoGrowth / rows.length),
      perRun: r2(mean(noGrowthPerRun)),
      shareOfWindows: rp(noGrowthPerRun.reduce((s, x) => s + x, 0) / Math.max(1, totalWindows)),
      firstAtMean: r1(mean(firstNoGrowth)),
      firstAtMedian: r1(median(firstNoGrowth)),
    },
    byBucket,
  };
}

function speedTable(levelRows, mult) {
  // 게임 시간 기준 간격을 배속으로 나눠 실시간 체감 간격으로 환산한다.
  const iv = levelRows.interval;
  const perMin = levelRows.meanWindowsPerMinute;
  return {
    speed: mult,
    windowsPerGameMin: perMin,
    windowsPerRealMin: r1((perMin || 0) * mult),
    realIntervalMean: r2((iv.mean || 0) / mult),
    realIntervalMedian: r2((iv.median || 0) / mult),
  };
}

// ---------- 실행 ----------
const base = load(arg('base', '/workspace/reports/diablo-survivor-project5-phase-b/raw/baseline-*.json'));
const speed = load(arg('speed', ''));
const legacy = load(arg('legacy', ''));

const out = {
  generatedAt: new Date().toISOString(),
  source: { baseFiles: base.files, rows: base.rows.length, speedRows: speed.rows.length, legacyRows: legacy.rows.length },
  overall: basics(base.rows),
  byHero: [...groupBy(base.rows, (r) => r.hero)].map(([k, rows]) => ({ key: k, ...basics(rows), level: levelStats(rows), levelOnly: levelOnlyStats(rows) })),
  byDiff: [...groupBy(base.rows, (r) => r.diff)].map(([k, rows]) => ({ key: k, ...basics(rows), level: levelStats(rows), levelOnly: levelOnlyStats(rows) })),
  byStage: [...groupBy(base.rows, (r) => r.stage)].map(([k, rows]) => ({ key: k, ...basics(rows) })),
  matrix: [...groupBy(base.rows, (r) => `${r.hero}|${r.diff}|${r.stage}`)].map(([k, rows]) => ({ key: k, ...basics(rows) })),
  deaths: deathBuckets(base.rows),
  boss: bossStats(base.rows),
  bossByStageIndex: bossByStage(base.rows),
  weapons: weaponStats(base.rows),
  passives: passiveStats(base.rows),
  evo: evoStats(base.rows),
  builds: buildStats(base.rows),
  level: levelStats(base.rows),
  levelOnly: levelOnlyStats(base.rows),
  levelByHeroDiff: [...groupBy(base.rows, (r) => `${r.hero}|${r.diff}`)].map(([k, rows]) => {
    const s = levelStats(rows);
    return { key: k, runs: rows.length, meanFinalLevel: s.meanFinalLevel, meanWindows: s.meanWindowsPerRun, windowsPerMin: s.meanWindowsPerMinute, meanInterval: s.interval.mean };
  }),
  speed: speed.rows.length
    ? [...groupBy(speed.rows, (r) => String(r.speed || 1))].map(([k, rows]) => ({ key: k, runs: rows.length, ...basics(rows), level: levelStats(rows) }))
    : [],
  speedTable: speed.rows.length
    ? [1, 1.5, 2, 3].map((m) => speedTable(levelStats(base.rows), m))
    : [],
};

if (legacy.rows.length) {
  out.legacy = {
    rows: legacy.rows.length,
    overall: basics(legacy.rows),
    level: levelStats(legacy.rows),
    weapons: weaponStats(legacy.rows),
  };
}

const OUT = arg('out', '/workspace/reports/diablo-survivor-project5-phase-b/analysis.json');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`saved ${OUT}`);
console.log(`baseline rows ${base.rows.length} · speed ${speed.rows.length} · legacy ${legacy.rows.length}`);
console.log(`win ${out.overall.winRate}% · meanTime ${out.overall.meanTime}s · level ${out.overall.meanLevel} · windows/run ${out.level.meanWindowsPerRun} (${out.level.meanWindowsPerMinute}/min)`);
