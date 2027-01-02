"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LiveSectionLink } from "@/lib/public-live-sections";
import { coverBoard, fixtureInfo, coverSections, type RoundLink } from "@/lib/public-cover";
import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import PublicCoverSignal, { CoverAgenda } from "./PublicCoverSignal";
import { dayCaption } from "@/lib/public-cover-signal";
import styles from "./PublicCoverNavigation.module.css";

type Props = {
  links: readonly LiveSectionLink[];
  leagues: { slug:string; href:string; label:string }[];
  round: RoundLink;
  general: boolean;
  highlights: boolean;
  children?:ReactNode;
};

export default function PublicCoverNavigation({links,leagues,round,general,highlights,children}:Props) {
  const snapshot = useMatchStripSnapshot();
  const bar = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [section,setSection] = useState("");
  const [agendaOpen,setAgendaOpen] = useState(false);
  useEffect(()=>{
    const rail=bar.current;
    const main=rail?.closest("main");
    const parent=rail?.closest(".public-top-stack");
    if (!rail || !main || !parent) return;
    const active=tabs.current?.querySelector<HTMLAnchorElement>('[aria-current]');
    if (active && tabs.current) {
      const strip=tabs.current;
      if (active.offsetLeft+active.offsetWidth>strip.clientWidth)
        strip.scrollLeft=active.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
    }
    const header=parent.querySelector("header");
    const anchors=links.filter(link=>general && coverSections.includes(link.label)).map(l=>document.getElementById(l.id)).filter((el):el is HTMLElement=>!!el);
    let offset=0, frame=0;
    const update=()=>{
      frame=0;
      const atEnd=innerHeight+scrollY>=document.documentElement.scrollHeight-1;
      let id="", y=-Infinity;
      for (const anchor of anchors) {
        const pos=anchor.getBoundingClientRect();
        if (pos.top<=offset+18 && pos.top>y && pos.bottom>offset) {id=anchor.id; y=pos.top;}
        if (atEnd && location.hash==="#"+anchor.id && pos.top>=offset && pos.top<innerHeight) {id=anchor.id;break;}
      }
      setSection(id);
    };
    const scroll=()=>{ if(!frame) frame=requestAnimationFrame(update); };
    const observer=new ResizeObserver(()=>{
      offset=parent.getBoundingClientRect().height-(header?.getBoundingClientRect().height??0);
      main.style.setProperty("--edition-link-offset",Math.ceil(offset)+"px");
      scroll();
    });
    observer.observe(parent);
    if(header)observer.observe(header);
    window.addEventListener("scroll",scroll,{passive:true});
    window.addEventListener("hashchange",scroll);
    return ()=>{
      cancelAnimationFrame(frame);observer.disconnect();
      window.removeEventListener("scroll",scroll);window.removeEventListener("hashchange",scroll);
      main.style.removeProperty("--edition-link-offset");
    };
  },[links,general]);
  if(!snapshot)return null;
  const {fixtures,live,cards,today,day,before,after}=coverBoard(snapshot.calendar,round,snapshot.nowMs);
  const playing=new Set(live.flatMap(game=>game.leagues ?? [game.slug]));
  const sections=general ? coverSections.flatMap(label=>links.filter(link=>link.label===label)) : [];
  const count=live.length;
  const nav=<nav ref={bar} className={styles.nav} aria-label="Jornal e competições">
    <a className={styles.home} data-live={count>0||undefined} href={general?"#":"/"}
      aria-current={general && !section ? "page":undefined} aria-label={count ? "Direto, "+count+(count===1?" jogo":" jogos"):undefined}>
      {count?<span>Direto<b>{count}</b></span>:<span>Hoje</span>}
    </a>
    <div className={styles.leagues} ref={tabs}>
      {leagues.map(({slug,label,href})=>
        <a key={slug} href={href} aria-current={!general&&slug===round.slug?"page":undefined}
          aria-label={playing.has(slug)?label+" em direto":undefined}>
          {label}{playing.has(slug)&&<i aria-hidden="true"/>}
        </a>)}
    </div>
    {sections.length>0&&<div className={styles.sections}>
      {sections.map(link=><a key={link.id} href={"#"+link.id}
        aria-current={section===link.id?"location":undefined}>{link.label}</a>)}
    </div>}
  </nav>;
  if(!general)return <div className={styles.frame}>{nav}</div>;
  const caption = dayCaption(day,today);
  const title = day === today ? "Jogos de hoje" : caption === "Amanhã" ? "Jogos de amanhã" : "Jogos de "+caption;
  return <div className={styles.frame}>
    <PublicCoverSignal matches={fixtures} nowMs={snapshot.nowMs} highlights={highlights}>{children}</PublicCoverSignal>
    {nav}
    {cards.length>0 && <div className={styles.groups} role="group" aria-label={title}>
      {before>0 && <span>Terminados <b>{before}</b></span>}
      {count>0 && <span className={styles.now}>Em direto <b>{count}</b></span>}
      {after>0 && <span>{day === today ? "A seguir" : <time dateTime={day}>{caption}</time>} <b>{after}</b></span>}
      <button type="button" className={styles.all} aria-haspopup="dialog"
        aria-label={"Todos os jogos · "+title} onClick={()=>setAgendaOpen(true)}>
        Todos <span>os jogos</span> <b>{cards.length}</b>
        <svg aria-hidden="true" viewBox="0 0 12 8" width="12" height="8"><path d="M1 1.5 6 6.5 11 1.5"/></svg>
      </button>
    </div>}
    {agendaOpen && <CoverAgenda games={cards.map(m=>fixtureInfo(m,round))} shown={[]} initial="all"
      title={title} nowMs={snapshot.nowMs} onClose={()=>setAgendaOpen(false)} />}
  </div>;
}
