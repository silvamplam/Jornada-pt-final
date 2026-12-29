import { redirect } from "next/navigation";
import { allowed } from "../direita/desk";
import { loadHighlights } from "./desk";
import Editor from "./Editor";
import s from "../direita/right.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cinco destaques · Mesa da Redação" };

export default async function HighlightsPage() {
  if (!(await allowed())) redirect("/admin/login?next=/admin/editorial/redacao-automatica/mesa/destaques");
  const desk = await loadHighlights().catch(() => "Não foi possível ler a abertura. Volta a tentar dentro de instantes.");
  return <main className={s.page}>
    <header className={s.top}>
      <a href="/admin/editorial/redacao-automatica/mesa">← Mesa da Redação</a>
      <nav>
        <a href="/admin/editorial/jornada" target="_blank" rel="noopener">Organizar abertura ↗</a>
        {typeof desk !== "string" && <a href={desk.path} target="_blank" rel="noopener">Ver a viva ↗</a>}
      </nav>
    </header>
    {typeof desk === "string" ? <section className={s.notice}>
      <h1>Cinco destaques</h1><p role="status">{desk}</p>
      <a href="/admin/editorial/jornada">Abrir Mesa viva</a>
    </section> : <Editor key={desk.matchdayId} desk={desk} />}
  </main>;
}
