import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 36 rule: price lists, offers and their PDF, sorting and filters of
 * contacts, assigning contacts and switching companies (one, several, "All
 * companies") are plain code over the database. None of their files may reach
 * a model: no AI SDK, no Anthropic client, no /api/grady. Grady and the
 * connector use them only as operations (src/features/grady/tools/defs).
 */
const ROOT = path.resolve(__dirname, "../../../..");

/** Whole folders: every source file below them. */
const FOLDERS = [
  "src/features/contacts/assign",
  "src/features/price-lists",
  "src/features/offers",
  "src/features/account/all-spaces",
  "src/app/api/offers",
  "src/app/(offer)",
  "src/app/api/space",
  "src/app/(app)/app/prostor",
  "src/app/(app)/app/pipeline/nabidky",
  "src/app/(app)/app/nastaveni/prace/nabidky",
];

/** Single files of features that share a folder with other code. */
const FILES = [
  // Sorting, filters and columns of contacts (36.2)
  "src/features/contacts/list-filter.ts",
  "src/features/contacts/list-input.ts",
  "src/features/contacts/list-prefs.ts",
  "src/features/contacts/list-view.ts",
  "src/features/contacts/contact-list.tsx",
  "src/features/contacts/contact-view-bar.tsx",
  "src/features/contacts/column-label.ts",
  "src/features/contacts/queries.ts",
  "src/features/pipeline/contact-picker.tsx",
  // Owners and assigning in the company (36.1)
  "src/features/workers/data-scope.ts",
  // Switching companies (36.5, 36.6)
  "src/features/account/spaces.ts",
  "src/features/account/space-cookie.ts",
  "src/features/account/space-switch.tsx",
  "src/features/account/space-name-dialog.tsx",
  "src/features/account/server/switch-space.ts",
  "src/components/layout/space-switcher.tsx",
  // The shared PDF renderer of offers and invoices
  "src/features/invoices/document/pdf-render.tsx",
  "src/features/invoices/document/primitives.ts",
];

const SOURCE = /\.(ts|tsx)$/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return SOURCE.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const ALL = [
  ...FOLDERS.flatMap((folder) => walk(path.join(ROOT, folder))),
  ...FILES.map((file) => path.join(ROOT, file)),
];

/** Anything that reaches a model. */
const AI =
  /@anthropic-ai\/|from ["']ai["']|@ai-sdk\/|["']openai["']|api\.anthropic\.com|\/api\/grady|createAnthropic|streamModel|planCall|chooseModel|features\/grady\/server/;

describe("phase 36 features never call a model", () => {
  it("every listed file exists", () => {
    for (const file of [...FOLDERS, ...FILES]) {
      expect(existsSync(path.join(ROOT, file)), file).toBe(true);
    }
  });

  it.each(ALL.map((file) => [path.relative(ROOT, file), file]))("%s", (_name, file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(AI);
  });

  it("the pattern catches a model call", () => {
    for (const bad of [
      'import Anthropic from "@anthropic-ai/sdk";',
      'await fetch("/api/grady", { method: "POST" });',
      "const client = createAnthropic(admin);",
      'import { streamModel } from "@/features/grady/server/model";',
    ]) {
      expect(bad).toMatch(AI);
    }
  });

  it("covers the files of the features", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(60);
  });
});
