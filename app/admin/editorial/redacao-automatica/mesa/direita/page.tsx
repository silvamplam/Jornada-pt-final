import { redirect } from "next/navigation";
import { allowed, loadRightDesk } from "./desk";
import Composer from "./Composer";
import s from "./right.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compor a direita · Mesa da Redação" };

export default async function RightPage() {
  if (!(await allowed())) redirect("/admin/login?next=/admin/editorial/redacao-automatica/mesa/direita");
  const desk = await loadRightDesk().catch(() => "Não foi possível ler a abertura. Volta a tentar dentro de instantes.");
  return <main className={s.page}>
    <header className={s.top}>
      <a href="/admin/editorial/redacao-automatica/mesa">← Mesa da Redação</a>
      <nav>
        <a href="/admin/editorial/jornada" target="_blank" rel="noopener">Organizar abertura ↗</a>
        {typeof desk !== "string" && <a href={desk.path} target="_blank" rel="noopener">Ver a viva ↗</a>}
      </nav>
    </header>
    {typeof desk === "string" ? <section className={s.notice}>
      <h1>Compor a direita</h1><p role="status">{desk}</p>
      <a href="/admin/editorial/jornada">Abrir Mesa viva</a>
    </section> : <Composer key={desk.matchdayId + desk.story.sourceId} desk={desk} />}
  </main>;
}
