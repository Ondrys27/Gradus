import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { navItems, workerOnlyItems } from "./nav-items";

const APP = path.join(process.cwd(), "src", "app", "(app)", "app");

/** Where a section's page lives: the dashboard in its own group, the rest under their address. */
function folderOf(href: string): string {
  const rest = href.replace(/^\/app\/?/, "");
  return rest ? path.join(APP, ...rest.split("/")) : path.join(APP, "(home)");
}

describe("section skeletons (35.1)", () => {
  it("every section of the menu has a loading.tsx next to its page", () => {
    const missing = [...navItems, ...workerOnlyItems]
      .filter((item) => !existsSync(path.join(folderOf(item.href), "loading.tsx")))
      .map((item) => item.href);
    expect(missing).toEqual([]);
  });

  it("the dashboard's skeleton is its own, not the fallback of every page under /app", () => {
    expect(existsSync(path.join(APP, "loading.tsx"))).toBe(false);
    expect(existsSync(path.join(APP, "(home)", "page.tsx"))).toBe(true);
  });
});
