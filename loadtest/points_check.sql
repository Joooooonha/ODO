-- 지점별 측정 뒤의 알림 순번 확인. InternalDocs/Spec/13_LoadTest_spec.md의 "순번 확인 스크립트".
-- P3(알림 팬아웃)처럼 같은 사람에게 알림이 동시에 몰리는 측정 뒤에 돌린다. 측정용 계정마다 아래를 본다.
-- 1. since 이후에 만들어진 알림의 순번이 빈칸과 겹침 없이 이어진다(개수 = 가장 큰 순번 - 가장 작은 순번 + 1).
-- 2. 그 첫 순번이 since 이전 마지막 순번의 다음이다. since 이전 알림이 하나도 남지 않은 계정은 이 확인을 건너뛴다.
-- 3. 알림함의 마지막 순번(notification_inbox.last_seq)이 그 계정의 가장 큰 순번과 같다.
-- 측정 중에는 알림을 지우지 않으므로(흐름에 지우기가 없다) 측정 구간의 순번은 빈칸 없이 이어져야 한다.
-- 실제 계정은 보지 않는다(loadtest.account에 있는 계정만).
--
-- 실행: psql -v ON_ERROR_STOP=1 -v since=2026-12-10T10:00:00Z -f points_check.sql
-- - since: 측정 시작 시각. 이 시각 이후의 알림을 측정이 만든 것으로 본다.

\set QUIET on
\set ON_ERROR_STOP on

\if :{?since}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: since 변수가 필요하다'; END $$;
\endif

CREATE TEMP TABLE points_check_since AS SELECT :'since'::timestamptz AS since;

CREATE TEMP TABLE points_check_bad AS
WITH since AS (
    SELECT since FROM points_check_since
),
before AS (
    SELECT n.recipient_account_id AS account_id, max(n.seq) AS last_seq
    FROM notification n CROSS JOIN since
    WHERE n.recipient_account_id IN (SELECT id FROM loadtest.account) AND n.created_at < since.since
    GROUP BY n.recipient_account_id
),
measured AS (
    SELECT n.recipient_account_id AS account_id, min(n.seq) AS first_seq, max(n.seq) AS max_seq, count(*) AS created
    FROM notification n CROSS JOIN since
    WHERE n.recipient_account_id IN (SELECT id FROM loadtest.account) AND n.created_at >= since.since
    GROUP BY n.recipient_account_id
),
highest AS (
    SELECT n.recipient_account_id AS account_id, max(n.seq) AS max_seq
    FROM notification n
    WHERE n.recipient_account_id IN (SELECT id FROM loadtest.account)
    GROUP BY n.recipient_account_id
)
SELECT m.account_id, 'gap' AS reason
FROM measured m
WHERE m.created <> m.max_seq - m.first_seq + 1
UNION
SELECT m.account_id, 'first'
FROM measured m JOIN before b ON b.account_id = m.account_id
WHERE m.first_seq <> b.last_seq + 1
UNION
SELECT h.account_id, 'inbox'
FROM highest h JOIN notification_inbox i ON i.account_id = h.account_id
WHERE i.last_seq <> h.max_seq;

SELECT (SELECT count(*) FROM points_check_since s, notification n
        WHERE n.recipient_account_id IN (SELECT id FROM loadtest.account) AND n.created_at >= s.since) AS measured_notifications,
       (SELECT count(DISTINCT account_id) FROM points_check_bad) AS bad_accounts
\gset
\echo '측정 구간의 알림' :measured_notifications '건, 순번이 어긋난 측정용 계정' :bad_accounts '명'

DO $$
DECLARE
    bad BIGINT;
    sample TEXT;
BEGIN
    SELECT count(DISTINCT account_id) INTO bad FROM points_check_bad;
    IF bad > 0 THEN
        SELECT string_agg(account_id || ':' || reason, ', ' ORDER BY account_id) INTO sample
        FROM (SELECT account_id, reason FROM points_check_bad ORDER BY account_id LIMIT 10) s;
        RAISE EXCEPTION 'loadtest points: 순번이 어긋난 측정용 계정 %명 (예: %)', bad, sample;
    END IF;
END $$;
