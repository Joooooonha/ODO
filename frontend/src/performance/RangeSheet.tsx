import { z } from 'zod';
import { Button } from '../ui/Button';
import { DateField } from '../ui/form/DateField';
import { Form, useOdoForm } from '../ui/form/Form';
import { Sheet } from '../ui/Sheet';
import type { DateRange } from './practiceVideoApi';
import styles from './video.module.css';

const schema = z
  .object({ from: z.string(), to: z.string() })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ['from'],
    message: '시작일이 종료일보다 늦어요',
  });

interface RangeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  range: DateRange | null;
  onApply: (range: DateRange | null) => void;
}

/** 기간으로 찾기 시트. 08_PracticeVideo_spec.md "영상 목록" */
export function RangeSheet({ open, onOpenChange, range, onApply }: RangeSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="기간으로 찾기">
      <RangeForm
        range={range}
        onApply={(next) => {
          onApply(next);
          onOpenChange(false);
        }}
      />
    </Sheet>
  );
}

/** 시트를 열 때마다 새로 만들어져 지금 기간이 채워진다 */
function RangeForm({ range, onApply }: { range: DateRange | null; onApply: (range: DateRange | null) => void }) {
  const form = useOdoForm({ schema, defaultValues: { from: range?.from ?? '', to: range?.to ?? '' } });
  return (
    <Form
      form={form}
      onSubmit={(values) =>
        onApply(values.from || values.to ? { from: values.from || null, to: values.to || null } : null)
      }
    >
      <DateField name="from" label="시작일" />
      <DateField name="to" label="종료일" />
      <div className={styles.uploadActions}>
        <Button variant="primary" type="submit">
          찾기
        </Button>
        <Button variant="text" onClick={() => onApply(null)}>
          기간 지우기
        </Button>
      </div>
    </Form>
  );
}
