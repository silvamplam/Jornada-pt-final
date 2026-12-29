"use client";

import { useState } from "react";
import type { PublicMatchSummary } from "@/lib/public-match-summary-links";
import PublicMatchSummaryDialog from "./PublicMatchSummaryDialog";

export default function PublicChronicleVideo({summary}: {summary: PublicMatchSummary}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="chronicle-video" type="button" aria-haspopup="dialog"
        onClick={() => setOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1v14l11-7z"/></svg> Ver resumo do jogo
        <small>VSPORTS</small>
      </button>
      {open && <PublicMatchSummaryDialog summary={summary} onClose={() => setOpen(false)} />}
    </>
  );
}
