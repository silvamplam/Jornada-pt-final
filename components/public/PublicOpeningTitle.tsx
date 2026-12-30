"use client";

import { headlineTone } from "@/lib/live-headline-fusion";
import { useLayoutEffect, useRef } from "react";

// Measure only the first rendered line. Accents on later lines must not
// affect its distance from the edge of the photograph.
function firstLine(text: Text) {
  const range = document.createRange();
  range.selectNodeContents(text);
  const first = range.getClientRects()[0];
  if (!first) return null;

  let low = 0;
  let high = text.length;
  while (low < high) {
    const end = Math.ceil((low + high) / 2);
    range.setEnd(text, end);
    if (range.getBoundingClientRect().bottom > first.bottom + 1) high = end - 1;
    else low = end;
  }
  return { text: text.data.slice(0, low), top: first.top };
}

type Props = { tag: "h1" | "h2"; color?: string | null; title: string };

export default function PublicOpeningTitle({ tag: Tag, color, title }: Props) {
  const ref = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const heading = ref.current;
    const copy = heading?.parentElement;
    if (!heading || !copy) return;

    let context: CanvasRenderingContext2D | null = null;
    const align = () => {
      const style = getComputedStyle(heading);
      if (!style.getPropertyValue("--opening-title-top") || !(heading.firstChild instanceof Text)) return;
      const line = firstLine(heading.firstChild);
      context ??= document.createElement("canvas").getContext("2d");
      if (!line || !context) return;

      // The baseline is laid out in CSS pixels, but glyphs snap to device pixels.
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const baseline = line.top - heading.getBoundingClientRect().top + context.measureText(line.text).fontBoundingBoxAscent;
      const scale = window.devicePixelRatio || 1;
      context.font = `${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
      const offset = baseline - context.measureText(line.text).actualBoundingBoxAscent / scale;
      if (Number.isFinite(offset)) copy.style.setProperty("--opening-ink-offset", `${offset}px`);
    };

    align();
    const observer = new ResizeObserver(align);
    observer.observe(heading);
    return () => {
      observer.disconnect();
      copy.style.removeProperty("--opening-ink-offset");
    };
  }, [title, Tag]);

  return <Tag ref={ref} data-headline-tone={headlineTone(color)} style={color ? { color } : undefined}>{title}</Tag>;
}
