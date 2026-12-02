import { v } from "convex/values";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";

// 20 minutes: gives a worker time to finish uploading even after the route
// gave up at 240 s, plus an extra buffer for the worst-case 900 s worker run.
const DELETION_DELAY_MS = 20 * 60 * 1000;
export const MAX_ATTEMPTS = 10;
/** Rows the drain takes per run, and how many due rows one look may read to find them. */
const DUE_BATCH = 500;
const DUE_SCAN_LIMIT = 4000;

export type DeletionReason =
  | "superseded_build"
  | "superseded_edit"
  | "stale_build"
  | "stale_edit";

/**
 * Enqueue S3 deletions for the three deterministic keys of a losing build job:
 *   facelifts/<jobId>/output.splat
 *   facelifts/<jobId>/output.ply   (may not exist; harmless to delete)
 *   facelifts/<jobId>/meta.json    (may not exist; harmless to delete)
 *
 * Call this at every site where a job is abandoned:
 *   - startBuild / startEditBuild supersede a still-running predecessor
 *   - reapStaleBuilds marks a timed-out job failed
 *
 * Idempotent: any key already in the outbox is skipped, so a double-call
 * (e.g. supersede then reap on the same jobId) enqueues each key only once.
 * Never call this for jobs that might still be referenced (winners, scans).
 */
export async function enqueueJobArtifactDeletions(
  ctx: MutationCtx,
  jobId: string,
  reason: DeletionReason,
) {
  const notBefore = Date.now() + DELETION_DELAY_MS;
  const createdAt = Date.now();
  const keys = [
    `facelifts/${jobId}/output.splat`,
    `facelifts/${jobId}/output.ply`,
    `facelifts/${jobId}/meta.json`,
  ];
  for (const s3Key of keys) {
    // Skip if already in the outbox — prevents double-enqueue on the same key.
    const existing = await ctx.db
      .query("pendingDeletions")
      .withIndex("by_s3Key", (q) => q.eq("s3Key", s3Key))
      .first();
    if (existing) continue;
    await ctx.db.insert("pendingDeletions", {
      s3Key,
      reason,
      jobId,
      notBefore,
      createdAt,
      attempts: 0,
    });
  }
}

/**
 * Returns rows that are past their notBefore time and have not exhausted
 * retries. Called by the s3Drain action to discover work.
 */
export const dueRows = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    // MAX_ATTEMPTS rows are dead weight (an operator can inspect and delete them), and they are
    // skipped as the index is read, not after a take(500): 500 dead rows due first used to fill
    // every batch and hide each live row from the drain for good. The scan is still bounded.
    const live = [];
    let scanned = 0;
    for await (const row of ctx.db
      .query("pendingDeletions")
      .withIndex("by_notBefore", (q) => q.lte("notBefore", now))) {
      if (++scanned > DUE_SCAN_LIMIT) break;
      if (row.attempts >= MAX_ATTEMPTS) continue;
      live.push(row);
      if (live.length >= DUE_BATCH) break;
    }
    return live;
  },
});

/**
 * Remove rows whose S3 keys were successfully deleted.
 * The console.log in s3Drain.drain is the durable audit trail.
 */
export const markDeleted = internalMutation({
  args: { ids: v.array(v.id("pendingDeletions")) },
  handler: async (ctx, args) => {
    for (const id of args.ids) {
      await ctx.db.delete(id);
    }
  },
});

/**
 * Increment the attempt counter and record the error text for a row that
 * failed. After MAX_ATTEMPTS the row is excluded from dueRows and left for
 * manual inspection.
 */
export const recordFailure = internalMutation({
  args: { id: v.id("pendingDeletions"), lastError: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return;
    await ctx.db.patch(args.id, {
      attempts: row.attempts + 1,
      lastError: args.lastError,
    });
  },
});
