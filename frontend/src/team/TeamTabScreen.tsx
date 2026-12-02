import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { MyInfoSection } from '../account/MyInfoSection';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { InviteLinkSection } from './InviteLinkSection';
import { JoinRequestsSection } from './JoinRequestsSection';
import { MembersSection } from './MembersSection';
import { PracticeRoomsRow } from './PracticeRoomsRow';
import { membersQuery, teamQuery } from './teamApi';
import { TeamInfoSection } from './TeamInfoSection';
import styles from './team.module.css';

/**
 * 팀 탭. 02_TeamSpace_spec.md 화면 섹션의 "팀 탭".
 * 묶음 순서: 팀 정보, 입장 요청(팀장), 초대 링크(팀장), 팀원, 연습실, 내 정보
 */
export function TeamTabScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  // 로그아웃하면 조회하는 부분을 내려, 비운 서버 데이터가 다시 생기지 않게 한다(끄기만 해도 빈 조회가 만들어진다)
  return (
    <section data-testid="screen-team" className={styles.teamTab}>
      {signedIn && <TeamTabContent />}
    </section>
  );
}

function TeamTabContent() {
  const teamId = Number(useParams({ strict: false }).teamId);
  const accountId = useSession((state) => state.accountId);
  const team = useQuery(teamQuery(teamId));
  const members = useQuery(membersQuery(teamId));
  const loading = team.isPending || members.isPending;
  const showSkeleton = useDelayedVisible(loading && !team.isError && !members.isError);

  const missing = team.error instanceof ApiError && team.error.code === 'TEAM_NOT_FOUND';
  const failed = team.isError ? team : members.isError ? members : null;

  let content;
  if (missing) {
    content = <Missing title="찾을 수 없는 팀이에요" back={{ label: '홈으로', href: '/' }} />;
  } else if (failed) {
    content = (
      <LoadFailed error={failed.error} onRetry={() => Promise.all([team.refetch(), members.refetch()])} level={2} />
    );
  } else if (team.data && members.data) {
    const isLeader = team.data.myRole === 'LEADER';
    const me = members.data.find((member) => member.accountId === accountId);
    content = (
      <div className={styles.stack}>
        <TeamInfoSection team={team.data} memberCount={members.data.length} />
        {isLeader && <JoinRequestsSection teamId={teamId} />}
        {isLeader && <InviteLinkSection teamId={teamId} />}
        <MembersSection members={members.data} />
        <PracticeRoomsRow teamId={teamId} />
        <MyInfoSection team={{ teamId, generation: me?.generation ?? null }} />
      </div>
    );
  } else {
    content = showSkeleton && (
      <Skeleton>
        <div className={styles.stack}>
          {[0, 1, 2, 3].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={56} />
            </Section>
          ))}
        </div>
      </Skeleton>
    );
  }

  return <>{content}</>;
}
