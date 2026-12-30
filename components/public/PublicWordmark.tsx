import styles from "./PublicWordmark.module.css";

// Monoline numerals in the same coordinate system as the approved 14.
// The advance of the narrow 1 keeps each two-digit number optically centred.
const numerals = [
  "M27 -27C9 -27 0 -12 0 15.5S9 58 27 58S54 43 54 15.5S45 -27 27 -27Z",
  "M0 -9L21 -27V58",
  "M0 -6C2 -19 13 -27 27 -27C42 -27 52 -18 52 -5C52 8 45 15 31 28L0 58H54",
  "M2 -21C9 -26 18 -27 26 -27C40 -27 50 -19 50 -7C50 6 40 13 25 13H18M25 13C43 13 54 20 54 35C54 49 43 58 26 58C15 58 6 55 0 48",
  "M41 -27L0 36H58M44 10V58",
  "M50 -27H6L3 10C10 6 18 4 26 4C43 4 54 14 54 30C54 47 42 58 25 58C14 58 6 55 0 49",
  "M44 -27C19 -15 0 6 0 29C0 46 11 58 27 58A27 27 0 1 0 1 25",
  "M0 -27H54L13 58",
  "M27 13C41 13 51 5 51 -7S41 -27 27 -27S3 -19 3 -7S13 13 27 13ZM27 13C11 13 0 22 0 35S11 58 27 58S54 48 54 35S43 13 27 13Z",
  "M10 58C35 46 54 25 54 2C54 -15 43 -27 27 -27A27 27 0 1 0 53 6"
];

function MatchdayNumber({ number }: { number: number }) {
  const digits = Array.from(String(number).padStart(2, "0"), Number);
  let width = 0;
  const paths = digits.map((digit, index) => {
    const start = width + (index ? 25 : 0);
    width = start + (digit === 1 ? 21 : digit === 4 ? 58 : 54);
    return <path key={index} transform={`translate(${start} 0)`} d={numerals[digit]} />;
  });

  return (
    <svg aria-hidden="true" className={styles.number} viewBox={`-12 -34 ${width + 21} 99`} fill="none"
      stroke="currentColor" strokeWidth="12.96" strokeLinecap="round" strokeLinejoin="round">
      <g transform="skewX(-5.5)">{paths}</g>
    </svg>
  );
}

type PublicWordmarkProps = {
  className?: string;
  matchdayNumber?: number | null;
  leadingNumberClassName?: string;
};

export default function PublicWordmark({ className, matchdayNumber, leadingNumberClassName }: PublicWordmarkProps) {
  const numbered = matchdayNumber != null && Number.isSafeInteger(matchdayNumber) && matchdayNumber > 0;
  const number = numbered ? <MatchdayNumber number={matchdayNumber} /> : null;
  const brand = (
    <a className={[styles.wordmark, className].filter(Boolean).join(" ")} href="/" data-edition-part="brand"
      aria-label={numbered ? `Jornada.pt — Jornada ${matchdayNumber}` : "Jornada.pt"}>
      <svg className={styles.name} aria-hidden="true" viewBox="-11 -36 651 117"
        fill="none" stroke="currentColor" strokeWidth="12.444444" strokeLinecap="round" strokeLinejoin="round">
        <g transform="skewX(-5.5)">
          <path d="M54 -29V29C54 48 42 59 26 59C12 59 2 50 0 38M27 -29H68" />
          <ellipse cx="108.5" cy="29.3" rx="29" ry="29.3" />
          <path transform="translate(164 0)" d="M0 1V58M0 30C0 13 10 0 29 0" />
          <path transform="translate(217.5 0)" d="M0 1V58M0 27C0 11 11 0 27 0C43 0 51 10 51 27V58" />
          <ellipse cx="322.2" cy="29.3" rx="28.2" ry="29.3" />
          <path d="M350.4 1V58" />
          <ellipse cx="404.1" cy="29.3" rx="28.2" ry="29.3" />
          <path d="M432.3 -29V30" />
          <ellipse cx="486" cy="29.3" rx="28.2" ry="29.3" />
          <path d="M514.2 1V58" />
          <g className={styles.suffix}>
            <circle cx="539.4" cy="57.3" r="7.7" fill="currentColor" stroke="none" />
            <g transform="translate(561.16 20.3) scale(0.65)" strokeWidth="13.466667" stroke="currentColor">
              <ellipse cx="28.2" cy="29.3" rx="28.2" ry="29.3" />
              <path d="M0 1V84" />
              <path transform="translate(81.05 0)" d="M12 -20V38C12 55 23 62 39 57M0 1H35" />
            </g>
          </g>
        </g>
      </svg>
      {!leadingNumberClassName && number}
    </a>
  );

  return leadingNumberClassName && number ? (
    <>
      <span data-edition-part="number" className={leadingNumberClassName} aria-hidden="true">{number}</span>
      {brand}
    </>
  ) : brand;
}
