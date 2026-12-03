import { NextResponse, type NextRequest } from "next/server";
import { isBot } from "@/features/marketing/attribution/attribution";
import { isTrackedChannel, SHORT_CODE, utmParams } from "@/features/marketing/attribution/links";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A short link of the marketing (34.3): /x/<code> counts the click (not a
 * robot's or a link preview's, nothing about who clicked) and sends the
 * visitor on to the link's page with its UTM parameters, where the first
 * touch is taken. An unknown code goes to the home page.
 */

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

async function follow(request: NextRequest, code: string, count: boolean) {
  const home = new URL("/", request.url);
  const clean = code.trim().toLowerCase();
  if (!SHORT_CODE.test(clean)) return redirect(home);
  const { data, error } = await createAdminClient().rpc("tracked_link_click", {
    _code: clean,
    _count: count,
  });
  if (error) console.error("[x] tracked link click failed", error.message);
  const link = data?.[0];
  if (!link || !isTrackedChannel(link.channel)) return redirect(home);
  const target = new URL(link.target_path, request.url);
  // Only a page of this site ("//host" would leave it).
  if (target.origin !== home.origin) return redirect(home);
  const params = utmParams({
    channel: link.channel,
    campaign: link.campaign,
    content: link.content ?? null,
    code: link.code,
  });
  // A partner's code on the short link travels on (…/x/ab12cd?kod=JANA).
  const promo = request.nextUrl.searchParams.get("kod");
  if (promo) params.set("kod", promo.slice(0, 64));
  target.search = params.toString();
  return redirect(target);
}

function redirect(url: URL) {
  return NextResponse.redirect(url, {
    status: 302,
    headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });
}

export async function GET(request: NextRequest, { params }: Params) {
  const { code } = await params;
  return follow(request, code, !isBot(request.headers.get("user-agent")));
}

/** A preview asking only for the headers is never a click. */
export async function HEAD(request: NextRequest, { params }: Params) {
  const { code } = await params;
  return follow(request, code, false);
}
