export type PremierGoal = { name:string; minute:number; side:"home"|"away"; added?:number };
export type CoverageFields = {
  coverage_override?:boolean|null;
  coverage_auto?:boolean|null;
  premier_goals?:PremierGoal[]|null;
};

// Also works for a cached fixture without the new projection. Never infer a
// league position from the order of the games returned to the browser.
const fixed = new Map([
  ["liga-portugal-2", ["benfica-b", "fc-porto-b", "sporting-cp-b"]],
  ["premier-league", ["arsenal", "chelsea", "manchester-city", "manchester-united"]],
  ["la-liga", ["fc-barcelona", "real-madrid", "atletico-de-madrid"]],
  ["serie-a", ["juventus", "inter-de-milao", "ac-milan", "milan", "fiorentina", "as-roma"]],
  ["bundesliga", ["bayern-munchen", "borussia-dortmund"]],
  ["ligue-1", ["paris-saint-germain"]],
]);

export function fixedCoverage(slug: string, home?: string | null, away?: string | null) {
  const clubs = fixed.get(slug);
  return slug === "liga-portugal" || !!clubs && (clubs.includes(home ?? "") || clubs.includes(away ?? ""));
}

// The round snapshot includes the permanent clubs. Individual decisions
// remain independent of it and follow the fixture after rescheduling.
export function coverageSelected(slug: string, home?: string | null, away?: string | null,
  override?: boolean | null, automatic?: boolean | null): boolean {
  return override ?? automatic ?? fixedCoverage(slug, home, away);
}
