import styles from "./PublicLeagueArchive.module.css";

type Story = Readonly<{
  title: string;
  linkUrl: string;
  publishedAt: string | null;
  label: string | null;
}>;

const initialCount = 10;
const day = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", year: "numeric",
});
const clock = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function storyList(stories: readonly Story[]) {
  return (
    <ul className={styles.list}>
      {stories.map(({ linkUrl, title, label, publishedAt }) => {
        const date = publishedAt ? Date.parse(publishedAt) : NaN;
        return (
          <li key={linkUrl}>
            <a href={linkUrl}>
              {Number.isFinite(date) && (
                <time dateTime={publishedAt ?? undefined}>
                  {day.format(date)} <strong>{clock.format(date)}</strong>
                </time>
              )}
              {label && <span className={styles.label}>{label}</span>}
              <span className={styles.title}>{title}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export default function PublicLeagueArchive({ items }: { items: readonly Story[] }) {
  if (!items.length) return null;
  const more = items.length - initialCount;
  return (
    <section className={styles.archive} id="arquivo-noticias" aria-labelledby="arquivo-noticias-titulo">
      <h2 id="arquivo-noticias-titulo">Arquivo de notícias</h2>
      {storyList(items.slice(0, initialCount))}
      {more > 0 && (
        <details className={styles.more}>
          <summary>
            <span>Ver mais {more} {more === 1 ? "notícia" : "notícias"}</span>
            <span>Ver menos</span>
          </summary>
          {storyList(items.slice(initialCount))}
        </details>
      )}
    </section>
  );
}
