"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  classifyPublicTeamBadgeShape,
  resolvePublicTeamBadgePresentation,
  type PublicTeamBadgeContrastMode,
  type PublicTeamBadgeShape
} from "@/lib/public-team-badge";
import styles from "./PublicTeamBadge.module.css";

export type PublicTeamBadgeVariant = "compact" | "default";

type PublicTeamBadgeProps = {
  logoUrl?: string | null;
  fallbackLabel: string;
  altLabel?: string | null;
  slug?: string | null;
  variant?: PublicTeamBadgeVariant;
};

function contrastClassName(mode: PublicTeamBadgeContrastMode) {
  return mode === "light-detail" ? styles.lightDetail : "";
}

export default function PublicTeamBadge({
  logoUrl,
  fallbackLabel,
  altLabel,
  slug,
  variant = "default"
}: PublicTeamBadgeProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [logoShape, setLogoShape] = useState<PublicTeamBadgeShape>("balanced");
  const image = useRef<HTMLImageElement>(null);
  const presentation = resolvePublicTeamBadgePresentation(logoUrl, slug, failedUrl, variant === "compact");
  const exactAlt = altLabel?.trim() || fallbackLabel.trim();
  const showImage = presentation.kind === "image" && presentation.logoUrl !== failedUrl;
  const rootClassName = `${styles.root} ${styles[variant]}`;

  useEffect(() => {
    // A cached failure can predate hydration. Retry the original without looping.
    const element = image.current;
    setFailedUrl(element?.complete && element.currentSrc && !element.naturalWidth
      ? element.getAttribute("src")
      : null);
    // A cached image may have finished loading before React attached onLoad.
    setLogoShape(element?.complete
      ? classifyPublicTeamBadgeShape(element.naturalWidth, element.naturalHeight)
      : "balanced");
  }, [logoUrl, variant]);

  return (
    <span
      className={rootClassName}
      data-logo-shape={logoShape}
      data-logo-url={logoUrl ?? ""}
      data-public-team-badge="true"
      data-team-slug={slug ?? ""}
    >
      {showImage ? (
        <img
          ref={image}
          alt={exactAlt}
          title={exactAlt}
          className={`${styles.image} ${contrastClassName(presentation.contrastMode)}`}
          src={presentation.logoUrl}
          style={{ "--public-team-badge-optical-scale": presentation.opticalScale } as CSSProperties}
          onError={() => setFailedUrl(presentation.logoUrl)}
          onLoad={(event) => {
            setLogoShape(classifyPublicTeamBadgeShape(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight));
          }}
        />
      ) : (
        <span className={styles.fallback} title={exactAlt}>{fallbackLabel}</span>
      )}
    </span>
  );
}
