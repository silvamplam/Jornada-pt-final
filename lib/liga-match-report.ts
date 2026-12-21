import { createHash } from "node:crypto";
import type { Fixture, Report } from "./liga-match-automation";
import { scorerName } from "./liga-match-names";
import { publicClub } from "./liga-match-copy";

export type ScoringPlay = {
  type?: {id?:string;text?:string};
  scoringPlay?: boolean; scoreValue?: number; shootout?: boolean; ownGoal?: boolean;
  penaltyKick?: boolean; clock?: { displayValue?: string }; team?: { id?: string };
  athletesInvolved?: { displayName?: string; jersey?:string; team?:{id?:string} }[];
};
export type Goal = { side:"home"|"away"; player:string; minute:number; added:number; penalty:boolean; shirt?:number; volley?:boolean; freeKick?:boolean };

// The same player can score twice. A correction to the match, player,
// time or score sequence must not inherit evidence from a different goal.
export function bicycleKey(m:Fixture,g:Goal,index:number) {
  return "bike:"+createHash("sha256").update(JSON.stringify([
    m.id,m.kickoff_at,index,g.side,g.player,g.minute,g.added,g.penalty
  ])).digest("hex");
}
export function savedBicycle(m:Fixture,g:Goal,index:number) {
  return !g.penalty && !g.freeKick && g.volley!==false && m.coverage?.techniques?.includes(bicycleKey(m,g,index));
}

// The result has already been checked against VSPORTS. Include names only
// when the complete chronological sequence reproduces both goal totals.
export function confirmedGoals(events: ScoringPlay[] | undefined, homeId: string | undefined,
  awayId: string | undefined, home: number, away: number) {
  if (!Array.isArray(events) || !homeId || !awayId || homeId === awayId) return undefined;
  const goals: Goal[] = [];
  let previous = 0;
  let hosts = 0;
  for (const e of events) {
    if (e?.scoringPlay !== true) continue;
    const player = e.athletesInvolved?.[0]?.displayName;
    const clock = /^([1-9]\d?)['’′]?(?:\s*\+\s*(\d{1,2})['’′]?)?$/.exec(e.clock?.displayValue ?? "");
    const side = e.team?.id === homeId ? "home" : e.team?.id === awayId ? "away" : null;
    if (!side || e.scoreValue !== 1 || e.shootout || e.ownGoal || !clock || typeof player !== "string"
      || !/^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}$/u.test(player.trim())) return undefined;
    const minute = Number(clock[1]), added = Number(clock[2] ?? 0);
    const order = minute*100 + added;
    if (minute > 90 || (added && minute !== 45 && minute !== 90) || order <= previous) return undefined;
    previous = order;
    if (side === "home") hosts++;
    const participant=e.athletesInvolved?.[0];
    const shirt=participant?.team?.id===e.team?.id && /^[1-9]\d?$/.test(participant?.jersey??"") ? Number(participant?.jersey) : null;
    goals.push({ side,minute,added,...(shirt?{shirt}:{}),player:player.trim(),penalty:e.penaltyKick === true,
      ...(e.type?.id==="138" && e.type.text==="Goal - Free-kick" && !e.penaltyKick ? {freeKick:true} : {}),
      ...(e.type?.id==="173" && e.type.text==="Goal - Volley" && !e.penaltyKick ? {volley:true} : {}) });
  }
  return hosts === home && goals.length - hosts === away ? goals : undefined;
}

export function provisionalReport(m: Fixture, h: number, a: number, report?: Report | null) {
  const home = publicClub(m.home), away = publicClub(m.away);
  const win = h > a ? home : away, lose = h > a ? away : home;
  const result = Math.max(h,a) + "-" + Math.min(h,a);
  const goals = report?.phase === "finished" && report.home === h && report.away === a
    && report.goals?.length === h+a ? report.goals : undefined;
  const lead = (h === a
    ? "O " + home + " e o " + away + (h ? " empataram " + result : " empataram sem golos")
    : "O " + win + (a > h ? " venceu em casa do " : " recebeu e venceu o ") + lose + " por " + result)
    + " na " + m.round_no + ".ª jornada da Liga.";
  const detail: string[] = [];
  let x = 0, y = 0;
  for (const g of goals ?? []) {
    if (g.side === "home") x++; else y++;
    const club = g.side === "home" ? home : away;
    const mark = g.minute + (g.added ? "+" + g.added : "");
    const verb = x+y === 1 ? "abriu o marcador" : x === y ? "empatou" : "fez o " + x + "-" + y;
    const time = mark === "1" ? "no primeiro minuto" : "aos " + mark + " minutos";
    const way=g.penalty?", de penálti":g.freeKick?", de livre direto":savedBicycle(m,g,x+y-1)?", de bicicleta":"";
    detail.push(scorerName(m,g) + " " + verb + " para o " + club + " " + time + way + ".");
  }
  const points = h === a ? "Cada equipa somou um ponto."
    : "O " + win + " somou três pontos" + (a > h ? " fora de casa." : " em casa.");
  return {
    subtitle: detail.length ? detail.slice(0,2).join(" ").length <= 310 ? detail.slice(0,2).join(" ") : detail[0] : points,
    body: [lead, ...detail, points, "Crónica provisória em atualização."].join("\n\n")
  };
}
