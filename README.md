# ODO

댄스 동아리의 공연 준비와 연습 운영을 돕는 웹 서비스입니다. 팀, 공연, 연습 일정, 투표, 연습 영상과 시점별 피드백을 한곳에서 관리합니다.

[서비스 바로가기](https://odostudio.site/) · [GitHub 저장소](https://github.com/Joooooonha/ODO)

- 진행 기간: 2026.11 ~ 진행 중
- 형태: 개인 프로젝트
- 담당: 기획 · 구현 · 배포 · 운영

## 화면 미리보기

연습 일정 조율부터 선착순 투표, 공연 영상 피드백까지 실제 사용 흐름을 따라 배치했습니다.

### 연습 일정 조율

<table>
  <tr>
    <td align="center"><strong>1. 홈에서 다음 일정 확인</strong><br><img src="docs/images/home-overview.png" width="280" alt="ODO 홈 화면과 다음 일정"></td>
    <td align="center"><strong>2. 연습 일정 만들기</strong><br><img src="docs/images/schedule-create.png" width="280" alt="연습 일정 생성 화면"></td>
  </tr>
  <tr>
    <td align="center"><strong>3. 투표 가능한 일정 확인</strong><br><img src="docs/images/schedule-list.png" width="280" alt="팀 연습 일정 목록과 투표 상태"></td>
    <td align="center"><strong>4. 선착순 참여 결과</strong><br><img src="docs/images/vote-confirmed.png" width="280" alt="정원 내 선착순 투표 참여 결과"></td>
  </tr>
</table>

### 공연 영상 피드백

<table>
  <tr>
    <td align="center"><strong>5. 공연 영상 목록</strong><br><img src="docs/images/performance-video-list.png" width="280" alt="공연별 연습 영상 목록"></td>
    <td align="center"><strong>6. 영상 시점 댓글</strong><br><img src="docs/images/video-timestamp-comments.png" width="280" alt="영상의 특정 시점에 연결된 댓글과 답글"></td>
  </tr>
</table>

## 주요 기능

### 팀 관리
- 팀 생성과 전환
- 초대 링크를 통한 팀원 참여
- 팀원 및 연습실 관리

### 공연과 연습 영상
- 공연 및 곡 관리
- 공연별 참여 명단 관리
- 연습 영상 업로드와 재생
- 영상의 특정 시점에 연결되는 댓글과 답글

### 연습 일정과 선착순 투표
- 연습 일정과 장소 등록
- 정원 기반 참여·불참 투표
- 일정과 투표 마감 상태 확인

### 알림과 홈 요약
- 일정·공연 변경 알림
- 다음 일정과 아직 확인하지 않은 작업 요약

## 인프라 구조

서비스 요청, 미디어 전송, CI/CD 경로를 구분했습니다. 브라우저는 영상 데이터를 API 서버에 전달하지 않고 서명된 주소로 Cloudflare R2와 직접 통신합니다.

```mermaid
flowchart LR
    Browser[브라우저]
    CF[Cloudflare<br/>DNS · HTTPS]
    Tunnel[Cloudflare Tunnel]
    R2[Cloudflare R2]
    Actions[GitHub Actions]
    GHCR[GHCR<br/>컨테이너 이미지]
    TS[Tailscale]
    SSM[AWS SSM<br/>운영자 접속]

    subgraph VPC[AWS VPC]
        subgraph EC2[EC2 t4g.small · 단일 노드]
            subgraph K3s[k3s · 컨트롤 플레인과 워크로드]
                CFd[cloudflared]
                Traefik[Traefik Ingress]
                Web[nginx 프론트엔드]
                API[Spring Boot API]
                System[CoreDNS · metrics-server]
            end
        end
        DB[(RDS PostgreSQL)]
    end

    Browser --> CF --> Tunnel --> CFd --> Traefik
    Traefik -->|화면 경로| Web
    Traefik -->|/api · OAuth| API
    API --> DB
    API -. 서명된 주소 발급 .-> Browser
    Browser <-->|영상 직접 업로드·재생| R2

    Actions -->|arm64 이미지 빌드·푸시| GHCR
    Actions -->|배포 명령| TS --> K3s
    K3s -->|이미지 가져오기| GHCR
    SSM -. 운영 접속 .-> EC2
```

- Cloudflare Tunnel이 클러스터 안의 `cloudflared`에 연결하고, Traefik이 프론트엔드와 API 요청을 경로별로 전달합니다. EC2의 인바운드 포트는 열지 않습니다.
- RDS는 같은 VPC 안에서 앱 서버의 연결만 허용합니다.
- GitHub Actions는 이미지를 GHCR에 올린 뒤 Tailscale을 통해 k3s API에 배포합니다. 운영자 접속은 AWS SSM을 사용합니다.
- 현재는 EC2 한 대에서 k3s와 앱을 함께 실행합니다. 노드 장애 시 서비스도 중단될 수 있으며, 메모리 제약으로 API 파드는 1개로 운영합니다.

## 기술적 의사결정과 검증

### 선착순 투표의 처리 순서와 정합성

분산 서버에서는 DB 도착 순서만으로 선착순을 정하면, 먼저 요청을 받은 서버의 처리가 GC나 커넥션 대기 등으로 늦어져 나중 요청이 DB에 먼저 기록될 수 있습니다.

Spring Security의 인증·인가 단계보다 앞선 서블릿 필터에서 서버 도착 시각을 기록해 요청과 함께 저장합니다. 작업자는 접수 직후 처리하지 않고 4초가 지난 요청을 `(도착 시각, 요청 ID)` 순으로 가져옵니다. `FOR UPDATE SKIP LOCKED`로 같은 일정은 한 작업자만 처리하며, 정원 확인·참여 반영·요청 완료를 한 트랜잭션으로 묶습니다.

4초는 시계 오차와 GC·CPU 제한·커넥션 및 DB 대기 시간을 합산한 오차 예산 가정입니다. 모든 요청이 실제로 4초 안에 DB에 도착한다고 실측으로 입증한 값은 아닙니다.

정원 5명인 일정 50개에 총 9,950건을 보낸 부하 시험에서 정원 초과·순서 역전·미처리·무효 투표는 없었고, 도착부터 처리까지 p95는 4.61초였습니다. 부하 시험은 앱 파드 한 대에서 진행했으며, 두 서버가 같은 DB를 사용하는 경우는 별도 CI 통합 테스트로 검증했습니다.

### 영상 재생 수·시청 확인 쓰기 경로 단순화

두 API는 요청마다 SQL 3회와 커밋 1회, 총 4회의 DB 왕복을 사용했습니다. 영상·명단 확인과 조건부 쓰기를 SQL 한 문장으로 합쳐 왕복을 1회로 줄였습니다. 기능 스위치로 기존 경로와 새 경로를 비교하고, 두 경로가 같은 응답과 DB 기록을 만드는지 테스트했습니다.

| 지표 | 측정 조건 | 개선 전 | 개선 후 |
|---|---|---:|---:|
| 요청당 노드 CPU | 팀원 200명, 같은 영상에 재생·시청 확인 요청(몰림당 약 400건) | 3.241ms | 2.056ms (-36.5%) |
| 재생 API p95 | 목표 600 RPS, 실제 처리량 600.000→600.083 TPS | 323.671ms | 12.637ms |
| 최대 처리량 | 계단식 부하 시험, 설정별 1회 | 608.917 TPS | 1,011.033 TPS (+66.0%) |

모두 부하 시험 환경의 결과이며 실사용자 트래픽 수치가 아닙니다. 최대 처리량 구간에서는 개선 후 DB 연결 풀이 먼저 한계에 도달해, 처리량 증가를 CPU 감소 하나의 결과로 단정하지 않았습니다.

## 기술 스택

- Backend: Java 21, Spring Boot 4, PostgreSQL 17
- Frontend: React, TypeScript, Vite
- Infrastructure: AWS EC2, k3s, Traefik, Amazon RDS, Cloudflare Tunnel, Cloudflare R2
- CI/CD: GitHub Actions, GHCR, Tailscale
- Load test: k6
