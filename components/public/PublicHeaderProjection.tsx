"use client";

import { useEffect, useRef } from "react";

const intensity = { brand: 0.26, number: 0.26, date: 0.26 };
type Target = keyof typeof intensity;
// The 1540 × 155 reference corresponds to the 1232 × 124 CSS masthead.
const scale = 1.25;

function surface(width: number, height: number) {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  return layer.getContext("2d");
}

// Project the strokes already in the masthead, including the actual date range
// and the transforms of the original wordmark. No copies of the artwork or fonts.
function ink(element: Element, bounds: DOMRect, left: number, top: number) {
  const box = element.getBoundingClientRect();
  const pen = surface(Math.ceil(box.width * scale) + 4, Math.ceil(box.height * scale) + 4);
  if (!pen) return;
  pen.strokeStyle = pen.fillStyle = "#fff";
  pen.lineCap = pen.lineJoin = "round";
  if (element instanceof SVGSVGElement) {
    for (const shape of element.querySelectorAll<SVGGeometryElement>("path, ellipse, circle")) {
      const m = shape.getScreenCTM();
      if (!m) continue;
      pen.setTransform(m.a * scale, m.b * scale, m.c * scale, m.d * scale,
        (m.e - bounds.left) * scale - left, (m.f - bounds.top) * scale - top);
      const path = new Path2D(shape.getAttribute("d") || "");
      if (shape.tagName !== "path") {
        const radius = Number(shape.getAttribute("r"));
        path.ellipse(Number(shape.getAttribute("cx")), Number(shape.getAttribute("cy")),
          Number(shape.getAttribute("rx")) || radius, Number(shape.getAttribute("ry")) || radius, 0, 0, Math.PI * 2);
      }
      pen.lineWidth = parseFloat(getComputedStyle(shape).strokeWidth);
      if (shape.tagName === "circle") pen.fill(path);
      else pen.stroke(path);
    }
  } else {
    pen.setTransform(scale, 0, 0, scale, -left, -top);
    pen.textBaseline = "middle";
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (nodes.nextNode()) {
      const node = nodes.currentNode;
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim() || parent.getBoundingClientRect().width <= 1) continue;
      const style = getComputedStyle(parent);
      pen.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      pen.fillText(node.textContent, r.left - bounds.left, r.top - bounds.top + r.height / 2);
    }
  }
  return pen;
}

// Accumulate the ink along converging rays. Each row samples the previous row
// instead of tracing the full length of every ray for every output pixel.
function beam(ctx: CanvasRenderingContext2D, mask: CanvasRenderingContext2D, left: number,
  top: number, source: number, tag: Target, color: string) {
  const { width, height } = mask.canvas;
  const x0 = Math.floor(Math.min(left, source));
  const span = Math.ceil(Math.max(left + width, source)) - x0;
  const depth = ctx.canvas.height - top;
  if (depth <= 0 || !span) return;
  const field = surface(span, depth);
  if (!field) return;
  const pixels = field.createImageData(span, depth);
  const alpha = mask.getImageData(0, 0, width, height).data;
  const distance = Math.abs(source - left - width / 2);
  const gain = (tag === "date" ? 1.9 : 1) * (1 + 0.8 * Math.min(1, distance / 720));
  let prev = new Float32Array(span);
  let next = new Float32Array(span);
  for (let y = 0; y < depth; y++) {
    const z = depth - y - 0.5;
    const strength = gain * 4.4 / (0.45 + z / 95);
    for (let x = 0; x < span; x++) {
      const u = x + (x + 0.5 + x0 - source) / z;
      const i = Math.floor(u);
      const at = x + x0 - left;
      const stroke = at >= 0 && at < width && y < height ? alpha[(y * width + at) * 4 + 3] / 255 : 0;
      next[x] = stroke + (prev[i] || 0) * (1 - (u - i)) + (prev[i + 1] || 0) * (u - i);
      pixels.data[(y * span + x) * 4 + 3] = Math.min(244, next[x] * strength);
    }
    [prev, next] = [next, prev];
  }
  field.putImageData(pixels, 0, 0);
  field.globalCompositeOperation = "source-in";
  field.fillStyle = color;
  field.fillRect(0, 0, span, depth);
  ctx.save();
  ctx.globalAlpha = intensity[tag];
  ctx.filter = "blur(1.6px)";
  ctx.drawImage(field.canvas, x0, top);
  ctx.restore();
}

function halo(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color + "00");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function draw(canvas: HTMLCanvasElement, header: HTMLElement, rail: HTMLElement | null | undefined) {
  const bounds = header.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const style = getComputedStyle(header);
  const color = (name: string) => style.getPropertyValue("--projection-" + name).trim();
  const active = rail?.querySelector('a[aria-current="page"]')?.getBoundingClientRect();
  const track = rail?.getBoundingClientRect();
  const mid = active ? active.left + active.width / 2 : 0;
  const visible = active && track && mid >= track.left && mid <= track.right;
  const source = visible ? (mid - bounds.left) * scale : null;
  const height = visible ? active.top - bounds.top : bounds.height;
  const get = (tag: Target) => header.querySelector('[data-projection="' + tag + '"]');
  const brand = get("brand");
  const number = get("number")?.parentElement;
  const date = get("date")?.parentElement;

  // Keep the group in the right-hand space even for the first and last rounds.
  let inset = 0;
  if (brand && number && date && active && window.matchMedia("(min-width: 800px)").matches) {
    const edge = bounds.width - parseFloat(style.paddingRight);
    const group = number.getBoundingClientRect().width + date.getBoundingClientRect().width;
    const center = Math.max(bounds.width * 1192 / 1540, Math.min(bounds.width * 1353 / 1540, mid - bounds.left));
    const space = edge - (brand.getBoundingClientRect().right - bounds.left) - group - 12;
    inset = Math.max(0, Math.min(space, edge - center - group / 2));
  }
  header.style.setProperty("--edition-inset", inset + "px");
  const ctx = canvas.getContext("2d");
  if (!ctx || height <= 0) return;
  canvas.style.height = height + "px";
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(height * scale);
  for (const tag of Object.keys(intensity) as Target[]) {
    const element = get(tag);
    if (!element) continue;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const left = Math.floor((box.left - bounds.left) * scale) - 2;
    const top = Math.floor((box.top - bounds.top) * scale) - 2;
    const mask = ink(element, bounds, left, top);
    if (!mask) continue;
    if (source !== null) beam(ctx, mask, left, top, source, tag, color("light"));
    const w = mask.canvas.width, h = mask.canvas.height;
    halo(ctx, left + w / 2, top + h / 2, tag === "brand" ? w * 0.67 : w,
      Math.min(tag === "brand" ? 88 : 70, h * 1.35), color("aura"), intensity[tag] * 0.74);
    ctx.save();
    ctx.shadowColor = color("glow");
    ctx.shadowBlur = tag === "brand" ? 28 : 19;
    ctx.globalAlpha = intensity[tag] * 0.72;
    // Only the shadow is composited. The real text remains sharp and selectable.
    ctx.shadowOffsetX = canvas.width;
    ctx.drawImage(mask.canvas, left - canvas.width, top);
    ctx.restore();
  }
  if (source !== null) {
    const light = Math.max(...Object.values(intensity)) * 1.2;
    halo(ctx, source, canvas.height, 16, 8, color("light"), light * 1.04);
    halo(ctx, source, canvas.height - 0.6, 3.5, 2.05, color("source"), light * 1.9);
  }
}

function mountProjection(canvas: HTMLCanvasElement) {
  const header = canvas.parentElement;
  if (!header) return;
  const rail = header.parentElement?.querySelector<HTMLElement>(".public-matchday-nav-compact");
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw(canvas, header, rail);
    });
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(header);
  // On the games pages the carousel changes aria-current before the next page loads.
  const selection = new MutationObserver(schedule);
  if (rail) {
    observer.observe(rail);
    selection.observe(rail, { subtree: true, childList: true, attributeFilter: ["aria-current"] });
  }
  rail?.addEventListener("scroll", schedule, { passive: true });
  document.fonts.addEventListener("loadingdone", schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    selection.disconnect();
    rail?.removeEventListener("scroll", schedule);
    document.fonts.removeEventListener("loadingdone", schedule);
  };
}

export default function PublicHeaderProjection({ className }: { className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) return mountProjection(canvas.current);
  });
  return <canvas aria-hidden="true" ref={canvas} className={className} />;
}
