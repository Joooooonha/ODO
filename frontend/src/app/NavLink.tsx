import { useRouter } from '@tanstack/react-router';
import type { AnchorHTMLAttributes, MouseEvent } from 'react';

interface NavLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
}

/**
 * 내비게이션 항목의 링크. aria-current를 직접 정하기 위해 라우터의 Link 대신 쓴다
 * (Link는 주소가 맞으면 스스로 aria-current="page"를 붙인다. DESIGN.md 6번 "선택 표시").
 */
export function NavLink({ href, onClick, ...rest }: NavLinkProps) {
  const router = useRouter();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void router.navigate({ href });
  }

  return <a {...rest} href={href} onClick={handleClick} />;
}
