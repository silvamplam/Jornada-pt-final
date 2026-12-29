"use server";

import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { isArticleAdminUuid } from "@/lib/admin-article-redirect";
import { mesaActor } from "../revisao.server";

export type Proposal={subject:string; fact:string; angle:string; article:string|null; version:string|null};
export type Sheet={
  day:{id:string;number:number;season:string};base:string|null;
  brief:{id:string;revision:string;proposals:Proposal[];guidance:string[]|null;completed_at:string|null;prepared_at:string}|null;
  articles:{id:string;title:string;version:string}[];
};
type Request={day:string;base:string|null;revision:string|null} & (
  {action:"prepare";values:Proposal[]} | {action:"complete";values:string[]}
);
type Result={data:Sheet;director:boolean} | {error:string};
const id=(s:unknown)=>typeof s==="string" && isArticleAdminUuid(s);
const field=(s:unknown,n:number)=>typeof s==="string" && !!s.trim() && s.length<=n;
export async function sheet(input?:Request):Promise<Result>{
  try {
    const director=await mesaActor()==="direcao";
    if (input?.action==="complete" && !director) return {error:"Só a direção pode concluir."};
    let values;
    if(input!==undefined){
      if(!input || !id(input.day) || (input.base!==null&&!id(input.base)) ||
          (input.revision!==null&&!id(input.revision)) || !Array.isArray(input.values)
          || input.values.length<1 || input.values.length>60) throw new Error("brief-invalid");
      if(input.action==="prepare") {
        values=input.values.map(p=>{
          if (!p || !field(p.subject,200) || !field(p.fact,800) || !field(p.angle,800)
            || (p.article!==null && (!id(p.article) || !field(p.version,48) || !Number.isFinite(Date.parse(p.version!)))))
            throw new Error("brief-invalid");
          return {subject:p.subject.trim(),fact:p.fact.trim(),angle:p.angle.trim(),article:p.article,version:p.article?p.version:null};
        });
      }else if(input.action==="complete"){
        values=input.values.map(s=>{
          if(typeof s!=="string"||s.length>1500) throw new Error("brief-invalid");
          return s.trim();
        });
      }else throw new Error("brief-invalid");
    }
    const rows=await writeSupabaseAdminReturning<{result:Sheet}>("rpc/newsroom_direction_v1",{
      method:"POST",body:JSON.stringify(input?{p_action:input.action,p_day:input.day,p_base:input.base,p_revision:input.revision,p_values:values}:{})
    });
    const data=rows[0]?.result;
    if(!data?.day?.id || !Array.isArray(data.articles)) throw new Error("brief-missing");
    return {data,director};
  }catch(e){
    const text=e instanceof Error?e.message:"";
    return {error:/brief-stale|brief-article-changed/.test(text) ? "A proposta, o artigo ou a edição mudou. Reabre a ficha para conferir a versão atual."
      :text.includes("brief-invalid") ? "Confere os campos e possíveis artigos ou assuntos repetidos."
      : "Não foi possível confirmar a ficha. Verifica a sessão e relê a ficha antes de repetir."};
  }
}
