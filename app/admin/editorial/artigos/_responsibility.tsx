"use client";

import { useRef, useState } from "react";
import { actors, stageKeys, stages, type Activity, type Credit, type Sheet } from "@/lib/editorial-responsibility";
import styles from "./_responsibility.module.css";

const people = { ...actors, league:"Automático da Jornada.pt", generation:"Gerador da Jornada.pt",
  import:"Importação de texto", unidentified:"Não identificado" };
const evidence = { declared:"Declarado", receipt:"Recibo", system:"Confirmado pelo sistema", unknown:"Sem identificação" };
const channels: Record<string,string> = {
  editor:"Editor", batch:"Publicação em lote", mesa:"Mesa", generation:"Gerador interno",
  import:"Importação", league:"Automático de jogos", receipt:"Recibo anterior à ficha", unknown:"Canal não identificado",
};
const actions: Record<string,string> = {
  create:"Criação", publish:"Publicação", generate:"Redação automática", edit:"Edição",
  correct:"Correção", declare:"Registo editorial", live:"Atualização do jogo", withdraw:"Saída de publicação",
};
const fields: Record<string,string> = {
  title:"Título", subtitle:"Pós-título", label:"Antetítulo", body:"Texto", author:"Assinatura pública",
  image_caption:"Legenda", image_url:"Fotografia", slug:"Endereço", status:"Estado", context:"Enquadramento",
  published_at:"Hora de publicação", club_ids:"Clubes da peça",
};
const methods: Record<string,string> = {
  manual:"Entrada manual", offline_local_html:"Importação local", http_automatic_article:"Recolha automática da Mesa",
  http_manual_article:"Recolha a pedido na Mesa", unknown:"Método não identificado",
};
const format = new Intl.DateTimeFormat("pt-PT", {
  timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit", hour:"2-digit",minute:"2-digit",second:"2-digit",
});
function when(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : "Sem data registada";
}

function CreditLine({ value }: { value?: Credit }) {
  if (!value) return <span className={styles.muted}>Não identificado</span>;
  return <div>
    <strong>{[people[value.actor] ?? "Não identificado",value.name,value.model].filter(Boolean).join(" · ")}</strong>
    <small>{[evidence[value.evidence],value.at && when(value.at)].filter(Boolean).join(" · ")}</small>
  </div>;
}

function Entry({ item }: {item: Activity}) {
  const changeList = Object.entries(item.changes);
  const channel = [channels[item.via] ?? channels.unknown, item.access === "owner" ? "Sessão do titular"
    : item.access === "newsroom" ? "Sessão da redação" : ""].filter(Boolean).join(" · ");
  return <details className={styles.event}>
    <summary>
      <time dateTime={item.at}>{when(item.at)}</time>
      <strong>{actions[item.operation] ?? "Registo"}</strong>
      <span>{channel}</span>
      {changeList.length > 0 && <small>{changeList.map(([key]) => fields[key] ?? key).join(", ")}</small>}
    </summary>
    {stageKeys.filter(k=>item.steps[k]).map(k=><div key={k} className={styles.row}>
      <span>{stages[k]}</span><CreditLine value={item.steps[k]} />
    </div>)}
    {item.reference && <p><b>Referência</b> · {item.reference}</p>}
    {(item.reason || item.steps.correction) && <p><b>Motivo</b> · {item.reason || "Não indicado"}</p>}
    {changeList.map(([key,diff]) => <div key={key} className={styles.diff}>
      <b>{fields[key] ?? key}</b>{diff.clipped && <small>Excertos junto à primeira alteração</small>}
      {("before" in diff || "after" in diff) && <>
        <div><span>Antes</span> {diff.before || "Sem conteúdo"}</div>
        <div><span>Depois</span> {diff.after || "Sem conteúdo"}</div>
      </>}
    </div>)}
  </details>;
}

export default function Responsibility({ article }: { article: string }) {
  const [sheet,setSheet] = useState<Sheet | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const retryCursor = useRef<string | null>(null);
  const pending = useRef(false);
  async function load(before: string | null = null) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const params = new URLSearchParams({ article });
      if (before) params.set("before", before);
      const response = await fetch("/api/admin/editorial/artigos/responsabilidade?" + params, {
        cache: "no-store", redirect: "error",
      });
      if (!response.ok) throw new Error();
      const page: Sheet = await response.json();
      if (!Array.isArray(page.events)) throw new Error();
      setSheet(old => old && before ? { ...old, events:[...old.events,...page.events],next:page.next } : page);
    } catch { retryCursor.current = before; setError(true); }
    finally { setBusy(false); pending.current = false; }
  }
  const generated = sheet?.generation;
  return <details className={styles.panel} onToggle={event=>{
    if (event.currentTarget.open && !sheet && !error) void load();
  }}>
    <summary>Ficha de responsabilidade <span>Uso interno</span></summary>
    {sheet && <>
      <div className={styles.head}><p>Horas de Lisboa. As declarações têm a hora do registo. Uma sessão identifica o acesso usado.</p>
        <button type="button" disabled={busy} onClick={()=>void load()}>Atualizar ficha</button>
      </div>
      <p>Criado em {when(sheet.created)}{sheet.published ? " · Publicado em "+when(sheet.published) : ""}</p>
      {stageKeys.map(key=>{
        let credit = sheet.summary[key];
        if (key === "writing" && !credit && generated) credit = {
          actor:"generation",evidence:"system",name:generated.provider,model:generated.model,at:generated.at,
        };
        return <div key={key} className={styles.row}>
          <span>{key==="writing" ? "Redação inicial" : stages[key]}</span>
          <CreditLine value={credit} />
        </div>;
      })}
      {generated && <p>O gerador interno registou uma versão em {when(generated.at)} ({generated.provider} · {generated.model}).
        {generated.matches ? " O texto coincide com essa versão." : " O texto atual difere dessa versão."}</p>}
      {sheet.sources.length>0 && <details className={styles.sources}>
        <summary>Fontes associadas ao plano editorial ({sheet.sources.length})</summary>
        <ul>{sheet.sources.map((s,i)=><li key={i}>{s.medium}{s.detected && " · Deteção na Mesa em "+when(s.detected)} · {methods[s.method] ?? methods.unknown} em {when(s.at)}</li>)}</ul>
      </details>}
      <h3>Histórico</h3>
      {!sheet.events.length && <p>Sem operações registadas na ficha. A assinatura pública não permite determinar a autoria.</p>}
      {sheet.events.map(item=><Entry key={item.id} item={item} />)}
      {sheet.next && !error && <button type="button" disabled={busy} onClick={()=>void load(sheet.next)}>Ver registos anteriores</button>}
    </>}
    {busy && <p role="status">A consultar a ficha…</p>}
    {error && <div role="alert">Não foi possível consultar a ficha. <button type="button" onClick={()=>void load(retryCursor.current)}>Tentar novamente</button></div>}
  </details>;
}
