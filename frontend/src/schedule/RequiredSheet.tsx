import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { performancesQuery, rosterQuery } from '../performance/performanceApi';
import { memberLabel, membersQuery } from '../team/teamApi';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Checkbox } from '../ui/form/Checkbox';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Sheet } from '../ui/Sheet';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import styles from './scheduleForm.module.css';

interface RequiredSheetProps {
  teamId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 지금 필수 참여자로 정한 계정 */
  value: number[];
  onApply: (accountIds: number[]) => void;
}

/** 필수 참여자 시트. 03_Schedule_spec.md "필수 참여자 시트". 닫기로 닫으면 고른 것을 반영하지 않는다 */
export function RequiredSheet({ teamId, open, onOpenChange, value, onApply }: RequiredSheetProps) {
  const [importing, setImporting] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={importing ? '공연 명단 불러오기' : '필수 참여자'}
      onBack={importing ? () => setImporting(false) : undefined}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) setImporting(false);
      }}
    >
      <RequiredBody
        teamId={teamId}
        initial={value}
        importing={importing}
        setImporting={setImporting}
        onApply={(ids) => {
          onApply(ids);
          onOpenChange(false);
        }}
      />
    </Sheet>
  );
}

function RequiredBody({
  teamId,
  initial,
  importing,
  setImporting,
  onApply,
}: {
  teamId: number;
  initial: number[];
  importing: boolean;
  setImporting: (importing: boolean) => void;
  onApply: (accountIds: number[]) => void;
}) {
  const members = useQuery(membersQuery(teamId));
  const showSkeleton = useDelayedVisible(members.isPending);
  // 시트를 열 때마다 새로 만들어져, 지금 정한 사람으로 시작한다
  const [draft, setDraft] = useState(() => new Set(initial));

  if (members.isError && !members.data) {
    return <LoadFailed error={members.error} onRetry={() => members.refetch()} level={3} compact />;
  }
  if (!members.data) {
    return (
      showSkeleton && (
        <Skeleton>
          <SkeletonBlock height={44} />
          <SkeletonBlock height={44} />
        </Skeleton>
      )
    );
  }
  const list = members.data;

  if (importing) {
    return (
      <PerformancePicker
        teamId={teamId}
        onLoaded={(accountIds, name) => {
          const inTeam = list.filter((member) => accountIds.includes(member.accountId));
          setDraft(new Set(inTeam.map((member) => member.accountId)));
          setImporting(false);
          showToast(`${name} 명단 ${inTeam.length}명을 불러왔어요`);
        }}
      />
    );
  }

  function toggle(accountId: number, checked: boolean) {
    setDraft((current) => {
      const next = new Set(current);
      if (checked) next.add(accountId);
      else next.delete(accountId);
      return next;
    });
  }

  // 시트에 담긴 값은 팀원 목록 순서로 돌려준다
  const chosen = list.filter((member) => draft.has(member.accountId)).map((member) => member.accountId);
  return (
    <div>
      <div className={styles.importRow}>
        <Button variant="text" onClick={() => setImporting(true)}>
          공연 명단 불러오기
        </Button>
      </div>
      {list.map((member) => {
        const text = memberLabel(member);
        return (
          <div key={member.accountId} className={styles.memberRow}>
            <Checkbox
              label={`${text} 필수 참여자로 정하기`}
              checked={draft.has(member.accountId)}
              onChange={(checked) => toggle(member.accountId, checked)}
            />
            <span className={styles.memberPerson}>
              <Avatar name={member.name} />
              <span className={styles.memberName}>{text}</span>
            </span>
          </div>
        );
      })}
      <div className={styles.sheetActions}>
        <Button variant="primary" block onClick={() => onApply(chosen)}>
          {`${chosen.length}명 선택`}
        </Button>
      </div>
    </div>
  );
}

function PerformancePicker({
  teamId,
  onLoaded,
}: {
  teamId: number;
  onLoaded: (accountIds: number[], performanceName: string) => void;
}) {
  const queryClient = useQueryClient();
  const performances = useQuery(performancesQuery(teamId));
  const showSkeleton = useDelayedVisible(performances.isPending);

  async function pick(performanceId: number, name: string) {
    try {
      const roster = await queryClient.fetchQuery({ ...rosterQuery(performanceId), staleTime: 0 });
      onLoaded(
        roster.map((member) => member.accountId),
        name,
      );
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  if (performances.isError && !performances.data) {
    return <LoadFailed error={performances.error} onRetry={() => performances.refetch()} level={3} compact />;
  }
  if (!performances.data) {
    return (
      showSkeleton && (
        <Skeleton>
          <SkeletonBlock height={44} />
          <SkeletonBlock height={44} />
        </Skeleton>
      )
    );
  }
  if (performances.data.length === 0) return <EmptyState title="공연이 없어요" />;
  return (
    <div>
      {performances.data.map((performance) => (
        <ListRow
          key={performance.id}
          title={performance.name}
          chevron
          onClick={() => void pick(performance.id, performance.name)}
        />
      ))}
    </div>
  );
}
