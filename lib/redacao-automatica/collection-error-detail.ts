// Only these fixed editorial messages may leave the collector. Details from an
// adapter, URL, exception or storage response must never be copied verbatim.
const safeDetails = [
  "O artigo está restrito ou apresenta sinais de truncagem.",
  "O corpo extraído apresenta sinais de truncagem.",
  "O artigo não contém corpo editorial suficiente.",
  "O artigo não contém título editorial.",
  "O artigo não contém título válido.",
  "A página contém múltiplos títulos editoriais.",
  "A página contém múltiplas introduções editoriais.",
  "A página não contém um corpo editorial inequívoco.",
  "A página não contém um artigo principal inequívoco.",
  "A página não contém uma zona de título inequívoca.",
  "A página não contém JSON-LD analisável.",
  "Não foi possível identificar um NewsArticle inequívoco.",
  "A página não está identificada como artigo.",
  "A página utiliza um formato editorial especial não suportado.",
  "A página do artigo não contém HTML para analisar.",
  "A página de listagem de A Bola não contém artigos compatíveis com as regras atuais.",
  "A página de listagem do Record não contém artigos compatíveis com as regras atuais.",
] as const;
export type SafeCollectionDetail = (typeof safeDetails)[number];
const foldAccents = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const byText = new Map(safeDetails.map((detail) => [foldAccents(detail), detail]));
export function safeCollectionDetail(raw: unknown): SafeCollectionDetail | undefined {
  return typeof raw === "string" && raw.length < 160 ? byText.get(foldAccents(raw)) : undefined;
}
