"use client";

import { useEffect, useRef, useState } from "react";
import type { ArticleChronicle, ChronicleOption } from "@/lib/editorial-chronicle";

type Props = {
  articleId?: string;
  draft: boolean;
  current: ArticleChronicle | null;
  seasonId: string;
  matchdayId: string;
  days: { id: string; seasonId: string | null; name: string }[];
};

export default function ChroniclePicker({ articleId, draft, current, seasonId, matchdayId, days }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [season, setSeason] = useState(seasonId);
  const [day, setDay] = useState(matchdayId);
  const [gameDay, setGameDay] = useState(current?.game.matchday_id || matchdayId);
  const [selection, setSelection] = useState(current?.match_id ?? "");
  const [result, setResult] = useState<{ day: string; options: ChronicleOption[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // The rest of the form is plain HTML. Follow its already filtered context fields.
  useEffect(() => {
    const details = root.current?.closest("details");
    const form = root.current?.closest("form");
    if (!details || !form) return;
    const toggle = () => setOpen(details.open);
    const sync = () => {
      const field = (name: string) => {
        const input = form.elements.namedItem(name);
        return input instanceof HTMLSelectElement && !input.disabled ? input.value : "";
      };
      const nextDay = field("matchday_id");
      const nextSeason = field("season_id");
      setSeason(nextSeason);
      setDay(nextDay);
      setGameDay(current && nextSeason === seasonId ? current.game.matchday_id : nextDay);
      setSelection(current?.match_id ?? "");
    };
    const change = (event: Event) => {
      if (event.target instanceof HTMLSelectElement &&
        ["scope", "competition_id", "season_id", "matchday_id"].includes(event.target.name)) sync();
    };
    toggle();
    sync();
    form.addEventListener("change", change);
    details.addEventListener("toggle", toggle);
    return () => {
      form.removeEventListener("change", change);
      details.removeEventListener("toggle", toggle);
    };
  }, [current, seasonId]);

  // Only request the selected round, and only when the editor opens this section.
  const requested = open && day ? gameDay : "";
  useEffect(() => {
    if (!requested || result?.day === requested) return;
    const controller = new AbortController();
    setFailed(false);
    fetch(`/api/admin/editorial/artigos/jogos?matchday=${encodeURIComponent(requested)}`, {
      signal: controller.signal, cache: "no-store",
    }).then(async (response) => {
      const options = response.ok ? await response.json() : null;
      if (!Array.isArray(options)) throw new Error("matches-unavailable");
      if (!controller.signal.aborted) setResult({ day: requested, options });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [requested, result?.day, attempt]);

  const options = result?.day === gameDay && day ? result.options : null;
  const selected = options?.find((item) => item.id === selection);
  const replacing = selected?.articleId && selected.articleId !== articleId ? selected : null;
  const keepCurrent = current && selection === current.match_id;
  const targetDay = keepCurrent ? current.game.matchday_id : gameDay;

  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form || !replacing || !draft) return;
    const onlyPublish = (event: SubmitEvent) => {
      if (!(event.submitter instanceof HTMLButtonElement) || event.submitter.value !== "publish") {
        event.preventDefault();
        window.alert("Para guardar em revisão, escolhe um jogo livre ou «Sem jogo associado». A substituição só se aplica ao publicar.");
      }
    };
    form.addEventListener("submit", onlyPublish);
    return () => form.removeEventListener("submit", onlyPublish);
  }, [replacing, draft]);

  return (
    <div ref={root} className="article-admin-full">
      {day || current ? (
        <div className="article-chronicle">
          <label>
            <span>Jogo associado</span>
            <select
              aria-describedby="chronicle-help"
              value={selection}
              disabled={!options && !current}
              onChange={(event) => setSelection(event.target.value)}
            >
              <option value="">Sem jogo associado</option>
              {keepCurrent && !selected ? <option value={current.match_id}>Manter o jogo atual</option> : null}
              {options?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}{item.articleId && item.articleId !== articleId ? item.draft ? " · em revisão" : " · com crónica" : ""}
                </option>
              ))}
            </select>
          </label>
          {day ? (
            <label>
              <span>Jornada do jogo</span>
              <select value={gameDay} onChange={(event) => {
                setGameDay(event.target.value);
                setSelection(current?.match_id ?? "");
                setFailed(false);
              }}>
                {days.filter((option) => option.seasonId === season).map((option) => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          <small id="chronicle-help" className="article-admin-full" role="status">
            {!day || (keepCurrent && season !== seasonId)
              ? "Mantém a época original ou retira a ligação antes de alterar o âmbito."
              : !options && failed ? "Não foi possível carregar os jogos. "
              : !options ? "A carregar os jogos…"
              : !selection && current ? "Ao guardar, retiras a crónica do cartão. O artigo mantém a sua posição na página."
              : !options.length ? "Esta jornada não tem jogos."
              : keepCurrent && targetDay !== gameDay ? "O jogo atual será mantido até escolheres outro."
              : "Escolhe um jogo apenas para a crónica. Ao publicar, o cartão passa a abrir este artigo em todas as barras."}
            {failed && !options && day ? (
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button>
            ) : null}
          </small>
          {(selection || current) ? (
            <>
              <input type="hidden" name="chronicle_match_id" value={selection} />
              <input type="hidden" name="chronicle_previous_match_id" value={current?.match_id ?? ""} />
              <input type="hidden" name="chronicle_matchday_id" value={selection ? targetDay : ""} />
            </>
          ) : null}
          {replacing ? (
            <label className="article-admin-full article-chronicle-replace" key={replacing.id}>
              <input type="checkbox" required name="chronicle_replace_article_id" value={replacing.articleId!} />
              Substituir «{replacing.title}» no cartão {draft ? "ao publicar" : "ao guardar"}. O artigo anterior mantém-se.
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
