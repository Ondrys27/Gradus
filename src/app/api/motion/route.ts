import { NextResponse } from "next/server";
import { z } from "zod";
import { MOTION_LEVELS, settingsMotionLevel } from "@/lib/motion-level";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * How much the app moves (35.2): `user_settings.motion_level`, read and
 * written with the user's own client (RLS: only their own row). Through the
 * server so that, until the migration of 35.2 is applied and the column
 * exists, the browser gets `stored: false` instead of a failed request in
 * its console; the browser keeps a copy of its own (and a cookie for the
 * first paint) meanwhile.
 */

const bodySchema = z.object({ level: z.enum(MOTION_LEVELS as [string, ...string[]]) });

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { supabase, userId } : null;
}

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const ctx = await session();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await ctx.supabase
    .from("user_settings")
    .select("motion_level, animations_enabled")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ level: "full", stored: false }, { headers: noStore });
  }
  // The column defaults to 'full': an account that switched "Animations" off
  // before 35.2 and has not chosen since keeps "reduced" (motion-level.ts).
  return NextResponse.json({ level: settingsMotionLevel(data), stored: true }, { headers: noStore });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const ctx = await session();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { error } = await ctx.supabase
    .from("user_settings")
    .update({ motion_level: parsed.data.level })
    .eq("user_id", ctx.userId);
  // Before the migration the browser keeps it; nothing to tell the user.
  return NextResponse.json({ stored: !error }, { headers: noStore });
}
