"use client";

import { useState } from "react";
import PublicMatchSummaryDialog from "./PublicMatchSummaryDialog";

export default function PublicChronicleVideo({title, embedUrl}: {title: string; embedUrl: string}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="chronicle-video" type="button" aria-haspopup="dialog"
        onClick={() => setOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1v14l11-7z"/></svg>
        <span>{title}</span>
      </button>
      {open && <PublicMatchSummaryDialog clip summary={{title, embedUrl}} onClose={() => setOpen(false)} />}
    </>
  );
}
