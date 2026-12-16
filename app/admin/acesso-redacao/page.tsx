import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import NewsroomAccess from "@/components/admin/NewsroomAccess";
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from "@/lib/admin-session";
import { ACCESS_DAYS, currentGrant, enabled, grantEnd, isNewsroom } from "@/lib/newsroom-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acesso da redação", robots: { index: false, follow: false } };
const messages: Record<string, string> = {
  invalido: "O código está incorreto ou expirou.",
  erro: "Não foi possível concluir o pedido. Verifica o estado do acesso antes de repetir.",
  autorizado: "Navegador autorizado. Já podes confirmar a ligação no navegador da Redação.",
  revogado: "Acesso revogado.",
};

export default async function AccessControl({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const session = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (isNewsroom(session) || !await verifyAdminSession(session)) notFound();
  const { estado } = await searchParams;
  const grant = enabled() ? await currentGrant().catch(() => undefined) : undefined;
  const expiry = grant && new Date(grantEnd(grant));
  return <NewsroomAccess title="Acesso da redação">
    {estado && Object.hasOwn(messages, estado) && <p role="status">{messages[estado]}</p>}
    {grant === undefined ? <p role="alert">Não foi possível consultar o estado do acesso.</p> :
      <form method="post" action="/api/admin/acesso-redacao">
        {grant && expiry ? <>
          <p><strong>{expiry.getTime() > Date.now() ? "Ativo até " : "Expirou em "}
            {expiry.toLocaleString("pt-PT", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Lisbon" })}</strong> (Lisboa)</p>
          <p>O navegador terminado em <strong>{grant.device_id.slice(-6)}</strong> tem autorização para todo o backoffice. Podes desligá-lo sem alterar a tua palavra-passe.</p>
          <input type="hidden" name="device" value={grant.device_id} />
          <button name="action" value="revoke">{expiry.getTime() > Date.now() ? "Revogar acesso" : "Fechar autorização expirada"}</button>
        </> : <>
          <p>Nenhum navegador autorizado.</p>
          <details>
            <summary>Autorizar um navegador</summary>
            <p>Abre <strong>www.jornada.pt/redacao/ligar</strong> no navegador da Redação. Autoriza apenas um pedido que tenhas iniciado. O acesso inclui todo o backoffice por {ACCESS_DAYS} dias.</p>
            <label>Código desse navegador<input name="code" autoComplete="off" maxLength={76} required /></label>
            <button name="action" value="approve">Autorizar acesso completo</button>
          </details>
        </>}
      </form>}
    <a href="/admin">Voltar ao backoffice</a>
  </NewsroomAccess>;
}
