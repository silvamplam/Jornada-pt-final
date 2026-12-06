import assert from "node:assert/strict";
import test from "node:test";

import { publicMatchSummariesByMatchId } from "./public-match-summary-links";

const matchId = "e970e1fa-fea5-40cb-869f-edcb2cad09f9";
const row = {
  match_id: matchId,
  type: "video",
  status: "published",
  is_embeddable: true,
  title: "SC Braga 3 - 2 FC Arouca",
  video_url: "https://vsports.pt/liga/embd/liga-portugal-betclic-13-j-resumo-sc-braga-3-2-fc-arouca-134462?autostart=false",
};
const youtubeUrl = "https://www.youtube.com/watch?v=elNskBgE3Ew";
const youtubeEmbed = "https://www.youtube.com/embed/elNskBgE3Ew";

test("o cartão usa a associação explícita do resumo e o leitor oficial", () => {
  const summaries = publicMatchSummariesByMatchId([
    row,
    { ...row, match_id: "outro-jogo", type: "resumo", title: null, video_url: youtubeUrl },
    { ...row, match_id: null, video_url: youtubeUrl },
  ]);
  assert.deepEqual(Array.from(summaries), [
    [matchId, { embedUrl: row.video_url, title: row.title }],
    ["outro-jogo", { embedUrl: youtubeEmbed, title: "Resumo do jogo" }],
  ]);
});

test("os cartões omitem vídeos indisponíveis, de origem desconhecida ou sem jogo", () => {
  const summaries = publicMatchSummariesByMatchId([
    { ...row, match_id: " " },
    { ...row, status: "draft" },
    { ...row, type: "noticia" },
    { ...row, is_embeddable: false },
    { ...row, is_embeddable: null },
    { ...row, is_embeddable: undefined },
    { ...row, video_url: null },
    { ...row, video_url: "https://example.com/vsports/embd/123" },
    { ...row, video_url: "https://www.youtube.com/watch?v=elNskBgE3Ew%2Fextra" },
    { ...row, video_url: "https://www.youtube.com.invalid/watch?v=elNskBgE3Ew" },
  ]);
  assert.equal(summaries.size, 0);
});

test("duas referências para o mesmo vídeo dão um único leitor; vídeos distintos omitem só esse cartão", () => {
  const duplicate = { ...row, video_url: youtubeUrl };
  const shortLink = { ...row, video_url: "https://youtu.be/elNskBgE3Ew" };
  assert.equal(publicMatchSummariesByMatchId([duplicate, shortLink]).get(matchId)?.embedUrl, youtubeEmbed);
  for (const collision of [[row, duplicate, row], [shortLink, row, duplicate]]) {
    const result = publicMatchSummariesByMatchId([...collision, { ...row, match_id: "outro-jogo" }]);
    assert.deepEqual([...result.keys()], ["outro-jogo"]);
  }
});
