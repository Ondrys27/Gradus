import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONTENT_HYDRATION_GRACE_MS,
  holdUntilContent,
  isContentHydrated,
  resetContentHydrated,
  routeContentHydrated,
  whenContentHydrated,
} from "./content-hydrated";

function Page() {
  return (
    <main>
      <p>Notice</p>
      <section>
        <h1>Title</h1>
        <ul>
          <li>Row</li>
        </ul>
      </section>
    </main>
  );
}

function serverHtml() {
  const container = document.createElement("div");
  container.innerHTML = renderToString(<Page />);
  document.body.appendChild(container);
  return container;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  resetContentHydrated();
});

describe("routeContentHydrated", () => {
  it("is false for server HTML React has not hydrated yet, true once it has", async () => {
    const container = serverHtml();
    const main = container.querySelector("main");
    expect(routeContentHydrated(main)).toBe(false);
    await act(async () => {
      hydrateRoot(container, <Page />);
    });
    expect(routeContentHydrated(main)).toBe(true);
  });

  it("is false while a section's skeleton is on screen", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const { createRoot } = await import("react-dom/client");
    await act(async () => {
      createRoot(container).render(
        <main>
          <div data-route-loading="" />
        </main>,
      );
    });
    expect(routeContentHydrated(container.querySelector("main"))).toBe(false);
  });

  it("waits for nothing without the app's <main>", () => {
    expect(routeContentHydrated(null)).toBe(true);
  });
});

describe("holdUntilContent", () => {
  it("hands a finished read over only once the page has hydrated", async () => {
    const container = serverHtml();
    const delivered = vi.fn();
    void holdUntilContent(async () => "data", undefined).then(delivered);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(delivered).not.toHaveBeenCalled();
    expect(isContentHydrated()).toBe(false);

    await act(async () => {
      hydrateRoot(container, <Page />);
    });
    await whenContentHydrated();
    await Promise.resolve();
    expect(delivered).toHaveBeenCalledWith("data");
    expect(isContentHydrated()).toBe(true);
  });

  it("holds an error the same way and passes it on", async () => {
    const container = serverHtml();
    const failed = vi.fn();
    void holdUntilContent(async () => {
      throw new Error("read failed");
    }, undefined).catch(failed);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(failed).not.toHaveBeenCalled();
    await act(async () => {
      hydrateRoot(container, <Page />);
    });
    await whenContentHydrated();
    await Promise.resolve();
    expect(failed).toHaveBeenCalledWith(new Error("read failed"));
  });

  it("is the read itself once the page has hydrated", async () => {
    resetContentHydrated(true);
    const queryFn = vi.fn(async (context: { key: string }) => context.key);
    await expect(holdUntilContent(queryFn, { key: "k" })).resolves.toBe("k");
    expect(queryFn).toHaveBeenCalledWith({ key: "k" });
  });

  it("lets the reads through a few seconds after the document loaded, hydrated or not", async () => {
    vi.useFakeTimers();
    serverHtml();
    const delivered = vi.fn();
    void holdUntilContent(async () => 1, undefined).then(delivered);
    // jsdom's document has loaded already.
    await vi.advanceTimersByTimeAsync(CONTENT_HYDRATION_GRACE_MS - 200);
    expect(delivered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(delivered).toHaveBeenCalledWith(1);
  });
});
