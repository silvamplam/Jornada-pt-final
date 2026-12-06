import assert from "node:assert/strict";
import test from "node:test";
import { resolveAgendaChannel } from "./matchday-agenda-tv-channel";
import { parseVsportsFixtureChannels, readVsportsFixtureChannels } from "./matchday-agenda-tv-vsports";
import { agendaSourceMatchesTeams, canonicalAgendaChannelKey } from "./matchday-agenda-tv-sync";

const channels = new Map(["SportTV", "Sport TV 1", "Sport TV 2", "BTV"].map(name =>
  [canonicalAgendaChannelKey(name), { id: name, name }],
));
function decision(official: string | null, guides: string[], currentChannel: string | null = null) {
  return resolveAgendaChannel({
    official: official ? { channel: official, label: "Liga Portugal" } : null,
    guides: guides.map(channel => ({ channel, label: "Guia" })),
    channels, currentChannel,
  });
}
test("o número depende da grelha do encontro e o operador oficial prevalece", () => {
  assert.equal(decision("SportTV", ["SportTV 2", "Sport.Tv2"]).channelName, "Sport TV 2");
  assert.equal(decision("SportTV", ["BTV"]).channelName, "SportTV");
  assert.equal(decision("BTV", ["SportTV 2"]).channelName, "BTV");
  assert.equal(decision(null, ["Benfica.Tv"]).channelName, "BTV");
});
test("as fontes genéricas ou contraditórias não inventam nem apagam um número", () => {
  assert.equal(decision("SportTV", []).channelName, "SportTV");
  assert.equal(decision("SportTV", ["Sport TV 1", "Sport TV 2"]).channelName, "SportTV");
  assert.equal(decision("SportTV", [], "Sport TV 2").channelId, null);
  assert.equal(decision(null, ["Sport TV 1", "Sport TV 2"]).channelId, null);
});
test("nomes dos guias identificam as equipas na ordem casa e fora", () => {
  assert.ok(agendaSourceMatchesTeams({ home: "E. Amadora", away: "V. Guimarães" }, ["Estrela da Amadora"], ["Vitória SC"]));
  assert.ok(agendaSourceMatchesTeams({ home: "Benfica", away: "Sp. Braga" }, ["Benfica"], ["SC Braga"]));
});
function card(home: string, away: string, channel: string) {
  return '<a href="/vsports/jogo/i-liga/ficha/100"><div class="gameMatch">'
    + '<span class="badge-logo">' + channel + '</span><div class="homeTeam"><p>' + home
    + '</p></div><div class="awayTeam"><p>' + away + '</p></div></div></a>';
}
const fixtureList = '<div id="jornadas"><div class="gameDay">'
  + card("Estrela Amadora", "Gil Vicente", "SportTV 1") + card("Rio Ave", "Casa Pia", "SportTV 2")
  + '</div></div><aside>' + card("Outra", "Equipa", "BTV") + '</aside>';
test("VSPORTS lê a transmissão dentro do cartão da jornada", () => {
  assert.deepEqual(parseVsportsFixtureChannels(fixtureList), [
    { home: "Estrela Amadora", away: "Gil Vicente", channel: "SportTV 1" },
    { home: "Rio Ave", away: "Casa Pia", channel: "SportTV 2" },
  ]);
});
test("o leitor descobre a época e a jornada e recusa uma resposta de outra ronda", async () => {
  const root = "https://vsports.pt/";
  const comp = root + "vsports/competicao/i-liga/88/";
  const season = comp + "jornadas";
  const round = season + "/999";
  const pages = new Map([
    [root, '<a href="' + comp + '">Liga</a>'],
    [comp, '<select><option value="' + season + '">Época 2026/2027</option></select>'],
    [season, '<a href="' + round + '">13ª Jornada</a>'],
    [round, fixtureList],
  ]);
  const fetchPage = async (url: string) => ({ html: pages.get(url) ?? "", url });
  assert.equal((await readVsportsFixtureChannels("2026/27", 13, fetchPage)).rows.length, 2);
  await assert.rejects(readVsportsFixtureChannels("2026/27", 14, fetchPage), /round/);
  await assert.rejects(readVsportsFixtureChannels("2026/27", 13, async (url) =>
    ({ ...await fetchPage(url), url: url === round ? season + "/1000" : url })), /context/);
});
