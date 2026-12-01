import { WIDGETS } from "../../../src/features/dashboard/widgets/catalog";
import { admin, asUser, type Account } from "./accounts";

/** Enough data for every list to have rows, with short names: a long name truncated is intended. */
export async function seedData(account: Account) {
  const db = admin();
  const { data: stage, error: stageError } = await db
    .from("pipeline_stages")
    .select("id")
    .eq("user_id", account.id)
    .eq("is_won", false)
    .eq("is_lost", false)
    .order("position")
    .limit(1)
    .single();
  if (stageError) throw stageError;
  const ids = await asUser(account, async (client) => {
    const contacts = await client
      .from("contacts")
      .insert([
        { user_id: account.id, company_name: "Pekárna Nováková", phone: "+420601123456" },
        { user_id: account.id, company_name: "Studio Vlna", first_name: "Eva", last_name: "Vlnová" },
        { user_id: account.id, company_name: "Truhlářství Dub" },
      ])
      .select("id");
    if (contacts.error) throw contacts.error;
    const contactId = contacts.data[0]!.id;
    const deal = await client
      .from("deals")
      .insert({
        user_id: account.id,
        stage_id: stage.id,
        title: "Web pro pekárnu",
        contact_id: contactId,
        value: 48000,
        expected_close_date: new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10),
      })
      .select("id")
      .single();
    if (deal.error) throw deal.error;
    const tasks = await client.from("crm_tasks").insert([
      {
        user_id: account.id,
        title: "Zavolat ohledně nabídky",
        due_at: new Date(Date.now() - 86_400_000).toISOString(),
        deal_id: deal.data.id,
        assignee_id: account.id,
      },
      {
        user_id: account.id,
        title: "Poslat podklady",
        due_at: new Date(Date.now() + 3 * 3_600_000).toISOString(),
        contact_id: contactId,
        assignee_id: account.id,
      },
    ]);
    if (tasks.error) throw tasks.error;
    const start = new Date();
    start.setHours(start.getHours() + 2, 0, 0, 0);
    const event = await client.from("calendar_events").insert({
      user_id: account.id,
      title: "Schůzka s pekárnou",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 3_600_000).toISOString(),
      contact_id: contactId,
    });
    if (event.error) throw event.error;
    const milestone = await client
      .from("milestones")
      .insert({ user_id: account.id, title: "Spustit web" })
      .select("id")
      .single();
    if (milestone.error) throw milestone.error;
    const steps = await client.from("tasks").insert([
      { user_id: account.id, milestone_id: milestone.data.id, title: "Napsat texty" },
      { user_id: account.id, milestone_id: milestone.data.id, title: "Vybrat šablonu" },
    ]);
    if (steps.error) throw steps.error;
    const note = await client
      .from("notes")
      .insert({
        user_id: account.id,
        space_id: account.id,
        title: "Ideální zákazník",
        content_text: "Ideální zákazník\nMalé pekárny v Brně",
        pinned: true,
      })
      .select("id")
      .single();
    if (note.error) throw note.error;
    return { dealId: deal.data.id, contactId, milestoneId: milestone.data.id, noteId: note.data.id };
  });
  return ids;
}

/** Every widget in every size it has, over as many tabs as the 40-item limit needs. */
export async function seedBoards(account: Account): Promise<string[]> {
  const items = WIDGETS.flatMap((widget) =>
    widget.sizes.map((size) => ({
      id: `${widget.key}-${size}`,
      widget: widget.key,
      size,
      x: 0,
      y: 0,
      settings: {},
    })),
  );
  const chunks: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += 40) chunks.push(items.slice(i, i + 40));
  const db = admin();
  const rows = await db
    .from("dashboard_layouts")
    .insert(
      chunks.map((chunk, index) => ({
        user_id: account.id,
        space_id: account.id,
        is_default: index === 0,
        name: index === 0 ? null : `Mobil ${index + 1}`,
        position: index,
        items: chunk,
      })),
    )
    .select("id, is_default");
  if (rows.error) throw rows.error;
  return rows.data.filter((row) => !row.is_default).map((row) => row.id);
}

