import { createHash } from "node:crypto";
import sharp from "sharp";
import { downloadEditorialResource } from "./editorial-image-download.server";
import { EDITORIAL_PREVIEW_MAX_BYTES } from "./editorial-image-preview-generator.server";
import { createImageFreezeStorage } from "./editorial-image-freeze-storage.server";
import { freezeEditorialImage, type ImageFreezeTransport } from "./editorial-image-freeze.server";
import { getSupabaseServiceConfig, writeSupabaseAdminReturning } from "./supabase";
import {
  archiveFor, canAdvance, mediaId, photoCandidates, photoPages, recordPhoto, verifiedPhoto,
  type Archive, type PhotoCandidate, type VerifiedPhoto,
} from "./liga-match-photos";
import type { Fixture } from "./liga-match-automation";
import { closingArticle, closingCandidate, closingGallery, verifyClosingBytes, type ClosingPhoto } from "./liga-finish-photo";

async function freezePhoto(match: Fixture, article: Archive, candidate: PhotoCandidate | ClosingPhoto, transport: ImageFreezeTransport) {
  const {source}=candidate;
  const decision = "credit" in candidate ? "liga-finish:"+match.id+":"+mediaId(source.url)
    : "liga-photo:" + match.id + ":" + mediaId(source.url) + (candidate.record || candidate.reviewed ? "" : ":iptc2");
  let photo: VerifiedPhoto | null = null;
  const image = await freezeEditorialImage(decision,source.url,{
    ...transport,
    async download(url) {
      const file = await transport.download(url);
      const format = url.endsWith(".webp") ? "image/webp" : "image/jpeg";
      if (file.finalUrl !== source.url) throw new Error("photo-origin");
      if (file.contentType !== format) throw new Error("photo-content-type");
      const meta = await sharp(file.bytes,{ limitInputPixels: 40000000 }).metadata();
      if (!meta.width || !meta.height || meta.width < 900 || meta.height < 500
        || meta.width < meta.height || meta.width > 2.2 * meta.height) throw new Error("photo-format");
      if ("credit" in candidate) {
        if (!verifyClosingBytes(match,article,candidate,meta.iptc)) throw new Error("photo-needs-review");
        photo={stage:"play",caption:candidate.caption};
        return file;
      }
      const {reviewed,record,proof}=candidate;
      if (reviewed) {
        if (createHash("sha256").update(file.bytes).digest("hex")!==reviewed.sha256) throw new Error("photo-mismatch");
        photo={stage:"play",caption:reviewed.caption};
      } else if (record) {
        if (meta.width!==1280 || meta.height!==720 || (record.sha256
          && createHash("sha256").update(file.bytes).digest("hex")!==record.sha256)) throw new Error("photo-mismatch");
        photo={stage:"play",caption:record.caption};
      } else photo = verifiedPhoto(match,proof,meta.iptc,meta.exif);
      if (!photo || !canAdvance(match,photo.stage,article.stage)) throw new Error("photo-needs-review");
      return file;
    },
    async bind(key,image) {
      // Bind the agency timestamp to the same immutable bytes before upload.
      const evidence=photo?.capturedAt ? {...image,capturedAt:photo.capturedAt} : image;
      await transport.bind(key,evidence);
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
  const targets = matches.filter(m => closingArticle(m) || archiveFor(m));
  const result = { looking: targets.length, changed: 0, review: 0, failed: 0 };
  if (!targets.length) return result;
  const config = storage ? null : getSupabaseServiceConfig();
  const backing=config && createImageFreezeStorage(config).transport;
  // Request the actual JPEG from this provider. Accepting negotiated web
  // renditions here can return a different image from the editorial choice.
  const transport = storage ?? (backing && {...backing,download:(url:string)=>
    url.startsWith("https://cdn.record.pt/images/")
      ? downloadEditorialResource(url,["image/jpeg"],EDITORIAL_PREVIEW_MAX_BYTES)
      : backing.download(url)});
  if (!transport) throw new Error("photo-storage-unavailable");
  // A known match feed remains usable when its front-page link disappears.
  const cover = targets.some(m=>archiveFor(m)?.stage!=="play" || !archiveFor(m)?.page?.startsWith("https://www.abola.pt/"))
    ? await read("https://www.abola.pt/").catch(() => { result.failed++; return ""; }) : "";
  const items = photoPages(cover,targets.filter(m=>m.status!=="finished"));
  await Promise.all(targets.map(async match => {
    const closing = closingArticle(match);
    const article = closing ?? archiveFor(match);
    const card = items.get(match.id);
    if (!article) return;
    try {
      if (closing) {
        const page=closingGallery(match,cover);
        const candidate=page && closingCandidate(match,page,await read(page),now);
        if (!candidate) { result.review++; return; }
        const { image,photo } = await freezePhoto(match,article,candidate,transport);
        const [row] = await write<{published:boolean}>("rpc/liga_finish_photo_v1",{
          method:"POST",body:JSON.stringify({p_match:match.id,p_round:match.matchday_id,
            p_article:article.id,p_kickoff:match.kickoff_at,p_version:article.version,
            p_label:article.label,p_title:article.closeTitle,p_previous:article.image,p_old_caption:article.caption,
            p_photo:image.publicUrl,p_source:candidate.source.url,p_caption:photo.caption,p_digest:image.sha256,p_page:page})
        });
        if (row?.published) result.changed++; else result.review++;
        return;
      }
      const approved=recordPhoto(match,article,"",now);
      const primary=card && !approved
        ? photoCandidates(match,card,await read(card.page).catch(()=>""),now) : [];
      const candidates=primary.slice(0,2);
      // A stale graphic, missing blog or rejected first candidate must not
      // disable a second verified source. Both use the same immutable store.
      const limit=candidates.length;
      for (let i=0;i<limit+1;i++) {
        if (i===limit && (match.status==="live" || match.status==="halftime")) {
          const second=recordPhoto({...match,coverage:{...match.coverage,approvedPhoto:undefined}},
            article,await read("https://www.record.pt/").catch(()=>""),now);
          if (approved || second) candidates.push(approved ?? second!);
        }
        const candidate=candidates[i];
        if (!candidate) break;
        const frozen = await freezePhoto(match,article,candidate,transport).catch(error => {
          if (error instanceof Error && error.message.startsWith("photo-")) return null;
          result.failed++;
          return null;
        });
        if (!frozen) continue;
        const { image,photo } = frozen;
        const [row] = await write<{ published: boolean }>("rpc/liga_publish_photo_v2", {
          method: "POST",
          body: JSON.stringify({ p_match: match.id, p_round: match.matchday_id, p_kickoff: match.kickoff_at,
            p_article: article.id, p_label: article.label, p_version: article.version,
            p_previous: article.image, p_old_caption: article.caption, p_photo: image.publicUrl,
            p_source: candidate.source.url, p_caption: photo.caption, p_digest: image.sha256,
            p_stage: photo.stage, p_page: candidate.source.page })
        });
        if (row?.published) result.changed++;
        else result.review++;
        return;
      }
      if (candidates.length) result.review++;
    } catch (error) {
      if (closing && error instanceof Error && error.message.startsWith("photo-")) result.review++;
      else result.failed++;
    }
  }));
  return result;
}
