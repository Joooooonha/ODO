# 운영 배포

구성과 근거는 `InternalDocs/Spec/14_Infra_spec.md`에 있다. 이 문서는 파일이 어디에 쓰이는지와 운영자가 한 번 해 둘 설정을 적는다.

## 파일

| 경로 | 쓰는 곳 |
|---|---|
| `backend/Dockerfile` | 앱 서버 이미지 `ghcr.io/joooooonha/odo-api` |
| `frontend/Dockerfile`, `frontend/nginx.conf` | 화면 이미지 `ghcr.io/joooooonha/odo-web` |
| `deploy/node/` | EC2 노드 준비. 운영자가 EC2에서 실행한다 |
| `deploy/loadgen/` | 측정할 때만 켜는 부하 머신 준비(`deploy/loadgen/README.md`) |
| `deploy/k8s/cluster/` | 네임스페이스, Traefik 설정, CI 배포 계정. 운영자가 처음 한 번(그리고 바뀔 때) 적용한다 |
| `deploy/k8s/app/` | 앱, 화면, Ingress, cloudflared. CI가 `main` 머지마다 적용한다 |
| `deploy/k8s/secrets.example.md` | 운영자가 직접 만드는 Secret |
| `.github/workflows/ci.yml` | PR과 `main`의 빌드와 테스트. 브랜치 보호의 필수 검사 |
| `.github/workflows/deploy.yml` | `main` 머지 시 배포, 수동 실행으로 되돌리기 |

## 운영자가 한 번 해 둘 설정

### 클러스터

```bash
sudo ./deploy/node/install-server.sh prepare
sudo tailscale up --ssh=false
sudo ./deploy/node/install-server.sh k3s
sudo kubectl apply -k deploy/k8s/cluster
```

그다음 `secrets.example.md`대로 Secret 두 개를 만든다.

### GitHub Actions가 클러스터에 닿게 하기

1. Tailscale 관리 화면의 Access controls에서 `tag:ci`가 서버 노드의 6443 포트에만 닿게 한다. 기존 정책은 그대로 두고 아래를 더한다. 정책에 모두를 허용하는 규칙(`"src": ["*"]`, `"dst": ["*"]`)이 있으면 `tag:ci`도 모든 곳에 닿으므로, 그 규칙은 소유자나 `autogroup:member`로 좁힌다.

```jsonc
"grants": [
  // 기존 규칙들 …
  { "src": ["tag:ci"], "dst": ["host:odo-node-1"], "ip": ["tcp:6443"] },
],
"tagOwners": {
  "tag:ci": ["autogroup:admin"],
},
"hosts": {
  "odo-node-1": "<서버 노드의 Tailscale 주소>",
},
```

2. Tailscale에서 OAuth 클라이언트를 만든다. 관리 화면 Settings → Trust credentials(예전 이름 OAuth clients)에서 범위는 Auth Keys 쓰기, 태그는 `tag:ci`로 한다. GitHub 저장소 비밀값 `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`에 넣는다.
3. 서버 노드에서 배포 계정의 kubeconfig를 만들어 GitHub 저장소 비밀값 `KUBE_CONFIG`에 넣는다. 주소는 서버 노드의 Tailscale 주소다. 출력에 토큰이 있으니 화면을 캡처하지 않고, 붙여 넣은 뒤 `unset TOKEN CA; clear`로 지운다.

```bash
TOKEN=$(sudo kubectl -n odo get secret deployer-token -o jsonpath='{.data.token}' | base64 -d)
CA=$(sudo kubectl -n odo get secret deployer-token -o jsonpath='{.data.ca\.crt}')
cat <<EOF
apiVersion: v1
kind: Config
clusters:
  - name: odo
    cluster:
      server: https://$(tailscale ip -4):6443
      certificate-authority-data: ${CA}
users:
  - name: deployer
    user:
      token: ${TOKEN}
contexts:
  - name: odo
    context: {cluster: odo, user: deployer, namespace: odo}
current-context: odo
EOF
```

이 계정은 `odo` 네임스페이스의 배포 리소스만 바꾸고 Secret은 읽지 못한다.

### GitHub

- 배포 작업이 쓰는 환경 `production`은 배포 워크플로가 처음 실행될 때 GitHub가 자동으로 만든다. 따로 만들 필요는 없다.
- 첫 배포 뒤 GHCR 패키지 `odo-api`, `odo-web`의 공개 범위를 Public으로 바꾼다. 처음 올린 패키지는 비공개라 클러스터가 받지 못한다. 이미지에는 비밀값이 없다. 이미 올라간 이미지로 다시 배포하려면 실패한 실행에서 Re-run failed jobs를 누른다.
- `main` 브랜치 보호: Settings → Rules → Rulesets에서 기본 브랜치에 ruleset을 만든다. 삭제 금지, 강제 푸시 금지, PR 필수(혼자 작업하므로 승인 수 0), 필수 검사 `backend`, `frontend`.
  - 검사 목록에는 `test / backend`, `test / frontend`도 보인다. 이것은 `main` 머지 뒤 배포 워크플로가 부른 검사라서 PR에서는 돌지 않는다. 이것을 고르면 PR이 끝나지 않는 검사를 기다려 머지할 수 없다.

### Cloudflare

- Zero Trust → Networks → Tunnels에서 터널을 만들고 토큰을 Secret `cloudflared-token`에 넣는다.
- 터널의 공개 주소: `odostudio.site` → `http://traefik.kube-system.svc.cluster.local:80`.

## 되돌리기

GitHub Actions의 `deploy` 워크플로를 수동 실행하고, 되돌릴 커밋 SHA 앞 7자를 넣는다. 그 커밋의 이미지와 `deploy/k8s/app` 매니페스트를 함께 쓴다. 그 커밋의 이미지가 GHCR에 있어야 한다. DB 마이그레이션은 되돌리지 않는다.

배포가 실패하면(롤아웃이 5분 안에 끝나지 않거나 헬스 체크 실패) 워크플로가 이번 실행이 바꾼 Deployment를 배포 전 리비전으로 자동으로 되돌린다. 그래서 멈춰 있던 새 파드가 나중에 자리가 나서 몰래 운영에 나가는 일이 없다. ConfigMap 변경은 되돌리지 않는다.

앱은 Recreate로 배포한다. 옛 파드를 내린 뒤 새 파드를 띄우므로 배포 때 API가 약 30~40초 멈춘다(화면과 터널은 그대로다). 노드 1대(2GB)에서 k3s가 약 1GB를 쓰고 남는 약 800MB에는 JVM이 하나만 들어가기 때문이다. HPA는 최소와 최대 1로 잠겨 있다. 이유와 실측은 `14_Infra_spec.md`의 "노드 메모리 실측과 앱 자원값"에 있다.

`deploy/k8s/cluster/`를 바꾼 PR이 머지되면 운영자가 노드에서 `sudo kubectl apply -k deploy/k8s/cluster`로 적용한다. CI는 `app/`만 적용한다.

## 노드의 kubelet 메모리 설정

k3s 서버와 containerd(약 800MiB)는 파드 요청량에 잡히지 않는다. 그래서 kubelet에 시스템 몫 일부를 예약하고, 남은 메모리가 200Mi 밑이면 파드를 먼저 내리게 한다. 새 노드는 `install-server.sh`가 넣는다. 이미 설치된 노드는 아래처럼 설정 파일에 넣고 k3s를 재시작한다. 재시작하는 동안 사이트가 1~2분 멈춘다.

```bash
sudo tee /etc/rancher/k3s/config.yaml > /dev/null <<'EOF'
kubelet-arg:
  - "system-reserved=memory=300Mi"
  - "eviction-hard=memory.available<200Mi,nodefs.available<5%,imagefs.available<5%"
EOF
sudo systemctl restart k3s
sudo kubectl describe node | grep -A6 Allocatable
```

Allocatable의 memory가 약 1,330Mi(1,834 − 300 − 200)이면 적용된 것이다. `eviction-hard`는 기본값(디스크 여유 5%)에 더해지지 않고 통째로 바뀌므로 디스크 기준을 함께 적는다. 빠뜨리면 디스크가 차도 kubelet이 파드를 내리지 않는다. 세 기준이 다 들어갔는지는 `sudo kubectl get --raw /api/v1/nodes/$(hostname)/proxy/configz | grep -o '"evictionHard":{[^}]*}'`로 본다. 예약을 k3s 실제 몫만큼 크게 잡으면 앱(요청량 640Mi)을 놓을 자리가 없어진다.

## 노드의 스왑

2GB 노드는 부하가 걸리면 남은 메모리가 바닥나, 커널이 실행 파일 같은 파일 페이지를 버리고 다시 읽기를 되풀이하다 응답하지 않게 된다(2026-12-04 장애). 스왑 1GB를 두면 잘 쓰지 않는 메모리(k3s 서버 등)를 디스크로 내려 그 여유를 번다. 컨테이너(앱)는 쿠버네티스 기본 동작대로 스왑을 쓰지 않으므로 앱의 메모리 상한과 축출 기준은 그대로다. 새 노드는 `install-server.sh prepare`가 만든다. 이미 설치된 노드는 아래처럼 실행한다. 앱은 다시 뜨지 않는다.

```bash
sudo ./deploy/node/setup-swap.sh
```

```bash
swapon --show; free -m; sudo findmnt --verify; sudo kubectl get nodes
```

`swapon --show`에 `/swapfile`(1G), `free -m`의 Swap total이 약 1023, `findmnt --verify`에 오류가 없고 노드가 `Ready`면 된다. 디스크 여유가 3GB보다 적으면 만들지 않고 멈춘다. 측정 중에는 `vmstat 5`의 `si`/`so`(스왑 읽기/쓰기)로 스왑을 얼마나 쓰는지 본다. 노드에서 `kubectl`을 반복해 부르는 감시는 메모리를 더 쓰므로 하지 않는다.

## 여러 서버의 정합성 확인

같은 노드에 앱 파드 2개를 잠시 띄우는 절차는 `14_Infra_spec.md`의 "정합성 확인 절차"에 있다. 그동안 `deploy` 워크플로를 Disable해 둔다. 힙을 낮추지 않고 2개를 띄우면 노드가 멈춘다.

## 노드가 응답하지 않을 때

증상: 사이트가 `530`, SSM 세션과 Run Command가 전달되지 않음, EC2 인스턴스 상태 검사 실패. 원인은 대개 노드 메모리 부족이다(2026-12-02 장애). 재부팅해도 k3s가 같은 상태를 되살려 다시 멈출 수 있다.

1. 콘솔의 인스턴스 진단 → 시스템 로그에서 `Out of memory` 줄을 찾는다. 이 로그는 실시간이 아니다.
2. k3s 없이 부팅한다. 인스턴스를 중지하고 작업 → 인스턴스 설정 → 사용자 데이터 편집에 아래를 넣고 시작한다. `systemctl mask`는 k3s 설치가 같은 경로에 서비스 파일을 두어 실패하므로 실행 파일 이름을 바꾼다.

```
#cloud-boothook
#!/bin/sh
systemctl disable --now k3s || true
if [ -f /usr/local/bin/k3s ]; then mv /usr/local/bin/k3s /usr/local/bin/k3s.off; fi
```

3. Systems Manager → 명령 실행(`AWS-RunShellScript`)으로 API 서버만 켜고(파드를 띄우지 않는다) 앱을 정리한다. API 서버만 켠 상태에서는 kubelet이 없어 옛 파드가 내려가지 않으므로 ReplicaSet을 직접 0으로 줄이고 파드 기록을 강제 삭제한다.

```
mv /usr/local/bin/k3s.off /usr/local/bin/k3s
/usr/local/bin/k3s-killall.sh > /dev/null 2>&1
k3s server --disable-agent --secrets-encryption --disable servicelb --tls-san <서버 노드의 Tailscale 주소> --write-kubeconfig-mode 600 > /root/k3s-server-only.log 2>&1 &
P=$!
for i in $(seq 1 90); do k3s kubectl get --raw /readyz >/dev/null 2>&1 && break; sleep 2; done
k3s kubectl -n odo patch hpa odo-api --type merge -p '{"spec":{"minReplicas":1,"maxReplicas":1}}'
k3s kubectl -n odo scale deployment odo-api --replicas=0
for rs in $(k3s kubectl -n odo get rs -l app=odo-api -o name); do k3s kubectl -n odo scale "$rs" --replicas=0; done
k3s kubectl -n odo delete pod -l app=odo-api --force --grace-period=0
k3s kubectl -n odo get rs,pods
kill $P; wait $P 2>/dev/null
```

   `--secrets-encryption`, `--disable`, `--tls-san`은 `/etc/systemd/system/k3s.service`의 `ExecStart`와 같게 둔다.

4. 메모리 감시를 켜고 k3s를 시작한 뒤 앱을 1개로 올린다. 감시는 5초마다 남은 메모리와 큰 프로세스를 `/root/memwatch.log`에 적고, 150MB 밑이면 앱만 0개로 줄인다.

```
: > /root/memwatch.log
( for i in $(seq 1 60); do a=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); echo "$(date +%T) avail=${a}MB | $(ps -eo rss,comm --sort=-rss | sed -n 2,5p | awk '{printf "%s=%dMB ", $2, $1/1024}')" >> /root/memwatch.log; if [ "$a" -lt 150 ]; then echo "STOP" >> /root/memwatch.log; k3s kubectl -n odo scale deployment odo-api --replicas=0; pkill -9 java; break; fi; sleep 5; done ) &
W=$!
systemctl start k3s
sleep 90
k3s kubectl -n odo scale deployment odo-api --replicas=1
sleep 150
k3s kubectl -n odo get pods
free -m
wait $W
cat /root/memwatch.log
```

5. 사이트가 돌아오면 인스턴스를 중지하고 사용자 데이터를 비운 뒤 시작한다. 비우지 않으면 재부팅할 때마다 k3s가 꺼진다.
6. 손으로 바꾼 것(HPA, ReplicaSet 수)은 다음 배포가 매니페스트로 덮는다. 원인을 고치는 PR이 머지되기 전까지는 `deploy` 워크플로를 Disable해 둔다.
