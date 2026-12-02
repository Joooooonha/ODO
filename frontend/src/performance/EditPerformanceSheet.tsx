import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { teamQuery } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { Sheet } from '../ui/Sheet';
import { showToast } from '../ui/toast';
import { performanceQuery, performancesQuery, updatePerformance, type PerformanceDetail } from './performanceApi';
import {
  PERFORMANCE_DESCRIPTION_ERROR,
  PERFORMANCE_NAME_ERROR,
  performanceDescriptionSchema,
  performanceNameSchema,
} from './performanceInput';
import styles from './performance.module.css';

const schema = z.object({ name: performanceNameSchema, description: performanceDescriptionSchema });

interface EditPerformanceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  performance: PerformanceDetail;
}

/** 공연 수정(팀장): 이름과 설명을 고치는 시트. 지금 값이 채워져 있다. 06_Performance_spec.md "공연 상세" */
export function EditPerformanceSheet({ open, onOpenChange, performance }: EditPerformanceSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="공연 수정">
      <EditForm performance={performance} onSaved={() => onOpenChange(false)} />
    </Sheet>
  );
}

/** 시트를 열 때마다 새로 만들어져 지금 값이 채워진다 */
function EditForm({ performance, onSaved }: { performance: PerformanceDetail; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const form = useOdoForm({
    schema,
    defaultValues: { name: performance.name, description: performance.description ?? '' },
  });
  const [error, setError] = useState<unknown>(null);

  async function submit(values: z.output<typeof schema>) {
    setError(null);
    try {
      const updated = await updatePerformance(performance.id, values);
      queryClient.setQueryData(performanceQuery(performance.id).queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: performancesQuery(performance.teamId).queryKey });
      onSaved();
      showToast('공연을 수정했어요');
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'INVALID_PERFORMANCE_NAME') {
        form.setError('name', { message: PERFORMANCE_NAME_ERROR }, { shouldFocus: true });
      } else if (code === 'INVALID_PERFORMANCE_DESCRIPTION') {
        form.setError('description', { message: PERFORMANCE_DESCRIPTION_ERROR }, { shouldFocus: true });
      } else if (code === 'NOT_TEAM_LEADER') {
        // 권한이 없으니 시트를 닫고 화면을 다시 불러온다(다시 저장을 눌러 같은 실패를 겪지 않게)
        showToast('이 일을 할 권한이 없어요');
        void queryClient.invalidateQueries({ queryKey: teamQuery(performance.teamId).queryKey });
        onSaved();
      } else {
        setError(failure);
      }
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <TextField name="name" label="공연 이름" maxLength={100} description="한글, 영문, 숫자, 띄어쓰기" />
      <TextArea name="description" label="공연 설명 (선택)" maxLength={100} softLimit />
      <div className={styles.sheetActions}>
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          저장
        </Button>
      </div>
    </Form>
  );
}
