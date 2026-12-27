import { readEdition } from "@/lib/redacao-automatica/mesa-edicao.server";
import Desk from "./Desk";
import styles from "./edition.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Atualizar edição · Mesa da Redação" };

export default async function EditionPage() {
  const data = await readEdition().catch((e: unknown) =>
    e instanceof Error && e.message.includes("edition-ambiguous")
      ? "É necessária uma única jornada viva."
      : "Não foi possível ler a edição. O ponto da última revisão mantém-se.");
  if (typeof data === "string") return <main className={styles.page}>
    <a href="/admin/editorial/redacao-automatica/mesa">Mesa da Redação</a>
    <h1>Atualizar edição</h1><p role="alert">{data}</p>
  </main>;
  return <Desk initial={data}/>;
}
