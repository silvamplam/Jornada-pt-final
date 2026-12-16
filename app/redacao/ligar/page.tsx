import { cookies } from "next/headers";
import NewsroomAccess from "@/components/admin/NewsroomAccess";
import { enabled, PAIR_COOKIE, pairingCode } from "@/lib/newsroom-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ligar a Redação", robots: { index: false, follow: false } };

export default async function LinkBrowser({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { estado } = await searchParams;
  const code = await pairingCode((await cookies()).get(PAIR_COOKIE)?.value);
  return <NewsroomAccess title="Ligar a Redação">
    {!enabled() ? <p>Ligação indisponível neste ambiente.</p> :
      <form method="post" action="/api/redacao/ligar">
        {estado === "erro" && <p role="alert">Serviço indisponível. Tenta novamente.</p>}
        {code ? <>
          <p>O titular pode autorizar este navegador em <strong>Backoffice › Acesso da redação</strong>. O código é válido por dez minutos.</p>
          <code>{code}</code>
          {estado === "pendente" && <p role="status">A autorização ainda não foi confirmada.</p>}
          <button name="action" value="activate">Confirmar ligação</button>
        </> : <>
          <p>Só o titular da Jornada.pt pode autorizar um navegador para a Redação.</p>
          <button name="action" value="start">Identificar este navegador</button>
        </>}
      </form>}
  </NewsroomAccess>;
}
