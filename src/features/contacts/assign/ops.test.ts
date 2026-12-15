import { describe, expect, it, vi } from "vitest";
import type { OpsEnv } from "@/lib/ops";
import { addImportResult, assignContacts, EMPTY_IMPORT, importContacts, type ImportRow } from "./ops";

function fakeEnv(answer: (fn: string, args: Record<string, unknown>) => unknown) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const track = vi.fn();
  const env = {
    db: {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return { data: answer(fn, args), error: null };
      },
    },
    track,
  } as unknown as OpsEnv;
  return { env, calls, track };
}

describe("importing contacts in calls of 500", () => {
  it("splits the rows, adds the results up and numbers failed rows over the whole file", async () => {
    const rows: ImportRow[] = Array.from({ length: 1201 }, (_, i) => ({ company_name: `F ${i}` }));
    const { env, calls, track } = fakeEnv((_fn, args) => {
      const size = (args._rows as unknown[]).length;
      return { created: size - 1, duplicates: 1, failed: 0, errors: [{ row: 1, code: "noName" }] };
    });
    const progress: number[] = [];
    const result = await importContacts(env, {
      spaceId: "space",
      rows,
      ownerId: "honza",
      people: ["jana", "jana"],
      format: "csv",
      where: "contacts",
      onProgress: (done) => progress.push(done),
    });
    expect(calls.map((call) => (call.args._rows as unknown[]).length)).toEqual([500, 500, 201]);
    expect(calls[0]!.args).toMatchObject({ _space: "space", _owner: "honza", _assignees: ["jana"] });
    expect(result.created).toBe(1198);
    expect(result.duplicates).toBe(3);
    expect(result.errors.map((error) => error.row)).toEqual([1, 501, 1001]);
    expect(progress).toEqual([500, 1000, 1201]);
    expect(track).toHaveBeenCalledWith("contacts_imported", {
      format: "csv",
      created: 1198,
      duplicates: 3,
      failed: 0,
      with_owner: true,
      people: 1,
      where: "contacts",
    });
  });

  it("adds results without losing rows", () => {
    expect(
      addImportResult(EMPTY_IMPORT, { created: 2, duplicates: 1, failed: 1, errors: [{ row: 3, code: "x" }] }, 500),
    ).toEqual({ created: 2, duplicates: 1, failed: 1, errors: [{ row: 503, code: "x" }] });
  });
});

describe("giving contacts", () => {
  it("sends each contact and person once and records only counts", async () => {
    const { env, calls, track } = fakeEnv(() => 3);
    const added = await assignContacts(env, {
      spaceId: "space",
      contactIds: ["a", "b", "a"],
      people: ["p"],
      where: "contacts",
    });
    expect(added).toBe(3);
    expect(calls[0]).toEqual({
      fn: "contacts_assign",
      args: { _space: "space", _contacts: ["a", "b"], _people: ["p"] },
    });
    expect(track).toHaveBeenCalledWith("contacts_assigned", {
      count: 3,
      people: 1,
      where: "contacts",
      by_filter: false,
    });
  });

  it("does nothing without contacts or people", async () => {
    const { env, calls } = fakeEnv(() => 0);
    expect(await assignContacts(env, { spaceId: "s", contactIds: [], people: ["p"], where: "contacts" })).toBe(0);
    expect(calls).toEqual([]);
  });
});
