"use client";

import { useEffect, useRef, type ReactNode } from "react";

type PublicSeasonNavigationProps = {
  children: ReactNode;
  matchdayNumber?: number | null;
};

export default function PublicSeasonNavigation({ children, matchdayNumber }: PublicSeasonNavigationProps) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The games carousel already positions its own active link.
    const rail = container.current?.querySelector<HTMLElement>(":scope > .public-matchday-nav-compact");
    const active = rail?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!rail || !active) return;

    const revealMatchday = () => {
      const area = rail.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.left < area.left || item.right > area.right) {
        rail.scrollLeft += item.left - area.left + (item.width - area.width) / 2;
      }
    };
    revealMatchday();
    const observer = new ResizeObserver(revealMatchday);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [matchdayNumber]);

  return (
    <div
      className="public-season-nav-inner"
      ref={container}
      onChange={({ target }) => {
        if (target instanceof HTMLSelectElement && target.value) window.location.assign(target.value);
      }}
    >
      {children}
    </div>
  );
}
