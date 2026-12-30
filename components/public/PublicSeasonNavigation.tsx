"use client";

import { useEffect, useRef, type ReactNode } from "react";

type PublicSeasonNavigationProps = {
  children: ReactNode;
  matchdayNumber?: number | null;
};

// Keep the number and date aligned with the selected round, within the
// space to the right of the large wordmark. The games carousel can change
// aria-current without remounting the header.
function alignEdition(rail: HTMLElement) {
  const header = rail.closest(".public-top-stack")?.querySelector<HTMLElement>(".public-site-topbar");
  const brand = header?.querySelector('[data-edition-part="brand"]');
  const number = header?.querySelector('[data-edition-part="number"]');
  const context = header?.querySelector('[data-edition-part="date"]')?.parentElement;
  if (!header || !brand || !number || !context) return;

  const wide = window.matchMedia("(min-width: 800px)");
  let frame = 0;
  const align = () => {
    frame = 0;
    const active = rail.querySelector('a[aria-current="page"]');
    if (!active || !wide.matches) {
      header.style.removeProperty("--edition-inset");
      return;
    }
    const bounds = header.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    const mid = item.left + item.width / 2 - bounds.left;
    const edge = bounds.width - parseFloat(getComputedStyle(header).paddingRight);
    const group = number.getBoundingClientRect().width + context.getBoundingClientRect().width;
    const center = Math.max(bounds.width * 1192 / 1540, Math.min(bounds.width * 1353 / 1540, mid));
    const space = edge - (brand.getBoundingClientRect().right - bounds.left) - group - 12;
    header.style.setProperty("--edition-inset", Math.max(0, Math.min(space, edge - center - group / 2)) + "px");
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(align);
  };
  const size = new ResizeObserver(schedule);
  size.observe(header);
  size.observe(rail);
  const selection = new MutationObserver(schedule);
  selection.observe(rail, { subtree: true, childList: true, attributeFilter: ["aria-current"] });
  rail.addEventListener("scroll", schedule, { passive: true });
  wide.addEventListener("change", schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    size.disconnect();
    selection.disconnect();
    rail.removeEventListener("scroll", schedule);
    wide.removeEventListener("change", schedule);
    header.style.removeProperty("--edition-inset");
  };
}

export default function PublicSeasonNavigation({ children, matchdayNumber }: PublicSeasonNavigationProps) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rail = container.current?.querySelector<HTMLElement>(".public-matchday-nav-compact");
    if (rail) return alignEdition(rail);
  }, [matchdayNumber]);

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
