import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduleTaskEmails } from "./dispatch-client";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/app/ukoly-crm");
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("scheduleTaskEmails", () => {
  it("sends one request a moment after the last change", () => {
    scheduleTaskEmails();
    scheduleTaskEmails();
    vi.advanceTimersByTime(1400);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/task-notify", { method: "POST", keepalive: true });
  });

  it("sends a waiting request at once when the page is left, and not again", () => {
    scheduleTaskEmails();
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaving with nothing waiting sends nothing", () => {
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing outside the app", () => {
    window.history.replaceState(null, "", "/cenik");
    scheduleTaskEmails();
    vi.advanceTimersByTime(5000);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
