import { Fragment, type ReactNode } from "react";
import { totalClassificationStats, type ClassificationRow, type ClassificationSplit } from "@/lib/classification";
import styles from "./PublicMatchdayClassification.module.css";

type TableRow = ClassificationRow & {
  badge: ReactNode;
  fullName: string;
  publicName: string;
};

const splits = [
  { key: "total", label: "Total" },
  { key: "home", label: "Casa" },
  { key: "away", label: "Fora" },
] as const;

const columns = [
  { key: "points", label: "Pts", description: "Pontos" },
  { key: "played", label: "J", description: "Jogos" },
  { key: "wins", label: "V", description: "Vitórias" },
  { key: "draws", label: "E", description: "Empates" },
  { key: "losses", label: "D", description: "Derrotas" },
  { key: "goalsFor", label: "GM", description: "Golos marcados" },
  { key: "goalsAgainst", label: "GS", description: "Golos sofridos" },
  { key: "goalDifference", label: "DG", description: "Diferença de golos" },
] as const satisfies readonly { key: keyof ClassificationSplit; label: string; description: string }[];

const outcomes: Record<string, string> = { V: "Vitória", E: "Empate", D: "Derrota" };
const venues: Record<string, string> = { C: "em casa", F: "fora" };

function RecentForm({ results }: { results: ClassificationRow["recentForm"] }) {
  if (!results.length) return <span aria-label="Sem jogos concluídos">—</span>;

  return (
    <span className={styles.form}>
      {results.map(({ label, title }, index) => {
        const [result, , venue] = label;
        const description = title.replace(label, `${outcomes[result]} ${venues[venue]}`);
        return (
          <span key={index} data-result={result} title={description} role="img" aria-label={description}>
            <b>{result}</b><small>{venue}</small>
          </span>
        );
      })}
    </span>
  );
}

export default function PublicMatchdayClassification({ matchday, rows }: { matchday: number; rows: TableRow[] }) {
  return (
    <div className={styles.sheet}>
      <div className={styles.heading}>
        <h2 id="classification-title">Classificação</h2>
        <span id="classification-round">Até à {matchday}.ª jornada</span>
      </div>
      {rows.length === 0 ? (
        <p className={styles.note}>Classificação ainda indisponível.</p>
      ) : (
        <>
          {splits.map(({ key, label }) => (
            <Fragment key={key}>
              <input
                className={styles.choice}
                id={`classification-${key}`}
                name="classification-split"
                type="radio"
                value={key}
                defaultChecked={key === "total"}
                aria-controls="classification-table"
              />
              <label className={styles.tab} htmlFor={`classification-${key}`}>{label}</label>
            </Fragment>
          ))}
          <p className={styles.guide}>
            Posições da geral.<span> Deslize entre a tabela e os últimos 4 jogos.</span>
          </p>
          <div
            className={styles.scroll}
            role="region"
            aria-label="Estatísticas dos clubes"
            tabIndex={0}
          >
            <table id="classification-table" className={styles.table} aria-labelledby="classification-title classification-round">
              <colgroup>
                <col className={styles.rank} />
                <col className={styles.club} />
              </colgroup>
              {splits.map(({ key }) => (
                <colgroup key={key} data-split={key}>
                  {columns.map(column => <col key={column.key} data-stat={column.key} />)}
                </colgroup>
              ))}
              <colgroup className={styles.formColumn}><col /></colgroup>
              <thead>
                <tr>
                  <th scope="col" rowSpan={2} className={styles.rank} aria-label="Posição geral">Pos</th>
                  <th scope="col" rowSpan={2} className={styles.club}>
                    Clube
                  </th>
                  {splits.map(({ key, label }) => (
                    <th scope="colgroup" key={key} data-split={key} colSpan={columns.length}>{label}</th>
                  ))}
                  <th scope="col" rowSpan={2} className={styles.formColumn}>
                    <span className={styles.formLine}>
                      <span className={styles.formClub} aria-hidden="true">Clube</span>
                      Últimos 4
                    </span>
                  </th>
                </tr>
                <tr>
                  {splits.map(split => columns.map(({ key, label, description }) => (
                    <th
                      key={`${split.key}-${key}`}
                      scope="col"
                      data-split={split.key}
                      data-stat={key}
                      aria-label={`${split.label}, ${description}`}
                      title={description}
                    >
                      {label}
                    </th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.teamId}>
                    <td className={styles.rank}>{index + 1}</td>
                    <th className={styles.club} scope="row" aria-label={row.fullName}>
                      <span className={styles.identity}>
                        <span className={styles.badge} aria-hidden="true">{row.badge}</span>
                        <span className={styles.name} title={row.fullName}>{row.publicName}</span>
                      </span>
                    </th>
                    {splits.map(({ key: split }) => {
                      const stats = split === "total" ? totalClassificationStats(row) : row[split];
                      return columns.map(({ key }) => {
                        const value = stats[key];
                        const isDifference = key === "goalDifference";
                        return (
                          <td
                            key={`${split}-${key}`}
                            data-split={split}
                            data-stat={key}
                            data-sign={isDifference ? Math.sign(value) : undefined}
                          >
                            {isDifference && value > 0 ? `+${value}` : value}
                          </td>
                        );
                      });
                    })}
                    <td className={styles.formColumn}>
                      <span className={styles.formLine}>
                        <span className={styles.formClub} aria-hidden="true">
                          <span>{index + 1}</span>{row.publicName}
                        </span>
                        <RecentForm results={row.recentForm} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.map(({ teamId, pointsDecision }) => pointsDecision && (
            <p className={styles.note} key={teamId}>
              <span>{pointsDecision.note} <a href={pointsDecision.source}>Ver decisão</a></span>
            </p>
          ))}
          <div className={styles.note}>
            <span><b>GM</b> Golos marcados · <b>GS</b> Golos sofridos · <b>DG</b> Diferença de golos</span>
            <span><b>C</b> Casa · <b>F</b> Fora · Jornada mais recente à direita</span>
          </div>
        </>
      )}
    </div>
  );
}
