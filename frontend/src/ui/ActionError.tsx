import { CircleAlert } from 'lucide-react';
import { errorMessage } from '../api/errorMessage';
import styles from './states.module.css';

/**
 * 행동이 실패함(저장, 올리기, 코멘트): 그 행동의 자리 바로 위나 아래에 둔다. 입력한 내용은 지우지 않는다.
 * 기능마다 정한 문구가 있으면 message로, 없으면 오류의 공통 문구를 쓴다. DESIGN.md 9번 "오류"
 */
export function ActionError(props: { error: unknown } | { message: string }) {
  const text = 'message' in props ? props.message : errorMessage(props.error);
  return (
    <div role="alert" className={styles.actionError}>
      <CircleAlert size={20} aria-hidden="true" className={styles.actionErrorIcon} />
      <span>{text}</span>
    </div>
  );
}
