// Run from the repository root with an isolated installation of @electric-sql/pglite@0.6.4.
// node scripts/test-live-classification-queue.mjs /path/to/temporary/node_modules
// No connection strings, production reads or network calls.
import {createRequire} from "node:module";
import {resolve} from "node:path";
const {PGlite}=createRequire(resolve(process.argv[2]||"node_modules","fixture.js"))("@electric-sql/pglite");
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const sql=readFileSync("supabase/migrations/20261228222200_jornada_live_classification_queue.sql","utf8");
const id="00000000-0000-4000-8000-000000000001";
const id2="00000000-0000-4000-8000-000000000002";
const sign="public.liga_write_body_v1(uuid,uuid,timestamptz,bigint,text,integer,integer,uuid,text,timestamptz,text,integer,jsonb,text,text,text,jsonb)";
await db.exec(`
create role service_role; create role authenticated; create role anon;
create schema jornada_private;
create table public.editorial_articles(id uuid primary key,label text,title text,subtitle text,status text,body text);
insert into public.editorial_articles values ('${id}','DIRETO | Benfica','abc','sub','published','texto'), ('${id2}','DIRETO | Porto','xy','xyz','published','texto');
grant select, update on public.editorial_articles to service_role;
create table public.audit(l text[],base text);
create function jornada_private.refresh_matchday_editorial_bank_automatic_classifications(p_source_ids text[], p_refresh_distribution boolean)
returns integer language plpgsql as $$
begin
if current_setting('fixture.fail',true) = '1' then raise exception 'test-fail-57014'; end if;
insert into public.audit select p_source_ids, string_agg(body,',' order by id) from public.editorial_articles where id::text=any(p_source_ids);return 1;
end $$;
create function jornada_private.refresh_automatic_classifications_from_articles_update() returns trigger language plpgsql security definer set search_path = '' as $$begin return null;end$$;
create trigger refresh_contextual_classification_from_articles_update after update on public.editorial_articles referencing old table as old_rows new table as new_rows for each statement execute function jornada_private.refresh_automatic_classifications_from_articles_update();
create function ${sign} returns void language plpgsql security invoker set search_path='' as $$
begin
update public.editorial_articles set body=$14,title=coalesce($15,title) where id=$8;
end$$;
`);
await db.exec(sql);
const one=async(s)=>(await db.query(s)).rows[0];
const count=async()=>+(await one("select count(*) as n from public.audit")).n;
const pending=async()=>+(await one("select count(*) as n from jornada_private.live_classification_pending")).n;
const live=(id,n,title=null,head=true)=>db.exec(`set role service_role; set request.path='/rpc/liga_write_body_v1'; set request.method='POST'; set request.headers = '${head?'{"x-jornada-live-queue":"v1"}':'{}'}';
select public.liga_write_body_v1(null,null,null,null,null,null,null,'${id}',null,null,null,null,null,'${n}',${title?"'"+title+"'":"null"},null,null);
reset role;`);
const drain=()=>db.exec("set role service_role; select public.liga_flush_classifications_v1(); reset role;");
await live(id,'old',null,false);
assert.equal(await count(),1);
for(let i=1;i<=26;i++)await live(id,"r"+i);
await live(id2,"gol");
assert.equal(await pending(),27);
assert.equal(await count(),1);
await db.exec("set fixture.fail = '1'");
await assert.rejects(drain(),/test-fail-57014/);
await db.exec("reset role; set fixture.fail = '0'");
assert.equal(await pending(),27);
await drain();await drain();
assert.equal(await pending(),0);assert.equal(await count(),2);
assert.deepEqual((await one("select * from public.audit where cardinality(l)=2")), {l:[id,id2],base:"r26,gol"});
await live(id,'var','Título');
assert.equal(await count(),3);
await db.exec("set role service_role;set request.path='/editorial_articles';set request.method='PATCH';update public.editorial_articles set body='humano' where id='"+id+"';reset role;");
assert.equal(await count(),4);
await db.exec("update public.editorial_articles set status='archived' where id='"+id+"';");
assert.equal(await count(),5);
await db.exec("update public.editorial_articles set body=body;");
assert.equal(await count(),5);
assert.equal(await pending(),0);
for(const who of ['anon','authenticated']) {
 await assert.rejects(db.exec("set role "+who+"; select public.liga_flush_classifications_v1();"),/permission denied/);
 await db.exec("reset role;");
}
console.log("Passed: legacy, 26+1 bodies / 2 games / 1 batch, persisted after failure, title, manual, withdrawal, identical, privileges.");
await db.exec(`create schema cron;create table public.matches(status text,kickoff_at timestamptz);create table cron.job_run_details(
runid bigint primary key, jobid bigint, status text, start_time timestamptz, end_time timestamptz, command text);
insert into cron.job_run_details select i,5,'succeeded',null,now()-interval '15 days','sensitive' from generate_series(1,205)i;
insert into cron.job_run_details values (206,6,'failed',null,now()-interval '31 days','old'),(207,6,'failed',null,now()-interval '15 days','recent'),
(208,6,'succeeded',null,now()-interval '13 days','recent'),(209,6,'running',null,null,'live');`);
const archive=readFileSync("scripts/archive-cron-runs.sql","utf8");
const runs=async()=>+(await one("select count(*) as n from cron.job_run_details")).n;
await db.exec(archive);assert.equal(await runs(),209);
await db.exec("set jornada.approved_cron_archive = '14d-30d';insert into public.matches values ('live',now());");
await assert.rejects(db.exec(archive),/deferred/);
await db.exec("rollback;truncate public.matches");
assert.equal(await runs(),209);
await db.exec(archive);assert.equal(await runs(),9);
await db.exec(archive);assert.equal(await runs(),3);
assert.equal(+(await one("select count(*) as n from jornada_private.cron_run_archive")).n,206);
console.log("Passed: preview, protected live game, batch 200+6, retained recent and running.");
await db.close();
