/**
 * Screenshots of the places where several people stand next to each other
 * (33.2) at 1440 and 390 px into docs/avatary/<before|after>/. Makes a
 * throw-away owner (e2e-…@gradus.local) with eleven workers, deals with 1, 2,
 * 3, 5 and 12 people and up to three contacts each, notes shared with 3 and
 * 12 people, groups of 1, 2, 3, 5 and 12 members, takes the pictures (the
 * pipeline once more in the light theme) and removes every account again.
 * Needs the dev server on :3000 (or SHOT_BASE_URL).
 *
 *   bun scripts/avatar-shots.ts before|after [scene]
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import {
  admin,
  createAccount,
  deleteAccount,
  signIn,
  skipCompanyTutorial,
  type Account,
} from "../tests/e2e/support/accounts";

const ROOT = process.cwd();
const BASE_URL = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const phase = process.argv[2] === "after" ? "after" : "before";
const OUT = path.join(ROOT, "docs/avatary", phase);
const only = process.argv[3];

const WIDTHS = [1440, 390] as const;
type Width = (typeof WIDTHS)[number];
const COUNTS = [1, 2, 3, 5, 12] as const;

const NAMES = [
  "Jana Veselá",
  "Petr Dvořák",
  "Lucie Horáková",
  "Tomáš Král",
  "Eva Pokorná",
  "Martin Beneš",
  "Klára Fialová",
  "Jakub Marek",
  "Tereza Nováková",
  "Ondřej Sedlák",
  "Hana Kučerová",
];

type Stage = {
  owner: Account;
  workers: Account[];
  deals: Record<number, string>;
  notes: Record<number, string>;
};

type Scene = {
  name: string;
  widths?: readonly Width[];
  theme?: "light";
  run: (page: Page, stage: Stage) => Promise<void>;
};

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function open(page: Page, target: string) {
  await page.goto(`${BASE_URL}${target}`, { waitUntil: "networkidle" }).catch(() => {});
  await settle(page);
}

const SCENES: Scene[] = [
  { name: "pipeline", run: (page) => open(page, "/app/pipeline") },
  { name: "pipeline-light", theme: "light", run: (page) => open(page, "/app/pipeline") },
  { name: "deal-3", run: (page, stage) => open(page, `/app/pipeline?deal=${stage.deals[3]}`) },
  { name: "deal-12", run: (page, stage) => open(page, `/app/pipeline?deal=${stage.deals[12]}`) },
  { name: "note-3", run: (page, stage) => open(page, `/app/poznamky?note=${stage.notes[3]}`) },
  { name: "note-12", run: (page, stage) => open(page, `/app/poznamky?note=${stage.notes[12]}`) },
  { name: "groups", run: (page) => open(page, "/app/firma?tab=groups") },
];

async function build(): Promise<Stage> {
  const db = admin();
  const owner = await createAccount({ label: `avatary-${Date.now()}` });
  const workers: Account[] = [];
  const workerIds: string[] = [];
  try {
    for (const [index, name] of NAMES.entries()) {
      const person = await createAccount({ label: `avatary-w${index}-${Date.now()}` });
      workers.push(person);
      const { data, error } = await db
        .from("workers")
        .insert({
          owner_id: owner.id,
          user_id: person.id,
          name,
          email: person.email,
          job_title: index % 3 === 0 ? "Obchodník" : index % 3 === 1 ? "Asistent" : null,
          status: "active",
        })
        .select("id")
        .single();
      if (error) throw error;
      workerIds.push(data.id);
      await skipCompanyTutorial(person.id, owner.id);
    }
    const people = [owner.id, ...workers.map((w) => w.id)];

    const { data: stage, error: stageError } = await db
      .from("pipeline_stages")
      .select("id")
      .eq("user_id", owner.id)
      .eq("is_won", false)
      .eq("is_lost", false)
      .order("position")
      .limit(1)
      .single();
    if (stageError) throw stageError;

    const contacts = await db
      .from("contacts")
      .insert([
        { user_id: owner.id, company_name: "Pekárna Nováková", first_name: "Alena", last_name: "Nováková" },
        { user_id: owner.id, company_name: "Studio Vlna", first_name: "Eva", last_name: "Vlnová" },
        { user_id: owner.id, company_name: "Truhlářství Dub" },
      ])
      .select("id");
    if (contacts.error) throw contacts.error;
    const contactIds = contacts.data.map((row) => row.id);

    const deals: Record<number, string> = {};
    for (const [index, count] of [...COUNTS].reverse().entries()) {
      const title =
        count === 12
          ? "Dlouhý název obchodu, který se musí zalomit dřív, než by se něčeho dotkl"
          : `${count} ${count === 1 ? "člověk" : count < 5 ? "lidé" : "lidí"} · Web pro pekárnu`;
      const { data: deal, error } = await db
        .from("deals")
        .insert({
          user_id: owner.id,
          stage_id: stage.id,
          title,
          contact_id: contactIds[0],
          value: 48_000 * (index + 1),
          expected_close_date: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
          created_by: owner.id,
          assignee_id: owner.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      deals[count] = deal.id;
      const extra = people.slice(1, count);
      if (extra.length) {
        const assignees = await db.from("deal_assignees").insert(
          extra.map((assignee) => ({ user_id: owner.id, deal_id: deal.id, assignee_id: assignee, created_by: owner.id })),
        );
        if (assignees.error) throw assignees.error;
      }
      const links = contactIds.slice(1, Math.min(count, 3));
      if (links.length) {
        const linked = await db.from("deal_contacts").insert(
          links.map((contact, position) => ({
            user_id: owner.id,
            deal_id: deal.id,
            contact_id: contact,
            position: position + 1,
            note: position === 0 ? "rozhoduje" : null,
            created_by: owner.id,
          })),
        );
        if (linked.error) throw linked.error;
      }
    }

    const notes: Record<number, string> = {};
    for (const count of [3, 12]) {
      const { data: note, error } = await db
        .from("notes")
        .insert({
          user_id: owner.id,
          space_id: owner.id,
          title: `Sdílená s ${count - 1} lidmi`,
          content_text: `Sdílená s ${count - 1} lidmi\nPodklady k nabídce pro pekárnu.`,
        })
        .select("id")
        .single();
      if (error) throw error;
      notes[count] = note.id;
      const shares = await db.from("note_shares").insert(
        workers.slice(0, count - 1).map((person, index) => ({
          space_id: owner.id,
          note_id: note.id,
          target_kind: "member",
          target_user_id: person.id,
          role: index % 2 === 0 ? "editor" : "viewer",
          created_by: owner.id,
        })),
      );
      if (shares.error) throw shares.error;
    }

    const tones = ["violet", "teal", "gold", "green", "pink"] as const;
    for (const [index, count] of COUNTS.entries()) {
      const { data: group, error } = await db
        .from("worker_groups")
        .insert({ owner_id: owner.id, name: `Skupina ${count}`, color: tones[index]!, position: index })
        .select("id")
        .single();
      if (error) throw error;
      const members = await db.from("worker_group_members").insert(
        workerIds.slice(0, Math.min(count, workerIds.length)).map((worker) => ({
          group_id: group.id,
          worker_id: worker,
          owner_id: owner.id,
        })),
      );
      if (members.error) throw members.error;
    }
    return { owner, workers, deals, notes };
  } catch (error) {
    await Promise.all([owner, ...workers].map((account) => deleteAccount(account.id)));
    throw error;
  }
}

async function setTheme(owner: Account, theme: string) {
  const { error } = await admin().from("user_settings").update({ theme }).eq("user_id", owner.id);
  if (error) throw error;
}

async function shoot(browser: Browser, stage: Stage) {
  mkdirSync(OUT, { recursive: true });
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      viewport: { width, height: width === 390 ? 844 : 900 },
      deviceScaleFactor: 2,
      isMobile: width === 390,
      hasTouch: width === 390,
      locale: "cs-CZ",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await signIn(page, stage.owner);
    for (const scene of SCENES) {
      if (only && scene.name !== only) continue;
      if (scene.widths && !scene.widths.includes(width)) continue;
      if (scene.theme) await setTheme(stage.owner, scene.theme);
      await scene.run(page, stage);
      await page.screenshot({ path: path.join(OUT, `${scene.name}-${width}.png`), fullPage: width === 390 });
      if (scene.theme) await setTheme(stage.owner, "gradus");
      console.log(`${scene.name} @${width}`);
    }
    await context.close();
  }
}

async function main() {
  const stage = await build();
  const browser = await chromium.launch();
  try {
    await shoot(browser, stage);
  } finally {
    await browser.close();
    await Promise.all([stage.owner, ...stage.workers].map((account) => deleteAccount(account.id)));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
