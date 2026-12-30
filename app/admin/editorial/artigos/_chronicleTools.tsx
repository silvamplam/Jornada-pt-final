"use client";

import { useEffect, useRef, useState } from "react";
import { chronicleBlocks, insertChronicleBlock, chronicleClip, validBodyPhoto, postMatchSection, clipFitsSection } from "@/lib/chronicle-content";
import { publicArticleParagraphs } from "@/lib/public-article-paragraphs";
import PublicEditorialImage from "@/components/public/PublicEditorialImage";

import PublicChronicleVideo from "@/components/public/PublicChronicleVideo";

type Panel = "heading" | "photo" | "video" | "preview";
export default function ChronicleTools({linked,leagueId}: {linked: boolean; leagueId?: string}) {
  const root = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<"report" | "cases" | "voices" | null>(null);
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const refresh = () => {
      const competition = form.elements.namedItem("competition_id");
      const label = form.elements.namedItem("label");
      const league = leagueId && competition instanceof HTMLSelectElement && competition.value === leagueId;
      const part = label instanceof HTMLInputElement ? postMatchSection(label.value) : null;
      setSection(!league ? null : linked ? "report" : part?.kind ?? null);
    };
    refresh();
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    return () => {
      form.removeEventListener("input", refresh);
      form.removeEventListener("change", refresh);
    };
  }, [linked,leagueId]);
  const [panel,setPanel] = useState<Panel | null>(null);
  const [notice,setNotice] = useState("");
  const [preview,setPreview] = useState<ReturnType<typeof chronicleBlocks>>([]);
  const field = (name:string) => root.current?.closest("form")?.elements.namedItem(name);
  const cover = () => {
    const input = field("image_url");
    return input instanceof HTMLInputElement ? input.value.trim() : "";
  };
  function show(next: Panel) {
    setNotice("");
    setPanel(panel === next ? null : next);
    const body = field("body");
    if (next === "preview" && body instanceof HTMLTextAreaElement) {
      setPreview(chronicleBlocks(publicArticleParagraphs(body.value), cover()));
    }
  }
  function add(kind: "heading" | "photo" | "video") {
    const body = field("body");
    const box = root.current;
    if (!(body instanceof HTMLTextAreaElement) || !box) return;
    let block: string;
    if (kind === "heading") {
      const title = box.querySelector<HTMLInputElement>("[data-heading]")?.value.trim();
      if (!title) return setNotice("Escreva o subtítulo.");
      block = "## " + title;
    } else if (kind === "photo") {
      const src = box.querySelector<HTMLInputElement>("[data-body-photo]")?.value.trim();
      const caption = box.querySelector<HTMLInputElement>("[data-caption]")?.value.trim();
      if (!src || !validBodyPhoto(src)) return setNotice("Escolha um original da biblioteca de imagens da Jornada.pt.");
      if (src === cover() || body.value.includes(src)) return setNotice("Esta fotografia já está na peça.");
      if (!caption) return setNotice("Indique a legenda e o crédito.");
      block = "![" + caption + "](" + src + ")";
    } else {
      const url = box.querySelector<HTMLInputElement>("[data-clip-url]")?.value.trim();
      const text = box.querySelector<HTMLInputElement>("[data-clip-title]")?.value.trim();
      const clip = url && chronicleClip(url);
      if (!clip) return setNotice("Use o endereço de um excerto do VSPORTS. O resumo fica na barra.");
      if (section && section !== "report" && !clipFitsSection(clip.src, section))
        return setNotice(section === "cases" ? "As declarações ficam nas reações." : "O lance fica na análise de arbitragem.");
      if (!text) return setNotice("Identifique a declaração ou o lance.");
      if (chronicleBlocks(publicArticleParagraphs(body.value)).some(b => b.kind === "clip" && b.id === clip.id)) {
        return setNotice("Este vídeo já está na peça.");
      }
      block = "@[" + text + "](" + clip.src + ")";
    }
    const result = insertChronicleBlock(body.value, body.selectionEnd, block);
    body.value = result.body;
    body.dispatchEvent(new Event("input", { bubbles:true }));
    body.focus();
    body.setSelectionRange(result.cursor, result.cursor);
    setPanel(null);
    setNotice(kind === "video" ? "Excerto inserido. Confira o jogo e o vídeo na pré-visualização." : "Inserido no corpo. Confira antes de guardar.");
  }
  if (!section) return <div hidden ref={root} />;
  return (
    <div className="article-admin-full chronicle-tools" ref={root}
      onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type !== "file") {
          event.preventDefault();
          if (panel === "heading" || panel === "photo" || panel === "video") add(panel);
        }
      }}>
      <div className="chronicle-actions">
        <button type="button" aria-expanded={panel==="heading"} onClick={()=>show("heading")}>Subtítulo</button>
        <button type="button" aria-expanded={panel==="photo"} onClick={()=>show("photo")}>Fotografia no texto</button>
        <button type="button" aria-expanded={panel==="video"} onClick={()=>show("video")}>Vídeo</button>
        <button type="button" aria-expanded={panel==="preview"} onClick={()=>show("preview")}>{panel==="preview" ? "Fechar pré-visualização" : "Pré-visualizar corpo"}</button>
      </div>
      <small>Coloque o cursor numa linha vazia ou no parágrafo após o qual quer inserir o elemento.</small>
      {panel==="heading" && <div className="article-admin-upload">
        <label>Texto do subtítulo<input data-heading maxLength={170} /></label>
        <button type="button" onClick={()=>add("heading")}>Inserir subtítulo</button>
      </div>}
      {panel==="photo" && <div className="article-admin-upload" data-article-image-upload data-inline-photo>
        <label>Original já carregado na Jornada.pt<input data-body-photo placeholder="Endereço da imagem original" /></label>
        <label>Ou escolha uma nova fotografia<input type="file" data-article-image-file accept="image/jpeg,image/png,image/webp,image/avif" /></label>
        <button type="button" data-article-image-upload-button>Carregar fotografia do texto</button>
        <small role="status" data-article-image-upload-status />
        <label>Legenda e crédito<input data-caption maxLength={450} /></label>
        <button type="button" onClick={()=>add("photo")}>Inserir fotografia</button>
      </div>}
      {panel==="video" && <div className="article-admin-upload">
        <small>{section === "cases" ? "Insira o lance junto da análise." : section === "voices"
          ? "Insira a declaração junto das palavras de quem falou." : "Escolha um excerto que esclareça o texto."}
          {" "}Confirme o jogo, o momento e o interveniente. O resumo fica na barra.</small>
        <label>Ligação do vídeo no VSPORTS<input data-clip-url inputMode="url" placeholder="Endereço do excerto ou do leitor" /></label>
        <label>O que se vê ou ouve<input data-clip-title maxLength={170} placeholder="Ex. O fora de jogo de Livolant aos 20 minutos" /></label>
        <button type="button" onClick={()=>add("video")}>Inserir vídeo</button>
      </div>}
      {panel==="preview" && <div className="chronicle-preview">
        {preview.map((b,i) => b.kind==="photo" ? <figure key={i}>
          <PublicEditorialImage src={b.src} alt="" imageSize="card" loading="lazy" />
          <figcaption>{b.text}</figcaption></figure>
          : b.kind==="heading" ? <h3 key={i}>{b.text}</h3>
          : b.kind==="clip" ? <PublicChronicleVideo key={i} title={b.text} embedUrl={b.src} />
          : <p key={i}>{b.text}</p>)}
      </div>}
      <small role="status">{notice}</small>
    </div>
  );
}
