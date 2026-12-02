import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { Form, useOdoForm } from '../ui/form/Form';
import { TextField } from '../ui/form/TextField';
import { InfoRow } from '../ui/InfoRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { Section } from '../ui/Section';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { myTeamsQuery } from './currentTeam';
import { inviteQuery, sendJoinRequest, useCancelJoinRequest, type InviteInfo } from './teamApi';
import { GENERATION_ERROR, generationSchema } from './teamInput';
import styles from './team.module.css';

/** 초대 확인. 02_TeamSpace_spec.md 화면 섹션의 "초대 확인", "상태별 화면" */
export function InviteScreen() {
  const { code } = useParams({ from: '/invite/$code' });
  const signedIn = useSession((state) => state.status === 'authenticated');
  const invite = useQuery({ ...inviteQuery(code), enabled: signedIn });
  const showSkeleton = useDelayedVisible(invite.isPending);
  const gone = invite.error instanceof ApiError && invite.error.code === 'INVITE_NOT_FOUND';

  return (
    <section data-testid="screen-invite">
      <ScreenHeader fallback="/" />
      {gone ? (
        <Missing
          title="더 쓸 수 없는 초대 링크예요"
          description="팀장에게 새 링크를 받아 보세요"
          back={{ label: '홈으로', href: '/' }}
        />
      ) : invite.isError ? (
        <LoadFailed error={invite.error} onRetry={() => invite.refetch()} />
      ) : invite.data ? (
        <InviteBody code={code} invite={invite.data} />
      ) : (
        showSkeleton && (
          <Skeleton>
            <SkeletonBlock width="70%" height={28} />
            <SkeletonBlock height={96} />
          </Skeleton>
        )
      )}
    </section>
  );
}

function InviteBody({ code, invite }: { code: string; invite: InviteInfo }) {
  return (
    <div className={styles.invite}>
      <h1 className={styles.inviteTitle}>
        <strong>{invite.teamName}</strong>
        {' 팀 스페이스에 들어갈까요?'}
      </h1>
      <Section tone="gray" label="팀 정보">
        <InfoRow label="팀장" value={invite.leaderName} />
        <InfoRow label="팀 소개" value={invite.description ?? '소개가 없어요'} multiline />
      </Section>
      {invite.myStatus === 'NONE' && <RequestForm code={code} />}
      {invite.myStatus === 'PENDING' && <Pending invite={invite} />}
      {invite.myStatus === 'MEMBER' && <Member invite={invite} />}
    </div>
  );
}

const requestSchema = z.object({ generation: generationSchema });

/** 요청할 수 있음: 기수(선택)를 적고 입장 요청 보내기 */
function RequestForm({ code }: { code: string }) {
  const queryClient = useQueryClient();
  const form = useOdoForm({ schema: requestSchema, defaultValues: { generation: '' } });
  const [error, setError] = useState<unknown>(null);

  async function submit(values: z.output<typeof requestSchema>) {
    setError(null);
    try {
      await sendJoinRequest(code, values.generation);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inviteQuery(code).queryKey }),
        queryClient.invalidateQueries({ queryKey: ['join-requests'] }),
      ]);
      showToast('입장 요청을 보냈어요');
    } catch (failure) {
      const apiCode = failure instanceof ApiError ? failure.code : null;
      if (apiCode === 'INVALID_GENERATION') {
        form.setError('generation', { message: GENERATION_ERROR }, { shouldFocus: true });
      } else if (apiCode === 'ALREADY_REQUESTED' || apiCode === 'ALREADY_MEMBER' || apiCode === 'INVITE_NOT_FOUND') {
        // 지금 상태로 바꾼다(대기 중, 팀원, 또는 쓸 수 없는 링크)
        await queryClient.invalidateQueries({ queryKey: inviteQuery(code).queryKey });
      } else {
        setError(failure);
      }
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <div className={styles.inviteForm}>
        <TextField
          name="generation"
          label="내 기수 (선택)"
          inputMode="numeric"
          unit="기"
          description="팀장이 승인하면 팀원이 돼요"
        />
      </div>
      <BottomAction screen="white">
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
          입장 요청 보내기
        </Button>
      </BottomAction>
    </Form>
  );
}

/** 대기 중: 승인을 기다린다. 요청 취소는 확인 없이 바로 한다 */
function Pending({ invite }: { invite: InviteInfo }) {
  const cancel = useCancelJoinRequest();
  return (
    <>
      <div className={styles.inviteStatus}>
        <StatusChip>대기 중</StatusChip>
        <p>팀장이 승인하면 알림으로 알려 드려요</p>
      </div>
      <BottomAction screen="white">
        <Button
          variant="secondary"
          pending={cancel.isPending}
          onClick={() => invite.myRequestId !== null && cancel.mutate(invite.myRequestId)}
        >
          요청 취소
        </Button>
        <ButtonLink variant="text" href="/">
          홈으로
        </ButtonLink>
      </BottomAction>
    </>
  );
}

/** 이미 팀원: 그 팀의 팀 탭으로 간다 */
function Member({ invite }: { invite: InviteInfo }) {
  const queryClient = useQueryClient();
  return (
    <>
      <p className={styles.inviteStatus}>이미 이 팀의 팀원이에요</p>
      <BottomAction screen="white">
        <ButtonLink
          variant="primary"
          href={`/teams/${invite.teamId}`}
          // 그사이 승인됐다면 내 팀 목록에 아직 없을 수 있어 다시 불러온다
          onClick={() => void queryClient.invalidateQueries({ queryKey: myTeamsQuery.queryKey })}
        >
          팀으로 가기
        </ButtonLink>
      </BottomAction>
    </>
  );
}
