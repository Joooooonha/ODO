#!/usr/bin/env bash
# 측정할 때 노드를 추가한다(14_Infra_spec.md "노드 확장"). 같은 VPC의 새 EC2에서 sudo로 실행한다.
#   K3S_URL     서버 노드의 VPC 사설 주소. 예: https://172.31.x.x:6443
#   K3S_TOKEN   서버 노드의 /var/lib/rancher/k3s/server/node-token 내용
#   K3S_VERSION 서버 노드의 k3s --version 값. 예: v1.34.2+k3s1
# 보안 그룹은 노드 사이에 6443/tcp, 8472/udp(flannel), 10250/tcp를 허용해야 한다.
# 측정이 끝나면 서버 노드에서 kubectl drain, kubectl delete node 뒤 EC2를 종료한다.
set -euo pipefail

: "${K3S_URL:?K3S_URL이 필요하다}"
: "${K3S_TOKEN:?K3S_TOKEN이 필요하다}"
: "${K3S_VERSION:?K3S_VERSION이 필요하다}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "sudo로 실행한다" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"${SCRIPT_DIR}/setup-chrony.sh"

curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${K3S_VERSION}" K3S_URL="${K3S_URL}" K3S_TOKEN="${K3S_TOKEN}" sh -s - agent
