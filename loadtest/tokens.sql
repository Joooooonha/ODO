-- 측정용 로그인 토큰 넣기와 부하 도구에 넘길 파일 뽑기. InternalDocs/Spec/13_LoadTest_spec.md의 "측정용 로그인 토큰".
--
-- 실행: psql -v ON_ERROR_STOP=1 -v expires_at=2026-12-11T10:00:00Z -v out_dir=/out -f tokens.sql
-- - expires_at: 넣는 갱신 토큰의 만료(측정 기간의 끝). 갱신으로 새로 받은 토큰은 서버 규칙대로 30일이다.
-- - out_dir: accounts.csv와 targets.csv를 쓸 폴더. psql을 돌리는 쪽(클라이언트)의 경로다.
--
-- 갱신 토큰은 무작위 문자열이고 DB에는 SHA-256 해시(hex)만 넣는다(12_Account_spec.md). 서명 키를 쓰지 않는다.
-- loadtest.account와 조인해서만 고르므로 실제 계정에는 토큰이 생기지 않는다.
-- 다시 돌리면 측정용 계정의 이전 토큰(갱신으로 바뀐 것 포함)을 지우고 새로 넣는다.

\set QUIET on
\set ON_ERROR_STOP on

\if :{?expires_at}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: expires_at 변수가 필요하다'; END $$;
\endif
\if :{?out_dir}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: out_dir 변수가 필요하다'; END $$;
\endif

BEGIN;

DELETE FROM refresh_token WHERE account_id IN (SELECT id FROM loadtest.account);

-- 원문은 UUID 두 개를 이은 64자(244비트 무작위)다. 이 세션의 임시 테이블에만 있고 파일로 나간다.
CREATE TEMP TABLE issued AS
SELECT a.id AS account_id,
       replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') AS raw_token
FROM loadtest.account a;

INSERT INTO refresh_token (account_id, family_id, token_hash, expires_at, used_at, created_at)
SELECT i.account_id, gen_random_uuid(), encode(sha256(convert_to(i.raw_token, 'UTF8')), 'hex'),
       :'expires_at'::timestamptz, NULL, now()
FROM issued i;

COMMIT;

-- accounts.csv: account_id,team_id,team_role,refresh_token
\set accounts_file :out_dir '/accounts.csv'
\o :accounts_file
COPY (
    SELECT i.account_id, m.team_id, m.role AS team_role, i.raw_token AS refresh_token
    FROM issued i JOIN team_member m ON m.account_id = i.account_id
    ORDER BY i.account_id
) TO STDOUT WITH (FORMAT csv, HEADER);
\o

-- targets.csv: team_id,performance_id,target_type,target_id
-- 시나리오가 쓸 대상 ID. 측정 시작 때 목록 API로 찾지 않게 미리 뽑는다.
-- OPEN_SCHEDULE은 측정 시작 시각에 투표가 열린 일정이고, 공연에 속하지 않아 performance_id가 비어 있다.
\set targets_file :out_dir '/targets.csv'
\o :targets_file
COPY (
    SELECT team_id, performance_id, target_type, target_id FROM (
        SELECT p.team_id, p.id AS performance_id, 'PERFORMANCE' AS target_type, p.id AS target_id
        FROM performance p WHERE p.team_id IN (SELECT id FROM loadtest.team)
        UNION ALL
        SELECT pm.team_id, pm.performance_id, 'DIRECTOR', pm.account_id
        FROM performance_member pm WHERE pm.team_id IN (SELECT id FROM loadtest.team) AND pm.role = 'DIRECTOR'
        UNION ALL
        SELECT p.team_id, p.id, 'SONG', s.id
        FROM song s JOIN performance p ON p.id = s.performance_id
        WHERE p.team_id IN (SELECT id FROM loadtest.team) AND s.deleted_at IS NULL
        UNION ALL
        SELECT p.team_id, p.id, 'VIDEO', v.id
        FROM practice_video v JOIN performance p ON p.id = v.performance_id
        WHERE p.team_id IN (SELECT id FROM loadtest.team) AND v.status = 'READY'
        UNION ALL
        SELECT s.team_id, NULL, 'OPEN_SCHEDULE', s.id
        FROM schedule s CROSS JOIN loadtest.params lp
        WHERE s.team_id IN (SELECT id FROM loadtest.team) AND s.voting_enabled AND s.vote_deadline > lp.start_at
    ) targets
    ORDER BY team_id, target_type, target_id
) TO STDOUT WITH (FORMAT csv, HEADER);
\o
