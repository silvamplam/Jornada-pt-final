import { key, type Fixture } from "./liga-match-automation";
import { livePair, matchNames, publicClub, type DeskReference } from "./liga-match-copy";

export type Preview = DeskReference & { slot: number; press: string | null };
export type Coverage = {
  clips?: import("./liga-goal-clips").GoalClip[];
  approvedPhoto?: {url:string;page:string;caption:string;sha256:string};
  bodyHash?: string;
  techniques?: string[];
  squad?: string;
  hadShotBalance?: boolean;
  bodySource?: string;
  bodyCursor?: number;
  bodyIntroUntil?: number;
  bodyFault?: { id:string; name:string };
  bodyBlocked?: boolean;
  source?: number | null;
  article?: string | null;
  ready?: boolean;
  previews?: Preview[] | null;
  report?: DeskReference | null;
  linked?: boolean;
  summary?: boolean;
};
export type Player = { id: number; name: string; shirt: number; captain: boolean; keeper: boolean };
// The publishing contract checks precisely 22 starters. Reserves belong to
// the article but must never enter those two lists of identifiers.
export type Teams = { home: Player[]; away: Player[]; homeBench: Player[]; awayBench: Player[] };
type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => typeof v === "object" && !!v && !Array.isArray(v);
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const league = "ligaportugalbetclic";
const base = "https://www.ligaportugal.pt/";
const seasonCode = (m: Fixture) => {
  const match = /^(20\d\d)[/-](?:20)?(\d\d)$/.exec(m.season);
  return match && (Number(match[1])+1)%100 === Number(match[2]) ? match[1]+"20"+match[2] : null;
};
export function fixtureUrl(m: Fixture, number: number) {
  const season = seasonCode(m);
  if (!season || !positive(m.round_no) || !positive(number) || number > 9) return null;
  return base + "match/" + season + "/" + league + "/" + m.round_no + "/" + number;
}

// The public Liga page contains a pool of values with integer references. Only
// dereference the fields below. Never evaluate scripts or trust links in the page.
function page(html: string) {
  const json = /<script\b[^>]*\bid=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!json) return null;
  try {
    const pool: unknown = JSON.parse(json);
    if (!Array.isArray(pool)) return null;
    const get = (index: unknown): unknown => typeof index === "number" && Number.isSafeInteger(index)
      && index >= 0 && index < pool.length ? pool[index] : undefined;
    const field = (item: unknown, name: string) => row(item) ? get(item[name]) : undefined;
    const same = (v: Row, m: Fixture, date: string) => {
      const h = field(get(v.homeTeam), "name"), a = field(get(v.awayTeam), "name"), time = get(v[date]);
      return typeof h === "string" && typeof a === "string" && typeof time === "string"
        && Date.parse(time) === Date.parse(m.kickoff_at) && key(h,a) === key(m.home,m.away);
    };
    return { get, field, same, entries: pool.filter(row) as Row[] };
  } catch { return null; }
}

export function fixtureNumber(html: string, match: Fixture) {
  const data = page(html);
  if (!data) return null;
  const ids = new Set<number>();
  for (const v of data.entries) {
    const n = data.get(v.fixtureNumber);
    if (positive(n) && n <= 9 && data.get(v.competitionName) === league
      && data.get(v.seasonCode) === seasonCode(match) && data.get(v.matchweekNumber) === match.round_no
      && data.same(v,match,"fixtureDate")) ids.add(n);
  }
  return ids.size === 1 ? [...ids][0] : null;
}

const playerName = (value: unknown) => {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g," ");
  return /^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}$/u.test(name) ? name : null;
};

// Names used in club and match coverage when even the shirt is abbreviated.
// Check the permanent Liga player ID *and* registration, never a squad number.
const editorialNames = new Map<number, [string,string]>([
  [83187, ["Leo Realpe","Léo Realpe"]],
  [82381, ["van de Looi","Tom van de Looi"]],
  [81294, ["Oscar Aranda","Óscar Aranda"]],
  [82993, ["Mathias Amorim","Mathias de Amorim"]],
  [82780, ["Victor","Víctor Rofino"]],
  [81410, ["Pedro Francisco","Pedro Bondo"]],
  [84294, ["Marcos Ocaña","Marcos Peña"]],
  [85622, ["Tamás Szücs","Tamás Szücs"]],
  [86281, ["Patricio Quintal","Patricio Salas"]],
  [83761, ["Matheus Colombo","Matheus Mattara"]],
  [84712, ["Cristian Rosario","Pablo Rosario"]],
  [84022, ["Borja Eguskiza","Borja Sainz"]],
  [78070, ["Alberto Baio","Alberto Costa"]],
  [86462, ["Christopher Smalling","Chris Smalling"]],
  [85766, ["Inbeom Hwang","Hwang In-beom"]],
  [86269, ["João Menezes","Souza"]],
  [86311, ["Gabriel Carvalho","Gabriel Mec"]]
]);

function publicPlayerName(id: number, registered: string, shirtName: string | null) {
  const alias = editorialNames.get(id);
  if (alias && alias[0] === registered) return alias[1];
  if (!shirtName) return registered;
  // Keep the identifying first name in e.g. Francisco Moura and Nehuén Pérez.
  const lower = (s:string) => s.toLocaleLowerCase("pt-PT");
  return (" "+lower(registered)+" ").includes(" "+lower(shirtName)+" ") ? registered : shirtName;
}

export function officialSheet(html: string, match: Fixture, number: number) {
  const data = page(html);
  if (!data || !fixtureUrl(match,number)) return null;
  const { get,field,same } = data;
  const games = data.entries.filter(v => "homeTeamPlayers" in v && "awayTeamPlayers" in v
    && get(v.id) === String(number) && get(v.fixtureDateIsDefined) === true
    && field(get(v.competition),"id") === league && field(get(v.round),"id") === match.round_no
    && same(v,match,"date"));
  if (games.length !== 1) return null;
  const game = games[0];
  const state = get(game.status);
  if (state !== 0 && state !== 2 && state !== 3 && state !== 4 && state !== 5) return null;
  const ids = new Set<number>();
  // The match row often has an empty shirtName. The same Liga response
  // contains profiles with the public name and a string external_id.
  const shirts = new Map<string,string | null>();
  for (const profile of data.entries) {
    if (!("shirtNumber" in profile && "shirtName" in profile && "fullName" in profile)) continue;
    const shirt = playerName(get(profile.shirtName));
    const registered = playerName(get(profile.name));
    if (!shirt || !registered) continue;
    const identity = [get(profile.external_id),get(profile.shirtNumber),registered].join("|");
    shirts.set(identity, shirts.has(identity) && shirts.get(identity) !== shirt ? null : shirt);
  }
  const side = (name: "homeTeam" | "awayTeam") => {
    const team = field(get(game[name]), "external_id");
    const refs = get(game[name+"Players"]);
    if (!team || !Array.isArray(refs) || refs.length < 11 || refs.length > 50) return null;
    const eleven: Player[] = [], bench: Player[] = [];
    const numbers = new Set<number>();
    for (const ref of refs) {
      const p = get(ref);
      if (!row(p)) return null;
      const role = get(p.intervenientType);
      if (role !== 1 && role !== 2) continue;
      const id = get(p.external_id), shirt = get(p.kitNumber), raw = get(p.name);
      if (!positive(id) || ids.has(id) || !positive(shirt) || shirt > 99 || numbers.has(shirt)
          || field(get(p.team),"external_id") !== team || typeof raw !== "string") return null;
      const clean = playerName(raw);
      if (!clean) return null;
      const shirtName = playerName(get(p.shirtName)) ?? shirts.get([id,shirt,clean].join("|")) ?? null;
      ids.add(id);
      numbers.add(shirt);
      (role === 1 ? eleven : bench).push({ id, shirt, name:matchNames(publicPlayerName(id,clean,shirtName)),
        captain:role === 1 && get(p.captain) === true, keeper:get(p.position) === "Guarda-Redes" });
    }
    return eleven.length === 11 && eleven.filter(p => p.captain).length <= 1 ? {eleven,bench} : null;
  };
  if (field(get(game.homeTeam),"external_id") === field(get(game.awayTeam),"external_id")) return null;
  const home = side("homeTeam"), away = side("awayTeam");
  // An empty but correctly identified page can supply the route, never a line-up.
  return { number, teams:state !== 0 && home && away ? {
    home:home.eleven, away:away.eleven, homeBench:home.bench, awayBench:away.bench
  } : null };
}

export function previewFor(m: Fixture) {
  const pair = key(m.home,m.away);
  if (m.stories?.some(a => {
    const active = livePair(a.label);
    return active && key(active.home,active.away) === pair;
  })) return null;
  const choices = m.coverage?.previews?.filter(a => {
    if (!a.version || a.slot < 1 || a.slot > 4 || (a.press && a.press !== m.id)) return false;
    const label = /^(CONFERÊNCIA DE IMPRENSA|ANTEVISÃO|1[.ªaº ]+LIGA(?: PORTUGAL)?)\s*\|\s*(?:Antevisão d[oa]\s+)?([^-–—|]+?)\s*[-–—]\s*([^-–—|]+)$/i.exec(a.label.trim());
    return label && (!/^CONFERÊNCIA/i.test(label[1]) || a.press === m.id)
      && key(label[2],label[3]) === pair;
  }) ?? [];
  // For two previews of this fixture, the desk's headline takes precedence over the label.
  if (choices.length === 2) {
    const headlines = choices.filter(c => c.slot === 1);
    if (headlines.length) return headlines.length === 1 ? headlines[0] : null;
  }
  const explicit = choices.filter(c => /^ANTEVISÃO\s*\|/i.test(c.label));
  if (explicit.length) return explicit.length === 1 ? explicit[0] : null;
  return choices.length === 1 ? choices[0] : null;
}

export function lineupCopy(m: Fixture, teams: Teams) {
  const home = publicClub(m.home), away = publicClub(m.away);
  const time = new Intl.DateTimeFormat("pt-PT",{ timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit" })
    .format(new Date(m.kickoff_at)).replace(":","h");
  const list = (players:Player[]) => [...players].sort((a,b) => Number(b.keeper)-Number(a.keeper) || a.shirt-b.shirt)
      .map(p => p.shirt + ". " + p.name + (p.captain ? " (cap.)" : "")).join(", ") + ".";
  const side = (team:string, players:Player[], bench:Player[]) =>
    team + "\n\n" + list(players) + "\n\nSuplentes\n\n" + (bench.length ? list(bench) : "Por confirmar.");
  const leaders = [teams.home,teams.away].map(t => t.find(p => p.captain)?.name);
  const intro = leaders.every(Boolean)
    ? leaders[0] + " e " + leaders[1] + " são os capitães. " : "";
  return { label:"ONZES | " + home + "-" + away, title:"Os onzes de " + home + " e " + away,
    subtitle:intro + "O " + home + " recebe o " + away + " às " + time + ", na " + m.round_no + ".ª jornada da Liga.",
    lineups:side(home,teams.home,teams.homeBench) + "\n\n" + side(away,teams.away,teams.awayBench)
      + "\n\nOnzes confirmados pela Liga Portugal." };
}
