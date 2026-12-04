#!/bin/bash
# DARK SURVIVORS — PROJECT 4 PHASE H · 회귀 21스위트 실행기 (최종 소스 기준)
# 사용: bash scripts/run-project4-phase-h-regressions.sh <그룹번호|all>
#   그룹 1: project2-b/c/d (Node 전용)
#   그룹 2: project2-f/g/h (디버그 빌드)
#   그룹 3: prod f/g/h (운영 빌드)
#   그룹 4: v284-audit · v285-balance · v286-visuals
#   그룹 5: project3-c/d/e
#   그룹 6: project3-f/g/h
#   그룹 7: project3-i/j/k
#   참고: PHASE G 실행기는 그룹 7 경로가 실제 파일명(verify-project3-phase-*.mjs)이 아닌
#         verify-project3-i/j/k.mjs 를 가리켰다. PHASE H에서 실제 파일명으로 고쳤다.
set -u
ROOT=/workspace/drafts/diablo-survivor
DBG=$ROOT/dist-debug
PROD=$ROOT/dist
LOG=/workspace/reports/diablo-survivor-project4-phase-h/logs
PHASEI=/workspace/tmp/ds-phase-k-phasei-debug
export PATH=/workspace/.tmp/node/node-v20.18.1-linux-x64/bin:$PATH
mkdir -p "$LOG"

run() {
  local name=$1
  shift
  echo "== $name"
  ( cd "$ROOT" && timeout 280 "$@" ) >"$LOG/$name.log" 2>&1
  local code=$?
  local tail1
  tail1=$(tail -n 1 "$LOG/$name.log")
  echo "   exit $code · $tail1"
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
