import sharp from "sharp";
import { createImageFreezeStorage } from "./editorial-image-freeze-storage.server";
import { freezeEditorialImage } from "./editorial-image-freeze.server";
import { getSupabaseServiceConfig, writeSupabaseAdminReturning } from "./supabase";
import { archiveFor, livePhotoSources, livePhotoProof, photoCaption } from "./liga-match-photos";
import type { Fixture } from "./liga-match-automation";

export async function publishLivePhotos(matches: Fixture[], read: (url: string) => Promise<string>, now: Date) {
  const targets = matches.filter(m => m.status !== "scheduled" && archiveFor(m));
  const result = { looking: targets.length, changed: 0, review: 0, failed: 0 };
  if (!targets.length) return result;
  const config = getSupabaseServiceConfig();
  if (!config) throw new Error("photo-storage-unavailable");
  const storage = createImageFreezeStorage(config);
  const items = livePhotoSources(await read("https://www.abola.pt/"),targets);
  await Promise.all(targets.map(async match => {
    const article = archiveFor(match);
    const candidates = items.get(match.id);
    if (!article || !candidates?.size) return;
    if (candidates.size !== 1) { result.review++; return; }
    const [source] = candidates.values();
    try {
      const proof = livePhotoProof(match,source,await read(source.page),now);
      if (!proof) { result.review++; return; }
      const mediaId = source.url.substring(source.url.lastIndexOf("/")+1).split(".")[0];
      const decision = "liga-photo:" + match.id + ":" + mediaId;
      let caption: string | null = null;
      const image = await freezeEditorialImage(decision,source.url,{
        ...storage.transport,
        async download(url) {
          const file = await storage.transport.download(url);
          if (file.finalUrl !== source.url || file.contentType !== "image/jpeg") throw new Error("photo-origin");
          const meta = await sharp(file.bytes,{ limitInputPixels: 40000000 }).metadata();
          if (!meta.width || !meta.height || meta.width < 900 || meta.height < 500
            || meta.width < meta.height || meta.width > 2.2 * meta.height) throw new Error("photo-format");
          caption = photoCaption(match,proof,meta.iptc);
          if (!caption) throw new Error("photo-needs-review");
          return file;
        },
        async claim(key, url) {
          const claimed = await storage.transport.claim(key,url);
          // Never re-download or promote a different original on a retry.
          if (!claimed.owned) throw new Error("photo-already-reviewed");
          return claimed;
        }
      });
      if (!caption) { result.review++; return; }
      const [row] = await writeSupabaseAdminReturning<{ published: boolean }>("rpc/liga_publish_photo_v1", {
        method: "POST",
        body: JSON.stringify({ p_match: match.id, p_round: match.matchday_id, p_kickoff: match.kickoff_at,
          p_article: article.id, p_label: article.label, p_version: article.version,
          p_previous: article.image, p_old_caption: article.caption, p_photo: image.publicUrl,
          p_source: source.url, p_caption: caption, p_digest: image.sha256 })
      });
      if (row?.published) result.changed++;
      else result.review++;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("photo-")) result.review++;
      else result.failed++;
    }
  }));
  return result;
}
