import type { GoalClip } from "./liga-goal-clips";
import type { PublicMatchStripMatch, PublicMatchStripTeam } from "@/components/public/PublicMatchStrip";
import { normalizeTeamIdentityKey } from "./team-identity-key";

const priorityTeams = new Set([
  "benfica", "sl-benfica", "sport-lisboa-e-benfica", "slb",
  "porto", "fc-porto", "futebol-clube-do-porto", "fcp",
  "sporting", "sporting-cp", "sporting-clube-de-portugal", "scp"
]);

function priorityClub(team: PublicMatchStripTeam | null | undefined, label: string) {
  const keys = [team?.slug,team?.public_name,team?.name,team?.short_name,team?.code];
  return keys.some(key => key && priorityTeams.has(normalizeTeamIdentityKey(key))) ||
    priorityTeams.has(normalizeTeamIdentityKey(label));
}

const sequence = (c: GoalClip) => c.home + c.away;

// For clips already stored at rollout, infer the scorer's side only when
// the cumulative score proves it. A missing video can leave a gap.
function scoringSide(c: GoalClip, all: GoalClip[]) {
  if (c.side) return c.side;
  if (!c.away && c.home) return "home";
  if (!c.home && c.away) return "away";
  const before = all.find(prev => sequence(prev) === sequence(c)-1);
  if (before?.away === c.away) return "home";
  if (before?.home === c.home) return "away";
  return undefined;
}

function goalTime(c: GoalClip) {
  if (c.scoredAt != null && Number.isFinite(c.scoredAt)) return c.scoredAt;
  // Older clips have the confirmed minute in the generated title.
  const stamp = /(?:ao minuto |aos )(\d+)(?:\+(\d+))?′?$/.exec(c.title);
  if (!stamp) return c.kickoff;
  const minute = Number(stamp[1]);
  return c.kickoff + (minute-1 + Number(stamp[2] ?? 0) + (minute>45 ? 15 : 0))*60000;
}

type Entry = { clip: GoalClip; priority: boolean; at: number };

export function selectLatestGoals(
  matches: readonly PublicMatchStripMatch[],
  byMatch: Record<string,GoalClip[]>,
  now: number
): GoalClip[] {
  const queues: Entry[][] = [];
  for (const match of matches) {
    if (match.summary?.embedUrl) continue;
    const kickoff = Date.parse(match.kickoff_at ?? "");
    if (match.status !== "finished" && !((match.status === "live" || match.status === "halftime")
      && now-kickoff < 5*3600000)) continue;
    const clips = (byMatch?.[match.id] ?? []).filter(c =>
      c.kickoff === kickoff && c.home <= (match.home_score ?? -1) && c.away <= (match.away_score ?? -1)
    );
    if (!clips.length) continue;
    const [home,away] = (clips[0].pair ?? "").split(/\s+\d+-\d+\s+/);
    const hosts = priorityClub(match.homeTeam,home);
    const visitors = priorityClub(match.awayTeam,away ?? "");
    queues.push(clips.map(clip => {
      const side = scoringSide(clip,clips);
      return {clip, priority: side === "home" ? hosts : side === "away" ? visitors : hosts && visitors,
        at: goalTime(clip)};
    }).sort((a,b) => sequence(b.clip)-sequence(a.clip)));
  }

  // A single game always follows the score sequence. With several games,
  // merge each priority group by event time, preserving that sequence even
  // if two clocks have different precision or a video arrived out of order.
  if (queues.length < 2) return (queues[0] ?? []).slice(0,5).map(e => e.clip);
  const result: GoalClip[] = [];
  for (const priority of [true,false]) {
    const groups = queues.map(q => q.filter(e => e.priority === priority));
    while (result.length < 5) {
      let next: Entry[] | undefined;
      for (const group of groups) {
        if (group.length && (!next || group[0].at > next[0].at)) next = group;
      }
      if (!next) break;
      result.push(next.shift()!.clip);
    }
  }
  return result;
}
