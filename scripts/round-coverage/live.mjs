import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// PGlite has no scheduler. Exercise the migration on a local stand-in,
// including the guard against accidentally replacing a concurrent edit.
export async function migrateLive(db,sql,advance) {
  const cmd = "select exists (select 1 from public.premier_due_v1()) or false as games, 24 as television";
  const md5 = createHash("md5").update(cmd).digest("hex");
  await db.exec(advance + `
    create trigger advance_revision before update on public.matches
      for each row execute function public.advance_match_live_revision();
    create schema cron;
    create table cron.job(jobid bigint,jobname text,command text);
    insert into cron.job values(1,'jornada-liga-diretos-resumos-v1','${cmd}');
    create function cron.alter_job(jid bigint, command text) returns void language sql
      as $$ update cron.job set command=$2 where jobid=$1 $$;
  `);
  await assert.rejects(db.exec("begin;\n"+sql+"\ncommit;"),/Live schedule changed/);
  await db.exec("rollback");
  await db.exec("begin;\n"+sql.replace("7e9f7a6a6aa6ecf7826ff0a7f618f52a",md5)+"\ncommit;");
  assert.equal((await db.query("select command from cron.job")).rows[0].command,
    cmd.replace("public.premier_due_v1","public.league_live_due_v1"));
}

export async function liveCases(db) {
  const query = async (q,args=[]) => (await db.query(q,args)).rows;
  await db.exec(`begin;
    grant update on public.matches to service_role;
    insert into public.competitions(slug) values ('liga-portugal-2'),('la-liga'),('serie-a'),('bundesliga'),('ligue-1');
    insert into public.seasons(competition_id) select id from public.competitions where slug not in ('other','liga-portugal','premier-league');
    insert into public.matchdays(season_id,number) select s.id,11 from public.seasons s;
    insert into public.teams(slug,name) select x,x from unnest(array['fc-porto-b','torreense','real-madrid','barcelona','juventus','inter-de-milao','borussia-dortmund','bayern-munchen','paris-saint-germain','lille','nice','lyon','monaco']) x;
    insert into public.matches(competition_id,season_id,matchday_id,home_team_id,away_team_id,status,kickoff_at,coverage_override)
      select c.id,s.id,d.id,h.id,a.id,g.status,date_trunc('second',now())+g.mins*interval '1 minute',g.override
      from (values
        ('liga-portugal-2','fc-porto-b','torreense',-107,'scheduled',null::boolean),
        ('la-liga','real-madrid','barcelona',-107,'scheduled',null),
        ('serie-a','juventus','inter-de-milao',-107,'scheduled',null),
        ('bundesliga','borussia-dortmund','bayern-munchen',-107,'scheduled',null),
        ('ligue-1','paris-saint-germain','lille',-107,'scheduled',null),
        ('ligue-1','monaco','nice',-3,'scheduled',true),
        ('ligue-1','lyon','lille',-107,'scheduled',null),
        ('serie-a','juventus','chelsea',-107,'scheduled',false),
        ('liga-portugal-2','fc-porto-b','porto',-107,'live',true),
        ('ligue-1','paris-saint-germain','lyon',-301,'scheduled',true),
        ('bundesliga','borussia-dortmund','lille',-3,'postponed',true),
        ('la-liga','barcelona','real-madrid',10,'scheduled',true),
        ('other','braga','porto',-3,'scheduled',true)
      ) g(league,h,a,mins,status,override)
      join public.competitions c on c.slug=g.league join public.seasons s on s.competition_id=c.id
      join public.matchdays d on d.season_id=s.id and d.number=11
      join public.teams h on h.slug=g.h join public.teams a on a.slug=g.a;
    set role service_role;
  `);
  const eligible = await query("select * from public.liga_desk_fixtures_v6() order by home_slug");
  assert.deepEqual(eligible.map(m=>m.home_slug),["borussia-dortmund","brighton-hove-albion","fc-porto-b","juventus","monaco","paris-saint-germain","real-madrid",null]);
  assert.equal((await query("select * from public.liga_desk_fixtures_v5()")).length,2);
  assert.equal((await query("select * from public.league_live_due_v1()")).length,7);
  const step = (m,phase,minute,home,goals=[],version=m.live_revision) =>
    query("select live_revision::int as v from public.league_live_step_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10)",
      [m.id,m.competition_slug,m.kickoff_at,version,m.home_slug,m.away_slug,phase,minute,home,JSON.stringify(goals)]);
  const early = eligible.find(m=>m.home_slug==="monaco");
  assert.deepEqual(await step(early,"finished",90,0),[]);
  assert.deepEqual(await step(early,"live",20,0),[]);
  assert.deepEqual(await step(early,"live",2,0),[{v:1}]);
  await query("update public.matches set is_clock_running=false,home_score=1 where id=$1",[early.id]);
  assert.deepEqual(await step(early,"live",3,2,[],1),[]);
  assert.deepEqual(await step(early,"live",3,2,[],2),[]);
  assert.deepEqual(await step(eligible.at(-1),"live",2,0),[]);
  const goals = [{side:"home",name:"Marcador",minute:19}];
  for (const m of eligible.filter(x=>x.round_no===11 && x.coverage_auto)) {
    assert.equal(m.live_revision,0);
    for (const change of [{competition_slug:"premier-league"},{away_slug:"other"},{kickoff_at:new Date(0)}])
      assert.deepEqual(await step({...m,...change},"live",1,0),[]);
    assert.deepEqual(await step(m,"live",1,0),[{v:1}]);
    assert.deepEqual(await step(m,"live",19,1,goals,0),[]);
    assert.deepEqual(await step(m,"live",19,2,goals,1),[]);
    assert.deepEqual(await step(m,"live",19,1,[{...goals[0],side:"away"}],1),[]);
    assert.deepEqual(await step(m,"live",19,1,[],1),[{v:2}]);
    assert.deepEqual(await step(m,"live",19,1,goals,2),[{v:3}]);
    assert.deepEqual(await step(m,"live",19,0,[],3),[]);
    assert.deepEqual(await step(m,"halftime",45,1,[],3),[{v:4}]);
    assert.deepEqual(await step(m,"live",45,1,[],4),[]);
    assert.deepEqual(await step(m,"live",46,1,[],4),[{v:5}]);
    assert.deepEqual(await step(m,"finished",90,1,[],5),[{v:6}]);
    assert.deepEqual(await step(m,"live",90,1,[],6),[]);
    assert.deepEqual(await query("select status,is_clock_running,premier_goals from public.matches where id=$1",[m.id]),
      [{status:"finished",is_clock_running:false,premier_goals:goals}]);
  }
  assert.deepEqual((await query("select league from public.league_live_due_v1()")),[{league:"premier-league"}]);
  for (const role of ["anon","authenticated"]) {
    assert.equal((await query("select count(*)::int as n from pg_proc where proname in ('league_live_due_v1','liga_desk_fixtures_v6','league_live_step_v1') and has_function_privilege($1,oid,'execute')",[role]))[0].n,0);
  }
  await db.exec("rollback");
  console.log("OK 5 new leagues, live cycle, time window, concurrent edits, manual pause, FT, scorers, role checks and cron guard");
}
