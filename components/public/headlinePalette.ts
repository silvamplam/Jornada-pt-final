import type { HeadlineTone } from "@/lib/live-headline-fusion";

// The photograph keeps its colours. Only the paper behind it changes.
export const headlinePalette = {
  paper:    { label: "Atual",    ink: "#eeeae1", foot: "#e5e0d4", byline: "#34485b" },
  black:    { label: "Neutro",   ink: "#0b0c0e", foot: "#25272b", byline: "#ced1d6" },
  benfica:  { label: "Benfica",  ink: "#a30920", foot: "#67091b", byline: "#ffd1d1" },
  sporting: { label: "Sporting", ink: "#006344", foot: "#03392f", byline: "#bfe9d6" },
  porto:    { label: "Porto",    ink: "#031c36", foot: "#18293b", byline: "#bed9ed" },
} as const;

export function headlineWash(value: "paper" | HeadlineTone) {
  const { ink, foot } = headlinePalette[value];
  return `linear-gradient(166deg, ${ink} 5%, ${foot} 88%)`;
}

// Bring the midpoint and clear photo forward by 16% of the fade width.
// Keep the first stops light where long titles overlap the image.
export const fusionMask = `linear-gradient(to right, transparent,
  rgb(0 0 0 / 1.6%) calc(.08 * var(--paper-fade)),
  rgb(0 0 0 / 10.4%) calc(.18 * var(--paper-fade)),
  rgb(0 0 0 / 27.5%) calc(.26 * var(--paper-fade)),
  rgb(0 0 0 / 50%) calc(.34 * var(--paper-fade)),
  rgb(0 0 0 / 72.5%) calc(.43 * var(--paper-fade)),
  rgb(0 0 0 / 89.6%) calc(.54 * var(--paper-fade)),
  rgb(0 0 0 / 98.4%) calc(.68 * var(--paper-fade)),
  black calc(.84 * var(--paper-fade)))`;
