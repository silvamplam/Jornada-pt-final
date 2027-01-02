import assert from "node:assert/strict";

// Check both pre-existing, frozen rounds and future calendars. The older
// round has no final scores, so no one qualifies through the standings.
export async function migrateRoma(db, sql) {
  const rows = async q => (await db.query(q)).rows;
  const snapshot = () => rows(`select d.number, r.locked, m.coverage_override, m.live_revision,
    public.coverage_auto(m) as automatic, r.teams from public.matches m
    join public.matchdays d on m.matchday_id=d.id
    join jornada_coverage.rounds r on r.matchday_id=d.id
    join public.teams t on t.id in (m.home_team_id,m.away_team_id)
    where t.slug='as-roma' order by d.number`);
  await db.exec(`begin;
    insert into public.competitions(slug) values ('serie-a');
    insert into public.seasons(competition_id) select id from public.competitions;
    insert into public.matchdays(season_id,number) select s.id,n from public.seasons s cross join generate_series(1,5) as n;
    insert into public.teams(slug,name) select x,x from unnest(array['as-roma','lecce','como','genoa','torino','fiorentina']) x;
    insert into public.matches(competition_id,season_id,matchday_id,home_team_id,away_team_id,status,kickoff_at,scheduled_date,coverage_override)
      select s.competition_id,s.id,d.id,h.id,a.id,g.status,now()+g.hrs*interval '1 hour',
          ((now()+g.hrs*interval '1 hour') at time zone 'Europe/Lisbon')::date,g.veto
      from (values
        (1,'as-roma','lecce',-170,'finished',null::boolean),
        (2,'fiorentina','lecce',-24,'finished',null),
        (2,'como','as-roma',8,'scheduled',null),
        (3,'as-roma','genoa',-1,'halftime',null),
        (4,'torino','as-roma',36,'scheduled',false),
        (5,'as-roma','lecce',66,'scheduled',null)
      ) g(round_no,h,a,hrs,status,veto)
      join public.matchdays d on d.number=g.round_no join public.seasons s on s.id=d.season_id
      join public.teams h on h.slug=g.h join public.teams a on a.slug=g.a;`);
  const before = await snapshot();
  assert.deepEqual(before.map(x=>x.automatic), [false,false,false,false,false]);
  assert.equal(before[1].locked,true);
  await db.exec(sql);
  const after = await snapshot();
  assert.deepEqual(after.map(x=>x.automatic), [false,true,true,true,true]);
  const [{id}] = await rows("select id from public.teams where slug='as-roma'");
  assert.deepEqual(after,before.map((r,i)=>i ? {...r,teams:[...r.teams,id],automatic:true} : r));
  assert.equal((await rows("select * from public.coverage_tv_due_v1(72)")).length,2);
  assert.equal((await rows("select * from public.league_live_due_v1()"))[0]?.home_slug,"as-roma");
  await db.exec(sql);
  assert.deepEqual(await snapshot(),after);
  await db.exec("rollback");
  await db.exec("begin;\n"+sql+"\ncommit;");
  console.log("Roma migration, manual veto, TV and live coverage passed");
}
