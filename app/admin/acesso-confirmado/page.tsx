import NewsroomAccess from "@/components/admin/NewsroomAccess";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acesso confirmado", robots: { index: false, follow: false } };

export default function AccessConfirmed() {
  return <NewsroomAccess title="Acesso confirmado">
    <p>Este navegador tem acesso ao backoffice da Jornada.pt.</p>
    <a href="/admin/editorial/artigos">Artigos e fotografias</a>
    <a href="/admin/editorial/redacao-automatica/mesa">Mesa</a>
    <a href="/admin">Abrir backoffice</a>
  </NewsroomAccess>;
}
