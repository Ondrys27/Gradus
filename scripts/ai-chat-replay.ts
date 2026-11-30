/**
 * Váša's chat of 27. 11. 2026 again (step 31.1, docs/ai-naklady-chat.md):
 * four messages, one of them with a price offer as PDF, through the chat as
 * it is now (tools by intent, the history window, the PDF read once and then
 * its summary, the cap of one message, Haiku for a message with a file) and
 * against the real model. Prints every call with its tokens and price, the
 * price of each message and, from the free count_tokens endpoint, how large
 * the same prompt would have been the old way (the whole catalog of tools).
 *
 *   bun run ai:chat-replay        (needs ANTHROPIC_API_KEY; about 0.05 USD)
 *
 * Nothing is written to the database; the tools answer with made-up results.
 */
import Anthropic from "@anthropic-ai/sdk";
import { likelyToolUse } from "@/features/grady/cache";
import { DEFAULT_GRADY_CHAT } from "@/features/grady/chat-settings";
import { chatTopics, NOTES_BRIEF_CHARS, notesWanted, plansCatalogNeeded } from "@/features/grady/chat-context";
import {
  ATTACHMENT_SUMMARY_INSTRUCTIONS,
  ATTACHMENT_SUMMARY_MAX,
  attachmentSummaryPrompt,
  cleanSummary,
} from "@/features/grady/chat-summaries";
import { planChatTurn } from "@/features/grady/chat-turn";
import { asksAboutDocument, historyWindow, type HistoryAttachment, type StoredMessage } from "@/features/grady/history";
import { costUsd, type GradyModel, type TokenUsage } from "@/features/grady/models";
import { describePlans, describePlansBrief } from "@/features/grady/plans-context";
import { GRADY_PERSONA, situationBlock } from "@/features/grady/prompt";
import { describeSituation } from "@/features/grady/situation";
import { pickChatModel } from "@/features/grady/server/chat-route";
import { extractText } from "@/features/grady/server/extract";
import { streamModel, type ModelClient } from "@/features/grady/server/model";
import { streamWithTools } from "@/features/grady/server/tools/loop";
import { GRADY_TOOLS, modelToolOf } from "@/features/grady/tools/catalog";
import { seedPlanCatalog } from "@/features/plan/catalog-seed";
import { settings, situation } from "../tests/fixtures/ai/sample-situation";
import { offerPdf } from "./ai-chat-replay-pdf";

/** What Váša's four messages were like (lengths 47, 35, 178 and 43 characters + the PDF). */
const TURNS: { message: string; pdf?: boolean }[] = [
  { message: "Jak mám nastavit ceny pro první zákazníky e-shopu?" },
  { message: "Co mám dnes udělat jako první?" },
  {
    message:
      "Založ mi milník Spuštění e-shopu s úkoly: vybrat platformu, nafotit produkty, napsat texty, nastavit platby a dopravu a spustit kampaň. Termín do konce ledna.",
  },
  { message: "Z téhle nabídky mi založ obchod v pipeline.", pdf: true },
  { message: "Kolik ta nabídka stojí celkem?" },
];

const anthropic = new Anthropic();
const client: ModelClient = { messages: anthropic.messages };
const userId = "replay";

type Logged = { feature: string; model: GradyModel; tokens: TokenUsage };
const usd = (value: number) => `${value.toFixed(4)} USD`;

function toolResult(name: string): string {
  const tool = GRADY_TOOLS.find((item) => item.name === name);
  if (tool?.kind === "read") return JSON.stringify({ results: [], note: "replay: no data" });
  return JSON.stringify({ status: "done", id: crypto.randomUUID() });
}

async function oldPromptTokens(context: string, messages: Anthropic.MessageParam[]): Promise<number> {
  const result = await anthropic.messages.countTokens({
    model: "claude-sonnet-5-5",
    system: [{ type: "text", text: GRADY_PERSONA }, { type: "text", text: context }],
    tools: GRADY_TOOLS.map(modelToolOf) as Anthropic.Tool[],
    messages,
  });
  return result.input_tokens;
}

async function main() {
  const chat = DEFAULT_GRADY_CHAT;
  const own = "The user's own plan: Pro, monthly, active.";
  const history: StoredMessage[] = [];
  let total = 0;
  let totalOld = 0;
  const pdfBytes = await offerPdf();
  let pdfSummary: string | null = null;

  console.log(`PDF: ${pdfBytes.length} B`);
  for (const [index, turn] of TURNS.entries()) {
    const logged: Logged[] = [];
    const log = async (entry: { feature: string; model: GradyModel; tokens: TokenUsage }) =>
      void logged.push({ feature: entry.feature, model: entry.model, tokens: entry.tokens });

    let attachments: HistoryAttachment[] | undefined;
    if (turn.pdf) {
      const extracted = await extractText("pdf", pdfBytes, chat.maxChars, chat.maxPages);
      attachments = [
        {
          name: "nabidka-eshop.pdf",
          kind: "pdf",
          text: extracted?.text ?? "",
          truncated: extracted?.truncated,
          pages: extracted?.pages,
          pagesRead: extracted?.pagesRead,
        },
      ];
      console.log(`  PDF text: ${extracted?.text.length} characters, ${extracted?.pages} pages`);
    }
    const now = new Date(Date.now() + index * 60_000).toISOString();
    const current: StoredMessage = { role: "user", content: turn.message, attachments, createdAt: now };
    const rows = [...history, current];
    const earlierUserTexts = history
      .filter((row) => row.role === "user")
      .slice(-2)
      .reverse()
      .map((row) => row.content);
    const topics = chatTopics([turn.message, ...earlierUserTexts]);
    const earlierNames = history.flatMap((row) => row.attachments ?? []).map((file) => file.name);
    const plan = planChatTurn({
      message: turn.message,
      earlierUserTexts,
      page: "/app",
      topics,
      allowedTools: [...GRADY_TOOLS],
      catalog: GRADY_TOOLS,
      usedTools: [],
      instructions: GRADY_PERSONA,
      situation,
      settings,
      locale: "cs",
      plans: plansCatalogNeeded(topics, own) ? describePlans(seedPlanCatalog(), "cs", own) : describePlansBrief(own),
      notes: "",
      notesWanted: notesWanted(turn.message),
      extras: "",
      earlierSummary: null,
      rows: historyWindow(rows, null).rows,
      filesFull: earlierNames.length > 0 && asksAboutDocument(turn.message, earlierNames),
      toolRound: likelyToolUse(turn.message),
      capUsd: chat.messageCapUsd,
    });

    const result = await streamWithTools({
      client,
      userId,
      instructions: GRADY_PERSONA,
      context: plan.context,
      messages: plan.messages,
      tools: plan.tools,
      allowedTools: [...GRADY_TOOLS],
      capUsd: chat.messageCapUsd,
      autoPick: () => pickChatModel({ message: turn.message, attachments: attachments?.length ?? 0 }, { client, userId, log }),
      attachmentModel: attachments?.length ? chat.attachmentModel : null,
      adjust: plan.adjust,
      runTool: async (call) => ({ content: toolResult(call.name), isError: false, card: null }),
      runBulk: async () => ({ content: JSON.stringify({ status: "awaiting_confirmation" }), isError: false, card: null }),
      log,
    });

    // The document's summary, written once after the answer (later messages send it instead).
    if (attachments?.[0]?.text) {
      const summary = await streamModel({
        client,
        userId,
        feature: "summary",
        instructions: ATTACHMENT_SUMMARY_INSTRUCTIONS,
        context: "",
        messages: [{ role: "user", content: attachmentSummaryPrompt(attachments[0].name, attachments[0].text) }],
        log,
      });
      pdfSummary = summary.ok ? cleanSummary(summary.text, ATTACHMENT_SUMMARY_MAX) : null;
      attachments[0].summary = pdfSummary;
    }

    const old = await oldPromptTokens(
      situationBlock(describeSituation(situation, settings), "cs") + `\n${own}`,
      plan.messages,
    );
    const oldUsd = costUsd("claude-sonnet-5-5", { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: old, outputTokens: 450 });
    totalOld += oldUsd;
    const cost = logged.reduce((sum, entry) => sum + costUsd(entry.model, entry.tokens), 0);
    total += cost;
    if (index === 3) console.log(`\n   → Váša's four messages: ${usd(total)}`);
    console.log(
      `\n${index + 1}. ${JSON.stringify(turn.message).slice(0, 60)}${turn.pdf ? " + PDF" : ""}: ${usd(cost)} (${result.ok ? "ok" : result.code}, ${plan.tools.length} tools, fit: ${plan.fitted.cuts} cuts${plan.fitted.downgraded ? ", cheaper model" : ""}) · the old way about ${old} prompt tokens ≈ ${usd(oldUsd)} on Sonnet`,
    );
    for (const entry of logged) {
      const t = entry.tokens;
      console.log(
        `   ${entry.feature.padEnd(10)} ${entry.model.padEnd(18)} in ${String(t.inputTokens).padStart(6)} · cache read ${String(t.cacheReadTokens).padStart(6)} · cache write ${String(t.cacheWriteTokens).padStart(6)} · out ${String(t.outputTokens).padStart(5)} · ${usd(costUsd(entry.model, t))}`,
      );
    }
    history.push(current, { role: "assistant", content: result.text.trim() || "(no answer)", createdAt: now });
  }
  console.log(`\nAll ${TURNS.length} messages: ${usd(total)} (the old composition about ${usd(totalOld)} without its extra rounds)`);
  console.log(`Notes in the context: none in this replay (a message that needs them gets up to 12,000 characters, the others ${NOTES_BRIEF_CHARS}).`);
}

await main();
