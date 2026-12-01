package com.odo.loadtest;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 쿼리 통계 스크립트(`loadtest/stats_reset.sql`, `loadtest/stats_snapshot.sql`)의 검증. 13_LoadTest_spec.md의 "검증 테스트" S1~S6.
 * pg_stat_statements를 미리 불러온 PostgreSQL 컨테이너를 이 테스트만 따로 띄운다(공용 테스트 컨테이너는 그대로 둔다).
 * 앱은 띄우지 않는다. 컨테이너 안의 psql로 스크립트와 쿼리를 돌린다.
 */
@Testcontainers
class LoadTestStatsScriptIntegrationTest {

	private static final Path SCRIPTS = Path.of("..", "loadtest");

	private static final String CONTAINER_DIR = "/tmp/loadtest";

	private static final String OUT_DIR = CONTAINER_DIR + "/out";

	/** 확장을 만든 측정 대상 DB. */
	private static final String DB = "odo";

	/** 같은 서버의 다른 DB. 스냅숏에 들어가면 안 된다. */
	private static final String OTHER_DB = "otherdb";

	/** 확장을 만들지 않은 DB. */
	private static final String NO_EXTENSION_DB = "noext";

	private static final List<String> COLUMNS = List.of("rank", "calls", "total_ms", "mean_ms", "max_ms", "stddev_ms",
			"share_pct", "rows", "shared_blks_hit", "shared_blks_read", "cache_hit_pct", "queryid", "query");

	@Container
	static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17"))
		.withDatabaseName(DB)
		.withCommand("postgres", "-c", "shared_preload_libraries=pg_stat_statements");

	@BeforeAll
	static void createDatabases() throws Exception {
		sql(DB, "CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
		sql(DB, "CREATE TABLE IF NOT EXISTS member (id BIGINT PRIMARY KEY, name TEXT NOT NULL)");
		sql(DB, "INSERT INTO member SELECT g, 'name-' || g FROM generate_series(1, 2000) g ON CONFLICT DO NOTHING");
		sql(DB, "CREATE TABLE IF NOT EXISTS before_reset_marker (id INT)");
		sql(DB, "CREATE DATABASE " + OTHER_DB);
		sql(OTHER_DB, "CREATE TABLE other_db_marker (id INT)");
		sql(DB, "CREATE DATABASE " + NO_EXTENSION_DB);
	}

	@Test
	@DisplayName("S1. 확장이 없으면 stats_reset.sql이 확장이 없다는 오류로 멈춘다")
	void resetFailsWithoutExtension() throws Exception {
		ExecResult result = psql(NO_EXTENSION_DB, "stats_reset.sql", Map.of());

		assertThat(result.getExitCode()).isNotZero();
		assertThat(result.getStderr()).contains("pg_stat_statements 확장이 없다");
	}

	@Test
	@DisplayName("S2. 비우기 전에 돈 쿼리의 통계가 비운 뒤에는 없다")
	void resetClearsEarlierStatistics() throws Exception {
		sql(DB, "SELECT count(*) FROM before_reset_marker");
		assertThat(statementsMentioning("before_reset_marker")).as("비우기 전").isPositive();

		assertSucceeded(psql(DB, "stats_reset.sql", Map.of()));

		assertThat(statementsMentioning("before_reset_marker")).as("비운 뒤").isZero();
	}

	@Test
	@DisplayName("S3. 칸이 정한 순서대로이고, 총 시간 내림차순이며, top개를 넘지 않는다")
	void snapshotShapeAndOrder() throws Exception {
		assertSucceeded(psql(DB, "stats_reset.sql", Map.of()));
		for (int i = 0; i < 5; i++) {
			sql(DB, "SELECT count(*) FROM member WHERE name LIKE 'name-1%'");
			sql(DB, "SELECT id FROM member WHERE id = " + (i + 1));
			sql(DB, "SELECT max(id) FROM member");
			sql(DB, "SELECT pg_sleep(0.01)");
		}

		assertSucceeded(snapshot("shape", 3));

		List<List<String>> rows = csv(readOut("pg_stat_statements_shape.csv"));
		assertThat(rows.get(0)).containsExactlyElementsOf(COLUMNS);
		List<List<String>> data = rows.subList(1, rows.size());
		assertThat(data).hasSizeBetween(1, 3);
		List<Double> totals = data.stream().map(row -> Double.parseDouble(row.get(2))).toList();
		assertThat(totals).isSortedAccordingTo((a, b) -> Double.compare(b, a));
		List<String> ranks = data.stream().map(row -> row.get(0)).toList();
		assertThat(ranks).containsExactlyElementsOf(
				IntStream.rangeClosed(1, data.size()).mapToObj(String::valueOf).toList());
	}

	@Test
	@DisplayName("S4. 다른 DB의 쿼리와 pg_stat_statements를 읽고 비우는 쿼리가 없다")
	void snapshotExcludesOtherDatabasesAndItself() throws Exception {
		assertSucceeded(psql(DB, "stats_reset.sql", Map.of()));
		sql(DB, "SELECT count(*) FROM member");
		sql(OTHER_DB, "SELECT count(*) FROM other_db_marker");

		assertSucceeded(snapshot("scope", 30));

		List<String> queries = queryColumn(readOut("pg_stat_statements_scope.csv"));
		assertThat(queries).anyMatch(query -> query.contains("member"));
		assertThat(queries).noneMatch(query -> query.contains("other_db_marker"));
		assertThat(queries).noneMatch(query -> query.contains("pg_stat_statements"));
	}

	@Test
	@DisplayName("S5. 메타 파일의 stats_reset이 비우기를 돌린 뒤의 시각이고, snapshot_at과 dealloc이 있다")
	void metaFile() throws Exception {
		OffsetDateTime beforeReset = OffsetDateTime.parse(sql(DB, "SELECT to_json(now())#>>'{}'").strip());
		assertSucceeded(psql(DB, "stats_reset.sql", Map.of()));
		sql(DB, "SELECT count(*) FROM member");

		assertSucceeded(snapshot("run1", 30));

		List<List<String>> rows = csv(readOut("pg_stat_statements_run1_meta.csv"));
		assertThat(rows.get(0)).containsExactly("stats_reset", "snapshot_at", "dealloc");
		assertThat(rows).hasSize(2);
		OffsetDateTime statsReset = OffsetDateTime.parse(rows.get(1).get(0));
		OffsetDateTime snapshotAt = OffsetDateTime.parse(rows.get(1).get(1));
		assertThat(statsReset).isAfterOrEqualTo(beforeReset);
		assertThat(snapshotAt).isAfterOrEqualTo(statsReset);
		assertThat(Long.parseLong(rows.get(1).get(2))).isNotNegative();
	}

	@Test
	@DisplayName("S6. 쿼리에 넣은 문자열 값이 파일에 남지 않는다")
	void literalValuesAreNotWritten() throws Exception {
		assertSucceeded(psql(DB, "stats_reset.sql", Map.of()));
		sql(DB, "SELECT count(*) FROM member WHERE name = 'secret-literal-value'");

		assertSucceeded(snapshot("literal", 30));

		String file = readOut("pg_stat_statements_literal.csv");
		assertThat(queryColumn(file)).anyMatch(query -> query.contains("member"));
		assertThat(file).doesNotContain("secret-literal-value");
	}

	private ExecResult snapshot(String label, int top) throws Exception {
		Map<String, String> vars = new LinkedHashMap<>();
		vars.put("out_dir", OUT_DIR);
		vars.put("label", label);
		vars.put("top", String.valueOf(top));
		postgres.execInContainer("mkdir", "-p", OUT_DIR);
		return psql(DB, "stats_snapshot.sql", vars);
	}

	/** 쿼리 본문에 text가 들어간 통계 행 수. */
	private static long statementsMentioning(String text) throws Exception {
		return Long.parseLong(sql(DB, "SELECT count(*) FROM pg_stat_statements WHERE query LIKE '%" + text
				+ "%' AND query NOT LIKE '%pg_stat_statements%'").strip());
	}

	/** 컨테이너 안의 psql로 스크립트를 돌린다. 오류가 나면 그 자리에서 멈춘다(ON_ERROR_STOP). */
	private static ExecResult psql(String db, String script, Map<String, String> vars) throws Exception {
		// 없는 파일을 넘기면 Testcontainers가 조용히 넘어가고 psql이 0으로 끝나므로 먼저 확인한다
		assertThat(SCRIPTS.resolve(script)).as("스크립트 " + script).isRegularFile();
		postgres.copyFileToContainer(MountableFile.forHostPath(SCRIPTS.resolve(script)), CONTAINER_DIR + "/" + script);
		List<String> command = new ArrayList<>(
				List.of("psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", postgres.getUsername(), "-d", db));
		vars.forEach((name, value) -> {
			command.add("-v");
			command.add(name + "=" + value);
		});
		command.add("-f");
		command.add(CONTAINER_DIR + "/" + script);
		return postgres.execInContainer(command.toArray(String[]::new));
	}

	/** 쿼리 하나를 돌리고 결과를 값만(-At) 돌려준다. 실패하면 테스트를 멈춘다. */
	private static String sql(String db, String statement) throws Exception {
		ExecResult result = postgres.execInContainer("psql", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-U",
				postgres.getUsername(), "-d", db, "-c", statement);
		assertSucceeded(result);
		return result.getStdout();
	}

	private static void assertSucceeded(ExecResult result) {
		assertThat(result.getExitCode()).as(result.getStderr()).isZero();
	}

	private static String readOut(String file) {
		return postgres.copyFileFromContainer(OUT_DIR + "/" + file,
				in -> new String(in.readAllBytes(), StandardCharsets.UTF_8));
	}

	private static List<String> queryColumn(String file) {
		List<List<String>> rows = csv(file);
		int index = rows.get(0).indexOf("query");
		return rows.subList(1, rows.size()).stream().map(row -> row.get(index)).toList();
	}

	/** COPY ... CSV HEADER의 출력을 읽는다. 큰따옴표로 감싼 칸 안의 쉼표, 줄바꿈, 겹친 큰따옴표를 처리한다. */
	private static List<List<String>> csv(String text) {
		List<List<String>> rows = new ArrayList<>();
		List<String> row = new ArrayList<>();
		StringBuilder field = new StringBuilder();
		boolean quoted = false;
		for (int i = 0; i < text.length(); i++) {
			char c = text.charAt(i);
			if (quoted) {
				if (c == '"' && i + 1 < text.length() && text.charAt(i + 1) == '"') {
					field.append('"');
					i++;
				}
				else if (c == '"') {
					quoted = false;
				}
				else {
					field.append(c);
				}
			}
			else if (c == '"') {
				quoted = true;
			}
			else if (c == ',') {
				row.add(field.toString());
				field.setLength(0);
			}
			else if (c == '\n') {
				row.add(field.toString());
				field.setLength(0);
				rows.add(row);
				row = new ArrayList<>();
			}
			else if (c != '\r') {
				field.append(c);
			}
		}
		if (field.length() > 0 || !row.isEmpty()) {
			row.add(field.toString());
			rows.add(row);
		}
		return rows;
	}

}
