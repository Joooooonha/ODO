import { useQuery } from '@tanstack/react-query';
import { MyInfoSection } from '../account/MyInfoSection';
import { useSession } from '../auth/session';
import { formatMonthDay } from '../time/format';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { myJoinRequestsQuery, useCancelJoinRequest } from './teamApi';
import styles from './team.module.css';

/**
 * 팀이 없을 때(/teams). 02_TeamSpace_spec.md 화면 섹션의 "팀이 없을 때".
 * 안내, 대기 중인 입장 요청(있을 때만), 내 정보, 아래 고정 "팀 만들기".
 */
export function NoTeamScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const requests = useQuery({ ...myJoinRequestsQuery, enabled: signedIn });
  const cancel = useCancelJoinRequest();

  return (
    <section data-testid="screen-no-team">
      {/* 회색 바탕 화면이라 PC에서는 내용 맨 앞(맨 위 오른쪽)에 둔다 */}
      <BottomAction screen="gray">
        <ButtonLink variant="primary" href="/teams/new">
          팀 만들기
        </ButtonLink>
      </BottomAction>
      <div className={styles.stack}>
        <Section label="안내">
          <h1 className={styles.guideTitle}>아직 속한 팀이 없어요</h1>
          <p className={styles.guideText}>팀장에게 초대 링크를 받아 열거나, 새 팀을 만들어 보세요</p>
        </Section>
        {requests.isError ? (
          <Section label="대기 중인 입장 요청">
            <LoadFailed error={requests.error} onRetry={() => requests.refetch()} />
          </Section>
        ) : (
          requests.data &&
          requests.data.length > 0 && (
            <Section title="대기 중인 입장 요청">
              {requests.data.map((request) => (
                <ListRow
                  key={request.requestId}
                  title={request.teamName}
                  description={`${formatMonthDay(request.requestedAt)} 요청 · 승인을 기다리는 중`}
                  trailing={
                    <Button
                      variant="secondary"
                      size="small"
                      aria-label={`${request.teamName} 입장 요청 취소`}
                      pending={cancel.isPending && cancel.variables === request.requestId}
                      onClick={() => cancel.mutate(request.requestId)}
                    >
                      취소
                    </Button>
                  }
                />
              ))}
            </Section>
          )
        )}
        <MyInfoSection />
      </div>
    </section>
  );
}
