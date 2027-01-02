"use client";

import { OPENING_HIGHLIGHTS_TITLE } from "@/lib/public-opening-highlights";
import { useCallback, useEffect, useState } from "react";
import LiveSideCopy from "@/components/public/LiveSideCopy";
import PublicEditorialImage from "@/components/public/PublicEditorialImage";
import { FILETE_BOTTOM, PORTRAIT, HEIGHT_RANGE, SIDE_REFERENCE_SCALE, TOP_RANGE, sideCopy, type SideDraft } from "@/lib/live-side-composition";
import { publishRight } from "./actions";
import type { Desk } from "./desk";
import s from "./right.module.css";

type Form = {
  title: string; intro: string; phrases: string[]; count: number;
  top: number; height: number; rules: boolean; fit: boolean;
};

function fieldsFor(desk: Desk, draft?: SideDraft | null): Form {
  const d = draft ?? { ...PORTRAIT, title: null, intro: null, rules: true, fit: true, extras: [] };
  return {
    title: d.title ?? desk.story.title, intro: d.intro ?? desk.story.subtitle,
    rules: d.rules, fit: d.fit, top: d.top, height: d.height,
    count: d.extras.length,
    phrases: [0, 1].map(i => d.extras[i]?.text ?? ""),
  };
}

function value(form: Form, desk: Desk): SideDraft {
  return {
    title: form.title === desk.story.title ? null : form.title.trim() || null,
    intro: form.intro === desk.story.subtitle ? null : form.intro.trim(),
    top: form.top, height: form.height, fit: form.fit, rules: form.rules,
    extras: form.phrases.slice(0, form.count).map(text => ({ text: text.trim(), articleId: null })),
  };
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
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [compare, setCompare] = useState(false);
  const [size, setSize] = useState({ shown: 0, free: 0, lift: 0 });
  const measure = useCallback((shown: number, free: number, lift: number) => {
    setSize(old => old.shown === shown && old.free === free && old.lift === lift ? old : { shown, free, lift });
  }, []);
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
  async function save() {
    if (saving || !enabled) return;
    setMessage(""); setProblem("");
    if (draft.extras.some(row => !row.text)) {
      setProblem("Preenche as frases em falta ou escolhe um formato mais curto."); return;
    }
    setSaving(true);
    try {
      const result = await publishRight({
        matchdayId: desk.matchdayId, sourceId: story.sourceId, revision,
        title: story.title, subtitle: story.subtitle,
      }, reset ? null : draft);
      if ("error" in result) { setProblem(result.error); return; }
      const next = fieldsFor(desk, result.draft);
      setRevision(result.revision); setSaved(next); set(next);
      setCustom(!!result.draft);
      setMessage(result.draft ? "Composição publicada na viva." : "A viva voltou a usar o artigo original.");
    } catch {
      setProblem("Não foi possível confirmar a publicação. O teu texto ficou no editor.");
    } finally { setSaving(false); }
  }

  const preview = compare ? original : form;
  const current = value(preview, desk);
  const copy = sideCopy(current, story);
  const lost = copy.lines.length ? Math.max(0, copy.lines.length - size.shown) : 0;
  const spare = copy.lines.length ? size.free : null;
  return <div className={s.workspace}>
    <section className={s.controls}>
      <div className={s.kicker}>{desk.label} · Abertura viva</div>
      <h1>Compor a direita</h1>
      <a className={s.original} href={story.linkUrl} target="_blank" rel="noopener">{story.title} ↗</a>
      <p className={s.hint}>Usa apenas frases desta notícia. O artigo original fica intacto. Escolhe as outras notícias nos <a href="/admin/editorial/redacao-automatica/mesa/destaques">cinco destaques</a>.</p>
      <fieldset disabled={saving}>
        <div className={s.tools}>
          <label>Formato<select value={form.count} onChange={e => change({ count: +e.target.value })}>
            <option value="0">Só a entrada</option>
            <option value="1">Duas frases</option>
            <option value="2">Três frases</option>
          </select></label>
          {form.count > 0 && <>
            <label><input type="checkbox" checked={form.rules} onChange={e => change({ rules: e.target.checked })} /> Filetes</label>
            <label><input type="checkbox" checked={form.fit} onChange={e => change({ fit: e.target.checked })} /> Adaptar ao espaço</label>
          </>}
        </div>
        <label>Título da direita<textarea rows={2} maxLength={225} value={form.title} onChange={e => change({ title: e.target.value })} /></label>
        <label>Entrada ou primeira frase<textarea rows={3} maxLength={450} value={form.intro} onChange={e => change({ intro: e.target.value })} /></label>
        {form.phrases.slice(0, form.count).map((text, i) => <label key={i}>
          {i === 0 ? "Segunda frase" : "Terceira frase"}
          <textarea rows={2} maxLength={450} value={text} onChange={e => change({
            phrases: form.phrases.map((phrase, j) => i === j ? e.target.value : phrase),
          })} />
        </label>)}
        {form.count === 2 && <div><button type="button" onClick={() => change({
          phrases: [form.phrases[1], form.phrases[0]],
        })}>Trocar a segunda e a terceira frases</button></div>}
        <p className={s.hint}>A foto sobe apenas o necessário e mantém pelo menos {TOP_RANGE[0] - FILETE_BOTTOM} px abaixo do filete.
          {form.count > 0 && " Se ainda faltar espaço, «Adaptar ao espaço» retira primeiro a última frase."}</p>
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
        <div className={s.filete} aria-hidden="true" style={{ height: FILETE_BOTTOM / SIDE_REFERENCE_SCALE }}>{OPENING_HIGHLIGHTS_TITLE}</div>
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
        {lost > 0 && <div className={s.warning}>{lost === 1 ? "Uma frase de fora" : "Duas frases de fora"}</div>}
        {spare !== null && <strong className={spare < -1 ? s.warning : s.info}>
          {spare > 1 ? spare + " px livres" : spare < -1 ? -spare + " px abaixo dos destaques" : "Base alinhada com os destaques"}
        </strong>}
        <p>Referência do ensaio a 125%. Na página, a base acompanha os três destaques.</p>
      </div>
    </aside>
  </div>;
}
