import { coverageSelected } from "./match-coverage";
import { premierClub } from "./premier-club";
import { canonicalAgendaChannelKey, canonicalAgendaTeamKey } from "./matchday-agenda-tv-sync";
import { isGenericAgendaTvChannel } from "./matchday-agenda-tv-sources";
import { resolveAgendaChannel } from "./matchday-agenda-tv-channel";
import { parseTvDay, type TvListing } from "./coverage-tv-source";

type Channel = { id:string; name:string };
export type TvFixture = {
  id:string; league:string; kickoff_at:string; coverage_override:boolean|null; coverage_auto?:boolean|null;
  home_slug:string; away_slug:string; home_names:string[]; away_names:string[];
  channel_id:string|null; current_channel:string|null;
};
export type TvBatch = { fixtures:TvFixture[]; channels:Channel[] };
const matchId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validTvSelection(ids:unknown): ids is string[] {
  return Array.isArray(ids) && ids.length > 0 && ids.length <= 150 &&
    ids.every(id => typeof id === "string" && matchId.test(id));
}

const timeZone = "Europe/Lisbon";
const civil = new Intl.DateTimeFormat("sv-SE", {timeZone, year:"numeric", month:"2-digit", day:"2-digit"});
const clock = new Intl.DateTimeFormat("pt-PT", {timeZone, hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
const aliases = new Map([
  ["s clara","santa clara"], ["cd santa clara","santa clara"], ["fc porto b","porto b"],
  ["sl benfica b","benfica b"], ["sporting cp b","sporting b"], ["scu torreense","torreense"],
  ["at madrid","atletico madrid"], ["atletico de madrid","atletico madrid"], ["fc barcelona","barcelona"],
  ["celta de vigo","celta vigo"], ["sevilha","sevilla"], ["athletic club","athletic bilbao"],
  ["as roma","roma"], ["ac milan","milan"], ["inter milao","inter"], ["internazionale","inter"],
  ["inter milan","inter"], ["como 1907","como"], ["bayern munchen","bayern munich"],
  ["bayern munique","bayern munich"], ["dortmund","borussia dortmund"], ["leipzig","rb leipzig"],
  ["psg","paris saint germain"], ["marselha","marseille"], ["olympique de marseille","marseille"],
  ["olympique lyonnais","lyon"], ["as monaco","monaco"],
]);

function team(league:string, value:string) {
  if (league === "premier-league") return premierClub(value);
  const key = canonicalAgendaTeamKey(value);
  return aliases.get(key) ?? key;
}

export function wantsTv(f:TvFixture) {
  return Number.isFinite(Date.parse(f.kickoff_at)) &&
    coverageSelected(f.league, f.home_slug, f.away_slug, f.coverage_override, f.coverage_auto) &&
    (!f.channel_id || !!f.current_channel && isGenericAgendaTvChannel(f.current_channel));
}

export function tvUpdates(batch:TvBatch, listings:Map<string,TvListing[]>) {
  const channels = new Map<string,Channel>();
  const seen = new Set<string>();
  for (const channel of batch.channels) {
    const key = canonicalAgendaChannelKey(channel.name);
    if (seen.has(key)) channels.delete(key);
    else channels.set(key,channel);
    seen.add(key);
  }

  return batch.fixtures.filter(wantsTv).flatMap(f => {
    const at = Date.parse(f.kickoff_at);
    const matches = (name:string, candidates:string[]) =>
      candidates.some(value => !!value && team(f.league,value) === team(f.league,name));
    const guides = (listings.get(civil.format(at)) ?? [])
      .filter(x => x.league === f.league && x.time === clock.format(at)
        && matches(x.home, [f.home_slug,...f.home_names]) && matches(x.away,[f.away_slug,...f.away_names]))
      .flatMap(x => x.channels.map(channel => ({ channel, label:"Guia de TV" })));
    if (!guides.length) return [];

    // Resolve conflicts before consulting the catalogue. A missing logo or an
    // unknown station must never turn a disagreement into a positive match.
    const choice = resolveAgendaChannel({official:null, guides, channels, currentChannel:f.current_channel});
    if (!choice.channelId || !choice.channelName || isGenericAgendaTvChannel(choice.channelName)) return [];
    if (f.current_channel && !canonicalAgendaChannelKey(choice.channelName)
      .startsWith(canonicalAgendaChannelKey(f.current_channel))) return [];

    return [{id:f.id, league:f.league, kickoff_at:f.kickoff_at, home_slug:f.home_slug, away_slug:f.away_slug,
      coverage_override:f.coverage_override, prior:f.channel_id, channel_id:choice.channelId, channel_name:choice.channelName}];
  });
}

async function guide(address:string, day:string, request:typeof fetch):Promise<TvListing[]> {
  const url = new URL(address);
  const signal = AbortSignal.timeout(7000);
  for (let i=0; i<3; i++) {
    const response = await request(url.href, {redirect:"manual", cache:"no-store", signal,
      headers: {Accept:"text/html", "User-Agent":"Jornada.pt/1.0 (+https://www.jornada.pt)"}});
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      const next = new URL(location,url);
      if (next.origin !== url.origin || next.username || next.password) return [];
      url.href = next.href;
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return [];
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0, html = "";
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return parseTvDay(html + decoder.decode(), day);
      bytes += value.byteLength;
      if (bytes > 1500000) { await reader.cancel(); return []; }
      html += decoder.decode(value,{stream:true});
    }
  }
  return [];
}

export async function planCoverageTv(batch:TvBatch, request:typeof fetch = fetch) {
  const days = new Set(batch.fixtures.filter(wantsTv).map(f => civil.format(Date.parse(f.kickoff_at))));
  const listings = new Map<string,TvListing[]>();
  // One read per guide and civil day across all leagues, even for simultaneous matches.
  await Promise.all([...days].map(async day => {
    const rows = await Promise.all(["https://diadejogo.pt/onde-da-a-bola/", "https://quemjoga.pt/jogos/"]
      .map(url => guide(url+day, day, request).catch(() => [])));
    listings.set(day,rows.flat());
  }));
  return tvUpdates(batch,listings);
}
