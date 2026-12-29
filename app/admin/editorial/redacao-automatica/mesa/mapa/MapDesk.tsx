"use client";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { editorialImagePreviewUrl } from "@/lib/editorial-image-preview";
import { issues, move, positions, rail, review, shownTitle, unitTitle, type Board, type Mark, type Move, type Plan } from "@/lib/redacao-automatica/mesa-mapa";
import { applyMap } from "./Actions";
import s from "../revisao.module.css";

const root="/admin/editorial/redacao-automatica/mesa";
const stamp=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
type Choice={kind:"item"|"zone"|"pick";id:string;title:string};
type Slot=ReturnType<typeof positions>[number];
function Photo({src}:{src?:string|null}){
  if(!src)return null;
  const url=editorialImagePreviewUrl(src,320);
  if(!url||url===src)return null;
  return <img key={url} draggable={false} src={url} loading="lazy" decoding="async" alt="" onError={e=>e.currentTarget.hidden=true}/>;
}
function tags(m:Mark|undefined){
  return m&&<span className={s.tags}>{m.fresh&&<b>Nova</b>}{m.revised&&<b className={s.revised}>Revista</b>}{m.picture&&<b className={s.photo}>Foto</b>}</span>;
}
export default function MapDesk({initial}:{initial:Board}){
  const [board,load]=useState(initial);
  const [list,set]=useState<Move[]>([]), [cursor,at]=useState(0);
  const [selected,select]=useState<Choice|null>(null);
  const [big,expand]=useState(false),[before,compare]=useState(false),[checking,check]=useState(false);
  const [note,say]=useState(""), [busy,wait]=useState(false), [locked,lock]=useState(false);
  const [topics,open]=useState(false);
  const [query,filter]=useState("");
  const [older,showOlder]=useState(false);
  const saving=useRef(false),drag=useRef<Choice|null>(null);
  const path=root+"/mapa?j="+board.day.id+(board.receipt?"&r="+board.receipt:"");
  const plan=useMemo(()=>list.slice(0,cursor).reduce<Plan>((p,m)=>move(board,p,m),board),[board,list,cursor]);
  const preview=before?board:plan;
  const c=preview.desk.current;
  const units=rail(preview), slots=positions(board,preview);
  const bank=new Map(c.bankItems.map(item=>[item.id,item]));
  const marks=new Map(board.marked.map(m=>[m.id,m]));
  const locations=new Map<string,string[]>();
  function locate(id:string|undefined,name:string){if(id)locations.set(id,[...(locations.get(id)||[]),name]);}
  for(const slot of slots)locate(slot.visible?bank.get(slot.visible)?.sourceId:"",slot.name);
  preview.five.forEach((v,i)=>locate(v.id,"Chamada "+(i+1)));
  const tray=Array.from(new Set([...c.displacedArrivalBankItemIds,...c.displacedBankItemIds])).filter(id=>c.displacedBankItemIds.includes(id)&&bank.get(id)?.status==="active");
  const previous=new Set(board.desk.current.displacedBankItemIds);
  const justMoved=tray.filter(id=>!previous.has(id));
  const folded=(t:string)=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const reserve=tray.filter(id=>previous.has(id));
  const found=older?reserve.filter(id=>folded(bank.get(id)!.title).includes(folded(query))):[];
  tray.forEach(id=>locate(bank.get(id)?.sourceId,"Passagem"));
  const diffs=review(board,plan),errors=issues(board,plan);
  const blocked=busy||locked||before||checking;
  useEffect(()=>{
    if(!cursor||locked)return;
    const prevent=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",prevent);
    return ()=>window.removeEventListener("beforeunload",prevent);
  },[cursor,locked]);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(checking)dialog.current?.showModal();else dialog.current?.close();},[checking]);
  function next(index:number){at(index);select(null);compare(false);check(false);say("");}
  function act(cmd:Move){
    if(blocked)return;
    if(cursor>=120){say("Revê as alterações antes de iniciar outro conjunto.");return;}
    try{
      const changed=move(board,plan,cmd);
      const lost=changed.desk.current.displacedBankItemIds.find(id=>!c.displacedBankItemIds.includes(id));
      const b=lost&&bank.get(lost);
      set([...list.slice(0,cursor),cmd]);next(cursor+1);
      if(b){select({kind:"item",id:b.id,title:b.title});say("A peça que saiu ficou na Passagem. Escolhe o próximo lugar.");}
      else if(cmd.kind==="pick")say("Só a chamada mudou. O artigo mantém o lugar na página.");
    }catch{say("Este movimento não é possível aqui. Confere o lugar e a fase do jogo.");}
  }
  async function publish(){
    if(!checking||busy||locked||errors.length||!diffs.length||saving.current)return;
    saving.current=true;wait(true);
    try{
      const r=await applyMap(board.version,list.slice(0,cursor));
      if("error" in r){lock(true);say(r.error);}
      else{load(r.data);set([]);next(0);say((r.note??"")+" Recibo "+r.saved?.slice(0,8)+".");}
    }catch{lock(true);say("Sem confirmação. Relê o mapa antes de repetir a gravação.");}
    finally{wait(false);saving.current=false;check(false);dialog.current?.parentElement?.scrollIntoView({block:"start"});}
  }
  function dragProps(choice:Choice|null,receive:(ch:Choice)=>void,accept:(ch:Choice)=>boolean){
    return {draggable:!!choice&&!blocked,onDragStart:(e:DragEvent)=>{
      if(!choice||blocked){e.preventDefault();return;}
      drag.current=choice;e.dataTransfer.setData("text/plain",choice.title);e.dataTransfer.effectAllowed="move";
    },onDragEnd:()=>{drag.current=null;},onDragOver:(e:DragEvent)=>{
      if(!blocked&&drag.current&&accept(drag.current)){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect="move";}
    },onDrop:(e:DragEvent)=>{e.preventDefault();e.stopPropagation();const item=drag.current;drag.current=null;
      if(item&&!blocked&&accept(item))receive(item);}};
  }
  function choose(ch:Choice|null){select(ch);say("");}
  const itemOnly=(ch:Choice)=>ch.kind==="item";
  function tile(slot:Slot){
    const b=slot.visible?bank.get(slot.visible):null;
    const title=b?shownTitle(board,slot.key,b.sourceId,b.title):"Livre";
    const pick:Choice|null=b&&!slot.fixed?{kind:"item",id:b.id,title}:null;
    const on=!!pick&&selected?.kind==="item"&&selected.id===pick.id;
    function put(ch:Choice){
      if(ch.kind==="item"&&ch.id!==b?.id)act({kind:"place",item:ch.id,target:slot.key});
      else choose(null);
    }
    const label=slot.name+" · "+title+(slot.fixed?" · posição automática":"");
    return <button type="button" className={s.tile} key={slot.key} title={label} aria-label={label} aria-pressed={on}
      disabled={slot.fixed||blocked} {...dragProps(pick,put,itemOnly)}
      onClick={()=>selected?.kind==="item"?put(selected):choose(pick)}>
      {b?<><span className={s.picture}><Photo src={b.imageUrl}/>{tags(marks.get(b.sourceId))}</span>
        <span className={s.story}>{slot.fixed&&<small>Automático · </small>}{title}</span></>:<span className={s.empty}>{slot.fixed?"Automático":"+ "+slot.name}</span>}
    </button>;
  }
  function textCalls(){
    return <div className={s.calls}><div className={s.caption}>{c.presentation.latestZoneTitle||"Destaques na hora"}</div>
      {preview.five.map((p,index)=>{
        const choice:Choice|null=board.hasFive&&p.id?{kind:"pick",id:p.id,title:p.title}:null;
        const on=selected?.kind==="pick"&&selected.id===p.id;
        function put(ch:Choice){
          const id=ch.kind==="item"?bank.get(ch.id)?.sourceId:ch.kind==="pick"?ch.id:null;
          if(id&&id!==p.id)act({kind:"pick",index,article:id});else choose(null);
        }
        return <button key={index} className={s.call} type="button" disabled={!board.hasFive||blocked} aria-pressed={on}
          aria-label={"Chamada "+(index+1)+" · "+p.title} title={p.title}
          {...dragProps(choice,put,ch=>ch.kind!=="zone")}
          onClick={()=>selected&&selected.kind!=="zone"?put(selected):choose(choice)}>
          <small>{p.time?.slice(0,5)||index+1}</small><span>{tags(marks.get(p.id))}{p.title}</span></button>;
      })}</div>;
  }
  function strip(unit:typeof units[number],index:number){
    const id=unit[0].id,title=unitTitle(preview,unit),group=unit.length>1;
    const put=(ch:Choice)=>{if(ch.id!==id)act({kind:"zone",block:id,index});else choose(null);};
    const pick:Choice={kind:"zone",id,title};
    const selectedZone=selected?.kind==="zone"&&selected.id===id;
    const video=unit[0].kind==="video";
    const first=unit[0];
    const colour=first.kind==="zone"&&!group?c.zones.find(z=>z.id===first.zoneId)?.publicTitleColor:null;
    return <div key={id} className={s.strip}>
      <div className={s.handle} {...dragProps(pick,put,ch=>ch.kind==="zone")}>
        <button type="button" className={s.grip} title={"Mover "+title} aria-label={"Mover "+title} disabled={blocked}
          aria-pressed={selectedZone} onClick={()=>selected?.kind==="zone"?put(selected):choose(pick)}>
          <small>{index+1}.ª</small><span style={colour?{color:colour}:undefined}>{title}</span></button>
        {index>0&&<button type="button" className={s.top} aria-label={"Pôr "+title+" em primeiro"} title="Pôr em primeiro" disabled={blocked}
          onClick={()=>act({kind:"zone",block:id,index:0})}>↑</button>}
      </div>
      {video?<div className={s.video}>{c.presentation.videoModuleActive?"Resumos da jornada":"Vídeo inativo"}
        {slots.filter(v=>v.target.placementType==="video_highlight").map(tile)}</div>:
      <div className={group?s.columns:s.one}>
      {unit.map(b=>{
        if(b.kind!=="zone")return null;
        const z=c.zones.find(q=>q.id===b.zoneId);
        const row=slots.filter(v=>v.target.zoneId===b.zoneId);
        return <div key={b.id} className={s.one}>
          {group&&<button type="button" className={s.topic} aria-expanded={topics} onClick={()=>open(!topics)}>
            {z?.publicTitle} <b>{row.filter(v=>v.visible).length}</b> {topics?"−":"+"}</button>}
          {(!group||topics)&&<div className={group?s.stories:s.tiles}>{row.map(tile)}</div>}
          {c.latestCompanionZoneId===b.zoneId&&textCalls()}
        </div>;
      })}
      </div>}
    </div>;
  }
  function pending(id:string){
    const b=bank.get(id)!;
    const item:Choice={kind:"item",id,title:b.title};
    return <button className={s.pending} key={id} disabled={blocked} aria-pressed={selected?.id===id}
      {...dragProps(item,()=>{},()=>false)} onClick={()=>choose(selected?.id===id?null:item)}>{b.title}</button>;
  }
  const drop=(item:Choice)=>act({kind:"place",item:item.id,target:"tray"});
  const faixa=slots.filter(q=>q.target.placementType==="faixa");
  return <section className={s.shell+" "+(big?s.large:"")}>
    <header className={s.head}><div><small>JORNADA.PT　/　J{board.day.number} · {board.day.season}　{board.through&&stamp.format(new Date(board.through))}</small>
      <h1>Mapa da viva</h1></div>
      <nav><a href={root+"/edicao"}>Edição</a><a href={root+"/abordagens"}>Abordagens</a>
        <a href={board.path} target="_blank" rel="noopener">Página pública →</a>
        <button onClick={()=>navigator.clipboard.writeText(location.origin+path).then(()=>say("Ligação privada copiada.")).catch(()=>say(location.origin+path))}>Copiar ligação</button>
      </nav></header>
    <div className={s.tools}>
      <strong>{before?"Publicada":diffs.length?"Em revisão":"Na página"}</strong>
      <span>{board.marked.filter(m=>m.fresh).length} novas · {board.marked.filter(m=>m.revised).length} revistas · {board.marked.filter(m=>m.picture).length} fotos</span>
      <button onClick={()=>expand(!big)}>{big?"Reduzir":"Ampliar"}</button>
      <button disabled={!cursor||busy} onClick={()=>next(cursor-1)}>Desfazer</button>
      <button disabled={cursor===list.length||busy} onClick={()=>next(cursor+1)}>Refazer</button>
      <button disabled={!cursor||busy} onClick={()=>{compare(!before);choose(null);}}>{before?"Voltar à revisão":"Ver antes"}</button>
      <button className={s.primary} disabled={blocked||!diffs.length} onClick={()=>check(true)}>Rever trocas</button>
      {selected&&<button className={s.selection} onClick={()=>choose(null)}>× {selected.title}</button>}
      {(note||errors.length>0&&!!cursor)&&<span role="status">{note} {cursor>0&&errors[0]} {locked&&<a href={root+"/mapa"}>Reler mapa</a>}</span>}
    </div>
    <div className={s.layout}>
      <div className={s.paper}>
        <div className={s.games}>{board.games.map(g=><span key={g.title} title={g.title}>{g.pair}<b>{g.time}</b></span>)}</div>
        <div className={s.opening}>
          <div className={s.main}><div className={s.caption}>Abertura</div>
            {tile(slots[0])}<div className={s.under}>{slots.slice(1,4).map(tile)}</div>
          </div>
          {!c.latestCompanionZoneId&&preview.five.length>0&&textCalls()}
          <div className={s.right}><div className={s.caption}>Direita</div>{tile(slots[4])}</div>
        </div>
        {faixa.length>0&&<div className={s.strip}><strong>{c.presentation.faixaPublicTitle||"Faixa"}</strong>
          <div className={s.tiles}>{faixa.map(tile)}</div></div>}
        {units.map(strip)}
        <div className={s.bottom}><a href={board.path+"#classificacao"} target="_blank" rel="noopener">Classificação →</a>
          <a href={root+"/direita"} target="_blank" rel="noopener">Compor a direita →</a>
          <a href={root+"/destaques"} target="_blank" rel="noopener">Cinco chamadas →</a></div>
      </div>
      <aside className={s.side}>
        <div className={s.tray}><h2>Passagem <small>{justMoved.length}</small></h2>
          <button type="button" className={s.empty} disabled={blocked} {...dragProps(null,drop,itemOnly)}
            onClick={()=>selected?.kind==="item"?drop(selected):say("Escolhe primeiro a peça a deslocar.")}>↓ Arrasta ou coloca aqui</button>
          <div className={s.trayList}>{justMoved.map(pending)}</div>
          {reserve.length>0&&<details onToggle={e=>showOlder(e.currentTarget.open)}>
            <summary>Procurar peças anteriores</summary>
            {older&&<><input type="search" aria-label="Procurar na passagem" placeholder="Palavras do título" value={query} onChange={e=>filter(e.target.value)}/>
              <div className={s.trayList}>{found.slice(0,30).map(pending)}</div>
              {!found.length?"Sem resultados":found.length>30?"30 de "+found.length+". Apura a pesquisa.":null}</>}
          </details>}
        </div>
        <section className={s.log}><h2>Nesta edição</h2>
          {board.marked.length===0&&<p>Sem alterações assinaladas.</p>}
          {board.marked.map(m=><div key={m.id}>{tags(m)}<b>{m.title}</b><small>{locations.get(m.id)?.join(" + ")||"Sem chamada na viva"}</small></div>)}
        </section>
        {board.lastDecision&&<details className={s.log}><summary>Última decisão da direção</summary>
          <p>{stamp.format(new Date(board.lastDecision.at))}</p>{board.lastDecision.moves.map((t,i)=><p key={i}>{t}</p>)}</details>}
        <p>Arrasta ou toca na peça e depois no destino. Entre zonas, a que sai fica na Passagem. Na mesma zona, trocam de lugar. A seta coloca a zona em primeiro.</p>
        <p>Nas cinco chamadas só muda a ligação. Os lugares automáticos acompanham os jogos.</p>
      </aside>
    </div>
    <dialog ref={dialog} className={s.dialog} onCancel={e=>{e.preventDefault();if(!busy)check(false);}}>
      <h2>Rever trocas</h2><p>Vais alterar a distribuição da página viva. Os textos e a histórica mantêm-se.</p>
      {errors.map((e,i)=><p role="alert" key={i}>{e}</p>)}
      <ul>{diffs.map((t,i)=><li key={i}>{t}</li>)}</ul>
      <footer className={s.control}><button disabled={busy} onClick={()=>check(false)}>Voltar ao mapa</button>
        <button className={s.primary} disabled={busy||!!errors.length||locked} onClick={()=>void publish()}>{busy?"A publicar…":"Publicar trocas"}</button></footer>
    </dialog>
  </section>;
}
