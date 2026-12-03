import { Bell, CalendarDays, Clapperboard, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NotificationItem } from './notificationApi';

// 알림 문구와 종류 아이콘. 11_Notification_spec.md "알림 문구"

export type NotificationKind = 'schedule' | 'team' | 'performance' | 'unknown';

export const KIND_ICONS: Record<NotificationKind, LucideIcon> = {
  schedule: CalendarDays,
  team: Users,
  performance: Clapperboard,
  unknown: Bell,
};

const STATUS_TEXT: Record<string, string> = { REQUIRED: '필수로', OPTIONAL: '선택으로', EXCLUDED: '제외로' };

/** 이름은 굵게 쓰고 이름 바로 뒤에 조사를 붙이지 않는다(DESIGN.md 10번대) */
const bold = (name: string | null | undefined, fallback: string) => <strong>{name ?? fallback}</strong>;

/** 가리키는 일정이 지금 없으면(삭제 알림 제외) 이름을 쓰지 않는다 */
function schedule(item: NotificationItem): ReactNode {
  if (item.target.deleted && item.type !== 'SCHEDULE_DELETED') return '삭제된 일정';
  return <>{bold(item.target.name, '일정')} 일정</>;
}

export function describeNotification(item: NotificationItem): { kind: NotificationKind; text: ReactNode } {
  switch (item.type) {
    case 'SCHEDULE_CREATED':
      return { kind: 'schedule', text: <>{schedule(item)}이 등록됐어요</> };
    case 'SCHEDULE_UPDATED':
      return { kind: 'schedule', text: <>{schedule(item)}이 바뀌었어요</> };
    case 'SCHEDULE_DELETED':
      return { kind: 'schedule', text: <>{schedule(item)}이 삭제됐어요</> };
    case 'SCHEDULE_PARTICIPANT_STATUS_CHANGED': {
      const status = STATUS_TEXT[item.detail?.status ?? ''];
      return {
        kind: 'schedule',
        text: (
          <>
            {schedule(item)}의 내 참여 상태가 {status ? `${status} ` : ''}바뀌었어요
          </>
        ),
      };
    }
    case 'TEAM_JOIN_REQUESTED':
      return { kind: 'team', text: <>{bold(item.actor?.name, '누군가')}님이 입장을 요청했어요</> };
    case 'TEAM_JOIN_APPROVED':
      return { kind: 'team', text: <>{bold(item.team.name, '팀')} 입장 요청이 승인됐어요</> };
    case 'TEAM_JOIN_REJECTED':
      return { kind: 'team', text: <>{bold(item.team.name, '팀')} 입장 요청이 거절됐어요</> };
    case 'PERFORMANCE_MEMBER_ADDED':
      return { kind: 'performance', text: <>{bold(item.target.name, '공연')} 공연 명단에 추가됐어요</> };
    case 'PERFORMANCE_DIRECTOR_ASSIGNED':
      return { kind: 'performance', text: <>{bold(item.target.name, '공연')} 공연의 디렉터로 지정됐어요</> };
    default:
      // 기능이 늘어 서버가 먼저 배포돼도 화면이 깨지지 않게
      return { kind: 'unknown', text: '새 알림이 있어요' };
  }
}
