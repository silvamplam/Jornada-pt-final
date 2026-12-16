import {
  hierarchicalCompositionMediaSnapshot,
  type HierarchicalCompositionEditorial,
  type HierarchicalCompositionSlot,
  type HierarchicalCompositionSlotKey,
} from "@/lib/editorial-hierarchical-composition";
import {
  HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP as HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP,
  InterpretiveAnalysisSection,
  InterpretiveOtherGamesSection,
  PublicHierarchicalPosteriorMoments,
  type PublicHierarchicalPosteriorMomentsProps,
} from "@/components/public/PublicHierarchicalComposition";
import { PublicInlineMediaPlayer } from "@/components/public/PublicEditorialLayout";
import type { HistoricalCompositionBlockKey } from "@/lib/editorial-historical-composition-workspace";
import {
  hierarchicalEditorialImageFramingProps,
} from "@/lib/editorial-image-framing";

type HierarchicalCompositionInterpretivePreviewProps = {
  blockOrder?: HistoricalCompositionBlockKey[];
  editorial?: HierarchicalCompositionEditorial | null;
  headlineTitleColor?: string;
  slots: HierarchicalCompositionSlot[];
  zone1Title?: string;
  zone2Title?: string;
} & Omit<PublicHierarchicalPosteriorMomentsProps, "includeV13PreviewStructure">;

export { HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP };

const interpretivePreviewStyles = `
  .composition-interpretive-preview {
    display: grid;
    gap: 42px;
    width: 100%;
    max-width: 1200px;
    min-width: 0;
    box-sizing: border-box;
    margin-inline: auto;
    background: #ffffff;
    color: #10151b;
  }

  .composition-interpretive-opening {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 28px;
    min-width: 0;
  }

  .composition-interpretive-news {
    display: grid;
    grid-column: span 9;
    gap: 34px;
    min-width: 0;
  }

  .composition-interpretive-editorial {
    position: relative;
    grid-column: span 3;
    align-self: start;
    min-width: 0;
    padding-left: 24px;
    border-left: 1px solid #dfe5eb;
  }

  .composition-interpretive-editorial::before {
    display: block;
    width: 54px;
    height: 2px;
    margin-bottom: 14px;
    background: #d71920;
    content: "";
  }

  .composition-interpretive-editorial-kicker,
  .composition-interpretive-label,
  .composition-interpretive-title,
  .composition-interpretive-subtitle,
  .composition-interpretive-editorial h3,
  .composition-interpretive-editorial p {
    margin: 0;
    font-family: Arial, Helvetica, sans-serif;
  }

  .composition-interpretive-editorial-kicker {
    display: block;
    color: #10151b;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .composition-interpretive-editorial-empty {
    margin-top: 18px !important;
    color: #8a96a5;
    font-size: 12px;
    line-height: 1.5;
  }

  .composition-interpretive-editorial h3 {
    margin-top: 20px;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 25px;
    font-weight: 700;
    line-height: 1.08;
  }

  .composition-interpretive-editorial-body {
    display: grid;
    gap: 12px;
    margin-top: 18px;
  }

  .composition-interpretive-editorial-copy {
    margin: 0 !important;
    color: #3f4c5d;
    font-family: Georgia, "Times New Roman", serif !important;
    font-size: 14px;
    font-weight: 400;
    line-height: 1.62;
  }

  .composition-interpretive-editorial-signature {
    margin-top: 22px !important;
    padding-top: 12px;
    border-top: 1px solid #dfe5eb;
    color: #10151b;
    font-size: 12px;
    font-weight: 800;
  }

  .composition-interpretive-dominant {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 4fr);
    gap: 24px;
    min-width: 0;
    align-items: start;
  }

  .composition-interpretive-dominant .composition-interpretive-media {
    aspect-ratio: 3 / 2;
  }

  .composition-interpretive-dominant .composition-interpretive-copy {
    display: grid;
    align-content: start;
    gap: 10px;
    padding-top: 4px;
  }

  .composition-interpretive-dominant .composition-interpretive-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: clamp(25px, 2.37vw, 34px);
    font-weight: 700;
    line-height: 1.06;
    letter-spacing: 0;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .composition-interpretive-dominant .composition-interpretive-subtitle {
    font-size: 15px;
    line-height: 1.48;
    -webkit-line-clamp: 6;
    line-clamp: 6;
  }

  .composition-interpretive-chronicles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 22px;
    min-width: 0;
  }

  .composition-interpretive-chronicle {
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    display: grid;
    align-content: start;
    gap: 8px;
  }

  .composition-interpretive-chronicle .composition-interpretive-media {
    aspect-ratio: 16 / 9;
  }

  .composition-interpretive-chronicle .composition-interpretive-title {
    font-size: 19px;
    font-weight: 800;
    line-height: 1.12;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .composition-interpretive-chronicle .composition-interpretive-subtitle {
    color: #6d7989;
    font-size: 12.5px;
    line-height: 1.52;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-section {
    position: relative;
    min-width: 0;
    padding-top: 18px;
    border-top: 1px solid #dfe5eb;
  }

  .composition-admin-panel h2.composition-interpretive-section-heading {
    display: block;
    margin: 0 0 16px;
    color: #526173;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 18px;
    font-weight: 800;
    letter-spacing: 0;
    line-height: 1.15;
    text-transform: uppercase;
  }

  .composition-interpretive-media {
    display: block;
    overflow: hidden;
    width: 100%;
    min-width: 0;
    background: #e7ebef;
  }

  .composition-interpretive-media img,
  .composition-interpretive-media > video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .composition-interpretive-media > .public-video-embed-root {
    width: 100%;
    height: 100%;
  }

  .composition-interpretive-media-missing,
  .composition-interpretive-slot-empty {
    display: grid;
    place-items: center;
    min-height: 120px;
    color: #6d7b8c;
    font-size: 10px;
    font-weight: 800;
    text-align: center;
    text-transform: uppercase;
  }

  .composition-interpretive-label {
    color: #526173;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0;
    line-height: 1.22;
    text-transform: none;
  }

  .composition-interpretive-section .composition-interpretive-title {
    display: block;
    overflow: visible;
    text-overflow: clip;
  }

  .composition-interpretive-title {
    display: -webkit-box;
    overflow: hidden;
    color: #10151b;
    text-overflow: ellipsis;
    -webkit-box-orient: vertical;
  }

  .composition-interpretive-title a {
    color: inherit;
    text-decoration: none;
  }

  .composition-interpretive-title a:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .composition-interpretive-subtitle {
    display: -webkit-box;
    overflow: hidden;
    color: #5f6d7e;
    font-weight: 400;
    text-overflow: ellipsis;
    -webkit-box-orient: vertical;
  }


  @media (max-width: 980px) {
    .composition-interpretive-opening {
      grid-template-columns: minmax(0, 1fr);
    }

    .composition-interpretive-news,
    .composition-interpretive-editorial {
      grid-column: 1;
    }

    .composition-interpretive-editorial {
      padding-top: 24px;
      padding-left: 0;
      border-top: 1px solid #dfe5eb;
      border-left: 0;
    }
  }

  @media (max-width: 720px) {
    .composition-interpretive-dominant,
    .composition-interpretive-chronicles {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;

function PreviewMedia({ slot, slotKey }: { slot: HierarchicalCompositionSlot | null; slotKey: HierarchicalCompositionSlotKey }) {
  const inlineMedia = slotKey === "dominant_main" ? hierarchicalCompositionMediaSnapshot(slot) : null;
  const media = (
    <div className="composition-interpretive-media">
      {inlineMedia ? (
        <PublicInlineMediaPlayer
          fallbackPosterUrl={slot?.image_url_snapshot}
          fallbackTitle={slot?.title_snapshot}
          media={inlineMedia}
        />
      ) : slot?.image_url_snapshot ? (
        <img
          {...hierarchicalEditorialImageFramingProps(slotKey)}
          alt=""
          src={slot.image_url_snapshot}
        />
      ) : (
        <span className="composition-interpretive-media-missing">Imagem em falta · {slotKey}</span>
      )}
    </div>
  );

  return slot?.link_url_snapshot && !inlineMedia ? (
    <a className="composition-interpretive-media-link" href={slot.link_url_snapshot}>{media}</a>
  ) : media;
}

function PreviewNewsCopy({
  slot,
  slotKey,
  titleColor = null,
}: {
  slot: HierarchicalCompositionSlot | null;
  slotKey: HierarchicalCompositionSlotKey;
  titleColor?: string | null;
}) {
  if (!slot) {
    return <div className="composition-interpretive-slot-empty">Lugar ainda vazio · {slotKey}</div>;
  }

  return (
    <div className="composition-interpretive-copy">
      <span className="composition-interpretive-label">{slot.label_snapshot}</span>
      <h3 className="composition-interpretive-title" style={titleColor ? { color: titleColor } : undefined}>
        {slot.link_url_snapshot ? <a href={slot.link_url_snapshot}>{slot.title_snapshot}</a> : slot.title_snapshot}
      </h3>
      <p className="composition-interpretive-subtitle">{slot.subtitle_snapshot}</p>
    </div>
  );
}

export default function HierarchicalCompositionInterpretivePreview({
  blockOrder = ["opening", "zone_1", "zone_2", "video", "beyond"],
  beyondMatchdayItems,
  editorial = null,
  headlineTitleColor = "#10151B",
  matchdayNumber,
  roundupHeading,
  roundupHeadingColor,
  roundupItems,
  slots,
  videoHighlight,
  zone1Title = "Arbitragem e Reações",
  zone2Title = "Outros jogos da jornada",
}: HierarchicalCompositionInterpretivePreviewProps) {
  const slotsByKey = new Map(slots.map((slot) => [slot.slot_key, slot] as const));
  const editorialExcerpt = editorial?.excerpt?.trim() || "";
  const dominantSlot = slotsByKey.get(HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP.dominant) ?? null;
  const blockOrderIndex = (blockKey: HistoricalCompositionBlockKey) => blockOrder.indexOf(blockKey);

  return (
    <div className="composition-interpretive-preview" data-preview-only="hierarchical-interpretive-opening">
      <style>{interpretivePreviewStyles}</style>
      <section className="composition-interpretive-opening" aria-label="Abertura interpretativa da Jornada" style={{ order: blockOrderIndex("opening") }}>
        <div className="composition-interpretive-news">
          <article className="composition-interpretive-dominant" data-slot={HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP.dominant}>
            <PreviewMedia slot={dominantSlot} slotKey={HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP.dominant} />
            <PreviewNewsCopy slot={dominantSlot} slotKey={HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP.dominant} titleColor={headlineTitleColor} />
          </article>

          <div className="composition-interpretive-chronicles" aria-label="Outras três crónicas">
            {HIERARCHICAL_INTERPRETIVE_PREVIEW_SLOT_MAP.chronicles.map((slotKey) => {
              const slot = slotsByKey.get(slotKey) ?? null;
              return (
                <article className="composition-interpretive-chronicle" data-slot={slotKey} key={slotKey}>
                  <PreviewMedia slot={slot} slotKey={slotKey} />
                  <PreviewNewsCopy slot={slot} slotKey={slotKey} />
                </article>
              );
            })}
          </div>

        </div>

        <aside
          className="composition-interpretive-editorial"
          data-editorial-source="hierarchical-composition-draft"
          aria-label="Editorial da Jornada"
        >
          <span className="composition-interpretive-editorial-kicker">Editorial da Jornada</span>
          {editorial?.title?.trim() ? <h3>{editorial.title}</h3> : (
            <p className="composition-interpretive-editorial-empty">Título por preencher.</p>
          )}
          {editorialExcerpt ? (
            <div className="composition-interpretive-editorial-body">
              <p className="composition-interpretive-editorial-copy">
                {editorialExcerpt}
              </p>
            </div>
          ) : (
            <p className="composition-interpretive-editorial-empty">
              Excerto de capa por preencher.
            </p>
          )}
          {editorial?.author?.trim() ? (
            <p className="composition-interpretive-editorial-signature">{editorial.author}</p>
          ) : (
            <p className="composition-interpretive-editorial-empty">Autor por preencher.</p>
          )}
        </aside>
      </section>

      <InterpretiveAnalysisSection
        heading={zone1Title}
        order={blockOrderIndex("zone_1")}
        showEmptySlots
        slotsByKey={slotsByKey}
      />
      <InterpretiveOtherGamesSection
        heading={zone2Title}
        order={blockOrderIndex("zone_2")}
        showEmptySlots
        slotsByKey={slotsByKey}
      />

      <PublicHierarchicalPosteriorMoments
        beyondMatchdayItems={[]}
        includeV13PreviewStructure
        matchdayNumber={matchdayNumber}
        roundupHeading={roundupHeading}
        roundupHeadingColor={roundupHeadingColor}
        roundupItems={roundupItems}
        style={{ order: blockOrderIndex("video") }}
        videoHighlight={videoHighlight}
      />
      <PublicHierarchicalPosteriorMoments
        beyondMatchdayItems={beyondMatchdayItems}
        includeV13PreviewStructure
        matchdayNumber={matchdayNumber}
        roundupItems={[]}
        style={{ order: blockOrderIndex("beyond") }}
        videoHighlight={null}
      />
    </div>
  );
}
