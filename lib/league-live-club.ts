import { normalizeAgendaTvText } from "./matchday-agenda-tv-sync";
import { premierClub } from "./premier-club";

// Match the entire name within its own competition. In particular, never
// strip B, II or age qualifiers to get a match with the senior side.
function clubs(variants: Record<string, string[]>) {
  const keys = new Map<string, string>();
  for (const [slug, names] of Object.entries(variants)) {
    const key = normalizeAgendaTvText(slug);
    for (const name of names) keys.set(normalizeAgendaTvText(name), key);
  }
  return keys;
}

const leagues = new Map([
  ["liga-portugal-2", clubs({
    "academica-de-coimbra": ["Académica Coimbra/Oaf Sduq", "Académica", "Académica Coimbra", "Académica de Coimbra OAF", "Académica OAF"],
    amarante: ["Amarante FC"],
    "avs-futebol-sad": ["AFS", "AVS", "AVS Futebol", "AVS FS", "AVS SAD"],
    "benfica-b": ["SL Benfica B", "Sport Lisboa e Benfica B", "Benfica II", "SL Benfica II"],
    chaves: ["GD Chaves", "GD de Chaves"],
    farense: ["SC Farense"],
    "fc-felgueiras-1932": ["Felgueiras", "FC Felgueiras", "Felgueiras 1932"],
    "fc-porto-b": ["Porto B", "Futebol Clube do Porto B", "Porto II", "FC Porto II"],
    feirense: ["CD Feirense"],
    leixoes: ["Leixões SC"],
    "lusitania-de-lourosa": ["L. Lourosa FC", "Lourosa FC", "Lourosa", "Lusitânia Lourosa", "Lusitânia de Lourosa FC", "Lusitânia FC Lourosa"],
    penafiel: ["FC Penafiel"],
    portimonense: ["Portimonense SC"],
    "sporting-cp-b": ["Sporting B", "Sporting Lisbon B", "Sporting Lisboa B", "Sporting Clube de Portugal B",
      "Sporting II", "Sporting CP II", "Sporting Lisbon II"],
    tondela: ["CD Tondela"],
    torreense: ["SCU Torreense", "SC União Torreense"],
    "uniao-de-leiria": ["Leiria", "U. Leiria", "União Leiria", "UD Leiria", "União Desportiva de Leiria"],
    vizela: ["FC Vizela"],
  })],
  ["la-liga", clubs({
    "athletic-club": ["Athletic", "Athletic Bilbao", "Athletic de Bilbao", "Athletic Club de Bilbao", "Athletic de Bilbau", "Athletic Bilbau"],
    "atletico-de-madrid": ["At. Madrid", "Atlético Madrid", "Atlético", "Club Atlético de Madrid"],
    "deportivo-alaves": ["Alavés", "Dep. Alavés"],
    "elche-cf": ["Elche"],
    "fc-barcelona": ["Barcelona", "Barça"],
    "getafe-cf": ["Getafe"],
    "levante-ud": ["Levante"],
    "malaga-cf": ["Málaga"],
    osasuna: ["CA Osasuna"],
    "rayo-vallecano": ["Rayo", "Rayo Vallecano de Madrid"],
    "rc-celta-de-vigo": ["Celta", "RC Celta", "Celta Vigo", "Celta de Vigo"],
    "rc-deportivo": ["Deportivo La Coruña", "Deportivo de La Coruña", "Deportivo da Corunha",
      "Deportivo Corunha", "RC Deportivo de La Coruña", "Deportivo de A Coruña"],
    "rcd-espanyol": ["Espanyol", "Espanyol de Barcelona", "RCD Espanyol de Barcelona", "Espanhol de Barcelona"],
    "real-betis": ["Betis", "Real Betis Balompié"],
    "real-madrid": ["Real Madrid CF", "R. Madrid"],
    "real-racing-club": ["Racing Santander", "Racing de Santander", "Real Racing Club de Santander"],
    "real-sociedad": ["R. Sociedad", "Real Sociedad de Fútbol"],
    "sevilla-fc": ["Sevilla", "Sevilha"],
    "valencia-cf": ["Valencia"],
    "villarreal-cf": ["Villarreal"],
  })],
  ["ligue-1", clubs({
    angers: ["Angers SCO", "SCO Angers"],
    "as-monaco": ["Monaco", "AS Monaco FC"],
    auxerre: ["AJ Auxerre"],
    brest: ["Stade Brestois", "Stade Brestois 29", "Brest 29"],
    "le-havre": ["Le Havre AC"],
    "le-mans": ["Le Mans FC"],
    lens: ["RC Lens"],
    lille: ["LOSC", "Lille OSC", "LOSC Lille"],
    lorient: ["FC Lorient"],
    nice: ["OGC Nice"],
    "olympique-de-marseille": ["Marseille", "Marselha", "Olympique Marseille", "Olympique de Marselha", "OM"],
    "olympique-lyonnais": ["Lyon", "Olympique Lyon", "OL"],
    "paris-fc": ["Paris Football Club"],
    "paris-saint-germain": ["PSG", "Paris SG", "Paris Saint-Germain FC", "Paris St Germain"],
    rennes: ["Stade Rennais", "Stade Rennais FC"],
    strasbourg: ["RC Strasbourg", "RC Strasbourg Alsace", "Estrasburgo"],
    toulouse: ["Toulouse FC"],
    troyes: ["ESTAC Troyes", "Troyes AC"],
  })],
  ["serie-a", clubs({
    "ac-milan": ["Milan", "AC Milan 1899"],
    "as-roma": ["Roma"],
    atalanta: ["Atalanta BC", "Atalanta Bergamo"],
    bologna: ["Bologna FC", "Bologna FC 1909", "Bolonha"],
    cagliari: ["Cagliari Calcio"],
    como: ["Como 1907"],
    fiorentina: ["ACF Fiorentina"],
    frosinone: ["Frosinone Calcio"],
    genoa: ["Genoa CFC", "Génova"],
    "inter-de-milao": ["Inter", "Internazionale", "Internazionale Milano", "FC Internazionale Milano",
      "Inter Milan", "Inter Milão", "Inter de Milan", "Inter Milano"],
    juventus: ["Juventus FC", "Juve"],
    lazio: ["SS Lazio"],
    lecce: ["US Lecce"],
    monza: ["AC Monza"],
    napoli: ["SSC Napoli", "Nápoles"],
    parma: ["Parma Calcio", "Parma Calcio 1913"],
    sassuolo: ["US Sassuolo", "US Sassuolo Calcio"],
    torino: ["Torino FC"],
    udinese: ["Udinese Calcio"],
    venezia: ["Venezia FC", "Veneza"],
  })],
  ["bundesliga", clubs({
    "bayer-leverkusen": ["Bayer 04 Leverkusen", "Leverkusen"],
    "bayern-munchen": ["Bayern", "Bayern Munique", "Bayern Munich", "FC Bayern München", "FC Bayern Munich", "Bayern Muenchen"],
    "borussia-dortmund": ["Dortmund", "BVB", "B. Dortmund"],
    "borussia-monchengladbach": ["Borussia M'gladbach", "Borussia Moenchengladbach", "M'gladbach", "Mönchengladbach", "Gladbach"],
    "eintracht-frankfurt": ["E. Frankfurt", "Eintracht de Frankfurt"],
    elversberg: ["SV Elversberg", "SV 07 Elversberg"],
    "fc-augsburg": ["Augsburg", "Augsburgo"],
    "fc-koln": ["1. FC Köln", "Köln", "FC Cologne", "Cologne", "Colónia", "FC Koeln"],
    "hamburger-sv": ["Hamburg", "Hamburgo", "Hamburger", "HSV"],
    hoffenheim: ["TSG Hoffenheim", "TSG 1899 Hoffenheim", "1899 Hoffenheim"],
    mainz: ["Mainz 05", "1. FSV Mainz 05", "FSV Mainz 05"],
    paderborn: ["SC Paderborn", "SC Paderborn 07", "Paderborn 07"],
    "rb-leipzig": ["Leipzig", "RasenBallsport Leipzig"],
    "sc-freiburg": ["Freiburg", "Friburgo"],
    "schalke-04": ["Schalke", "FC Schalke 04"],
    "union-berlin": ["1. FC Union Berlin", "FC Union Berlin", "Union Berlim"],
    "vfb-stuttgart": ["Stuttgart", "Estugarda", "VfB Estugarda"],
    "werder-bremen": ["SV Werder Bremen", "Werder Brema"],
  })],
]);

export function clubKey(slug: string, value: string): string {
  if (slug === "premier-league") return premierClub(value);
  const name = normalizeAgendaTvText(value);
  return leagues.get(slug)?.get(name) ?? name;
}
