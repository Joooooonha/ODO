import { useId } from 'react';
import { useController } from 'react-hook-form';
import { memberLabel } from '../team/teamApi';
import { Avatar } from '../ui/Avatar';
import { Checkbox } from '../ui/form/Checkbox';
import styles from './performance.module.css';
import type { PickerRow } from './pickerRows';

interface MemberPickerProps {
  name: string;
  /** 라벨(예: "명단") */
  label: string;
  description?: string;
}

/**
 * 팀원 목록을 행으로 보여 주고 명단에 넣을지, 디렉터로 정할지 고른다. 공연 만들기와 명단에 추가가 같이 쓴다.
 * 명단에 넣지 않은 사람의 디렉터 체크는 비활성이다. 06_Performance_spec.md "공연 만들기"
 */
export function MemberPicker({ name, label, description }: MemberPickerProps) {
  const id = useId();
  const { field } = useController({ name });
  const rows = (field.value ?? []) as PickerRow[];

  function change(accountId: number, patch: Partial<PickerRow>) {
    field.onChange(rows.map((row) => (row.accountId === accountId ? { ...row, ...patch } : row)));
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} className={styles.picker}>
      <div className={styles.pickerHeader}>
        <span id={`${id}-label`} className={styles.pickerLabel}>
          {label}
        </span>
        {description && <span className={styles.pickerHint}>{description}</span>}
      </div>
      <div className={styles.pickerList}>
        {rows.map((row) => {
          const text = memberLabel(row);
          return (
            <div key={row.accountId} className={styles.pickerRow}>
              <Checkbox
                label={`${text} 명단에 넣기`}
                checked={row.listed}
                disabled={row.isLeader}
                onChange={(listed) => change(row.accountId, { listed, director: listed ? row.director : false })}
              />
              <span className={styles.pickerPerson}>
                <Avatar name={row.name} />
                <span className={styles.pickerName}>{text}</span>
              </span>
              <span className={styles.pickerDirector} data-disabled={row.listed ? undefined : ''}>
                <Checkbox
                  id={`${id}-director-${row.accountId}`}
                  label={`${text} 디렉터`}
                  checked={row.director}
                  disabled={!row.listed}
                  onChange={(director) => change(row.accountId, { director })}
                />
                <label htmlFor={`${id}-director-${row.accountId}`}>디렉터</label>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
