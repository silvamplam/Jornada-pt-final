import { load } from "cheerio";

export type TvListing = {
  league: string;
  home: string;
  away: string;
  time: string;
  channels: string[];
};

const leagues = new Map([
  ["Liga Portugal", "liga-portugal"],
  ["Liga Portugal 2", "liga-portugal-2"],
  ["Premier League", "premier-league"],
  ["LaLiga", "la-liga"],
  ["La Liga", "la-liga"],
  ["Serie A", "serie-a"],
  ["Bundesliga", "bundesliga"],
  ["Ligue 1", "ligue-1"],
]);

const clock = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

// Direitos de um operador, por si sós, não identificam a emissão.
function isChannel(value: string) {
  return /^(?:DAZN ?[1-9]|Sport TV ?(?:[1-9]|\+)|Benfica TV|BTV|Canal 11|Porto Canal|Sporting TV|RTP ?[12]|TVI|V\+)$/i.test(value);
}

export function parseTvDay(html: string, day: string): TvListing[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day) return [];

  const $ = load(html);
  const canonical = $('link[rel="canonical"]').attr("href");
  const results: TvListing[] = [];

  function add(name: string, teams: string[], time: string, candidates: string[]) {
    const league = leagues.get(clean(name));
    const [home, away] = teams.map(clean);
    const channels = [...new Set(candidates.map(clean).filter(isChannel))];
    if (!league || teams.length !== 2 || !home || !away || home === away || !channels.length) return;
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
    results.push({ league, home, away, time, channels });
  }

  if (canonical === "https://diadejogo.pt/onde-da-a-bola" ||
      canonical === "https://diadejogo.pt/onde-da-a-bola/" + day) {
    if ($("#cal-data").attr("value") !== day) return [];
    // A página inclui prévias de outros dias sob títulos de nível inferior.
    $("section.ob-grupo > h2.ob-comp-titulo").each((_, heading) => {
      const name = $(heading).find("a").text();
      $(heading).parent().find("li.ondebola-linha").each((_, row) => {
        const teams = $(row).find(".ob-jogo .ob-equipa strong").map((_, el) => $(el).text()).get();
        const channels = $(row).find('[data-exato="true"]').map((_, el) =>
          $(el).attr("title") || $(el).text()).get();
        add(name, teams, clean($(row).find(".ob-hora").text()), channels);
      });
    });
  } else if (canonical === "https://quemjoga.pt/" ||
             canonical === "https://quemjoga.pt/jogos/" + day) {
    $("#agenda a.jogo").each((_, row) => {
      const item = $(row);
      const stamp = item.find("time").attr("datetime");
      if (!stamp?.startsWith(day + "T") || !item.attr("href")?.endsWith("-" + day) ||
          !/(?:Z|[+-]\d\d:\d\d)$/.test(stamp) || !Number.isFinite(Date.parse(stamp))) return;
      const time = clock.format(new Date(stamp));
      const [hour, , league, station] = clean(item.attr("aria-label") ?? "").split(", ");
      const channel = clean(item.find(".jogo__canal").text());
      if (!league || hour !== time || station !== channel) return;
      add(league, [item.find(".jogo__equipa--casa").text(), item.find(".jogo__equipa--fora").text()],
        time, [channel]);
    });
  }
  return results;
}
