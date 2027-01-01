import { AsyncLocalStorage } from "node:async_hooks";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import type { ReactElement } from "react";
import { currentPublicReader, registerPublicReader, type PublicReadContext } from "@/lib/public-read-context";
import { forgetEdition, publicPath, publicWarning, savedEdition, type PublicEdition } from "@/lib/public-edition.server";
import PublicWordmark from "./PublicWordmark";
import RetryEdition from "./RetryEdition";
import styles from "./PublicContinuity.module.css";

const reads = new AsyncLocalStorage<PublicReadContext>();
registerPublicReader(() => reads.getStore());

// An optional timetable has its own short deadline. Its failure must not
// invalidate a fully readable edition or suppress saving the outage copy.
export function readSupplement<T>(work: () => Promise<T>) {
  return reads.exit(work);
}

export async function publicMissing(path: string): Promise<never> {
  const reader = currentPublicReader();
  if (reader?.unavailable || reader?.denied) throw new Error("public-read-failed");
  if (await savedEdition(path)) await forgetEdition(path);
  notFound();
}

export class PublicReadFailure extends Error {}
const pauses = new Map<string, number>();
const pauseKey = (path: string) => process.env.NEXT_PUBLIC_SUPABASE_URL + "|" + path;

// Each request owns its deadline. Never place the administrative routes,
// automation writes, or the newsroom in this scope.
export async function withPublicContinuity(path: string, render: () => Promise<ReactElement>) {
  const key = pauseKey(path);
  if ((pauses.get(key) ?? 0) > Date.now()) return renderSavedEdition(path);
  const abort = new AbortController();
  const context = { signal: abort.signal, unavailable: false, denied: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([reads.run(context, render), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { abort.abort(); reject(new PublicReadFailure()); }, 5_000);
    })]);
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof PublicReadFailure) && !context.unavailable && !context.denied) throw error;
    abort.abort();
    publicWarning(context.denied ? "access" : "origin");
    if (!context.denied && publicPath(path)) {
      if (pauses.size >= 128) pauses.delete(pauses.keys().next().value!);
      pauses.set(key, Date.now() + 15_000);
    }
  } finally { clearTimeout(timer); }

  return renderSavedEdition(path, context.denied);
}

async function renderSavedEdition(path: string, denied = false) {
  const edition = denied ? null : await savedEdition(path);
  if (!edition) redirect("/indisponivel?voltar=" + encodeURIComponent(publicPath(path) ? path : "/"));
  return <ContinuityPage edition={edition} />;
}

export function ContinuityPage({ edition }: { edition: PublicEdition }) {
  const [lead, ...rest] = edition.stories;
  const time = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "numeric",
    month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(edition.at));
  return <main className={styles.page} data-public-edition="saved">
    <meta name="robots" content="noindex" />
    <header><PublicWordmark /></header>
    <div role="status" className={styles.status}>
      <span>Atualização interrompida. Edição de <time dateTime={new Date(edition.at).toISOString()}>{time}</time>.</span>
      <RetryEdition />
    </div>
    {edition.matches.length ? <ul className={styles.games} aria-label="Jogos à hora desta edição">
      {edition.matches.map((m, i) => <li key={i}>
        <small>{m.label}</small><strong>{m.home}</strong><strong>{m.away}</strong><b>{m.score}</b>
      </li>)}
    </ul> : null}
    <div className={styles.content}>
      <article>
        <small>{edition.section}</small>
        <h1>{lead.href && lead.href !== edition.path ? <a href={lead.href}>{lead.title}</a> : lead.title}</h1>
        {lead.subtitle ? <p>{lead.subtitle}</p> : null}
        {edition.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
      </article>
      {rest.length ? <section><h2>Nesta edição</h2>{rest.map((story,i) =>
        <h3 key={i}>{story.href ? <a href={story.href}>{story.title}</a> : story.title}</h3>
      )}</section> : null}
    </div>
  </main>;
}
