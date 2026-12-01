import { useLocation } from '@tanstack/react-router';
import { z } from 'zod';
import { BottomNav } from '../app/BottomNav';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { CheckboxField } from '../ui/form/CheckboxField';
import { ChoiceButtons } from '../ui/form/ChoiceButtons';
import { DateField } from '../ui/form/DateField';
import { DurationField } from '../ui/form/DurationField';
import { FileField } from '../ui/form/FileField';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { SelectField } from '../ui/form/SelectField';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { TimeField } from '../ui/form/TimeField';
import { timeValue } from '../ui/form/timeValue';
import { ToggleField } from '../ui/form/ToggleField';
import { showToast } from '../ui/toast';
import styles from './ComponentGallery.module.css';

// 부품 확인 화면의 입력 부품과 아래 고정 버튼

const schema = z.object({
  title: z.string().min(1, '제목을 입력해 주세요'),
  memo: z.string(),
  capacity: z.string().regex(/^\d*$/, '숫자만 입력해 주세요'),
  song: z
    .string()
    .nullable()
    .refine((value) => value !== null, '곡을 골라 주세요'),
  vote: z.string().nullable(),
  date: z.string(),
  time: timeValue,
  duration: z.number(),
  voting: z.boolean(),
  member: z.boolean(),
  video: z.instanceof(File).nullable(),
});

const MB = 1024 * 1024;

export function FormGallery() {
  const form = useOdoForm({
    schema,
    defaultValues: {
      title: '',
      memo: '',
      capacity: '',
      song: null,
      vote: null,
      date: '',
      time: '19:00',
      duration: 120,
      voting: false,
      member: false,
      video: null,
    },
  });
  const { isDirty } = form.formState;

  return (
    <Form form={form} onSubmit={() => showToast('입력을 확인했어요')}>
      <LeaveGuard when={isDirty} />
      <TextField name="title" label="제목" placeholder="후렴 동작 정리" maxLength={50} />
      <TextArea name="memo" label="메모" placeholder="물과 편한 신발을 챙겨 주세요" maxLength={300} />
      <TextField name="capacity" label="정원" inputMode="numeric" unit="명" />
      <SelectField
        name="song"
        label="곡"
        placeholder="곡 고르기"
        options={[
          { value: '1', label: '첫 번째 곡' },
          { value: '2', label: '두 번째 곡' },
        ]}
      />
      <ChoiceButtons
        name="vote"
        label="참여 투표"
        options={[
          { value: 'ATTEND', label: '참여' },
          { value: 'ABSENT', label: '불참' },
        ]}
      />
      <DateField name="date" label="날짜" />
      <TimeField name="time" label="시작 시각" />
      <DurationField name="duration" label="연습 시간" />
      <ToggleField name="voting" label="참여 투표 받기" description="만든 뒤에는 바꿀 수 없어요" />
      <CheckboxField name="member" label="명단에 넣기" />
      <FileField
        name="video"
        label="연습 영상"
        chooseLabel="영상 고르기"
        changeLabel="다른 영상 고르기"
        accept={['.mp4', '.mov']}
        mimeTypes={['video/mp4', 'video/quicktime']}
        maxBytes={1024 * MB}
        typeError="mp4나 mov 영상만 올릴 수 있어요"
        sizeError="1GB까지 올릴 수 있어요"
      />
      <div className={styles.formActions}>
        <Button variant="secondary" type="submit">
          입력 확인
        </Button>
      </div>
    </Form>
  );
}

/** 아래 고정 버튼의 예시. 주소 뒤에 ?action=white, nav(내비게이션 위), gray를 붙여 본다 */
export function ActionDemo() {
  const action = useLocation({ select: (location) => String((location.search as Record<string, unknown>).action) });
  if (action !== 'white' && action !== 'nav' && action !== 'gray') return null;
  const screen = action === 'gray' ? 'gray' : 'white';
  const bar = (
    <BottomAction screen={screen}>
      <Button variant="primary" onClick={() => showToast('저장했어요')}>
        저장하기
      </Button>
    </BottomAction>
  );
  const content = (
    <div data-testid="action-demo-content" className={styles.demoContent}>
      아래 고정 버튼의 자리 예시예요
    </div>
  );
  return (
    <div data-testid="action-demo" data-bottom-nav={action === 'nav' || undefined} className={styles.group}>
      {screen === 'gray' && bar}
      {content}
      {screen === 'white' && bar}
      {action === 'nav' && <BottomNav state={{ section: 'performances', topLevel: true }} teamId={7} />}
    </div>
  );
}
