export type PremierGoal = { name:string; minute:number; side:"home"|"away"; added?:number };
export type CoverageFields = { coverage_override?:boolean|null; premier_goals?:PremierGoal[]|null };

const premierClubs = new Set(["arsenal", "chelsea", "manchester-city", "manchester-united"]);

// The individual decision belongs to the fixture and survives rescheduling.
export function coverageSelected(slug: string, homeSlug?: string | null, awaySlug?: string | null, override?: boolean | null): boolean {
  return override ?? (slug === "liga-portugal" ||
    (slug === "premier-league" && (premierClubs.has(homeSlug ?? "") || premierClubs.has(awaySlug ?? ""))));
}
