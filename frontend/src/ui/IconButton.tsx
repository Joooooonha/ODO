import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'> {
  /** 접근성 이름. 반드시 붙인다(DESIGN.md 11번 "이름 붙이기") */
  label: string;
  icon: LucideIcon;
  /** 영상 위에 올릴 때: 반투명 검정 원 위의 흰 아이콘 */
  tone?: 'default' | 'video';
}

/** 44×44px 영역에 24px 아이콘. 누르는 동안 원 바탕. DESIGN.md 6번 "버튼" */
export function IconButton({
  label,
  icon: Icon,
  tone = 'default',
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-tone={tone}
    >
      <Icon size={24} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}
