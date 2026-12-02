import { Section } from '../ui/Section';
import type { TeamInfo } from './teamApi';
import styles from './team.module.css';

/** 팀 정보: 이름, 소개(없으면 줄을 두지 않는다, 줄바꿈 유지), "팀원 12명 · 나는 팀장" */
export function TeamInfoSection({ team, memberCount }: { team: TeamInfo; memberCount: number }) {
  return (
    <Section label="팀 정보">
      <h2 className={styles.teamName}>{team.name}</h2>
      {team.description && <p className={styles.teamDescription}>{team.description}</p>}
      <p className={styles.teamMeta}>
        팀원 {memberCount}명 · 나는 {team.myRole === 'LEADER' ? '팀장' : '팀원'}
      </p>
    </Section>
  );
}
