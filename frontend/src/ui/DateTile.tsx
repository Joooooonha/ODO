import { seoulDate } from '../time/format';
import styles from './DateTile.module.css';

/** 날짜 타일. 일정 하나를 크게 보여 줄 때 왼쪽에 둔다. DESIGN.md 6번 "날짜 타일" */
export function DateTile({ value }: { value: string | Date }) {
  const { month, day, weekday } = seoulDate(value);
  return (
    <span data-testid="date-tile" className={styles.tile}>
      <span className="sr-only">{`${month}월 ${day}일 ${weekday}요일`}</span>
      <span data-part="month" aria-hidden="true" className={styles.caption}>{`${month}월`}</span>
      <span data-part="day" aria-hidden="true" className={styles.day}>
        {day}
      </span>
      <span data-part="weekday" aria-hidden="true" className={styles.caption}>
        {weekday}
      </span>
    </span>
  );
}
