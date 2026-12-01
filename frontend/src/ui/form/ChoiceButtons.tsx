import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Check } from 'lucide-react';
import { useId } from 'react';
import { useController } from 'react-hook-form';
import { FieldError } from './FieldError';
import styles from './form.module.css';

interface ChoiceButtonsProps {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
}

/** 선택 버튼: 몇 가지 중 하나. 고른 것은 테두리와 체크 아이콘으로 알린다. DESIGN.md 6번 "선택 버튼" */
export function ChoiceButtons({ name, label, options }: ChoiceButtonsProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const value = (field.value ?? null) as string | null;
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const labelId = `${id}-label`;

  return (
    <div className={styles.field}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <RadioGroup
        value={value}
        onValueChange={(next) => field.onChange(next)}
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className={styles.choices}
      >
        {options.map((option, index) => (
          <Radio.Root
            key={option.value}
            value={option.value}
            nativeButton
            render={<button type="button" ref={index === 0 ? fieldRef : undefined} />}
            className={styles.choice}
          >
            {value === option.value && <Check data-testid="choice-check" size={20} aria-hidden="true" />}
            {option.label}
          </Radio.Root>
        ))}
      </RadioGroup>
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
