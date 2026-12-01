import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerClient, parseCookieHeader } from "@supabase/ssr";
import { fingerprint as keyedHash } from "@/features/admin/server/request-info";
import { browserOf, deviceOf } from "@/lib/analytics/device";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabasePublicKey, supabaseUrl } from "@/lib/supabase/env";
import { APP_VERSION } from "@/lib/app-version";
import type { Database } from "@/types/database";
import { createErrorCode } from "../../error-code";
import { reportPage } from "../../report";
import type { ClientErrorSource } from "../client-error";
import { errorFingerprint } from "../fingerprint";
import { isStaleServerAction, noiseRuleOf } from "../noise";
import { errorText, scrubErrorMessage, scrubStack } from "../scrub";
import { runInBackground } from "./background";
import { dispatchErrorAlert } from "./dispatch";

type Admin = SupabaseClient<Database>;

export type ServerErrorSource = "render" | "route" | "action" | "middleware" | "cron";
export type ErrorSource = ClientErrorSource | ServerErrorSource;

/** One caught error, before it is cleaned for storing. */
export type ErrorRecordInput = {
  code: string;
  source: ErrorSource;
  /** The path where it happened; ids, tokens and the query string are taken out here. */
  page: string;
  /** The route, the server action's page route or the cron job. */
  action?: string | null;
  /** The error's text ("TypeError: …"); scrubbed here. */
  message: string;
  stack?: string | null;
  digest?: string | null;
  userId: string | null;
  /** The account's e-mail: only to tell the end-to-end tests' accounts (mock e-mail). */
  email: string | null;
  userAgent: string | null;
  ip: string | null;
  viewport?: string | null;
  locale?: string | null;
  version?: string | null;
  /** For browsers: records per hour of one account / of one address anonymously. */
  limits?: { user: number; anonymous: number };
  /** Where the code ran (errorEnvironment); production when not given. */
  environment?: ErrorEnvironment;
  /** The visitor's country from Vercel's header (two letters). */
  country?: string | null;
};

export type ErrorEnvironment = "production" | "preview" | "development" | "test";

const E2E_EMAIL = /^e2e-[a-z0-9-]+@gradus\.local$/i;

/**
 * The end-to-end tests' accounts (e2e-…@gradus.local) outside production get
 * the mock e-mail: everything happens, but nothing goes to Resend.
 */
export function alertTransport(
  email: string | null,
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): "resend" | "mock" {
  return vercelEnv !== "production" && !!email && E2E_EMAIL.test(email) ? "mock" : "resend";
}

/**
 * Where an error happened (step 32.4). The local dev server and the
 * end-to-end tests write to the same database as production: Vercel's
 * environment says production or preview, a run without it is development,
 * and the tests' accounts or headers make it a test. The database turns
 * everything but production into the origin "dev" (error_origin_of).
 */
export function errorEnvironment(
  context: { email?: string | null; e2e?: boolean } = {},
  env: { vercelEnv?: string; nodeEnv?: string } = {
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
  },
): ErrorEnvironment {
  if (context.e2e || (context.email && E2E_EMAIL.test(context.email)) || env.nodeEnv === "test") {
    return "test";
  }
  if (env.vercelEnv === "production" || env.vercelEnv === "preview") return env.vercelEnv;
  return "development";
}

/** Requests of the end-to-end tests carry one of their own headers (x-gradus-e2e-…). */
export function hasE2eHeader(names: Iterable<string>): boolean {
  for (const name of names) if (name.toLowerCase().startsWith("x-gradus-e2e")) return true;
  return false;
}

/** A cron job or the payment webhook: nobody's own request, the system's. */
export function isSystemPlace(source: string, page: string): boolean {
  return source === "cron" || page.startsWith("/api/cron/") || page.startsWith("/api/stripe/webhook");
}

const COUNTRY = /^[A-Z]{2}$/;

const DIGEST = /^[A-Za-z0-9_@-]{1,64}$/;
const VERSION = /^[A-Za-z0-9._-]{1,40}$/;

/** Line breaks and other control characters: never in a subject line or a table cell. */
const CONTROL = /[\u0000-\u001f\u007f]+/g;

/** The arguments of error_event_record(): cleaned, scrubbed, fingerprinted. */
export function prepareErrorRecord(input: ErrorRecordInput) {
  const page = reportPage(input.page.replace(CONTROL, ""));
  const message = scrubErrorMessage(input.message);
  const action = input.action
    ? input.action.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, 200) || null
    : null;
  const version = input.version ?? APP_VERSION;
  return {
    _code: input.code,
    _fingerprint: errorFingerprint({ message, page, source: input.source, action }),
    _source: input.source,
    _page: page,
    _message: message,
    _action: action ?? undefined,
    _stack: scrubStack(input.stack) ?? undefined,
    _digest: input.digest && DIGEST.test(input.digest) ? input.digest : undefined,
    // Null for an anonymous error; the generated type does not know SQL null.
    _user_id: input.userId as string,
    _browser: input.userAgent ? browserOf(input.userAgent) : undefined,
    _device: input.userAgent ? deviceOf(input.userAgent) : undefined,
    _viewport: input.viewport ?? undefined,
    _locale: input.locale === "cs" || input.locale === "en" ? input.locale : undefined,
    _app_version: VERSION.test(version) ? version : undefined,
    _ip_hash: input.ip ? keyedHash("ip", input.ip) : undefined,
    _transport: alertTransport(input.email),
    _limit_user: input.limits?.user,
    _limit_anonymous: input.limits?.anonymous,
    _environment: input.environment ?? errorEnvironment({ email: input.email }),
    _origin_hint: isSystemPlace(input.source, page) ? "system" : undefined,
    _country: input.country && COUNTRY.test(input.country) ? input.country : undefined,
  };
}

export type RecordOutcome =
  { outcome: "created"; id: string } | { outcome: "duplicate" | "limited" };

/** Stores one error (error_event_record). Throws when the database refuses. */
export async function recordError(
  input: ErrorRecordInput,
  admin: Admin = createAdminClient(),
): Promise<RecordOutcome> {
  const { data, error } = await admin.rpc("error_event_record", prepareErrorRecord(input));
  if (error) throw new Error(`error_event_record: ${error.code ?? error.message}`);
  const row = data?.[0];
  if (row?.outcome === "created" && row.event_id) return { outcome: "created", id: row.event_id };
  return { outcome: row?.outcome === "limited" ? "limited" : "duplicate" };
}

/**
 * Stores a server error and e-mails it, all after the response: the person
 * never waits for it and a failure here only reaches the log.
 */
export function captureServerError(
  error: unknown,
  context: {
    source: ServerErrorSource;
    page: string;
    action?: string | null;
    userId?: string | null;
    email?: string | null;
    userAgent?: string | null;
    ip?: string | null;
  },
): void {
  if (isFrameworkSignal(error) || isServerNoise(error)) return;
  const digest = (error as { digest?: unknown } | null)?.digest;
  runInBackground("error-alerts", async () => {
    const admin = createAdminClient();
    const recorded = await recordError(
      {
        code: createErrorCode(),
        source: context.source,
        page: context.page,
        action: context.action ?? null,
        message: errorText(error),
        stack: error instanceof Error ? error.stack : null,
        digest: typeof digest === "string" ? digest : null,
        userId: context.userId ?? null,
        email: context.email ?? null,
        userAgent: context.userAgent ?? null,
        ip: context.ip ?? null,
        environment: errorEnvironment({ email: context.email ?? null }),
      },
      admin,
    );
    if (recorded.outcome === "created") await dispatchErrorAlert(recorded.id, { admin });
  });
}

/**
 * A server error that is not the app's (noise.ts): the person left before
 * the answer, an old page asked for a server action that is gone, a bot's
 * malformed address, the dev bundler.
 */
export function isServerNoise(error: unknown): boolean {
  const message = errorText(error);
  const rule = noiseRuleOf({
    message,
    stack: error instanceof Error ? error.stack : null,
    dev: process.env.NODE_ENV === "development",
  });
  // On the server only the missing server action is an old page; a chunk the
  // server itself cannot load is a broken deployment and must be recorded.
  if (rule === "staleClient") return isStaleServerAction(message);
  return rule !== null;
}

/**
 * redirect(), notFound() and the like travel as thrown errors; they are how
 * Next.js works, not failures. Neither is a request the visitor abandoned.
 */
export function isFrameworkSignal(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (
    typeof digest === "string" &&
    /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING|NEXT_PRERENDER_INTERRUPTED)/.test(
      digest,
    )
  ) {
    return true;
  }
  const name = error instanceof Error ? error.name : "";
  return name === "AbortError" || name === "ResponseAborted";
}

type RequestHeaders = Readonly<Record<string, string | string[] | undefined>>;

function header(headers: RequestHeaders, name: string): string | null {
  const value = headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

/** The signed-in user of a failed request, read from its cookies (outside the request scope). */
async function userOfRequest(
  headers: RequestHeaders,
): Promise<{ userId: string | null; email: string | null }> {
  const cookie = header(headers, "cookie");
  if (!cookie) return { userId: null, email: null };
  try {
    const supabase = createServerClient<Database>(supabaseUrl(), supabasePublicKey(), {
      cookies: {
        getAll: () =>
          parseCookieHeader(cookie).map(({ name, value }) => ({ name, value: value ?? "" })),
        setAll: () => {},
      },
    });
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    return {
      userId: typeof claims?.sub === "string" ? claims.sub : null,
      email: typeof claims?.email === "string" ? claims.email : null,
    };
  } catch {
    return { userId: null, email: null };
  }
}

/**
 * instrumentation.ts → onRequestError: a server component, route handler,
 * server action or middleware threw. Recorded and e-mailed in the background.
 */
export function captureRequestError(
  error: unknown,
  request: Readonly<{ path: string; method: string; headers: RequestHeaders }>,
  context: Readonly<{ routePath: string; routeType: "render" | "route" | "action" | "middleware" }>,
): void {
  if (isFrameworkSignal(error) || isServerNoise(error)) return;
  const digest = (error as { digest?: unknown } | null)?.digest;
  runInBackground("error-alerts", async () => {
    const { userId, email } = await userOfRequest(request.headers);
    const forwarded = header(request.headers, "x-forwarded-for")?.split(",")[0]?.trim();
    const admin = createAdminClient();
    const recorded = await recordError(
      {
        code: createErrorCode(),
        source: context.routeType,
        page: request.path,
        action: context.routePath,
        message: errorText(error),
        stack: error instanceof Error ? error.stack : null,
        digest: typeof digest === "string" ? digest : null,
        userId,
        email,
        userAgent: header(request.headers, "user-agent"),
        ip: forwarded || header(request.headers, "x-real-ip"),
        environment: errorEnvironment({ email, e2e: hasE2eHeader(Object.keys(request.headers)) }),
        country: header(request.headers, "x-vercel-ip-country"),
      },
      admin,
    );
    if (recorded.outcome === "created") await dispatchErrorAlert(recorded.id, { admin });
  });
}
