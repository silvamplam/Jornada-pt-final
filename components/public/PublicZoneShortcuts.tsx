"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveSectionLink } from "@/lib/public-live-sections";
import PublicWordmark from "./PublicWordmark";
import styles from "./PublicZoneShortcuts.module.css";

export default function PublicZoneShortcuts({ links }: { links: readonly LiveSectionLink[] }) {
  const root = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState("");

  useEffect(() => {
    const rail = root.current;
    const page = rail?.closest("main");
    const season = rail?.parentElement?.querySelector<HTMLElement>(".public-season-nav-bar");
    if (!page || !rail || !season) return;

    const mobile = window.matchMedia("(max-width: 760px)");
    let pending = 0;
    let offset = 0;
    function highlight() {
      pending = 0;
      const requested = location.hash.slice(1);
      const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
      let active = "";
      let highest = -Infinity;
      // The public order can differ from the stable order of the links.
      for (const { id } of links) {
        const node = document.getElementById(id);
        if (!node) continue;
        const top = node.getBoundingClientRect().top;
        if (top <= offset + 20 && top > highest) {
          highest = top;
          active = id;
        }
        if (atEnd && requested === id && top >= offset && top < innerHeight) {
          active = id;
          break;
        }
      }
      const table = document.getElementById("classificacao");
      if (table && (table.getBoundingClientRect().top <= offset + 20 || (atEnd && requested === table.id))) {
        active = table.id;
      }
      setCurrent(active);
    }
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(highlight);
    };
    const measure = () => {
      offset = rail.offsetHeight + (mobile.matches ? 0 : season.offsetHeight);
      page.style.setProperty("--edition-link-offset", offset + "px");
      schedule();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    observer.observe(season);
    observer.observe(page);
    // The title row can meet the viewport edge at a fractional pixel.
    const header = rail.parentElement?.querySelector(".public-site-topbar");
    const visibility = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      rail.toggleAttribute("data-compact", entry.boundingClientRect.top < 0 && entry.intersectionRatio < .01);
    }, { threshold: .01 });
    if (header) visibility.observe(header);
    mobile.addEventListener("change", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);
    return () => {
      observer.disconnect();
      visibility.disconnect();
      mobile.removeEventListener("change", measure);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("hashchange", schedule);
      cancelAnimationFrame(pending);
      page.style.removeProperty("--edition-link-offset");
    };
  }, [links]);

  return (
    <nav ref={root} aria-label="Secções da jornada" className={styles.rail}>
      <a href="#" aria-current={current ? undefined : "location"} title="Voltar ao topo da jornada">Capa</a>
      {links.map(({ id, label }) => (
        <a key={id} href={"#" + id} aria-current={current === id ? "location" : undefined}>
          {label}
        </a>
      ))}
      <span className={styles.signature}><PublicWordmark /></span>
    </nav>
  );
}
