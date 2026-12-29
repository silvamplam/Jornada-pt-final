import type { ReactNode } from "react";

import styles from "./PublicMatchdayEditorialSectionFrame.module.css";

type PublicMatchdayEditorialSectionFrameProps = {
  children: ReactNode;
  anchor?: string;
  kind: "zone" | "latest" | "video" | "faixa";
};

export default function PublicMatchdayEditorialSectionFrame({
  children,
  anchor,
  kind,
}: PublicMatchdayEditorialSectionFrameProps) {
  return (
    <div
      className={styles.frame}
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      data-public-editorial-section-frame={kind}
    >
      {children}
    </div>
  );
}
