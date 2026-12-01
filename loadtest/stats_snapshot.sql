-- 쿼리 통계 남기기. InternalDocs/Spec/13_LoadTest_spec.md의 "DB 쿼리 통계"와 "스크립트".
-- 측정 회차가 끝난 직후에 돌린다. stats_reset.sql로 비운 뒤부터 지금까지 이 DB에서 돈 쿼리 중 총 실행 시간 상위 top개를 남긴다.
--
-- 실행: psql -v ON_ERROR_STOP=1 -v out_dir=/out -v label=mixed-1300 [-v top=30] -f stats_snapshot.sql
-- - out_dir: 파일을 쓸 폴더. psql을 돌리는 쪽(클라이언트)의 경로다.
-- - label: 회차 이름. 파일 이름에 들어가 회차마다 파일이 따로 남는다.
-- - top: 남길 쿼리 수. 기본 30.
--
-- 내놓는 것
-- - pg_stat_statements_<label>.csv: 쿼리 하나가 한 줄. 총 시간 순이다. 쿼리 본문은 PostgreSQL이 값을 $1처럼 바꾼 모양이라 실제 값이 남지 않는다.
-- - pg_stat_statements_<label>_meta.csv: 비운 시각(stats_reset), 읽은 시각(snapshot_at), 보관 한도를 넘어 밀려난 횟수(dealloc).
--   dealloc이 0보다 크면 일부 쿼리의 통계가 빠진 것이다.

\set QUIET on
\set ON_ERROR_STOP on

\if :{?out_dir}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: out_dir 변수가 필요하다'; END $$;
\endif
\if :{?label}
\else
DO $$ BEGIN RAISE EXCEPTION 'loadtest: label 변수가 필요하다'; END $$;
\endif
\if :{?top}
\else
\set top 30
\endif

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements') THEN
        RAISE EXCEPTION 'loadtest: pg_stat_statements 확장이 없다. shared_preload_libraries에 넣고 CREATE EXTENSION pg_stat_statements를 먼저 한다';
    END IF;
END $$;

\set queries_file :out_dir '/pg_stat_statements_' :label '.csv'
\set meta_file :out_dir '/pg_stat_statements_' :label '_meta.csv'

-- 이 DB의 쿼리만 남긴다(통계는 서버 전체에 쌓인다). pg_stat_statements를 읽고 비우는 쿼리(이 스크립트와 stats_reset.sql)는 뺀다.
-- 같은 총 시간이면 queryid 순으로 정해 순위가 매번 같게 한다.
\o :queries_file
COPY (
    WITH stats AS (
        SELECT *
        FROM pg_stat_statements
        WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND query NOT ILIKE '%pg_stat_statements%'
    ),
    overall AS (
        SELECT sum(total_exec_time) AS total_exec_time FROM stats
    )
    SELECT row_number() OVER (ORDER BY s.total_exec_time DESC, s.queryid) AS rank,
           s.calls,
           round(s.total_exec_time::numeric, 3) AS total_ms,
           round(s.mean_exec_time::numeric, 3) AS mean_ms,
           round(s.max_exec_time::numeric, 3) AS max_ms,
           round(s.stddev_exec_time::numeric, 3) AS stddev_ms,
           round((100 * s.total_exec_time / NULLIF(o.total_exec_time, 0))::numeric, 2) AS share_pct,
           s.rows,
           s.shared_blks_hit,
           s.shared_blks_read,
           round((100.0 * s.shared_blks_hit / NULLIF(s.shared_blks_hit + s.shared_blks_read, 0))::numeric, 2) AS cache_hit_pct,
           s.queryid,
           s.query
    FROM stats s CROSS JOIN overall o
    ORDER BY s.total_exec_time DESC, s.queryid
    LIMIT :top
) TO STDOUT WITH (FORMAT csv, HEADER);
\o

-- 시각은 ISO 8601(시간대 포함)로 쓴다.
\o :meta_file
COPY (
    SELECT to_json(stats_reset) #>> '{}' AS stats_reset,
           to_json(now()) #>> '{}' AS snapshot_at,
           dealloc
    FROM pg_stat_statements_info
) TO STDOUT WITH (FORMAT csv, HEADER);
\o

\echo 'pg_stat_statements 통계를 남겼다:' :queries_file :meta_file
