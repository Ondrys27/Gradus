import { describe, expect, it } from "vitest";
import { armPreviewGuard, isWriteRequest, previewBlocksRequest } from "./preview";

const REST = "https://x.supabase.co/rest/v1";
const STORAGE = "https://x.supabase.co/storage/v1";

describe("the write guard of “View as” (32.1)", () => {
  it("tells writes from reads", () => {
    expect(isWriteRequest(`${REST}/contacts?select=id`, "GET")).toBe(false);
    expect(isWriteRequest(`${REST}/contacts`, "POST")).toBe(true);
    expect(isWriteRequest(`${REST}/contacts?id=eq.1`, "PATCH")).toBe(true);
    expect(isWriteRequest(`${REST}/contacts?id=eq.1`, "DELETE")).toBe(true);
    expect(isWriteRequest(`${REST}/rpc/global_search`, "POST")).toBe(false);
    expect(isWriteRequest(`${REST}/rpc/activity_feed`, "POST")).toBe(false);
    // Functions that write by themselves when a screen opens (K32).
    expect(isWriteRequest(`${REST}/rpc/chat_mark_read`, "POST")).toBe(true);
    expect(isWriteRequest(`${REST}/rpc/account_notifications_read`, "POST")).toBe(true);
    expect(isWriteRequest(`${REST}/rpc/move_contact`, "POST")).toBe(true);
    expect(isWriteRequest(`${STORAGE}/object/sign/invoices/a.pdf`, "POST")).toBe(false);
    expect(isWriteRequest(`${STORAGE}/object/list/chat`, "POST")).toBe(false);
    expect(isWriteRequest(`${STORAGE}/object/avatars/me.jpg`, "POST")).toBe(true);
    expect(isWriteRequest(`${STORAGE}/object/avatars/me.jpg`, "PUT")).toBe(true);
  });

  it("refuses writes only while armed", () => {
    expect(previewBlocksRequest(`${REST}/contacts`, "POST")).toBe(false);
    armPreviewGuard(true);
    expect(previewBlocksRequest(`${REST}/contacts`, "POST")).toBe(true);
    expect(previewBlocksRequest(`${REST}/contacts`, "GET")).toBe(false);
    armPreviewGuard(false);
    expect(previewBlocksRequest(`${REST}/contacts`, "POST")).toBe(false);
  });
});
