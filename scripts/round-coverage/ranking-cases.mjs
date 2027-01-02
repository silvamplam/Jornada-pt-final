import assert from "node:assert/strict";

// Isolated PGlite database only. Run after the migration, before other fixtures.
export async function rankingCases(db) {
  const query = async (sql, params = []) => (await db.query(sql, params)).rows;
  const id = async (sql, params) => (await query(sql + " returning id", params))[0].id;
  let checks = 0;
  async function league(slug, label = "2026/27") {
    let c = (await query("select id from public.competitions where slug=$1", [slug]))[0]?.id;
    c ??= await id("insert into public.competitions(slug) values ($1)", [slug]);
    const s = await id("insert into public.seasons(competition_id,label,starts_on,ends_on) values ($1,$2,current_date-120,current_date+150)", [c, label]);
    const rounds = new Map(), teams = new Map();
    async function team(name) {
      if (!teams.has(name)) {
        const key = (await query("select id from public.teams where slug=$1", [name]))[0]?.id ??
          await id("insert into public.teams(slug,name) values ($1,$1)", [name]);
        teams.set(name, key);
      }
      return teams.get(name);
    }
    async function game(round, home, away, days = 2, score = null) {
      if (!rounds.has(round)) {
        rounds.set(round, await id("insert into public.matchdays(season_id,number,starts_on) values ($1,$2,current_date+$3::int)", [s, round, days]));
      }
      return id(`insert into public.matches(competition_id, season_id, matchday_id,
         home_team_id,away_team_id,status,kickoff_at,scheduled_date,home_score,away_score)
         values ($1,$2,$3,$4,$5,$6,now()+$7::int*interval '1 day',current_date+$7::int,$8,$9)`,
        [c,s,rounds.get(round),await team(home),await team(away),score ? "finished" : "scheduled",
          days, score?.[0] ?? null, score?.[1] ?? null]);
    }
    async function check(matchId, expected, message, effective = expected) {
      const [row] = await query(`select public.coverage_auto(m) as automatic,
        coalesce(m.coverage_override,public.coverage_auto(m)) as effective
        from public.matches m where m.id=$1`, [matchId]);
      assert.deepEqual(row, {automatic:expected,effective}, slug + " " + message);
      checks++;
    }
    return {game, check};
  }
  await db.exec("begin");
  try {
    // This first phase has no completed matches in any season. No alphabetical leaders.
    const policies = [
      ["liga-portugal", ["arouca","alverca"], [], []],
      ["liga-portugal-2", ["benfica-b","fc-porto-b","sporting-cp-b"],
        ["sporting-cp-b","benfica-b","fc-porto-b","lourosa","penafiel","academica","tondela"],
        ["lourosa","penafiel","academica"]],
      ["la-liga", ["fc-barcelona","atletico-de-madrid","real-madrid"],
        ["fc-barcelona","real-madrid","atletico-de-madrid","real-betis","sevilla"], ["real-betis"]],
      ["serie-a", ["juventus","ac-milan","inter-de-milao","fiorentina","as-roma"],
        ["lazio","inter-de-milao","ac-milan","as-roma","como"], ["lazio"]],
      ["bundesliga", ["bayern-munchen","borussia-dortmund"],
        ["bayer-leverkusen","freiburg","borussia-dortmund","leipzig"], ["bayer-leverkusen","freiburg"]],
      ["ligue-1", ["paris-saint-germain"],
        ["paris-saint-germain","olympique-de-marseille","paris-fc"], ["olympique-de-marseille"]],
      ["premier-league", ["arsenal","chelsea","manchester-united","manchester-city"],
        ["arsenal","manchester-city","brighton"], []],
    ];
    for (const [slug, fixed, ordered, variable] of policies) {
      const {game, check} = await league(slug, slug === "ligue-1" ? "2025/26" : "2026/27");
      const names = [...new Set([...fixed,...ordered])];
      const ids = new Map();
      for (const [index, name] of names.entries()) {
        const opponent = slug + "-neutral-" + index;
        const home = index % 2 ? name : opponent;
        const away = index % 2 ? opponent : name;
        const match = await game(2, home, away);
        ids.set(name, match);
        await check(match, fixed.includes(name), "no results " + name);
      }
      const neutral = await game(2, slug+"-x",slug+"-y");
      await check(neutral, slug === "liga-portugal", "neutral match");
      // Same points, different goal differences. Rankings are independent by competition.
      for (const [i,name] of ordered.entries()) {
        const goals = ordered.length-i;
        const opponent = slug+"-opponent-"+i;
        if (i % 2) await game(1,opponent,name,-7,[0,goals]);
        else await game(1,name,opponent,-7,[goals,0]);
      }
      for (const [name,match] of ids) {
        await check(match, fixed.includes(name) || variable.includes(name), "after results " + name);
      }
      await check(neutral, slug === "liga-portugal", "no backfilling");
      if (slug === "liga-portugal") {
        await query("update public.matches set coverage_override=false where id=$1", [neutral]);
        await check(neutral,true,"manual exclusion",false);
      }
    }

    // Roma in the top three does not grant a place to the fourth club.
    {
      const {game,check} = await league("serie-a","2027/28");
      await game(1,"as-roma","como",-7,[4,0]);
      await game(1,"lazio","lecce",-7,[3,0]);
      await game(1,"napoli","pisa",-7,[2,0]);
      await game(1,"torino","genoa",-7,[1,0]);
      await check(await game(2,"as-roma","lecce"),true,"Roma at home");
      await check(await game(2,"napoli","pisa"),true,"third place");
      await check(await game(2,"torino","como"),false,"fourth place");
    }

    // Not the top six. Only the first three eligible sides make the cut, even
    // when the B teams are at the bottom of the table.
    {
      const {game,check} = await league("liga-portugal-2","2027/28");
      await game(1,"lourosa","sporting-cp-b",-8,[4,0]);
      await game(1,"academica","benfica-b",-8,[3,0]);
      await game(1,"penafiel","fc-porto-b",-8,[2,0]);
      await game(1,"tondela","leixoes",-8,[1,0]);
      await check(await game(2,"leixoes","tondela"),false,"4th eligible side stays out");
      await check(await game(2,"fc-porto-b","sporting-cp-b"),true,"B teams below the cut");
    }

    // Two challengers tied on points, Marseille ahead on goal difference. The one-point
    // penalty comes into effect only at J15 of 2026/27 and must not affect other seasons.
    for (const season of ["2026/27","2027/28"]) {
      const {game, check} = await league("ligue-1",season);
      await game(13,"olympique-de-marseille","rennes",-14,[4,0]);
      await game(13,"lyon","lille",-14,[0,1]);
      for (const round of [14,15]) {
        const penalty = season === "2026/27" && round === 15;
        await check(await game(round,"olympique-de-marseille","monaco",round-12),!penalty,season+" OM J"+round);
        await check(await game(round,"toulouse","lille",round-12),penalty,season+" Lille J"+round);
        await check(await game(round,"paris-saint-germain","nice",round-12),true,"PSG always");
      }
    }

    const {game,check} = await league("premier-league","2027/28");
    await game(1,"tottenham","everton",-7,[6,0]);
    await game(1,"leeds","fulham",-7,[2,0]);
    await game(1,"liverpool","ipswich",-7,[1,0]);
    const opener = await game(2,"liverpool","tottenham",1);
    const late = await game(2,"leeds","newcastle",2);
    const nextLeeds = await game(3,"leeds","ipswich",7);
    const nextLiverpool = await game(3,"fulham","liverpool",7);
    await check(opener,true,"leader away");
    await check(late,true,"2nd before J2");
    await query("update public.matches set kickoff_at=now()-interval '2 hours',scheduled_date=current_date,status='live',home_score=1,away_score=0 where id=$1", [opener]);
    await check(late,true,"2nd remains during live");
    await query("update public.matches set status='finished' where id=$1", [opener]);
    await check(late,true,"Leeds still included in J2");
    await check(nextLeeds,false,"Leeds lost its place in J3");
    await check(nextLiverpool,true,"Liverpool now first in J3");
    await query("update public.matches set status='postponed',kickoff_at=null where id=$1", [late]);
    await query("update public.matches set status='scheduled',kickoff_at=now()+interval '20 days',scheduled_date=current_date+20 where id=$1", [late]);
    await check(late,true,"postponed J2 match retains its own round");
    await query("update public.matches set coverage_override=true where id=$1", [nextLeeds]);
    await query("update public.matches set coverage_override=false where id=$1", [nextLiverpool]);
    await check(nextLeeds,false,"manual inclusion",true);
    await check(nextLiverpool,true,"manual exclusion",false);
    await query("update public.matches set coverage_override=null where id in ($1,$2)", [nextLeeds,nextLiverpool]);
    await check(nextLeeds,false,"back to automatic exclusion");
    await check(nextLiverpool,true,"back to automatic inclusion");
    console.log("Ranking cases:",checks,"checks passed");
    return checks;
  } finally {
    await db.exec("rollback");
  }
}
