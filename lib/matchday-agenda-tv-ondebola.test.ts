import assert from "node:assert/strict";
import test from "node:test";

import { parseOndeBolaAgendaHtml } from "./matchday-agenda-tv-sources";

const sourceUrl = "https://ondebola.com/";
const seasonStartsOn = "2026-07-01";

// OndeBola prints date and time in one cell, separated by a line break.
const agendaHtml = `<table>
  <tr>
    <td class="col-date">Dom 6 Dez<br>15:30 <span class="gametoday">hoje</span></td>
    <td class="col-desc"><span class="team">E. Amadora</span><b> - </b><span class="team">Gil Vicente</span><br>
      <span class="extra">Liga Portugal, J13</span></td>
    <td class="col-channel"><a title="Detalhes canal">Sport.Tv1</a></td>
  </tr>
  <tr>
    <td class="col-date">Dom 6 Dez<br>15:30 <span class="gametoday">hoje</span></td>
    <td class="col-desc"><span class="team">Rio Ave</span><b> - </b><span class="team">Casa Pia</span><br>
      <span class="extra">Liga Portugal, J13</span></td>
    <td class="col-channel"><a title="Detalhes canal">Sport.Tv2</a></td>
  </tr>
  <tr>
    <td class="col-date">Seg 14 Dez<br>20:15</td>
    <td class="col-desc"><span class="team">Benfica</span><b> - </b><span class="team">Sp. Braga</span><br>
      <span class="extra">Liga Portugal, J14</span></td>
    <td class="col-channel"><a title="Detalhes canal">Benfica.Tv</a></td>
  </tr>
</table>`;

test("OndeBola conserva os dois canais distintos dos jogos simultâneos da J13", () => {
  const matches = parseOndeBolaAgendaHtml(agendaHtml, { sourceUrl, seasonStartsOn, matchdayNumber: 13 });
  assert.deepEqual(matches, [
    { home: "E. Amadora", away: "Gil Vicente", date: "2026-12-06", time: "15:30", channel: "Sport.Tv1", sourceUrl },
    { home: "Rio Ave", away: "Casa Pia", date: "2026-12-06", time: "15:30", channel: "Sport.Tv2", sourceUrl },
  ]);
});

test("OndeBola isola a ronda pedida e preserva o emissor publicado", () => {
  const matches = parseOndeBolaAgendaHtml(agendaHtml, { sourceUrl, seasonStartsOn, matchdayNumber: 14 });
  assert.deepEqual(matches, [
    { home: "Benfica", away: "Sp. Braga", date: "2026-12-14", time: "20:15", channel: "Benfica.Tv", sourceUrl },
  ]);
});
