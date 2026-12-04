#!/usr/bin/env bash
# 부하 머신(EC2, Ubuntu 24.04 ARM)을 준비한다. 측정하는 사람이 부하 머신에서 sudo로 실행한다.
#   sudo ./setup.sh <노드 사설 IP>
# 무엇을 왜 하는지는 14_Infra_spec.md "부하 머신 준비"와 deploy/loadgen/README.md에 있다.
# 비밀값은 받지 않는다. DB 비밀번호는 실행한 뒤 셸에서 read -rsp로 넣는다(README).
set -euo pipefail

# k6 버전은 13_LoadTest_spec.md가 2.3.0에 고정했다(2.4.0에서는 SSE 확장이 동작하지 않는다).
K6_VERSION="2.3.0"
K6_SHA256="5ca3433e8201da72a284aaa241a1bb5fb47f4abb4e384d39410ddd8062f49b90" # k6-v2.3.0-linux-arm64.tar.gz
PG_CLIENT="postgresql-client-17"
TRAEFIK_NODE_PORT="30080"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "sudo로 실행한다" >&2
  exit 1
fi
if [[ "$(uname -m)" != "aarch64" ]]; then
  echo "ARM(aarch64) 머신에서 실행한다. k6 파일과 체크섬이 arm64용이다" >&2
  exit 1
fi
NODE_IP="${1:-}"
if [[ ! "${NODE_IP}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "사용법: sudo $0 <노드 사설 IP>  (EC2 콘솔의 노드 인스턴스 → 프라이빗 IPv4 주소)" >&2
  exit 1
fi
# 파일을 쓸 사용자. sudo로 부른 사람이다.
RUN_USER="${SUDO_USER:-ubuntu}"
RUN_HOME="$(getent passwd "${RUN_USER}" | cut -d: -f6)"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 1. 시계: 노드와 같은 Amazon Time Sync에 맞춘다(13_LoadTest_spec.md "시계 (N3)").
"${SCRIPT_DIR}/../node/setup-chrony.sh"

# 2. PostgreSQL 17 클라이언트. Ubuntu 24.04 기본 저장소는 16이라 PostgreSQL 공식 저장소(PGDG)를 더한다.
apt-get install -y postgresql-common ca-certificates curl
/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
apt-get install -y "${PG_CLIENT}"

# 3. k6. GitHub 릴리스의 바이너리를 받아 체크섬을 확인한 뒤 설치한다.
if ! k6 version 2> /dev/null | grep -q "v${K6_VERSION}"; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp}"' EXIT
  tarball="k6-v${K6_VERSION}-linux-arm64.tar.gz"
  curl -fsSL -o "${tmp}/${tarball}" "https://github.com/grafana/k6/releases/download/v${K6_VERSION}/${tarball}"
  echo "${K6_SHA256}  ${tmp}/${tarball}" | sha256sum -c -
  tar -xzf "${tmp}/${tarball}" -C "${tmp}"
  install -m 755 "${tmp}/k6-v${K6_VERSION}-linux-arm64/k6" /usr/local/bin/k6
fi

# 4. k6 문서의 OS 설정. 가상 사용자 수천 명이 연결을 동시에 연다.
#    열린 파일 수: 연결 하나가 파일 하나다. 포트 범위와 TIME_WAIT 재사용: 나가는 연결에 쓸 포트가 모자라지 않게 한다.
cat > /etc/sysctl.d/90-k6.conf << 'CONF'
net.ipv4.ip_local_port_range = 1024 65535
net.ipv4.tcp_tw_reuse = 1
CONF
sysctl --system > /dev/null
cat > /etc/security/limits.d/90-k6.conf << 'CONF'
*    soft nofile 250000
*    hard nofile 250000
root soft nofile 250000
root hard nofile 250000
CONF

# 5. 앱으로 가는 길: Ingress가 odostudio.site만 받으므로 이 이름을 노드 사설 IP로 보낸다.
#    공개 경로로 확인할 때는 이 줄을 지운다(README).
sed -i '/[[:space:]]odostudio\.site$/d' /etc/hosts
echo "${NODE_IP} odostudio.site" >> /etc/hosts

# 6. 결과 파일 폴더. accounts.csv(갱신 토큰 원문)가 생기므로 이 사용자만 읽는다.
data_dir="${RUN_HOME}/loadtest-data"
install -d -m 700 -o "${RUN_USER}" -g "${RUN_USER}" "${data_dir}" "${data_dir}/out"

echo
echo "== 확인 =="
chronyc tracking | grep -E "Reference ID|System time"
k6 version
psql --version
sysctl net.ipv4.ip_local_port_range net.ipv4.tcp_tw_reuse
grep odostudio.site /etc/hosts
echo "결과 폴더: ${data_dir} (권한 700, ${RUN_USER})"
echo "앱 주소: BASE_URL=http://odostudio.site:${TRAEFIK_NODE_PORT}"
echo "열린 파일 수는 새 셸에서 ulimit -n 으로 확인한다(README)"
