import { useId } from 'react';
import { useController } from 'react-hook-form';
import { FieldError } from './FieldError';
import styles from './form.module.css';
import { SelectBox } from './SelectBox';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${hour < 12 ? '오전' : '오후'} ${hour % 12 === 0 ? 12 : hour % 12}시`,
}));
const MINUTES = ['00', '10', '20', '30', '40', '50'].map((minute) => ({ value: minute, label: `${minute}분` }));

const pad = (value: string) => (value === '' ? '' : value.padStart(2, '0'));

/**
 * 시각: 시(12시간 표기)와 분(10분 단위) 고르기 칸 두 개. 값은 HH:mm(한국 시간).
 * 시를 먼저 고르면 분은 00으로 채운다. 분을 먼저 고르면 시는 비워 둔다(값은 ":30"). 검사는 timeValue를 쓴다.
 * 기본 시각 입력(type="time")은 iOS에서 10분 단위가 아닌 분도 고를 수 있어 쓰지 않는다. DESIGN.md 6번 "날짜와 시각 입력"
 */
export function TimeField({ name, label }: { name: string; label: string }) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const [hour = '', minute = ''] = String(field.value ?? '').split(':');
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const labelId = `${id}-label`;

  return (
    <div className={styles.field}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className={styles.pair}
      >
        <SelectBox
          ref={fieldRef}
          aria-label="시"
          aria-invalid={error ? true : undefined}
          value={hour === '' ? '' : String(Number(hour))}
          options={HOURS}
          emptyLabel="시"
          onBlur={field.onBlur}
          onChange={(event) => field.onChange(`${pad(event.target.value)}:${minute || '00'}`)}
        />
        <SelectBox
          aria-label="분"
          aria-invalid={error ? true : undefined}
          value={minute}
          options={MINUTES}
          emptyLabel="분"
          onBlur={field.onBlur}
          onChange={(event) => field.onChange(`${pad(hour)}:${event.target.value}`)}
        />
      </div>
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
