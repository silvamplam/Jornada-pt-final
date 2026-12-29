import { getMap } from "./Actions";
import MapDesk from "./MapDesk";

export const dynamic="force-dynamic";
export const metadata={title:"Mapa da viva · Jornada.pt",robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{j?:string;r?:string}>}){
  const params=await searchParams;
  const result=await getMap();
  if("error" in result)return <p role="alert">{result.error}</p>;
  const {day,receipt}=result.data;
  if((params.j&&params.j!==day.id)||(params.r&&params.r!==receipt))
    return <p>A edição já mudou. <a href="/admin/editorial/redacao-automatica/mesa/mapa">Abrir o mapa em vigor</a></p>;
  return <MapDesk initial={result.data}/>;
}
