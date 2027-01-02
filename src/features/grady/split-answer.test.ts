import { describe, expect, it } from "vitest";
import { splitAnswer } from "./split-answer";

describe("splitAnswer", () => {
  it("keeps a short answer in one bubble", () => {
    expect(splitAnswer("Ahoj\nsvěte")).toEqual(["Ahoj\nsvěte"]);
  });
  it("cuts at paragraphs", () => {
    expect(splitAnswer("a\n\nb")).toEqual(["a", "b"]);
  });
  it("puts the rest into the last of three bubbles", () => {
    expect(splitAnswer("a\n\nb\n\nc\n\nd\n\ne")).toEqual(["a", "b", "c\n\nd\n\ne"]);
  });
  it("does not tear a code block", () => {
    const text = "a\n\n```\nx\n\ny\n```";
    expect(splitAnswer(text)).toEqual([text]);
  });
  it("returns an empty answer as is", () => {
    expect(splitAnswer("  ")).toEqual(["  "]);
  });
});
