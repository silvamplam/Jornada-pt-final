// Shared by the source selector and the server. An empty scope means all press.
export const groupLabels = {
  sports: "Imprensa desportiva portuguesa",
  national: "Generalistas, rádio e televisão",
  regional: "Imprensa regional",
  foreign: "Imprensa internacional",
  official: "Fontes oficiais",
} as const;
export type Group = keyof typeof groupLabels;
export const groups = {
  sports: {
    zerozero: "zerozero",
    maisfutebol: "Maisfutebol",
    bolanarede: "Bola na Rede",
    visao: "Visão de Mercado",
    f365: "Futebol 365",
    bancada: "Bancada",
    goalpoint: "GoalPoint",
    fairplay: "Fair Play",
    tm: "Transfermarkt PT",
    record: "Record",
    abola: "A BOLA",
  },
  national: {
    rtp: "RTP",
    noticias: "Notícias ao Minuto",
    publico: "Público",
    observador: "Observador",
    expresso: "Expresso",
    sic: "SIC Notícias",
    cnn: "CNN Portugal",
    dn: "Diário de Notícias",
  },
  regional: {
    ominho: "O Minho",
    maisguimaraes: "Mais Guimarães",
    radiogeice: "Rádio Geice",
    coimbra: "Diário de Coimbra",
    diarioaveiro: "Diário de Aveiro",
    diarioviseu: "Diário de Viseu",
    diarioleiria: "Diário de Leiria",
    asbeiras: "Diário As Beiras",
    noticiascoimbra: "Notícias de Coimbra",
    mirante: "O Mirante",
    distrito: "Diário do Distrito",
    postal: "Postal do Algarve",
    sulinformacao: "Sul Informação",
    jmmadeira: "JM Madeira",
    funchal: "Funchal Notícias",
  },
  foreign: {
    as: "AS",
    bbc: "BBC Sport",
    marca: "MARCA",
    mundo: "Mundo Deportivo",
    equipe: "L’Équipe",
    sky: "Sky Sports",
    guardian: "The Guardian",
    independent: "The Independent",
    gazzetta: "La Gazzetta dello Sport",
    corriere: "Corriere dello Sport",
    tuttosport: "Tuttosport",
    calcio: "TuttoMercatoWeb",
    footmercato: "Foot Mercato",
    rmc: "RMC Sport",
    ge: "ge.globo",
    gazeta: "Gazeta Esportiva",
  },
  official: {
    fifa: "FIFA",
    uefa: "UEFA",
    nacional: "Nacional",
    vitoria: "Vitória SC",
    famalicao: "Famalicão",
    gilvicente: "Gil Vicente",
    moreirense: "Moreirense",
  },
} as const satisfies Record<Group, Record<string, string>>;
export const media = {
  ...groups.sports,
  ...groups.national,
  ...groups.regional,
  ...groups.foreign,
  ...groups.official,
};
export type Medium = keyof typeof media;
export type Feed = Exclude<Medium, "abola" | "record">;

export const byName = (a: Medium, b: Medium) => media[a].localeCompare(media[b], "pt");
export const groupIds = Object.keys(groups) as Group[];
export const groupMembers = (id: Group) => (Object.keys(groups[id]) as Medium[]).sort(byName);
export const isOfficial = (code: string) =>
  code === "official" || Object.prototype.hasOwnProperty.call(groups.official, code);
const press = (Object.keys(media) as Medium[]).filter((code) => !isOfficial(code));

export function scopeMembers(scope: string): Medium[] {
  if (scope === "") return press;
  if (scope === "portugal")
    return press.filter((code) => !Object.prototype.hasOwnProperty.call(groups.foreign, code));
  if (Object.prototype.hasOwnProperty.call(groups, scope)) return groupMembers(scope as Group);
  return Object.prototype.hasOwnProperty.call(media, scope) ? [scope as Medium] : [];
}
