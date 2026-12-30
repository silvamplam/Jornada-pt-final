import { redirect } from "next/navigation";
import { allowed } from "../direita/desk";
import { loadHeadlineDesk } from "./desk";
import Composer from "./Composer";
import s from "./headline.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compor a manchete · Mesa da Redação" };

const mesa = "/admin/editorial/redacao-automatica/mesa";

export default async function HeadlinePage() {
  if (!(await allowed())) redirect("/admin/login?next=" + mesa + "/manchete");
  const desk = await loadHeadlineDesk(true).catch(() => "Não foi possível ler a abertura. Volta a tentar dentro de instantes.");
  return <main className={s.page}>
    <div className={s.wrap}>
      <nav className={s.nav} aria-label="Redação">
        <a href={mesa}>← Mesa da Redação</a>
        <a href={mesa + "/mapa"}>Mapa da viva</a>
        {typeof desk !== "string" && <a href={desk.path} target="_blank" rel="noopener">Ver a viva ↗</a>}
      </nav>
      <header className={s.header}>
        <h1>Compor a manchete</h1>
        {typeof desk !== "string" && <span>{desk.label}</span>}
      </header>
      {typeof desk === "string" ? <p role="status">{desk}</p> :
        <Composer key={desk.stamp.matchdayId + desk.stamp.sourceId} desk={desk} />}
    </div>
  </main>;
}
