// Only these immutable Storage keys have a byte-verified equivalent in public/team-badges.
// The new filename carries the digest of the served file, not the digest of its source.
const copies = new Map<string, string>([
  ["academico-de-viseu/academico-de-viseu-2026-218734784b26.png", "academico-de-viseu-2026-b18fc81635dc.png"],
  ["arouca/arouca-2026-32aaf7be09b5.png", "arouca-2026-94e69c4f8b47.png"],
  ["estoril/estoril-2026-f153ffd7dd13.png", "estoril-2026-286d702d8478.png"],
  ["santa-clara/santa-clara-2026-aec19ad3cc82.png", "santa-clara-2026-0e403b2dd2d6.png"],
  ["maritimo/maritimo-2026-a38d52872f6b.png", "maritimo-2026-c860db65510b.png"],
  ["rio-ave/rio-ave-2026-cbe9584a5f89.png", "rio-ave-2026-034fcb9fcdf4.png"],
  ["gil-vicente/gil-vicente-2026-c25369acb6cc.png", "gil-vicente-2026-f94ab301dd2e.webp"],
  ["sporting/sporting-2026-f89db2da1524.svg", "sporting-2026-f89db2da1524.svg"],
  ["casa-pia/casa-pia-2026-63b512c13118.png", "casa-pia-2026-5d18ffbe881e.png"],
  ["nacional/nacional-2026-844405c99847.png", "nacional-2026-3b871548b8ca.webp"],
  ["moreirense/moreirense-2026-a874c070302b.png", "moreirense-2026-c8507eacd1ee.png"],
  ["famalicao/famalicao-2026-aed1991f7d2c.png", "famalicao-2026-9f15a76b3853.png"],
  ["vitoria-sc/vitoria-sc-2026-e9276936c946.png", "vitoria-sc-2026-c3a8a42ce118.png"],
  ["alverca/alverca-2026-6710076e4a33.png", "alverca-2026-eacf0064b224.webp"],
  ["fc-porto/fc-porto-2026-af5d903d34e0.png", "fc-porto-2026-532108977ee2.webp"],
  ["estrela-da-amadora/estrela-da-amadora-2026-14c698e91599.svg", "estrela-da-amadora-2026-14c698e91599.svg"],
  ["benfica/benfica-2026-29eec7bf918d.svg", "benfica-2026-29eec7bf918d.svg"],
  ["braga/braga-2026-68f4b85945be.png", "braga-2026-ef94ac68cea7.png"],
]);

export function publicTeamBadgeAsset(
  original: string,
  failedUrl: string | null = null,
  storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string {
  if (!storageUrl || original === failedUrl) return original;

  const prefix = storageUrl.replace(/\/$/, "") + "/storage/v1/object/public/team-logos/teams/";
  if (!original.startsWith(prefix)) return original;
  const file = copies.get(original.slice(prefix.length));
  if (!file) return original;

  // A missing static file retries the canonical logo once, then PublicTeamBadge
  // keeps its normal text fallback if the canonical logo fails too.
  const path = "/team-badges/" + file;
  return path === failedUrl ? original : path;
}
