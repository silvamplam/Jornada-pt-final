"use client";

import { useEffect, useRef } from "react";

// Measure the header and active link at the 125% reference scale.
const scale = 1.25;
const resolution = 2;
const intensity = { brand: 0.51, number: 0.41, date: 0.42 };
const reach = 0.96, spread = 1.04, detail = 0.82, spot = 0.96;
type Target = keyof typeof intensity;
type Destination = { tag: Target; x: number; y: number; width: number; height: number };

// Angular limits, relative intensity, length and tint of each beam.
// The number and date take only the first two.
const beams = [
  [-0.40, 0.36, 1, 1, 0.16],
  [0.30, 0.79, 0.46, 0.96, 0.05],
  [-0.79, -0.56, 0.47, 0.83, 0.17]
] as const;

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function palette(style: CSSStyleDeclaration) {
  const rgb = (name: string) => {
    const hex = style.getPropertyValue("--projection-" + name).trim();
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  };
  const low = rgb("light"), high = rgb("source");
  return (tint: number, power: number) => {
    const color = low.map((c, i) => Math.round(c + (high[i] - c) * clamp(tint)));
    return `rgba(${color.join(",")},${clamp(power)})`;
  };
}

// Aim at the ellipse around each element. The nested wedges share a single
// origin and one sharp edge. Their light fades before reaching the lettering.
function project(ctx: CanvasRenderingContext2D, color: ReturnType<typeof palette>,
  sx: number, sy: number, target: Destination, phase: number) {
  const { tag, x, y, width, height } = target;
  const brand = tag === "brand", number = tag === "number";
  const index = brand ? 0 : number ? 1 : 2;
  const dx = x - sx, dy = sy - y;
  const distance = clamp((Math.abs(dx) - 5) / 475);
  const near = 1 - distance * distance * (3 - 2 * distance);
  const rx = width * (brand ? 0.52 - 0.12 * near : number ? 0.62 : 0.57);
  const ry = height * (brand ? 0.57 : 0.61);
  const mx = dx / (rx * rx), my = dy / (ry * ry);
  const d = dx * mx + dy * my;
  if (d <= 0) return;
  const a = mx / d, b = my / d, norm = a * a + b * b;
  const k = Math.sqrt(Math.max(0.01, d - 1)) / (d * rx * ry * spread);
  const gain = intensity[tag] * (brand ? 1.22 - 0.50 * near : number ? 1.16 : 1.04);
  const count = brand ? beams.length : 2;
  const flip = number ? -1 : 1;

  for (let i = 0; i < count; i++) {
    const [start, end, energy, extent, tint] = beams[i];
    const center = ((start + end) * 0.5 - (brand ? 0 : 0.048)) * flip;
    const half = (end - start) * 0.5 * (brand ? 1 : 1.06)
      * (1.15 - 0.27 * detail) * (1 + 0.48 / Math.sqrt(count) - 0.245);
    const length = extent * reach * (brand ? 1 : 1.04);
    const strength = energy * gain * (1 + phase * 0.24 * Math.cos((i + index) * 2.1 - 0.7));
    const edge = (i === 1 ? -1 : 1) * flip;
    const from = center - half * edge, to = center + half * edge;

    const facet = (fraction: number, power: number, size: number, highlight: number) => {
      const u = fraction === 1 ? from : to + (from - to) * fraction;
      const len = length * size, alpha = strength * power;
      const gradient = ctx.createLinearGradient(sx, sy, sx + len * a / norm, sy - len * b / norm);
      gradient.addColorStop(0, color(tint + 0.27 + highlight, alpha * 1.35));
      gradient.addColorStop(0.185, color(tint + 0.07 + highlight, alpha * 0.82));
      gradient.addColorStop(0.48, color(tint + highlight, alpha * 0.45));
      gradient.addColorStop(0.76, color(tint + highlight, alpha * 0.14));
      gradient.addColorStop(0.94, color(tint, alpha * 0.025));
      gradient.addColorStop(1, color(tint, 0));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (dx + b * u / k) * len, sy - (dy - a * u / k) * len);
      ctx.lineTo(sx + (dx + b * to / k) * len, sy - (dy - a * to / k) * len);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    };
    facet(1, 0.66 - 0.20 * detail, 1, 0);
    facet(0.54, 0.28, 1.03, 0);
    facet(0.20, 0.34 * detail, 1.02, 0.08);
    facet(0.07, 0.65 * detail, 0.90, 0.25);
  }
}

function paint(canvas: HTMLCanvasElement, width: number, height: number, sx: number,
  targets: Destination[], color: ReturnType<typeof palette>, phase: number) {
  const w = Math.round(width * resolution), h = Math.round(height * resolution);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  for (const target of targets) project(ctx, color, sx, height, target, phase);
  ctx.beginPath();
  ctx.arc(sx, height - 0.18, 1.98, 0, Math.PI * 2);
  ctx.fillStyle = color(1, spot);
  ctx.fill();
}

function draw(canvas: HTMLCanvasElement, alternate: HTMLCanvasElement, header: HTMLElement,
  rail: HTMLElement | null | undefined, motion: boolean) {
  const bounds = header.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const style = getComputedStyle(header);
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

  canvas.hidden = source === null || height <= 0;
  alternate.hidden = canvas.hidden || !motion;
  if (source === null || height <= 0) return;
  const targets: Destination[] = [];
  for (const tag of Object.keys(intensity) as Target[]) {
    const box = get(tag)?.getBoundingClientRect();
    if (!box?.width || !box.height) continue;
    targets.push({
      tag, x: (box.left + box.width / 2 - bounds.left) * scale,
      y: (box.top + box.height / 2 - bounds.top) * scale,
      width: box.width * scale, height: box.height * scale
    });
  }

  // Crossfade two fixed exposures in CSS. No animation loop or pixel readback.
  const color = palette(style);
  canvas.style.height = height + "px";
  paint(canvas, bounds.width * scale, height * scale, source, targets, color, motion ? -1 : 0);
  if (motion) {
    alternate.style.height = canvas.style.height;
    // On phones the round selector sits one row below the season controls.
    // Keep the opaque part of the second exposure off the controls.
    alternate.style.clipPath = height > bounds.height ? `inset(0 0 ${height - bounds.height}px)` : "none";
    paint(alternate, bounds.width * scale, height * scale, source, targets, color, 1);
  }
}

function mountProjection(canvas: HTMLCanvasElement, alternate: HTMLCanvasElement) {
  const layer = canvas.parentElement;
  const header = layer?.parentElement;
  if (!layer || !header) return;
  const rail = header.parentElement?.querySelector<HTMLElement>(".public-matchday-nav-compact");
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  // Fade both exposures together as the wordmark leaves the viewport. The
  // canvases extend into the sticky navigation, so observing them would
  // leave the light source visible even after the masthead has scrolled out.
  const brand = header.querySelector('[data-projection="brand"]');
  const visibility = new IntersectionObserver(entries => {
    const { intersectionRatio } = entries[entries.length - 1];
    layer.hidden = intersectionRatio === 0;
    layer.style.opacity = String(intersectionRatio);
  }, { threshold: Array.from({ length: 33 }, (_, i) => i / 32) });
  if (brand && rail) {
    layer.hidden = true;
    visibility.observe(brand);
  }
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw(canvas, alternate, header, rail, motion.matches);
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
  motion.addEventListener("change", schedule);
  document.fonts.addEventListener("loadingdone", schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    visibility.disconnect();
    selection.disconnect();
    rail?.removeEventListener("scroll", schedule);
    motion.removeEventListener("change", schedule);
    document.fonts.removeEventListener("loadingdone", schedule);
  };
}

export default function PublicHeaderProjection({ className }: { className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const alternate = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current && alternate.current) return mountProjection(canvas.current, alternate.current);
  });
  return (
    <div className={className}>
      <canvas aria-hidden="true" ref={canvas} />
      <canvas aria-hidden="true" ref={alternate} />
    </div>
  );
}
