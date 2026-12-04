#!/usr/bin/env bash
# 서버 노드(EC2, Ubuntu 24.04 ARM)를 준비한다. 운영자가 EC2에서 sudo로 실행한다.
#   1단계: sudo ./install-server.sh prepare   → chrony, 스왑 1GB, Tailscale 설치
#   (운영자가 sudo tailscale up 으로 Tailscale에 로그인)
#   2단계: sudo ./install-server.sh k3s       → k3s 설치
# 무엇을 왜 하는지는 14_Infra_spec.md와 deploy/README.md에 있다.
set -euo pipefail

K3S_CHANNEL="${K3S_CHANNEL:-stable}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

require_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "sudo로 실행한다" >&2
    exit 1
  fi
}

prepare() {
  "${SCRIPT_DIR}/setup-chrony.sh"
  "${SCRIPT_DIR}/setup-swap.sh"
  if ! command -v tailscale > /dev/null; then
    curl -fsSL https://tailscale.com/install.sh | sh
  fi
  echo "다음: sudo tailscale up --ssh=false 로 Tailscale에 로그인한 뒤 sudo $0 k3s"
}

# 설치 스크립트는 k3s 서비스를 띄우자마자 끝나서, API 서버가 아직 준비되지 않았을 수 있다.
# 그때 상태 확인이 실패해 set -e로 스크립트가 멈추지 않도록 준비될 때까지 다시 시도한다.
wait_secrets_encryption() {
  local out=""
  for _ in $(seq 1 24); do
    if out="$(k3s secrets-encrypt status 2>&1)"; then
      echo "${out}"
      return 0
    fi
    sleep 5
  done
  echo "${out}" >&2
  echo "120초 안에 k3s가 준비되지 않았다. 잠시 뒤 sudo k3s secrets-encrypt status 로 다시 확인한다" >&2
  exit 1
}

install_k3s() {
  local ts_ip
  if ! ts_ip="$(tailscale ip -4 2> /dev/null)"; then
    echo "Tailscale에 먼저 로그인한다: sudo tailscale up" >&2
    exit 1
  fi
  # --secrets-encryption: etcd에 저장되는 Secret을 암호화한다(03 인프라 3번).
  # --tls-san: GitHub Actions가 Tailscale 주소로 API 서버에 닿을 때 인증서가 맞게 한다.
  # --disable servicelb: 노드의 80, 443 포트를 열지 않는다. 요청은 Cloudflare Tunnel로만 들어온다.
  # --write-kubeconfig-mode 600: 관리자 kubeconfig는 root만 읽는다(03 인프라 4번).
  # --kubelet-arg system-reserved, eviction-hard: k3s 서버와 containerd(약 800MiB)는 파드 요청량에 잡히지 않는다.
  #   그 일부를 예약하고, 남은 메모리가 200Mi 밑이면 kubelet이 파드를 먼저 내려 노드 전체가 멈추지 않게 한다
  #   (2026-12-02 장애, 14_Infra_spec.md "노드 메모리 실측과 앱 자원값").
  #   eviction-hard는 기본값을 통째로 바꾸므로 디스크 기준(기본 5%)도 함께 적는다(PR #40 리뷰).
  curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL="${K3S_CHANNEL}" sh -s - server \
    --secrets-encryption \
    --tls-san "${ts_ip}" \
    --disable servicelb \
    --write-kubeconfig-mode 600 \
    --kubelet-arg "system-reserved=memory=300Mi" \
    --kubelet-arg "eviction-hard=memory.available<200Mi,nodefs.available<5%,imagefs.available<5%"
  wait_secrets_encryption
  echo "k3s $(k3s --version | head -1) 설치 완료. 노드를 추가할 때 이 버전을 K3S_VERSION으로 쓴다."
}

require_root
case "${1:-}" in
  prepare) prepare ;;
  k3s) install_k3s ;;
  *)
    echo "사용법: sudo $0 prepare|k3s" >&2
    exit 1
    ;;
esac
