// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PriceCell } from "./price-cell";

afterEach(cleanup);

function setup(overrides: Partial<Parameters<typeof PriceCell>[0]> = {}) {
  const onCommit = vi.fn(() => true);
  const onMove = vi.fn();
  const onPasteText = vi.fn(() => true);
  render(
    <PriceCell
      cellKey="a:name"
      value="Okno"
      label="Name"
      onCommit={onCommit}
      onMove={onMove}
      onPasteText={onPasteText}
      {...overrides}
    />,
  );
  return { input: screen.getByLabelText("Name") as HTMLInputElement, onCommit, onMove, onPasteText };
}

describe("PriceCell", () => {
  it("saves on Enter once, even though the blur that follows would save again", () => {
    const { input, onCommit, onMove } = setup();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Dveře" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("Dveře");
    expect(onMove).toHaveBeenCalledWith("enter");
  });

  it("goes back on Escape and saves nothing", () => {
    const { input, onCommit } = setup();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe("Okno");
  });

  it("goes back to its value and marks itself when the text is refused", () => {
    const { input } = setup({ onCommit: () => false });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "???" } });
    fireEvent.blur(input);
    expect(input.value).toBe("Okno");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("does not save an unchanged cell", () => {
    const { input, onCommit } = setup();
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("walks the grid with the arrows", () => {
    const { input, onMove } = setup();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(onMove.mock.calls).toEqual([["down"], ["up"]]);
  });

  it("hands over a paste of several cells or lines, but not a single word", () => {
    const { input, onPasteText } = setup();
    const paste = (text: string) =>
      fireEvent.paste(input, { clipboardData: { getData: () => text } });
    paste("slovo");
    expect(onPasteText).not.toHaveBeenCalled();
    paste("Okno\t1200\nDveře\t3000");
    expect(onPasteText).toHaveBeenCalledWith("Okno\t1200\nDveře\t3000");
  });
});
