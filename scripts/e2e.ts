/**
 * `bun run e2e`: all end-to-end tests in batches, each with its own dev server.
 *
 * One `next dev` serving the whole suite grew to 14 GB in under half an hour and
 * the Mac ran out of memory (2026-12-22, 2027-01-01). Playwright starts the
 * server for each batch and stops it afterwards, which gives the memory back.
 *
 *   bun run e2e                          all tests, in batches
 *   bun run e2e --reporter=line          the same (also --workers=N)
 *   E2E_BATCHES=2,5 bun run e2e          only these batches
 *   bun run e2e tests/e2e/48-spaces.spec.ts, --last-failed, …
 *                                        anything else goes to Playwright as is
 *
 * After a batched run `--last-failed` knows the failures of every batch.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";

/**
 * The server takes 5.5 GB once the warm-up has opened the main pages and about
 * 0.2 GB more per test (measured 2027-01-01: 11 files ended at 8 GB).
 * Turbopack's own memory limit (turbopackMemoryLimit) made no real difference.
 */
const BATCH_SIZE = 6;
const SHOWCASE = ["11-generate.spec.ts", "64-showcase.spec.ts"];
const PHONE_SWEEP = "79-mobile-layout.spec.ts";
/** One sweep per server: a sweep opens every screen, and after two the server was at 9.7 GB. */
const SWEEP_PARTS = 8;
const OUT = "test-results";

type Stats = { expected: number; unexpected: number; flaky: number; skipped: number };

const args = process.argv.slice(2);
let current: ChildProcess | null = null;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    current?.kill(signal);
    process.exit(130);
  });
}

function playwright(extra: string[], env: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve) => {
    current = spawn("node_modules/.bin/playwright", ["test", ...extra], {
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
    current.on("error", () => resolve(1));
    current.on("exit", (code) => resolve(code ?? 1));
  });
}

function portTaken(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "localhost");
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
  });
}

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const batched = !process.env.E2E_BASE_URL && args.every((arg) => /^--(reporter|workers)=/.test(arg));
  if (!batched) return playwright(args);

  const reporter = args.find((arg) => arg.startsWith("--reporter="))?.slice("--reporter=".length) ?? "list";
  const options = args.filter((arg) => !arg.startsWith("--reporter="));
  const specs = readdirSync("tests/e2e").filter((name) => name.endsWith(".spec.ts")).sort();
  const rest = specs.filter((name) => ![...SHOWCASE, PHONE_SWEEP].includes(name));
  // The showcase needs the generator's pages compiled first and no second worker.
  const batches: { files: string[]; extra: string[] }[] = [{ files: SHOWCASE, extra: ["--workers=1"] }];
  for (let part = 1; part <= SWEEP_PARTS; part++) {
    const extra = ["--workers=1", "--fully-parallel", `--shard=${part}/${SWEEP_PARTS}`];
    batches.push({ files: [PHONE_SWEEP], extra });
  }
  for (let i = 0; i < rest.length; i += BATCH_SIZE) batches.push({ files: rest.slice(i, i + BATCH_SIZE), extra: [] });
  const only = process.env.E2E_BATCHES?.split(",").map(Number);

  if (await portTaken(3000)) {
    console.log("A server already runs on :3000. It is used for every batch and its memory is not given back.");
  }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const total: Stats = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  const failedTests: string[] = [];
  const failedBatches: number[] = [];
  for (const [index, { files, extra }] of batches.entries()) {
    const number = index + 1;
    if (only && !only.includes(number)) continue;
    console.log(`\n=== e2e batch ${number}/${batches.length}: ${files.join(" ")} ${extra.join(" ")}`);
    const output = `${OUT}/batch-${number}`;
    const report = `${OUT}/batch-${number}.json`;
    const code = await playwright(
      [
        ...files.map((name) => `tests/e2e/${name}`),
        ...options,
        ...extra,
        `--reporter=${reporter},json`,
        `--output=${output}`,
      ],
      { PLAYWRIGHT_JSON_OUTPUT_NAME: report },
    );
    if (code !== 0) failedBatches.push(number);
    const stats = readJson<{ stats: Stats }>(report)?.stats;
    if (stats) for (const key of Object.keys(total) as (keyof Stats)[]) total[key] += stats[key];
    failedTests.push(...(readJson<{ failedTests: string[] }>(`${output}/.last-run.json`)?.failedTests ?? []));
  }

  // What `playwright test --last-failed` reads.
  writeFileSync(
    `${OUT}/.last-run.json`,
    JSON.stringify({ status: failedBatches.length ? "failed" : "passed", failedTests }, null, 2),
  );
  console.log("\n=== e2e total");
  if (total.unexpected) console.log(`  ${total.unexpected} failed`);
  if (total.flaky) console.log(`  ${total.flaky} flaky`);
  if (total.skipped) console.log(`  ${total.skipped} skipped`);
  console.log(`  ${total.expected} passed`);
  if (failedBatches.length) console.log(`  failed batches: ${failedBatches.join(", ")}`);
  return failedBatches.length ? 1 : 0;
}

if (!existsSync("playwright.config.ts")) {
  console.error("Run it from the project root.");
  process.exit(1);
}
process.exit(await main());
