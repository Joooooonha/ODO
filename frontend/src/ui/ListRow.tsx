import { ChevronRight, X, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from '../app/NavLink';
import { IconButton } from './IconButton';
import styles from './ListRow.module.css';

export interface ListRowProps {
  title: ReactNode;
  /** 제목 아래 보조 정보 */
  description?: ReactNode;
  /** 오른쪽의 시각이나 상태 */
  trailing?: ReactNode;
  /** 맨 앞에 두는 것(아바타). 종류 아이콘 원과 함께 쓰지 않는다 */
  leading?: ReactNode;
  /** 맨 앞의 종류 아이콘 원. 한 목록에 종류가 다른 항목이 섞일 때만 쓴다 */
  kindIcon?: LucideIcon;
  /** 지금 고른 항목(예: 지금 팀). 화면 읽기 프로그램에 aria-current로 알린다. 시각 표시(체크)는 trailing으로 둔다 */
  current?: boolean;
  /** 보지 않은 항목 */
  unread?: boolean;
  /** 다른 화면으로 가는 행. 링크가 되고 오른쪽 끝에 꺾쇠를 둔다 */
  href?: string;
  /** 행동만 하는 행. 버튼이 된다 */
  onClick?: () => void;
  /** 시트를 여는 설정 행(예: "이름")에도 꺾쇠를 둘 때. 링크 행에는 늘 있다 */
  chevron?: boolean;
  /** 링크 행이어도 꺾쇠를 두지 않는다(오른쪽 열에 마감이나 날짜가 있는 행) */
  noChevron?: boolean;
  /** 행의 링크나 버튼에 붙일 data 속성(테스트와 스타일 훅) */
  mainData?: Record<`data-${string}`, string>;
  /** 하나씩 지울 수 있는 행. 확인 없이 바로 지운다 */
  onRemove?: () => void;
  /** 지우기 버튼의 이름(예: "알림 지우기") */
  removeLabel?: string;
}

/** 목록 행. DESIGN.md 6번 "목록 행" */
export function ListRow({
  title,
  description,
  trailing,
  leading,
  kindIcon: KindIcon,
  unread = false,
  current = false,
  href,
  onClick,
  chevron = false,
  noChevron = false,
  mainData,
  onRemove,
  removeLabel = '지우기',
}: ListRowProps) {
  const body = (
    <>
      {leading}
      {KindIcon && (
        <span data-testid="kind-icon" aria-hidden="true" className={styles.kind}>
          <KindIcon size={20} strokeWidth={2} />
        </span>
      )}
      <span className={styles.text}>
        <span className={styles.title}>
          {unread && (
            <>
              <span data-testid="unread-dot" aria-hidden="true" className={styles.dot} />
              <span className="sr-only">보지 않음 </span>
            </>
          )}
          {title}
        </span>
        {description && <span className={styles.description}>{description}</span>}
      </span>
      {trailing && <span className={styles.trailing}>{trailing}</span>}
      {(href || chevron) && !noChevron && (
        <ChevronRight data-testid="row-chevron" aria-hidden="true" size={20} className={styles.chevron} />
      )}
    </>
  );

  let main: ReactNode;
  if (href) {
    main = (
      <NavLink href={href} className={styles.main} data-interactive="" {...mainData}>
        {body}
      </NavLink>
    );
  } else if (onClick) {
    main = (
      <button
        type="button"
        onClick={onClick}
        className={styles.main}
        data-interactive=""
        aria-current={current ? 'true' : undefined}
        {...mainData}
      >
        {body}
      </button>
    );
  } else {
    main = (
      <div className={styles.main} {...mainData}>
        {body}
      </div>
    );
  }

  return (
    <div className={styles.row}>
      {main}
      {onRemove && <IconButton label={removeLabel} icon={X} onClick={onRemove} className={styles.remove} />}
    </div>
  );
}
