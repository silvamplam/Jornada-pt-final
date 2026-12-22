// Shared by the confirmed score writer and by a reader who has the page open.
// Never infer a scorer, minute, penalty, sequence of goals or VAR decision.
export type CopyState = {
  status?: string | null;
  home_score?: number | null;
  away_score?: number | null;
};
export type LiveCopy = { label: string; title: string; subtitle: string };
export type PublishedCopy = LiveCopy & CopyState & { live_revision:number };
type VisibleState = CopyState & {live_revision?:number|null; eventRevision?:number};
export function currentHeadline(match:VisibleState, copy:PublishedCopy) {
  return !!copy.title && !!copy.subtitle && copy.status===match.status
    && (copy.status==="live" || copy.status==="halftime")
    && copy.home_score===match.home_score && copy.away_score===match.away_score
    && Number.isSafeInteger(copy.live_revision)
    && copy.live_revision >= (match.eventRevision ?? match.live_revision ?? 0)
    && copy.live_revision <= (match.live_revision ?? -1);
}
export function publishedCopyFor(label:string, match:VisibleState, copy?:PublishedCopy) {
  if (!copy || !currentHeadline(match,copy)) return null;
  const before=livePair(label), after=livePair(copy.label);
  return before && after && before.home===after.home && before.away===after.away ? copy : null;
}
export type DeskReference = { id: string; label: string; version: string };

export function livePair(label?: string | null) {
  const parts = label?.split("|").map(p => p.trim());
  if (!parts || parts.length !== 2) return null;
  const phase = parts.findIndex(p => /^(?:onzes(?: oficiais)?|(?:em )?direto|ao vivo)$/i.test(p));
  if (phase < 0) return null;
  const sides = parts[1 - phase].split(/\s+\d{1,2}\s*[-–—]\s*\d{1,2}\s+|\s*[-–—]\s*|\s+x\s+/i);
  if (sides.length !== 2 || !sides.every(t => t && t.length <= 60)) return null;
  return { home: sides[0], away: sides[1], lineups: /^onzes/i.test(parts[phase]) };
}

function valid(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99;
}

const full = (name: string) => name.replace(/^S\.? Clara$/i, "Santa Clara");
export function liveCopy(label: string, before: CopyState, after: CopyState): LiveCopy | null {
  const pair = livePair(label);
  const { home_score: h, away_score: a, status } = after;
  if (!pair || !valid(h) || !valid(a) || !["live","halftime","finished"].includes(status ?? "")) return null;
  const x = before.home_score;
  const y = before.away_score;
  const same = h === x && a === y;
  if (same && status === before.status) return null;
  const home = full(pair.home), away = full(pair.away);
  const winner = h > a ? home : away;
  const loser = h > a ? away : home;
  const goals = Math.max(h,a) + "-" + Math.min(h,a);
  const result = pair.home + " " + h + "-" + a + " " + pair.away;
  const liveLabel = "DIRETO | " + pair.home + "-" + pair.away;
  const draw = h === a;
  const level = h === 0 ? "sem golos" : "empatados " + h + "-" + a;
  const changed = valid(x) && valid(y) && h >= x && a >= y && h + a === x + y + 1;
  const previous = changed
    ? "O " + (h > x! ? home : away) + " fez o " + h + "-" + a + "." : null;

  if (status === "finished") {
    return { label: result, title: draw ? home + " e " + away + " empatam " + (h ? goals : "sem golos")
      : winner + " vence o " + loser + " por " + goals,
      subtitle: draw ? "As duas equipas somam um ponto na Liga."
        : (h > a ? "A equipa da casa" : "A equipa visitante") + " soma três pontos na Liga." };
  }
  if (status === "halftime") {
    return { label: liveLabel, title: draw ? home + " e " + away + " chegam ao intervalo " + level
      : winner + " chega ao intervalo em vantagem",
      subtitle: draw ? (h === 0 ? "O marcador continua a zero no fim da primeira parte."
        : "A primeira parte terminou com " + (h + a) + " golos.")
        : "O " + winner + " vence o " + loser + " por " + goals + " ao fim da primeira parte." };
  }
  if (same && before.status === "halftime") {
    return { label: liveLabel, title: draw ? home + " e " + away + " recomeçam " + level
      : winner + " entra na segunda parte em vantagem",
      subtitle: draw ? "Já se joga a segunda parte do " + home + "-" + away + "."
        : "O " + winner + " vencia o " + loser + " por " + goals + " ao intervalo." };
  }
  if (draw && h === 0 && (before.status === "scheduled" || pair.lineups)) {
    return { label: liveLabel, title: home + " e " + away + " já jogam",
      subtitle: "O " + home + " recebe o " + away + " em jogo da Liga." };
  }
  if (draw) {
    return { label: liveLabel, title: changed
      ? (h > x! ? home : away) + " empata frente ao " + (h > x! ? away : home)
      : home + " e " + away + (h ? " estão " : " continuam ") + level,
      subtitle: previous ?? "O resultado é de " + h + "-" + a + " no encontro da Liga." };
  }

  let title = winner + " vence o " + loser + " por " + goals;
  if (changed) {
    const scored = h > x! ? home : away;
    if (scored !== winner) title = scored + " reduz a desvantagem frente ao " + winner;
    else if (x === y) title = winner + " ganha vantagem sobre o " + loser;
    else title = winner + " amplia a vantagem frente ao " + loser;
  }
  return { label: liveLabel, title,
    subtitle: previous ?? "O " + winner + " está em vantagem no " + home + "-" + away + " da Liga." };
}

export const publicClub = (s: string) => s === "FC Porto" ? "Porto" : s === "Estoril Praia" ? "Estoril" : s;


// Editorial names are a rendering rule. Keep the provider's full name in
// identity checks, cross-source comparisons, receipts and corrections.
export const matchNames = (text:string) => text.replace(/\bSamu Aghehowa\b/g,"Samu");
