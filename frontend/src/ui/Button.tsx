import type { ComponentProps, MouseEvent } from 'react';
import styles from './Button.module.css';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger';

export interface ButtonProps extends ComponentProps<'button'> {
  /** primary: 주요, secondary: 보조, text: 글자, danger: 위험 글자(DESIGN.md 6번 "버튼") */
  variant: ButtonVariant;
  /** 작은 보조 버튼(높이 40px, 누를 수 있는 영역은 44px) */
  size?: 'medium' | 'small';
  /** 좌우 여백 안에서 꽉 채운다 */
  block?: boolean;
  /** 요청 중: 글자를 두고 스피너를 붙이며 다시 누를 수 없다. 비활성으로 만들지는 않는다 */
  pending?: boolean;
}

/** 버튼. DESIGN.md 6번 "버튼" */
export function Button({
  variant,
  size = 'medium',
  block = false,
  pending = false,
  type = 'button',
  className,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // 요청 중에는 누름과 제출을 모두 막는다
    if (pending) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      {...rest}
      type={type}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size === 'small' ? 'small' : undefined}
      data-block={block || undefined}
      aria-busy={pending || undefined}
      onClick={handleClick}
    >
      <span className={styles.label}>{children}</span>
      {pending && <Spinner />}
    </button>
  );
}
