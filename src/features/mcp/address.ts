/**
 * The address of the Gradus MCP server, with nothing of Node in it, so the
 * browser (the wizard's step, Settings) can build it as well as the OAuth
 * code on the server (`oauth.ts` re-exports both).
 */

/** The MCP endpoint, the resource every token is for. */
export const MCP_PATH = "/api/mcp";

/** The resource of this server: its origin + /api/mcp, no trailing slash. */
export function canonicalResource(origin: string): string {
  return `${origin.replace(/\/+$/, "")}${MCP_PATH}`;
}
