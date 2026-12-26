import { NextResponse } from "next/server";
import { isArticleClassificationKey } from "@/lib/editorial-classifications";
import { readMesaSourceBatch } from "@/lib/redacao-automatica/newsroom-mesa-window";
import { readMesaArchiveBatch } from "@/lib/redacao-automatica/newsroom-mesa-archive-read-model";
import { MESA_WINDOW_SIZE, validMesaIds } from "@/lib/redacao-automatica/newsroom-mesa-window-contract";

const headers = { "Cache-Control": "private, no-store" };

// /api/admin is protected by middleware. Accept only a bounded list of identifiers,
// never a client-provided database expression or a new offset into a changing list.
export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  const { view, sourceCode, filter, ids } = input ?? {};
  if ((view !== "new" && view !== "published" && view !== "archive")
    || (sourceCode !== null && (typeof sourceCode !== "string" || !sourceCode || sourceCode.length > 128))
    || (filter !== "all" && filter !== "unclassified" && !isArticleClassificationKey(filter))
    || !Array.isArray(ids) || !ids.length || ids.length > MESA_WINDOW_SIZE || !validMesaIds(ids)) {
    return NextResponse.json({ ok: false }, { status: 400, headers });
  }
  try {
    const spec = { view, filter, sourceCode };
    const items = view === "archive"
      ? await readMesaArchiveBatch(spec, ids)
      : await readMesaSourceBatch(spec, ids);
    return NextResponse.json({ ok: true, items }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502, headers });
  }
}
