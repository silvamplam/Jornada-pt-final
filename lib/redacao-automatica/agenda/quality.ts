import { normalizeNewsroomTopicText as words } from "../newsroom-topic-search";
import type { Channel } from "./channels";

// Prefer the publisher's sports section. In a general feed a place name alone
// (Porto, Braga, Vitória...) or a word such as "jogo" is insufficient evidence.
const notSport =
  /\b(?:cultura|teatro|literatura|musica|cinema|astrologia|gastronomia|lazer|turismo|publicidade|conteudo patrocinado)\b/;
const sports =
  /\b(?:desporto|desportiva|modalidades|futebol|futebolista[s]?|futsal|andebol|basquetebol|hoquei|voleibol|ciclismo|tenis|atletismo|natacao|canoagem|motogp|automobilismo|formula 1|maratona|rali|raguebi|rugby|surf|padel|judo|liga portugal|primeira liga|segunda liga|liga dos campeoes|taca de portugal|premier league|liga europa|jogos olimpicos|jogos paralimpicos|mundial de clubes|uefa|fifa|fpf|benfica|sporting|fc porto|sc braga|vitoria sc|boavista fc|gil vicente|cd nacional|cristiano ronaldo|jose mourinho|golos?|penalti[s]?|guarda redes)\b/;

export function relevant(filter: Channel["filter"], url: string, title: string, categories: string) {
  const tags = words(categories);
  if (
    /\b(?:passatempos|lotaria classica|eurodreams|apostas|apostas desportivas|publicidade|patrocinado|branded content|famosos|horoscopo)\b/.test(
      tags,
    )
  )
    return false;
  if (!filter) return true;
  const path = new URL(url).pathname.toLowerCase();
  if (filter === "calcio") return /^\/calcio\//.test(path);
  if (filter === "portuguese") return /^\/pt\//.test(path);
  if (/(^|\/)(desporto|desportos|futebol|modalidades|tribuna|primeira-liga|liga-portugal)(\/|$)/.test(path))
    return true;
  if (filter === "path") return false;
  if (notSport.test(tags)) return false;
  return (
    sports.test(tags) ||
    sports.test(
      words(title).replace(
        /\bgil vicente\b(?! (?:fc|vence|perde|empata|contrata|anuncia|defronta|renova))/g,
        "",
      ),
    )
  );
}

// Apply the same exclusions to existing mentions and manual sources on read.
// A competition sponsor, a story about gambling rules, or a single source is
// not on its own a reason to discard a headline.
const commercial =
  /\b(?:lotaria de (?:fim|natal|ano)|chave do euromilhoes|eurodreams|totobola|totoloto|publirreportagem|publicidade|conteudo (?:de marca|patrocinado|comercial)|oferta especial|passatempo|sorteio de bilhetes|cupao|codigo (?:promocional|de bonus)|bonus de (?:boas vindas|deposito|registo)|apostas? (?:gratis|desportivas online|sem risco)|melhores (?:odds|casas de apostas)|odds (?:e |para )|tips do antunes|betting (?:odds|tips|offers)|free bets?|promo code|bono de bienvenida|codice bonus|concorra|bilhetes a venda|venda de bilhetes|bilhetica|loja oficial|black friday)\b/;
const promos =
  /\/(?:casino|casinos|lotaria|fantacalcio|fantacampionato|apostas|scommesse|apuestas|bookmakers|betting|branded-content|conteudo-patrocinado|passatempos|shop|loja|bilheteira|horoscopo|lifestyle|famosos)(?:[/?#.-]|$)/i;
const bait =
  /\b(?:nao vai acreditar|nem imagina|adivinhe quem|sabe quem e|saiba quem e|saiba qual e|descubra aqui|veja aqui como|veja as imagens|galeria de (?:fotos|imagens)|clique aqui|you won t believe|no te lo vas a creer|descubrelo aqui|fantasy (?:football|tips|picks|matchday)|fantacampionato|fantamedia|fantacalcio|al fanta|fanta bonus|todays gossip|s gossip|dove si vede|tempo reale|onlyfans|qual destes|descubra quem|jogue agora|aposte agora|raspadinhas?|melhores casas de apostas|onde (?:ver|assistir)|como assistir|canal horario|where to watch|how to watch|live stream|donde ver|dove vedere|dove vederla|quiz(?:zes)?|fantasy tips|who am i|assista a .* com exclusividade|prognosticos para|o rumor da semana|palpites? para|prognosticos? e odds)\b/;
const placeholder =
  /^(?:noticia|sem titulo|untitled|em direto|ao minuto|ultimas noticias|video|fotogaleria|direto|resumo|live|publicidade|newsletter|agenda do dia|o que ai vem|tudo o que precisa de saber)$/;

export function editorialTitle(title: string, url: string) {
  const clean = words(title);
  if (!clean || placeholder.test(clean) || commercial.test(clean) || promos.test(url) || bait.test(clean))
    return false;
  // RMC republishes evergreen dossiers with the date of the latest linked story.
  if (/^https:\/\/rmcsport\.bfmtv\.com\/[^?#]*_DN-\d+\.html(?:[?#]|$)/i.test(url)) return false;
  if (
    /^(?:(?:o que (?:vai dar|ver)|programacao|guia)(?: hoje)? (?:na|de) (?:tv|televisao)\b|sigue\b.*\ben streaming$)/.test(
      clean,
    )
  )
    return false;
  if (
    /^(?:reveja|veja|saiba mais|aqui esta|tudo sobre|que loucura|incrivel|imperdivel|nao perca|revelado|ultima hora|as imagens|o video|quem sera|consegue adivinhar|o que se sabe|que momento)$/.test(
      clean,
    )
  )
    return false;
  if (
    /^(?:live |liveblog |diretta |acompanhe em direto )|\b(?:en directo|in diretta|en vivo hoy|live updates|en direct)\b(?! \d)|\b(?:football podcast|football daily|globoesporte com)$/.test(
      clean,
    ) &&
    !/\b\d+ \d+\b/.test(clean)
  )
    return false;
  if (
    /\b(?:ao minuto|em direto|liveblog|live updates|ao vivo|en directo|en vivo)$/.test(clean) &&
    !/\b\d+ \d+\b/.test(clean)
  )
    return false;
  return true;
}

export function headlineKey(title: string) {
  return words(title).replace(/^(?:video|fotogaleria|fotos|resumo|direto|oficial) /, "");
}
