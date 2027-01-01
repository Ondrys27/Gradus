import { z } from "zod";
import { answerErrors } from "@/features/contacts/move-form";
import {
  addActivity,
  createContact,
  moveContactToTable,
  updateContact,
} from "@/features/contacts/ops";
import { contactSchema, NOTES_MAX } from "@/features/contacts/schemas";
import {
  CONTACT_COLUMNS,
  contactName,
  FIELD_COLUMNS,
  MANUAL_ACTIVITY_TYPES,
} from "@/features/contacts/types";
import { toE164 } from "@/lib/phone";
import { defineTool, ToolError, type ToolContext } from "../types";
import {
  hrefs,
  instant,
  inserted,
  mustFind,
  ops,
  previousOf,
  quoted,
  updated,
  uuid,
} from "./shared";
import { restoreTrashed, trashed, trashRecord } from "./trash";
import { resolvePeople } from "./milestones";
import {
  ASSIGN_LIMIT,
  IMPORT_CHUNK,
  PEOPLE_LIMIT,
  assignContacts,
  importContacts,
  pickContacts,
  setContactsOwner,
  unassignContacts,
  type ImportRow,
} from "@/features/contacts/assign/ops";

const text = (max: number) => z.string().trim().max(max);

const contactFields = {
  companyName: text(120).optional(),
  firstName: text(120).optional(),
  lastName: text(120).optional(),
  email: text(254).optional(),
  phone: text(40).optional(),
  website: text(300).optional(),
  address: text(300).optional(),
  city: text(120).optional(),
};

type ContactFields = { [K in keyof typeof contactFields]?: string };

/** The tool's fields as the contact form saves them (phones in E.164). */
function toRow(ctx: ToolContext, input: ContactFields, base?: Record<string, string | null>) {
  const pick = (value: string | undefined, column: string) => value ?? base?.[column] ?? "";
  // A number that is no phone number is refused, never saved as an empty phone (only "" clears it).
  const phone = input.phone?.trim() ? toE164(input.phone, ctx.country) : null;
  if (input.phone?.trim() && !phone)
    throw new ToolError("invalidPhone", "That is not a valid phone number.");
  const parsed = contactSchema.safeParse({
    company_name: pick(input.companyName, "company_name"),
    first_name: pick(input.firstName, "first_name"),
    last_name: pick(input.lastName, "last_name"),
    email: pick(input.email, "email"),
    phone: input.phone !== undefined ? (phone ?? "") : (base?.phone ?? ""),
    website: pick(input.website, "website"),
    address: pick(input.address, "address"),
    city: pick(input.city, "city"),
  });
  if (!parsed.success)
    throw new ToolError("invalid", parsed.error.issues.map((issue) => issue.message).join(", "));
  return parsed.data;
}

async function readContact(ctx: ToolContext, id: string) {
  return mustFind(
    ctx.db
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("user_id", ctx.workspaceId)
      .eq("id", id)
      .maybeSingle(),
  );
}

/** A member of the company as the user names them (resolved like assignees of tasks). */
const person = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe("A member of the company: a user id from list_people, 'me', '@name' or a name, or a member's e-mail.");

const importedContact = z.object({
  ...contactFields,
  postalCode: text(20).optional(),
  notes: text(NOTES_MAX).optional(),
  tags: z.array(text(40)).max(20).optional(),
});

/** The people named, all of them found (null = nobody is not a person here). */
async function peopleIds(ctx: ToolContext, refs: readonly string[]): Promise<string[]> {
  const found = await resolvePeople(ctx, refs);
  return refs.flatMap((ref) => {
    const id = found.get(ref);
    return id ? [id] : [];
  });
}

/** Only the owner of the company names owners and gives contacts to people (36.1). */
function mustBeOwner(ctx: ToolContext) {
  // The owner of the company: its own space or a company the account added (38.1).
  if (ctx.workspace.role !== "owner") {
    throw new ToolError(
      "ownerOnly",
      "Only the owner of the company chooses the owner of contacts and gives them to people.",
    );
  }
}

export const contactTools = [
  defineTool({
    name: "create_contact",
    section: "contacts",
    action: "create",
    kind: "write",
    risk: "instant",
    description:
      "Create a contact (a company and / or a person, at least one name). It lands in the Unreached table. Phone as the user wrote it; it is saved in international form.",
    input: z.object({ ...contactFields, notes: text(NOTES_MAX).optional() }),
    describe: (input, t) =>
      t("create_contact", {
        name: quoted(
          input.companyName || [input.firstName, input.lastName].filter(Boolean).join(" "),
        ),
      }),
    async execute(ctx, input) {
      const row = toRow(ctx, input);
      const contact = await createContact(ops(ctx), {
        workspaceId: ctx.workspaceId,
        input: { ...row, ...(input.notes ? { notes: input.notes } : {}) },
        where: "grady",
      });
      return {
        output: { contactId: contact.id },
        records: [inserted("contacts", contact.id)],
        summary: ctx.t("create_contact", { name: quoted(contactName(contact)) }),
        href: hrefs.contact(contact.id),
      };
    },
    undoable: true,
    invalidates: ["contacts", "cold-calling"],
  }),

  defineTool({
    name: "update_contact",
    section: "contacts",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Change a contact's details or its note. Only the fields given change; an empty string clears a field.",
    input: z.object({ contactId: uuid, ...contactFields, notes: text(NOTES_MAX).optional() }),
    describe: (_input, t) => t("update_contact", { name: "" }),
    async execute(ctx, input) {
      const contact = await readContact(ctx, input.contactId);
      const { contactId, notes, ...fields } = input;
      const row = toRow(ctx, fields, contact as unknown as Record<string, string | null>);
      const patch = { ...row, ...(notes !== undefined ? { notes: notes || null } : {}) };
      const saved = await updateContact(ops(ctx), {
        workspaceId: ctx.workspaceId,
        id: contactId,
        patch,
      });
      return {
        output: { contactId },
        records: [updated("contacts", contactId, previousOf(contact, patch))],
        summary: ctx.t("update_contact", { name: quoted(contactName(saved)) }),
        href: hrefs.contact(contactId),
      };
    },
    undoable: true,
    invalidates: ["contacts"],
  }),

  defineTool({
    name: "move_contact",
    section: "contacts",
    action: "update",
    alsoAllowedBy: { section: "cold_calling", action: "call" },
    kind: "write",
    risk: "instant",
    description:
      "Move a contact into another table with answers to that table's questions (keyed by field id from list_contact_tables; dates YYYY-MM-DD, date-times ISO with offset, select = option key, boolean = true/false). Required questions must be answered; a meeting question books a calendar event.",
    input: z.object({
      contactId: uuid,
      tableId: uuid,
      answers: z.record(z.string(), z.union([z.string().max(5000), z.boolean()])).optional(),
    }),
    describe: (_input, t) => t("move_contact", { name: "", table: "" }),
    async execute(ctx, input) {
      const contact = await readContact(ctx, input.contactId);
      const [table, fields, entry] = await Promise.all([
        mustFind(
          ctx.db
            .from("contact_tables")
            .select("id, name, system_key")
            .eq("user_id", ctx.workspaceId)
            .eq("id", input.tableId)
            .maybeSingle(),
        ),
        ctx.db
          .from("contact_table_fields")
          .select(FIELD_COLUMNS)
          .eq("table_id", input.tableId)
          .limit(100),
        ctx.db
          .from("contact_table_entries")
          .select("table:contact_tables(id, name, system_key)")
          .eq("contact_id", input.contactId)
          .maybeSingle(),
      ]);
      if (fields.error) throw fields.error;
      const answers = input.answers ?? {};
      const problems = answerErrors(fields.data, answers);
      if (Object.keys(problems).length) {
        throw new ToolError(
          "answersInvalid",
          Object.entries(problems)
            .map(
              ([id, problem]) =>
                `${fields.data.find((field) => field.id === id)?.label ?? id}: ${problem}`,
            )
            .join("; "),
        );
      }
      const from = entry.data?.table ?? null;
      const { meetingBooked } = await moveContactToTable(ops(ctx), {
        contactId: contact.id,
        from,
        table,
        fields: fields.data,
        answers,
      });
      return {
        output: { contactId: contact.id, tableId: table.id, meetingBooked },
        summary: ctx.t("move_contact", {
          name: quoted(contactName(contact)),
          table: quoted(table.name),
        }),
        href: hrefs.contact(contact.id),
        awards: [
          { reason: "contact_moved" },
          ...(meetingBooked ? [{ reason: "meeting_booked" as const }] : []),
        ],
      };
    },
    // A move answers questions and may book a meeting: it is taken back by moving the contact again.
    undoable: false,
    invalidates: ["contacts", "calendar", "cold-calling", "pipeline"],
  }),

  defineTool({
    name: "add_contact_activity",
    section: "contacts",
    action: "update",
    alsoAllowedBy: { section: "cold_calling", action: "call" },
    kind: "write",
    risk: "instant",
    description:
      "Record a call, e-mail, meeting, SMS or note with a contact in its history (now, or when it happened).",
    input: z.object({
      contactId: uuid,
      type: z.enum(MANUAL_ACTIVITY_TYPES),
      content: text(5000).optional(),
      occurredAt: instant.optional(),
    }),
    describe: (input, t) => t("add_contact_activity", { name: "", type: input.type }),
    async execute(ctx, input) {
      const contact = await readContact(ctx, input.contactId);
      const occurred = input.occurredAt ?? new Date().toISOString();
      if (Date.parse(occurred) > Date.now() + 60_000) throw new ToolError("occurredInFuture");
      const activity = await addActivity(ops(ctx), {
        workspaceId: ctx.workspaceId,
        contactId: contact.id,
        input: { type: input.type, content: input.content || null, occurred_at: occurred },
      });
      return {
        output: { activityId: activity.id },
        records: [inserted("contact_activities", activity.id)],
        summary: ctx.t("add_contact_activity", {
          name: quoted(contactName(contact)),
          type: input.type,
        }),
        href: hrefs.contact(contact.id),
      };
    },
    undoable: true,
    invalidates: ["contacts", "pipeline"],
  }),

  defineTool({
    name: "import_contacts",
    section: "contacts",
    action: "create",
    kind: "write",
    risk: "instant",
    description:
      "Import many contacts at once (up to 500 in one call) into a contact table (tableId from list_contact_tables; default Unreached), skipping duplicates of contacts the company already has (same phone, e-mail, or company name and address). The owner of the company may set the owner of all of them (owner) and give them to people (assignTo); a worker imports their own. Phones as written; they are saved in international form. Returns how many were created, were duplicates and failed (with row numbers).",
    input: z.object({
      contacts: z.array(importedContact).min(1).max(IMPORT_CHUNK),
      tableId: uuid.optional(),
      owner: person.optional(),
      assignTo: z.array(person).max(PEOPLE_LIMIT).optional(),
    }),
    count: (input) => input.contacts.length,
    describe: (input, t) => t("import_contacts", { count: input.contacts.length }),
    async execute(ctx, input) {
      const [ownerId] = input.owner ? await peopleIds(ctx, [input.owner]) : [];
      const assignees = input.assignTo?.length ? await peopleIds(ctx, input.assignTo) : [];
      if ((ownerId && ownerId !== ctx.userId) || assignees.length) mustBeOwner(ctx);
      let badPhones = 0;
      const rows: ImportRow[] = input.contacts.map((contact) => {
        const phone = contact.phone?.trim() ? toE164(contact.phone, ctx.country) : null;
        if (contact.phone?.trim() && !phone) badPhones += 1;
        return {
          company_name: contact.companyName || null,
          first_name: contact.firstName || null,
          last_name: contact.lastName || null,
          email: contact.email?.toLowerCase() || null,
          phone,
          website: contact.website || null,
          address: contact.address || null,
          city: contact.city || null,
          postal_code: contact.postalCode || null,
          notes: contact.notes || null,
          tags: contact.tags ?? [],
        };
      });
      const result = await importContacts(ops(ctx), {
        spaceId: ctx.workspaceId,
        rows,
        tableId: input.tableId ?? null,
        ownerId: ownerId ?? null,
        people: assignees,
        format: "tool",
        where: ctx.via === "mcp" ? "mcp" : "grady",
      });
      return {
        output: {
          created: result.created,
          duplicates: result.duplicates,
          failed: result.failed,
          errors: result.errors.slice(0, 50),
          phonesNotSaved: badPhones,
        },
        summary: ctx.t("imported_contacts", { count: result.created }),
        href: input.tableId ? `/app/kontakty?table=${input.tableId}` : "/app/kontakty",
      };
    },
    // Hundreds of contacts at once: taken back by deleting them, not by one Undo.
    undoable: false,
    invalidates: ["contacts", "cold-calling"],
  }),

  defineTool({
    name: "assign_contacts",
    section: "contacts",
    action: "update",
    ownerOnly: true,
    kind: "write",
    risk: "instant",
    description:
      "Give contacts to people of the company (action assign), take them away (unassign; no people = from everyone) or change their owner (set_owner). Pick the contacts by contactIds, or by a filter: a table (tableId), a city, a tag, only those nobody has yet (unassigned), at most limit (default 100), oldest first. Only the owner of the company. Each person gets one notification per call.",
    input: z.object({
      action: z.enum(["assign", "unassign", "set_owner"]).default("assign"),
      people: z.array(person).max(PEOPLE_LIMIT).optional(),
      owner: person.optional().describe("The new owner (set_owner)."),
      contactIds: z.array(uuid).max(ASSIGN_LIMIT).optional(),
      filter: z
        .object({
          tableId: uuid.optional(),
          city: text(120).optional(),
          tag: text(40).optional(),
          unassigned: z.boolean().optional(),
        })
        .optional(),
      limit: z.number().int().min(1).max(ASSIGN_LIMIT).optional(),
    }),
    count: (input) => input.contactIds?.length ?? input.limit ?? 100,
    describe: (input, t) =>
      t("assign_contacts", { action: input.action ?? "assign", count: input.contactIds?.length ?? input.limit ?? 100 }),
    async execute(ctx, input) {
      mustBeOwner(ctx);
      const action = input.action ?? "assign";
      if (!input.contactIds?.length && !input.filter) {
        throw new ToolError("invalid", "Give contactIds or a filter.");
      }
      const contactIds = input.contactIds?.length
        ? input.contactIds
        : await pickContacts(ops(ctx), {
            spaceId: ctx.workspaceId,
            tableId: input.filter?.tableId ?? null,
            city: input.filter?.city ?? null,
            tag: input.filter?.tag ?? null,
            unclaimed: input.filter?.unassigned ?? false,
            limit: input.limit ?? 100,
          });
      const where = ctx.via === "mcp" ? "mcp" : "grady";
      let changed = 0;
      if (action === "set_owner") {
        if (!input.owner) throw new ToolError("invalid", "Name the new owner.");
        const [ownerId] = await peopleIds(ctx, [input.owner]);
        if (!ownerId) throw new ToolError("assigneeNotFound", "Name the new owner.");
        changed = await setContactsOwner(ops(ctx), { spaceId: ctx.workspaceId, contactIds, ownerId, where });
      } else if (action === "unassign") {
        const people = input.people?.length ? await peopleIds(ctx, input.people) : null;
        changed = await unassignContacts(ops(ctx), { spaceId: ctx.workspaceId, contactIds, people, where });
      } else {
        if (!input.people?.length) throw new ToolError("invalid", "Name the people to give them to.");
        const people = await peopleIds(ctx, input.people);
        changed = await assignContacts(ops(ctx), {
          spaceId: ctx.workspaceId,
          contactIds,
          people,
          where,
          byFilter: !input.contactIds?.length,
        });
      }
      return {
        output: { contacts: contactIds.length, changed },
        summary: ctx.t("assigned_contacts", { action, count: changed }),
        href: "/app/kontakty",
      };
    },
    // Giving contacts notifies the people at once; taking it back is another assignment.
    undoable: false,
    invalidates: ["contacts", "cold-calling"],
  }),

  defineTool({
    name: "delete_contact",
    level: "delete",
    section: "contacts",
    action: "delete",
    kind: "write",
    risk: "confirm",
    description:
      "Move a contact to the trash (its deals stay without it, its tasks that hang only on it go with it); restore_from_trash brings it back within the trash's retention (7 days by default). The user confirms it first.",
    input: z.object({ contactId: uuid }),
    count: () => 1,
    describe: (_input, t) => t("delete_contact", { name: "" }),
    async prepare(ctx, input) {
      const contact = await readContact(ctx, input.contactId);
      return {
        summary: ctx.t("delete_contact", { name: quoted(contactName(contact)) }),
        href: hrefs.contact(contact.id),
      };
    },
    async execute(ctx, input) {
      const contact = await readContact(ctx, input.contactId);
      await trashRecord(ctx, "contact", contact.id);
      ctx.track("contact_deleted", {});
      return {
        output: { deleted: true, inTrash: true },
        summary: ctx.t("deleted_contact", { name: quoted(contactName(contact)) }),
        records: [trashed("contacts", contact.id)],
      };
    },
    undoable: true,
    undo: (ctx, records) => restoreTrashed(ctx, "contact", records),
    invalidates: ["contacts", "pipeline", "crmTasks", "cold-calling"],
  }),
];
