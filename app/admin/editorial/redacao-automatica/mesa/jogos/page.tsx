import { after } from "next/server";
import { syncCoverageTv } from "@/lib/coverage-tv.server";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { allowed } from "../direita/desk";
import ui from "../direita/right.module.css";
import s from "./editor.module.css";
import { dayMatches, deskDate, gameCard, saveChoice, type Pick, type SaveResult } from "./desk";
import Editor from "./Editor";

export const dynamic = "force-dynamic";
export const metadata = { title:"Jogos a acompanhar · Mesa da Redação" };

const mesa = "/admin/editorial/redacao-automatica/mesa";
type Props = { searchParams: Promise<{ dia?: string | string[] }> };

export default async function CoveragePage({searchParams}:Props) {
  if (!(await allowed())) redirect("/admin/login?next="+mesa+"/jogos");
  const now = Date.now();
  const {day, today, tomorrow} = deskDate((await searchParams).dia, now);
  const rows = await dayMatches(day).catch(() => null);

  async function save(id:string, previous:Pick, next:Pick):Promise<SaveResult> {
    "use server";
    if (!(await allowed())) return {error:"A sessão expirou. Volta a entrar na Mesa."};
    if (!rows) return {error:"Volta a abrir a lista de jogos."};
    try {
      const result = await saveChoice(rows, id, previous, next);
      if ("saved" in result) {
        revalidateTag("match-coverage");
        if (result.saved !== false) after(async () => { await syncCoverageTv(72, id); });
      }
      return result;
    } catch {
      return {error:"Não foi possível confirmar a escolha. Atualiza a lista antes de tentar novamente."};
    }
  }

  return <main className={ui.page}>
    <header className={ui.top}>
      <a href={mesa}>← Mesa da Redação</a>
      <a href="/" target="_blank" rel="noopener">Ver a viva ↗</a>
    </header>
    <section className={ui.notice}>
      <div className={ui.kicker}>Planeamento da cobertura</div>
      <h1>Jogos a acompanhar</h1>
      <p className={s.intro}>A seleção automática fica definida no início de cada jornada. As escolhas da redação
        têm prioridade e valem apenas para o jogo escolhido, mesmo que mude de data.</p>
      <details className={s.rules}>
        <summary>Critérios das sete ligas</summary>
        <dl>
          <dt>1ª Liga</dt><dd>Todos os jogos.</dd>
          <dt>2ª Liga</dt><dd>Benfica B, Porto B, Sporting B e os três primeiros sem contar as equipas B.</dd>
          <dt>Premier League</dt><dd>Arsenal, Manchester City, Chelsea, Manchester United e os dois primeiros.</dd>
          <dt>La Liga</dt><dd>Barcelona, Real Madrid, Atlético de Madrid e os quatro primeiros.</dd>
          <dt>Serie A</dt><dd>Juventus, Inter, Milan, Fiorentina, Roma e os três primeiros.</dd>
          <dt>Bundesliga</dt><dd>Bayern, Dortmund e os dois primeiros.</dd>
          <dt>Ligue 1</dt><dd>PSG e o clube mais bem classificado entre os restantes.</dd>
        </dl>
        <p>Se um clube fixo já ocupa um dos lugares previstos, não se acrescenta outro.
          Cada encontro conta uma única vez.</p>
      </details>
      <p className={ui.hint}>A barra da «Hoje» reúne os jogos escolhidos para o dia de Lisboa e mantém os diretos que atravessam a meia-noite.
        Se não houver jogos, mostra a próxima data com cobertura.
        Nas 72 horas antes do jogo, a barra procura o canal português e mostra-o assim que estiver confirmado.</p>
      <div className={s.dates}>
        <nav aria-label="Dias da cobertura">
          <a href={"?dia="+today} aria-current={day===today ? "date":undefined}>Hoje</a>
          <a href={"?dia="+tomorrow} aria-current={day===tomorrow ? "date":undefined}>Amanhã</a>
        </nav>
        <form method="get" action={mesa+"/jogos"}>
          <label>Data <input key={day} type="date" name="dia" defaultValue={day} required /></label>
          <button type="submit">Ver jogos</button>
        </form>
      </div>
      {rows ? <Editor key={day} games={rows.map(row=>gameCard(row,now))} save={save} />
        : <p role="alert" className={ui.warning}>Não foi possível carregar os jogos. <a href={"?dia="+day}>Voltar a tentar</a></p>}
      <p className={s.footer}>
        Os jogos selecionados nas sete ligas têm acompanhamento automático em direto. O pré-jogo e as crónicas automáticas continuam reservados à 1ª Liga.
        “Só resultado” mantém o jogo no calendário da competição.</p>
    </section>
  </main>;
}
