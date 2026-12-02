import { useSession } from '../auth/session';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../api/errorMessage';
import { ApiError } from '../api/http';
import { formatElapsed } from '../time/format';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { LoadFailed } from '../ui/LoadFailed';
import { ListRow } from '../ui/ListRow';
import { Section } from '../ui/Section';
import { showToast } from '../ui/toast';
import {
  approveRequest,
  membersQuery,
  memberLabel,
  rejectRequest,
  teamJoinRequestsQuery,
  type PendingRequest,
  type TeamMember,
} from './teamApi';
import styles from './team.module.css';

function isGone(error: unknown) {
  return error instanceof ApiError && (error.code === 'REQUEST_NOT_PENDING' || error.code === 'REQUEST_NOT_FOUND');
}

/**
 * 입장 요청 N(팀장, 대기 중인 요청이 있을 때만). 승인과 거절은 확인 없이 바로 한다(거절된 사람은 다시 요청할 수 있다).
 * 승인하면 그 행을 빼고 팀원 끝에 넣는다.
 */
export function JoinRequestsSection({ teamId }: { teamId: number }) {
  const queryClient = useQueryClient();
  const signedIn = useSession((state) => state.status === 'authenticated');
  const requests = useQuery({ ...teamJoinRequestsQuery(teamId), enabled: signedIn });

  function removeFromList(requestId: number) {
    queryClient.setQueryData<PendingRequest[]>(teamJoinRequestsQuery(teamId).queryKey, (list) =>
      list?.filter((item) => item.requestId !== requestId),
    );
  }

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: teamJoinRequestsQuery(teamId).queryKey });
    void queryClient.invalidateQueries({ queryKey: membersQuery(teamId).queryKey });
  }

  const approve = useMutation({
    mutationFn: (request: PendingRequest) => approveRequest(teamId, request.requestId),
    onSuccess: (member, request) => {
      removeFromList(request.requestId);
      queryClient.setQueryData<TeamMember[]>(membersQuery(teamId).queryKey, (list) => [...(list ?? []), member]);
      showToast(`${request.name}님을 팀원으로 받았어요`);
    },
    onError: (error) => {
      if (isGone(error)) {
        showToast('이미 처리된 요청이에요');
        refresh();
      } else if (error instanceof ApiError && error.code === 'ALREADY_MEMBER') {
        showToast('이미 팀원이에요. 거절해서 정리해 주세요');
      } else {
        showToast(errorMessage(error));
      }
    },
  });

  const reject = useMutation({
    mutationFn: (request: PendingRequest) => rejectRequest(teamId, request.requestId),
    onSuccess: (_, request) => {
      removeFromList(request.requestId);
      showToast('입장 요청을 거절했어요');
    },
    onError: (error) => {
      if (isGone(error)) {
        showToast('이미 처리된 요청이에요');
        refresh();
      } else {
        showToast(errorMessage(error));
      }
    },
  });

  // 불러오지 못한 것과 요청이 없는 것을 나눈다. 못 불러왔는데 묶음이 사라지면 팀장은 요청이 없다고 오해한다
  if (requests.isError) {
    return (
      <Section title="입장 요청">
        <LoadFailed error={requests.error} onRetry={() => requests.refetch()} level={3} compact />
      </Section>
    );
  }
  const list = requests.data;
  if (!list || list.length === 0) return null;

  return (
    <Section title="입장 요청" count={list.length}>
      {list.map((request) => (
        <ListRow
          key={request.requestId}
          leading={<Avatar name={request.name} />}
          title={memberLabel(request)}
          description={`${formatElapsed(request.requestedAt)} 요청`}
          trailing={
            <span className={styles.requestActions}>
              <Button
                variant="secondary"
                size="small"
                aria-label={`${request.name} 거절`}
                pending={reject.isPending && reject.variables?.requestId === request.requestId}
                onClick={() => reject.mutate(request)}
              >
                거절
              </Button>
              <Button
                variant="secondary"
                size="small"
                aria-label={`${request.name} 승인`}
                pending={approve.isPending && approve.variables?.requestId === request.requestId}
                onClick={() => approve.mutate(request)}
              >
                승인
              </Button>
            </span>
          }
        />
      ))}
    </Section>
  );
}
