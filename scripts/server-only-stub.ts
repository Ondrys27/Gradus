/**
 * Preload for scripts that import server code outside Next.js:
 * `import "server-only"` throws outside a server component, so the scripts
 * get an empty module instead (bun --preload ./scripts/server-only-stub.ts).
 */
type Builder = { module: (name: string, load: () => { contents: string; loader: string }) => void };
const bun = (globalThis as unknown as { Bun: { plugin: (plugin: unknown) => void } }).Bun;

bun.plugin({
  name: "server-only-stub",
  target: "bun",
  setup(build: Builder) {
    build.module("server-only", () => ({ contents: "export {}", loader: "js" }));
  },
});
