// 계정과 대상 ID. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)"의 "계정 묶기".
// accounts.csv(account_id,team_id,team_role,refresh_token)와 targets.csv(team_id,performance_id,target_type,target_id)를
// 한 번만 읽어 모든 가상 사용자가 나눠 본다(SharedArray). 가상 사용자마다 복사하면 측정 규모(16.7만 계정)에서 메모리가 모자란다.
//
// 팀을 ID 순으로 세 목록으로 나눈다: 단체 연습 팀, 연결 팀, 나머지 팀. 비율은 설정의 teams.groupRatio, teams.streamRatio다.
// 역할(실행)마다 쓰는 목록이 다르고, 가상 사용자 v는 그 목록의 v번째를 쓴다. 실행마다 가상 사용자 번호가 1부터 따로 시작하므로
// 한 실행 안에서 계정이 겹치지 않는다.

import { SharedArray } from 'k6/data';
import exec from 'k6/execution';
import { config, dataDir } from './config.js';

function parseCsv(text) {
	const lines = text.split('\n').filter((line) => line.trim() !== '');
	const header = lines[0].split(',');
	return lines.slice(1).map((line) => {
		const values = line.split(',');
		const row = {};
		header.forEach((name, i) => {
			row[name] = values[i];
		});
		return row;
	});
}

/** 팀 목록. 팀 ID 순이다. 팀마다 팀원(계정 ID, 역할, 갱신 토큰)과 공연(영상, 곡), 투표가 열린 일정을 담는다. */
export const teams = new SharedArray('teams', () => {
	const byId = new Map();
	const teamOf = (teamId) => {
		if (!byId.has(teamId)) {
			byId.set(teamId, { id: teamId, members: [], performances: {}, openSchedules: [] });
		}
		return byId.get(teamId);
	};
	for (const row of parseCsv(open(`${dataDir}/accounts.csv`))) {
		teamOf(Number(row.team_id)).members.push({
			accountId: Number(row.account_id),
			role: row.team_role,
			refreshToken: row.refresh_token,
		});
	}
	for (const row of parseCsv(open(`${dataDir}/targets.csv`))) {
		const team = teamOf(Number(row.team_id));
		const targetId = Number(row.target_id);
		if (row.target_type === 'OPEN_SCHEDULE') {
			team.openSchedules.push(targetId);
			continue;
		}
		const performanceId = Number(row.performance_id);
		if (!team.performances[performanceId]) {
			team.performances[performanceId] = { id: performanceId, videos: [], songs: [], directors: [] };
		}
		const performance = team.performances[performanceId];
		if (row.target_type === 'VIDEO') performance.videos.push(targetId);
		if (row.target_type === 'SONG') performance.songs.push(targetId);
		if (row.target_type === 'DIRECTOR') performance.directors.push(targetId);
	}
	const list = [...byId.values()].sort((a, b) => a.id - b.id);
	for (const team of list) {
		team.members.sort((a, b) => a.accountId - b.accountId);
		team.performances = Object.values(team.performances).sort((a, b) => a.id - b.id);
		for (const performance of team.performances) {
			performance.songs.sort((a, b) => a - b);
		}
	}
	return list;
});

/** 팀 ID 순으로 나눈 세 목록의 팀 번호(teams의 인덱스) 범위. */
function teamRanges() {
	const total = teams.length;
	const groupCount = Math.floor(total * config.teams.groupRatio);
	const streamCount = Math.floor(total * config.teams.streamRatio);
	return {
		group: [0, groupCount],
		stream: [groupCount, groupCount + streamCount],
		individual: [groupCount + streamCount, total],
	};
}

function range([from, to]) {
	const result = [];
	for (let i = from; i < to; i++) result.push(i);
	return result;
}

/** 단체 연습 목록: 팀 번호. */
export const groupTeams = new SharedArray('groupTeams', () => range(teamRanges().group));

/**
 * 단체 연습 팀의 가장 큰 인원과 평균 인원. 한 번만 센다. 가상 사용자를 만들 때마다 teams를 훑으면 읽을 때마다 팀 하나를 다시 풀어야
 * 해서, 측정 규모(단체 연습 팀 4,053개)에서는 가상 사용자 3,200명을 만드는 데 수십 분이 걸린다(13 spec의 "밤 측정").
 */
export const groupTeamStats = new SharedArray('groupTeamStats', () => {
	let largest = 1;
	let total = 0;
	for (let i = 0; i < groupTeams.length; i++) {
		const size = teams[groupTeams[i]].members.length;
		largest = Math.max(largest, size);
		total += size;
	}
	return [{ largest, average: groupTeams.length === 0 ? 1 : total / groupTeams.length }];
});

/** 연결 팀 번호. 관리(F4)도 이 팀에서 돈다. */
export const streamTeams = new SharedArray('streamTeams', () => range(teamRanges().stream));

/** 개인 흐름 목록: 나머지 팀의 팀원. */
export const individualAccounts = new SharedArray('individualAccounts', () =>
	range(teamRanges().individual).flatMap((teamIndex) =>
		teams[teamIndex].members.map((member, memberIndex) => ({ teamIndex, memberIndex }))),
);

/** 연결 목록: 연결 팀의 팀장이 아닌 팀원. */
export const streamAccounts = new SharedArray('streamAccounts', () =>
	range(teamRanges().stream).flatMap((teamIndex) =>
		teams[teamIndex].members
			.map((member, memberIndex) => ({ teamIndex, memberIndex, role: member.role }))
			.filter((entry) => entry.role !== 'LEADER')
			.map(({ teamIndex: t, memberIndex: m }) => ({ teamIndex: t, memberIndex: m }))),
);

/** 관리 목록: 연결 팀의 팀장. 팀장은 공연의 디렉터이고 홀수 번째 곡의 담당이다(seed.sql). */
export const managerAccounts = new SharedArray('managerAccounts', () =>
	range(teamRanges().stream).flatMap((teamIndex) =>
		teams[teamIndex].members
			.map((member, memberIndex) => ({ teamIndex, memberIndex, role: member.role }))
			.filter((entry) => entry.role === 'LEADER')
			.map(({ teamIndex: t, memberIndex: m }) => ({ teamIndex: t, memberIndex: m }))),
);

/** 이 가상 사용자가 목록에서 맡는 것. 가상 사용자 v는 v번째다. 목록이 모자라면 오류로 멈춘다(계정이 겹치면 측정이 깨진다). */
export function slotOf(list, listName) {
	const index = exec.vu.idInTest - 1;
	if (index >= list.length) {
		exec.test.abort(`${listName} 목록이 모자란다: 가상 사용자 ${exec.vu.idInTest}번에게 줄 것이 없다(목록 ${list.length}개)`);
	}
	return list[index];
}

/** 실행이 쓸 가상 사용자 최대 수가 목록보다 많으면 시작 전에 멈춘다. */
export function requireListSize(list, listName, maxVus) {
	if (maxVus > list.length) {
		throw new Error(`${listName} 목록(${list.length}개)이 가상 사용자 최대 수(${maxVus})보다 적다. 설정의 teams 비율이나 가상 사용자 수를 고친다`);
	}
}
