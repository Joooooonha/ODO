import type { ComponentProps } from 'react';
import { NavLink } from '../app/NavLink';
import styles from './Button.module.css';
import type { ButtonVariant } from './Button';

interface ButtonLinkProps extends Omit<ComponentProps<typeof NavLink>, 'className'> {
  variant: ButtonVariant;
  size?: 'medium' | 'small';
  block?: boolean;
}

/** 버튼 모양의 링크. 다른 화면으로 가는 것은 <a>로 만든다(DESIGN.md 11번 "의미에 맞는 요소") */
export function ButtonLink({ variant, size = 'medium', block = false, children, ...rest }: ButtonLinkProps) {
  return (
    <NavLink
      {...rest}
      className={styles.button}
      data-variant={variant}
      data-size={size === 'small' ? 'small' : undefined}
      data-block={block || undefined}
    >
      <span className={styles.label}>{children}</span>
    </NavLink>
  );
}
