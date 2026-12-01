#!/usr/bin/env bash
# 노드 시계를 Amazon Time Sync에 맞춘다(03_Schedule_spec.md 인프라 1번). 서버와 agent 설치가 모두 부른다.
set -euo pipefail

apt-get update -y
apt-get install -y chrony
# systemd-timesyncd와 함께 돌면 서로 시계를 바꾼다.
systemctl disable --now systemd-timesyncd 2> /dev/null || true

cat > /etc/chrony/chrony.conf <<'CONF'
# Amazon Time Sync Service. VPC 안의 링크 로컬 주소라 인터넷을 거치지 않는다.
# minpoll 4 maxpoll 4: 16초마다 확인한다. iburst: 시작할 때 빠르게 여러 번 묻는다.
server 169.254.169.123 prefer iburst minpoll 4 maxpoll 4
# 시작 직후 차이가 1초를 넘으면 처음 3번까지는 한 번에 맞춘다(노드가 뜨자마자 맞추기).
makestep 1.0 3
driftfile /var/lib/chrony/chrony.drift
rtcsync
logdir /var/log/chrony
CONF

systemctl enable chrony
systemctl restart chrony
chronyc -a makestep
sleep 5
chronyc tracking
