-- 측정 데이터 지우기 준비. InternalDocs/Spec/13_LoadTest_spec.md의 "지우는 순서" 1~3단계.
--
-- 실행: psql -v ON_ERROR_STOP=1 -v out_dir=/out -f cleanup_prepare.sql
-- 1. 섞임 확인. 실제 계정과 측정용 팀이 섞여 있으면 'loadtest mixed' 오류로 멈춘다.
-- 2. 결과 뽑기: vote_requests.csv(측정용 계정의 투표 요청 전체. 역전과 처리 지연 분석용).
-- 3. R2 키 목록: r2_keys.txt(측정 중에 올린 측정용 영상의 객체 키, 한 줄에 하나).
--    미리 넣은 영상은 파일이 없으므로 넣은 뒤의 마지막 영상 ID보다 큰 것만 담는다.
-- 이 스크립트는 아무것도 지우지 않는다. 실행 작업이 r2_keys.txt로 R2 파일을 지운 뒤 cleanup.sql을 돌린다.

\set QUIET on
\set ON_ERROR_STOP on

\if :{?out_dir}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: out_dir 변수가 필요하다'; END $$;
\endif

SELECT loadtest.check_not_mixed();

\set votes_file :out_dir '/vote_requests.csv'
\o :votes_file
COPY (
    SELECT vr.id, vr.schedule_id, vr.account_id, vr.choice, vr.arrived_at, vr.received_by, vr.status, vr.reason,
           vr.reordered, vr.created_at, vr.processed_at
    FROM vote_request vr
    WHERE vr.account_id IN (SELECT id FROM loadtest.account)
    ORDER BY vr.id
) TO STDOUT WITH (FORMAT csv, HEADER);
\o

\set keys_file :out_dir '/r2_keys.txt'
\o :keys_file
COPY (
    SELECT v.object_key
    FROM practice_video v JOIN performance p ON p.id = v.performance_id
    WHERE p.team_id IN (SELECT id FROM loadtest.team)
      AND v.id > (SELECT video_id_watermark FROM loadtest.meta)
    ORDER BY v.id
) TO STDOUT;
\o
