import { z } from "zod";

/** Contacts sent to the lookup at once (the database refuses more). */
export const MAX_LOOKUP_REQUEST = 500;

export const lookupRequestSchema = z.object({
  contactIds: z.array(z.string().uuid()).min(1).max(MAX_LOOKUP_REQUEST),
  origin: z.enum(["manual", "bulk"]),
});
export type LookupRequest = z.infer<typeof lookupRequestSchema>;

/** The company's batches with work left or just ended: "looking for e-mails… 12 of 40". */
export type LookupProgress = { total: number; done: number; found: number };

export type LookupRequestResult =
  | { ok: true; queued: number; skipped: number; limited: number; progress: LookupProgress }
  | { ok: false; code: "forbidden" | "readOnly" | "invalid" | "unknown" };

/** A batch that ended in the last two minutes (and nothing waits). */
export function isFinished(
  progress: LookupProgress | null | undefined,
): progress is LookupProgress {
  return !!progress && progress.total > 0 && progress.done >= progress.total;
}

/** Running while some job of a batch waits. */
export function isRunning(progress: LookupProgress | null | undefined): boolean {
  return !!progress && progress.total > 0 && progress.done < progress.total;
}

/** Where an address came from, as the contact keeps it. */
export type EmailSource = "web";
export type EmailConfidence = "high" | "medium" | "low";

export function isWebEmail(source: string | null | undefined): source is EmailSource {
  return source === "web";
}
