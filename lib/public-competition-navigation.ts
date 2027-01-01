import type { PublicCompetitionMenuItem } from "@/lib/public-competition-menu";

// Only annotate competitions already present in the public menu.
const competitionCountries = new Map([
  ["liga-portugal", "Portugal"],
  ["liga-portugal-2", "Portugal"],
  ["la-liga", "Espanha"],
  ["premier-league", "Inglaterra"],
  ["serie-a", "Itália"],
  ["ligue-1", "França"],
  ["bundesliga", "Alemanha"]
]);

export function publicCompetitionCountry(slug: string): string | undefined {
  return competitionCountries.get(slug);
}

// Navigation-only overrides, keyed by the public canonical slug. Keeping these
// here avoids changing competitions.logo_url, which is consumed elsewhere.

export type PublicCompetitionNavigationLogoVariant =
  | "fallback"
  | "liga-portugal-horizontal"
  | "liga-portugal-2-horizontal"
  | "serie-a-enilive"
  | "serie-a-horizontal"
  | "bundesliga"
  | "ligue-1"
  | "laliga-horizontal"
  | "premier-league-lockup";

export type PublicCompetitionNavigationLogoPresentation = {
  logoUrl: string;
  variant: PublicCompetitionNavigationLogoVariant;
  intrinsicWidth: number;
  intrinsicHeight: number;
};

const OFFICIAL_COMPETITION_NAVIGATION_LOGOS: Readonly<
  Record<string, PublicCompetitionNavigationLogoPresentation>
> = {
  // Official Liga Portugal asset; transparent exterior margin trimmed only.
  // https://www.ligaportugal.pt/backoffice/assets/Minimal_LP_Betclic_1ae88370f2.png
  "liga-portugal": {
    logoUrl:
      "/brand/competitions/navigation/liga-portugal-betclic-horizontal.png",
    variant: "liga-portugal-horizontal",
    intrinsicWidth: 200,
    intrinsicHeight: 38
  },
  "liga-portugal-2": {
    logoUrl: "/brand/competitions/navigation/liga-portugal-2-meu-super.png",
    variant: "liga-portugal-2-horizontal",
    intrinsicWidth: 175,
    intrinsicHeight: 46
  },
  "serie-a": {
    logoUrl: "/brand/competitions/navigation/serie-a-enilive.svg",
    variant: "serie-a-enilive",
    intrinsicWidth: 216,
    intrinsicHeight: 368
  },
  bundesliga: {
    logoUrl: "/brand/competitions/navigation/bundesliga.svg",
    variant: "bundesliga",
    intrinsicWidth: 316,
    intrinsicHeight: 316
  },
  "ligue-1": {
    logoUrl: "/brand/competitions/navigation/ligue-1.svg",
    variant: "ligue-1",
    intrinsicWidth: 935,
    intrinsicHeight: 1182
  },
  // Official LALIGA pressroom wordmark; transparent exterior margin trimmed only.
  // https://assets.laliga.com/assets/logos/LALIGA_RGB_h_color/LALIGA_RGB_h_color.png
  "la-liga": {
    logoUrl: "/brand/competitions/navigation/laliga-horizontal.png",
    variant: "laliga-horizontal",
    intrinsicWidth: 2881,
    intrinsicHeight: 688
  },
  // Exact local copy from the Premier League official logo host.
  // https://logo.premierleague.com/img/lion-dark.svg
  "premier-league": {
    logoUrl: "/brand/competitions/navigation/premier-league-lockup.svg",
    variant: "premier-league-lockup",
    intrinsicWidth: 400,
    intrinsicHeight: 167
  }
};

export function resolveActivePublicCompetition(
  competitions: PublicCompetitionMenuItem[],
  activeCompetitionSlug?: string | null
) {
  if (!activeCompetitionSlug) {
    return null;
  }

  return (
    competitions.find((competition) => competition.slug === activeCompetitionSlug) ??
    null
  );
}

export function resolvePublicCompetitionLogoUrl(
  competition: PublicCompetitionMenuItem | null
) {
  return resolvePublicCompetitionLogoPresentation(competition)?.logoUrl ?? null;
}

export function resolvePublicCompetitionLogoPresentation(
  competition: PublicCompetitionMenuItem | null
): PublicCompetitionNavigationLogoPresentation | null {
  if (!competition) {
    return null;
  }

  const officialPresentation =
    OFFICIAL_COMPETITION_NAVIGATION_LOGOS[competition.slug];

  if (officialPresentation) {
    return officialPresentation;
  }

  const fallbackLogoUrl = competition.logoUrl?.trim();

  return fallbackLogoUrl
    ? {
        logoUrl: fallbackLogoUrl,
        variant: "fallback",
        intrinsicWidth: 115,
        intrinsicHeight: 36
      }
    : null;
}

// Dark mastheads have a single landscape slot. Use the horizontal artwork
// here only. Keep the positive navigation marks and the database untouched.
const MASTHEAD_LOGOS: Readonly<Record<string, PublicCompetitionNavigationLogoPresentation>> = {
  "liga-portugal": {
    logoUrl: "/brand/competitions/navigation/liga-portugal-betclic-horizontal.svg",
    variant: "liga-portugal-horizontal",
    intrinsicWidth: 301,
    intrinsicHeight: 58
  },
  "liga-portugal-2": {
    logoUrl: "/brand/competitions/navigation/liga-portugal-2-meu-super.svg",
    variant: "liga-portugal-2-horizontal",
    intrinsicWidth: 157,
    intrinsicHeight: 40
  },
  "serie-a": {
    logoUrl: "/brand/competitions/navigation/serie-a-horizontal.svg",
    variant: "serie-a-horizontal",
    intrinsicWidth: 230,
    intrinsicHeight: 86
  },
  bundesliga: {
    logoUrl: "/brand/competitions/navigation/bundesliga-horizontal.svg",
    variant: "bundesliga",
    intrinsicWidth: 157,
    intrinsicHeight: 32
  },
  "ligue-1": {
    logoUrl: "/brand/competitions/navigation/ligue-1-mcdonalds-horizontal.svg",
    variant: "ligue-1",
    intrinsicWidth: 148,
    intrinsicHeight: 36
  },
  "premier-league": {
    logoUrl: "/brand/competitions/navigation/premier-league-negative.svg",
    variant: "premier-league-lockup",
    intrinsicWidth: 248,
    intrinsicHeight: 106
  },
  "la-liga": {
    logoUrl: "/brand/competitions/navigation/laliga-lockup-negative.svg",
    variant: "laliga-horizontal",
    intrinsicWidth: 190,
    intrinsicHeight: 40
  }
};

export function resolvePublicCompetitionMastheadLogoPresentation(
  competition: PublicCompetitionMenuItem | null
): PublicCompetitionNavigationLogoPresentation | null {
  if (!competition) return null;
  return MASTHEAD_LOGOS[competition.slug] ?? resolvePublicCompetitionLogoPresentation(competition);
}
