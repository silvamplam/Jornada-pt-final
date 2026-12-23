import { isJointTviListing } from "./tvi-broadcast";

// Exact approved 1920 × 1080 artwork from broadcast_channels. The joint
// catalogue row has no image. All strips share the same crop and alignment.
const TVI_LOGO = "/brand/broadcast/tvi-cbde41758fe2.png";
// https://www.sporttv.pt/icons/sporttv-logo-header.svg
const SPORT_TV_LOGO = "/brand/broadcast/sport-tv-b7641227af19.svg";

export type BroadcastChannelLogoContrastMode = "standard" | "light-logo";

type BroadcastChannelLogoMatchMetaGeometry = {
  baseWidth: number;
  baseHeight: number;
  renderedWidth: number;
  renderedHeight: number;
  sourceViewport?: {
    width: number;
    height: number;
    viewBox: string;
  };
};

type BroadcastChannelLogoVisualConfig = {
  opticalScale: number;
  contrastMode: BroadcastChannelLogoContrastMode;
  slotMinWidth?: number;
  matchMetaGeometry?: BroadcastChannelLogoMatchMetaGeometry;
};

export type BroadcastChannelLogoPresentation =
  | { kind: "hidden" }
  | { kind: "fallback"; name: string }
  | {
      kind: "image";
      name: string;
      logoUrl: string;
      opticalScale: number;
      contrastMode: BroadcastChannelLogoContrastMode;
      slotMinWidth: number;
      matchMetaGeometry?: BroadcastChannelLogoMatchMetaGeometry;
    };

const DEFAULT_VISUAL_CONFIG: BroadcastChannelLogoVisualConfig = {
  opticalScale: 1,
  contrastMode: "standard",
  slotMinWidth: 46
};

const MATCH_META_DEFAULT_SCALE = 0.72;
const MATCH_META_CHANNEL_SCALE = new Map<string, number>([
  ["rtp1", 0.68],
  ["tvi", 0.82],
  ["btv", 0.68],
  ["dazn 1", 0.7],
  ["dazn 2", 0.7],
  ["dazn 3", 0.7],
  ["canal 11", 0.756]
]);

const CANONICAL_CHANNEL_LOGO_URL = new Map<string, string>([
  ["dazn 2", "https://commons.wikimedia.org/wiki/Special:Redirect/file/DAZN_2_2024.svg"],
  ["dazn 3", "https://commons.wikimedia.org/wiki/Special:Redirect/file/DAZN_3_2024.svg"]
]);

const CHANNEL_VISUAL_CONFIG = new Map<string, BroadcastChannelLogoVisualConfig>([
  ["rtp1", {
    opticalScale: 0.72,
    contrastMode: "standard",
    matchMetaGeometry: {
      baseWidth: 54,
      baseHeight: 15.26,
      renderedWidth: 38.88,
      renderedHeight: 10.99
    }
  }],
  ["sport tv 1", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 2", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 3", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 4", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 5", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 6", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv 7", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["sport tv+", { opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 }],
  ["btv", { opticalScale: 0.82, contrastMode: "standard" }],
  ["tvi", {
    opticalScale: 1.48,
    contrastMode: "standard",
    matchMetaGeometry: {
      baseWidth: 15.83,
      baseHeight: 12,
      renderedWidth: 23.43,
      renderedHeight: 17.76,
      sourceViewport: {
        width: 1920,
        height: 1080,
        viewBox: "530 214 860 652"
      }
    }
  }],
  ["dazn 1", { opticalScale: 0.82, contrastMode: "standard" }],
  ["dazn 2", { opticalScale: 0.82, contrastMode: "standard" }],
  ["dazn 3", { opticalScale: 0.82, contrastMode: "standard" }]
]);

function compactChannelKey(name: string) {
  return name
    .trim()
    .toLocaleLowerCase("pt-PT")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+]+/g, "");
}

export function publicBroadcastChannelDisplayName(
  name: string | null | undefined
): string | null {
  const exactName = name?.trim();
  if (!exactName) return null;
  if (isJointTviListing(exactName) || exactName.toLowerCase() === "tvi") return "TVI";
  return compactChannelKey(exactName) === "sporttv" ? "Sport TV" : exactName;
}

export function isSportTvBroadcastChannel(name: string | null | undefined): boolean {
  const displayName = publicBroadcastChannelDisplayName(name);
  const channelKey = displayName?.toLocaleLowerCase("pt-PT") ?? "";
  return /^sport tv(?: [1-7]|\+)?$/.test(channelKey);
}

export function getPublicBroadcastMatchMetaScale(name: string | null | undefined): number {
  const displayName = publicBroadcastChannelDisplayName(name);
  // Match the wordmark width within a numbered logo, excluding its badge.
  if (displayName === "Sport TV") return 0.79;
  if (isSportTvBroadcastChannel(displayName)) return 1;
  const channelKey = displayName?.toLocaleLowerCase("pt-PT") ?? "";
  return MATCH_META_CHANNEL_SCALE.get(channelKey) ?? MATCH_META_DEFAULT_SCALE;
}

export function getPublicBroadcastLogoUrl(
  name: string | null | undefined,
  logoUrl: string | null | undefined
): string | null | undefined {
  const displayName = publicBroadcastChannelDisplayName(name);
  // Some generic catalogue entries inherited the logo of Sport TV 1.
  if (displayName === "Sport TV") return SPORT_TV_LOGO;
  if (displayName === "TVI" && (isJointTviListing(name) || !logoUrl?.trim())) return TVI_LOGO;
  const channelKey = displayName?.toLocaleLowerCase("pt-PT") ?? "";
  return CANONICAL_CHANNEL_LOGO_URL.get(channelKey) ?? logoUrl;
}

function resolveBroadcastChannelLogoVisualConfig(
  name: string
): BroadcastChannelLogoVisualConfig & { slotMinWidth: number } {
  const key = name === "Sport TV" ? "sport tv 1" : name.toLocaleLowerCase("pt-PT");
  const config = CHANNEL_VISUAL_CONFIG.get(key) ?? DEFAULT_VISUAL_CONFIG;
  return {
    ...config,
    slotMinWidth: config.slotMinWidth ?? 46
  };
}

export function resolveBroadcastChannelLogoPresentation(
  name: string | null | undefined,
  logoUrl: string | null | undefined
): BroadcastChannelLogoPresentation {
  const exactName = publicBroadcastChannelDisplayName(name);
  if (!exactName) return { kind: "hidden" };

  const candidateUrl = getPublicBroadcastLogoUrl(name, logoUrl)?.trim();
  if (!candidateUrl) return { kind: "fallback", name: exactName };

  try {
    const localLogo = (exactName === "TVI" && candidateUrl === TVI_LOGO)
      || (exactName === "Sport TV" && candidateUrl === SPORT_TV_LOGO);
    if (!localLogo && new URL(candidateUrl).protocol !== "https:") return { kind: "fallback", name: exactName };
    return {
      kind: "image",
      name: exactName,
      logoUrl: candidateUrl,
      ...resolveBroadcastChannelLogoVisualConfig(exactName)
    };
  } catch {
    return { kind: "fallback", name: exactName };
  }
}
