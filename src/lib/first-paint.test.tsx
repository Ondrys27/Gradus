import { act, render } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useIsFirstPaint } from "./first-paint";

function Probe({ seen }: { seen: boolean[] }) {
  seen.push(useIsFirstPaint());
  return null;
}

describe("useIsFirstPaint", () => {
  it("is true for everything in the first paint and false for later mounts", () => {
    const first: boolean[] = [];
    const { rerender } = render(
      <>
        <Probe seen={first} />
        <Probe seen={first} />
      </>,
    );
    expect(first).toEqual([true, true]);

    // A re-render keeps the answer the component started with.
    rerender(
      <>
        <Probe seen={first} />
        <Probe seen={first} />
      </>,
    );
    expect(first.every(Boolean)).toBe(true);

    // A page mounted after a client-side navigation animates.
    const later: boolean[] = [];
    render(<Probe seen={later} />);
    expect(later).toEqual([false]);
  });

  it("is true for a part hydrated after the app frame (a page streamed under its skeleton)", async () => {
    // The frame has hydrated already.
    render(<Probe seen={[]} />);
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Probe seen={[]} />);
    const seen: boolean[] = [];
    await act(async () => {
      hydrateRoot(container, <Probe seen={seen} />);
    });
    expect(seen[0]).toBe(true);
    expect(seen.every(Boolean)).toBe(true);
  });
});
