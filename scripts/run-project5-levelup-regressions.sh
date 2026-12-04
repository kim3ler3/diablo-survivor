#!/bin/bash
# DARK SURVIVORS — PROJECT 5 PHASE C · 회귀 21스위트 실행기
# PROJECT 4 PHASE H 실행기와 같은 21스위트·같은 순서. 다른 점:
#   · 로그를 PROJECT 5 PHASE C(레벨업 UX) 폴더에 남긴다(PHASE A·PROJECT 4 로그 보존)
#   · 스위트별 소요 시간을 기록한다(테스트 프로세스 종료 문제 확인용)
#   · 스위트 타임아웃 300초(PROJECT 4에서 280초를 넘긴 project2-phase-h 대응)
# 사용: bash scripts/run-project5-levelup-regressions.sh <그룹번호|all>
set -u
ROOT=/workspace/drafts/diablo-survivor
DBG=$ROOT/dist-debug
PROD=$ROOT/dist
OUTBASE=/workspace/reports/diablo-survivor-project5-levelup
LOG=$OUTBASE/logs
PHASEI=/workspace/tmp/ds-phase-k-phasei-debug
export PATH=/workspace/.tmp/node/node-v20.18.1-linux-x64/bin:$PATH
mkdir -p "$LOG"

run() {
  local name=$1
  shift
  local t0 t1 code tail1
  echo "== $name"
  t0=$(date +%s)
  ( cd "$ROOT" && timeout 300 "$@" ) >"$LOG/$name.log" 2>&1
  code=$?
  t1=$(date +%s)
  tail1=$(tail -n 1 "$LOG/$name.log")
  echo "   exit $code · $((t1 - t0))s · $tail1"
}

group() {
  case "$1" in
  1)
    run verify-project2-phase-b node scripts/verify-project2-phase-b.mjs
    run verify-project2-phase-c node scripts/verify-project2-phase-c.mjs
    run verify-project2-phase-d node scripts/verify-project2-phase-d.mjs
    ;;
  2)
    DS_ROOT=$DBG DS_DIST=$DBG run verify-project2-phase-f node scripts/verify-project2-phase-f.mjs
    DS_ROOT=$DBG run verify-project2-phase-g node scripts/verify-project2-phase-g.mjs
    DS_ROOT=$DBG run verify-project2-phase-h node scripts/verify-project2-phase-h.mjs
    ;;
  3)
    DS_ROOT=$PROD DS_DIST=$PROD run verify-project2-phase-f-prod node scripts/verify-project2-phase-f-prod.mjs
    DS_ROOT=$PROD DS_DIST=$PROD run verify-project2-phase-g-prod node scripts/verify-project2-phase-g-prod.mjs
    DS_ROOT=$PROD DS_DIST=$PROD run verify-project2-phase-h-prod node scripts/verify-project2-phase-h-prod.mjs
    ;;
  4)
    DS_ROOT=$DBG run verify-v284-audit node scripts/verify-v284-audit.mjs
    run verify-v285-balance node scripts/verify-v285-balance.mjs
    DS_DIST=$DBG run verify-v286-visuals node scripts/verify-v286-visuals.mjs
    ;;
  5)
    DS_ROOT=$DBG run verify-project3-phase-c node scripts/verify-project3-phase-c.mjs
    DS_ROOT=$DBG run verify-project3-phase-d node scripts/verify-project3-phase-d.mjs
    DS_ROOT=$DBG DS_DIST=$DBG run verify-project3-phase-e node scripts/verify-project3-phase-e.mjs
    ;;
  6)
    DS_ROOT=$DBG DS_DIST=$DBG run verify-project3-phase-f node scripts/verify-project3-phase-f.mjs
    DS_ROOT=$DBG DS_DIST=$DBG run verify-project3-phase-g node scripts/verify-project3-phase-g.mjs
    DS_ROOT=$DBG DS_DIST=$DBG run verify-project3-phase-h node scripts/verify-project3-phase-h.mjs
    ;;
  7)
    DS_ROOT=$ROOT DS_DIST=$DBG run verify-project3-phase-i node scripts/verify-project3-phase-i.mjs
    DS_ROOT=$ROOT DS_DIST=$DBG DS_BASE_DIST=$PHASEI run verify-project3-phase-j node scripts/verify-project3-phase-j.mjs
    DS_ROOT=$ROOT DS_DIST=$DBG run verify-project3-phase-k node scripts/verify-project3-phase-k.mjs
    ;;
  all)
    for g in 1 2 3 4 5 6 7; do group $g; done
    ;;
  esac
}
group "${1:-all}"
