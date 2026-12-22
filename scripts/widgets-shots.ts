/**
 * Pictures and measurements of every widget (37), into docs/widgety/<app|admin>/
 * and docs/widgety/<app|admin>.json. For each widget at each of its sizes: an
 * empty account, plenty of data (long names, big numbers), failing data, in a
 * dark and a light theme on a desktop and a phone (see snapshot-matrix.ts).
 * A board of all widgets of one size is shot per combination; every widget is
 * measured in the page: content taller or wider than its frame (cut off),
 * parts outside the frame, text below 10 px, a page that scrolls sideways.
 * Makes throw-away accounts (e2e-…@gradus.local) and removes them again.
 * Needs the dev server on :3000 (or SHOT_BASE_URL).
 *
 *   bun scripts/widgets-shots.ts app [widgetKey]
 *   bun scripts/widgets-shots.ts admin [widgetKey]
 *   SHOT_COMBO=error  only the combinations starting so (the report keeps the rest); SHOT_ISSUES=<dir> close-ups of the widgets with a problem
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN_WIDGETS, type AdminWidgetMeta } from "../src/features/admin/dashboard/catalog";
import { WIDGETS, type WidgetMeta } from "../src/features/dashboard/widgets/catalog";
import { withPositions, type WidgetSize } from "../src/features/widgets/grid";
import {
  ADMIN_COMBOS,
  APP_COMBOS,
  SNAPSHOT_SIZES,
  WORKER_COMBOS,
  snapshotFile,
  type SnapshotCombo,
  type SnapshotKind,
  type SnapshotReport,
  type SnapshotState,
  type SnapshotTheme,
  type SnapshotWidth,
} from "../src/features/widgets/snapshot-matrix";
import type { Json } from "../src/types/database";
import { admin, createAccount, deleteAccount, signIn, type Account } from "../tests/e2e/support/accounts";
import { exact, text } from "../tests/e2e/support/i18n";
import { totp } from "../tests/e2e/support/totp";

const ROOT = process.cwd();
const BASE_URL = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const kind: SnapshotKind = process.argv[2] === "admin" ? "admin" : "app";
const onlyKey = process.argv[3];
const L = "cs" as const;

const DAY = 86_400_000;
const iso = (offsetDays: number, hour = 9, minute = 0) => {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return new Date(d.getTime() + offsetDays * DAY).toISOString();
};
const day = (offsetDays: number) => iso(offsetDays).slice(0, 10);

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1400);
}

async function seedData(owner: Account) {
  const db = admin();
  const uid = owner.id;
  const fail = (label: string, error: unknown) => {
    if (error) throw new Error(`${label}: ${JSON.stringify(error)}`);
  };

  const contacts = await db
    .from("contacts")
    .insert(
      [
        ["Novák & syn", "Petr", "Novák"],
        ["Kavárna Slunce", "Jana", "Svobodová"],
        ["Truhlářství Dřevo", "Karel", "Dvořák"],
        ["Fit studio Pohyb", "Lucie", "Horáková"],
        ["Pekárna U lípy", "Tomáš", "Král"],
      ].map(([company_name, first_name, last_name]) => ({ user_id: uid, company_name, first_name, last_name })),
    )
    .select("id");
  fail("contacts", contacts.error);
  const contactIds = (contacts.data ?? []).map((row) => row.id);

  const stages = await db.from("pipeline_stages").select("id, is_won, is_lost, position").eq("user_id", uid).order("position");
  fail("stages", stages.error);
  const open = (stages.data ?? []).filter((s) => !s.is_won && !s.is_lost);
  const won = (stages.data ?? []).find((s) => s.is_won);
  const lost = (stages.data ?? []).find((s) => s.is_lost);
  const stage = (index: number) => open[Math.min(index, open.length - 1)]?.id ?? open[0].id;

  const deals = await db
    .from("deals")
    .insert([
      { user_id: uid, title: "Web pro Nováka", value: 48000, stage_id: stage(0), contact_id: contactIds[0], expected_close_date: day(-3) },
      { user_id: uid, title: "Rebranding kavárny", value: 26000, stage_id: stage(1), contact_id: contactIds[1], expected_close_date: day(12) },
      { user_id: uid, title: "E-shop truhlářství", value: 120000, stage_id: stage(2), contact_id: contactIds[2], expected_close_date: day(20) },
      { user_id: uid, title: "Letáky fit studia", value: 9000, stage_id: stage(3), contact_id: contactIds[3], expected_close_date: day(5) },
      { user_id: uid, title: "Logo pekárny", value: 15000, stage_id: won?.id ?? stage(0), contact_id: contactIds[4], won_at: iso(-20) },
      { user_id: uid, title: "Fotky pro realitku", value: 7000, stage_id: won?.id ?? stage(0), won_at: iso(-40) },
      { user_id: uid, title: "Katalog nábytku", value: 30000, stage_id: lost?.id ?? stage(0), lost_at: iso(-30) },
    ])
    .select("id");
  fail("deals", deals.error);
  const dealIds = (deals.data ?? []).map((row) => row.id);

  fail(
    "crm_tasks",
    (
      await db.from("crm_tasks").insert([
        { user_id: uid, title: "Zavolat Novákovi kvůli nabídce", due_at: iso(-2, 10), deal_id: dealIds[0] },
        { user_id: uid, title: "Poslat návrh loga", due_at: iso(-1, 15), deal_id: dealIds[1] },
        { user_id: uid, title: "Připravit cenovou kalkulaci", due_at: iso(0, 14), deal_id: dealIds[2] },
        { user_id: uid, title: "Schůzka s Horákovou", due_at: iso(1, 9), contact_id: contactIds[3] },
      ])
    ).error,
  );

  fail(
    "calendar_events",
    (
      await db.from("calendar_events").insert([
        { user_id: uid, title: "Schůzka: Novák & syn", kind: "meeting", all_day: false, starts_at: iso(0, 13), ends_at: iso(0, 14) },
        { user_id: uid, title: "Prezentace rebrandingu", kind: "meeting", all_day: false, starts_at: iso(1, 10), ends_at: iso(1, 11) },
        { user_id: uid, title: "Káva s Dvořákem", kind: "meeting", all_day: false, starts_at: iso(3, 15), ends_at: iso(3, 16) },
        { user_id: uid, title: "Odevzdat letáky", kind: "task", all_day: false, starts_at: iso(2, 9), ends_at: iso(2, 9, 30) },
        { user_id: uid, title: "Fakturace", kind: "other", starts_at: iso(4, 8), all_day: true },
      ])
    ).error,
  );

  const milestones = await db
    .from("milestones")
    .insert([
      { user_id: uid, title: "Spustit nový web", status: "active" },
      { user_id: uid, title: "Získat 10 klientů", status: "active" },
      { user_id: uid, title: "Založit živnost", status: "active" },
    ])
    .select("id");
  fail("milestones", milestones.error);
  const [m1, m2, m3] = (milestones.data ?? []).map((row) => row.id);
  fail(
    "tasks",
    (
      await db.from("tasks").insert([
        { user_id: uid, milestone_id: m1, title: "Napsat texty na úvodní stránku", status: "done", completed_at: iso(0, 8), due_date: day(0) },
        { user_id: uid, milestone_id: m1, title: "Vybrat fotky", status: "todo", due_date: day(0) },
        { user_id: uid, milestone_id: m1, title: "Nastavit doménu", status: "todo", due_date: day(0) },
        { user_id: uid, milestone_id: m1, title: "Spustit a oznámit", status: "todo", due_date: day(7) },
        { user_id: uid, milestone_id: m2, title: "Oslovit 30 firem", status: "done", completed_at: iso(-2) },
        { user_id: uid, milestone_id: m2, title: "Domluvit 5 schůzek", status: "todo", due_date: day(-1) },
        { user_id: uid, milestone_id: m3, title: "Podat ohlášení", status: "done", completed_at: iso(-31) },
      ])
    ).error,
  );
  fail(
    "milestone done",
    (await db.from("milestones").update({ status: "completed", completed_at: iso(-30) }).eq("id", m3)).error,
  );

  const thisMonth = day(0).slice(0, 7);
  const lastMonth = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15).toISOString().slice(0, 7);
  fail(
    "transactions",
    (
      await db.from("transactions").insert([
        { user_id: uid, type: "income", amount: 15000, occurred_on: `${thisMonth}-03`, description: "Logo pekárny" },
        { user_id: uid, type: "income", amount: 22000, occurred_on: `${thisMonth}-10`, description: "Záloha web" },
        { user_id: uid, type: "expense", amount: 4200, occurred_on: `${thisMonth}-05`, description: "Software" },
        { user_id: uid, type: "expense", amount: 1800, occurred_on: `${thisMonth}-12`, description: "Doprava" },
        { user_id: uid, type: "income", amount: 28000, occurred_on: `${lastMonth}-08`, description: "Katalog" },
        { user_id: uid, type: "expense", amount: 6500, occurred_on: `${lastMonth}-14`, description: "Nájem" },
      ])
    ).error,
  );

  const invoices = await db.from("invoices").insert([
    {
      user_id: uid,
      status: "open",
      number: "2026-0007",
      customer_name: "Kavárna Slunce",
      amount: 12500,
      subtotal: 12500,
      total: 12500,
      issued_on: day(-30),
      due_on: day(-16),
      items: [{ id: "a", name: "Návrh", quantity: 1, unit: "ks", unit_price: 12500, vat_rate: 0 }],
    },
  ]);
  if (invoices.error) console.log("  (invoices skipped:", invoices.error.message, ")");

  fail(
    "prospecting_segments",
    (
      await db.from("prospecting_segments").insert([
        { user_id: uid, started_at: iso(0, 8, 5), ended_at: iso(0, 8, 47), end_reason: "pause" },
        { user_id: uid, started_at: iso(-1, 9), ended_at: iso(-1, 10, 20), end_reason: "pause" },
        { user_id: uid, started_at: iso(-2, 9), ended_at: iso(-2, 9, 35), end_reason: "pause" },
      ])
    ).error,
  );

  const note = await db.from("notes").insert({
    user_id: uid,
    space_id: uid,
    title: "Ideální zákazník",
    pinned: true,
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Ideální zákazník" }] },
        { type: "paragraph", content: [{ type: "text", text: "Malá firma do 10 lidí, bez vlastního marketingu. Rozhoduje majitel, chce výsledek do měsíce." }] },
        { type: "paragraph", content: [{ type: "text", text: "Kde ho najdu: doporučení, místní síťování, Google Mapy." }] },
      ],
    },
    content_text: "Ideální zákazník\nMalá firma do 10 lidí, bez vlastního marketingu. Rozhoduje majitel, chce výsledek do měsíce.\nKde ho najdu: doporučení, místní síťování, Google Mapy.",
  });
  if (note.error) console.log("  (note skipped:", note.error.message, ")");

  const xp = await db.from("xp_events").insert([
    { user_id: uid, kind: "task_completed", idempotency_key: `shots-${uid}-1`, xp: 420 },
    { user_id: uid, kind: "deal_won", idempotency_key: `shots-${uid}-2`, xp: 230 },
  ]);
  if (xp.error) console.log("  (xp skipped:", xp.error.message, ")");

}

/** Plenty of everything with long names and big numbers: what a busy account looks like. */
async function seedMany(owner: Account) {
  const db = admin();
  const uid = owner.id;
  const fail = (label: string, error: unknown) => {
    if (error) throw new Error(`${label}: ${JSON.stringify(error)}`);
  };
  const long = "Mezinárodní velkoobchod s přesným strojírenstvím a příslušenstvím";
  const contacts = await db
    .from("contacts")
    .insert(
      Array.from({ length: 40 }, (_, i) => ({
        user_id: uid,
        company_name: `${long} ${i + 1}`,
        first_name: "Bohumila-Alexandra",
        last_name: "Novotná-Svobodová",
      })),
    )
    .select("id");
  fail("contacts", contacts.error);
  const contactIds = (contacts.data ?? []).map((row) => row.id);
  const stages = await db.from("pipeline_stages").select("id, is_won, is_lost, position").eq("user_id", uid).order("position");
  fail("stages", stages.error);
  const open = (stages.data ?? []).filter((s) => !s.is_won && !s.is_lost);
  const won = (stages.data ?? []).find((s) => s.is_won);
  const lost = (stages.data ?? []).find((s) => s.is_lost);
  const deals = await db
    .from("deals")
    .insert(
      Array.from({ length: 36 }, (_, i) => ({
        user_id: uid,
        title: `${long} – dodávka číslo ${i + 1}`,
        value: 1_234_567_890 + i * 1_000_003,
        stage_id: (i % 9 === 0 ? won?.id : i % 11 === 0 ? lost?.id : open[i % open.length]?.id) ?? open[0].id,
        contact_id: contactIds[i % contactIds.length],
        expected_close_date: day(i % 3 === 0 ? -(i + 1) : i + 2),
        ...(i % 9 === 0 ? { won_at: iso(-i) } : {}),
      })),
    )
    .select("id");
  fail("deals", deals.error);
  const dealIds = (deals.data ?? []).map((row) => row.id);
  fail(
    "crm_tasks",
    (
      await db.from("crm_tasks").insert(
        Array.from({ length: 40 }, (_, i) => ({
          user_id: uid,
          title: `Domluvit podrobnosti a poslat upravenou cenovou nabídku včetně všech příloh ${i + 1}`,
          due_at: iso(i % 4 === 0 ? -(i + 1) : i % 4 === 1 ? 0 : i, 8 + (i % 9)),
          deal_id: dealIds[i % dealIds.length],
        })),
      )
    ).error,
  );
  fail(
    "calendar_events",
    (
      await db.from("calendar_events").insert(
        Array.from({ length: 24 }, (_, i) => ({
          user_id: uid,
          title: `Schůzka: ${long} ${i + 1}`,
          kind: "meeting",
          all_day: false,
          starts_at: iso(i % 7, 8 + (i % 9)),
          ends_at: iso(i % 7, 9 + (i % 9)),
        })),
      )
    ).error,
  );
  const milestones = await db
    .from("milestones")
    .insert(Array.from({ length: 12 }, (_, i) => ({ user_id: uid, title: `${long}, etapa ${i + 1}`, status: "active" })))
    .select("id");
  fail("milestones", milestones.error);
  const ms = (milestones.data ?? []).map((row) => row.id);
  fail(
    "tasks",
    (
      await db.from("tasks").insert(
        Array.from({ length: 50 }, (_, i) => ({
          user_id: uid,
          milestone_id: ms[i % ms.length],
          title: `Připravit a odeslat dokumentaci k projektu číslo ${i + 1}`,
          status: i % 3 === 0 ? "done" : "todo",
          ...(i % 3 === 0 ? { completed_at: iso(-(i % 5)) } : {}),
          due_date: day(i % 2 === 0 ? 0 : -(i % 6)),
        })),
      )
    ).error,
  );
  const month = day(0).slice(0, 7);
  fail(
    "transactions",
    (
      await db.from("transactions").insert(
        Array.from({ length: 30 }, (_, i) => ({
          user_id: uid,
          type: i % 3 === 0 ? "expense" : "income",
          amount: 987_654_321 + i * 12_345,
          occurred_on: `${month}-${String((i % 27) + 1).padStart(2, "0")}`,
          description: `${long} ${i + 1}`,
        })),
      )
    ).error,
  );
  const invoices = await db.from("invoices").insert(
    Array.from({ length: 12 }, (_, i) => ({
      user_id: uid,
      status: "open",
      number: `2026-${String(100 + i).padStart(4, "0")}`,
      customer_name: `${long} ${i + 1}`,
      amount: 5_432_100 + i,
      subtotal: 5_432_100 + i,
      total: 5_432_100 + i,
      issued_on: day(-40 - i),
      due_on: day(-20 - i),
      items: [{ id: "a", name: "Dodávka", quantity: 1, unit: "ks", unit_price: 5_432_100 + i, vat_rate: 0 }],
    })),
  );
  if (invoices.error) console.log("  (invoices skipped:", invoices.error.message, ")");
  const note = await db.from("notes").insert({
    user_id: uid,
    space_id: uid,
    title: `${long} ${long}`,
    pinned: true,
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: `${long} ${long} ${long}. `.repeat(12) }] },
        ...Array.from({ length: 12 }, (_, i) => ({
          type: "paragraph",
          content: [{ type: "text", text: `Řádek ${i + 1}: ${long}` }],
        })),
      ],
    },
    content_text: `${long} ${long}`,
  });
  if (note.error) console.log("  (note skipped:", note.error.message, ")");
  await db.from("xp_events").insert([
    { user_id: uid, kind: "task_completed", idempotency_key: `shots-${uid}-m1`, xp: 98_765 },
    { user_id: uid, kind: "deal_won", idempotency_key: `shots-${uid}-m2`, xp: 54_321 },
  ]);
}

type Boards = Record<WidgetSize, string>;

const board = (entries: readonly (readonly [string, WidgetSize])[]) =>
  withPositions(
    entries.map(([widget, size], index) => ({ id: `s${index + 1}`, widget, size, x: 0, y: 0, settings: {} })),
  ) as unknown as Json;

/** Widgets only a game-mode account has (the level) are shot in a second pass with game accounts. */
const pass = { playing: false };
const appWidgets = (role: "owner" | "worker") =>
  (WIDGETS as readonly WidgetMeta[]).filter(
    (w) =>
      (role === "owner" ? w.requires.role !== "worker" : w.requires.role !== "owner") &&
      (!onlyKey || w.key === onlyKey) &&
      Boolean(w.requires.playing) === pass.playing,
  );

/** One board per size with every widget that has it. */
async function appBoards(account: Account, space: string, role: "owner" | "worker"): Promise<Boards> {
  const widgets = appWidgets(role);
  const rows = await admin()
    .from("dashboard_layouts")
    .insert(
      SNAPSHOT_SIZES.map((size, index) => ({
        user_id: account.id,
        space_id: space,
        is_default: index === 0,
        name: `Velikost ${size}`,
        position: index,
        items: board(widgets.filter((w) => w.sizes.includes(size)).map((w) => [w.key, size] as const)),
      })),
    )
    .select("id, name");
  if (rows.error) throw new Error(`dashboard_layouts: ${rows.error.message}`);
  const boards = { S: "", M: "", L: "", XL: "" } as Boards;
  for (const row of rows.data ?? []) boards[row.name?.slice(-2).trim() as WidgetSize] = row.id;
  return boards;
}

async function adminBoards(account: Account): Promise<Boards> {
  const widgets = (ADMIN_WIDGETS as readonly AdminWidgetMeta[]).filter((w) => !onlyKey || w.key === onlyKey);
  const rows = await admin()
    .from("admin_dashboard_layouts")
    .insert(
      SNAPSHOT_SIZES.map((size, index) => ({
        user_id: account.id,
        is_default: index === 0,
        name: `Velikost ${size}`,
        position: index,
        items: board(widgets.filter((w) => w.sizes.includes(size)).map((w) => [w.key, size] as const)),
      })),
    )
    .select("id, name");
  if (rows.error) throw new Error(`admin_dashboard_layouts: ${rows.error.message}`);
  const boards = { S: "", M: "", L: "", XL: "" } as Boards;
  for (const row of rows.data ?? []) boards[row.name?.slice(-2).trim() as WidgetSize] = row.id;
  return boards;
}

async function setTheme(account: Account, theme: SnapshotTheme) {
  const result = await admin()
    .from("user_settings")
    .update({ theme: theme === "light" ? "light" : "gradus" })
    .eq("user_id", account.id);
  if (result.error) throw new Error(`theme: ${result.error.message}`);
}

/** What overflows in a widget's frame; run in the page. */
const MEASURE = `(() => {
  const out = {};
  const hiddenByScroller = (node, card) => {
    for (let p = node.parentElement; p && p !== card; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (/(auto|scroll)/.test(o.overflowX) || /(auto|scroll)/.test(o.overflowY)) return true;
      // Text that ends in an ellipsis or a line clamp is cut on purpose.
      if (o.textOverflow === "ellipsis" || (o.webkitLineClamp && o.webkitLineClamp !== "none")) return true;
    }
    return false;
  };
  const describe = (node) => {
    const text = (node.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 28);
    return node.tagName.toLowerCase() + (text ? ' "' + text + '"' : "");
  };
  for (const widget of document.querySelectorAll('[data-testid="widget"][data-widget]')) {
    const key = widget.getAttribute("data-widget");
    const card = widget.querySelector(".rounded-card") || widget;
    const box = card.getBoundingClientRect();
    const issues = [];
    if (card.scrollHeight > card.clientHeight + 1) issues.push("content cut off at the bottom by " + (card.scrollHeight - card.clientHeight) + " px");
    if (card.scrollWidth > card.clientWidth + 1) issues.push("content cut off at the side by " + (card.scrollWidth - card.clientWidth) + " px");
    const seen = new Set();
    for (const node of card.querySelectorAll("*")) {
      if (node.closest("[aria-hidden='true'], [data-capture-ignore], .sr-only")) continue;
      const style = getComputedStyle(node);
      if (style.position === "fixed" || style.display === "none" || style.visibility === "hidden") continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (hiddenByScroller(node, card)) continue;
      const own = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      if (own && parseFloat(style.fontSize) < 10) {
        const label = "text under 10 px: " + describe(node);
        if (!seen.has(label)) { seen.add(label); issues.push(label); }
      }
      const out = r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 || r.top < box.top - 1;
      if (out && !seen.has(node.className + node.tagName)) {
        seen.add(node.className + node.tagName);
        issues.push("outside the frame: " + describe(node));
      }
      if (own && style.overflow !== "visible" && node.scrollHeight > node.clientHeight + 2 && !/clamp/.test(style.webkitLineClamp || "") && style.webkitLineClamp === "none") {
        const label = "text clipped: " + describe(node);
        if (!seen.has(label)) { seen.add(label); issues.push(label); }
      }
    }
    out[key] = issues.slice(0, 6);
  }
  out.__page = document.documentElement.scrollWidth > window.innerWidth + 1;
  return out;
})()`;

async function settleBoard(page: Page) {
  await page.getByTestId("widget").first().waitFor({ timeout: 30_000 }).catch(() => {});
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  for (let round = 0; round < 8; round += 1) {
    await settle(page);
    const loading = await page.locator('[data-testid="widget"] .animate-skeleton').count();
    if (loading === 0) break;
  }
}

type Run = {
  combo: SnapshotCombo;
  page: Page;
  boards: Boards;
  prefix: "app" | "admin";
};

const report: SnapshotReport = { generatedAt: new Date().toISOString(), widgets: {}, pages: [] };

async function shootCombo(run: Run) {
  const { combo, page, boards, prefix } = run;
  for (const size of SNAPSHOT_SIZES) {
    if (!boards[size]) continue;
    failing.layoutSeen = false;
    await page.goto(`${BASE_URL}/${prefix}?board=${boards[size]}`, { waitUntil: "networkidle" }).catch(() => {});
    await settleBoard(page);
    const measured = (await page.evaluate(MEASURE)) as Record<string, string[] | boolean>;
    const file = path.join(ROOT, snapshotFile(kind, combo, size));
    mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: true });
    for (const [key, value] of Object.entries(measured)) {
      // A close-up of every widget with a problem, for looking at while fixing (not kept in the repository).
      if (key !== "__page" && (value as string[]).length > 0 && process.env.SHOT_ISSUES) {
        mkdirSync(process.env.SHOT_ISSUES, { recursive: true });
        await page
          .locator(`[data-testid="widget"][data-widget="${key}"]`)
          .first()
          .screenshot({ path: path.join(process.env.SHOT_ISSUES, `${key}-${combo}-${size}.png`) })
          .catch(() => {});
      }
      if (key === "__page") {
        if (value) report.pages.push(`${combo} ${size}`);
        continue;
      }
      const sizes = (report.widgets[key] ??= {});
      const entries = (sizes[size] ??= []);
      const at = entries.findIndex((entry) => entry.combo === combo);
      const entry = { combo, issues: value as string[] };
      if (at >= 0) entries[at] = entry;
      else entries.push(entry);
    }
    console.log(`  ${combo}-${size}.png`);
  }
}

function ctxOptions(width: SnapshotWidth, name: string) {
  return {
    baseURL: BASE_URL,
    viewport: { width, height: width === 390 ? 844 : 900 },
    deviceScaleFactor: 1,
    isMobile: width !== 1440,
    hasTouch: width !== 1440,
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    colorScheme: "dark" as const,
    reducedMotion: "no-preference" as const,
    extraHTTPHeaders: { "x-gradus-e2e-visitor": `shots-${name}-${width}` },
  };
}

/**
 * The data of every widget refused (what each one shows when it fails). The
 * board itself (its layout, the account) is let through: the refusal starts
 * once the layout of the board has been read, which is when the widgets ask.
 */
const failing = { layoutSeen: false };

async function failData(context: BrowserContext) {
  if (kind === "admin") {
    await context.route(/\/api\/admin\/widgets\//, (route) => route.abort("failed"));
    return;
  }
  await context.route(/\/rest\/v1\/|\/api\//, async (route) => {
    const url = route.request().url();
    if (/\/rest\/v1\/dashboard_layouts/.test(url)) {
      await route.continue();
      failing.layoutSeen = true;
      return;
    }
    if (!failing.layoutSeen || /\/api\/(t|presence|nav-prefs|motion|space)\b/.test(url)) {
      await route.continue();
      return;
    }
    await route.abort("failed");
  });
}

const parts = (combo: SnapshotCombo) => combo.split("-") as [SnapshotState, SnapshotTheme, string];

async function runApp(browser: Browser) {
  const mode = pass.playing ? "game" : "tool";
  const accounts: Record<"empty" | "data" | "many", Account> = {
    empty: await createAccount({ label: "shotw-empty", mode }),
    data: await createAccount({ label: "shotw-data", mode }),
    many: await createAccount({ label: "shotw-many", mode }),
  };
  const worker = await createAccount({ label: "shotw-worker", mode });
  const created = [...Object.values(accounts), worker];
  try {
    console.log("Seeding…");
    await seedData(accounts.data);
    await seedMany(accounts.many);
    const boards = {
      empty: await appBoards(accounts.empty, accounts.empty.id, "owner"),
      data: await appBoards(accounts.data, accounts.data.id, "owner"),
      many: await appBoards(accounts.many, accounts.many.id, "owner"),
    };
    // The worker works in the data account's company.
    const inserted = await admin()
      .from("workers")
      .insert({ owner_id: accounts.data.id, user_id: worker.id, name: "Karel Pracovník", email: worker.email, status: "active" })
      .select("id")
      .single();
    if (inserted.error) throw inserted.error;
    await admin().from("space_tutorials").upsert({
      user_id: worker.id,
      space_id: accounts.data.id,
      state: { mode: "none", step: null, started_at: new Date().toISOString(), updated_at: new Date().toISOString(), finished_at: new Date().toISOString(), outcome: "skipped", demo: null },
    });
    const workerBoards = await appBoards(worker, accounts.data.id, "worker");

    for (const combo of [...APP_COMBOS, ...WORKER_COMBOS]) {
      if (process.env.SHOT_COMBO && !combo.startsWith(process.env.SHOT_COMBO)) continue;
      const [state, theme, w] = parts(combo);
      const width = Number(w) as SnapshotWidth;
      const isWorker = state === "worker";
      const account = isWorker ? worker : accounts[state === "error" ? "data" : (state as "empty" | "data" | "many")];
      const useBoards = isWorker ? workerBoards : boards[state === "error" ? "data" : (state as "empty" | "data" | "many")];
      if (isWorker && !appWidgets("worker").length) continue;
      await setTheme(account, theme);
      const ctx = await browser.newContext(ctxOptions(width, combo));
      const page = await ctx.newPage();
      try {
        await signIn(page, account);
        if (state === "error") await failData(ctx);
        await shootCombo({ combo, page, boards: useBoards, prefix: "app" });
      } finally {
        await ctx.close();
      }
    }
  } finally {
    for (const account of created) await deleteAccount(account.id);
  }
}

async function nextCodeWindow() {
  await new Promise((r) => setTimeout(r, 30_000 - (Date.now() % 30_000) + 500));
}

async function signInToAdmin(page: Page, account: Account, secret: string | null) {
  await page.context().addCookies([{ name: "locale", value: L, url: BASE_URL }]);
  await page.goto(`${BASE_URL}/admin/prihlaseni`);
  await page.locator("#admin-email").fill(account.email);
  await page.locator("#admin-password").fill(account.password);
  await page.getByRole("button", { name: exact(L, "admin.login.submit") }).click();
  const verify = page.getByRole("heading", { name: exact(L, "admin.login.verifyTitle") });
  const enroll = page.getByText(text(L, "admin.login.secretLabel"));
  await Promise.race([verify.waitFor({ timeout: 30_000 }), enroll.waitFor({ timeout: 30_000 })]);
  if (await enroll.isVisible()) {
    const found = (await page.locator("code").first().textContent())?.trim() ?? "";
    await page.locator("#admin-code").fill(totp(found));
    await page.getByRole("button", { name: exact(L, "admin.login.enrollSubmit") }).click();
    await page.getByRole("button", { name: exact(L, "admin.login.backupSkip") }).click();
    return found;
  }
  if (!secret) throw new Error("The account already has an authenticator");
  await page.locator("#admin-code").fill(totp(secret));
  await page.getByRole("button", { name: exact(L, "admin.login.verifySubmit") }).click();
  return secret;
}

async function runAdmin(browser: Browser) {
  const owner = await createAccount({ label: "shotw-admin", mode: "tool" });
  const role = await admin().from("user_roles").insert({ user_id: owner.id, role: "admin", level: "full" });
  if (role.error) throw new Error(`user_roles: ${role.error.message}`);
  try {
    const boards = await adminBoards(owner);
    let secret: string | null = null;
    for (const combo of ADMIN_COMBOS) {
      if (process.env.SHOT_COMBO && !combo.startsWith(process.env.SHOT_COMBO)) continue;
      const [state, theme, w] = parts(combo);
      const width = Number(w) as SnapshotWidth;
      await setTheme(owner, theme);
      if (secret) await nextCodeWindow();
      const ctx = await browser.newContext(ctxOptions(width, combo));
      const page = await ctx.newPage();
      try {
        secret = await signInToAdmin(page, owner, secret);
        await page.getByTestId("admin-dashboard").waitFor({ timeout: 30_000 });
        if (state === "error") await failData(ctx);
        await shootCombo({ combo, page, boards, prefix: "admin" });
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await deleteAccount(owner.id);
  }
}

async function main() {
  const file = path.join(ROOT, "docs/widgety", `${kind}.json`);
  if ((onlyKey || process.env.SHOT_COMBO) && existsSync(file)) {
    // A single widget: keep what the full run measured for the others.
    const before = JSON.parse(readFileSync(file, "utf8")) as SnapshotReport;
    report.widgets = before.widgets;
    report.pages = before.pages;
  }
  const browser = await chromium.launch();
  try {
    if (kind === "admin") await runAdmin(browser);
    else {
      const all = WIDGETS as readonly WidgetMeta[];
      const wants = (playing: boolean) => all.some((w) => Boolean(w.requires.playing) === playing && (!onlyKey || w.key === onlyKey));
      for (const playing of [false, true]) {
        pass.playing = playing;
        if (wants(playing)) await runApp(browser);
      }
    }
  } finally {
    await browser.close();
  }
  report.generatedAt = new Date().toISOString();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  const problems = Object.entries(report.widgets).flatMap(([key, sizes]) =>
    Object.entries(sizes).flatMap(([size, entries]) =>
      (entries ?? []).flatMap((entry) => entry.issues.map((issue) => `${key} ${size} ${entry.combo}: ${issue}`)),
    ),
  );
  console.log(problems.length ? `\n${problems.length} problems:\n${problems.join("\n")}` : "\nNo problems.");
  if (report.pages.length) console.log("Pages scrolling sideways:", report.pages.join(", "));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
