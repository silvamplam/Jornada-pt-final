// A throwaway PostgreSQL database. No project configuration or URL is needed.
// Run "npm ci && npm test" in scripts/round-coverage.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { rankingCases } from "./ranking-cases.mjs";
import { run } from "./adapters.mjs";

import { migrateLive, liveCases } from "./live.mjs";
import { migrateRoma } from "./roma.mjs";
import { immediateTv } from "./immediate-tv.mjs";

const db = new PGlite();
const load = name => readFileSync(new URL(name,import.meta.url), "utf8");
const migrations = "../../supabase/migrations/";
function between(text,start,end) {
  const offset = text.indexOf(start);
  const stop = text.indexOf(end,offset);
  if (offset<0 || stop<offset) throw Error("Missing SQL block: " + start);
  return text.slice(offset,stop);
}
try {
  await db.exec(load("schema.sql"));
  // Replay the production predicates and guard, excluding pg_cron and schedules.
  const premier = load(migrations+"20270101233800_match_coverage.sql");
  const tv = load(migrations+"20270102003700_coverage_tv.sql");
  await db.exec(between(premier, "create function public.lock", "-- A newly confirmed"));
  await db.exec(between(premier, "create function public.premier_due", "-- Preserve the existing"));
  await db.exec(between(tv, "create function public.coverage_tv_due", "-- Reuse the authenticated"));
  await db.exec("begin;\n"+load(migrations+"20270102092000_league_round_coverage.sql")+"\ncommit;");
  await migrateLive(db,load(migrations+"20270102094000_selected_league_live.sql"),
    between(premier, "create or replace function public.advance_match_live_revision", "-- Bound all"));
  const roma = load(migrations+"20270102110552_serie_a_roma_coverage.sql");
  await immediateTv(db,load(migrations+"20270102115846_immediate_club_coverage_tv.sql"),roma);
  await migrateRoma(db,roma);
  await rankingCases(db);
  await run(db);
  await liveCases(db);
} finally {
  await db.close();
}
