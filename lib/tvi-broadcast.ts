// The Liga lists the pair as TVI / V+. Keep the listing distinct from either
// channel in the agenda. A standalone V+ (also branded V+ TVI) is not TVI.
export function isJointTviListing(name: string | null | undefined): boolean {
  if (!name) return false;
  const key = name.toLowerCase().replace(/\s+/g, "");
  return /^tvi(?:[/,&|+;-]|ou|e)?v(?:\+|plus|mais)(?:tvi)?$/.test(key)
    || /^v(?:\+|plus|mais)(?:[/,&|+;-]|ou|e)tvi$/.test(key);
}
