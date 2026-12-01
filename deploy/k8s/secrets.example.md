# 운영자가 직접 만드는 Secret

값은 레포와 배포 파이프라인에 두지 않는다. 운영자가 `kubectl`로 직접 만들고, 원본은 비밀번호 관리자에 둔다(`03_Schedule_spec.md` 인프라 5번, `08_PracticeVideo_spec.md` 인프라 3번).
아래 명령의 `<...>`를 실제 값으로 바꿔 서버 노드에서 실행한다. 셸 기록에 남지 않게 명령 앞에 공백을 하나 둔다.

## odo-api-secrets (네임스페이스 odo)

| 키 | 내용 |
|---|---|
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<RDS 엔드포인트>:5432/<DB 이름>` |
| `SPRING_DATASOURCE_USERNAME` | 앱이 쓰는 DB 사용자 |
| `SPRING_DATASOURCE_PASSWORD` | 그 사용자의 비밀번호 |
| `KAKAO_CLIENT_ID` | 카카오 REST API 키 |
| `KAKAO_CLIENT_SECRET` | 카카오 Client Secret |
| `ODO_JWT_SECRET` | 32바이트 이상. `openssl rand -base64 48` |
| `ODO_OAUTH_COOKIE_SECRET` | 32바이트 이상, JWT 비밀키와 다른 값 |
| `ODO_DATA_KEY_CURRENT` | 지금 쓰는 데이터 키 버전. 처음은 `v1` |
| `ODO_DATA_KEY_V1` | 32바이트 base64. `openssl rand -base64 32` |
| `ODO_STORAGE_ENDPOINT` | `https://<계정 ID>.r2.cloudflarestorage.com` |
| `ODO_STORAGE_BUCKET` | R2 버킷 이름 |
| `ODO_STORAGE_ACCESS_KEY_ID` | 이 버킷 하나에 읽기와 쓰기만 되는 R2 API 토큰의 키 ID |
| `ODO_STORAGE_SECRET_ACCESS_KEY` | 그 토큰의 비밀 키 |

```bash
 sudo kubectl -n odo create secret generic odo-api-secrets \
  --from-literal=SPRING_DATASOURCE_URL='<...>' \
  --from-literal=SPRING_DATASOURCE_USERNAME='<...>' \
  --from-literal=SPRING_DATASOURCE_PASSWORD='<...>' \
  --from-literal=KAKAO_CLIENT_ID='<...>' \
  --from-literal=KAKAO_CLIENT_SECRET='<...>' \
  --from-literal=ODO_JWT_SECRET='<...>' \
  --from-literal=ODO_OAUTH_COOKIE_SECRET='<...>' \
  --from-literal=ODO_DATA_KEY_CURRENT='v1' \
  --from-literal=ODO_DATA_KEY_V1='<...>' \
  --from-literal=ODO_STORAGE_ENDPOINT='<...>' \
  --from-literal=ODO_STORAGE_BUCKET='<...>' \
  --from-literal=ODO_STORAGE_ACCESS_KEY_ID='<...>' \
  --from-literal=ODO_STORAGE_SECRET_ACCESS_KEY='<...>'
```

## cloudflared-token (네임스페이스 odo)

| 키 | 내용 |
|---|---|
| `token` | Cloudflare 대시보드에서 만든 Tunnel의 토큰 |

```bash
 sudo kubectl -n odo create secret generic cloudflared-token --from-literal=token='<...>'
```

## 값을 바꿀 때 (키 교체, 03 인프라 6번)

```bash
 sudo kubectl -n odo create secret generic odo-api-secrets --from-literal=... --dry-run=client -o yaml | sudo kubectl apply -f -
sudo kubectl -n odo rollout restart deployment/odo-api
sudo kubectl -n odo rollout status deployment/odo-api
```

`rollout restart`는 새 파드가 준비된 뒤 옛 파드를 하나씩 내린다. 노드가 한 대(2GB)인데 앱 파드가 2개이면 새 파드를 놓을 메모리가 없어 멈춘다. 이때는 파드가 1개로 줄어든 뒤(`kubectl -n odo get hpa`)에 하거나, 노드를 추가한 뒤에 한다. 멈췄다면 `sudo kubectl -n odo rollout undo deployment/odo-api`로 되돌린다.
