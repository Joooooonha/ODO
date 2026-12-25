import { useSession } from '../auth/session';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { serverUrl } from '../platform/serverUrl';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { showToast } from '../ui/toast';
import { inviteCodeQuery, regenerateInviteCode } from './teamApi';
import styles from './team.module.css';

/** 초대 링크(팀장): 링크 복사와 새 링크 만들기. 02_TeamSpace_spec.md "팀 탭" */
export function InviteLinkSection({ teamId }: { teamId: number }) {
  const queryClient = useQueryClient();
  const signedIn = useSession((state) => state.status === 'authenticated');
  const code = useQuery({ ...inviteCodeQuery(teamId), enabled: signedIn });
  const [confirming, setConfirming] = useState(false);
  const regenerate = useMutation({
    mutationFn: () => regenerateInviteCode(teamId),
    onSuccess: (next) => {
      queryClient.setQueryData(inviteCodeQuery(teamId).queryKey, next);
      setConfirming(false);
    },
    onError: (error) => {
      setConfirming(false);
      showToast(errorMessage(error));
    },
  });

  if (code.isError) {
    return (
      <Section title="초대 링크">
        <LoadFailed error={code.error} onRetry={() => code.refetch()} level={3} compact />
      </Section>
    );
  }
  if (!code.data) return null;
  const link = serverUrl(`/invite/${code.data.inviteCode}`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      showToast('초대 링크를 복사했어요');
    } catch {
      showToast('복사하지 못했어요. 링크를 직접 길게 눌러 복사해 주세요');
    }
  }

  return (
    <Section title="초대 링크">
      <p className={styles.guideText}>카카오톡 단체방에 붙여 넣어 보세요</p>
      <div className={styles.linkBox}>
        <span className={styles.link}>{link}</span>
        <Button variant="secondary" size="small" onClick={() => void copy()}>
          복사
        </Button>
      </div>
      <Button variant="text" className={styles.regenerate} onClick={() => setConfirming(true)}>
        새 링크 만들기
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="새 초대 링크를 만들까요?"
        description="지금 링크로는 더 들어올 수 없어요. 이미 온 입장 요청은 그대로 남아요"
        confirmLabel="새 링크 만들기"
        pending={regenerate.isPending}
        onConfirm={() => regenerate.mutate()}
      />
    </Section>
  );
}
