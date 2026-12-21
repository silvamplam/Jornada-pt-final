import sharp from "sharp";
import { createImageFreezeStorage } from "./editorial-image-freeze-storage.server";
import { freezeEditorialImage, type ImageFreezeTransport } from "./editorial-image-freeze.server";
import { getSupabaseServiceConfig, writeSupabaseAdminReturning } from "./supabase";
import {
  archiveFor, canAdvance, mediaId, photoCandidates, photoPages, verifiedPhoto,
  type Archive, type PhotoCandidate, type VerifiedPhoto,
} from "./liga-match-photos";
import type { Fixture } from "./liga-match-automation";

async function freezePhoto(match: Fixture, article: Archive, {source,proof}: PhotoCandidate, transport: ImageFreezeTransport) {
  const decision = "liga-photo:" + match.id + ":" + mediaId(source.url);
  let photo: VerifiedPhoto | null = null;
  const image = await freezeEditorialImage(decision,source.url,{
    ...transport,
    async download(url) {
      const file = await transport.download(url);
      const format = url.endsWith(".webp") ? "image/webp" : "image/jpeg";
      if (file.finalUrl !== source.url || file.contentType !== format) throw new Error("photo-origin");
      const meta = await sharp(file.bytes,{ limitInputPixels: 40000000 }).metadata();
      if (!meta.width || !meta.height || meta.width < 900 || meta.height < 500
        || meta.width < meta.height || meta.width > 2.2 * meta.height) throw new Error("photo-format");
      photo = verifiedPhoto(match,proof,meta.iptc);
      if (!photo || !canAdvance(match,photo.stage,article.stage)) throw new Error("photo-needs-review");
      return file;
    },
    async claim(key, url) {
      const claimed = await transport.claim(key,url);
      if (!claimed.owned) throw new Error("photo-already-reviewed");
      return claimed;
    }
  });
  if (!photo) throw new Error("photo-needs-review");
  return { image, photo:photo as VerifiedPhoto };
}

export async function publishLivePhotos(matches: Fixture[], read: (url: string) => Promise<string>, now: Date,
  storage?: ImageFreezeTransport, write = writeSupabaseAdminReturning) {
  const targets = matches.filter(m => archiveFor(m));
  const result = { looking: targets.length, changed: 0, review: 0, failed: 0 };
  if (!targets.length) return result;
  const config = storage ? null : getSupabaseServiceConfig();
  const transport = storage ?? (config && createImageFreezeStorage(config).transport);
  if (!transport) throw new Error("photo-storage-unavailable");
  // A known match feed remains usable when its front-page link disappears.
  const cover = await read("https://www.abola.pt/").catch(() => { result.failed++; return ""; });
  const items = photoPages(cover,targets);
  await Promise.all(targets.map(async match => {
    const article = archiveFor(match);
    const card = items.get(match.id);
    if (!article || !card) return;
    try {
      const candidates = photoCandidates(match,card,await read(card.page),now);
      // Bound the cost even if a single post contains an entire photo gallery.
      for (const candidate of candidates.slice(0,2)) {
        const frozen = await freezePhoto(match,article,candidate,transport).catch(error => {
          if (error instanceof Error && error.message.startsWith("photo-")) return null;
          throw error;
        });
        if (!frozen) continue;
        const { image,photo } = frozen;
        const [row] = await write<{ published: boolean }>("rpc/liga_publish_photo_v2", {
          method: "POST",
          body: JSON.stringify({ p_match: match.id, p_round: match.matchday_id, p_kickoff: match.kickoff_at,
            p_article: article.id, p_label: article.label, p_version: article.version,
            p_previous: article.image, p_old_caption: article.caption, p_photo: image.publicUrl,
            p_source: candidate.source.url, p_caption: photo.caption, p_digest: image.sha256,
            p_stage: photo.stage, p_page: card.page })
        });
        if (row?.published) result.changed++;
        else result.review++;
        return;
      }
      if (candidates.length) result.review++;
    } catch { result.failed++; }
  }));
  return result;
}
