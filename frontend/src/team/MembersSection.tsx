import { Avatar } from '../ui/Avatar';
import { ListRow } from '../ui/ListRow';
import { Section } from '../ui/Section';
import { StatusChip } from '../ui/StatusChip';
import { memberLabel, type TeamMember } from './teamApi';

/** 팀원 N: 팀원 목록 API의 순서(팀장 먼저, 그다음 들어온 순서) */
export function MembersSection({ members }: { members: TeamMember[] }) {
  return (
    <Section title="팀원" count={members.length}>
      {members.map((member) => (
        <ListRow
          key={member.accountId}
          leading={<Avatar name={member.name} />}
          title={memberLabel(member)}
          trailing={member.role === 'LEADER' ? <StatusChip>팀장</StatusChip> : undefined}
        />
      ))}
    </Section>
  );
}
