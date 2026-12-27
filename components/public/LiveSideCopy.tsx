"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { fitSideLines, SIDE_REFERENCE_SCALE, TOP_RANGE, type SideCopy } from "@/lib/live-side-composition";

type Props = {
  copy?: SideCopy;
  className: string;
  children: ReactNode;
  // The desk preview uses the same component, at the screenshot scale.
  onMeasure?: (shown: number, free: number, lift: number) => void;
};

const styles = `
  .jornada-side-points {
    display: grid;
    gap: var(--side-space, 12px);
    min-width: 0;
    color: #33485b;
    font: 400 12.6px/1.51 "Jornada Papel Texto", Arial, sans-serif;
    letter-spacing: -.016em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .jornada-side-points > :is(span,a) { position: relative; }
  .jornada-side-points > span { letter-spacing: -.016em; }
  .jornada-side-points > [hidden] { display: none; }
  .jornada-side-points[data-rules="true"] > :is(span,a) + :is(span,a)::before {
    content: "";
    position: absolute;
    inset: calc(var(--side-space, 12px) * -.5) 0 auto;
    height: 1px;
    background: linear-gradient(90deg, rgb(50 66 81 / 24%), rgb(50 66 81 / 8%));
  }
  .jornada-side-points > a {
    padding-right: 12.8px;
    font-size: 11.88px;
    font-weight: 700;
    line-height: 1.28;
    letter-spacing: -.02em;
    color: #142f48;
    text-decoration: none;
  }
  .jornada-side-points > a::after {
    content: "";
    width: 4.4px;
    height: 4.4px;
    position: absolute;
    top: 50%;
    right: 3px;
    border: solid #456479;
    border-width: 1px 1px 0 0;
    transform: translateY(-50%) rotate(45deg);
  }
  .jornada-side-points > a:is(:hover,:focus-visible) { color: #0a6891; text-decoration: underline; }
  @media (max-width: 1050px) {
    .public-side-editorial-copy .jornada-side-points { font-size: 14px; }
    .public-side-editorial-copy .jornada-side-points > a { font-size: 13.5px; }
  }
`;

export default function LiveSideCopy({ copy, onMeasure, className, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const points = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || (!onMeasure && !node.closest("[data-live-edition]"))) return;
    const side = node.closest<HTMLElement>("[data-side-preview],.public-side-editorial-block");
    const container = node.closest<HTMLElement>("[data-side-preview],.public-matchday-lead-grid");
    const boundary = container?.querySelector<HTMLElement>(
      '[data-preview-base],.public-matchday-main-column [data-editorial-slot="destaques-da-manchete"]',
    );
    if (!side || !container || !boundary) return;
    const portrait = side.querySelector<HTMLElement>("[data-preview-photo],.public-side-editorial-image");
    const lead = onMeasure ? side : container.querySelector<HTMLElement>(".public-cover-headline");
    const list = points.current;
    const items = list ? Array.from(list.children) as HTMLElement[] : [];
    const minimum = copy?.lines.some(line => line.href) ? 8.8 : 11.2;
    const scale = onMeasure ? SIDE_REFERENCE_SCALE : 1;
    const measure = () => {
      // Start from the editor's preferred position on every pass, including
      // when a late font or a shorter headline gives space back.
      side.style.removeProperty("--side-lift");
      items.forEach(item => { item.hidden = false; });
      if (!onMeasure && !window.matchMedia("(min-width: 1051px)").matches) {
        list?.style.removeProperty("--side-space");
        return;
      }
      const canMove = !!onMeasure || getComputedStyle(side).getPropertyValue("--side-auto-lift").trim() === "1";
      const distance = canMove && lead && portrait
        ? (portrait.getBoundingClientRect().top - lead.getBoundingClientRect().top) / scale : 0;
      const limit = Math.max(0, distance - TOP_RANGE[0] / SIDE_REFERENCE_SCALE);
      const bottom = boundary.getBoundingClientRect().bottom;
      // A regular story (or a title without an intro) has no list to fit.
      const start = list ? list.getBoundingClientRect().top : node.getBoundingClientRect().bottom;
      const heights = items.map(item => item.getBoundingClientRect().height / scale);
      const { count, gap, lift } = fitSideLines(heights, (bottom - start) / scale, minimum, !!copy?.fit, limit);
      if (lift > 0) side.style.setProperty("--side-lift", lift + "px");
      items.forEach((item, index) => { item.hidden = index >= count; });
      list?.style.setProperty("--side-space", gap + "px");
      onMeasure?.(count, Math.round(bottom - node.getBoundingClientRect().bottom), Math.round(lift * scale));
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(boundary);
    observer.observe(node);
    if (portrait) observer.observe(portrait);
    if (lead && !onMeasure) observer.observe(lead);
    window.addEventListener("resize", schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      side.style.removeProperty("--side-lift");
      window.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [copy, onMeasure]);
  return <div className={className} ref={box}>
    {children}
    {copy && copy.lines.length > 0 && <>
      <style>{styles}</style>
      <div className="jornada-side-points" ref={points} data-rules={copy.rules} data-fit={copy.fit}>
        {copy.lines.map((line, i) => line.href
          ? <a key={i} href={line.href} target={onMeasure ? "_blank" : undefined} rel={onMeasure ? "noopener" : undefined}>{line.text}</a>
          : <span key={i}>{line.text}</span>)}
      </div>
    </>}
  </div>;
}
