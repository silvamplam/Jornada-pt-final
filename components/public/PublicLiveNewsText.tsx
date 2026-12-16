import { HEADLINE_TITLE_COLOR_BY_CLASSIFICATION } from "@/lib/editorial-classifications";

export function clubForHeading(text: string) {
  switch (text.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-PT")) {
    case "sporting":
    case "sporting cp": return "sporting";
    case "benfica":
    case "sl benfica": return "benfica";
    case "porto":
    case "fc porto": return "fc_porto";
    default: return null;
  }
}

export type LiveHeading = {
  club: ReturnType<typeof clubForHeading>;
  leadTitleColor?: string;
};

// Resolve from the zone even when its visible heading is rendered separately.
export function liveZoneHeading(title: string): LiveHeading {
  const club = clubForHeading(title);
  return { club, leadTitleColor: club ? HEADLINE_TITLE_COLOR_BY_CLASSIFICATION[club] : undefined };
}

export function LiveNewsLabel({ label, club, className }: LiveHeading & {
  label: string | null;
  className: string;
}) {
  const parts = label?.split("|").map(part => part.trim()).filter(Boolean) ?? [];
  // Only remove a redundant club tag, never part of a match or a score.
  const [topic, ...context] = parts.filter(part => !club || clubForHeading(part) !== club);
  if (!topic) return null;
  return (
    <span className={className}>
      {topic}
      {context.length > 0 ? <> <span>{context.join(" | ")}</span></> : null}
    </span>
  );
}

// Keep short expressions together without changing the saved title or its text.
export function groupedNewsTitle(title: string, group = /(\b(?:Canal|Liga|Sport TV|Fórmula) \d{1,2}\b|\p{Lu}\p{L}+-\p{Lu}\p{L}+)/u) {
  return title.split(group).map((part, i) => i % 2 ? <span key={i}>{part}</span> : part);
}
