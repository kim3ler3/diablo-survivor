#!/usr/bin/env python3
"""DARK SURVIVORS v2.6 — 자동 플레이 측정 결과 집계 (전/후 비교표 생성용)"""
import json, glob, sys, statistics
from collections import defaultdict, Counter

def load(pattern):
    rows = []
    metas = []
    seen = set()
    for f in sorted(glob.glob(pattern)):
        d = json.load(open(f))
        for r in d['results']:
            if not r or r.get('time') is None:
                continue
            key = (r['hero'], r['diff'], r['stage'], r['seed'])
            if key in seen:
                continue
            seen.add(key)
            rows.append(r)
        metas.append(d['meta'])
    return rows, metas

def pct(a, b):
    return round(100.0 * a / b, 1) if b else 0.0

def band(t):
    if t < 30: return '<30s'
    if t < 60: return '30-60s'
    if t < 90: return '60-90s'
    if t < 120: return '90-120s'
    if t < 180: return '120-180s'
    if t < 240: return '180-240s'
    return '240s+'

def summarize(rows, label):
    ok = [r for r in rows if r.get('end') in ('victory', 'dead', 'timeout')]
    n = len(ok)
    wins = sum(1 for r in ok if r['end'] == 'victory')
    times = [r['time'] for r in ok]
    print(f"\n### {label}  (n={n})")
    print(f"- 승리(최종 보스 처치): {wins}/{n} = {pct(wins,n)}%")
    print(f"- 생존 시간 평균 {statistics.mean(times):.1f}s · 중앙값 {statistics.median(times):.1f}s · 최소 {min(times):.1f}s · 최대 {max(times):.1f}s")
    print(f"- 평균 처치 {statistics.mean(r['kills'] for r in ok):.0f} · 평균 레벨 {statistics.mean(r['level'] for r in ok):.1f} · 평균 경험치 {statistics.mean(r['xpTotal'] for r in ok):.0f} · 평균 금화 {statistics.mean(r['gold'] for r in ok):.0f}")
    for idx, nm in [('0', '60초 보스'), ('1', '120초 보스'), ('2', '최종 보스')]:
        k = sum(1 for r in ok if idx in r['bossKills'])
        print(f"- {nm} 처치율: {pct(k,n)}%")
    bt = defaultdict(list)
    for r in ok:
        for k, v in r['bossTimes'].items():
            bt[k].append(v)
    for k in sorted(bt):
        print(f"- 보스{k} 처치 소요(스폰→처치) 평균 {statistics.mean(bt[k]):.1f}s · 중앙값 {statistics.median(bt[k]):.1f}s")
    evo = defaultdict(lambda: [0, 0])
    for r in ok:
        for w in r['weapons']:
            evo[w['id']][1] += 1
            if w['evo']: evo[w['id']][0] += 1
    print("- 초월 달성률: " + " · ".join(f"{k} {pct(v[0],v[1])}%" for k, v in sorted(evo.items(), key=lambda x: -x[1][0])))
    dmg = defaultdict(float)
    kills = defaultdict(int)
    for r in ok:
        for k, v in r['dmgBy'].items():
            dmg[k] += v['dmg']; kills[k] += v['kills']
    tot = sum(dmg.values()) or 1
    print("- 무기별 누적 피해 비중: " + " · ".join(f"{k} {100*dmg[k]/tot:.1f}%" for k in sorted(dmg, key=lambda x: -dmg[x])))
    hb = Counter()
    for r in ok:
        for k, v in r['hurtBy'].items(): hb[k] += v
    print("- 피격 원인: " + " · ".join(f"{k} {v}" for k, v in hb.most_common()))
    dc = Counter()
    for r in ok:
        if r['end'] == 'dead':
            lh = r.get('lastHurt') or {}
            key = lh.get('kind', '?')
            if lh.get('id'): key += ':' + str(lh['id'])
            dc[key] += 1
    print("- 사망 원인: " + " · ".join(f"{k} {v}" for k, v in dc.most_common(8)))
    bd = Counter(band(r['time']) for r in ok if r['end'] == 'dead')
    print("- 사망 시간대: " + " · ".join(f"{k} {v}" for k, v in sorted(bd.items(), key=lambda x: x[0])))
    print(f"- 평균 적과의 거리(봇 편향 지표) {statistics.mean(r['avgDist'] for r in ok if r.get('avgDist') is not None):.0f}px")
    print(f"- 평균 피격 횟수 {statistics.mean(r['hurtEvents'] for r in ok):.1f}회/판")

if __name__ == '__main__':
    pattern = sys.argv[1] if len(sys.argv) > 1 else '/workspace/reports/ds-v26/before-*.json'
    rows, metas = load(pattern)
    print(f"파일 {len(metas)}개 · 판 {len(rows)}개 · 설정 {metas[0] if metas else {}}")
    for diff in ['easy', 'normal', 'hard']:
        sub = [r for r in rows if r['diff'] == diff]
        if sub: summarize(sub, f"전체 · {diff}")
    for hero in ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer']:
        for diff in ['easy', 'normal', 'hard']:
            sub = [r for r in rows if r['hero'] == hero and r['diff'] == diff]
            if sub:
                wins = sum(1 for r in sub if r['end'] == 'victory')
                print(f"{hero:12} {diff:7} 승률 {pct(wins,len(sub)):5}%  평균생존 {statistics.mean(r['time'] for r in sub):5.1f}s  평균Lv {statistics.mean(r['level'] for r in sub):4.1f}  초월 {statistics.mean(r['evoCount'] for r in sub):.1f}/4")
    for stage in ['forest', 'hell', 'cow']:
        sub = [r for r in rows if r['stage'] == stage]
        if sub:
            wins = sum(1 for r in sub if r['end'] == 'victory')
            print(f"stage {stage:7} 승률 {pct(wins,len(sub)):5}%  평균생존 {statistics.mean(r['time'] for r in sub):5.1f}s")
