import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionContext } from "@/features/account/queries";
import { pipelineKeys } from "../queries";
import type { DealActivity } from "../types";
import type { CreateDealEntryInput, DealEntryResult } from "./actions";
import { useAddDealEntry } from "./queries";

const OWNER = "00000000-0000-4000-8000-000000000001";
const DEAL = "00000000-0000-4000-8000-0000000000d1";
const ENTRY = "00000000-0000-4000-8000-0000000000e1";
const OLDER = "00000000-0000-4000-8000-0000000000e0";

const create = vi.fn<(input: CreateDealEntryInput) => Promise<DealEntryResult<DealActivity>>>();

vi.mock("./actions", () => ({
  createDealEntryAction: (input: CreateDealEntryInput) => create(input),
  editDealEntryAction: vi.fn(),
  deleteDealEntryAction: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
// The pipeline's query module pulls in shared code that is marked server-only.
vi.mock("server-only", () => ({}));

function row(id: string, content: string, occurredAt: string): DealActivity {
  return {
    id,
    deal_id: DEAL,
    contact_id: null,
    type: "note",
    content,
    occurred_at: occurredAt,
    created_at: occurredAt,
    edited_at: null,
    actor_id: OWNER,
    attachments: [],
  };
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <SessionContext.Provider
          value={{
            user: { id: OWNER, email: "x@example.com" },
            roles: [],
            worker: null,
            spaceId: OWNER,
            spaces: [],
            plan: { planKey: "beta", status: "active", trialEndsAt: null, readOnly: false },
            showcase: null,
            workerBilling: false,
          }}
        >
          {children}
        </SessionContext.Provider>
      </QueryClientProvider>
    );
  };
}

const key = pipelineKeys.dealActivities(OWNER, DEAL);
const input = {
  id: ENTRY,
  type: "note" as const,
  content: "Klient chce slevu 10 %",
  occurredAt: null,
  contactId: null,
  files: [],
  from: "detail" as const,
};

let client: QueryClient;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  create.mockReset();
});

/** The history list and the add hook side by side, like the deal's detail. */
function renderHistory(load: () => Promise<DealActivity[]>) {
  return renderHook(
    () => ({
      list: useQuery({ queryKey: key, queryFn: load }),
      add: useAddDealEntry(DEAL),
    }),
    { wrapper: wrapper(client) },
  );
}

describe("useAddDealEntry", () => {
  it("shows the entry at once even when the history was still loading the first time", async () => {
    const older = row(OLDER, "Starší zápis", "2026-12-01T08:00:00.000Z");
    const saved = row(ENTRY, input.content, new Date().toISOString());
    // The first read hangs (written right after opening the deal); later reads answer.
    let firstRead = true;
    const load = vi.fn(() => {
      if (firstRead) {
        firstRead = false;
        return new Promise<DealActivity[]>(() => {});
      }
      return Promise.resolve([saved, older]);
    });
    let answer: (value: DealEntryResult<DealActivity>) => void = () => {};
    create.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    const { result } = renderHistory(load);
    expect(result.current.list.isPending).toBe(true);

    act(() => {
      result.current.add.mutate(input);
    });
    // Not left pending for good: the entry is on screen before the server answers.
    await waitFor(() => expect(result.current.list.data?.map((item) => item.id)).toEqual([ENTRY]));
    expect(result.current.list.isPending).toBe(false);

    await act(async () => answer({ ok: true, data: saved }));
    // Then the whole history is read again.
    await waitFor(() =>
      expect(result.current.list.data?.map((item) => item.id)).toEqual([ENTRY, OLDER]),
    );
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("puts the entry on top of a loaded history and takes it back when refused", async () => {
    const older = row(OLDER, "Starší zápis", "2026-12-01T08:00:00.000Z");
    const load = vi.fn(() => Promise.resolve([older]));
    create.mockResolvedValue({ ok: false, error: "forbidden" });

    const { result } = renderHistory(load);
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));

    await act(async () => {
      await result.current.add.mutateAsync(input).catch(() => {});
    });
    expect(result.current.list.data?.map((item) => item.id)).toEqual([OLDER]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
