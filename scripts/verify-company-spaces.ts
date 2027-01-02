/**
 * Checks two companies of one owner against the real database, through RLS,
 * with the public key and each account's own token (38.1, K38):
 *
 *   bun scripts/verify-company-spaces.ts
 *
 * Throw-away accounts e2e-…@gradus.local: an owner with an added company,
 * a worker of the added company and a stranger. The secret key only makes
 * the accounts, the company's technical account (as the server does) and the
 * worker record, and removes everything at the end.
 *
 * Verified:
 *   1. the active company follows x-gradus-space only for a member
 *   2. search (global_search) returns only the active company's records
 *   3. a worker of the added company sees its contacts, never the original's
 *   4. a stranger sees neither
 *   5. space_can_create counts the companies against the cap
 */
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { spaceAccountEmail } from "../src/features/account/create-space";

type Db = SupabaseClient<Database>;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !publicKey || !secretKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, the publishable key or the secret key.");
  process.exit(2);
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const admin: Db = createClient<Database>(url, secretKey, { auth: noSession });

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ok    ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${name}`, detail ?? "");
  }
}

type Person = { id: string; email: string; password: string };
const made: string[] = [];

async function person(label: string): Promise<Person> {
  const email = `e2e-k38-${label}-${randomUUID().slice(0, 8)}@gradus.local`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { locale: "cs" },
  });
  if (error || !data.user) throw error ?? new Error("createUser returned no user");
  made.push(data.user.id);
  const beta = await admin.rpc("grant_beta_plan", { _user_id: data.user.id });
  if (beta.error) throw beta.error;
  return { id: data.user.id, email, password };
}

/** A client of the person with the active company in the header, like the app. */
async function as(who: Person, space?: string): Promise<Db> {
  const client = createClient<Database>(url!, publicKey!, {
    auth: noSession,
    global: { headers: space ? { "x-gradus-space": space } : {} },
  });
  const { error } = await client.auth.signInWithPassword({ email: who.email, password: who.password });
  if (error) throw error;
  return client;
}

async function main() {
  const owner = await person("owner");
  const worker = await person("worker");
  const stranger = await person("stranger");

  // The added company, exactly as createSpace() on the server makes it.
  const spaceId = randomUUID();
  const space = await admin.auth.admin.createUser({
    id: spaceId,
    email: spaceAccountEmail(spaceId),
    email_confirm: true,
    ban_duration: "876000h",
    user_metadata: { locale: "cs" },
    app_metadata: { gradus_space: true },
  });
  if (space.error) throw space.error;
  made.unshift(spaceId);
  const finished = await admin.rpc("space_create_finish", {
    _space: spaceId,
    _person: owner.id,
    _name: "K38 Druhá firma",
    _industry: null as unknown as string,
    _currency: "CZK",
    _locale: "cs",
  });
  if (finished.error) throw finished.error;

  const ownerP = await as(owner, owner.id);
  const ownerT = await as(owner, spaceId);

  console.log("1. active company");
  const p = await ownerP.rpc("current_workspace_id");
  const t = await ownerT.rpc("current_workspace_id");
  check("owner in the original company", p.data === owner.id, p);
  check("owner in the added company", t.data === spaceId, t);
  const spaces = await ownerP.rpc("my_spaces");
  check(
    "my_spaces lists both companies",
    Boolean(spaces.data?.some((row) => row.space_id === owner.id) && spaces.data?.some((row) => row.space_id === spaceId)),
    spaces,
  );
  const strangerInT = await as(stranger, spaceId);
  const foreign = await strangerInT.rpc("current_workspace_id");
  check("a stranger's header is ignored", foreign.data === stranger.id, foreign);

  const tag = `K38${randomUUID().slice(0, 6)}`;
  const inP = await ownerP.from("contacts").insert({ user_id: owner.id, company_name: `${tag} Původní` }).select("id").single();
  const inT = await ownerT.from("contacts").insert({ user_id: spaceId, company_name: `${tag} Přidaná` }).select("id").single();
  if (inP.error || inT.error) throw inP.error ?? inT.error;

  console.log("2. search");
  for (const [label, client, mine, other] of [
    ["original", ownerP, inP.data.id, inT.data.id],
    ["added", ownerT, inT.data.id, inP.data.id],
  ] as const) {
    const found = await client.rpc("global_search", { _query: tag, _limit: 20 });
    const ids = (found.data ?? []).map((row) => row.id);
    check(`search in the ${label} company finds its contact`, ids.includes(mine), found.error ?? ids);
    check(`search in the ${label} company never finds the other's`, !ids.includes(other), ids);
  }

  console.log("3. worker of the added company");
  const record = await admin
    .from("workers")
    .insert({ owner_id: spaceId, user_id: worker.id, name: "K38 Pracovník", email: worker.email, status: "active" })
    .select("id")
    .single();
  if (record.error) throw record.error;
  const grant = await admin
    .from("worker_permission_grants")
    .insert({ owner_id: spaceId, worker_id: record.data.id, section: "contacts", action: "view", allowed: true });
  if (grant.error) throw grant.error;
  const workerT = await as(worker, spaceId);
  const seen = await workerT.from("contacts").select("id, user_id").in("id", [inP.data.id, inT.data.id]);
  const seenIds = (seen.data ?? []).map((row) => row.id);
  check("sees the added company's contact", seenIds.includes(inT.data.id), seen.error ?? seenIds);
  check("never sees the original company's contact", !seenIds.includes(inP.data.id), seenIds);
  const workerP = await as(worker, owner.id);
  const header = await workerP.rpc("current_workspace_id");
  check("cannot switch into the original company by header", header.data !== owner.id, header);
  const direct = await workerP.from("contacts").select("id").eq("user_id", owner.id);
  check("a direct query for the original company returns nothing", (direct.data ?? []).length === 0, direct);
  const workerSearch = await workerT.rpc("global_search", { _query: tag, _limit: 20 });
  const workerIds = (workerSearch.data ?? []).map((row) => row.id);
  check("search never finds the original company's contact", !workerIds.includes(inP.data.id), workerIds);

  console.log("4. stranger");
  const strangerOwn = await as(stranger);
  const none = await strangerOwn.from("contacts").select("id").in("id", [inP.data.id, inT.data.id]);
  check("sees neither company", (none.data ?? []).length === 0, none);
  const write = await strangerOwn.from("contacts").insert({ user_id: spaceId, company_name: `${tag} Cizí` }).select("id");
  check("cannot write into the added company", Boolean(write.error) || (write.data ?? []).length === 0, write);

  console.log("5. cap");
  const can = await ownerP.rpc("space_can_create");
  const row = can.data?.[0];
  check("space_can_create counts two companies", row?.owned === 2, can);
  check("the cap is a positive number", typeof row?.cap === "number" && row.cap > 0, can);
  const workerCan = await workerT.rpc("space_can_create");
  check("a worker's own count is one", workerCan.data?.[0]?.owned === 1, workerCan);

  for (const client of [ownerP, ownerT, strangerInT, workerT, workerP, strangerOwn]) await client.auth.signOut();
}

try {
  await main();
} catch (error) {
  failures += 1;
  console.error("  FAIL  setup", error);
} finally {
  for (const id of made) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && !/not.?found/i.test(error.message)) console.error("  cleanup", id, error.message);
  }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
