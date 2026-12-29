"use client";
import { useEffect, useRef, useState } from "react";
import { sheet, type Proposal, type Sheet } from "./Actions";
import s from "../revisao.module.css";

const root="/admin/editorial/redacao-automatica/mesa";
const blank=():Proposal=>({subject:"",fact:"",angle:"",article:null,version:null});

export default function Form({initial,director}:{initial:Sheet;director:boolean}){
  const [data,setData]=useState(initial);
  const {day,brief,articles}=data;
  const [editing,edit]=useState(!brief);
  const [rows,setRows]=useState(brief?.proposals??[blank()]);
  const [notes,setNotes]=useState<string[]>(brief?.guidance??rows.map(()=>""));
  const [bulk,paste]=useState("");
  const [busy,wait]=useState(false), [error,warn]=useState(""), [locked,lock]=useState(false);
  const [copied,copy]=useState(false);
  const saving=useRef(false);
  const done=!!brief?.completed_at;
  const count=notes.filter(x=>x.trim()).length;
  useEffect(()=>{
    if(done || !count || editing)return;
    const prevent=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",prevent);
    return ()=>window.removeEventListener("beforeunload",prevent);
  },[count,editing,done]);
  function change(i:number,update:Partial<Proposal>){
    setRows(rows.map((row,k)=>k===i?{...row,...update}:row));
  }
  function article(id:string){
    const a=articles.find(a=>a.id===id);
    return {article:a?.id??null,version:a?.version??null};
  }
  function importText(){
    const next:Proposal[]=[];
    for(const line of bulk.split("\n").filter(l=>l.trim())){
      const [subject,fact,angle,id,extra]=line.split("|").map(t=>t.trim());
      if(!subject || !fact || !angle || extra!==undefined || (id && !article(id).article)
         || subject.length>200 || fact.length>800 || angle.length>800){
        warn("Confere os campos e a referência na linha "+(next.length+1)+".");return;
      }
      next.push({subject,fact,angle,...article(id)});
    }
    const result=rows.filter(p=>p.subject||p.fact||p.angle||p.article).concat(next);
    if(!next.length||result.length>60){warn("A proposta admite entre 1 e 60 peças.");return;}
    setRows(result);paste("");warn("");
  }
  async function submit(){
    if(saving.current||locked||done)return;
    if(editing && (new Set(rows.map(r=>r.subject.trim().toLowerCase())).size!==rows.length ||
      rows.some((r,i)=>!r.subject.trim()||!r.fact.trim()||!r.angle.trim()||r.article&&rows.findIndex(x=>x.article===r.article)!==i))){
      warn("Preenche cada proposta e evita repetir o assunto ou o mesmo artigo.");return;
    }
    saving.current=true;wait(true);warn("");copy(false);
    const base={day:day.id,base:data.base,revision:brief?.revision??null};
    try {
      const result=await sheet(editing ? {...base,action:"prepare",values:rows} : {...base,action:"complete",values:notes});
      if("error" in result){
        warn(result.error);lock(true);return;
      }
      if(!result.data.brief) throw new Error();
      const b=result.data.brief;
      setData(result.data);setRows(b.proposals);setNotes(b.guidance??b.proposals.map(()=>""));edit(false);
      history.replaceState(null,"",root+"/abordagens?j="+day.id+"&proposta="+b.id+"&v="+b.revision);
      window.scrollTo(0,0);
    } catch {warn("Resposta incerta. Confere a ficha guardada antes de voltar a gravar.");lock(true);}
    finally {wait(false);saving.current=false;}
  }
  return <section className={s.shell}>
    <header className={s.head}>
      <div><small>JORNADA.PT　/　J{day.number} · {day.season}　/　ANTES DA REDAÇÃO</small>
      <h1>Abordagens da edição</h1></div>
      <nav><a href={root+"/edicao"}>Fontes e edição</a><a href={root+"/mapa"}>Mapa da viva</a></nav>
    </header>
    <div className={s.intro}>
      <strong>{editing?"Preparar a proposta":done?"Orientações registadas":"Decisão da direção"} · {rows.length} {rows.length===1?"peça":"peças"}</strong>
      <span>{editing?"Indica o que se sabe e a ideia de abertura de cada peça. Este passo não cria artigos."
        :done?"A redação já pode trabalhar. Cada indicação acompanha o respetivo artigo."
        :"Escreve apenas onde queres mudar o enfoque. Em branco, mantém-se a abordagem proposta. Carrega em Concluído mesmo que não mudes nada."}</span>
      {!editing&&!done&&<button type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText(location.origin+root+"/abordagens?j="+day.id+"&proposta="+brief!.id+"&v="+brief!.revision);copy(true);}
        catch{warn("Copia a ligação na barra do navegador.");}
      }}>{copied?"Ligação copiada":"Copiar ligação privada"}</button>}
    </div>
    {editing&&<details className={s.import}><summary>Colar várias propostas</summary>
      <p>Uma por linha. Para uma revisão, acrescenta o identificador do artigo no fim.</p>
      <textarea aria-label="Propostas em conjunto" rows={4} value={bulk} placeholder="Assunto | Facto verificado | Abordagem proposta | ID opcional" onChange={e=>paste(e.target.value)}/>
      <button type="button" onClick={importText} disabled={busy||locked}>Juntar à lista</button></details>}
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
    {rows.map((p,i)=><fieldset key={i} className={s.row} disabled={busy||locked}>
      <legend>{String(i+1).padStart(2,"0")} · {p.article?"REVISÃO":"NOVA"}</legend>
      {editing?<><div>
        <label>Peça<select value={p.article??""} onChange={e=>change(i,article(e.target.value))}>
          <option value="">Nova peça</option>{articles.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
        </select></label>
        <label>Assunto<input required maxLength={200} value={p.subject} onChange={e=>change(i,{subject:e.target.value})}/></label>
        <button type="button" disabled={rows.length===1} onClick={()=>setRows(rows.filter((_,k)=>k!==i))}>Retirar</button>
      </div><div>
        <label>Facto verificado<textarea rows={2} required maxLength={800} value={p.fact} onChange={e=>change(i,{fact:e.target.value})}/></label>
        <label>Abordagem proposta<textarea rows={2} required maxLength={800} value={p.angle} onChange={e=>change(i,{angle:e.target.value})}/></label>
      </div></>:<><div><h2>{p.subject}</h2><p>{p.fact}</p><p><b>Proposta</b><br/>{p.angle}</p>
        {p.article&&<a target="_blank" rel="noopener" href={"/admin/editorial/artigos?articleId="+p.article}>Consultar artigo ↗</a>}</div>
        <div className={s.guide}>{done?<><strong>{notes[i]?"Orientação da direção":"Mantém-se a proposta"}</strong>
        <p>{notes[i]||p.angle}</p></>:director?<label>A tua abordagem
          <textarea aria-label={"Abordagem para "+p.subject} placeholder="Em branco, mantém-se a proposta" rows={4} maxLength={1500} value={notes[i]??""}
           onChange={e=>setNotes(notes.map((x,k)=>k===i?e.target.value:x))}/></label>:<strong>A aguardar a direção</strong>}</div></>}
    </fieldset>)}
    <footer className={s.control}>
      {error&&<span role="alert">{error} {locked&&<a href={root+"/abordagens"}>Reler ficha</a>}</span>}
      {editing?<><button type="button" disabled={rows.length>=60||busy||locked} onClick={()=>setRows([...rows,blank()])}>+ Outra peça</button>
        {brief&&<button type="button" disabled={busy} onClick={()=>{setRows(brief.proposals);edit(false);warn("");}}>Cancelar</button>}
        <button className={s.primary} disabled={busy||locked||!!bulk.trim()}>{busy?"A guardar…":"Apresentar à direção"}</button></>
      :done?<><span>{count} com orientação · {rows.length-count} com a proposta inicial</span>
        <a className={s.primary} href={"/admin/editorial/redacao-automatica/publicacao-lote?edicao="+day.id}>Preparar lote →</a></>
      :<><span>{count} com indicação · {rows.length-count} com a proposta inicial</span>
        {!count&&<button type="button" disabled={busy||locked} onClick={()=>edit(true)}>Rever proposta</button>}
        {director&&<button type="submit" className={s.primary} disabled={busy||locked}>{busy?"A guardar…":"Concluído"}</button>}</>}
    </footer></form>
  </section>;
}
