#!/usr/bin/env bash
# 노드에 스왑 파일 1GB를 만들어 켜고 재부팅해도 켜지게 한다. install-server.sh prepare가 부르고,
# 이미 설치된 노드는 운영자가 sudo로 직접 실행한다(앱 재시작 없음).
# 왜 하는지는 14_Infra_spec.md "노드 메모리 실측과 앱 자원값"의 스왑 항목에 있다.
# 이미 켜져 있으면 아무것도 바꾸지 않으므로 다시 돌려도 된다.
set -euo pipefail

SWAP_FILE="${SWAP_FILE:-/swapfile}"
SWAP_MB=1024
# 스왑을 만든 뒤에도 디스크에 2GB가 남아야 한다. kubelet은 디스크 여유가 5%(약 1GB) 밑이면 파드를 내린다.
MIN_AVAIL_MB="${MIN_AVAIL_MB:-$((SWAP_MB + 2048))}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "sudo로 실행한다" >&2
  exit 1
fi

is_active() {
  swapon --show=NAME --noheadings | grep -qxF "${SWAP_FILE}"
}

if is_active; then
  echo "스왑이 이미 켜져 있다: ${SWAP_FILE}"
elif [[ -e "${SWAP_FILE}" ]]; then
  # 파일은 있는데 꺼져 있다(fstab에 없던 경우 등). 스왑 파일이 아니면 swapon이 실패해 멈춘다.
  chmod 600 "${SWAP_FILE}"
  swapon "${SWAP_FILE}"
  echo "있던 스왑 파일을 켰다: ${SWAP_FILE}"
else
  avail_mb="$(df --output=avail -BM "$(dirname "${SWAP_FILE}")" | tail -n 1 | tr -dc '0-9')"
  if [[ "${avail_mb}" -lt "${MIN_AVAIL_MB}" ]]; then
    echo "디스크 여유가 ${avail_mb}MB라 만들지 않는다(필요 ${MIN_AVAIL_MB}MB 이상). 이미지와 로그를 먼저 정리한다" >&2
    exit 1
  fi
  fallocate -l "${SWAP_MB}M" "${SWAP_FILE}"
  chmod 600 "${SWAP_FILE}"
  mkswap "${SWAP_FILE}" > /dev/null
  swapon "${SWAP_FILE}"
  echo "스왑 ${SWAP_MB}MB를 만들어 켰다: ${SWAP_FILE}"
fi

# 재부팅해도 켜지게 fstab에 한 줄만 둔다.
if ! awk -v f="${SWAP_FILE}" '$1 == f && $3 == "swap" { found = 1 } END { exit !found }' /etc/fstab; then
  echo "${SWAP_FILE} none swap sw 0 0" >> /etc/fstab
  echo "/etc/fstab에 등록했다"
fi

swapon --show
free -m
