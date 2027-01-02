import assert from "node:assert/strict";

// Replay the addition of Roma in isolation. No real HTTP requests or scheduler.
export async function immediateTv(db, sql, roma) {
  const rows = async (q,args=[]) => (await db.query(q,args)).rows;
  await db.exec("begin");
  try {
    await db.exec(`
      alter table cron.job add active boolean default true;
      create schema extensions;
      create function extensions.gen_random_bytes(integer) returns bytea language sql as
        $$ select uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) $$;
      create function extensions.digest(bytea,text) returns bytea language sql as
        $$ select sha256($1) $$;
      create schema jornada_private;
      create table jornada_private.match_video_summary_automation_tokens(token_hash text primary key,expires_at timestamptz);
      create schema net;
      create table net.calls(n bigserial, url text, body jsonb);
      create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
        returns bigint language sql as $$ insert into net.calls(url,body) values ($1,$2) returning n $$;
    `);
    await db.exec(sql);
    await db.exec(`
      insert into public.competitions(slug) values ('serie-a');
      insert into public.seasons(competition_id) select id from public.competitions;
      insert into public.matchdays(season_id,number) select id,n from public.seasons cross join generate_series(1,9) n;
      insert into public.teams(slug,name) select x,x from unnest(array['as-roma','lecce','como','genoa','torino','juventus','inter-de-milao']) x;
      insert into public.broadcast_channels(name,country) values ('Sport TV 1','Portugal'),('Sport TV','Portugal');
      insert into public.matches(competition_id,season_id,matchday_id,home_team_id,away_team_id,status,kickoff_at,
                                 scheduled_date,coverage_override,broadcast_channel_id)
        select s.competition_id,s.id,d.id,h.id,a.id,g.phase,t.kick,(t.kick at time zone 'Europe/Lisbon')::date,g.choice,b.id
        from (values
          (1,'juventus','inter-de-milao',6,'scheduled',null::boolean,null::text),
          (1,'como','torino',-4,'finished',null,null),
          (1,'as-roma','lecce',7,'scheduled',null,null),
          (2,'torino','as-roma',48,'scheduled',null,'Sport TV'),
          (3,'as-roma','juventus',72,'scheduled',null,null),
          (4,'as-roma','como',73,'scheduled',null,null),
          (5,'lecce','as-roma',33,'scheduled',false,null),
          (6,'como','as-roma',19,'scheduled',null,'Sport TV 1'),
          (7,'as-roma','genoa',-1,'live',null,null),
          (8,'genoa','as-roma',null,'scheduled',null,null),
          (9,'as-roma','torino',12,'postponed',null,null)
        ) g(round_no,h,a,hrs,phase,choice,channel)
        cross join lateral (select now()+g.hrs*interval '1 hour' as kick) t
        join public.matchdays d on d.number=g.round_no join public.seasons s on s.id=d.season_id
        join public.teams h on h.slug=g.h join public.teams a on a.slug=g.a
        left join public.broadcast_channels b on b.name=g.channel;
    `);
    const fixtures = await rows(`select m.id, d.number, h.slug from public.matches m
      join public.teams h on h.id=m.home_team_id join public.matchdays d on d.id=m.matchday_id`);
    const id = (n,home) => fixtures.find(m=>m.number===n && (!home || home===m.slug)).id;
    const calls = () => rows(`select c.url,c.body, t.expires_at>now() as authorized from net.calls c
      left join jornada_private.match_video_summary_automation_tokens t
        on t.token_hash=encode(sha256(convert_to(c.body->>'token','UTF8')),'hex') order by n`);
    const requests = async () => (await calls()).map(({url,body,authorized})=>{
      assert.equal(url,"https://www.jornada.pt/api/cron/jornada/video-summaries");
      assert.equal(authorized,true);
      assert.match(body.token,/^[0-9a-f]{64}$/);
      assert.equal(body.games,false);
      assert.equal(body.television,72);
      return body.televisionMatches.sort();
    });
    const initial = [id(1,"juventus"),id(3)].sort();
    assert.deepEqual(await requests(),[initial]);
    // Include a locked round, a generic channel and a previously covered opponent.
    await db.exec(roma);
    const added = [id(1,"as-roma"),id(2),id(3)].sort();
    assert.deepEqual(await requests(),[initial,added]);
    await db.exec(roma);
    await db.exec("update jornada_coverage.rounds set locked=true");
    // A veto between dispatch and execution must also take effect.
    await rows("update public.matches set coverage_override=false where id=$1",[id(2)]);
    await db.exec("set role service_role");
    const batch = await rows("select fixtures from public.coverage_tv_selection_v1($1)",[added]);
    assert.deepEqual(batch[0].fixtures.map(x=>x.id).sort(),[id(1,"as-roma"),id(3)].sort());
    await db.exec("reset role");
    const drop = "update jornada_coverage.rounds set teams=array_remove(teams,(select id from public.teams where slug='as-roma'))";
    await db.exec(drop);
    await db.exec("update cron.job set active=false");
    await db.exec(roma);
    await db.exec("update cron.job set active=true");
    await db.exec(drop);
    // Failure to enqueue must neither roll back the selection nor leave a token.
    await db.exec("alter table net.calls add constraint offline check(false) not valid");
    await db.exec(roma);
    assert.deepEqual(await requests(),[initial,added]);
    assert.equal((await rows("select * from jornada_private.match_video_summary_automation_tokens")).length,2);
    console.log("OK immediate TV on enrollment, 72h, existing picks, exclusions, pause and transport failure");
  } finally {
    await db.exec("rollback");
  }
}
