import {
  feedCounts, feedStatus, feedTotals, listingStatus, reportReasons, reportStages, sourceStatus,
  type FeedCounts, type FeedIssue, type FeedReport, type FeedStatus,
} from "@/lib/redacao-automatica/current-feed-report";
import { findRegisteredSource } from "@/lib/redacao-automatica/source-registry";
import FeedReportCopy from "./_feedReportCopy";
import styles from "./feed-report.module.css";

const states: Record<FeedStatus, string> = {
  updated: "Sucesso", up_to_date: "Sem novidades", partial: "Resultado parcial", failed: "Falha",
};
const compactNotice = {
  reasons: "Relatório abreviado por limite de tamanho. As falhas estão agrupadas por motivo, sem pormenores adicionais nem estados HTTP individuais.",
  stages: "Relatório abreviado por limite de tamanho. As falhas estão agrupadas por etapa. Os motivos individuais foram omitidos.",
};
const columns = [
  ["discovered", "Descobertas"], ["rejected", "Rejeitadas"], ["duplicates", "Duplicações"],
  ["candidates", "Candidatos"], ["attempted", "Tentativas"], ["created", "Novos"],
  ["updated", "Atualizados"], ["reused", "Reutilizados"], ["available", "Disponíveis"], ["failed", "Falhas"],
] as const;
const labels: Record<keyof FeedCounts, string> = {
  planned: "Listagens previstas", loaded: "Listagens carregadas", discovered: "Ligações descobertas",
  rejected: "Ligações rejeitadas", duplicates: "Duplicações eliminadas", candidates: "Artigos candidatos",
  attempted: "Tentativas de integração", created: "Artigos novos", updated: "Artigos atualizados",
  reused: "Reutilizados sem alterações", available: "Artigos disponíveis", failed: "Falhas de integração",
};
const dateFormat = new Intl.DateTimeFormat("pt-PT", {
  dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Lisbon",
});
const seconds = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 });
function timing({ startedAt, finishedAt }: Pick<FeedReport, "startedAt" | "finishedAt">) {
  return `${dateFormat.format(startedAt)} (Lisboa) · ${seconds.format((finishedAt - startedAt) / 1000)} s`;
}

function explain(issue: FeedIssue) {
  const phase = issue.scope === "integration" ? "Integração" : "Recolha";
  const codes = [issue.code, issue.cause, issue.http && `HTTP ${issue.http}`].filter(Boolean).join(" · ");
  return `${phase} · ${reportStages[issue.stage]} — ${issue.detail ?? reportReasons[issue.cause ?? issue.code]} (${codes})`;
}

function countsText(counts: FeedCounts) {
  return (Object.keys(labels) as (keyof FeedCounts)[])
    .map((key) => `${labels[key]}: ${counts[key] ?? "n/d"}`).join("\n");
}

export function formatFeedReport(report: FeedReport): string {
  const sections = [`Relatório de recolha · ${states[feedStatus(report)]}\n${timing(report)}`];
  if (report.compact) sections.push(compactNotice[report.compact]);
  if (!report.sources.length) sections.push("Nenhuma fonte disponível para esta recolha.");
  for (const row of report.sources) {
    const name = findRegisteredSource(row.sourceCode)?.name ?? row.sourceCode;
    sections.push([
      `${name} · ${states[sourceStatus(row)]}`, timing(row), `Consulta das listagens: ${listingStatus(row)}`,
      countsText(feedCounts(row)), ...row.issues.map((issue) => `${issue.count} × ${explain(issue)}`),
    ].join("\n"));
  }
  sections.push("Total global\n" + countsText(feedTotals(report)));
  return sections.join("\n\n");
}

export default function FeedReportPanel({ report }: { report: FeedReport }) {
  const total = feedTotals(report);
  const status = feedStatus(report);
  return <section className={styles.panel} aria-labelledby="feed-report-title">
    <header className={styles.header}>
      <div>
        <div className={styles.title}>
          <h2 id="feed-report-title">Relatório de recolha</h2>
          <span className={styles.badge} data-state={status}>{states[status]}</span>
        </div>
        <p>{timing(report)}</p>
      </div>
      <FeedReportCopy text={formatFeedReport(report)} />
    </header>
    <p className={styles.summary}>
      <span><strong>{total.attempted}</strong> {total.attempted === 1 ? "tentativa" : "tentativas"}</span>
      <span><strong>{total.available}</strong> {total.available === 1 ? "disponível" : "disponíveis"}</span>
      <span><strong>{total.failed}</strong> {total.failed === 1 ? "falha" : "falhas"} de integração</span>
    </p>
    {report.compact && <p role="status">{compactNotice[report.compact]}</p>}
    {report.sources.length === 0 ? <p>Nenhuma fonte disponível para esta recolha.</p> : <>
      <div className={styles.tableScroll} role="region" aria-label="Comparação por jornal" tabIndex={0}>
        <table>
          <caption className={styles.srOnly}>Recolha e integração por jornal. Reutilizados são artigos sem alterações.</caption>
          <thead><tr>
            <th scope="col">Jornal</th><th scope="col">Listagens <small>carregadas / previstas</small></th>
            {columns.map(([key, title]) => <th scope="col" key={key} title={labels[key]}>{title}
              {key === "reused" && <small>sem alterações</small>}
            </th>)}
          </tr></thead>
          <tbody>{report.sources.map((row) => {
            const counts = feedCounts(row);
            return <tr key={row.sourceCode}>
              <th scope="row">{findRegisteredSource(row.sourceCode)?.name}<small>{states[sourceStatus(row)]}</small></th>
              <td>{row.loaded} / {row.planned ?? "n/d"}<small>{listingStatus(row)}</small></td>
              {columns.map(([key]) => <td key={key}>{counts[key]}</td>)}
            </tr>;
          })}</tbody>
          <tfoot><tr><th scope="row">Total global</th><td>{total.loaded} / {total.planned ?? "n/d"}</td>
            {columns.map(([key]) => <td key={key}>{total[key]}</td>)}
          </tr></tfoot>
        </table>
      </div>
      {report.sources.map((row) => <details className={styles.detail} key={row.sourceCode}>
        <summary>{findRegisteredSource(row.sourceCode)?.name} · Detalhes
          <span>{row.issues.length === 0 ? " · sem erros" : ""}</span>
        </summary>
        <p>{timing(row)} · Consulta das listagens: {listingStatus(row).toLocaleLowerCase("pt-PT")}</p>
        {row.issues.length > 0 && <ul>{row.issues.map((issue) =>
          <li key={explain(issue)}><strong>{issue.count} ×</strong> {explain(issue)}</li>)}</ul>}
      </details>)}
    </>}
  </section>;
}
