"use client";
import { useEffect, useRef, useState } from "react";
import { getMap } from "./Actions";
import MapDesk from "./MapDesk";

export default function After({day,receipt}:{day:string;receipt:string}){
  const [result,set]=useState<Awaited<ReturnType<typeof getMap>>|null>(null);
  const started=useRef(false);
  const anchor=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(started.current)return;
    started.current=true;
    anchor.current?.scrollIntoView({block:"start"});
    getMap().then(set).catch(()=>set({error:"Relê o mapa sem repetir a confirmação da edição."}));
  },[]);
  return <div ref={anchor}>
    {!result?<p>A montar o mapa da edição…</p>:"error" in result?<p>{result.error}</p>:
      result.data.receipt!==receipt||result.data.day.id!==day?<p>Já existe outra edição. Abre o mapa atual.</p>:
      <MapDesk initial={result.data}/>}
  </div>;
}
