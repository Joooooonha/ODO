import { useState, type ReactNode } from 'react';
import { useController } from 'react-hook-form';
import { formatDuration } from '../../time/format';
import { DialColumn } from './DialColumn';
import { DialField } from './DialField';

const MAX_HOURS = 24;
const HOURS = Array.from({ length: MAX_HOURS + 1 }, (_, hour) => ({ value: String(hour), label: `${hour}시간` }));
const MINUTES = ['0', '30'].map((minute) => ({ value: minute, label: `${minute.padStart(2, '0')}분` }));

/** 0시간에는 30분만, 24시간에는 00분만 있다(30분 ~ 24시간) */
function minutesFor(hours: number) {
  if (hours === 0) return MINUTES.slice(1);
  if (hours === MAX_HOURS) return MINUTES.slice(0, 1);
  return MINUTES;
}

const split = (total: number) => ({ hours: Math.floor(total / 60), minutes: total % 60 });

/** 연습 시간: 시간과 분(00, 30)을 다이얼 시트에서 조합한다. 값은 분 단위 숫자. DESIGN.md 6번 "날짜와 시각 입력" */
export function DurationField({ name, label, hint }: { name: string; label: string; hint?: ReactNode }) {
  const { field, fieldState } = useController({ name });
  const value = typeof field.value === 'number' ? field.value : null;
  const [draft, setDraft] = useState(split(120));
  const minutes = minutesFor(draft.hours);

  function pickHours(next: string) {
    const hours = Number(next);
    setDraft((now) => {
      const allowed = minutesFor(hours);
      const keep = allowed.some((option) => Number(option.value) === now.minutes);
      return { hours, minutes: keep ? now.minutes : Number(allowed[0]!.value) };
    });
  }

  return (
    <DialField
      label={label}
      shown={value === null ? null : formatDuration(value)}
      placeholder="연습 시간 고르기"
      error={fieldState.error?.message}
      hint={hint}
      buttonRef={field.ref}
      onOpen={() => setDraft(split(value ?? 120))}
      onConfirm={() => {
        const next = draft.hours * 60 + draft.minutes;
        if (next !== value) field.onChange(next);
      }}
      onClose={field.onBlur}
    >
      <DialColumn label="시간" options={HOURS} value={String(draft.hours)} onChange={pickHours} />
      <DialColumn
        label="분"
        options={minutes}
        value={String(draft.minutes)}
        onChange={(next) => setDraft((now) => ({ ...now, minutes: Number(next) }))}
      />
    </DialField>
  );
}
