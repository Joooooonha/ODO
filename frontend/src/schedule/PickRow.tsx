import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { FieldError } from '../ui/form/FieldError';
import styles from './scheduleForm.module.css';

interface PickRowProps {
  label: string;
  value: string;
  onClick: () => void;
  /** 칸 아래의 안내 */
  description?: string;
  error?: string;
  /** 오류 문구의 id */
  errorId?: string;
  children?: ReactNode;
}

/** 시트를 열어 고르는 칸: 왼쪽에 라벨, 오른쪽에 지금 값과 꺾쇠. DESIGN.md 6번 "입력칸" */
export function PickRow({ label, value, onClick, description, error, errorId }: PickRowProps) {
  return (
    <div className={styles.pickField}>
      <button type="button" className={styles.pickRow} onClick={onClick} aria-describedby={error ? errorId : undefined}>
        <span className={styles.pickLabel}>{label}</span>
        <span className={styles.pickValue}>{value}</span>
        <ChevronRight aria-hidden="true" size={20} className={styles.pickChevron} />
      </button>
      <div className={styles.pickBelow}>
        <FieldError id={errorId ?? `${label}-error`} message={error} />
        {!error && description && <span className={styles.pickDescription}>{description}</span>}
      </div>
    </div>
  );
}
