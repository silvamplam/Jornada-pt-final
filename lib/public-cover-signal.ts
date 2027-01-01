import type { CoverFixture } from "./public-cover";

const zone = "Europe/Lisbon";
const civil = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const hour = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekday = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, weekday: "long" });
const month = new Intl.DateTimeFormat("pt-PT", { timeZone: zone, month: "long" });

export function coverHour(match: CoverFixture) {
  const ms = Date.parse(match.kickoff_at ?? "");
  return Number.isFinite(ms) ? hour.format(ms) : "";
}

// The header and the tabs use the same snapshot. A kickoff time can announce a
// fixture, but only a confirmed change of status can turn the signal green.
export function coverSignal(matches: readonly CoverFixture[], nowMs: number) {
  const today = civil.format(nowMs);
  const live: CoverFixture[] = [];
  const upcoming: CoverFixture[] = [];
  for (const match of matches) {
    const status = match.status?.trim().toLowerCase();
    const ms = Date.parse(match.kickoff_at ?? "");
    if (status === "live" || status === "halftime") {
      if (Number.isFinite(ms) ? nowMs - ms < 6 * 3600000 : !match.scheduled_date || match.scheduled_date === today) {
        live.push(match);
      }
    } else if ((!status || status === "scheduled") && ms >= nowMs) {
      upcoming.push(match);
    }
  }

  upcoming.sort((a, b) => Date.parse(a.kickoff_at!) - Date.parse(b.kickoff_at!));
  const next = upcoming[0] && Date.parse(upcoming[0].kickoff_at!);
  const day = next == null ? "" : civil.format(next);
  const games = live.length ? live : upcoming.filter(m => civil.format(Date.parse(m.kickoff_at!)) === day);
  const period = live.length ? "live" : !day ? "editorial" : day === today ? "today" : "later";
  // Compare civil dates, not instants 24 hours apart, on the clock-change weekends.
  const tomorrow = Date.parse(day) - Date.parse(today) === 86400000;
  const dated = period === "later" && !tomorrow;
  const caption = period === "live" ? "Em direto" : period === "editorial" ? "Nesta edição"
    : period === "today" ? "Hoje" : tomorrow ? "Amanhã"
    : Number(day.slice(-2)) + " " + month.format(next).slice(0, 3) + ".";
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
