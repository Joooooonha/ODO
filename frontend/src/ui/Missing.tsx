import { ButtonLink } from './ButtonLink';
import styles from './states.module.css';

interface MissingProps {
  /** 무엇이 없는지(예: "찾을 수 없는 영상이에요") */
  title: string;
  back: { label: string; href: string };
}

/** 없거나 볼 수 없는 자료: 화면 자리에 무엇이 없는지 쓰고 돌아가는 보조 버튼. DESIGN.md 9번 "오류" */
export function Missing({ title, back }: MissingProps) {
  return (
    <section className={styles.state}>
      <h2 className={styles.title}>{title}</h2>
      <div className={styles.action}>
        <ButtonLink variant="secondary" href={back.href}>
          {back.label}
        </ButtonLink>
      </div>
    </section>
  );
}
