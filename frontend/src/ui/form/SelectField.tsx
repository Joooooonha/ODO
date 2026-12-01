import { Select } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type Ref } from 'react';
import { useController } from 'react-hook-form';
import { Sheet } from '../Sheet';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { FieldError } from './FieldError';
import styles from './form.module.css';

type Option = { value: string; label: string };

interface SelectFieldProps {
  name: string;
  label: string;
  /** 고르기 전의 안내 문구(예: "곡 고르기") */
  placeholder: string;
  options: readonly Option[];
}

interface PickerProps {
  labelId: string;
  label: string;
  placeholder: string;
  options: readonly Option[];
  value: string | null;
  onSelect: (value: string) => void;
  onBlur: () => void;
  /** 첫 오류 칸으로 포커스를 옮길 때 쓰는 ref */
  buttonRef: Ref<HTMLButtonElement>;
  invalid: boolean;
  describedBy: string | undefined;
}

/**
 * 목록에서 고르기: 곡, 연습실처럼 저장된 것 중 하나. 휴대폰은 시트, PC는 칸 바로 아래 팝오버로 연다.
 * DESIGN.md 6번 "목록에서 고르기"
 */
export function SelectField({ name, label, placeholder, options }: SelectFieldProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const labelId = `${id}-label`;
  const picker: Omit<PickerProps, 'buttonRef'> = {
    labelId,
    label,
    placeholder,
    options,
    value: (field.value ?? null) as string | null,
    onSelect: field.onChange,
    onBlur: field.onBlur,
    invalid: Boolean(error),
    describedBy: error ? errorId : undefined,
  };

  return (
    <div className={styles.field}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      {desktop ? <PopoverPicker {...picker} buttonRef={fieldRef} /> : <SheetPicker {...picker} buttonRef={fieldRef} />}
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}

function PopoverPicker({ buttonRef, ...props }: PickerProps) {
  const { options, value, placeholder } = props;
  return (
    <Select.Root value={value} onValueChange={(next) => next !== null && props.onSelect(next)}>
      <Select.Trigger
        ref={buttonRef}
        onBlur={props.onBlur}
        aria-labelledby={props.labelId}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.describedBy}
        className={`${styles.control} ${styles.trigger}`}
      >
        <TriggerContent selected={options.find((option) => option.value === value)} placeholder={placeholder} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner side="bottom" align="start" sideOffset={4} alignItemWithTrigger={false}>
          <Select.Popup className={styles.popover}>
            <Select.List aria-labelledby={props.labelId}>
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} className={styles.option}>
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check data-testid="option-check" size={20} aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

/** 위아래 화살표로 목록의 항목을 옮겨 다닌다 */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
  const index = items.indexOf(document.activeElement as HTMLElement);
  const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
  items[Math.min(Math.max(next, 0), items.length - 1)]?.focus();
}

function SheetPicker({ buttonRef, ...props }: PickerProps) {
  const [open, setOpen] = useState(false);
  const { options, value, placeholder } = props;
  return (
    <>
      <button
        type="button"
        role="combobox"
        ref={buttonRef}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={props.labelId}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.describedBy}
        className={`${styles.control} ${styles.trigger}`}
        onBlur={props.onBlur}
        onClick={() => setOpen(true)}
      >
        <TriggerContent selected={options.find((option) => option.value === value)} placeholder={placeholder} />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={props.label}>
        <div role="listbox" aria-labelledby={props.labelId} onKeyDown={moveFocus}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={styles.option}
              onClick={() => {
                props.onSelect(option.value);
                setOpen(false);
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check data-testid="option-check" size={20} aria-hidden="true" />}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function TriggerContent({ selected, placeholder }: { selected: Option | undefined; placeholder: string }) {
  return (
    <>
      <span className={selected ? styles.triggerValue : styles.triggerPlaceholder}>
        {selected?.label ?? placeholder}
      </span>
      <ChevronDown size={20} aria-hidden="true" />
    </>
  );
}
