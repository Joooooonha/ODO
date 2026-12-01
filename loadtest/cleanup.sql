-- 측정 데이터 지우기. InternalDocs/Spec/13_LoadTest_spec.md의 "지우는 순서" 4~8단계.
-- cleanup_prepare.sql을 돌리고, 실행 작업이 r2_keys.txt로 R2 파일을 지운 뒤에 돌린다.
--
-- 실행: psql -v ON_ERROR_STOP=1 -f cleanup.sql
-- 트랜잭션 블록 안에서 돌리지 않는다. 팀을 묶음마다 커밋하며 지우고, VACUUM은 트랜잭션 밖에서만 돈다.

\set QUIET on
\set ON_ERROR_STOP on

-- 섞여 있으면 여기서 멈추고 아무것도 바꾸지 않는다.
SELECT loadtest.check_not_mixed();

-- 단계마다 걸린 시간을 출력한다.
\timing on

-- 임시 인덱스. 부모 행을 지울 때마다 PostgreSQL은 그 행을 가리키는 자식 행이 있는지 찾는다(FK 확인과 연쇄 삭제).
-- 아래 칼럼에는 인덱스가 없거나 조건이 붙은 부분 인덱스뿐이라 매번 테이블 전체를 훑는다. 측정 규모에서는 지우기가 몇 시간이 된다(PR #20 리뷰).
-- 운영 기능의 삭제 경로에는 필요 없는 인덱스라(1차에는 팀 삭제와 탈퇴가 없다) 지우는 동안만 두고 끝에 없앤다.
-- CONCURRENTLY로 만들어 실제 사용자의 쓰기를 막지 않는다. 지난 실행이 남긴 실패한(invalid) 인덱스는 먼저 지운다.
SELECT format('DROP INDEX CONCURRENTLY IF EXISTS %s', i.indexrelid::regclass)
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
WHERE c.relname LIKE 'loadtest\_tmp\_%' AND NOT i.indisvalid
\gexec
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_video_performance ON practice_video (performance_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_video_song ON practice_video (song_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_video_uploader ON practice_video (uploader_account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_song_performance ON song (performance_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_song_director ON song (director_account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_join_request_team ON join_request (team_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_join_request_account ON join_request (account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_room_team ON practice_room (team_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_schedule_room ON schedule (practice_room_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_notification_team ON notification (team_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_notification_actor ON notification (actor_account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_vote_request_account ON vote_request (account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_refresh_token_account ON refresh_token (account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_performance_member_account ON performance_member (account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_view_account ON practice_video_view (account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_thread_account ON practice_video_thread (created_by_account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_comment_account ON practice_video_comment (author_account_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS loadtest_tmp_participant_account ON schedule_participant (account_id);

-- 4. 팀을 100개씩 지운다. 묶음마다 영상 → 공연 → 일정 → 팀 순서다(loadtest.delete_teams의 주석).
-- 팀원, 입장 요청, 공연, 명단, 곡, 영상, 시청 기록, 코멘트, 일정, 참여자, 연습실, 알림이 지워진다.
CALL loadtest.delete_teams(100);

-- 5. 팀 연쇄 삭제로 지워지지 않는, 계정에 붙은 행.
-- 투표 요청은 일정이 지워져도 남도록 일정에 FK를 걸지 않았다.
DELETE FROM vote_request WHERE account_id IN (SELECT id FROM loadtest.account);
DELETE FROM notification WHERE recipient_account_id IN (SELECT id FROM loadtest.account);
DELETE FROM notification_inbox WHERE account_id IN (SELECT id FROM loadtest.account);
DELETE FROM refresh_token WHERE account_id IN (SELECT id FROM loadtest.account);
DELETE FROM social_login WHERE account_id IN (SELECT id FROM loadtest.account);
DELETE FROM join_request WHERE account_id IN (SELECT id FROM loadtest.account);

-- 6. 계정. 남은 참조가 있으면 FK 오류로 멈춘다.
DELETE FROM account WHERE id IN (SELECT id FROM loadtest.account);

-- 8. 확인: 측정용 계정과 팀을 가리키는 행이 0이다.
DO $$
DECLARE
    leftover BIGINT;
BEGIN
    SELECT (SELECT count(*) FROM account WHERE id IN (SELECT id FROM loadtest.account))
         + (SELECT count(*) FROM team WHERE id IN (SELECT id FROM loadtest.team))
         + (SELECT count(*) FROM vote_request WHERE account_id IN (SELECT id FROM loadtest.account))
         + (SELECT count(*) FROM notification WHERE recipient_account_id IN (SELECT id FROM loadtest.account)
              OR actor_account_id IN (SELECT id FROM loadtest.account))
         + (SELECT count(*) FROM notification_inbox WHERE account_id IN (SELECT id FROM loadtest.account))
         + (SELECT count(*) FROM refresh_token WHERE account_id IN (SELECT id FROM loadtest.account))
    INTO leftover;
    IF leftover > 0 THEN
        RAISE EXCEPTION 'loadtest leftover: 측정용 계정이나 팀을 가리키는 행 %건이 남았다', leftover;
    END IF;
END $$;

-- 실제 데이터의 행 수를 넣기 전과 나란히 보여 준다. 실제 사용자가 측정 중에 쓴 만큼은 달라질 수 있다.
\pset footer off
SELECT r.table_name, r.row_count AS before_seed, now_counts.row_count AS after_cleanup,
       now_counts.row_count - r.row_count AS difference
FROM loadtest.real_counts r
JOIN (VALUES ('account', (SELECT count(*) FROM account)),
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
             ('notification_inbox', (SELECT count(*) FROM notification_inbox))) AS now_counts (table_name, row_count)
  ON now_counts.table_name = r.table_name
ORDER BY r.table_name;

-- 6(이어서). 표시와 기록, 임시 인덱스를 지운다. 지난 실행이 남긴 것도 이름으로 찾아 함께 지운다.
DROP SCHEMA loadtest CASCADE;
SELECT format('DROP INDEX CONCURRENTLY IF EXISTS %s', i.indexrelid::regclass)
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
WHERE c.relname LIKE 'loadtest\_tmp\_%'
\gexec

-- 7. 지운 공간을 정리하고 통계를 실제 데이터 기준으로 되돌린다.
VACUUM ANALYZE;
