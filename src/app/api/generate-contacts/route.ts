import { NextResponse } from "next/server";
import {
  generateSchema,
  MAX_PAGES,
  maxRequestable,
  PAGE_SIZE,
  type GenerationEvent,
  type GenerationUsage,
} from "@/features/contacts/generation";
import { searchText } from "@/features/contacts/server/places";
import {
  countKeyword,
  loadGenerationUsage,
  logGenerationCall,
} from "@/features/contacts/server/generation-usage";
import { instrumentRoute } from "@/lib/analytics/instrument";
import { track } from "@/lib/analytics/track";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { toFormatSettings, USER_SETTINGS_COLUMNS } from "@/lib/user-settings";
import { serverCan } from "@/features/account/server/permissions";
import { isStageMetadata as isShowcaseStage } from "@/features/tutorial/showcase/access";
import { showcasePlaces } from "@/features/tutorial/showcase/server/places";

export const runtime = "nodejs";
/** Three Google pages and three database calls fit easily. */
export const maxDuration = 60;

/**
 * The signed-in user, their settings, their workspace and both clients. Contacts,
 * limits and usage belong to the workspace (the owner's account, whose plan
 * pays); the admin client is filtered by that id, which the database gives.
 */
async function context() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const [{ data: row, error }, { data: workspaceId, error: workspaceError }] = await Promise.all([
    supabase
      .from("user_settings")
      .select(USER_SETTINGS_COLUMNS)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.rpc("current_workspace_id"),
  ]);
  if (error) throw error;
  if (workspaceError) throw workspaceError;
  if (!workspaceId) return null;
  return {
    supabase,
    admin: createAdminClient(),
    userId,
    workspaceId,
    settings: toFormatSettings(row),
    locale: row?.locale ?? "en",
    country: row?.country_code ?? null,
    // The showcase's stage (27.4) never calls Google: it "finds" its prepared places.
    stage: isShowcaseStage(data?.claims?.app_metadata),
  };
}

type Context = NonNullable<Awaited<ReturnType<typeof context>>>;

/** The owner always may; a worker needs contacts or cold calling to read what is left. */
async function mayUseContacts(ctx: Context, level: "view") {
  if (ctx.workspaceId === ctx.userId) return true;
  const checks = await Promise.all(
    (["contacts", "cold_calling"] as const).map((section) =>
      ctx.supabase.rpc("has_section_access", {
        _owner: ctx.workspaceId,
        _section: section,
        _level: level,
      }),
    ),
  );
  return checks.some((check) => check.data === true);
}

/** "Look for e-mails too" of the person (31.3, default on); read on its own, not with the settings. */
async function readFindEmails(ctx: Context): Promise<boolean> {
  const { data, error } = await ctx.supabase
    .from("user_settings")
    .select("generate_find_emails")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) return true;
  return data?.generate_find_emails ?? true;
}

/**
 * The new contacts of this generation that have a website go to the e-mail
 * lookup (31.3). Found by Google's place ids among the company's contacts
 * made by this request; the database checks the rights and the plan's limit.
 */
async function queueEmailLookups(ctx: Context, placeIds: string[], since: Date): Promise<number> {
  if (!placeIds.length) return 0;
  const { data: contacts, error } = await ctx.supabase
    .from("contacts")
    .select("id")
    .eq("user_id", ctx.workspaceId)
    .in("external_place_id", placeIds.slice(0, 200))
    .is("email", null)
    .not("website", "is", null)
    .gte("created_at", since.toISOString())
    .limit(200);
  if (error || !contacts?.length) return 0;
  const { data, error: queueError } = await ctx.supabase
    .rpc("contact_email_lookups_enqueue", {
      _space: ctx.workspaceId,
      _contact_ids: contacts.map((contact) => contact.id),
      _origin: "generate",
    })
    .single();
  if (queueError) {
    console.error("generate-contacts: e-mail lookup not queued", queueError.code);
    return 0;
  }
  const queued = data?.queued ?? 0;
  await track(
    "contact_emails_requested",
    {
      origin: "generate",
      requested: contacts.length,
      queued,
      limited: data?.limited ?? 0,
    },
    { userId: ctx.userId, ownerId: ctx.workspaceId, admin: ctx.admin },
  );
  return queued;
}

/** How much of the plan is left, for the form. */
export const GET = instrumentRoute("api.generateContacts.get", async () => {
  const ctx = await context();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await mayUseContacts(ctx, "view"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const [usage, findEmails] = await Promise.all([
    loadGenerationUsage(ctx.admin, ctx.workspaceId, ctx.settings),
    readFindEmails(ctx),
  ]);
  return NextResponse.json({ usage, max: maxRequestable(usage), findEmails });
});

/**
 * Searches Google Places for "<industry> <location>", page by page, until the
 * wanted number of new contacts is saved or Google has no more. Progress goes
 * back as NDJSON lines (GenerationEvent).
 */
export const POST = instrumentRoute("api.generateContacts.post", async (request: Request) => {
  const ctx = await context();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Generating is a right of its own (contacts.generate), not every editor's.
  if (
    ctx.workspaceId !== ctx.userId &&
    !(await serverCan(ctx.supabase, ctx.workspaceId, "contacts", "generate").catch(() => false))
  ) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = generateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });
  }
  const { industry, location, count } = parsed.data;
  const { supabase, admin, userId, workspaceId, settings } = ctx;
  // The switch is remembered for the next time (own settings row, through RLS).
  let findEmails = await readFindEmails(ctx);
  if (parsed.data.findEmails !== undefined && parsed.data.findEmails !== findEmails) {
    findEmails = parsed.data.findEmails;
    const { error: settingsError } = await supabase
      .from("user_settings")
      .update({ generate_find_emails: findEmails })
      .eq("user_id", userId);
    if (settingsError) console.error("generate-contacts: switch not saved", settingsError.code);
  }
  // A few seconds back, so a contact made by this request is never missed.
  const startedAt = new Date(Date.now() - 60_000);
  const placeIds: string[] = [];
  const textQuery = `${industry} ${location}`;
  // Usage is counted for the workspace; who pressed the button goes with it.
  const log = (entry: Parameters<typeof logGenerationCall>[3]) =>
    logGenerationCall(admin, userId, workspaceId, entry);
  /** One press of Generate as analytics sees it: numbers and the outcome, never the search. */
  const recordBatch = async (outcome: {
    saved: number;
    duplicates: number;
    pages: number;
    exhausted: boolean;
    errorCode?: string;
    usage?: GenerationUsage;
    emailsQueued?: number;
  }) => {
    const usageAfter = outcome.usage;
    await track(
      "contacts_generated",
      {
        requested: count,
        saved: outcome.saved,
        duplicates: outcome.duplicates,
        pages: outcome.pages,
        exhausted: outcome.exhausted,
        ok: !outcome.errorCode,
        ...(outcome.errorCode ? { error_code: outcome.errorCode } : {}),
        at_daily_cap: usageAfter ? usageAfter.daily.used >= usageAfter.daily.limit : false,
        at_monthly_cap: usageAfter ? usageAfter.monthly.used >= usageAfter.monthly.limit : false,
        find_emails: findEmails,
        ...(outcome.emailsQueued !== undefined ? { emails_queued: outcome.emailsQueued } : {}),
      },
      { userId, ownerId: workspaceId, admin },
    );
  };

  const usage = await loadGenerationUsage(admin, workspaceId, settings);
  if (count > maxRequestable(usage)) {
    await recordBatch({
      saved: 0,
      duplicates: 0,
      pages: 0,
      exhausted: false,
      errorCode: "limitReached",
      usage,
    });
    const event: GenerationEvent = { type: "error", code: "limitReached", created: 0, usage };
    return NextResponse.json(event, { status: 429 });
  }
  if (ctx.stage) return showcasePlaces(ctx, { industry, count });

  await countKeyword(admin, userId, industry);

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    console.error("generate-contacts: GOOGLE_MAPS_API_KEY is not set");
    await log({ ok: false, saved: 0, errorCode: "notConfigured" });
    await recordBatch({
      saved: 0,
      duplicates: 0,
      pages: 0,
      exhausted: false,
      errorCode: "notConfigured",
    });
    const event: GenerationEvent = { type: "error", code: "notConfigured", created: 0 };
    return NextResponse.json(event, { status: 503 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: GenerationEvent) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const freshUsage = (): Promise<GenerationUsage | undefined> =>
        loadGenerationUsage(admin, workspaceId, settings).catch(() => undefined);

      let created = 0;
      let duplicates = 0;
      let pages = 0;
      let pageToken: string | null = null;
      let exhausted = false;

      try {
        for (let page = 1; page <= MAX_PAGES && created < count; page++) {
          send({ type: "phase", phase: "searching", page, created, target: count });
          const result = await searchText({
            apiKey,
            textQuery,
            languageCode: ctx.locale,
            regionCode: ctx.country,
            // Always a full page: duplicates are skipped, and Google bills the request, not the results.
            pageSize: PAGE_SIZE,
            pageToken,
          });

          pages = page;
          if (!result.ok) {
            const { failure } = result;
            // Google's own message goes to the server log only.
            console.error(
              "generate-contacts: Google refused",
              failure.httpStatus,
              failure.googleStatus,
              failure.googleMessage,
            );
            await log({
              page,
              ok: false,
              saved: 0,
              httpStatus: failure.httpStatus,
              errorCode: failure.code,
            });
            const freshAfter = await freshUsage();
            await recordBatch({
              saved: created,
              duplicates,
              pages,
              exhausted: false,
              errorCode: failure.code,
              usage: freshAfter,
            });
            send({
              type: "error",
              code: failure.code,
              created,
              httpStatus: failure.httpStatus || undefined,
              googleMessage: failure.googleMessage || undefined,
              usage: freshAfter,
            });
            return;
          }

          send({ type: "phase", phase: "saving", page, created, target: count });
          for (const place of result.places) if (place.website) placeIds.push(place.id);
          const { data, error } = await supabase
            .rpc("import_generated_contacts", {
              _places: result.places,
              _limit: count - created,
              _country: ctx.country ?? undefined,
              // Kept on the contact for the "best industries" statistics.
              _industry: industry,
            })
            .single();
          const pageCreated = data?.created ?? 0;
          created += pageCreated;
          duplicates += data?.duplicates ?? 0;

          await log({
            page,
            ok: !error,
            saved: pageCreated,
            httpStatus: result.httpStatus,
            results: result.places.length,
            duplicates: data?.duplicates ?? 0,
            ...(error ? { errorCode: "saveFailed" } : {}),
          });
          if (error) {
            console.error("generate-contacts: import failed", error.code);
            const freshAfter = await freshUsage();
            await recordBatch({
              saved: created,
              duplicates,
              pages,
              exhausted: false,
              errorCode: "saveFailed",
              usage: freshAfter,
            });
            send({ type: "error", code: "saveFailed", created, usage: freshAfter });
            return;
          }

          pageToken = result.nextPageToken;
          if (!pageToken) {
            exhausted = created < count;
            break;
          }
        }

        const emailsQueued =
          findEmails && created > 0 ? await queueEmailLookups(ctx, placeIds, startedAt) : 0;
        const finalUsage = (await freshUsage()) ?? usage;
        await recordBatch({
          saved: created,
          duplicates,
          pages,
          exhausted,
          usage: finalUsage,
          emailsQueued,
        });
        send({
          type: "done",
          created,
          duplicates,
          exhausted,
          usage: finalUsage,
          emailsQueued,
        });
      } catch (error) {
        console.error("generate-contacts failed", error);
        await recordBatch({
          saved: created,
          duplicates,
          pages,
          exhausted: false,
          errorCode: "unknown",
        });
        send({ type: "error", code: "unknown", created });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
});
