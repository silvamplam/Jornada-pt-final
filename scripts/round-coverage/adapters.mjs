import assert from "node:assert/strict";
export async function run(db) {
  const rows = async (q,params=[]) => (await db.query(q,params)).rows;
  await db.exec(`
    insert into public.competitions(slug) values ('premier-league'),('liga-portugal'),('other');
    insert into public.seasons(competition_id) select id from public.competitions;
    insert into public.matchdays(season_id,number) select s.id,n from public.seasons s cross join generate_series(1,3) as n;
    insert into public.teams(slug,name) select x,x from unnest(array['arsenal','brighton-hove-albion','ipswich-town','fulham','leeds','coventry-city','chelsea','porto','braga','wolves','sunderland']) x;
    insert into public.broadcast_channels(name,country) values('DAZN 1','Portugal');
    insert into public.matches(competition_id,season_id,matchday_id,home_team_id,away_team_id,status,kickoff_at,scheduled_date,home_score,away_score,coverage_override)
      select c.id,s.id,d.id,h.id,a.id,g.status,now()+g.hrs*interval '1 hour',((now()+g.hrs*interval '1 hour') at time zone 'Europe/Lisbon')::date,g.hs,g.ascore,g.override
      from (values
        ('premier-league',1,'arsenal','wolves',-72,'finished',6,0,null::boolean),
        ('premier-league',1,'brighton-hove-albion','fulham',-72,'finished',4,0,null),
        ('premier-league',1,'leeds','sunderland',-72,'finished',1,0,null),
        ('premier-league',2,'brighton-hove-albion','ipswich-town',-1,'scheduled',null,null,null),
        ('premier-league',2,'chelsea','sunderland',-1,'scheduled',null,null,false),
        ('premier-league',2,'wolves','leeds',-1,'scheduled',null,null,null),
        ('premier-league',2,'arsenal','fulham',23,'scheduled',null,null,false),
        ('premier-league',3,'brighton-hove-albion','leeds',54,'scheduled',null,null,null),
        ('premier-league',3,'wolves','sunderland',54,'scheduled',null,null,true),
        ('premier-league',3,'chelsea','ipswich-town',54,'scheduled',null,null,false),
        ('liga-portugal',3,'porto','braga',54,'scheduled',null,null,null)
      ) g(league,r,h,a,hrs,status,hs,ascore,override)
      join public.competitions c on c.slug=g.league join public.seasons s on s.competition_id=c.id
      join public.matchdays d on d.season_id=s.id and d.number=g.r
      join public.teams h on h.slug=g.h join public.teams a on a.slug=g.a;
    set role service_role;
  `);
  const direct = await rows("select home_slug,coverage_auto,competition_slug from public.liga_desk_fixtures_v5()");
  assert.deepEqual(direct.find(m=>m.competition_slug==="premier-league"),{home_slug:'brighton-hove-albion',coverage_auto:true,competition_slug:"premier-league"});
  assert.equal(direct.length,2);
  assert.equal((await rows("select * from public.premier_due_v1()")).length,1);
  const batch = await rows("select * from public.coverage_tv_batch_v1(72)");
  assert.equal(batch.length,1);
  assert.deepEqual(batch[0].fixtures.map(m=>m.home_slug).sort(),["brighton-hove-albion","porto","wolves"]);
  const manual=batch[0].fixtures.find(m=>m.home_slug==="wolves");
  assert.equal(manual.coverage_auto,false);
  assert.equal(manual.coverage_override,true);
  const auto=batch[0].fixtures.find(m=>m.home_slug==="brighton-hove-albion");
  assert.equal(auto.coverage_auto,true);
  assert.equal(auto.coverage_override,null);
  assert.equal((await rows("select * from public.coverage_tv_batch_v1(24)")).length,0);
  assert.equal((await rows("select m.coverage_auto from public.matches m where id=$1",[auto.id]))[0].coverage_auto,true);
  assert.equal((await rows("select has_function_privilege('anon','public.coverage_auto(public.matches)','execute') as allowed"))[0].allowed,false);
  await db.exec("reset role");
  await rows("update public.matches set coverage_override=false where id=$1",[auto.id]);
  assert.equal((await rows("select * from public.coverage_tv_due_v1(72,$1)",[auto.id])).length,0);
  assert.equal((await rows("select count(*)::int as n from jornada_coverage.rounds where locked"))[0].n,2);
  console.log("OK service_role, TV windows, manual selection, opt-out, Premier + 1ª Liga, permissions");
}
