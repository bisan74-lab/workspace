#!/usr/bin/env bash
# 무거운 명령(빌드, 전체 테스트, 브라우저 시험)을 메모리가 모자라지 않게 돌린다.
#   scripts/heavy.sh npm run build
# ① 한 번에 하나: 같은 잠금을 쓰는 다른 무거운 명령이 끝날 때까지 기다린다.
# ② 메모리가 남을 때만: 쓸 수 있는 메모리가 HEAVY_NEED_MB보다 적으면 기다린다.
# ③ 상한: HEAVY_MAX_MB를 넘으면 이 명령만 죽는다. 컴퓨터 전체의 메모리가 모자랄 때도 이 명령이 먼저 죽는다.
# 종료 코드: 명령의 것 그대로. 기다리다 그만두면 75(시험의 실패가 아니다).
set -uo pipefail
need=${HEAVY_NEED_MB:-2500}; max=${HEAVY_MAX_MB:-2000}; wait_s=${HEAVY_WAIT_S:-1800}
[ $# -gt 0 ] || { echo "쓰는 법: scripts/heavy.sh 명령 [인자…]" >&2; exit 64; }
if [ "${HEAVY_INSIDE:-}" = 1 ]; then exec "$@"; fi # 안에서 또 부르면 스스로를 기다리지 않는다
lock="${XDG_RUNTIME_DIR:-/tmp}/heavy-$(id -u).lock"; end=$((SECONDS + wait_s))
exec 9>"$lock"
flock -w "$wait_s" 9 || { echo "heavy: 앞의 무거운 명령이 ${wait_s}초 안에 끝나지 않아 돌리지 않았습니다" >&2; exit 75; }
while free=$(awk '/^MemAvailable/{print int($2/1024)}' /proc/meminfo); [ "$free" -lt "$need" ]; do
  [ $SECONDS -lt $end ] || { echo "heavy: 남은 메모리 ${free}MB < ${need}MB. 돌리지 않았습니다" >&2; exit 75; }
  sleep 10
done
export HEAVY_INSIDE=1
if command -v systemd-run >/dev/null && systemctl --user show-environment >/dev/null 2>&1; then
  systemd-run --user --scope --quiet --collect -p MemoryMax="${max}M" -p MemorySwapMax=512M -p OOMPolicy=continue \
    bash -c 'echo 800 >/proc/self/oom_score_adj; nice -n 10 "$@" 9>&-; code=$?
      peak=$(cat "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.peak" 2>/dev/null)
      kills=$(awk "/^oom_kill /{print \$2}" "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.events" 2>/dev/null)
      echo "heavy: 종료 $code, 최대 메모리 $((${peak:-0} / 1048576))MB, 상한에 걸려 죽은 프로세스 ${kills:-0}개" >&2
      exit $code' heavy "$@"
else
  nice -n 10 "$@" 9>&-
fi
