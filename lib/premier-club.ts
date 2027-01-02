import { normalizeAgendaTvText } from "./matchday-agenda-tv-sync";

// Keep these spellings local to the English league. No partial matches: the
// city alone cannot distinguish Manchester City from Manchester United.
const aliases = new Map([
  ["afc bournemouth","bournemouth"], ["brighton","brighton hove albion"],
  ["brighton and hove albion","brighton hove albion"], ["c palace","crystal palace"],
  ["coventry","coventry city"], ["hull","hull city"], ["ipswich","ipswich town"],
  ["leeds","leeds united"], ["m city","manchester city"], ["man city","manchester city"],
  ["m united","manchester united"], ["man utd","manchester united"],
  ["manchester utd","manchester united"], ["man united","manchester united"],
  ["newcastle","newcastle united"], ["n forest","nottingham forest"],
  ["nott m forest","nottingham forest"], ["nottm forest","nottingham forest"],
  ["tottenham","tottenham hotspur"], ["spurs","tottenham hotspur"],
]);
export function premierClub(name:string) {
  const clean = normalizeAgendaTvText(name).replace(/ fc$/, "");
  return aliases.get(clean) ?? clean;
}
