# 부하 머신

측정할 때만 켜고 끝나면 지우는 EC2다. k6로 부하를 걸고, `loadtest/`의 SQL 스크립트를 `psql`로 돌린다. 무엇을 왜 이렇게 했는지는 `14_Infra_spec.md`의 "부하 머신 준비", 측정 방법은 `13_LoadTest_spec.md`에 있다.

```
[부하 머신 odo-loadgen] ── TCP 30080 ──▶ [노드: Traefik NodePort] ──▶ 앱 파드
        │                 (/etc/hosts: odostudio.site → 노드 사설 IP)
        └──────────────── TCP 5432 ───▶ [RDS odo-db]
```

- 노드와 RDS에는 VPC 안의 사설 주소로 닿는다. 두 보안 그룹 규칙은 측정하는 동안만 둔다.
- 접속은 SSM Session Manager로 한다. 인바운드 포트를 열지 않고 SSH 키를 두지 않는다.
- 비밀값(DB 비밀번호)은 머신 셸에서 `read -rsp`로만 넣는다. 파일, 명령 인자, 화면 캡처에 남기지 않는다.

## 1. 한 번만 만들어 두는 것

머신을 지워도 남겨 두고, 다음 측정 때 다시 쓴다.

### IAM 역할 `odo-loadgen-role`

AWS 콘솔 → IAM → 왼쪽 "역할" → "역할 생성"

1. 신뢰할 수 있는 엔터티 유형: "AWS 서비스", 사용 사례: "EC2" → 다음
2. 권한 정책: `AmazonSSMManagedInstanceCore` 하나만 체크 → 다음
3. 역할 이름: `odo-loadgen-role` → 역할 생성

### 보안 그룹 `odo-loadgen-sg`

AWS 콘솔(리전 서울) → EC2 → 왼쪽 "네트워크 및 보안" → "보안 그룹" → "보안 그룹 생성"

1. 이름: `odo-loadgen-sg`, 설명: `load test machine`, VPC: 노드와 같은 기본 VPC
2. 인바운드 규칙: 없음
3. 아웃바운드 규칙: 기본값(모든 트래픽) 그대로. k6가 SSE 확장을 인터넷에서 받고, 업로드 시나리오가 R2에 올린다
4. "보안 그룹 생성"

### Traefik NodePort 고정

이 PR이 머지된 뒤 한 번, 노드 셸(SSM)에서 레포를 최신으로 받고 클러스터 설정을 다시 적용한다. Traefik이 몇 초 다시 뜬다.

```bash
sudo kubectl apply -k deploy/k8s/cluster
sudo kubectl -n kube-system get svc traefik
```

`PORT(S)`에 `80:30080/TCP`가 보이면 된다.

## 2. 측정할 때마다

### 보안 그룹 규칙 더하기

EC2 → "보안 그룹"에서 아래 두 그룹을 각각 골라 → "인바운드 규칙" 탭 → "인바운드 규칙 편집" → "규칙 추가"

| 그룹 | 유형 | 포트 | 소스 | 설명 |
|---|---|---|---|---|
| 노드의 보안 그룹 | 사용자 지정 TCP | 30080 | 사용자 지정 → `odo-loadgen-sg` | `loadgen, remove after test` |
| `odo-db`의 보안 그룹 | PostgreSQL | 5432 | 사용자 지정 → `odo-loadgen-sg` | `loadgen, remove after test` |

소스 칸에 `odo-loadgen-sg`를 입력하면 `sg-...`로 고를 수 있다. IP가 아니라 보안 그룹으로 지정해야 머신을 새로 만들어도 규칙이 그대로 맞는다.

### 머신 만들기

EC2 → "인스턴스" → "인스턴스 시작"

| 칸 | 값 |
|---|---|
| 이름 | `odo-loadgen` |
| AMI | Ubuntu Server 24.04 LTS, 아키텍처 **64비트(Arm)** |
| 인스턴스 유형 | 연결 확인은 `t4g.medium`. 본 측정은 13 spec의 "사양 정하기"로 고른 유형 |
| 키 페어 | "키 페어 없이 계속 진행" |
| 네트워크 설정 → 편집 | VPC: 기본 VPC, 서브넷: 아무거나, 퍼블릭 IP 자동 할당: **활성화**, 보안 그룹: "기존 보안 그룹 선택" → `odo-loadgen-sg` |
| 스토리지 | 20GiB gp3 |
| 고급 세부 정보 → IAM 인스턴스 프로파일 | `odo-loadgen-role` |

"인스턴스 시작". 상태 검사가 "2/2개 검사 통과"가 될 때까지 1~2분 기다린다.

노드 사설 IP도 적어 둔다: EC2 → "인스턴스" → 노드 인스턴스 → "세부 정보" 탭 → "프라이빗 IPv4 주소".

### 접속과 설치

EC2 → "인스턴스" → `odo-loadgen` 체크 → "연결" → "Session Manager" 탭 → "연결"

SSM은 `ssm-user`로 들어온다. 파일 권한을 한 사용자로 맞추려고 `ubuntu`로 바꿔 작업한다.

```bash
sudo -iu ubuntu
```

```bash
git clone https://github.com/Joooooonha/ODO.git
```

`<노드 사설 IP>`를 적어 둔 값으로 바꾼다.

```bash
sudo ./ODO/deploy/loadgen/setup.sh <노드 사설 IP>
```

마지막 "확인" 부분에서 다음을 본다.

- `Reference ID`에 `169.254.169.123`
- `k6 v2.3.0`
- `psql (PostgreSQL) 17.x`
- `net.ipv4.ip_local_port_range = 1024 65535`, `net.ipv4.tcp_tw_reuse = 1`

열린 파일 수는 새 셸에서 적용된다. 한 번 나갔다 들어와 확인한다. `250000`이어야 한다.

```bash
exit
```

```bash
sudo -iu ubuntu
```

```bash
ulimit -n
```

### 앱에 닿는지

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://odostudio.site:30080/api/auth/refresh
```

`401`이 나와야 한다(갱신 토큰이 없으니 거절). 화면은 `200`이어야 한다.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://odostudio.site:30080/
```

멈춰 있다가 시간이 끝나면 노드 보안 그룹의 30080 규칙을, `404`가 나오면 `/etc/hosts`의 `odostudio.site` 줄을 확인한다.

### DB 접속

비밀이 아닌 값은 `<...>`를 실제 값으로 바꿔 넣는다. RDS 엔드포인트는 RDS → "데이터베이스" → `odo-db` → "연결 및 보안" 탭에 있다. 사용자는 관리자 사용자다(`stats_reset.sql`의 통계 비우기에 `rds_superuser` 권한이 필요하다).

```bash
export PGHOST='<RDS 엔드포인트>' PGPORT=5432 PGDATABASE='<DB 이름>' PGUSER='<관리자 사용자>' PGSSLMODE=require
```

비밀번호는 물어보면 붙여 넣고 Enter를 누른다. 화면에 보이지 않고 셸 기록에는 변수 이름만 남는다.

```bash
read -rsp 'DB 관리자 비밀번호: ' PGPASSWORD; echo; export PGPASSWORD
```

```bash
psql -c 'select version()'
```

### 쿼리 통계 확장 (처음 한 번)

`shared_preload_libraries`에는 이미 들어 있어(`default.postgres17`) 확장만 만들면 된다. 확장은 DB에 남으므로 머신을 다시 만들어도 다시 할 필요가 없다.

```bash
psql -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements'
```

```bash
psql -v ON_ERROR_STOP=1 -f ODO/loadtest/stats_reset.sql
```

`pg_stat_statements 통계를 비웠다: <시각>`이 나오면 된다.

### k6의 SSE 확장 받기

k6는 스크립트의 `import sse from 'k6/x/sse'`를 보고 확장이 든 k6를 Grafana의 서버에서 받는다. 측정 데이터 없이 확인하려고 확장만 쓰는 작은 스크립트로 한 번 받아 둔다. 받은 것은 `~/.cache/k6`에 남는다.

```bash
printf '"use k6 = 2.3.0";\nimport sse from "k6/x/sse";\nexport default function () {}\n' > /tmp/sse-check.js
```

```bash
k6 inspect /tmp/sse-check.js > /dev/null && echo "SSE 확장 준비됨"
```

### 측정 파일 위치

| 무엇 | 위치 |
|---|---|
| SQL 스크립트의 `out_dir`, k6의 `DATA_DIR` | `/home/ubuntu/loadtest-data` (권한 700) |
| k6의 `OUT_DIR`(요청별 CSV) | `/home/ubuntu/loadtest-data/out` |
| 앱 주소 | `BASE_URL=http://odostudio.site:30080` |

공개 경로(Cloudflare)로 짧게 확인할 때는 `/etc/hosts`의 줄을 지우고 `BASE_URL=https://odostudio.site`로 보낸다. Cloudflare의 부하 시험 안내 절차를 먼저 확인한다.

```bash
sudo sed -i '/[[:space:]]odostudio\.site$/d' /etc/hosts
```

## 3. 끝나면 정리

1. k6 요청별 CSV(`out/`)와 쿼리 통계 파일을 결과를 남길 곳으로 옮긴다(관측 세션이 정한다).
2. 셸에서 비밀번호를 지운다: `unset PGPASSWORD`
3. EC2 → "인스턴스" → `odo-loadgen` → "인스턴스 상태" → "인스턴스 종료(삭제)". 디스크는 함께 지워진다(기본값 "종료 시 삭제"). `accounts.csv`도 함께 사라진다.
4. 노드와 `odo-db` 보안 그룹에서 `loadgen, remove after test` 규칙 두 개를 지운다.

`odo-loadgen-role`, `odo-loadgen-sg`, Traefik NodePort 고정은 남겨 둔다. 규칙이 없으면 30080과 5432는 닫혀 있다.
