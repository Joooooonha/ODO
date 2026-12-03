import { useEffect, useRef } from 'react';
import { Button } from './Button';
import styles from './LoadMore.module.css';
import { Spinner } from './Spinner';

interface LoadMoreProps {
  hasNextPage: boolean;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

/** 목록 끝: 닿으면 다음 쪽을 이어 붙인다. 불러오는 동안 스피너, 못 불러오면 안내와 "다시 불러오기" */
export function LoadMore({ hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage }: LoadMoreProps) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = end.current;
    if (!node || typeof IntersectionObserver === 'undefined' || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage]);

  if (!hasNextPage) return null;
  return (
    <div ref={end} className={styles.more}>
      {isFetchNextPageError ? (
        <>
          <p className={styles.failed}>더 불러오지 못했어요</p>
          <Button variant="secondary" size="small" onClick={() => void fetchNextPage()}>
            다시 불러오기
          </Button>
        </>
      ) : (
        isFetchingNextPage && <Spinner size={20} />
      )}
    </div>
  );
}
