import { NextResponse } from "next/server";
import { switchSpace } from "@/features/account/server/switch-space";
import { instrumentRoute } from "@/lib/analytics/instrument";
import { loginUrlFor, safeNextPath } from "@/lib/auth/routes";
import { APP_HOME_PATH } from "@/lib/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * /app/prostor/<space>: a link into one company (from an e-mail, a bookmark).
 * Switches to it and opens the dashboard there (or `?next=`, a page inside
 * the app, e.g. the chat e-mail opens Messages); a company the account is not
 * in (or that does not exist) is a plain 404, so the address tells nobody
 * anything. `?via=all` marks a record opened from "All companies" (36.6).
 */
export const GET = instrumentRoute(
  "app.space.link",
  async (request: Request, context: { params: Promise<{ space: string }> }) => {
    const { space } = await context.params;
    const url = new URL(request.url);
    const result = await switchSpace(space, url.searchParams.get("via") === "all" ? "all_spaces" : "link");
    if (result === "unauthenticated") {
      return NextResponse.redirect(new URL(loginUrlFor(url.pathname + url.search, "cs"), url));
    }
    if (result === "notFound") {
      return new NextResponse("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    const next = url.searchParams.get("next");
    const target = next ? safeNextPath(next) : APP_HOME_PATH;
    return NextResponse.redirect(new URL(target, url), { headers: { "Cache-Control": "no-store" } });
  },
);
