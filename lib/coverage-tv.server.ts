import "server-only";
import { revalidateTag } from "next/cache";
import { planCoverageTv, type TvBatch } from "./coverage-tv";
import { writeSupabaseAdminReturning } from "./supabase";

// Only an authenticated desk action or the existing private runner can enter here.
// A TV failure must never turn a successful editorial decision into a failed save.
export async function syncCoverageTv(hours:3|24|72, target:string|string[]|null = null) {
  try {
    const selection = Array.isArray(target);
    const rpc = selection ? "rpc/coverage_tv_selection_v1" : "rpc/coverage_tv_batch_v1";
    const params = selection ? {p_ids:target} : {p_hours:hours, p_match:target};
    const [batch] = await writeSupabaseAdminReturning<TvBatch>(rpc, {
      method:"POST", body:JSON.stringify(params), signal:AbortSignal.timeout(4500),
    });
    if (!batch?.fixtures.length) return 0;
    const items = await planCoverageTv(batch);
    if (!items.length) return 0;
    const changed = await writeSupabaseAdminReturning<{id:string}>("rpc/apply_coverage_tv_v1", {
      method:"POST", body:JSON.stringify({p_items:items}), signal:AbortSignal.timeout(6000),
    });
    if (changed.length) revalidateTag("match-coverage");
    return changed.length;
  } catch {
    console.warn("jornada.coverage.tv_pending");
    return null;
  }
}
