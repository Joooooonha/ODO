# 운영 배포

구성과 근거는 `InternalDocs/Spec/14_Infra_spec.md`에 있다. 이 문서는 파일이 어디에 쓰이는지와 운영자가 한 번 해 둘 설정을 적는다.

## 파일

| 경로 | 쓰는 곳 |
|---|---|
| `backend/Dockerfile` | 앱 서버 이미지 `ghcr.io/joooooonha/odo-api` |
| `frontend/Dockerfile`, `frontend/nginx.conf` | 화면 이미지 `ghcr.io/joooooonha/odo-web` |
| `deploy/node/` | EC2 노드 준비. 운영자가 EC2에서 실행한다 |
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

노드가 한 대(2GB)인데 앱 파드가 2개이면 새 파드를 놓을 메모리가 없어 배포가 실패하고 위처럼 되돌아간다. 파드가 1개로 줄어든 뒤 다시 실행하거나 노드를 추가한다.
