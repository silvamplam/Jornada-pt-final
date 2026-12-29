import { sheet } from "./Actions";
import Form from "./Form";

export const dynamic="force-dynamic";
export const metadata={title:"Abordagens · Mesa da Redação", robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{j?:string;proposta?:string;v?:string}>}) {
  const params=await searchParams;
  const result=await sheet();
  if("error" in result) return <p role="alert">{result.error}</p>;
  const {day,brief}=result.data;
  if((params.j && params.j!==day.id) || (params.proposta && params.proposta!==brief?.id)
      || (params.v && params.v!==brief?.revision && !brief?.completed_at))
    return <p>Esta ligação é de outra versão. <a href="/admin/editorial/redacao-automatica/mesa/abordagens">Ver a proposta em vigor</a></p>;
  return <Form initial={result.data} director={result.director}/>;
}
