#!/usr/bin/env python3
"""DARK SURVIVORS v2.8.5 (PHASE D) — 측정 결과 집계
measure-v285.mjs(브라우저) / measure-v285-node.mjs(Node) 가 남긴 JSON 여러 개를 합쳐
직업·난이도·스테이지 승률, 무기별 기여·선택률·초월 시점, 사망 원인, 구간별 화력, 조합 승률을 낸다.

사용: python3 scripts/analyze-v285.py "/workspace/reports/ds-v285/before-*.json" [--json out.json]
"""
import json, glob, sys, statistics, argparse
from collections import defaultdict, Counter

ap = argparse.ArgumentParser()
ap.add_argument('pattern')
ap.add_argument('--json', default=None)
ap.add_argument('--label', default='')
a = ap.parse_args()

HEROES = ['amazon', 'sorceress', 'barbarian']
HERO_KO = {'amazon': '아마존', 'sorceress': '소서리스', 'barbarian': '바바리안'}
DIFFS = ['easy', 'normal', 'hard']
DIFF_KO = {'easy': '쉬움', 'normal': '보통', 'hard': '어려움'}
STAGES = ['forest', 'hell', 'cow']
STAGE_KO = {'forest': '숲', 'hell': '지옥', 'cow': '카우'}

def load(pattern):
    rows, metas, seen = [], [], set()
    for f in sorted(glob.glob(pattern)):
        d = json.load(open(f))
        metas.append(d.get('meta', {}))
        for r in d.get('results', []):
            if not r or r.get('time') is None:
                continue
            key = (r['hero'], r['diff'], r['stage'], r['seed'], r.get('combo'), tuple(r.get('perm') or (0, 0, 0)))
            if key in seen:
                continue
            seen.add(key)
            rows.append(r)
    return rows, metas

rows, metas = load(a.pattern)
if not rows:
    print('no rows', a.pattern)
    sys.exit(1)

def pct(x, y):
    return round(100.0 * x / y, 1) if y else 0.0

def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.mean(xs), 1) if xs else None

def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 1) if xs else None

def wins(rs):
    return sum(1 for r in rs if r['end'] == 'victory')

def line(label, rs, pad=22):
    if not rs:
        return ''
    return (f"{label:<{pad}} n={len(rs):4}  승률 {pct(wins(rs), len(rs)):5.1f}%  "
            f"생존 {mean([r['time'] for r in rs]):6.1f}s  Lv {mean([r['level'] for r in rs]):4.1f}  "
            f"초월 {mean([r['evoCount'] for r in rs]):.2f}/3  피해 {mean([r['totalDamage'] for r in rs]):>8.0f}")

out = []
P = out.append
P(f"# 측정 집계 {a.label} — 파일 {len(glob.glob(a.pattern))}개 · 판 {len(rows)}개")
modes = Counter(m.get('mode') for m in metas)
perms = Counter(tuple(m.get('perm') or (0, 0, 0)) for m in metas)
combos = Counter(m.get('combo') for m in metas)
P(f"설정: mode={dict(modes)} perm={dict(perms)} combo파일={len([c for c in combos if c])}")
P("")

# 1. 직업 / 난이도 / 스테이지
P("## 0. 전체")
P(line('전체', rows))
P("")
P("### 0-1. 직업 × 난이도")
for h in HEROES:
    for d in DIFFS:
        rs = [r for r in rows if r['hero'] == h and r['diff'] == d]
        if rs:
            P(line(f"{HERO_KO[h]} · {DIFF_KO[d]}", rs))
P("")
P("### 0-2. 직업 × 스테이지")
for h in HEROES:
    for s in STAGES:
        rs = [r for r in rows if r['hero'] == h and r['stage'] == s]
        if rs:
            P(line(f"{HERO_KO[h]} · {STAGE_KO[s]}", rs))
P("")
P("### 0-3. 직업 합계 · 난이도 합계 · 스테이지 합계")
for h in HEROES:
    P(line(HERO_KO[h], [r for r in rows if r['hero'] == h]))
for d in DIFFS:
    P(line(DIFF_KO[d], [r for r in rows if r['diff'] == d]))
for s in STAGES:
    P(line(STAGE_KO[s], [r for r in rows if r['stage'] == s]))
P("")

# 2. 보스
P("## 1. 보스 처치")
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if not rs:
        continue
    parts = []
    for idx, nm in [('0', '1보스'), ('1', '2보스'), ('2', '최종보스')]:
        k = sum(1 for r in rs if idx in r.get('bossKills', {}))
        ts = [r['bossTimes'][idx] for r in rs if idx in r.get('bossTimes', {})]
        parts.append(f"{nm} {pct(k, len(rs)):5.1f}% ({mean(ts)}s)")
    P(f"{HERO_KO[h]:<8} " + " · ".join(parts))
final = [r for r in rows if r['end'] == 'victory']
P(f"승리 판 평균 최종보스 처치 시간 {mean([r['bossTimes'].get('2') for r in final])}s · 판 전체 소요 {mean([r['time'] for r in final])}s")
P("")

# 3. 초월
P("## 2. 초월 획득")
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if not rs:
        continue
    first = [r['evoLog'][0]['t'] for r in rs if r.get('evoLog')]
    three = sum(1 for r in rs if r['evoCount'] >= 3)
    P(f"{HERO_KO[h]:<8} 첫 초월 {mean(first)}s (n={len(first)}) · 3무기 초월 {pct(three, len(rs)):5.1f}% · 평균 초월 {mean([r['evoCount'] for r in rs])}/3")
P("")

# 4. 무기별
P("## 3. 무기별 (장착 판 기준)")
P(f"{'무기':<18}{'직업':<8}{'장착':>5}{'초월':>6}{'초월률':>7}{'초월시각':>9}{'피해비중':>9}{'처치비중':>9}{'제안':>6}{'선택':>6}{'선택률':>7}")
weapon_rows = {}
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if not rs:
        continue
    owned = defaultdict(int)
    evo = defaultdict(int)
    evo_t = defaultdict(list)
    dmg = defaultdict(float)
    kills = defaultdict(int)
    offered = defaultdict(int)
    picked = defaultdict(int)
    total_dmg = 0.0
    total_kills = 0
    for r in rs:
        total_dmg += r['totalDamage']
        total_kills += r['kills']
        for w in r['weapons']:
            owned[w['id']] += 1
            if w['evo']:
                evo[w['id']] += 1
        for e in r.get('evoLog', []):
            evo_t[e['id']].append(e['t'])
        for k, v in r.get('dmgBy', {}).items():
            dmg[k] += v['dmg']
            kills[k] += v['kills']
        for k, v in (r.get('offered') or {}).items():
            offered[k] += v
        for p_ in r.get('picked') or []:
            if p_['kind'] in ('weaponNew', 'weaponUp'):
                picked[p_['id']] += 1
    for wid in owned:
        weapon_rows[wid] = dict(hero=h, owned=owned[wid], evo=evo[wid], evo_rate=pct(evo[wid], owned[wid]),
                                evo_t=mean(evo_t[wid]), dmg_share=pct(dmg[wid], total_dmg), kills_share=pct(kills[wid], total_kills),
                                offered=offered[wid], picked=picked[wid], pick_rate=pct(picked[wid], offered[wid]),
                                dmg=round(dmg[wid]))
        P(f"{wid:<18}{HERO_KO[h]:<8}{owned[wid]:>5}{evo[wid]:>6}{pct(evo[wid],owned[wid]):>6.0f}%{str(mean(evo_t[wid])):>9}"
          f"{pct(dmg[wid],total_dmg):>8.1f}%{pct(kills[wid],total_kills):>8.1f}%{offered[wid]:>6}{picked[wid]:>6}{pct(picked[wid],offered[wid]):>6.0f}%")
P("")

# 5. 시작 무기 의존도
P("## 4. 시작 무기 의존도 (직업 합계 피해에서 시작 무기 비중)")
START = {'amazon': 'multiShot', 'sorceress': 'frozenOrb', 'barbarian': 'whirlwind'}
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if not rs:
        continue
    sw = START[h]
    tot = sum(r['totalDamage'] for r in rs) or 1
    sd = sum(r.get('dmgBy', {}).get(sw, {}).get('dmg', 0) for r in rs)
    others = defaultdict(float)
    for r in rs:
        for k, v in r.get('dmgBy', {}).items():
            if k != sw:
                others[k] += v['dmg']
    top = sorted(others.items(), key=lambda x: -x[1])[:3]
    P(f"{HERO_KO[h]:<8} 시작 {sw:<15} {pct(sd,tot):5.1f}% · 그 외 " + " · ".join(f"{k} {pct(v,tot):.1f}%" for k, v in top))
P("")

# 6. 사망 원인
P("## 5. 사망 원인")
dead = [r for r in rows if r['end'] == 'dead']
P(f"사망 {len(dead)}/{len(rows)} = {pct(len(dead),len(rows))}% · 평균 생존 {mean([r['time'] for r in dead])}s")
for h in HEROES:
    rs = [r for r in dead if r['hero'] == h]
    if not rs:
        continue
    c = Counter()
    for r in rs:
        lh = r.get('lastHurt') or {}
        key = str(lh.get('kind', '?')) + (':' + str(lh['id']) if lh.get('id') else '')
        c[key] += 1
    P(f"{HERO_KO[h]:<8} " + " · ".join(f"{k} {v}" for k, v in c.most_common(6)))
P("")
hb = Counter()
for r in rows:
    for k, v in r.get('hurtBy', {}).items():
        hb[k] += v
P("피격 원인 합계: " + " · ".join(f"{k} {v}" for k, v in hb.most_common(10)))
P(f"판당 피격 {mean([r['hurtEvents'] for r in rows])}회 · 첫 피격 {mean([r.get('firstHurtAt') for r in rows])}s · 최저체력 {mean([r['minHp'] for r in rows])}")
P("")

# 7. 구간 화력
P("## 6. 구간별 화력 (누적 피해 스냅샷 차분 DPS)")
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if not rs:
        continue
    series = []
    prev = 0
    prevt = 0
    for t in [30, 60, 90, 120, 150, 180]:
        vals = []
        for r in rs:
            sn = {s['t']: s['dmg'] for s in r.get('snaps', [])}
            if t in sn:
                vals.append(sn[t])
        series.append((t, mean(vals)))
    deltas = []
    for i, (t, v) in enumerate(series):
        if v is None:
            deltas.append((t, None))
            continue
        pv = series[i - 1][1] if i > 0 else 0
        pt = series[i - 1][0] if i > 0 else 0
        deltas.append((t, round((v - (pv or 0)) / (t - pt), 0)))
    P(f"{HERO_KO[h]:<8} " + " · ".join(f"{t}s {int(d) if d is not None else '-'}" for t, d in deltas))
P("")

# 8. 경험치/레벨
P("## 7. 성장")
for h in HEROES:
    rs = [r for r in rows if r['hero'] == h]
    if rs:
        P(f"{HERO_KO[h]:<8} 평균 Lv {mean([r['level'] for r in rs])} · 최종판 Lv {mean([r['level'] for r in rs if r['end']=='victory'])} · "
          f"XP {mean([r['xpTotal'] for r in rs]):.0f} · 처치 {mean([r['kills'] for r in rs]):.0f} · 카드 {mean([r['levelPicks'] for r in rs]):.1f}픽")
P("")

# 9. 조합
combos_rows = [r for r in rows if r.get('combo')]
if combos_rows:
    P("## 8. 조합별")
    byc = defaultdict(list)
    for r in combos_rows:
        byc[r['combo']].append(r)
    for combo, rs in sorted(byc.items()):
        P(line(combo, rs, pad=46))
    P("")

summary = dict(total=len(rows), wins=wins(rows), win_rate=pct(wins(rows), len(rows)),
               by_hero={h: dict(n=len([r for r in rows if r['hero'] == h]), win=pct(wins([r for r in rows if r['hero'] == h]), len([r for r in rows if r['hero'] == h])),
                                 time=mean([r['time'] for r in rows if r['hero'] == h])) for h in HEROES},
               by_diff={d: dict(n=len([r for r in rows if r['diff'] == d]), win=pct(wins([r for r in rows if r['diff'] == d]), len([r for r in rows if r['diff'] == d]))) for d in DIFFS},
               by_stage={s: dict(n=len([r for r in rows if r['stage'] == s]), win=pct(wins([r for r in rows if r['stage'] == s]), len([r for r in rows if r['stage'] == s]))) for s in STAGES},
               weapons=weapon_rows,
               combos={c: dict(n=len(rs), win=pct(wins(rs), len(rs)), time=mean([r['time'] for r in rs])) for c, rs in byc.items()} if combos_rows else {})

text = "\n".join(out)
print(text)
if a.json:
    json.dump(summary, open(a.json, 'w'), ensure_ascii=False, indent=1)
    print(f"\n[saved {a.json}]")
