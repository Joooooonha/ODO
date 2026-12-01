import styles from './Avatar.module.css';

const SIZES = { list: 32, comment: 28 } as const;

interface AvatarProps {
  name: string;
  src?: string | null;
  /** list: 목록 32px, comment: 코멘트 28px */
  size?: keyof typeof SIZES;
}

/** 아바타. 사진이 없으면 이름의 첫 글자. 이름은 옆 글자가 읽히므로 화면 읽기 프로그램에서 숨긴다. DESIGN.md 6번 "아바타" */
export function Avatar({ name, src, size = 'list' }: AvatarProps) {
  const px = SIZES[size];
  return (
    <span data-testid="avatar" aria-hidden="true" className={styles.avatar} data-size={px}>
      {src ? (
        <img src={src} alt="" width={px} height={px} className={styles.image} />
      ) : (
        name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}
