"use client";

import { useState } from "react";
import { actors, cleanDeclaration, stageKeys, stages, type Declaration, type Stage } from "@/lib/editorial-responsibility";
import styles from "./_responsibility.module.css";

type Values = Partial<Record<Stage, { actor?: string; name?: string; model?: string }>>;

// The editor posts native form inputs. The batch client uses the same fields as a JSON declaration.
export function ResponsibilityFields({ disabled = false, batch, onChange }: {
  disabled?: boolean;
  batch?: boolean;
  onChange?: (data: Declaration) => void;
}) {
  const [values,setValues] = useState<Values>({});
  const [reason,setReason] = useState("");
  const [reference,setReference] = useState("");
  function change(steps: Values, why: string, ref: string) {
    setValues(steps);
    setReason(why);
    setReference(ref);
    onChange?.(cleanDeclaration({ steps, reason: why, reference: ref }));
  }
  return <details className={styles.fields}>
    <summary>Identificar intervenientes{batch ? " do lote" : ""} e justificar alterações</summary>
    <p>Dados internos. Indica apenas o que sabes sobre esta operação. A assinatura pública mantém-se independente.</p>
    {batch && <p>Estes dados aplicam-se a todas as peças deste lote. Se os intervenientes variarem, separa as peças por lote.</p>}
    <fieldset disabled={disabled}>
      {stageKeys.map(key => {
        const value = values[key];
        const prefix = "responsibility_" + key;
        const ai = ["dot","scheduled","chatgpt","api"].includes(value?.actor ?? "");
        const update = (row: Values[Stage]) => change({ ...values, [key]: row },reason,reference);
        return <div key={key} className={styles.entry}>
          <label><span>{stages[key]}</span>
            <select name={prefix} value={value?.actor ?? ""} onChange={event => update({actor:event.target.value})}>
              <option value="">Sem declaração</option>
              {Object.entries(actors).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {value?.actor && <label><span>Nome ou tarefa</span>
            <input aria-label={stages[key]+" · Nome ou tarefa"} name={prefix+"_name"} value={value.name ?? ""}
              onChange={event => update({...value,name:event.target.value})} maxLength={64} autoComplete="off" />
          </label>}
          {ai && <label><span>Modelo, se conhecido</span>
            <input aria-label={stages[key]+" · Modelo"} name={prefix+"_model"} value={value?.model ?? ""}
              onChange={event => update({...value,model:event.target.value})} maxLength={45} autoComplete="off" />
          </label>}
        </div>;
      })}
      <label><span>Fonte ou referência da execução</span>
        <input name="responsibility_reference" value={reference} maxLength={160} autoComplete="off"
          placeholder="Meio, documento ou identificador da tarefa, sem credenciais"
          onChange={event => change(values,reason,event.target.value)} />
      </label>
      <label><span>Motivo da alteração</span>
        <input name="responsibility_reason" value={reason} maxLength={240} autoComplete="off"
          placeholder="Ex. Nome do marcador confirmado pela ficha oficial"
          onChange={event => change(values,event.target.value,reference)} />
      </label>
    </fieldset>
    <p>O registo acompanha a gravação. Para corrigir uma peça, identifica quem a alterou em «Alterações e correções».</p>
  </details>;
}
