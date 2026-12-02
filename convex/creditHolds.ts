import { mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { currentMonthKey } from "./lib/freeGen";

// One creditHolds row per spent generation entitlement, keyed on the build's
// jobId. consumeGeneration still decrements the balance up front — that
// decrement *is* the reservation, so concurrent requests can't double-spend —
// and records the hold. The hold is what lets a build that never produced a
// head give the entitlement back:
//   completeBuild            → commit   (the user got their head)
//   failBuild                → release  (upstream failed)
//   startBuild supersedes    → release  (a newer build replaced a still-running one)
//   reapStaleBuilds (cron)   → release  (the after() callback died mid-build)
// Settling is idempotent: a hold moves out of "held" exactly once.

type Outcome = "committed" | "released";
/** Why a hold was settled. Superseded = the user started another build (not a failure). */
export type SettleReason = "completed" | "failed" | "superseded" | "stale";

export async function settleHoldByJobId(ctx: MutationCtx, jobId: string, outcome: Outcome, reason?: SettleReason) {
  // (Not .unique(): a jobId charged twice before consumeGeneration refused repeats left two
  // rows, and .unique() then threw for that job everywhere: its completion rolled back and the
  // stale-build reaper failed for every user. Every held row of the job is settled alike.)
  const held = (await ctx.db
    .query("creditHolds")
    .withIndex("by_job_id", (q) => q.eq("jobId", jobId))
    .take(10)).filter((h) => h.status === "held");
  if (held.length === 0) return { applied: false as const };

  for (const hold of held) {
    if (outcome === "released") {
      const user = await ctx.db.get(hold.userId);
      if (user) {
        if (hold.path === "paid") {
          await ctx.db.patch(user._id, { credits: user.credits + 1 });
        } else if (
          // A free generation only goes back into the month it was taken from (and only while that
          // is still the user's current month): a stale month bucket already reads as zero used
          // (see lib/freeGen.ts), and a hold taken last month must not refund this month's.
          currentMonthKey(hold.createdAt) === currentMonthKey() &&
          user.freeGenMonthKey === currentMonthKey() &&
          (user.freeGenUsedInMonth ?? 0) > 0
        ) {
          await ctx.db.patch(user._id, { freeGenUsedInMonth: (user.freeGenUsedInMonth ?? 0) - 1 });
        }
      }
    }
    await ctx.db.patch(hold._id, { status: outcome, settledAt: Date.now(), ...(reason ? { settleReason: reason } : {}) });
    console.log(JSON.stringify({ svc: "convex", event: "hold.settled", jobId, outcome, reason, path: hold.path, ms: Date.now() - hold.createdAt }));
  }
  return { applied: true as const };
}

/**
 * Whether a jobId belongs to another user: one with a hold or a recorded facelift that is
 * not the caller's. Job ids name S3 folders (facelifts/<jobId>/) and holds, so a build started
 * on someone else's id could release their hold, queue their files for deletion, or claim
 * their head as its own.
 */
export async function isJobForeign(ctx: Pick<QueryCtx, "db">, tokenIdentifier: string, jobId: string): Promise<boolean> {
  const user = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
  const holds = await ctx.db
    .query("creditHolds")
    .withIndex("by_job_id", (q) => q.eq("jobId", jobId))
    .take(10);
  if (holds.some((h) => h.userId !== user?._id)) return true;
  const facelifts = await ctx.db
    .query("facelifts")
    .withIndex("by_job_id", (q) => q.eq("jobId", jobId))
    .take(10);
  return facelifts.some((f) => f.userId !== tokenIdentifier);
}
export async function assertJobNotForeign(ctx: Pick<QueryCtx, "db">, tokenIdentifier: string, jobId: string) {
  if (await isJobForeign(ctx, tokenIdentifier, jobId)) throw new Error("Job belongs to another user");
}

/** The job named by a key inside a facelift job folder (facelifts/<jobId>/…), if it is one. */
export function faceliftJobOf(key: string | undefined): string | undefined {
  return key === undefined ? undefined : /^facelifts\/([^/]+)\//.exec(key)?.[1];
}

/** Refuses any key inside another user's facelift job folder (see assertJobNotForeign). */
export async function assertFaceliftKeysNotForeign(ctx: Pick<QueryCtx, "db">, tokenIdentifier: string, keys: (string | undefined)[]) {
  const jobs = new Set(keys.map(faceliftJobOf).filter((job): job is string => job !== undefined));
  for (const job of jobs) await assertJobNotForeign(ctx, tokenIdentifier, job);
}

async function settleOwnedHold(ctx: MutationCtx, jobId: string, outcome: Outcome, reason: SettleReason) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
  const user = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
  if (!user) throw new Error("Not found");
  const holds = await ctx.db
    .query("creditHolds")
    .withIndex("by_job_id", (q) => q.eq("jobId", jobId))
    .take(10);
  if (holds.length === 0 || holds.some((h) => h.userId !== user._id)) return { applied: false as const };
  // While one of the caller's projects is running this job, only the build itself settles its
  // hold (completeBuild commits, failBuild releases): a client that released it mid-build would
  // get its credit back and still be given the head.
  if (outcome === "released") {
    const running = await ctx.db
      .query("projects")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .take(500);
    if (running.some((p) =>
      (p.buildStatus === "building" && p.buildJobId === jobId) ||
      (p.editBuildStatus === "building" && p.editBuildJobId === jobId))) {
      return { applied: false as const };
    }
  }
  return settleHoldByJobId(ctx, jobId, outcome, reason);
}

/** Sync-path success: the caller got a head, keep the charge. */
export const commit = mutation({
  args: { jobId: v.string() },
  handler: (ctx, args) => settleOwnedHold(ctx, args.jobId, "committed", "completed"),
});

/** Sync-path failure (or startBuild rejected after the charge): give it back. */
export const release = mutation({
  args: { jobId: v.string() },
  handler: (ctx, args) => settleOwnedHold(ctx, args.jobId, "released", "failed"),
});
