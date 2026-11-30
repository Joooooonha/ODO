-- 부하 측정 데이터 넣기. InternalDocs/Spec/13_LoadTest_spec.md의 "측정 데이터 규모", "측정 데이터 표시와 지우기", "스크립트".
--
-- 실행: psql -v ON_ERROR_STOP=1 -v start_at=2026-12-10T10:00:00Z [-v 규모변수=값 ...] -f seed.sql
-- - start_at(필수): 측정 시작 시각. 지난 16주치 데이터는 이 시각 이전에 놓고, 투표가 열린 일정은 이 시각 이후에 놓는다.
-- - 규모 변수의 기본값은 측정 규모다(아래 \set). 테스트는 작은 값을 넘긴다.
-- - 한 트랜잭션이다. 중간에 실패하면 아무것도 남지 않는다. loadtest 스키마가 이미 있으면 처음에 실패해 두 번 넣지 않는다.
--
-- ID는 각 테이블의 시퀀스에서 미리 받아(nextval) 계획 테이블에 적고, 그 ID로 넣는다(OVERRIDING SYSTEM VALUE).
-- 그래서 영상 키(practice-videos/{id}/...)처럼 ID가 필요한 값을 한 번에 만들 수 있고, 시퀀스는 그대로 앞으로 나아가 실제 ID와 겹치지 않는다.

\set QUIET on
\set ON_ERROR_STOP on

\if :{?start_at}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: start_at 변수가 필요하다 (예: -v start_at=2026-12-10T10:00:00Z)'; END $$;
\endif

-- 규모 기본값(측정 규모). 대학 동아리 10명 팀 7,500개, 고등학교 15명 팀 6,000개, 200명 팀 10개.
\if :{?univ_teams}
\else
\set univ_teams 7500
\endif
\if :{?univ_team_size}
\else
\set univ_team_size 10
\endif
\if :{?hs_teams}
\else
\set hs_teams 6000
\endif
\if :{?hs_team_size}
\else
\set hs_team_size 15
\endif
\if :{?big_teams}
\else
\set big_teams 10
\endif
\if :{?big_team_size}
\else
\set big_team_size 200
\endif
\if :{?performances_per_team}
\else
\set performances_per_team 2
\endif
\if :{?songs_per_performance}
\else
\set songs_per_performance 2
\endif
\if :{?videos_per_performance}
\else
\set videos_per_performance 20
\endif
\if :{?many_video_performances}
\else
\set many_video_performances 10
\endif
\if :{?many_videos}
\else
\set many_videos 500
\endif
\if :{?rooms_per_team}
\else
\set rooms_per_team 3
\endif
\if :{?weeks}
\else
\set weeks 16
\endif
\if :{?schedules_per_week}
\else
\set schedules_per_week 2
\endif
\if :{?notifications_per_week}
\else
\set notifications_per_week 4
\endif
\if :{?many_notification_accounts}
\else
\set many_notification_accounts 100
\endif
\if :{?many_notifications}
\else
\set many_notifications 10000
\endif

BEGIN;

-- 이미 있으면 여기서 실패한다(두 번 넣지 않기).
CREATE SCHEMA loadtest;

-- 표시 테이블. 운영 테이블에 FK를 걸지 않는다(운영 테이블의 잠금과 삭제에 엮이지 않게).
CREATE TABLE loadtest.account (id BIGINT PRIMARY KEY);
CREATE TABLE loadtest.team (id BIGINT PRIMARY KEY);

-- 기록 테이블. 넣기 전 실제 데이터의 행 수(지운 뒤 비교), 넣은 뒤의 마지막 영상 ID(측정 중에 올린 영상을 가리기).
CREATE TABLE loadtest.real_counts (table_name TEXT PRIMARY KEY, row_count BIGINT NOT NULL);
CREATE TABLE loadtest.meta (video_id_watermark BIGINT NOT NULL);

CREATE TABLE loadtest.params AS
SELECT :'start_at'::timestamptz AS start_at,
       :univ_teams::int AS univ_teams,
       :univ_team_size::int AS univ_team_size,
       :hs_teams::int AS hs_teams,
       :hs_team_size::int AS hs_team_size,
       :big_teams::int AS big_teams,
       :big_team_size::int AS big_team_size,
       :performances_per_team::int AS performances_per_team,
       :songs_per_performance::int AS songs_per_performance,
       :videos_per_performance::int AS videos_per_performance,
       :many_video_performances::int AS many_video_performances,
       :many_videos::int AS many_videos,
       :rooms_per_team::int AS rooms_per_team,
       :weeks::int AS weeks,
       :schedules_per_week::int AS schedules_per_week,
       :notifications_per_week::int AS notifications_per_week,
       :many_notification_accounts::int AS many_notification_accounts,
       :many_notifications::int AS many_notifications;

INSERT INTO loadtest.real_counts (table_name, row_count)
VALUES ('account', (SELECT count(*) FROM account)),
       ('social_login', (SELECT count(*) FROM social_login)),
       ('refresh_token', (SELECT count(*) FROM refresh_token)),
       ('team', (SELECT count(*) FROM team)),
       ('team_member', (SELECT count(*) FROM team_member)),
       ('join_request', (SELECT count(*) FROM join_request)),
       ('performance', (SELECT count(*) FROM performance)),
       ('performance_member', (SELECT count(*) FROM performance_member)),
       ('song', (SELECT count(*) FROM song)),
       ('practice_video', (SELECT count(*) FROM practice_video)),
       ('practice_video_view', (SELECT count(*) FROM practice_video_view)),
       ('practice_video_thread', (SELECT count(*) FROM practice_video_thread)),
       ('practice_video_comment', (SELECT count(*) FROM practice_video_comment)),
       ('practice_room', (SELECT count(*) FROM practice_room)),
       ('schedule', (SELECT count(*) FROM schedule)),
       ('schedule_participant', (SELECT count(*) FROM schedule_participant)),
       ('vote_request', (SELECT count(*) FROM vote_request)),
       ('notification', (SELECT count(*) FROM notification)),
       ('notification_inbox', (SELECT count(*) FROM notification_inbox));

-- 섞임 확인. 지우기 준비(cleanup_prepare.sql)와 지우기(cleanup.sql)가 처음에 부른다.
-- 실제 계정이 측정용 팀에 있거나(팀원, 입장 요청) 측정용 계정이 실제 팀에 있으면 멈춘다.
CREATE FUNCTION loadtest.check_not_mixed() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    real_in_measurement BIGINT;
    measurement_in_real BIGINT;
    real_requests BIGINT;
    measurement_requests BIGINT;
BEGIN
    SELECT count(*) INTO real_in_measurement FROM team_member
    WHERE team_id IN (SELECT id FROM loadtest.team) AND account_id NOT IN (SELECT id FROM loadtest.account);
    SELECT count(*) INTO measurement_in_real FROM team_member
    WHERE account_id IN (SELECT id FROM loadtest.account) AND team_id NOT IN (SELECT id FROM loadtest.team);
    SELECT count(*) INTO real_requests FROM join_request
    WHERE team_id IN (SELECT id FROM loadtest.team) AND account_id NOT IN (SELECT id FROM loadtest.account);
    SELECT count(*) INTO measurement_requests FROM join_request
    WHERE account_id IN (SELECT id FROM loadtest.account) AND team_id NOT IN (SELECT id FROM loadtest.team);
    IF real_in_measurement + measurement_in_real + real_requests + measurement_requests > 0 THEN
        RAISE EXCEPTION 'loadtest mixed: 측정용 팀의 실제 팀원 %명, 실제 팀의 측정용 팀원 %명, 측정용 팀에 대한 실제 입장 요청 %건, 실제 팀에 대한 측정용 입장 요청 %건. 손으로 정리한 뒤 다시 돌린다',
            real_in_measurement, measurement_in_real, real_requests, measurement_requests;
    END IF;
END $$;

-- 측정용 팀을 batch개씩 지운다. 묶음마다 커밋해 트랜잭션이 길어지지 않게 한다.
-- CALL을 트랜잭션 블록 밖에서 불러야 안에서 COMMIT할 수 있다(cleanup.sql).
-- 팀 삭제는 1차 이후 기능이라 팀 행 하나로 모두 연쇄 삭제되지 않는다. 연쇄가 아닌 FK(명단 → 팀원, 영상 → 곡, 일정 → 연습실)가 있어
-- 묶음마다 영상(시청 기록, 스레드, 코멘트) → 공연(명단, 곡) → 일정(참여자) → 팀(팀원, 입장 요청, 연습실, 알림) 순서로 지운다.
CREATE PROCEDURE loadtest.delete_teams(batch INT) LANGUAGE plpgsql AS $$
DECLARE
    ids BIGINT[];
BEGIN
    LOOP
        SELECT array_agg(id) INTO ids FROM (
            SELECT t.id FROM loadtest.team t WHERE EXISTS (SELECT 1 FROM team WHERE team.id = t.id) ORDER BY t.id LIMIT batch
        ) next_batch;
        EXIT WHEN ids IS NULL;
        DELETE FROM practice_video WHERE performance_id IN (SELECT id FROM performance WHERE team_id = ANY (ids));
        DELETE FROM performance WHERE team_id = ANY (ids);
        DELETE FROM schedule WHERE team_id = ANY (ids);
        DELETE FROM team WHERE id = ANY (ids);
        COMMIT;
    END LOOP;
END $$;

-- 기준 시각. origin은 계정과 팀이 만들어진 시각(지난 주 수 + 1주 전)이다.
CREATE TEMP TABLE t0 AS
SELECT p.*, p.start_at - make_interval(days => p.weeks * 7 + 7) AS origin
FROM loadtest.params p;

-- 팀과 팀원

CREATE TEMP TABLE plan_team AS
SELECT nextval(pg_get_serial_sequence('team', 'id')) AS team_id, x.size
FROM (
    SELECT 1 AS kind, n, t0.univ_team_size AS size FROM t0 CROSS JOIN generate_series(1, t0.univ_teams) n
    UNION ALL
    SELECT 2, n, t0.hs_team_size FROM t0 CROSS JOIN generate_series(1, t0.hs_teams) n
    UNION ALL
    SELECT 3, n, t0.big_team_size FROM t0 CROSS JOIN generate_series(1, t0.big_teams) n
) x
ORDER BY x.kind, x.n;
ANALYZE plan_team;

-- idx 1은 팀장, idx 2는 두 번째 디렉터다.
CREATE TEMP TABLE plan_member AS
SELECT t.team_id, t.size, i AS idx, nextval(pg_get_serial_sequence('account', 'id')) AS account_id
FROM plan_team t CROSS JOIN generate_series(1, t.size) i;
CREATE INDEX ON plan_member (team_id, idx);
ANALYZE plan_member;

CREATE TEMP TABLE plan_lead AS
SELECT team_id,
       max(account_id) FILTER (WHERE idx = 1) AS leader,
       coalesce(max(account_id) FILTER (WHERE idx = 2), max(account_id) FILTER (WHERE idx = 1)) AS second
FROM plan_member
GROUP BY team_id;
ANALYZE plan_lead;

INSERT INTO account (id, name, created_at, updated_at) OVERRIDING SYSTEM VALUE
SELECT m.account_id, '측정사용자', t0.origin, t0.origin
FROM t0 CROSS JOIN plan_member m;

INSERT INTO loadtest.account (id) SELECT account_id FROM plan_member;
INSERT INTO loadtest.team (id) SELECT team_id FROM plan_team;

-- 초대 코드는 무작위(UUID의 앞 22자)이고 공개하지 않는다.
INSERT INTO team (id, name, description, invite_code, created_at, updated_at) OVERRIDING SYSTEM VALUE
SELECT t.team_id, '측정팀', NULL, substr(replace(gen_random_uuid()::text, '-', ''), 1, 22), t0.origin, t0.origin
FROM t0 CROSS JOIN plan_team t;

INSERT INTO team_member (team_id, account_id, role, generation, joined_at, updated_at)
SELECT m.team_id, m.account_id, CASE WHEN m.idx = 1 THEN 'LEADER' ELSE 'MEMBER' END, NULL, t0.origin, t0.origin
FROM t0 CROSS JOIN plan_member m;

-- 공연, 명단, 곡. 명단은 팀원 전부이고, 팀장(idx 1)과 idx 2가 디렉터다.

CREATE TEMP TABLE plan_perf AS
SELECT nextval(pg_get_serial_sequence('performance', 'id')) AS perf_id, t.team_id, t.size, k AS pidx
FROM t0 CROSS JOIN plan_team t CROSS JOIN generate_series(1, t0.performances_per_team) k;
ANALYZE plan_perf;

INSERT INTO performance (id, team_id, name, description, created_at, updated_at) OVERRIDING SYSTEM VALUE
SELECT pp.perf_id, pp.team_id, '측정 공연 ' || pp.pidx, NULL, t0.origin + interval '1 day', t0.origin + interval '1 day'
FROM t0 CROSS JOIN plan_perf pp;

INSERT INTO performance_member (performance_id, team_id, account_id, role, joined_at, updated_at)
SELECT pp.perf_id, pp.team_id, m.account_id, CASE WHEN m.idx <= 2 THEN 'DIRECTOR' ELSE 'MEMBER' END,
       t0.origin + interval '1 day', t0.origin + interval '1 day'
FROM t0 CROSS JOIN plan_perf pp JOIN plan_member m ON m.team_id = pp.team_id;

-- 곡의 담당은 홀수 곡이 팀장, 짝수 곡이 idx 2다.
CREATE TEMP TABLE plan_song AS
SELECT nextval(pg_get_serial_sequence('song', 'id')) AS song_id, pp.perf_id, s AS sidx,
       CASE WHEN s % 2 = 1 THEN l.leader ELSE l.second END AS director
FROM t0 CROSS JOIN plan_perf pp JOIN plan_lead l ON l.team_id = pp.team_id
CROSS JOIN generate_series(1, t0.songs_per_performance) s;
CREATE INDEX ON plan_song (perf_id, sidx);
ANALYZE plan_song;

INSERT INTO song (id, performance_id, director_account_id, name, created_at, updated_at, deleted_at) OVERRIDING SYSTEM VALUE
SELECT s.song_id, s.perf_id, s.director, '측정 곡 ' || s.sidx, t0.origin + interval '1 day', t0.origin + interval '1 day', NULL
FROM t0 CROSS JOIN plan_song s;

-- 연습 영상. 큰 팀의 공연부터 many_video_performances개는 영상이 많은 공연이다.
-- 올린 시각은 지난 주 수에 고르게 퍼지고, 가장 늦은 것도 측정 시작보다 앞선다.

CREATE TEMP TABLE plan_perf_videos AS
SELECT pp.perf_id, pp.team_id, pp.size,
       CASE WHEN row_number() OVER (ORDER BY pp.size DESC, pp.perf_id) <= t0.many_video_performances
            THEN t0.many_videos ELSE t0.videos_per_performance END AS cnt
FROM t0 CROSS JOIN plan_perf pp;

CREATE TEMP TABLE plan_video AS
SELECT nextval(pg_get_serial_sequence('practice_video', 'id')) AS video_id, v.perf_id, v.team_id, v.size, n AS vidx,
       t0.start_at - make_interval(mins => ((t0.weeks * 7 * 1440 - 60)::bigint * (v.cnt - n + 1) / v.cnt)::int) AS created_at
FROM t0 CROSS JOIN plan_perf_videos v CROSS JOIN generate_series(1, v.cnt) n;
ANALYZE plan_video;

INSERT INTO practice_video (id, performance_id, song_id, uploader_account_id, title, description, status, object_key,
                            content_type, file_size, play_count, upload_deadline, created_at, ready_at, updated_at)
SELECT v.video_id, v.perf_id, s.song_id, s.director, '측정 영상 ' || v.vidx, NULL, 'READY',
       'practice-videos/' || v.video_id || '/' || gen_random_uuid(), 'video/mp4', 104857600, v.size * 3,
       v.created_at + interval '6 hours', v.created_at, v.created_at + interval '5 minutes', v.created_at + interval '5 minutes'
FROM t0 CROSS JOIN plan_video v
JOIN plan_song s ON s.perf_id = v.perf_id AND s.sidx = ((v.vidx - 1) % t0.songs_per_performance) + 1;

-- 시청 기록: 명단의 약 90%.
INSERT INTO practice_video_view (video_id, account_id, viewed_at)
SELECT v.video_id, m.account_id, v.created_at + interval '5 minutes' + make_interval(secs => m.idx)
FROM plan_video v JOIN plan_member m ON m.team_id = v.team_id
WHERE (m.account_id + v.video_id) % 10 <> 0;

-- 스레드: 영상마다 2개. 코멘트: 스레드마다 2~3개(평균 2.5), 첫 코멘트는 스레드를 만든 사람이 쓴다.
CREATE TEMP TABLE plan_thread AS
SELECT nextval(pg_get_serial_sequence('practice_video_thread', 'id')) AS thread_id, v.video_id, v.team_id, v.size,
       v.created_at + interval '10 minutes' + make_interval(mins => k) AS created_at, k,
       ((v.video_id + k) % v.size)::int + 1 AS author_idx
FROM plan_video v CROSS JOIN generate_series(1, 2) k;
ANALYZE plan_thread;

INSERT INTO practice_video_thread (id, video_id, position_seconds, created_by_account_id, created_at) OVERRIDING SYSTEM VALUE
SELECT t.thread_id, t.video_id, t.k * 30, m.account_id, t.created_at
FROM plan_thread t JOIN plan_member m ON m.team_id = t.team_id AND m.idx = t.author_idx;

INSERT INTO practice_video_comment (thread_id, video_id, author_account_id, content, created_at)
SELECT t.thread_id, t.video_id, m.account_id, '측정 코멘트', t.created_at + make_interval(secs => c)
FROM plan_thread t
CROSS JOIN LATERAL generate_series(1, 2 + (t.thread_id % 2)::int) c
JOIN plan_member m ON m.team_id = t.team_id AND m.idx = ((t.author_idx + c - 2) % t.size) + 1;

-- 연습실

CREATE TEMP TABLE plan_room AS
SELECT nextval(pg_get_serial_sequence('practice_room', 'id')) AS room_id, t.team_id, r
FROM t0 CROSS JOIN plan_team t CROSS JOIN generate_series(1, t0.rooms_per_team) r;

INSERT INTO practice_room (id, team_id, name, address, password_encrypted, rental_fee, memo, created_at, updated_at, deleted_at)
OVERRIDING SYSTEM VALUE
SELECT r.room_id, r.team_id, '측정 연습실 ' || r.r, NULL, NULL, 20000, NULL, t0.origin, t0.origin, NULL
FROM t0 CROSS JOIN plan_room r;

-- 일정. 팀마다 지난 주 수 × 주당 일정 + 투표가 열린 일정 1개.
-- 지난 일정은 4개 중 1개가 투표를 받았고(정원 없음), 열린 일정은 측정 시작 3일 뒤에 하고 2일 뒤에 투표를 마감한다(정원 5).

CREATE TEMP TABLE plan_schedule AS
SELECT nextval(pg_get_serial_sequence('schedule', 'id')) AS schedule_id, t.team_id, n,
       n > t0.weeks * t0.schedules_per_week AS open,
       (n > t0.weeks * t0.schedules_per_week) OR n % 4 = 0 AS voting,
       CASE WHEN n > t0.weeks * t0.schedules_per_week THEN t0.start_at + interval '3 days'
            ELSE t0.start_at - make_interval(days => t0.weeks * 7) + make_interval(mins => (n - 1) * 10080 / t0.schedules_per_week)
       END AS start_at
FROM t0 CROSS JOIN plan_team t CROSS JOIN generate_series(1, t0.weeks * t0.schedules_per_week + 1) n;
ALTER TABLE plan_schedule ADD COLUMN vote_deadline TIMESTAMPTZ, ADD COLUMN created_at TIMESTAMPTZ;
UPDATE plan_schedule s
SET vote_deadline = CASE WHEN s.open THEN t0.start_at + interval '2 days' WHEN s.voting THEN s.start_at - interval '1 day' END,
    created_at = CASE WHEN s.open THEN t0.start_at - interval '1 day' ELSE s.start_at - interval '3 days' END
FROM t0;
ANALYZE plan_schedule;

INSERT INTO schedule (id, team_id, type, title, start_at, duration_minutes, end_at, practice_room_id, memo, voting_enabled,
                      vote_deadline, capacity, last_confirmed_arrived_at, created_at, updated_at) OVERRIDING SYSTEM VALUE
SELECT s.schedule_id, s.team_id, 'PRACTICE', '측정 연습', s.start_at, 120, s.start_at + interval '120 minutes', r.room_id,
       NULL, s.voting, s.vote_deadline, CASE WHEN s.open THEN 5 END, NULL, s.created_at, s.created_at
FROM plan_schedule s LEFT JOIN plan_room r ON r.team_id = s.team_id AND r.r = 1;

-- 참여자: 팀원 전부. 투표 일정은 팀장이 필수, 나머지는 선택이다.
-- 지난 투표 일정의 선택 참여자는 idx % 3에 따라 참여(1), 불참(2), 미투표(0)이고, 투표한 사람마다 처리가 끝난 투표 요청이 있다.
CREATE TEMP TABLE plan_participant AS
SELECT s.schedule_id, m.account_id, s.created_at,
       CASE WHEN s.voting AND m.idx > 1 THEN 'OPTIONAL' ELSE 'REQUIRED' END AS status,
       CASE WHEN s.voting AND NOT s.open AND m.idx > 1 THEN (CASE m.idx % 3 WHEN 1 THEN 'YES' WHEN 2 THEN 'NO' END) END AS vote,
       s.vote_deadline - interval '1 day' + make_interval(secs => m.idx) AS arrived_at
FROM plan_schedule s JOIN plan_member m ON m.team_id = s.team_id;

INSERT INTO schedule_participant (schedule_id, account_id, status, vote, voted_at, created_at, updated_at)
SELECT p.schedule_id, p.account_id, p.status, p.vote,
       CASE WHEN p.vote IS NOT NULL THEN p.arrived_at + interval '4 seconds' END,
       p.created_at,
       CASE WHEN p.vote IS NOT NULL THEN p.arrived_at + interval '4 seconds' ELSE p.created_at END
FROM plan_participant p;

INSERT INTO vote_request (schedule_id, account_id, choice, arrived_at, received_by, status, reason, reordered, created_at, processed_at)
SELECT p.schedule_id, p.account_id, p.vote, p.arrived_at, 'loadtest-seed', 'CONFIRMED', NULL, FALSE, p.arrived_at,
       p.arrived_at + interval '4 seconds'
FROM plan_participant p
WHERE p.vote IS NOT NULL;

-- 알림. 순번은 지난 주 수만큼 이어 매기고(주당 notifications_per_week건), 남은 행은 마지막 일주일치뿐이다.
-- 큰 팀의 계정부터 many_notification_accounts명은 마지막 일주일에 many_notifications건을 받았다.

CREATE TEMP TABLE plan_inbox AS
SELECT m.account_id, m.team_id, m.idx,
       CASE WHEN row_number() OVER (ORDER BY m.size DESC, m.account_id) <= t0.many_notification_accounts
            THEN t0.many_notifications ELSE t0.notifications_per_week END AS kept
FROM t0 CROSS JOIN plan_member m;
ALTER TABLE plan_inbox ADD COLUMN last_seq BIGINT;
UPDATE plan_inbox i SET last_seq = (t0.weeks - 1) * t0.notifications_per_week + i.kept FROM t0;
ANALYZE plan_inbox;

INSERT INTO notification (recipient_account_id, team_id, type, target_type, target_id, payload, created_at, seq, actor_account_id)
SELECT i.account_id, i.team_id, 'SCHEDULE_CREATED', 'SCHEDULE', s.schedule_id, '{}',
       t0.start_at - interval '7 days' + (j - 1) * (interval '7 days' / i.kept) + interval '1 second',
       i.last_seq - i.kept + j,
       CASE WHEN i.idx = 1 THEN l.second ELSE l.leader END
FROM t0 CROSS JOIN plan_inbox i
CROSS JOIN LATERAL generate_series(1, i.kept) j
JOIN plan_lead l ON l.team_id = i.team_id
JOIN plan_schedule s ON s.team_id = i.team_id AND s.open;

INSERT INTO notification_inbox (account_id, last_seq, seen_seq)
SELECT i.account_id, i.last_seq, greatest(i.last_seq - 2, 0)
FROM plan_inbox i;

INSERT INTO loadtest.meta (video_id_watermark) SELECT coalesce(max(id), 0) FROM practice_video;

COMMIT;

ANALYZE;

SELECT (SELECT count(*) FROM loadtest.team) AS teams, (SELECT count(*) FROM loadtest.account) AS accounts;
