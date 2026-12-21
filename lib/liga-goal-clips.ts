import { key, type Fixture, type Report } from "./liga-match-automation";
import { publicClub } from "./liga-match-copy";
import { scorerName, videoScorerMatches } from "./liga-match-names";
import type { VsportsVideoSummaryDiscovery as Video } from "./vsports-video-summary-discovery";

export type GoalClip = {
  id:string; embedUrl:string; title:string; pair:string; home:number; away:number;
  kickoff:number; published:number;
};

export function validGoalPlayer(html:string,id:string) {
  return /^\d+$/.test(id) && /\bdata\.tp\s*=\s*["']goal["']/.test(html)
    && new RegExp('\\bvid\\s*:\\s*["\']'+id+'["\']').test(html);
}

export async function confirmedClips(m:Fixture,r:Report,items:readonly Video[],now:Date,
  read:(url:string)=>Promise<string>,matchUrl?:string|null) {
  const matchNumber=matchUrl?.match(/^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[^/]+\/(\d+)\/?$/)?.[1];
  const kickoff=Date.parse(m.kickoff_at);
  const goals=r.feed?.goals;
  if (!goals || r.feed?.kickoff!==kickoff || !["live","halftime"].includes(m.status)
      || r.phase==="finished" || r.home!==m.home_score || r.away!==m.away_score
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
    if (known) return {clip:known,verified:true};
    const matches:GoalClip[]=[];
    for (const item of items) {
      const t=/^GOLO!\s+([^,]+),\s+(.+?)\s+ao(?:s)?\s+(\d{1,2})['’′]?(?:\+(\d{1,2})['’′]?)?,\s+(.+?)\s+(\d{1,2})-(\d{1,2})\s+(.+)$/iu.exec(item.title);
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
      if (!matches.some(c=>c.id===id)) matches.push({id,embedUrl,title,pair,home,away,kickoff,published});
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
    if (events.some(e=>e?.verified && e.clip.id===c.id) && !clips.includes(c)) clips.push(c);
  }
  return clips;
}
