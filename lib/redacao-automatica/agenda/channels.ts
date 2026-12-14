import type { Feed } from "./catalog";

export type Channel = {
  url: string;
  minutes: number;
  hosts?: string[];
  format?: "news";
  filter?: "mixed" | "path" | "calcio" | "portuguese";
};

export const channels: Record<Feed, Channel> = {
  zerozero: { url: "https://www.zerozero.pt/rss/noticias.php", minutes: 5 },
  maisfutebol: { url: "https://maisfutebol.iol.pt/rss.xml", minutes: 5 },
  bolanarede: { url: "https://bolanarede.pt/feed/", minutes: 5 },
  visao: { url: "https://blogvisaodemercado.pt/feed/", minutes: 10 },
  f365: { url: "https://futebol365.pt/feed/", minutes: 15, hosts: ["futebol365.pt", "www.futebol365.pt"] },
  bancada: { url: "https://bancada.pt/feed", minutes: 60 },
  goalpoint: { url: "https://goalpoint.pt/feed", minutes: 60 },
  fairplay: { url: "https://fairplay.pt/feed/", minutes: 60 },
  tm: { url: "https://www.transfermarkt.pt/rss/news", minutes: 60 },
  rtp: { url: "https://www.rtp.pt/noticias/rss/desporto", minutes: 5 },
  noticias: { url: "https://www.noticiasaominuto.com/rss/desporto", minutes: 10 },
  publico: { url: "https://feeds.feedburner.com/PublicoDesporto", minutes: 30, hosts: ["www.publico.pt"] },
  observador: { url: "https://observador.pt/seccao/desporto/feed/", minutes: 10, filter: "mixed" },
  expresso: {
    url: "https://rss.impresa.pt/feed/latest/expresso.rss?type=ARTICLE,VIDEO,GALLERY,STREAM,PLAYLIST,EVENT,NEWSLETTER&limit=50",
    minutes: 15,
    hosts: ["expresso.pt"],
    filter: "mixed",
  },
  sic: {
    url: "https://feeds.feedburner.com/sicnoticias-ultimas",
    minutes: 15,
    hosts: ["sicnoticias.pt"],
    filter: "mixed",
  },
  cnn: { url: "https://cnnportugal.iol.pt/rss.xml", minutes: 15, filter: "mixed" },
  dn: { url: "https://www.dn.pt/news_sitemap.xml", minutes: 30, filter: "path", format: "news" },
  ominho: { url: "https://ominho.pt/feed/", minutes: 30, filter: "mixed" },
  maisguimaraes: { url: "https://maisguimaraes.pt/feed/", minutes: 30, filter: "mixed" },
  radiogeice: { url: "https://radiogeice.com/feed/", minutes: 60, filter: "mixed" },
  coimbra: { url: "https://www.diariocoimbra.pt/categoria/desporto/feed/", minutes: 30 },
  diarioaveiro: { url: "https://www.diarioaveiro.pt/categoria/desporto/feed/", minutes: 30 },
  diarioviseu: { url: "https://www.diarioviseu.pt/categoria/desporto/feed/", minutes: 30 },
  diarioleiria: { url: "https://www.diarioleiria.pt/categoria/desporto/feed/", minutes: 30 },
  asbeiras: { url: "https://www.asbeiras.pt/categoria/desporto/feed/", minutes: 30 },
  noticiascoimbra: { url: "https://www.noticiasdecoimbra.pt/category/desporto/feed/", minutes: 60 },
  mirante: { url: "https://omirante.pt/sitemap/news.xml", minutes: 60, filter: "path", format: "news" },
  distrito: { url: "https://diariodistrito.sapo.pt/category/desporto/feed/", minutes: 30 },
  postal: { url: "https://postal.pt/desporto/feed/", minutes: 60 },
  sulinformacao: { url: "https://www.sulinformacao.pt/desporto/feed/", minutes: 30 },
  jmmadeira: {
    url: "https://www.jm-madeira.pt/siteMapNews.jsp",
    minutes: 30,
    filter: "path",
    format: "news",
  },
  funchal: { url: "https://funchalnoticias.net/category/desporto/feed/", minutes: 60 },
  as: {
    url: "https://feeds.as.com/mrss-s/pages/as/site/as.com/section/futbol/portada/",
    minutes: 10,
    hosts: ["as.com"],
  },
  bbc: {
    url: "https://feeds.bbci.co.uk/sport/football/rss.xml",
    minutes: 15,
    hosts: ["www.bbc.co.uk", "www.bbc.com"],
  },
  marca: {
    url: "https://e00-xlk-ue-marca.uecdn.es/rss/futbol/primera-division.xml",
    minutes: 30,
    hosts: ["www.marca.com"],
  },
  mundo: { url: "https://www.mundodeportivo.com/feed/rss/futbol", minutes: 30 },
  equipe: {
    url: "https://dwh.lequipe.fr/api/edito/rss?path=/Football/",
    minutes: 15,
    hosts: ["www.lequipe.fr"],
  },
  sky: { url: "https://www.skysports.com/rss/11095", minutes: 15 },
  guardian: { url: "https://www.theguardian.com/football/rss", minutes: 30 },
  independent: { url: "https://www.independent.co.uk/sport/football/rss", minutes: 30 },
  gazzetta: {
    url: "https://www.gazzetta.it/dynamic-sitemap/sitemap-last-48h.xml",
    minutes: 30,
    filter: "calcio",
    format: "news",
  },
  corriere: { url: "https://www.corrieredellosport.it/rss/calcio", minutes: 30 },
  tuttosport: { url: "https://www.tuttosport.com/rss/calcio", minutes: 30 },
  calcio: { url: "https://www.tuttomercatoweb.com/rss/", minutes: 30 },
  footmercato: { url: "https://www.footmercato.net/flux-rss", minutes: 30 },
  rmc: { url: "https://rmcsport.bfmtv.com/rss/football/", minutes: 30 },
  ge: { url: "https://ge.globo.com/rss/ge/futebol/", minutes: 30 },
  gazeta: { url: "https://www.gazetaesportiva.com/feed/", minutes: 30 },
  fifa: {
    url: "https://cxm-api.fifa.com/fifaplusweb/api/sitemaps/news/0",
    minutes: 60,
    hosts: ["www.fifa.com"],
    filter: "portuguese",
    format: "news",
  },
  uefa: { url: "https://www.uefa.com/sitemap/news/latest.xml", minutes: 60, format: "news" },
  nacional: { url: "https://www.cdnacional.pt/feed/", minutes: 30 },
  vitoria: { url: "https://vitoriasc.pt/feed/", minutes: 30 },
  famalicao: { url: "https://www.fcfamalicao.pt/feed/", minutes: 30 },
  gilvicente: { url: "https://gilvicentefc.pt/feed/", minutes: 30 },
  moreirense: { url: "https://moreirensefc.pt/feed/", minutes: 30 },
};
