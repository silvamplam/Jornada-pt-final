import type { ReactNode } from "react";
import styles from "./NewsroomAccess.module.css";

export default function NewsroomAccess({ title, children }: { title: string; children: ReactNode }) {
  return <main className={styles.main}>
    <section>
      <div>Jornada.pt</div>
      <h1>{title}</h1>
      {children}
    </section>
  </main>;
}
