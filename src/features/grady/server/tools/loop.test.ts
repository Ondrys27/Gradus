import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { streamWithTools, MAX_TOOL_ROUNDS } = await import("./loop");
const { toolByName } = await import("../../tools/catalog");
const { scriptedAnswer } = await import("../e2e-model");

type Answer = (params: Anthropic.MessageStreamParams, call: number) => Anthropic.Message;

/** A model that answers with the given messages, through the streaming interface the loop reads. */
function fakeClient(answer: Answer) {
  let calls = 0;
  const checks: string[] = [];
  const stream = (params: Anthropic.MessageStreamParams) => {
    const message = answer(params, calls++);
    async function* events() {
      yield {
        type: "message_start",
        message: { usage: { input_tokens: 10, output_tokens: 0 } },
      } as never;
      for (const block of message.content) {
        if (block.type === "text") {
          yield {
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text: block.text },
          } as never;
        }
      }
      yield {
        type: "message_delta",
        delta: { stop_reason: message.stop_reason },
        usage: { output_tokens: 5 },
      } as never;
    }
    return Object.assign(events(), { finalMessage: async () => message });
  };
  return {
    client: {
      messages: { stream } as unknown as Anthropic["messages"],
      budget: {
        // The first round asks for the model too (assess), the next ones only check.
        assess: async (feature: string) => {
          checks.push(feature);
          return { verdict: "ok" as const, economy: null };
        },
        check: async (feature: string) => {
          checks.push(feature);
          return "ok" as const;
        },
        creditsExhausted: async () => undefined,
      } as never,
    },
    calls: () => calls,
    checks,
  };
}

function toolUses(calls: { name: string; input: unknown }[]): Anthropic.Message {
  return {
    id: "m",
    type: "message",
    role: "assistant",
    model: "x",
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
    content: calls.map((call, index) => ({
      type: "tool_use",
      id: `t${index}`,
      name: call.name,
      input: call.input,
    })),
  } as unknown as Anthropic.Message;
}

function text(value: string): Anthropic.Message {
  return {
    id: "m",
    type: "message",
    role: "assistant",
    model: "x",
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
    content: [{ type: "text", text: value, citations: null }],
  } as unknown as Anthropic.Message;
}

const tools = ["search_records", "create_contact", "set_task_status", "delete_contact"].map(
  (name) => toolByName(name)!,
);
const step = { content: JSON.stringify({ status: "done" }), isError: false, card: null };

function run(answer: Answer) {
  const fake = fakeClient(answer);
  const runTool = vi.fn(async () => step);
  const runBulk = vi.fn(async () => ({
    ...step,
    content: JSON.stringify({ status: "awaiting_confirmation" }),
  }));
  const log = vi.fn(async () => undefined);
  const result = streamWithTools({
    client: fake.client,
    userId: "u",
    context: "",
    messages: [{ role: "user", content: "hi" }],
    tools,
    runTool,
    runBulk,
    log,
  });
  return { result, runTool, runBulk, log, fake };
}

describe("the chat with tools", () => {
  it("runs the tools, gives their results back and answers; every round is checked and logged", async () => {
    const { result, runTool, log, fake } = run((params, call) =>
      call === 0
        ? toolUses([{ name: "create_contact", input: { companyName: "Kava" } }])
        : text("Done."),
    );
    const outcome = await result;
    expect(outcome).toMatchObject({ ok: true, text: "Done.", rounds: 1 });
    expect(runTool).toHaveBeenCalledWith({
      name: "create_contact",
      input: { companyName: "Kava" },
    });
    expect(fake.calls()).toBe(2);
    expect(fake.checks).toEqual(["chat", "chat"]);
    expect(log).toHaveBeenCalledTimes(2);
    for (const [entry] of log.mock.calls as unknown as [{ feature: string }][])
      expect(entry.feature).toBe("chat");
  });

  it("gathers more than five changes of one message into one proposal to confirm", async () => {
    const changes = Array.from({ length: 7 }, (_, index) => ({
      name: "set_task_status",
      input: { taskId: `00000000-0000-4000-8000-00000000000${index}`, done: true },
    }));
    const { result, runTool, runBulk } = run((_params, call) =>
      call === 0
        ? toolUses([{ name: "search_records", input: { query: "x" } }, ...changes])
        : text("Waiting."),
    );
    await result;
    // The reading tool runs; the seven changes wait on one card.
    expect(runTool).toHaveBeenCalledTimes(1);
    expect(runBulk).toHaveBeenCalledTimes(1);
    expect((runBulk.mock.calls[0] as unknown as [unknown[]])[0]).toHaveLength(7);
  });

  it("stops after the last round of tools and answers without them", async () => {
    const seen: (string | undefined)[] = [];
    const { result } = run((params, call) => {
      seen.push((params.tool_choice as { type?: string } | undefined)?.type);
      return call < MAX_TOOL_ROUNDS + 5
        ? toolUses([{ name: "search_records", input: { query: "x" } }])
        : text("x");
    });
    const outcome = await result;
    expect(outcome.rounds).toBe(MAX_TOOL_ROUNDS);
    expect(seen).toHaveLength(MAX_TOOL_ROUNDS + 1);
    expect(seen.at(-1)).toBe("none");
  });

  it("runs Haiku without thinking first, as every other Haiku call does", async () => {
    const seen: Anthropic.MessageStreamParams[] = [];
    const fake = fakeClient((params) => {
      seen.push(params);
      return text("Ok.");
    });
    // Economy mode puts chat on its minimum, Haiku.
    (fake.client.budget as unknown as { assess: unknown }).assess = async () => ({
      verdict: "ok" as const,
      economy: "budget" as const,
    });
    const outcome = await streamWithTools({
      client: fake.client,
      userId: "u",
      context: "",
      messages: [{ role: "user", content: "hi" }],
      tools,
      runTool: vi.fn(async () => step),
      runBulk: vi.fn(async () => step),
      log: vi.fn(async () => undefined),
    });
    expect(outcome.ok).toBe(true);
    expect(seen[0]?.model).toMatch(/haiku/);
    expect(seen[0]?.thinking).toEqual({ type: "disabled" });
  });

  it("the e2e stand-in calls only the tools the account was offered", () => {
    const offered = {
      messages: [{ role: "user" as const, content: "x" }],
      tools: [{ name: "list_deals", input_schema: { type: "object" as const } }],
    };
    const missing = scriptedAnswer(offered, [{ name: "create_deal", input: {} }]);
    expect(missing.content[0]).toMatchObject({
      type: "text",
      text: "E2E tools: not offered: create_deal",
    });
    const called = scriptedAnswer(offered, [{ name: "list_deals", input: {} }]);
    expect(called.stop_reason).toBe("tool_use");
  });
});

describe("step 31.1: rounds, tools by intent, the cap and the cache", () => {
  /** A model with a prompt cache like the API's: the prefix up to the cached system block is read when seen. */
  function cachingClient(answer: Answer, usage: { promptTokens?: number } = {}) {
    const seenPrefixes = new Set<string>();
    const params: Anthropic.MessageStreamParams[] = [];
    let calls = 0;
    const stream = (request: Anthropic.MessageStreamParams) => {
      params.push(request);
      const message = answer(request, calls++);
      const system = request.system as Anthropic.TextBlockParam[];
      const cachedAt = system.findIndex((block) => block.cache_control);
      const prefix = JSON.stringify({ tools: request.tools ?? [], system: system.slice(0, cachedAt + 1) });
      const prefixTokens = Math.ceil(prefix.length / 2);
      const hit = cachedAt >= 0 && seenPrefixes.has(prefix);
      if (cachedAt >= 0) seenPrefixes.add(prefix);
      async function* events() {
        yield {
          type: "message_start",
          message: {
            usage: {
              input_tokens: usage.promptTokens ?? 500,
              cache_read_input_tokens: hit ? prefixTokens : 0,
              cache_creation_input_tokens: hit ? 0 : prefixTokens,
              output_tokens: 0,
            },
          },
        } as never;
        for (const block of message.content) {
          if (block.type === "text") {
            yield {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: block.text },
            } as never;
          }
        }
        yield {
          type: "message_delta",
          delta: { stop_reason: message.stop_reason },
          usage: { output_tokens: 50 },
        } as never;
      }
      return Object.assign(events(), { finalMessage: async () => message });
    };
    return { client: { messages: { stream } as unknown as Anthropic["messages"] }, params };
  }

  type Logged = { tokens: { cacheReadTokens: number; cacheWriteTokens: number } };

  it("runs at most four rounds of tools a message", () => {
    expect(MAX_TOOL_ROUNDS).toBe(4);
  });

  it("caches tools and instructions as one block that the next message reads", async () => {
    const fake = cachingClient(() => text("Ok."));
    const logged: Logged[] = [];
    const message = (content: string, context: string) =>
      streamWithTools({
        client: fake.client,
        userId: "u",
        instructions: "PERSONA",
        context,
        messages: [{ role: "user", content }],
        tools,
        runTool: vi.fn(async () => step),
        runBulk: vi.fn(async () => step),
        log: async (entry) => void logged.push(entry as Logged),
      });
    await message("ahoj", "<situation>09:00</situation>");
    await message("a co zítra?", "<situation>09:03, other data</situation>");

    const [first, second] = fake.params;
    const system = first.system as Anthropic.TextBlockParam[];
    expect(system[0]).toMatchObject({ text: "PERSONA", cache_control: { type: "ephemeral" } });
    // The context changes with every message: after the cached block, never in it.
    expect(system[1].cache_control).toBeUndefined();
    expect(JSON.stringify(second.tools)).toBe(JSON.stringify(first.tools));
    expect(logged[0].tokens.cacheReadTokens).toBe(0);
    expect(logged[0].tokens.cacheWriteTokens).toBeGreaterThan(0);
    expect(logged[1].tokens.cacheReadTokens).toBeGreaterThan(0);
    expect(logged[1].tokens.cacheWriteTokens).toBe(0);
  });

  it("loads another group of tools for the next round when the model asks", async () => {
    const allowed = ["search_records", "create_contact", "create_deal", "issue_invoice"].map(
      (name) => toolByName(name)!,
    );
    const offered: string[][] = [];
    const fake = cachingClient((params, call) => {
      offered.push((params.tools ?? []).map((tool) => (tool as { name: string }).name));
      return call === 0 ? toolUses([{ name: "more_tools", input: { groups: ["pipeline"] } }]) : text("Ok.");
    });
    const runTool = vi.fn(async () => step);
    const outcome = await streamWithTools({
      client: fake.client,
      userId: "u",
      context: "",
      messages: [{ role: "user", content: "hi" }],
      tools: [allowed[0]],
      allowedTools: allowed,
      runTool,
      runBulk: vi.fn(async () => step),
      log: vi.fn(async () => undefined),
    });
    expect(outcome.ok).toBe(true);
    expect(runTool).not.toHaveBeenCalled();
    expect(offered[0]).toEqual(["search_records", "more_tools"]);
    expect(offered[1]).toContain("create_deal");
    expect(offered[1]).not.toContain("issue_invoice");
  });

  it("stops the tool rounds when another one would take the message over its cap", async () => {
    const choices: (string | undefined)[] = [];
    // About 45,000 prompt tokens on Sonnet: the first round alone is near 0.1 USD.
    const fake = cachingClient(
      (params) => {
        choices.push((params.tool_choice as { type?: string } | undefined)?.type);
        return toolUses([{ name: "search_records", input: { query: "x" } }]);
      },
      { promptTokens: 45_000 },
    );
    const outcome = await streamWithTools({
      client: fake.client,
      userId: "u",
      context: "",
      messages: [{ role: "user", content: "najdi Nováka" }],
      tools,
      capUsd: 0.05,
      runTool: vi.fn(async () => step),
      runBulk: vi.fn(async () => step),
      log: vi.fn(async () => undefined),
    });
    expect(choices).toEqual(["auto", "none"]);
    expect(outcome.rounds).toBe(1);
  });
});
