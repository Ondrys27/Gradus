import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import { APP_OMITTED_NAMESPACES, withoutNamespaces } from "./client-messages";

const SRC = path.join(process.cwd(), "src");
/** Code that never runs inside the app's pages, with its own root and texts. */
const OUTSIDE_APP = [
  "app/(admin)",
  "app/(marketing)",
  "app/design-system",
  "features/admin",
  "features/marketing",
  "features/design-system",
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("the app's client messages", () => {
  it("leave out only namespaces that exist", () => {
    for (const name of APP_OMITTED_NAMESPACES) expect(Object.keys(cs)).toContain(name);
    const left = withoutNamespaces(cs, APP_OMITTED_NAMESPACES);
    expect(Object.keys(left)).not.toContain("admin");
    expect(Object.keys(left)).toContain("nav");
  });

  it("are not read in the browser by any code of the app", () => {
    const pattern = new RegExp(
      `useTranslations\\(\\s*["'\`](${APP_OMITTED_NAMESPACES.join("|")})(\\.|["'\`])`,
    );
    const offenders = files(SRC)
      .filter((file) => !OUTSIDE_APP.some((part) => path.relative(SRC, file).startsWith(part)))
      .filter((file) => pattern.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
