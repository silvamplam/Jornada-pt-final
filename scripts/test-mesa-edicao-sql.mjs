// Executa sem rede, contas, cron ou variáveis de ligação. Apenas DDL das tabelas
// necessárias. O ensaio não inclui os serviços externos de imagens e autenticação.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = name => readFileSync("supabase/migrations/" + name + ".sql","utf8").replaceAll("\r\n","\n");
function piece(text, from, until = "\n);") {
  const start = text.indexOf(from);
  const end = text.indexOf(until,start);
  assert.ok(start !== -1 && end > start,from);
  return text.slice(start, until === "\n);" ? end + until.length : end);
}

try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; set jornada.test_database='isolated'");
  const base = readFileSync(".ci/migration-replay/baseline.sql","utf8").replaceAll("\r\n","\n");
  for (const name of ["competitions","seasons","matchdays","teams","matches","editorial_articles",
    "newsroom_articles","newsroom_article_snapshots","matchday_latest_news","matchday_editorial_bank_items"]) {
    await db.exec(piece(base, 'create table "public"."' + name + '" ('));
  }
  await db.exec(piece(sql("20260815230610_matchday_editorial_desk_real_apply"),"create table if not exists public.matchday_editorial_desk_control"));
  const zones = sql("20260901082156_matchday_live_layout_zones_blocks_shadow");
  await db.exec(piece(zones, "create table public.matchday_live_layout_zones"));
  await db.exec(piece(zones, "create table public.matchday_live_layout_blocks"));
  await db.exec(piece(sql("20260901145408_matchday_live_layout_placements_shadow"),
    "alter table public.matchday_editorial_bank_items", "create unique index matchday_live_layout_placements_non_zone_slot_key"));
  await db.exec(piece(sql("20260906234000_matchday_live_layout_latest_companion_v22"),"create table public.matchday_live_layout_latest_companion"));
  await db.exec(piece(sql("20260926205936_newsroom_canonical_article_sources"),"create table public.newsroom_editorial_article_sources"));
  await db.exec(sql("20261207105237_match_chronicles"));
  await db.exec(piece(sql("20261214141140_newsroom_media_agenda"),"create schema","-- Called only"));
  await db.exec(sql("20261220230831_match_press_conferences"));
  await db.exec(piece(sql("20261221001006_liga_official_lineups_provisional_reports"),"create table public.liga_match_coverage"));
  await db.exec(sql("20261227101000_matchday_live_side_compositions"));
  // A relação das Últimas é privada. Usar o leitor v22 real, com os dados
  // alheios à relação simulados. A leitura direta deve falhar como no servidor.
  await db.exec(`
    grant select on all tables in schema public to service_role;
    revoke all on public.matchday_live_layout_latest_companion from service_role;
    create schema jornada_private;
    create table public.matchday_live_layout_workspace_settings(matchday_id uuid, faixa_public_title text);
    create table public.matchday_editorials(matchday_id uuid, roundup_video_heading text, video_highlight_section_title text);
    create function jornada_private.matchday_live_layout_workspace_token_v22(uuid,text)
      returns text language sql stable as $$ select 'local'::text $$;
    create function public.read_matchday_live_layout_workspace_v13(uuid,text)
      returns table(zones jsonb,blocks jsonb,placements jsonb,bank_items jsonb,state_memory jsonb,
        explicit_bank_item_ids jsonb,displaced_bank_item_ids jsonb,worked_bank_item_ids jsonb,
        legacy_zone_projection jsonb,workspace_settings jsonb,physical_cutover jsonb)
      language sql stable as $$
        select null::jsonb,null::jsonb,null::jsonb,null::jsonb,null::jsonb,null::jsonb,
          null::jsonb,null::jsonb,null::jsonb,null::jsonb,null::jsonb
        where $2 = 'public_physical_reader_v1'
      $$;
  `);
  await db.exec(sql("20260924134717_matchday_public_reader_json_null_hotfix"));
  await db.exec(sql("20261227164008_mesa_edicao"));
  await db.exec(sql("20261229002229_live_opening_picks"));
  await db.exec(sql("20261229010242_live_single_side_story"));
  await db.exec(sql("20270101143000_match_press_cross_matchday"));
  await db.exec(readFileSync("supabase/sql/mesa-edicao-local-test.sql","utf8"));
  await db.exec(readFileSync("supabase/sql/match-press-cross-matchday-local-test.sql","utf8"));
  await db.exec(readFileSync("supabase/sql/live-opening-picks-local-test.sql","utf8"));
  await db.exec("set role service_role");
  await assert.rejects(db.exec("select * from public.newsroom_mesa_edition_v1()"), /edition-ambiguous/);
  console.log("Mesa · migração, acessos, projeção, CI, Últimas, concorrência e paginação verificadas.");
} catch (error) {
  console.error(error.message, error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
