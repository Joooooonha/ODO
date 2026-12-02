import { useSession } from '../auth/session';
import { useQuery } from '@tanstack/react-query';
import { ListRow } from '../ui/ListRow';
import { Section } from '../ui/Section';
import { practiceRoomsQuery } from './teamApi';

/**
 * 연습실 행: 누르면 연습실 목록으로 간다. 개수는 덤이라, 불러오지 못하면 개수 없이 "연습실"만 보여 준다
 * (팀 탭 전체를 오류로 만들지 않는다).
 */
export function PracticeRoomsRow({ teamId }: { teamId: number }) {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const rooms = useQuery({ ...practiceRoomsQuery(teamId), enabled: signedIn });
  const description = rooms.data
    ? rooms.data.length > 0
      ? `저장된 연습실 ${rooms.data.length}곳`
      : '아직 저장된 연습실이 없어요'
    : undefined;
  return (
    <Section label="연습실">
      <ListRow title="연습실" description={description} href={`/teams/${teamId}/practice-rooms`} />
    </Section>
  );
}
