import { Bell, CalendarDays, Clapperboard, Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApiError } from '../api/apiError';
import {
  formatDeadline,
  formatDuration,
  formatElapsed,
  formatScheduleDateTime,
  formatScheduleRange,
  formatVideoTime,
} from '../time/format';
import { ActionError } from '../ui/ActionError';
import { Avatar } from '../ui/Avatar';
import { CountBadge, NewDot } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { GroupHeader } from '../ui/GroupHeader';
import { IconButton } from '../ui/IconButton';
import { InfoRow } from '../ui/InfoRow';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { MoreMenu } from '../ui/MoreMenu';
import { Section } from '../ui/Section';
import { Sheet } from '../ui/Sheet';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { LinkTabs, StateTabs } from '../ui/Tabs';
import { showToast } from '../ui/toast';
import styles from './ComponentGallery.module.css';
import { ActionDemo, FormGallery } from './FormGallery';

// 부품 확인 화면. 공통 부품을 휴대폰 너비와 PC 너비에서 직접 눌러 보며 확인한다(운영 빌드에는 들어가지 않는다)

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h2 className={styles.groupTitle}>{title}</h2>
      {children}
    </section>
  );
}

const SAMPLE_ERROR = new ApiError({ kind: 'http', status: 503, code: 'SERVER_BUSY' });

export function ComponentGallery() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetStep, setSheetStep] = useState<'pick' | 'new'>('pick');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tab, setTab] = useState<'upcoming' | 'done'>('upcoming');
  const now = new Date();
  const inHours = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

  return (
    <div className={styles.page}>
      <h1 className={styles.pageTitle}>부품 확인</h1>

      <Group title="버튼">
        <div className={styles.stack}>
          <Button variant="primary" block>
            영상 올리기
          </Button>
          <Button variant="primary" block pending>
            저장
          </Button>
          <div className={styles.row}>
            <Button variant="secondary">취소</Button>
            <Button variant="secondary" size="small">
              복사
            </Button>
            <Button variant="text">건너뛰기</Button>
            <Button variant="danger">삭제</Button>
            <Button variant="secondary" disabled>
              비활성
            </Button>
          </div>
          <div className={styles.row}>
            <IconButton label="수정" icon={Pencil} />
            <MoreMenu
              items={[
                { label: '정보 수정', onSelect: () => showToast('정보 수정을 골랐어요') },
                { label: '삭제', onSelect: () => setConfirmOpen(true), danger: true },
              ]}
            />
          </div>
        </div>
      </Group>

      <Group title="시트, 대화상자, 토스트">
        <div className={styles.row}>
          <Button
            variant="secondary"
            onClick={() => {
              setSheetStep('pick');
              setSheetOpen(true);
            }}
          >
            시트 열기
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
            확인 대화상자 열기
          </Button>
          <Button variant="secondary" onClick={() => showToast('비밀번호를 복사했어요')}>
            토스트 띄우기
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              showToast('알림을 지웠어요', { action: { label: '되돌리기', onClick: () => showToast('되돌렸어요') } })
            }
          >
            되돌리기 토스트
          </Button>
        </div>
      </Group>

      <Group title="목록과 묶음 (회색 바탕 위)">
        <div className={styles.grayArea} data-background="gray">
          <GroupHeader>오늘</GroupHeader>
          <Section title="알림" count={3}>
            <ListRow
              kindIcon={Clapperboard}
              title="새 연습 영상이 올라왔어요"
              description="후렴 연습 · 24기 김서연"
              trailing="방금"
              href="/dev/components"
              unread
              onRemove={() => showToast('알림을 지웠어요')}
              removeLabel="알림 지우기"
            />
            <ListRow
              kindIcon={CalendarDays}
              title="정기 연습"
              description={formatScheduleDateTime(inHours(30), now)}
              trailing={<StatusChip tone="success">참여</StatusChip>}
              href="/dev/components"
            />
            <ListRow
              kindIcon={Bell}
              title="블랙홀"
              description="행동만 하는 행"
              onClick={() => showToast('눌렀어요')}
            />
          </Section>
          <Section title="일정 정보">
            <InfoRow label="시간" value={formatScheduleRange(inHours(3), inHours(5), now)} />
            <InfoRow label="장소" value="강남 연습실 A홀" />
            <InfoRow
              label="비밀번호"
              value="1234#"
              action={{ label: '복사', onClick: () => showToast('비밀번호를 복사했어요') }}
            />
          </Section>
        </div>
      </Group>

      <Group title="표시">
        <div className={styles.row}>
          <StatusChip>팀장</StatusChip>
          <StatusChip tone="success">참여 확정</StatusChip>
          <StatusChip tone="warning">정원 마감</StatusChip>
          <StatusChip tone="danger">업로드 실패</StatusChip>
        </div>
        <div className={styles.row}>
          <span className={styles.dotDemo}>
            알림 <NewDot />
          </span>
          <CountBadge count={3} />
          <CountBadge count={120} />
          <Avatar name="김서연" />
          <Avatar name="jun" size="comment" />
        </div>
      </Group>

      <Group title="탭">
        <LinkTabs
          label="공연 메뉴"
          items={[
            { label: '영상', href: '/dev/components' },
            { label: '곡', href: '/dev/components/songs' },
            { label: '명단', href: '/dev/components/members' },
          ]}
        />
        <StateTabs
          label="일정 보기"
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'upcoming', label: '예정' },
            { value: 'done', label: '완료' },
          ]}
        />
      </Group>

      <Group title="시각 표기 (한국 시간)">
        <ul className={styles.list}>
          <li>지난 시각: {formatElapsed(new Date(now.getTime() - 5 * 60_000), now)}</li>
          <li>일정: {formatScheduleDateTime(inHours(30), now)}</li>
          <li>범위: {formatScheduleRange(inHours(26), inHours(28), now)}</li>
          <li>연습 시간: {formatDuration(90)}</li>
          <li>
            마감: <span className={styles.urgent}>{formatDeadline(inHours(5), now).text}</span>
          </li>
          <li>영상 시점: {formatVideoTime(3725)}</li>
        </ul>
      </Group>

      <Group title="상태">
        <Skeleton>
          <SkeletonBlock width="60%" height={20} />
          <SkeletonBlock height={56} />
          <SkeletonBlock height={56} />
        </Skeleton>
        <LoadFailed error={SAMPLE_ERROR} onRetry={() => new Promise((resolve) => setTimeout(resolve, 1_000))} />
        <EmptyState
          title="아직 연습 영상이 없어요"
          description="첫 연습 영상을 올려 보세요"
          action={{ label: '영상 올리기', onClick: () => showToast('영상 올리기') }}
        />
        <ActionError message="저장하지 못했어요. 다시 시도해 주세요" />
        <Missing title="찾을 수 없는 영상이에요" back={{ label: '홈으로', href: '/' }} />
      </Group>

      <Group title="입력">
        <FormGallery />
      </Group>

      <ActionDemo />
      <p data-testid="gallery-end" className={styles.group}>
        부품 확인 끝
      </p>

      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={sheetStep === 'pick' ? '연습실 고르기' : '새 연습실 등록'}
        onBack={sheetStep === 'new' ? () => setSheetStep('pick') : undefined}
        footer={
          <Button variant="primary" block onClick={() => setSheetOpen(false)}>
            고르기
          </Button>
        }
      >
        {sheetStep === 'pick' ? (
          <>
            <ListRow title="강남 연습실 A홀" onClick={() => setSheetOpen(false)} />
            <ListRow title="홍대 연습실" onClick={() => setSheetOpen(false)} />
            <ListRow title="새 연습실 등록" onClick={() => setSheetStep('new')} />
          </>
        ) : (
          <p>다음 단계의 내용이 같은 시트 안에서 바뀝니다.</p>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="이 영상을 삭제할까요?"
        description="삭제하면 되돌릴 수 없어요"
        confirmLabel="삭제"
        onConfirm={() => {
          setConfirmOpen(false);
          showToast('영상을 삭제했어요');
        }}
      />
    </div>
  );
}
