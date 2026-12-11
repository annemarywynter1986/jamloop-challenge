// Mutation test of the E2E suite: does it actually catch regressions?
//
// For each mutant below, the script injects one realistic bug into the app,
// starts a fresh dev server, runs the regression suite (Chromium, everything
// except @known-bug), and records whether any test failed ("killed") or the
// suite stayed green ("survived"). It writes docs/MUTATION_REPORT.md.
//
//   node scripts/mutation-test.mjs            # all mutants
//   node scripts/mutation-test.mjs M3 M7      # just these
//
// Mutations are applied to the working tree and restored after each run, so
// the script refuses to start if src/ has uncommitted changes. If it is
// interrupted, `git checkout -- src` restores the app.
import { spawn, execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const BIN = resolve(ROOT, "node_modules/.bin");
const PORT = 3100; // away from a dev server you may already have on 3000
const BASE_URL = `http://localhost:${PORT}`;

// Each mutant is a single find/replace; `find` must occur exactly once.
const MUTANTS = [
  {
    id: "M1", risk: "Tenant data leak",
    what: "Dashboard stops filtering campaigns by owner",
    file: "src/lib/mock-db.ts",
    find: "(campaign) => campaign.userId === userId,",
    replace: "(campaign) => !!campaign,",
  },
  {
    id: "M2", risk: "Tenant data tampering",
    what: "Save no longer checks the campaign belongs to the user",
    file: "src/lib/mock-db.ts",
    find: "existing.id === campaign.id && existing.userId === userId,",
    replace: "existing.id === campaign.id,",
  },
  {
    id: "M3", risk: "Auth bypass",
    what: "Any password is accepted for a known user",
    file: "src/lib/mock-auth-service.ts",
    find: "if (user.password.toLowerCase() !== password.toLowerCase()) {",
    replace: "if (user.password === null) {",
  },
  {
    id: "M4", risk: "Account enumeration",
    what: "Unknown usernames get a different error from wrong passwords",
    file: "src/features/auth/actions/login-action.ts",
    find: 'case "INCORRECT_PASSWORD":\n    case "USER_NOT_FOUND":\n      return "Username or password is incorrect.";',
    replace: 'case "USER_NOT_FOUND":\n      return "No account found for that username.";\n    case "INCORRECT_PASSWORD":\n      return "Username or password is incorrect.";',
  },
  {
    id: "M5", risk: "Auth bypass",
    what: "Protected pages no longer send signed-out visitors to /login",
    file: "src/utils/auth.ts",
    find: 'redirect("/login");',
    replace: 'redirect("/");',
  },
  {
    id: "M6", risk: "Session not ended",
    what: "Log out no longer clears the session cookie",
    file: "src/actions/logout-action.ts",
    find: "cookiesStore.delete(SESSION_TOKEN_COOKIE_NAME);",
    replace: "void cookiesStore;",
  },
  {
    id: "M7", risk: "Silent data loss",
    what: "Create reports success but never stores the campaign",
    file: "src/lib/mock-db.ts",
    find: "this.campaignsTable.push({",
    replace: "void ({",
  },
  {
    id: "M8", risk: "Silent data loss",
    what: "Edit reports success but ignores the submitted values",
    file: "src/lib/mock-db.ts",
    find: "...existing,\n            ...campaign,",
    replace: "...existing,",
  },
  {
    id: "M9", risk: "Invalid campaign saved",
    what: "End-before-start date check removed",
    file: "src/types/campaign.ts",
    find: "(data) => data.endDate > data.startDate,",
    replace: "(data) => !!data,",
  },
  {
    id: "M10", risk: "Invalid campaign saved",
    what: "Required text fields can be left empty",
    file: "src/utils/validation.ts",
    find: "z.string(messages(name)).trim().min(1, required(name));",
    replace: "z.string(messages(name)).trim();",
  },
  {
    id: "M11", risk: "Invalid campaign saved",
    what: "ZIP code format check removed",
    file: "src/types/target-geography.ts",
    find: '.regex(/^[0-9]{5}(?:-[0-9]{3})?$/)',
    replace: "",
  },
  {
    id: "M12", risk: "Wrong data shown",
    what: "Dashboard Devices column shows publishers",
    file: "src/app/customer/campaigns/page.tsx",
    find: '<TableCell>{row.devices.join(", ")}</TableCell>',
    replace: '<TableCell>{row.publishers.join(", ")}</TableCell>',
  },
  {
    id: "M13", risk: "Wrong data shown",
    what: "Dashboard start date rendered in a different format",
    file: "src/app/customer/campaigns/page.tsx",
    find: "<TableCell>{row.startDate.toISOString().slice(0, 10)}</TableCell>",
    replace: "<TableCell>{row.startDate.toDateString()}</TableCell>",
  },
];

const env = { ...process.env, PATH: `${BIN}:${process.env.PATH}`, PORT: String(PORT), BASE_URL };

async function startServer() {
  const server = spawn("pnpm", ["dev", "--port", String(PORT)], { cwd: ROOT, env, detached: true, stdio: "ignore" });
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${BASE_URL}/login`)).ok) return server;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  stopServer(server);
  throw new Error("dev server did not start");
}

function stopServer(server) {
  try {
    process.kill(-server.pid, "SIGTERM"); // the whole process group: pnpm + next
  } catch {}
}

function runSuite() {
  return new Promise((done) => {
    const args = ["test", "--project=chromium", "--grep-invert", "@known-bug", "--reporter=json", "--retries=0"];
    const child = spawn(resolve(BIN, "playwright"), args, { cwd: ROOT, env: { ...env, CI: "" } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("close", () => {
      const report = JSON.parse(out);
      const failed = [];
      const walk = (suite) => {
        suite.suites?.forEach(walk);
        for (const spec of suite.specs ?? [])
          for (const t of spec.tests) if (t.status === "unexpected") failed.push(spec.title);
      };
      report.suites.forEach(walk);
      const ran = report.stats.expected + report.stats.unexpected + report.stats.flaky;
      done({ ran, failed: [...new Set(failed)], errors: report.errors ?? [] });
    });
  });
}

async function runOnce(label) {
  let server;
  for (let attempt = 1; !server; attempt++) {
    try {
      server = await startServer();
    } catch (e) {
      // next/font downloads Roboto from Google at startup and occasionally fails.
      if (attempt === 3) throw e;
    }
  }
  try {
    const result = await runSuite();
    console.log(`${label}: ${result.ran} tests ran, ${result.failed.length} failed`);
    return result;
  } finally {
    stopServer(server);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const dirty = execFileSync("git", ["status", "--porcelain", "src"], { cwd: ROOT, encoding: "utf8" });
if (dirty.trim()) {
  console.error("src/ has uncommitted changes; commit or stash them first.");
  process.exit(1);
}

const only = process.argv.slice(2);
const selected = only.length ? MUTANTS.filter((m) => only.includes(m.id)) : MUTANTS;

const baseline = await runOnce("baseline");
if (baseline.ran === 0 || baseline.failed.length) {
  console.error("Baseline is not green, so mutation results would mean nothing:", baseline);
  process.exit(1);
}

const results = [];
let restore;
process.on("SIGINT", async () => {
  if (restore) await restore();
  process.exit(130);
});

for (const m of selected) {
  const path = resolve(ROOT, m.file);
  const original = await readFile(path, "utf8");
  if (original.split(m.find).length !== 2) throw new Error(`${m.id}: target text must appear exactly once in ${m.file}`);
  restore = () => writeFile(path, original);
  await writeFile(path, original.replace(m.find, m.replace));
  try {
    const r = await runOnce(m.id);
    // A run where nothing executed is a broken mutant, not a surviving one.
    const status = r.ran === 0 ? "ERROR" : r.failed.length ? "killed" : "SURVIVED";
    results.push({ ...m, status, caughtBy: r.failed });
  } finally {
    await restore();
    restore = undefined;
  }
}

const killed = results.filter((r) => r.status === "killed").length;
const rows = results.map(
  (r) =>
    `| ${r.id} | ${r.risk} | ${r.what} (\`${r.file}\`) | ${r.status === "killed" ? "✅ killed" : `❌ ${r.status}`} | ${r.caughtBy.map((t) => `"${t}"`).join("<br>") || "—"} |`,
);
const report = `# Mutation test report

Generated ${new Date().toISOString()} by \`node scripts/mutation-test.mjs\`.
Suite under test: the regression suite in Chromium (\`--grep-invert @known-bug\`), ${baseline.ran} tests, green on the unmodified app.

**Mutation score: ${killed}/${results.length}**

| ID | Risk | Injected regression | Result | Caught by |
|----|------|---------------------|--------|-----------|
${rows.join("\n")}

## How to read this

- Each mutant is one deliberate, realistic bug, chosen from the risks in the
  README ("Why these workflows"). **Killed** means at least one test failed, so
  the suite would have blocked that regression. **Survived** means the suite
  stayed green: a gap to close.
- This checks the suite guards the risks it claims to. It isn't exhaustive; a
  tool like Stryker would generate far more mutants.
- Known-bug tests are excluded on purpose: they're expected to fail already,
  so they can't signal a new regression.
`;
await writeFile(resolve(ROOT, "docs/MUTATION_REPORT.md"), report);
console.log(`\nMutation score: ${killed}/${results.length}. Report: docs/MUTATION_REPORT.md`);
process.exit(killed === results.length ? 0 : 1);
