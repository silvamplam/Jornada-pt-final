import test from "node:test";
import assert from "node:assert/strict";
import { clockChange, dailyReports, fullSummary, liveReports, vsportsBoard, type Fixture } from "./liga-match-automation";
import { confirmedSummaryPlayer, runLigaAutomation } from "./liga-match-runner";
import { parseVsportsMatchdayDiscoveries } from "./vsports-video-summary-discovery";
import { pendingSummaryIds } from "./public-match-strip-live-refresh";

const sc: Fixture = { competition_slug: "liga-portugal", id: "00000000-0000-0000-0000-000000000001", season: "2026/27",
  matchday_id: "j15", round_no: 15, kickoff_at: "2026-12-20T20:30:00Z",
  home: "Santa Clara", away: "Vitória SC", status: "scheduled", home_score: null, away_score: null,
  minute: null, is_clock_running: false, live_base_minute: null, live_started_at: null, live_revision: 0 };
const est: Fixture = { ...sc, id: "00000000-0000-0000-0000-000000000002",
  home: "Estrela da Amadora", away: "Marítimo", kickoff_at: "2026-12-20T18:00Z",
  status: "finished", home_score: 1, away_score: 1, live_revision: 7 };
const now = new Date("2026-12-20T20:59:51Z");
const at = (age: number) => new Date(Date.parse(sc.kickoff_at) + age * 60000);

const report = (label: string, score = "0-0", finished = false) =>
  '<title>Liga Portugal Betclic 2026/27</title><div class="round"><h3>Jornada 15</h3></div>'
  + '<table><tr><td class="text"><a href="/equipa/casa">Santa Clara</a></td>'
  + '<td class="result' + (finished ? "" : "_live") + '" id="tdl_123"><a href="/'
  + (finished ? "jogo" : "live-ao-minuto") + '/2026-12-20-santa-clara-vitoria-sc/123">'
  + '<span class="live_ml">' + score + '</span></a></td><td class="zzlive_min">' + label
  + '</td><td class="text"><a href="/equipa/fora">Vitória SC</a></td></tr></table>';
const board = (score = "0-0", live = true) => '<div class="gameDay"><a href="/liga/jogo/i-liga/santa-clara-vitoria-sc/30480">'
  + '<div class="gameMatch"><div class="homeTeam"><p>Santa Clara</p></div><div class="awayTeam"><p>Vitória SC</p></div>'
  + '<div class="gameTime"><h4>' + score + '</h4></div><div class="gameInfo">' + (live ? "LIVE" : "") + '</div></div></a></div>';
const r = (label: string, score?: string) => liveReports(report(label, score), 15, sc.season);
const b = vsportsBoard(board());
const live: Fixture = { ...sc, status: "live", minute: 30, live_base_minute: 30,
  is_clock_running: true, live_started_at: now.toISOString(), home_score: 0, away_score: 0 };

test("a hora não basta, o apito confirmado ativa o minuto recebido e um atraso é respeitado", () => {
  assert.equal(clockChange(sc, r(""), b, now), null);
  assert.equal(clockChange(sc, r("1'"), b, at(-1)), null);
  assert.equal(clockChange(sc, r("30'"), b, at(2)), null);
  assert.equal(clockChange(sc, r("30'"), vsportsBoard(board("0-0", false)), now), null);
  assert.equal(clockChange(sc, r("30'"), b, now)?.live_base_minute, 30);
  assert.equal(clockChange(sc, r("1’"), b, at(7))?.minute, 1);
  assert.equal(clockChange(live, r("31'"), b, at(31)), null);
  assert.equal(clockChange({ ...live, is_clock_running: false }, r("33'"), b, at(35)), null);
  assert.equal(clockChange(sc, liveReports(report("30'"), 14, sc.season), b, now), null);
  assert.equal(clockChange(sc, liveReports(report("30'").replace("12-20","12-19"), 15, sc.season), b, now), null);
});

test("discordância preserva o direto, golo e VAR confirmados mantêm o relógio", () => {
  const goal = r("31'", "1-0");
  assert.equal(clockChange(live, goal, b, at(31)), null);
  const change = clockChange(live, goal, vsportsBoard(board("1-0")), at(31));
  assert.equal(change?.home_score, 1);
  assert.equal(change?.live_started_at, undefined);
  assert.equal(clockChange({ ...live, home_score: 1 }, r("31'"), b, at(31))?.home_score, 0);
});

test("intervalo, segunda parte e final só por sinal explícito; sem recuos de fase", () => {
  const half = clockChange(live, r("INT"), b, at(47));
  assert.equal(half?.status, "halftime");
  assert.equal(half?.is_clock_running, false);
  assert.equal(half?.live_started_at, null);
  const paused = { ...live, ...half };
  assert.equal(clockChange(paused, r("45+3'"), b, at(62)), null);
  assert.equal(clockChange(paused, r("46'"), b, at(63))?.is_clock_running, true);
  assert.equal(clockChange({ ...live, live_base_minute: 46 }, r("INT"), b, at(65)), null);
  const final = liveReports(report("", "0-0", true), 15, sc.season);
  assert.equal(clockChange(live, final, b, at(112)), null);
  assert.equal(clockChange(live, final, vsportsBoard(board("0-0", false)), at(112))?.status, "finished");
});

const title = "Liga Portugal Betclic (15ªJ): Resumo Estrela Amadora 1-1 Marítimo M.";
const card = '<div class="card">2026-12-20 20:09:38<a class="video-btn" data-title="' + title
  + '" data-share="https://ligaportugal.vsports.pt/liga/vod/resumo-135544" '
  + 'data-embed="&lt;iframe src=&quot;https://vsports.pt/liga/embd/resumo-135544&quot;&gt;&lt;/iframe&gt;"></a></div>';
const player = 'vid:"135544",data.tp="resume"';
test("exige o resumo integral, equipas por ordem, resultado final, jornada e leitor oficial", () => {
  const items = parseVsportsMatchdayDiscoveries(card);
  assert.equal(fullSummary(est, items, now)?.p_video, "135544");
  assert.equal(fullSummary({ ...est, status: "live" }, items, now), null);
  for (const bad of [title.replace("15ª","14ª"), title.replace("1-1","1-0"), title.replace("Resumo","Golo"),
    title.replace("Resumo","Resumo Flash"), title.replace("Estrela Amadora 1-1 Marítimo M.","Marítimo 1-1 Estrela")]) {
    assert.equal(fullSummary(est, [{ ...items[0], title: bad }], now), null);
  }
  assert.equal(fullSummary(est, parseVsportsMatchdayDiscoveries(card + card.replaceAll("135544","135547")), now), null);
  assert.equal(confirmedSummaryPlayer(player, "135544"), true);
  assert.equal(confirmedSummaryPlayer(player, "1234"), false);
  assert.equal(confirmedSummaryPlayer(player.replace("resume", "goal"), "135544"), false);
});

test("a barra só consulta os resumos recentes em falta", () => {
  assert.equal(pendingSummaryIds([sc, live, est], now.getTime()), est.id);
  assert.equal(pendingSummaryIds([{ ...est, summary: {} }], now.getTime()), "");
  assert.equal(pendingSummaryIds([est], at(400).getTime()), "");
});

test("um único catálogo serve o jogo em curso e o já terminado, mesmo com as páginas abertas", async () => {
  const pages = new Map([
    ["https://vsports.pt/", '<a href="/vsports/competicao/i-liga/31/">Liga</a>'],
    ["https://vsports.pt/vsports/competicao/i-liga/31/", '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>'],
    ["https://vsports.pt/liga/competicao/i-liga/31/jornadas", '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>'],
    ["https://vsports.pt/liga/competicao/i-liga/31/jornadas/4118", board() + card],
    ["https://www.zerozero.pt/competicao/liga-portuguesa?jornada_in=15", report("30'")],
    ["https://vsports.pt/liga/embd/resumo-135544", player],
  ]);
  const writes: string[] = [];
  const output = await runLigaAutomation(async <T>(path: string) => {
    writes.push(path);
    return (path.includes("fixtures") ? [est,sc] : [{ published: true, live_revision: 1 }]) as T[];
  }, async url => {
    const html = pages.get(url);
    assert.ok(html);
    pages.delete(url);
    return html;
  }, now);
  assert.equal(pages.size, 0);
  assert.equal(output.clocks, 1);
  assert.equal(output.summaries, 1);
  assert.equal(output.failedCount, 0);
  assert.match(writes[1], /live_revision=eq\.0/);
  assert.equal(writes[2], "rpc/liga_publish_vsports_v1");
});

test("confirma a fase da Liga por data, época, equipas e estado da ficha diária", () => {
  const read = (name: string, displayClock: string, period?: number) => dailyReports(JSON.stringify({
    leagues: [{ slug: "por.1" }], events: [{ date: sc.kickoff_at, season: { year: 2026 },
      competitions: [{ competitors: [
        { homeAway: "away", team: { displayName: "Vitória de Guimaraes" }, score: "0" },
        { homeAway: "home", team: { displayName: "Santa Clara" }, score: "0" }
      ] }], status: { period, type: { name, completed: name === "STATUS_FULL_TIME" }, displayClock } }]
  }), sc.season);
  assert.equal(clockChange(sc, read("STATUS_SCHEDULED", "0'"), b, now), null);
  assert.equal(clockChange(sc, read("STATUS_FIRST_HALF", "30'"), b, now)?.minute, 30);
  assert.equal(clockChange(sc, read("STATUS_FIRST_HALF", "45'+2'"), b, at(47))?.minute, 45);
  assert.equal(clockChange(sc, read("STATUS_IN_PROGRESS", "45'", 1), b, at(45))?.minute, 45);
  assert.equal(clockChange(sc, read("STATUS_IN_PROGRESS", "45'"), b, at(45)), null);
  assert.equal(clockChange(live, read("STATUS_IN_PROGRESS", "45'", 1), b, at(48)), null);
  assert.equal(clockChange(live, read("STATUS_HALFTIME", "HT"), b, at(48))?.status, "halftime");
  assert.equal(clockChange({ ...live, status: "halftime" }, read("STATUS_SECOND_HALF", "46'"), b, at(63))?.minute, 46);
  assert.equal(clockChange(live, read("STATUS_FULL_TIME", "90'+4'"), vsportsBoard(board("0-0", false)), at(111))?.status, "finished");
});

test("duas verificações no mesmo lote, sem duplicar a leitura da mesa, a foto ou o vídeo",async()=>{
  const calls:string[]=[];
  let next=0,photos=0,rounds=0;
  const output=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    calls.push(path);
    if (path.includes("fixtures"))return [{...live,archive:[{id:"s"}]}] as T[];
    assert.equal(JSON.parse(String(init.body)).away_score,1);
    return [{live_revision:2}] as T[];
  },async (url,nav)=>{
    if (nav && url==="https://vsports.pt/") return '<a href="/vsports/competicao/i-liga/31/">Liga</a>';
    if (nav && url.endsWith("/31/")) return '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>';
    if (nav && url.endsWith("/jornadas")) return '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>';
    if (url.endsWith("/4118")){rounds++;return board(next?"0-1":"0-0");}
    if (url.includes("zerozero"))return report("30'",next?"0-1":"0-0");
    return "";
  },now,async()=>{photos++;return {looking:1,changed:0,failed:0,review:0};},
  async start=>{next++;return new Date(start.getTime()+15000);});
  assert.equal(photos,1);
  assert.equal(rounds,2);
  assert.equal(next,1);
  assert.equal(calls.length,2);
  assert.equal(calls[0],"rpc/liga_desk_fixtures_v6");
  assert.match(calls[1],/live_revision=eq/);
  assert.equal(output.clocks,1);
});

test("cartão sem ligação exige jogo, jornada, data, época, sinal de direto e a mesma hora da segunda fonte",()=>{
  const header='<title>Época 2026/2027 - Liga Portugal Betclic</title><meta property="og:url" content="https://www.vsports.pt/liga/competicao/i-liga/31/jornadas/4118"><a href="/liga/competicao/i-liga/31/jornadas/4118">15ª Jornada</a>';
  const bare=board("1-0").replace(/href="[^"]+"/,'href=""').replace('<a href','<h4>domingo, 20 de dezembro</h4><a href');
  const body=header+bare+'<svg><title>Google News</title></svg>';
  const report=r("31'","1-0"), key="santa clara|vitoria sc";
  const cards=vsportsBoard(body,[live]);
  assert.equal(cards.get(key)?.url,null);
  assert.equal(clockChange(live,report,cards,at(31)),null);
  const entry=report.get(key)!;
  entry.feed={event:"100022",home:"111",away:"222",kickoff:Date.parse(sc.kickoff_at)};
  assert.equal(clockChange(live,report,cards,at(31))?.home_score,1);
  for (const bad of [body.replace("2027","2026"),body.replace("15ª","14ª"),body.replace("20 de","19 de"),
    body.replace("LIVE",""),body.replace("www.vsports.pt","outro.pt"),body.replace("Santa Clara","Porto"),body+bare])
    assert.equal(clockChange(live,report,vsportsBoard(bad,[live]),at(31)),null);
  assert.equal(clockChange(live,report,vsportsBoard(body,[live,live]),at(31)),null);
});
