"use client";

import { useLayoutEffect, useRef } from "react";
import { fitSideLines, type SideCopy } from "@/lib/live-side-composition";

type Props = {
  copy: SideCopy;
  // The desk preview uses the same component, at the screenshot scale.
  onMeasure?: (shown: number, free: number) => void;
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

export default function LiveSideCopy({ copy, onMeasure }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const container = node.closest("[data-side-preview],.public-matchday-lead-grid");
    const boundary = container?.querySelector<HTMLElement>(
      '[data-preview-base],.public-matchday-main-column [data-editorial-slot="destaques-da-manchete"]',
    );
    if (!boundary) return;
    const children = Array.from(node.children) as HTMLElement[];
    const minimum = copy.lines.some(line => line.href) ? 8.8 : 11.2;
    const measure = () => {
      children.forEach(item => { item.hidden = false; });
      if (!onMeasure && !window.matchMedia("(min-width: 1051px)").matches) {
        node.style.removeProperty("--side-space");
        return;
      }
      const scale = onMeasure ? 1.25 : 1;
      const bottom = boundary.getBoundingClientRect().bottom;
      const room = (bottom - node.getBoundingClientRect().top) / scale;
      const heights = children.map(item => item.getBoundingClientRect().height / scale);
      const { count, gap } = fitSideLines(heights, room, minimum, copy.fit);
      children.forEach((item, index) => { item.hidden = index >= count; });
      node.style.setProperty("--side-space", gap + "px");
      onMeasure?.(count, Math.round(bottom - node.getBoundingClientRect().bottom));
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(boundary);
    if (node.parentElement) observer.observe(node.parentElement);
    window.addEventListener("resize", schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [copy, onMeasure]);
  return <>
    <style>{styles}</style>
    <div className="jornada-side-points" ref={box} data-rules={copy.rules} data-fit={copy.fit}>
      {copy.lines.map((line, i) => line.href
        ? <a key={i} href={line.href} target={onMeasure ? "_blank" : undefined} rel={onMeasure ? "noopener" : undefined}>{line.text}</a>
        : <span key={i}>{line.text}</span>)}
    </div>
  </>;
}
