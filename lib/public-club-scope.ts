export type ClubIdentity = {
  id?: string | null;
  name?: string | null;
  short_name?: string | null;
  public_name?: string | null;
  slug?: string | null;
  code?: string | null;
};

type News = {
  label?: string | null;
  timeLabel?: string | null;
  title?: string | null;
  linkUrl?: string | null;
};

// Spelling variants, never a list of members of any league. A name is enabled
// only when the corresponding team was supplied for the requested season.
const aliases = [
  ["sport lisboa e benfica", "benfica"], ["futebol clube do porto", "porto"],
  ["sporting clube de portugal", "sporting"], ["sporting clube de braga", "braga"],
  ["vitoria de guimaraes", "vitoria guimaraes", "vitoria sport clube", "vitoria sc", "vitoria"],
  ["estrela da amadora", "estrela amadora", "e amadora"],
  ["academico de viseu", "academico viseu", "a viseu"], ["santa clara", "s clara"],
  ["estoril praia", "estoril"], ["clube desportivo nacional", "nacional da madeira", "nacional"],
  ["manchester city", "man city", "city"], ["manchester united", "man united", "man utd", "united"],
  ["tottenham hotspur", "tottenham", "spurs"], ["nottingham forest", "forest"],
  ["wolverhampton wanderers", "wolverhampton", "wolves"], ["west ham united", "west ham"],
  ["newcastle united", "newcastle"], ["leeds united", "leeds"],
  ["atletico de madrid", "atletico madrid"], ["athletic club", "athletic bilbao", "athletic de bilbau"],
  ["sevilla", "sevilha"], ["real betis", "betis"], ["espanyol", "espanhol de barcelona"],
  ["paris saint germain", "paris sg", "psg"], ["olympique de marseille", "marseille", "marselha"],
  ["olympique lyonnais", "lyon"], ["bayern munchen", "bayern munique", "bayern"],
  ["borussia dortmund", "dortmund"], ["bayer 04 leverkusen", "bayer leverkusen", "leverkusen"],
  ["internazionale milano", "internazionale", "inter de milao", "inter milan", "inter"],
  ["juventus", "juve"], ["napoli", "napoles"], ["como 1907", "como"],
];

const words = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const affixes = /^(?:fc|sc|sl|cd|ac|as|afc|cf|ud|sd|gd|rc|ss|ssc|ad|ca|rcd) | (?:fc|sc|cp|cf|sad|afc|fk|calcio)$/g;
const historical = /\b(?:ex|(?:ex |antig[oa] )(?:jogador|tecnico|treinador|avancado|defesa|presidente|capitao|colega|guarda redes|medio) d[oa]|(?:passou|passagem) pel[oa]|(?:treinou|representou|orientou)(?: o| a)?|(?:jogou|militou) n[oa])$/;

// In Portuguese, "como" is usually a conjunction or a question. Check the
// short club name before dropping case, fixture separators and question marks.
function mentionsComo(value: string) {
  for (const match of value.matchAll(/\b(?:Como|COMO)\b/g)) {
    const left = value.slice(0, match.index).trim();
    const right = value.slice(match.index! + 4).trim();
    const before = words(left);
    if (historical.test(before)) continue;
    if (!left && !right) return true;
    if (/\b(?:o|ao|no|do|pelo|contra)$/.test(before)) return true;
    if (/[-–—]$/.test(left) || /^(?:\d{1,2}\s*)?[-–—]\s*[\p{Lu}\d]/u.test(right)) return true;
    if (!left && !right.includes("?") &&
        /^(?:vence|ganha|empata|perde|recebe|contrata|anuncia|defronta|goleia|apresenta|confirma)\b/.test(words(right))) return true;
  }
  return false;
}

function isSubject(name: string, before: string, after: string) {
  if (historical.test(before)) return false;
  // A club's short name may also be a place, a common word or part of
  // another club's name. Keep the unambiguous forms available.
  switch (name) {
    case "benfica": return !/^de castelo branco\b/.test(after);
    case "sporting": return !/^(?:(?:clube )?(?:de )?(?:braga|gijon)|kansas city)\b/.test(after);
    case "porto": return !/^alegre\b/.test(after) && !/\b(?:aeroporto|camara|cidade|distrito|porto) (?:municipal )?do$/.test(before);
    case "vitoria": return !/^(?:de setubal|de salvador|da bahia|guimaraes b)\b/.test(after) &&
      ((!before && (!after || /^(?:vence|ganha|quer|perde|empata|anuncia|recebe|contrata|joga|\d+)\b/.test(after))) ||
      /\b(?:o|ao|no|do|pelo)$/.test(before));
    case "nacional": return !/^(?:de |do |da (?!madeira))/.test(after) && (!before || /\b(?:o|ao|no|do|pelo)$/.test(before));
    case "inter": return !/^(?:miami|de porto alegre)\b/.test(after);
    case "city":
    case "united": return !before || /\b(?:o|ao|no|do|pelo|contra|e)$/.test(before);
    default: return true;
  }
}

export function createClubScope(teams: readonly ClubIdentity[]): (item: News) => boolean {
  const names = new Set<string>();
  for (const team of teams) {
    const code = words(team.code ?? "");
    for (const raw of [team.name, team.short_name, team.public_name, team.slug]) {
      if (!raw) continue;
      const name = words(raw);
      for (const variant of [name, name.replace(affixes, "")]) {
        if (variant === "psg" || variant === "como" || (variant.length >= 4 && variant !== code &&
          !/^(?:real|santa|vitoria|estrela|sport|clube|atletico|sporting clube|academico|manchester|paris|city|united)$/.test(variant))) {
          names.add(variant);
        }
      }
    }
  }
  for (const group of aliases) if (group.some(alias => names.has(alias))) {
    for (const alias of group) names.add(alias);
  }
  const hasComo = names.delete("como"); // "Como 1907" remains an unambiguous alias.
  // Only ASCII letters, digits and spaces survive normalization. Compile
  // once per edition. Do not recover old names from a retained article slug.
  if (!names.size) return () => false;
  const pattern = new RegExp("\\b(?:" + [...names].sort((a,b) => b.length-a.length).join("|") + ")\\b", "g");
  function mentions(value: string) {
    if (hasComo && mentionsComo(value)) return true;
    const text = words(value);
    for (const match of text.matchAll(pattern)) {
      const start = match.index!;
      if (isSubject(match[0], text.slice(0, start).trim(), text.slice(start + match[0].length).trim())) return true;
    }
    return false;
  }
  return (item: News): boolean => [item.label, item.timeLabel, item.title].some(value =>
    value?.replace(/^\s*\d{1,2}[:h]\d{2}\s*[·|–—-]?/, "").split(/[|·]/).some(mentions));
}

// Same preference as the competition menu. Never use its fallback to a
// future or past season for the current editorial selection.
export function currentClubSeason(
  season: { is_current?: boolean | null; starts_on?: string | null; ends_on?: string | null },
  now = new Date(),
) {
  const today = now.toISOString().slice(0, 10);
  return !!season.is_current || !!(season.starts_on && season.ends_on &&
    season.starts_on.slice(0,10) <= today && season.ends_on.slice(0,10) >= today);
}
