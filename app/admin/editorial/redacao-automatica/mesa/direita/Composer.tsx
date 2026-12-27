"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import LiveSideCopy from "@/components/public/LiveSideCopy";
import PublicEditorialImage from "@/components/public/PublicEditorialImage";
import { PORTRAIT, HEIGHT_RANGE, SIDE_REFERENCE_SCALE, TOP_RANGE, type SideDraft, type SideCopy } from "@/lib/live-side-composition";
import { findRelated, publishRight, type Choice } from "./actions";
import type { Desk } from "./desk";
import s from "./right.module.css";

type Kind = "off" | "phrase" | "news";
type Field = { kind: Kind; text: string; id: string | null; phrase: string };
type Form = {
  title: string; intro: string; fields: Field[];
  top: number; height: number; rules: boolean; fit: boolean;
};

function fieldsFor(desk: Desk, draft?: SideDraft | null): Form {
  const d = draft ?? { ...PORTRAIT, title: null, intro: null, rules: true, fit: true, extras: [] };
  return {
    title: d.title ?? desk.story.title, intro: d.intro ?? desk.story.subtitle,
    rules: d.rules, fit: d.fit, top: d.top, height: d.height,
    fields: [0, 1].map((i): Field => {
      const row = d.extras[i];
      return {
        kind: !row ? "off" : row.articleId ? "news" : "phrase",
        text: row?.articleId ? row.text : "", id: row?.articleId ?? null, phrase: row && !row.articleId ? row.text : "",
      };
    }),
  };
}

function value(form: Form, desk: Desk): SideDraft {
  return {
    title: form.title === desk.story.title ? null : form.title.trim() || null,
    intro: form.intro === desk.story.subtitle ? null : form.intro.trim(),
    top: form.top, height: form.height, fit: form.fit, rules: form.rules,
    extras: form.fields.filter(f => f.kind !== "off").map(f => ({
      text: (f.kind === "news" ? f.text : f.phrase).trim(),
      articleId: f.kind === "news" ? f.id : null,
    })),
  };
}

function preset(fields: Field[]) {
  const key = fields.map(f => f.kind).join("/");
  switch (key) {
    case "off/off": return "one";
    case "phrase/off": return "two";
    case "phrase/phrase": return "three";
    case "news/off": case "news/news": return "news";
    case "news/phrase": case "off/phrase": case "off/news": return "other";
    default: return "mixed";
  }
}

function Slider({ name, range, n, onChange }: { name: string; range: readonly [number, number]; n: number; onChange(n: number): void }) {
  return <label className={s.slider}>{name} <output>{n} px</output>
    <input type="range" min={range[0]} max={range[1]} value={n} onChange={e => onChange(+e.target.value)} />
  </label>;
}

export default function Composer({ desk }: { desk: Desk }) {
  const { story } = desk;
  const original = fieldsFor(desk);
  const [form, set] = useState(() => fieldsFor(desk, desk.draft));
  const [saved, setSaved] = useState(form);
  const [custom, setCustom] = useState(desk.custom);
  const [revision, setRevision] = useState(desk.revision);
  const [links, setLinks] = useState(desk.links);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [compare, setCompare] = useState(false);
  const [size, setSize] = useState({ shown: 0, free: 0, lift: 0 });
  const measure = useCallback((shown: number, free: number, lift: number) => {
    setSize(old => old.shown === shown && old.free === free && old.lift === lift ? old : { shown, free, lift });
  }, []);
  const modal = useRef<HTMLDialogElement>(null);
  const [slot, setSlot] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Choice[]>([]);
  const [searchNote, setSearchNote] = useState("");
  const [searching, setSearching] = useState(false);
  const draft = value(form, desk);
  const clean = JSON.stringify(draft) === JSON.stringify(value(original, desk));
  const dirty = JSON.stringify(draft) !== JSON.stringify(value(saved, desk));
  const reset = clean && custom;
  const enabled = dirty || reset;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(patch: Partial<Form>) {
    set({ ...form, ...patch });
    setMessage(""); setProblem("");
  }
  function update(i: number, patch: Partial<Field>) {
    change({ fields: form.fields.map((field, j) => i === j ? { ...field, ...patch } : field) });
  }
  function configure(mode: string) {
    const kinds: Kind[] = mode === "one" ? ["off", "off"] : mode === "two" ? ["phrase", "off"]
      : mode === "three" ? ["phrase", "phrase"] : mode === "mixed" ? ["phrase", "news"] : ["news", "news"];
    change({ fields: form.fields.map((field, i) => ({ ...field, kind: kinds[i] })) });
  }
  function choose(i: number) {
    setSlot(i);
    modal.current?.showModal();
    modal.current?.querySelector("input")?.focus();
  }
  async function search() {
    setSearching(true); setResults([]); setSearchNote("");
    try {
      const choices = await findRelated(query);
      if (typeof choices === "string") setSearchNote(choices);
      else if (!choices.length) setSearchNote("Sem resultados para esta pesquisa.");
      else setResults(choices);
    } catch { setSearchNote("A pesquisa falhou. Tenta novamente."); }
    finally { setSearching(false); }
  }
  async function save() {
    if (saving || !enabled) return;
    setMessage(""); setProblem("");
    if (form.fields.some(f => f.kind === "news" && !f.id)) {
      setProblem("Escolhe a notícia em falta ou seleciona «Sem complemento»."); return;
    }
    if (draft.extras.some(row => !row.text)) {
      setProblem("Preenche os complementos ativos ou seleciona «Sem complemento»."); return;
    }
    setSaving(true);
    try {
      const result = await publishRight({
        matchdayId: desk.matchdayId, sourceId: story.sourceId, revision,
        title: story.title, subtitle: story.subtitle,
      }, reset ? null : draft);
      if ("error" in result) { setProblem(result.error); return; }
      const next = fieldsFor(desk, result.draft);
      setRevision(result.revision); setLinks(result.links); setSaved(next); set(next);
      setCustom(!!result.draft);
      setMessage(result.draft ? "Composição publicada na viva." : "A viva voltou a usar o artigo original.");
    } catch {
      setProblem("Não foi possível confirmar a publicação. O teu texto ficou no editor.");
    } finally { setSaving(false); }
  }

  const preview = compare ? original : form;
  const current = value(preview, desk);
  const lead = current.intro ?? story.subtitle;
  const copy: SideCopy = {
    rules: current.rules, fit: current.fit, top: current.top, height: current.height,
    lines: [
      ...(lead ? [{ text: lead, href: null }] : []),
      ...current.extras.filter(row => row.text).map(row => ({
        text: row.text, href: row.articleId ? links[row.articleId] ?? null : null,
      })),
    ],
  };
  const lost = copy.lines.length ? Math.max(0, copy.lines.length - size.shown) : 0;
  const spare = copy.lines.length ? size.free : null;
  return <div className={s.workspace}>
    <section className={s.controls}>
      <div className={s.kicker}>{desk.label} · Abertura viva</div>
      <h1>Compor a direita</h1>
      <a className={s.original} href={story.linkUrl} target="_blank" rel="noopener">{story.title} ↗</a>
      <p className={s.hint}>A edição vale só para esta peça na abertura. O artigo mantém o título e a entrada originais.</p>
      <fieldset disabled={saving}>
        <div className={s.tools}>
          <label>Formato<select value={preset(form.fields)} onChange={e => configure(e.target.value)}>
            <option value="one">Só a entrada</option><option value="two">Duas frases</option>
            <option value="three">Três frases</option><option value="news">Notícias do tema</option>
            <option value="mixed">Frase e notícia</option>
            {preset(form.fields) === "other" && <option value="other" disabled>Personalizado</option>}
          </select></label>
          <label><input type="checkbox" checked={form.rules} onChange={e => change({ rules: e.target.checked })} /> Filetes</label>
          <label><input type="checkbox" checked={form.fit} onChange={e => change({ fit: e.target.checked })} /> Adaptar ao espaço</label>
        </div>
        <label>Título da direita<textarea rows={2} maxLength={225} value={form.title} onChange={e => change({ title: e.target.value })} /></label>
        <label>Entrada ou primeira frase<textarea rows={3} maxLength={450} value={form.intro} onChange={e => change({ intro: e.target.value })} /></label>
        {form.fields.map((field, i) => <div key={i} className={s.extra}>
          <div className={s.row}>
            <label>{i === 0 ? "2.º elemento" : "3.º elemento"}
              <select value={field.kind} onChange={e => update(i, { kind: e.target.value as Kind })}>
                <option value="off">Sem complemento</option><option value="phrase">Frase da peça</option><option value="news">Notícia do tema</option>
              </select>
            </label>
            {field.kind === "news" && <button type="button" onClick={() => choose(i)}>{field.id ? "Trocar notícia" : "Procurar notícia"}</button>}
            {field.kind === "news" && field.id && links[field.id] && <a href={links[field.id]} target="_blank" rel="noopener">Abrir ↗</a>}
            {i === 0 && form.fields[1].kind !== "off" && <button type="button" onClick={() => change({ fields: [form.fields[1], form.fields[0]] })}>Trocar ordem</button>}
          </div>
          {field.kind === "phrase" && <textarea aria-label={"Frase " + (i + 2)} rows={2} maxLength={450} placeholder="Uma frase completa da peça" value={field.phrase} onChange={e => update(i, { phrase: e.target.value })} />}
          {field.kind === "news" && field.id && <textarea aria-label={"Chamada " + (i + 2)} rows={2} maxLength={450} value={field.text} onChange={e => update(i, { text: e.target.value })} />}
        </div>)}
        <p className={s.hint}>A foto sobe apenas o necessário e mantém pelo menos {TOP_RANGE[0]} px de distância do topo da manchete. Se ainda faltar espaço, «Adaptar ao espaço» retira os complementos a partir do último.</p>
        <div className={s.sliders}>
          <Slider name="Topo inicial da foto" n={form.top} range={TOP_RANGE} onChange={top => change({ top })} />
          <Slider name="Altura da foto" n={form.height} range={HEIGHT_RANGE} onChange={height => change({ height })} />
        </div>
        <div className={s.buttons}>
          <button type="button" onClick={() => change(saved)}>Desfazer alterações</button>
          <button type="button" onClick={() => change(original)}>Usar original</button>
          <button type="button" className={s.primary} disabled={!enabled} onClick={save}>
            {saving ? "A publicar…" : reset ? "Repor na viva" : "Publicar na viva"}
          </button>
        </div>
        <p role="status" className={problem ? s.warning : s.info}>{problem || message || (enabled ? "Alterações por publicar" : custom ? "Composição em uso na viva" : "A viva usa o artigo original")}</p>
      </fieldset>
    </section>

    <aside className={s.preview}>
      <div className={s.row}>
        <strong>Pré-visualização</strong>
        <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? "Voltar à edição" : "Ver original"}</button>
      </div>
      <div className={s.paper} data-side-preview="">
        <div data-preview-base="" className={s.base} />
        <div style={{ paddingTop: `calc(${preview.top / SIDE_REFERENCE_SCALE}px - var(--side-lift, 0px))` }}>
          <div className={s.photo} data-preview-photo="" style={{ height: preview.height / SIDE_REFERENCE_SCALE }}>
            <PublicEditorialImage src={story.imageUrl} alt="" imageSize="card" />
          </div>
          <LiveSideCopy className={s.copy} copy={copy} onMeasure={measure}>
            <strong>{current.title ?? story.title}</strong>
            {story.author && <small>{story.author}</small>}
          </LiveSideCopy>
        </div>
      </div>
      <div className={s.summary}>
        {size.lift > 0 && <div>A foto subiu {size.lift} px e começa {preview.top - size.lift} px abaixo da manchete.</div>}
        {lost > 0 && <div className={s.warning}>{lost === 1 ? "Um complemento de fora" : "Dois complementos de fora"}</div>}
        {spare !== null && <strong className={spare < -1 ? s.warning : s.info}>
          {spare > 1 ? spare + " px livres" : spare < -1 ? -spare + " px abaixo dos destaques" : "Base alinhada com os destaques"}
        </strong>}
        <p>Referência do ensaio a 125%. Na página, a base acompanha os três destaques.</p>
      </div>
    </aside>

    <dialog ref={modal} className={s.dialog} aria-labelledby="archive-title">
      <div className={s.row}><h2 id="archive-title">Notícias publicadas</h2><button type="button" onClick={() => modal.current?.close()}>Fechar</button></div>
      <form onSubmit={e => { e.preventDefault(); void search(); }}>
        <input aria-label="Pesquisar por título" placeholder="Palavras do título" maxLength={100} type="search" value={query} onChange={e => setQuery(e.target.value)} />
        <button type="submit" className={s.primary} disabled={searching}>{searching ? "A procurar…" : "Pesquisar"}</button>
      </form>
      <p role="status">{searchNote}</p>
      {results.map(item => {
        const used = item.id === story.sourceId || form.fields.some((f, j) => j !== slot && f.kind === "news" && f.id === item.id);
        return <button type="button" className={s.result} key={item.id} disabled={used} onClick={() => {
          setLinks(old => ({ ...old, [item.id]: item.href }));
          update(slot, { kind: "news", text: item.title, id: item.id });
          modal.current?.close();
        }}>
          <small>{item.date && new Date(item.date).toLocaleDateString("pt-PT")}{used && " · Já nesta peça"}</small>
          {item.title}
        </button>;
      })}
    </dialog>
  </div>;
}
