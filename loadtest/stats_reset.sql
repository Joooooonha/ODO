-- 쿼리 통계 비우기. InternalDocs/Spec/13_LoadTest_spec.md의 "DB 쿼리 통계"와 "스크립트".
-- 측정 회차마다 직전에 돌리고, 끝난 직후 stats_snapshot.sql로 읽는다. 그러면 파일에 그 회차의 쿼리만 남는다.
--
-- 실행: psql -v ON_ERROR_STOP=1 -f stats_reset.sql
-- 통계를 비우려면 권한이 필요하다. RDS에서는 관리자 사용자(rds_superuser)로 돌린다.

\set QUIET on
\set ON_ERROR_STOP on

-- 확장 없이 측정을 시작하면 끝난 뒤에야 통계가 없다는 것을 알게 되므로 여기서 멈춘다.
-- 확인은 DO 블록으로 한다. 블록 본문은 값이 바뀌지 않은 채 기록되어 스냅숏이 이름으로 걸러 낸다.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements') THEN
        RAISE EXCEPTION 'loadtest: pg_stat_statements 확장이 없다. shared_preload_libraries에 넣고 CREATE EXTENSION pg_stat_statements를 먼저 한다';
    END IF;
END $$;

-- 인자 없이 부르면 모든 DB의 통계와 pg_stat_statements_info(stats_reset, dealloc)를 함께 비운다.
SELECT pg_stat_statements_reset() AS reset_at \gset
\echo 'pg_stat_statements 통계를 비웠다:' :reset_at
