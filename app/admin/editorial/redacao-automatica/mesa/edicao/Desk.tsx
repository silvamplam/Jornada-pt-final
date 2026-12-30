"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  auditEdition, editionDiff, editionEndpoint, editionPath, editionSources, lisbon, publicPath,
  readBatchReceipt, receiptKey, safeSourceUrl, slotName, sourceName, visibleLatest,
  type Article, type Confirmation, type Edition, type Layout, type Receipt,
} from "@/lib/redacao-automatica/mesa-edicao";
import { normalizeNewsroomTopicText } from "@/lib/redacao-automatica/newsroom-topic-search";
import { verifyPublication, type Proof } from "@/lib/redacao-automatica/mesa-edicao-prova";
import styles from "./edition.module.css";

const After=dynamic(()=>import("../mapa/After"),{ssr:false});
const desk = "/admin/editorial/redacao-automatica/mesa";

const editor = (id: string) => "/admin/editorial/artigos?articleId=" + encodeURIComponent(id);
const tabs = ["Fontes", "Artigos", "Página", "Conferência"] as const;
type Tab = typeof tabs[number];
const filters = ["Todas", "Novas", "Revistas", "Coincidências", "Oficiais", "Contexto"] as const;
const safeTab = { target:"_blank", rel:"noopener noreferrer" };

export default function Desk({ initial }: { initial: Edition }) {
  const [data,setData] = useState(initial);
  const [active,setActive] = useState<Tab>("Fontes");
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState<typeof filters[number]>("Todas");
  const [receipts,setReceipts] = useState<Receipt[]>([]);
  const [baseline,setBaseline] = useState<Layout|null>(initial.before);
  const [proof,setProof] = useState<Proof|null>(null);
  const [busy,setBusy] = useState("");
  const [message,setMessage] = useState("");
  const [done,setDone] = useState<Confirmation|null>(null);
  const [confirming,setConfirming] = useState(false);
  const [showAll,setShowAll] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);

  // The first comparison is local to this tab until an editor confirms it.
  useEffect(() => {
    try {
      const storage=window.sessionStorage;
      const key="jornada:edicao:inicial:"+data.day.id;
      if (!data.before) {
        const stored=JSON.parse(storage.getItem(key) ?? "null");
        if (stored?.slots && stored?.latest && stored?.games) setBaseline(stored);
        else { storage.setItem(key,JSON.stringify(data.page)); setBaseline(data.page); }
      } else {
        storage.removeItem(key);
        setBaseline(data.before);
      }
      const last=readBatchReceipt(storage,data);
      setReceipts(last);
      setSelected(last.map(row=>row.id));
    } catch { setBaseline(data.before ?? data.page); }
  },[data]);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("lote")) setActive("Conferência");
  },[]);

  const incoming=useMemo(()=>editionSources(data),[data]);
  const changes=useMemo(()=>editionDiff(baseline,data.page),[baseline,data.page]);
  const { checked,warnings }=useMemo(()=>auditEdition(data,receipts),[data,receipts]);
  const latest=visibleLatest(data.page);
  const after = Date.parse(data.last ?? data.since);
  const touched = data.articles.filter(a => Date.parse(a.version)>after || receipts.some(r=>r.id===a.id));
  const published = data.articles.filter(a=>a.status==="published");
  const search = normalizeNewsroomTopicText(query);
  const matches = (text: string) => normalizeNewsroomTopicText(text).includes(search);
  const visible = incoming.filter(item => {
    if (!matches(item.source.title+" "+sourceName(item.source.source)+" "+item.matches.map(m=>m.article.title).join(" "))) return false;
    switch (filter) {
      case "Novas": return item.kind==="Nova";
      case "Revistas": return item.kind==="Revista";
      case "Coincidências": return item.duplicate;
      case "Oficiais": return item.official;
      case "Contexto": return item.kind==="Sobreposição" || item.kind==="Deteção tardia" || item.kind==="Sem hora confirmada";
      default: return true;
    }
  });
  const targets=published.filter(row=>selected.includes(row.id));
  const articleList=(showAll || search ? data.articles : touched).filter(a=>matches(a.title+" "+a.slug));
  const available=articleList.filter(a=>a.status==="published");
  const problemCount=warnings.length+checked.filter(c=>c.reason).length+(proof?.issues.length ?? 0);
  const totals=[incoming.length,touched.length,changes.length,problemCount];
  const coverage = !data.agenda?.enabled ? "Recolha automática da Agenda inativa. Confere a atualidade nas fontes."
    : !data.agenda.lastOk ? "A Agenda ainda não confirmou nenhuma leitura."
    : "Última leitura bem-sucedida de uma fonte da Agenda em "+lisbon(data.agenda.lastOk)+".";
  const failed = data.agenda?.errors.map(sourceName).join(", ");
  const title = "J"+data.day.number+" · "+data.day.season;
  const interval=lisbon(data.since)+" a "+lisbon(data.through);
  const editHref=(row: Article) => row.status==="draft" ? editor(row.id) : "/noticias/"+encodeURIComponent(row.slug);

  async function run(label: string, work: ()=>Promise<void>) {
    if (busy) return;
    setBusy(label); setMessage("");
    try { await work(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível concluir."); }
    finally { setBusy(""); }
  }

  async function refresh() {
    setConfirming(false);
    const response=await fetch(editionEndpoint,{ cache:"no-store" });
    const next=await response.json().catch(()=>null);
    if (!response.ok || !next?.day) throw new Error(next?.error ?? "Não foi possível reler a edição.");
    if (next.day.id!==data.day.id) throw new Error("A jornada mudou. Reabre a partir da Mesa.");
    setData(next); setProof(null); setFilter("Todas"); setQuery("");
    setMessage("Leitura atualizada às "+lisbon(next.at)+".");
  }

  async function finish() {
    setConfirming(false);
    const response=await fetch(editionEndpoint,{ method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({ action:"confirm",day:data.day.id,at:data.at,token:data.token }) });
    const result=await response.json().catch(()=>null);
    if (!response.ok || !result?.confirmed) throw new Error(result?.error ?? "Confirmação incerta. Volta a ler a edição.");
    setDone(result);
    try { sessionStorage.removeItem(receiptKey(data.day.id)); } catch { /* The shared checkpoint is authoritative. */ }
  }

  function download() {
    const text = [
      "## "+title+" · Revisão de "+interval+" (Lisboa)",
      "",coverage, ...(failed ? ["Fontes com falha na última tentativa · "+failed] : []),
      "",published.length+" publicados e "+(data.articles.length-published.length)+" rascunhos.",
      incoming.length+" fontes distintas no intervalo e na sobreposição. "+incoming.filter(s=>s.duplicate).length+" coincidências a avaliar.",
      ...(data.remaining ? ["Há mais fontes por rever."] : []),
      "", "### Artigos com alterações ou recibo", "",
      ...touched.map(a=>"- "+(a.status==="published" ? "Publicado" : "Rascunho")+" · "+a.title+" · "+location.origin+editHref(a)),
      "", "### Diferenças na composição guardada", "",
      ...changes.map(c=>"- "+c.label+" · "+(c.from||"Vazio")+" → "+(c.to||"Vazio")),
      "", "### Conferência", "",
      ...checked.map(c=>"- "+c.title+" · "+(c.reason ?? "Recibo conferido")+" · "+c.position),
      ...warnings.map(m=>"- "+m),
      proof ? "HTML consultado para "+proof.headlines+" chamadas, "+proof.games+" cartões, "+proof.latest+" últimas e "+proof.checked+" artigos." : "HTML público por conferir.",
      ...(proof?.issues ?? []).map(i=>"- "+i),
      "", "### Fontes detetadas", "",
      ...incoming.map(i=>"- "+sourceName(i.source.source)+" · "+i.kind+" · "+i.source.title+" · "+(safeSourceUrl(i.source.url)?.href??"Fonte da Mesa")),
    ].join("\n");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([text],{type:"text/markdown;charset=utf-8"}));
    a.download="J"+data.day.number+"_revisao_"+data.at.slice(0,16).replaceAll(":","")+".md";
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }

  return <main className={styles.page}><div className={styles.wrap}>
    <nav className={styles.nav} aria-label="Redação">
      <a href={desk}>← Mesa da Redação</a>
      <a href={desk+"/mapa"} {...safeTab}>Mapa da viva</a>
      <a href={desk+"/manchete"} {...safeTab}>Compor a manchete</a>
      <a href={desk+"/agenda"} {...safeTab}>Agenda</a>
      <a href="/admin/editorial/redacao-automatica/mesa/destaques" target="_blank" rel="noopener">Cinco destaques</a>
      <a href="/admin/editorial/jornada" {...safeTab}>Compor a viva</a>
      <a href={publicPath(data.day)} {...safeTab}>Ver a jornada</a>
    </nav>
    <header className={styles.header}>
      <div><p>{title} · Lisboa</p><h1>Atualizar edição</h1>
        <span>{interval}{!data.last && " · Primeira leitura de seis horas"}</span></div>
      <div className={styles.actions}>
        {!done && <button disabled={!!busy} onClick={()=>void run("A reler a edição…",refresh)}>Reler edição</button>}
        <button onClick={download}>Guardar relatório</button>
        {!done && <a className={styles.primary} href={desk+"/abordagens?j="+data.day.id}>Abordagens →</a>}
      </div>
    </header>
    {data.remaining && !done && <p className={styles.warning}>Há mais novidades depois das {lisbon(data.through)}. Conclui este intervalo para rever o seguinte.</p>}
    {Date.parse(data.at)-Date.parse(data.since)>72*3600000 && <p className={styles.warning}>A Agenda só conserva 72 horas. Confere o período anterior nas fontes e no arquivo.</p>}
    <div className={styles.tabs}>
      {tabs.map((tab,i)=><button type="button" key={tab} aria-pressed={tab===active}
        onClick={()=>{setActive(tab);setQuery("");setConfirming(false);}}>{tab} <span>{totals[i]}</span></button>)}
    </div>
    <div role="status" aria-live="polite" className={styles.status}>{busy||message}</div>
    {done && <p className={styles.notice}>Revisão registada até {lisbon(done.through)}. <a href={editionPath}>Abrir o intervalo seguinte →</a></p>}
    {done && <After key={done.confirmed} day={data.day.id} receipt={done.confirmed}/>}
    <div className={styles.grid}><section>
      {(active==="Fontes"||active==="Artigos") && <input type="search" value={query} aria-label="Filtrar resultados"
        onChange={event=>setQuery(event.target.value)} placeholder={active==="Fontes" ? "Procurar assunto ou fonte" : "Procurar no acervo da jornada"}/>}
      {active==="Fontes" && <>
        <div className={styles.filters}>{filters.map(label=><button key={label} aria-pressed={filter===label}
          onClick={()=>setFilter(label)}>{label}</button>)}</div>
        <p className={data.agenda?.enabled && data.agenda.lastOk ? styles.note : styles.warning}>{coverage}</p>
        {failed && <details className={styles.warning}><summary>Fontes com falha na última tentativa</summary>{failed}</details>}
        <p className={styles.note}>{visible.length} resultados. A sobreposição de 15 minutos e as deteções tardias aparecem identificadas. Uma semelhança pede comparação.</p>
        {visible.map(({source,kind,variants,matches:related,similar,official},i)=>{
          const url=safeSourceUrl(source.url);
          const mesa=variants.find(v=>v.id);
          return <article className={styles.story} key={i}>
            <div className={styles.meta}><b>{sourceName(source.source)}</b>
              <span>{kind} · {lisbon(source.at)}</span>{official && <strong>Oficial</strong>}
              {variants.length>1 && <strong>Mesma origem · {variants.length} registos</strong>}
              {!!mesa && <span>{mesa.snapshot ? "Com texto na Mesa" : "Só deteção"}</span>}</div>
            <h2>{url ? <a {...safeTab} href={url.href}>{source.title}</a> : source.title}</h2>
            {source.previous && <p>Antes · {source.previous}</p>}
            {variants.slice(1).map((v,n)=>v.title!==source.title && <p key={n}>{sourceName(v.source)} · {v.title}</p>)}
            {similar && <p className={styles.hint}>Comparar com {sourceName(similar.source)} · {similar.title}</p>}
            {related.map(({article,reason})=><p key={article.id} className={styles.hint}>{reason} · {article.status==="draft" ? "Rascunho" : "Publicado"} · <a href={editor(article.id)} {...safeTab}>{article.title}</a></p>)}
            {mesa && <a {...safeTab} href={desk+"?tab=novas&query="+encodeURIComponent(mesa.title.slice(0,85))}>Localizar na Mesa</a>}
          </article>;
        })}
      </>}
      {active==="Artigos" && <>
        <div className={styles.filters}><button aria-pressed={!showAll} onClick={()=>{setShowAll(false);setQuery("");}}>Com alterações</button>
          <button aria-pressed={showAll} onClick={()=>setShowAll(true)}>Todos os artigos</button></div>
        <p className={styles.note}>Seleciona até 30 publicações para conferir o HTML em conjunto. O último lote desta sessão fica pré-selecionado.</p>
        <div className={styles.actions}>
          <button disabled={!!busy || !available.length} onClick={()=>{
            setSelected(available.slice(0,30).map(a=>a.id)); setProof(null);
          }}>{available.length>30 ? "Selecionar os primeiros 30" : "Selecionar publicados ("+available.length+")"}</button>
          <button disabled={!!busy || !selected.length} onClick={()=>{setSelected([]);setProof(null);}}>Limpar seleção</button>
          <button className={styles.primary} onClick={()=>setActive("Conferência")}>Conferência · {targets.length} →</button>
        </div>
        {articleList.map(a=><article key={a.id} className={styles.story}>
          <div className={styles.meta}><b>{a.status==="draft" ? "Rascunho" : Date.parse(a.created)>after ? "Novo" : "Publicado"}</b>
            <span>Versão de {lisbon(a.version)}</span>
            {(!a.complete || !a.caption) && <strong>{!a.complete ? "Campos por conferir" : "Sem legenda"}</strong>}</div>
          <h2><a href={editHref(a)} {...safeTab}>{a.title||"Sem título"}</a></h2>
          <div className={styles.actions}>
            <a href={editor(a.id)} {...safeTab}>Editar e ver ficha</a>
            {a.status==="published" && <label><input type="checkbox" checked={selected.includes(a.id)}
              disabled={!!busy || (selected.length>=30 && !selected.includes(a.id))} onChange={event=>{
                setSelected(event.target.checked ? [...selected,a.id] : selected.filter(id=>id!==a.id)); setProof(null);
              }}/> Conferir artigo</label>}
          </div>
        </article>)}
      </>}
      {active==="Página" && <>
        <h2>O que mudou na grelha</h2>
        <p className={styles.note}>{data.before ? "Desde a última revisão concluída." : "Comparação com a primeira leitura neste separador."} A página pública pode mudar durante um jogo.</p>
        {!changes.length && <p>Sem diferenças na composição guardada.</p>}
        {changes.map((c,i)=><article key={i} className={styles.story}>
          <b>{c.label}</b>{c.from && <p className={styles.old}>{c.from}</p>}<h2>{c.to||"Chamada retirada"}</h2>
        </article>)}
      </>}
      {active==="Conferência" && <>
        <h2>Publicação e leitura</h2>
        <p className={styles.note}>Os recibos do lote são comparados com os artigos guardados. A prova pública lê apenas o HTML da jornada e dos artigos selecionados.</p>
        <div className={styles.actions}><button className={styles.primary} disabled={!!busy}
          onClick={()=>void run("A conferir a página e os artigos…",async()=>{
            setProof(null);
            try { setProof(await verifyPublication(data,targets)); }
            catch { throw new Error("A página pública não respondeu como esperado. Nenhum artigo foi alterado."); }
          })}>Conferir jornada{targets.length>0 ? " e "+targets.length+" artigo(s)" : ""}</button>
          <button onClick={()=>setActive("Artigos")}>Escolher artigos</button></div>
        {proof && <div className={styles.notice} role="status">
          {proof.headlines} chamadas · {proof.latest} últimas · {proof.games} jogos · {proof.checked} artigos lidos
          {proof.issues.length===0 && <p>Sem diferenças nos elementos conferidos.</p>}
          {proof.issues.map((m,i)=><p key={i}>{m}</p>)}</div>}
        {warnings.map((warning,i)=><p key={i} className={styles.warning}>{warning}</p>)}
        <h3>Último lote neste separador</h3>
        {!checked.length && <p>Sem recibos nesta sessão. Consulta os artigos da edição para verificar outras publicações.</p>}
        {checked.map(row=><article key={row.id} className={styles.story}>
          <div className={styles.meta}><b>{row.reason ?? "Recibo conferido"}</b><span>{row.position}</span></div>
          <h2><a href={editor(row.id)} {...safeTab}>{row.title}</a></h2>
        </article>)}
      </>}
    </section>
    <aside className={styles.rail}>
      <section><h2>Abertura guardada</h2>
        {data.page.slots.filter(s=>s.kind==="opening").map(s=><div key={s.slot}>
          <b>{slotName(s)}</b><p>{s.slug ? <a href={"/noticias/"+encodeURIComponent(s.slug)} {...safeTab}>{s.title}</a> : s.title}</p>
        </div>)}</section>
      <section><h2>Últimas</h2>{latest.map(a=><p key={a.id}><b>{a.time} </b>{a.title}</p>)}</section>
      <section><h2>Jogos</h2>{data.page.games.map(g=><div key={g.id}>
        <b>{[g.kickoff ? lisbon(g.kickoff) : "Por marcar",
          g.lineups && g.phase==="scheduled" ? "Onzes" : g.score,
          g.press?.length ? g.press.length+" CI" : null].filter(Boolean).join(" · ")}</b>
        <p>{g.home} / {g.away}</p></div>)}</section>
      <section><h2>Revisão da edição</h2><p>{published.length} publicados · {data.articles.length-published.length} rascunhos</p>
        <p>{data.last ? "Última confirmação em "+lisbon(data.last)+"." : "Ainda sem confirmação nesta jornada."}</p>
        {done ? <a href={editionPath}>Revisão registada. Abrir o intervalo seguinte →</a> : (confirming ? <>
          <p>Guardar a revisão até {lisbon(data.through)} para toda a redação, incluindo as fontes fora dos filtros? Esta ação não publica nem fecha a jornada.</p>
          {problemCount>0 && <p className={styles.warning}>{problemCount} avisos por conferir.</p>}
          <div className={styles.actions}><button disabled={!!busy} className={styles.primary}
            onClick={()=>void run("A confirmar…",finish)}>Confirmar revisão</button>
            <button disabled={!!busy} onClick={()=>setConfirming(false)}>Voltar</button></div></> :
          <button disabled={!!busy} onClick={()=>setConfirming(true)}>Concluir revisão</button>)}
        {message && <p className={styles.note}>Revisão · {message}</p>}
      </section>
    </aside></div>
  </div></main>;
}
