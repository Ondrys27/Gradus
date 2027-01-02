import { z } from "zod";
import { createSpaceInput } from "@/features/account/create-space";
import { createSpace, renameSpace } from "@/features/account/server/create-space";
import { COMPANY_NAME_MAX, spaceLinkPath } from "@/features/account/spaces";
import { INDUSTRY_KEYS } from "@/features/onboarding/industries";
import { defineTool, ToolError } from "../types";
import { quoted, uuid } from "./shared";

/**
 * The account's own companies (38.1): add one and rename one, for Grady and
 * for connected apps (the same definition). Listing and switching are the
 * connector's switch_space (without spaceId it lists the companies); Grady
 * works in the company that is open. Creating makes the company's technical
 * account with the admin API on the server (createSpace); the person comes
 * from the session and space_create_finish() checks everything again.
 */

const CREATE_ERRORS: Record<string, string> = {
  spaceLimit:
    "The user already has as many own companies as allowed; they can archive one in Settings → Company.",
  readOnly: "The account is read only (the trial or the plan ended); no new company until it is paid.",
  invalid: "Check the name, the currency (ISO 4217) and the language (cs or en).",
  forbidden: "This account can not add a company (its plan covers no more).",
  failed: "The company could not be created; try again later.",
};

export const companyAccountTools = [
  defineTool({
    name: "create_space",
    section: "settings",
    action: null,
    ownerOnly: true,
    kind: "write",
    risk: "confirm",
    description:
      "Add a new own company (a separate space with its own deals, contacts, tasks, finance and people) under the user's account, with the user as its owner. Free, it runs on the user's plan; at most the administration's cap of own companies. Only when the user asks for a new company, never to sort data. The new company gets default deal stages and contact tables; later calls still act in the company open now: a connected app switches with switch_space, in the app the user opens it from the card.",
    input: z.object({
      name: z.string().trim().min(1).max(COMPANY_NAME_MAX).describe("The company's name."),
      industry: z.enum(INDUSTRY_KEYS).optional().describe("Its industry, when the user named one."),
      currency: z
        .string()
        .length(3)
        .optional()
        .describe("ISO 4217 code; the user's currency when left out."),
      locale: z
        .enum(["cs", "en"])
        .optional()
        .describe("The language of its stage and table names; the user's when left out."),
    }),
    describe: (input, t) => t("create_space", { name: quoted(input.name) }),
    async execute(ctx, input) {
      const raw = {
        name: input.name,
        industry: input.industry ?? null,
        currency: (input.currency ?? ctx.settings.currency).toUpperCase(),
        locale: input.locale ?? (ctx.locale === "cs" ? "cs" : "en"),
      };
      if (!createSpaceInput.safeParse(raw).success) throw new ToolError("invalid");
      const result = await createSpace(ctx.db, ctx.userId, raw, ctx.via === "mcp" ? "mcp" : "grady");
      if (!result.ok) {
        const code =
          result.error === "cap"
            ? "spaceLimit"
            : result.error === "readOnly"
              ? "readOnly"
              : result.error === "invalid"
                ? "invalid"
                : result.error === "plan" || result.error === "notAllowed"
                  ? "forbidden"
                  : "failed";
        throw new ToolError(code, CREATE_ERRORS[code]);
      }
      return {
        output: { spaceId: result.spaceId, name: result.name, created: true },
        summary: ctx.t("create_space", { name: quoted(result.name) }),
        href: spaceLinkPath(result.spaceId),
      };
    },
    undoable: false,
    invalidates: [],
  }),
  defineTool({
    name: "rename_space",
    section: "settings",
    action: null,
    ownerOnly: true,
    kind: "write",
    risk: "instant",
    description:
      "Rename one of the user's own companies: the company open now, or another own company by spaceId (switch_space lists them). The name shows in the company switcher and to the people invited there. Renaming again brings the old name back.",
    input: z.object({
      name: z.string().trim().min(1).max(COMPANY_NAME_MAX).describe("The new name."),
      spaceId: uuid.optional().describe("An own company; the open one when left out."),
    }),
    describe: (input, t) => t("rename_space", { name: quoted(input.name) }),
    async execute(ctx, input) {
      const space = input.spaceId ?? ctx.workspaceId;
      // A connected app stays inside the companies its grant allows: another
      // company only after switch_space (which checks the grant), never by id.
      if (ctx.via === "mcp" && space !== ctx.workspaceId) {
        throw new ToolError(
          "spaceNotAllowed",
          "Switch to that company with switch_space first, then rename it.",
        );
      }
      const result = await renameSpace(ctx.db, ctx.userId, space, input.name, ctx.via === "mcp" ? "mcp" : "grady");
      if (!result.ok) throw new ToolError(result.error === "notFound" ? "notFound" : result.error);
      return {
        output: { spaceId: space, name: result.name },
        summary: ctx.t("rename_space", { name: quoted(result.name) }),
        href: null,
      };
    },
    undoable: false,
    invalidates: [],
  }),
];
