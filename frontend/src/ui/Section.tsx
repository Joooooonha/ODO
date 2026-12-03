import { useId, type ReactNode } from 'react';
import styles from './Section.module.css';

type SectionProps = {
  children: ReactNode;
  /** white: 회색 바탕 화면의 흰 묶음, gray: 흰 바탕 화면의 회색 묶음 */
  tone?: 'white' | 'gray';
} & (
  | {
      /** 묶음 안 첫 줄의 주제 제목 */ title: string;
      count?: number;
      /** 제목과 같은 줄 오른쪽 끝에 둘 것(예: 참여 인원) */
      aside?: ReactNode;
      label?: never;
    }
  | { title?: never; count?: never; aside?: never; /** 제목 없이 영역 이름만 붙일 때 */ label: string }
);

/** 묶음. 주제 하나를 묶는다. DESIGN.md 6번 "화면 바탕과 묶음 영역" */
export function Section({ children, tone = 'white', title, count, aside, label }: SectionProps) {
  const titleId = useId();
  return (
    <section
      className={styles.section}
      data-tone={tone}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
    >
      {title &&
        (() => {
          const heading = (
            <h2 id={titleId} className={styles.title}>
              {title}
              {count !== undefined && (
                <>
                  {' '}
                  <span className={styles.count}>{count}</span>
                </>
              )}
            </h2>
          );
          return aside ? (
            <div className={styles.head}>
              {heading}
              {aside}
            </div>
          ) : (
            heading
          );
        })()}
      {children}
    </section>
  );
}
