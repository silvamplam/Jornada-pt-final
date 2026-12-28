import { key, type Fixture, type Report } from "./liga-match-automation";
import type { Goal } from "./liga-match-report";
import { publicClub } from "./liga-match-copy";
import { scorerName, videoScorerMatches } from "./liga-match-names";
import type { VsportsVideoSummaryDiscovery as Video } from "./vsports-video-summary-discovery";

export type GoalClip = {
  id:string; embedUrl:string; title:string; pair:string; home:number; away:number;
  kickoff:number; published:number;
  // Optional for confirmed clips written before the scoring metadata was added.
  side?:Goal["side"]; scoredAt?:number;
};

// Keep the video timestamp for its visible label only. When the feed gives
// just a football minute, map it onto the running half's clock if available.
function goalInstant(m:Fixture,g:Goal,kickoff:number,now:number) {
  if (g.scoredAt != null && g.scoredAt>=kickoff && g.scoredAt<=now) return g.scoredAt;
  const base=m.live_base_minute;
  const started=Date.parse(m.live_started_at??"");
  const minute=g.minute+g.added;
  if (base!=null && base>0 && started>=kickoff && started<=now && (base>45)===(g.minute>45)) {
    const at=started+(minute-base)*60000;
    if (at>=kickoff && at<=now) return at;
  }
  return kickoff+(minute-1+(g.minute>45?15:0))*60000;
}

export function validGoalPlayer(html:string,id:string) {
  return /^\d+$/.test(id) && /\bdata\.tp\s*=\s*["']goal["']/.test(html)
    && new RegExp('\\bvid\\s*:\\s*["\']'+id+'["\']').test(html);
}

const goalTitle=/^GOLO!\s+([^,]+),\s+(.+?)\s+ao(?:s)?\s+(\d{1,2})['’′]?(?:\+(\d{1,2})['’′]?)?,\s+(.+?)\s+(\d{1,2})-(\d{1,2})\s+(.+)$/iu;
const gameNumber=(url?:string|null)=>url?.match(/^https:\/\/(?:ligaportugal\.)?vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[^/]+\/(\d+)\/?$/)?.[1];

// Check the catalogue we already have before requesting a final scoresheet.
// An old publication date does not tell us when a clip first became visible.
export function missingGoal(m:Fixture,items:readonly Video[],now:Date,matchUrl:string) {
  const previous=m.coverage?.clips ?? [];
  const number=gameNumber(matchUrl);
  const kickoff=Date.parse(m.kickoff_at);
  if (!number || m.status!=="finished" || m.coverage?.summary || m.home_score==null || m.away_score==null
    || previous.length>=Math.min(5,m.home_score+m.away_score)
    || !(kickoff<=now.getTime() && kickoff>now.getTime()-5*3600000)) return false;
  return items.some(item=>{
    if (gameNumber(item.matchUrl)!==number || previous.some(c=>c.id===item.sourceItemId)) return false;
    const t=goalTitle.exec(item.title);
    const stamp=Date.parse(item.publishedAt??"");
    return !!t && stamp>=kickoff && stamp<=now.getTime()+60000 && key(t[5],t[8])===key(m.home,m.away)
      && +t[6]<=m.home_score! && +t[7]<=m.away_score! && !previous.some(c=>c.home===+t[6] && c.away===+t[7]);
  });
}

export async function confirmedClips(m:Fixture,r:Report,items:readonly Video[],now:Date,
  read:(url:string)=>Promise<string>,matchUrl?:string|null) {
  const matchNumber=gameNumber(matchUrl);
  const kickoff=Date.parse(m.kickoff_at);
  const final=m.status==="finished";
  const feed=final ? r.finalFeed : r.feed;
  const goals=feed?.goals;
  if (final ? (r.phase!=="finished" || m.coverage?.summary || !matchNumber ||
      (m.coverage?.bodySource && feed?.event!==m.coverage.bodySource) || !(kickoff<=now.getTime() && kickoff>now.getTime()-5*3600000))
    : (!["live","halftime"].includes(m.status) || r.phase==="finished")) return null;
  if (!goals || feed.kickoff!==kickoff || r.home!==m.home_score || r.away!==m.away_score
      || goals.length!==r.home+r.away) return null;
  let home=0,away=0;
  const previous=m.coverage?.clips ?? [];
  const events=goals.map(g=>{
    if (g.side==="home") home++; else away++;
    const minute=g.minute+(g.added?"+"+g.added:"");
    const player=scorerName(m,g);
    const title="Golo de "+player+" "+(minute==="1"?"ao minuto 1":"aos "+minute+"′");
    const pair=publicClub(m.home)+" "+home+"-"+away+" "+publicClub(m.away);
    const known=previous.find(c=>c.kickoff===kickoff && c.title===title && c.pair===pair);
    const timing={side:g.side,scoredAt:goalInstant(m,g,kickoff,now.getTime())};
    if (known) {
      // The final RPC is additive only. Keep the saved object and clock on replays.
      const clip=final || (known.side===g.side && known.scoredAt!=null)
        ? known : {...known,...timing};
      return {clip,verified:true};
    }
    const matches:GoalClip[]=[];
    for (const item of items) {
      const t=goalTitle.exec(item.title);
      if (!t || Number(t[3])!==g.minute || Number(t[4]||0)!==g.added || Number(t[6])!==home || Number(t[7])!==away
        || key(t[5],t[8])!==key(m.home,m.away) || key(t[1],"")!==key(m[g.side],"")
        || !videoScorerMatches(m,g,t[2])) continue;
      const {sourceItemId:id,vsportsEmbedUrl:embedUrl}=item;
      const published=Date.parse(item.publishedAt??"");
      if (!/^\d+$/.test(id) || !/^https:\/\/(?:ligaportugal\.)?vsports\.pt\/liga\/vod\//.test(item.sourceUrl)
        || !embedUrl || !/^https:\/\/vsports\.pt\/liga\/embd\/golo-[a-z0-9-]+-\d+\?autostart=false$/.test(embedUrl)
        || !embedUrl.endsWith("-"+id+"?autostart=false") || !item.sourceUrl.endsWith("-"+id)
        || !/^https:\/\/(?:ligaportugal\.)?vsports\.pt\/liga\/jogo\/i-liga\/[^/]+\/\d+\/?$/.test(item.matchUrl??"")
        || (matchNumber && item.matchUrl?.replace(/\/$/,"").split("/").at(-1)!==matchNumber)
        || !(published>=kickoff && published<=now.getTime()+60000)) continue;
      if (!matches.some(c=>c.id===id)) matches.push({id,embedUrl,title,pair,home,away,kickoff,published,...timing});
    }
    return matches.length===1 ? {clip:matches[0],verified:false} : null;
  });
  if (home!==r.home || away!==r.away) return null;
  const newest=events.reverse().filter(e=>e!==null).slice(0,5);
  const checked=await Promise.all(newest.map(async ({clip,verified})=>{
    if (verified) return clip;
    const html=await read(clip.embedUrl).catch(()=>"");
    return validGoalPlayer(html,clip.id)?clip:null;
  }));
  const clips=checked.filter(c=>c!==null);
  for (const c of previous) {
    if (clips.length===5) break;
    const saved=events.find(e=>e?.verified && e.clip.id===c.id)?.clip;
    if (saved && !clips.includes(saved)) clips.push(saved);
  }
  // Only additive corrections are allowed once the whistle has gone.
  if (final && (clips.length<=previous.length || previous.some(c=>!clips.includes(c))
    || new Set(clips.map(c=>c.id)).size!==clips.length)) return null;
  return clips;
}
