import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ActionError } from '../ui/ActionError';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { ScreenHeader } from '../ui/ScreenHeader';
import { showToast } from '../ui/toast';
import { myTeamsQuery } from './currentTeam';
import { createTeam } from './teamApi';
import {
  GENERATION_ERROR,
  TEAM_DESCRIPTION_ERROR,
  TEAM_NAME_ERROR,
  generationSchema,
  teamDescriptionSchema,
  teamNameSchema,
} from './teamInput';
import styles from './team.module.css';

const schema = z.object({
  name: teamNameSchema,
  description: teamDescriptionSchema,
  generation: generationSchema,
});

/** 서버가 거절한 입력의 칸과 문구 */
const REJECTED: Record<string, { field: 'name' | 'description' | 'generation'; message: string }> = {
  INVALID_TEAM_NAME: { field: 'name', message: TEAM_NAME_ERROR },
  INVALID_TEAM_DESCRIPTION: { field: 'description', message: TEAM_DESCRIPTION_ERROR },
  INVALID_GENERATION: { field: 'generation', message: GENERATION_ERROR },
};

/** 팀 만들기. 02_TeamSpace_spec.md 화면 섹션의 "팀 만들기" */
export function TeamCreateScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useOdoForm({ schema, defaultValues: { name: '', description: '', generation: '' } });
  const [error, setError] = useState<unknown>(null);

  async function submit(values: z.output<typeof schema>) {
    setError(null);
    try {
      const team = await createTeam(values);
      // 내 팀 목록에 새 팀이 들어온 뒤에 이동해, 내비게이션이 새 팀을 가리키게 한다
      await queryClient.refetchQueries({ queryKey: myTeamsQuery.queryKey });
      await router.navigate({ href: `/teams/${team.id}`, ignoreBlocker: true });
      showToast('팀을 만들었어요');
    } catch (failure) {
      const rejected = failure instanceof ApiError && failure.code ? REJECTED[failure.code] : undefined;
      if (rejected) form.setError(rejected.field, { message: rejected.message }, { shouldFocus: true });
      else setError(failure);
    }
  }

  return (
    <section data-testid="screen-team-new">
      <ScreenHeader title="팀 만들기" fallback="/teams" />
      <div className={styles.form}>
        <Form form={form} onSubmit={submit}>
          <LeaveGuard when={form.formState.isDirty} />
          <TextField name="name" label="팀 이름" maxLength={30} description="한글, 영문, 숫자, 띄어쓰기" />
          <TextArea
            name="description"
            label="팀 소개 (선택)"
            maxLength={100}
            softLimit
            description="초대 링크를 연 사람에게 보여요"
          />
          <TextField name="generation" label="내 기수 (선택)" inputMode="numeric" unit="기" />
          <BottomAction screen="white">
            {error !== null && <ActionError error={error} />}
            <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
              팀 만들기
            </Button>
          </BottomAction>
        </Form>
      </div>
    </section>
  );
}
