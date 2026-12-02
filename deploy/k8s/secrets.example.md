# 운영자가 직접 만드는 Secret

값은 레포와 배포 파이프라인에 두지 않는다. 운영자가 `kubectl`로 직접 만들고, 원본은 비밀번호 관리자에 둔다(`03_Schedule_spec.md` 인프라 5번, `08_PracticeVideo_spec.md` 인프라 3번).
서버 노드에서 실행한다. 값을 넣는 동안 화면을 캡처하지 않는다. 비밀값이 남지 않게 두 가지를 지킨다.

- **명령에 값을 직접 쓰지 않는다.** `read -rsp`로 받으면 화면에 보이지 않고 셸 기록에는 변수 이름만 남는다. 명령 앞에 공백을 두는 방법은 셸 설정(`HISTCONTROL`)에 따라 기록이 남을 수 있고 값이 화면에 보여서 쓰지 않는다.
- **비밀값을 `sudo`의 인자로 넘기지 않는다.** `sudo`는 셸이 변수를 펼친 뒤의 명령줄 전체를 `/var/log/auth.log`와 journald에 남긴다. `sudo kubectl ... --from-literal=KEY="$VAR"`처럼 쓰면 값이 그대로 기록된다. 그래서 Secret을 만들 때는 `sudo -i`로 root 셸에 들어가 `sudo` 없이 실행하고, 값을 바꿀 때는 값을 표준 입력으로 넘긴다.

## odo-api-secrets (네임스페이스 odo)

| 키 | 내용 |
|---|---|
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<RDS 엔드포인트>:5432/<DB 이름>?sslmode=require`. `sslmode=require`가 없으면 드라이버 기본값이 "되면 TLS"라 암호화를 강제하지 못한다 |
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

root 셸에 들어간다. 이 문서의 Secret 만들기는 모두 이 셸 안에서 하고, 끝나면 `exit`로 나온다.

```bash
sudo -i
```

비밀값을 하나씩 받는다. 물어보면 붙여 넣고 Enter를 누른다.

```bash
read -rsp 'DB 비밀번호: ' DB_PW; echo
read -rsp '카카오 REST API 키: ' KAKAO_ID; echo
read -rsp '카카오 Client Secret: ' KAKAO_SECRET; echo
read -rsp 'JWT 비밀키: ' JWT; echo
read -rsp '쿠키 비밀키: ' COOKIE; echo
read -rsp '데이터 키 v1: ' DATA_KEY; echo
read -rsp 'R2 Access Key ID: ' R2_ID; echo
read -rsp 'R2 Secret Access Key: ' R2_SECRET; echo
```

비밀값이 아닌 DB 주소, DB 사용자, R2 주소, 버킷 이름은 `<...>`를 실제 값으로 바꿔 넣는다.

```bash
kubectl -n odo create secret generic odo-api-secrets \
  --from-literal=SPRING_DATASOURCE_URL='jdbc:postgresql://<RDS 엔드포인트>:5432/<DB 이름>?sslmode=require' \
  --from-literal=SPRING_DATASOURCE_USERNAME='<DB 사용자>' \
  --from-literal=SPRING_DATASOURCE_PASSWORD="$DB_PW" \
  --from-literal=KAKAO_CLIENT_ID="$KAKAO_ID" \
  --from-literal=KAKAO_CLIENT_SECRET="$KAKAO_SECRET" \
  --from-literal=ODO_JWT_SECRET="$JWT" \
  --from-literal=ODO_OAUTH_COOKIE_SECRET="$COOKIE" \
  --from-literal=ODO_DATA_KEY_CURRENT='v1' \
  --from-literal=ODO_DATA_KEY_V1="$DATA_KEY" \
  --from-literal=ODO_STORAGE_ENDPOINT='https://<계정 ID>.r2.cloudflarestorage.com' \
  --from-literal=ODO_STORAGE_BUCKET='<버킷 이름>' \
  --from-literal=ODO_STORAGE_ACCESS_KEY_ID="$R2_ID" \
  --from-literal=ODO_STORAGE_SECRET_ACCESS_KEY="$R2_SECRET"
unset DB_PW KAKAO_ID KAKAO_SECRET JWT COOKIE DATA_KEY R2_ID R2_SECRET
```

확인은 값이 아니라 키 이름과 크기만 보여 주는 `describe`로 한다. 13개 키가 모두 있고 `0 bytes`인 키가 없어야 한다.

```bash
kubectl -n odo describe secret odo-api-secrets
```

## cloudflared-token (네임스페이스 odo)

| 키 | 내용 |
|---|---|
| `token` | Cloudflare 대시보드에서 만든 Tunnel의 토큰 |

```bash
read -rsp '터널 토큰: ' CF_TOKEN; echo
kubectl -n odo create secret generic cloudflared-token --from-literal=token="$CF_TOKEN"
unset CF_TOKEN
exit
```

## 값을 바꿀 때 (키 교체, 03 인프라 6번)

바꿀 키만 `patch`로 고친다. `create secret ... --dry-run | kubectl apply`로 일부 키만 넣으면 Secret 전체가 그 키들로 바뀌어 나머지 키가 사라지고, 다음 재시작에서 앱이 뜨지 못한다.

값은 `-p` 인자가 아니라 표준 입력으로 넘긴다. `printf`는 셸 내장 명령이라 실행 기록이 남지 않고, `sudo` 로그에는 `--patch-file /dev/stdin`까지만 남는다.

```bash
read -rsp '새 값: ' NEW; echo
printf '{"stringData":{"<키 이름>":"%s"}}' "$NEW" | sudo kubectl -n odo patch secret odo-api-secrets --type merge --patch-file /dev/stdin
unset NEW
sudo kubectl -n odo describe secret odo-api-secrets
sudo kubectl -n odo rollout restart deployment/odo-api
sudo kubectl -n odo rollout status deployment/odo-api
```

- 값이 JSON 안에 그대로 들어가므로 `"`나 `\`가 있으면 안 된다. 위 표의 `openssl rand`, 카카오, R2 값에는 이런 글자가 없다.
- 키 여러 개를 한 번에 바꿀 때는 `stringData` 안에 `"키":"%s"`를 쉼표로 잇고 `printf` 뒤에 변수를 차례로 넣는다. 예를 들어 데이터 키를 바꿀 때는 `ODO_DATA_KEY_V2`를 더하고 `ODO_DATA_KEY_CURRENT`를 `v2`로 바꾼다. 옛 키 `ODO_DATA_KEY_V1`은 지우지 않는다.
- `describe`에서 키 13개 이상이 그대로 있는지 확인한 뒤 재시작한다.
- 터널 토큰은 같은 방법으로 `cloudflared-token`의 `token`을 고치고 `deployment/cloudflared`를 재시작한다.

`rollout restart`는 새 파드가 준비된 뒤 옛 파드를 하나씩 내린다. 노드가 한 대(2GB)인데 앱 파드가 2개이면 새 파드를 놓을 메모리가 없어 멈춘다. 이때는 파드가 1개로 줄어든 뒤(`kubectl -n odo get hpa`)에 하거나, 노드를 추가한 뒤에 한다. 멈췄다면 `sudo kubectl -n odo rollout undo deployment/odo-api`로 되돌린다.
