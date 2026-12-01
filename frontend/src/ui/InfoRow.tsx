import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './InfoRow.module.css';

interface InfoRowProps {
  label: string;
  value: ReactNode;
  /** 값에 대한 보조 행동(복사, 지도에서 열기). 결과는 토스트로 알린다 */
  action?: { label: string; onClick: () => void };
}

/** 정보 행: 위에 라벨, 아래에 값. DESIGN.md 6번 "정보 행" */
export function InfoRow({ label, value, action }: InfoRowProps) {
  return (
    <div className={styles.row}>
      <dl className={styles.pair}>
        <dt className={styles.label}>{label}</dt>
        <dd className={styles.value}>{value}</dd>
      </dl>
      {action && (
        <Button variant="secondary" size="small" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
