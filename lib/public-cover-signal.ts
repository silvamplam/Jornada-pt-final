import type { CoverFixture } from "./public-cover";

const zone = "Europe/Lisbon";
export const lisbonDay = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const hour = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekday = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, weekday: "long" });
const month = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, month: "long" });

export function dayCaption(day:string, today:string) {
  if (day === today) return "Hoje";
  if (Date.parse(day) - Date.parse(today) === 86400000) return "Amanhã";
  return Number(day.slice(-2)) + " " + month.format(Date.parse(day)).slice(0, 3) + ".";
}

export function coverHour(match: CoverFixture) {
  const ms = Date.parse(match.kickoff_at ?? "");
  return Number.isFinite(ms) ? hour.format(ms) : "";
}

// The header and the tabs use the same snapshot. A kickoff time can announce a
// fixture, but only a confirmed change of status can turn the signal green.
export function coverSignal(matches: readonly CoverFixture[], nowMs: number) {
  const today = lisbonDay.format(nowMs);
  const live: CoverFixture[] = [];
  const upcoming: CoverFixture[] = [];
  for (const match of matches) {
    const status = match.status?.trim().toLowerCase();
    const ms = Date.parse(match.kickoff_at ?? "");
    if (status === "live" || status === "halftime") {
      if (Number.isFinite(ms) ? ms <= nowMs && nowMs - ms < 6 * 3600000 : !match.scheduled_date || match.scheduled_date === today) {
        live.push(match);
      }
    } else if ((!status || status === "scheduled") && ms >= nowMs) {
      upcoming.push(match);
    }
  }

  upcoming.sort((a, b) => Date.parse(a.kickoff_at!) - Date.parse(b.kickoff_at!));
  const next = upcoming[0] && Date.parse(upcoming[0].kickoff_at!);
  const day = next == null ? "" : lisbonDay.format(next);
  const games = live.length ? live : upcoming.filter(m => lisbonDay.format(Date.parse(m.kickoff_at!)) === day);
  const period = live.length ? "live" : !day ? "editorial" : day === today ? "today" : "later";
  // Compare civil dates, not instants 24 hours apart, on the clock-change weekends.
  const caption = period === "live" ? "Em direto" : period === "editorial" ? "Nesta edição"
    : dayCaption(day,today);
  const dated = period === "later" && caption !== "Amanhã";
  const firstHour = live.length || !games.length ? "" : coverHour(games[0]);

  return {
    period, live, games, caption, firstHour,
    severalHours: !!firstHour && coverHour(games[games.length - 1]) !== firstHour,
    weekday: dated ? weekday.format(next) : "",
    date: {
      iso: today,
      title: Number(today.slice(-2)) + " de " + month.format(nowMs),
      detail: weekday.format(nowMs) + " · " + today.slice(0, 4)
    }
  };
}
