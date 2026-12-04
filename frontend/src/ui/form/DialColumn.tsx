import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import styles from './dial.module.css';

export interface DialOption {
  value: string;
  label: string;
}

interface DialColumnProps {
  /** 열의 접근성 이름 */
  label: string;
  options: readonly DialOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * 다이얼의 열 하나. 가운데 행이 고른 값이다. 밀면 행에 맞춰 멈추고(CSS 스크롤 맞춤), 누르거나 위아래 화살표로도 고른다.
 * DESIGN.md 6번 "날짜와 시각 입력"
 */
export function DialColumn({ label, options, value, onChange }: DialColumnProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  /** 지금 가운데에 온 행. 배치를 알 수 없으면(높이 0) null */
  function centered(list: HTMLDivElement) {
    const height = (list.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
    if (height === 0) return null;
    return { height, index: Math.min(options.length - 1, Math.max(0, Math.round(list.scrollTop / height))) };
  }

  // 고른 값이 가운데에 오게 맞춘다. 밀어서 고른 경우에는 이미 맞아 있어 스크롤을 건드리지 않는다
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const now = centered(list);
    if (now && now.index !== index) list.scrollTop = index * now.height;
  });

  function select(next: number) {
    const option = options[next];
    if (!option || option.value === value) return;
    const list = listRef.current;
    const now = list && centered(list);
    if (list && now) list.scrollTop = next * now.height;
    onChange(option.value);
  }

  function handleScroll() {
    const list = listRef.current;
    const now = list && centered(list);
    const option = now ? options[now.index] : undefined;
    if (option && option.value !== value) onChange(option.value);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    select(index + (event.key === 'ArrowDown' ? 1 : -1));
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={label}
      aria-activedescendant={`${id}-${options[index]?.value}`}
      tabIndex={0}
      className={styles.column}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
    >
      {/* 키보드 조작은 열(listbox)이 받는다 */}
      {options.map((option, at) => (
        <div
          key={option.value}
          id={`${id}-${option.value}`}
          role="option"
          aria-selected={at === index}
          className={styles.option}
          onClick={() => select(at)}
        >
          {option.label}
        </div>
      ))}
    </div>
  );
}
