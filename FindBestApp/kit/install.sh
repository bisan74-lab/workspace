#!/usr/bin/env bash
# 자율주행 루틴 묶음을 다른 프로젝트에 설치한다.
#
#   kit/install.sh <대상 폴더> [접두어]
#
# 대상 폴더에 .claude/agents/<접두어>-{planner,analyst,developer,verifier,fixer}.md,
# CLAUDE.md, docs/backlog.md, docs/facts.md 를 만든다.
# 이미 있는 파일은 덮어쓰지 않고 건너뛴다.
set -euo pipefail

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "사용법: $0 <대상 폴더> [접두어]" >&2
  exit 2
fi

target=$1
prefix=${2:-loop}

if ! [[ $prefix =~ ^[a-z][a-z0-9-]*$ ]]; then
  echo "접두어는 영문 소문자로 시작하고 소문자·숫자·붙임표만 쓸 수 있다: $prefix" >&2
  exit 2
fi
if [ ! -d "$target" ]; then
  echo "대상 폴더가 없다: $target" >&2
  exit 2
fi

kit=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
made=0
skipped=0

put() {
  local src=$1 dst=$2
  if [ -e "$dst" ]; then
    echo "건너뜀(이미 있음): $dst"
    skipped=$((skipped + 1))
    return
  fi
  mkdir -p "$(dirname "$dst")"
  sed "s/__PREFIX__/$prefix/g" "$src" > "$dst"
  echo "만듦: $dst"
  made=$((made + 1))
}

for role in planner analyst developer verifier fixer; do
  put "$kit/agents/$role.md" "$target/.claude/agents/$prefix-$role.md"
done
put "$kit/templates/CLAUDE.md" "$target/CLAUDE.md"
put "$kit/templates/docs/backlog.md" "$target/docs/backlog.md"
put "$kit/templates/docs/facts.md" "$target/docs/facts.md"

echo
echo "만든 파일 $made개, 건너뛴 파일 $skipped개."
echo "다음: $target/CLAUDE.md 의 <...> 자리를 채우고, docs/backlog.md 에 첫 항목을 적은 뒤"
echo "kit/README.md 의 '루프 시작' 문구로 시작한다."
