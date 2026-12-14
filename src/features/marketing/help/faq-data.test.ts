import { afterEach, describe, expect, it, vi } from "vitest";

const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (load: unknown) => load }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { loadPublishedFaq } from "./faq-data";

describe("loadPublishedFaq", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows no questions instead of failing the build when the database key is missing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    createAdminClient.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set");
    });
    await expect(loadPublishedFaq("cs")).resolves.toEqual([]);
    expect(log).toHaveBeenCalledOnce();
  });

  it("shows no questions when the query fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const query: Record<string, unknown> = {};
    for (const method of ["from", "select", "eq", "order", "limit"]) query[method] = () => query;
    query.then = (resolve: (value: unknown) => void) => resolve({ data: null, error: { message: "down" } });
    createAdminClient.mockReturnValue(query);
    await expect(loadPublishedFaq("en")).resolves.toEqual([]);
  });
});
