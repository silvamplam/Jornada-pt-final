"use client";

import { useState } from "react";
import type { Game, Pick, SaveResult } from "./desk";
import ui from "../direita/right.module.css";
import s from "./editor.module.css";

const modes = [[null,"Automático"], [true,"Acompanhar"], [false,"Só resultado"]] as const;
type Props = { games:Game[]; save:(id:string, previous:Pick, next:Pick)=>Promise<SaveResult> };

export default function Editor({ games, save }:Props) {
  const [filter,setFilter] = useState("");
  const [pending,setPending] = useState("");
  const [feedback,setFeedback] = useState<{id:string; error?:string}>();
  const leagues = Array.from(new Set(games.map(game=>game.league)));
  const visible = filter && leagues.includes(filter) ? games.filter(game=>game.league===filter) : games;
  const count = visible.filter(game=>game.choice ?? game.auto).length;

  async function choose(game:Game, next:Pick) {
    if (pending || game.locked || next===game.choice) return;
    setFeedback(undefined);
    setPending(game.id);
    try {
      const result = await save(game.id,game.choice,next);
      setFeedback({id:game.id,error:"error" in result ? result.error : undefined});
    } catch {
      setFeedback({id:game.id,error:"Não foi possível confirmar a gravação."});
    } finally {
      setPending("");
    }
  }

  if (!games.length) return <p className={s.empty}>Não há jogos das sete ligas marcados para este dia.</p>;

  return <>
    <div className={s.tools}>
      <label>Competição <select disabled={!!pending} value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="">Todas</option>
        {leagues.map(name=><option key={name}>{name}</option>)}
      </select></label>
      <strong>{count} de {visible.length} para acompanhar</strong>
    </div>
    <p className={ui.hint}>Horas de Lisboa. Cada escolha é guardada de imediato.</p>
    <ul className={s.games}>
      {visible.map(game=>{
        const active = game.choice ?? game.auto;
        const title = game.home + " – " + game.away;
        const message = feedback?.id===game.id ? feedback : undefined;
        return <li key={game.id}>
          <div className={s.game}>
            <strong className={s.hour}>{game.time || "Por definir"}</strong>
            <div className={s.fixture}>
              <span>{game.league} · {game.round}.ª jornada</span>
              <strong>{title}</strong>
            </div>
            <div className={s.indicator}>
              <strong data-active={active}>{active ? "A acompanhar" : "Só resultado"}</strong>
              <span>{game.choice===null ? "Regra da liga" : "Escolha da redação"}</span>
            </div>
            {game.locked ? <span className={s.locked}>{game.locked}</span> :
              <div role="group" aria-label={"Cobertura de "+title} className={s.choices}>
                {modes.map(([choice,label])=><button type="button" key={label} aria-pressed={game.choice===choice}
                  disabled={!!pending} onClick={()=>choose(game,choice)}>{label}</button>)}
              </div>}
          </div>
          <div role="status" className={s.feedback}>
            {pending===game.id ? "A guardar…" : message && (message.error
              ? <span className={ui.warning}>{message.error} <a href="">Atualizar lista</a></span> : "Escolha guardada.")}
          </div>
        </li>;
      })}
    </ul>
  </>;
}
