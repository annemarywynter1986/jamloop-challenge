# JamLoop SDET Challenge — Anne Mary Wynter

Playwright + TypeScript end-to-end suite for the JamLoop campaign manager, plus
exploratory quality findings.

- **Tests:** [`e2e/`](e2e) — 34 tests (5 `@smoke`, 6 `@a11y`, 11 `@known-bug`), run in **Chromium, Firefox and WebKit** (84 runs per full run)
- **Accessibility:** axe (WCAG 2.1 A/AA) scans of every page and its error states, plus a keyboard Tab-order check axe can't do
- **Mutation testing:** [`scripts/mutation-test.mjs`](scripts/mutation-test.mjs) injects 13 realistic bugs into the app and checks the suite catches each one. **Score: 13/13 caught** ([report](docs/MUTATION_REPORT.md))
- **Quality findings:** [`QUALITY_FINDINGS.md`](QUALITY_FINDINGS.md) — 6 findings + accessibility / testability notes,
  with screenshot evidence in [`docs/evidence/`](docs/evidence) and a PDF copy at
  [`docs/QUALITY_FINDINGS.pdf`](docs/QUALITY_FINDINGS.pdf)
- **CI:** [`.github/workflows/e2e.yml`](.github/workflows/e2e.yml), runs on every push and PR (all three browsers, ~6 min on GitHub's runners); mutation test on demand and weekly ([`mutation.yml`](.github/workflows/mutation.yml))
- **Decisions I made where the brief was open:** [section 6](#6-decisions-and-assumptions)
- **What must happen before real customers use the app:** [section 7](#7-before-real-customers-use-this)

The application itself is unchanged; its original README is kept
[at the bottom](#about-the-application-original-readme).

---

## 1. Setup and running the tests

**Prerequisites:** Node.js 20+ (tested on 22 and 24). pnpm is pinned by the
project (`9.15.4`); if it isn't installed globally, use `npx pnpm@9.15.4` in place
of `pnpm` below.

```bash
pnpm install
pnpm exec playwright install chromium firefox webkit   # one-time browser download

pnpm test:e2e              # full suite: starts the app automatically, runs everything
```

Playwright starts the app with `pnpm dev` and stops it afterwards. If you
already have `pnpm dev` running on port 3000, the tests reuse it. To target a
different URL, set `BASE_URL=http://host:port`.

| Command | What it runs |
|---------|--------------|
| `pnpm test:e2e` | Everything, in Chromium, Firefox and WebKit (84 runs incl. 2 login setup steps), ~1.5 min locally |
| `pnpm test:e2e:chromium` | Everything, Chromium only (34 tests), ~35 s |
| `pnpm test:e2e:smoke` | `@smoke`: the 5 must-work journeys, Chromium, ~10 s |
| `pnpm test:e2e:a11y` | `@a11y`: axe scans and the keyboard check, Chromium |
| `pnpm test:e2e:regression` | Everything except `@known-bug` |
| `pnpm test:e2e:known-bugs` | Only the 11 tests that document open defects |
| `pnpm test:mutation` | Mutation test of the suite (~10 min), writes `docs/MUTATION_REPORT.md` |
| `pnpm test:e2e:ui` | Playwright UI mode for debugging |
| `pnpm test:e2e:report` | Open the last HTML report (traces, screenshots, video on failure) |
| `pnpm typecheck` | `tsc --noEmit` over app and tests |

> **Why the dev server?** `pnpm build` currently fails on an ESLint error in
> `src/lib/mock-db.ts`. It's the unused `_userId` parameter that causes BUG-002
> (see findings). Once that's fixed, switch `webServer.command` in
> `playwright.config.ts` to `pnpm build && pnpm start` to test the production bundle.

### Known-bug tests

The 9 `@known-bug` tests assert the **correct** behaviour and are marked with
`test.fail()` through a small `knownBug(id, summary)` helper. So:

- While the bug exists, the test fails as expected and the suite stays **green**.
  The bug stays visible in the report as an annotation linked to its finding ID.
- When someone fixes the bug, the test passes, Playwright reports it as
  **"Expected to fail, but passed"** and the suite turns red. That prompts
  removing the marker, and the test becomes a permanent regression check.

I checked this works in both directions: temporarily fixing the date swap in
`mock-db.ts` turned exactly the two BUG-001 tests red, and nothing else. Each
known-bug test fails on the assertion that names its bug (e.g. *"campaign with
budget 'abc' was saved"*), not on an unrelated timeout.

### Project layout

```
e2e/
├── auth.setup.ts            # logs in both seeded customers once, saves session state
├── data/
│   ├── users.ts             # seeded accounts and their campaigns
│   └── campaign-factory.ts  # buildCampaign(): valid, uniquely named, future-dated
├── fixtures/test.ts         # extended `test`: page objects, createCampaign(), knownBug()
├── pages/                   # page objects: login, campaigns list, campaign form
└── tests/
    ├── auth.spec.ts
    ├── campaign-create.spec.ts
    ├── campaign-edit.spec.ts
    ├── access-control.spec.ts
    └── accessibility.spec.ts  # axe scans + keyboard Tab-order check
scripts/
├── capture-evidence.mjs     # re-captures the findings screenshots into docs/evidence/
└── mutation-test.mjs        # injects bugs into the app, checks the suite catches them
docs/
├── evidence/                # one or more screenshots per finding, key detail outlined in red
├── MUTATION_REPORT.md       # latest mutation-test result
└── QUALITY_FINDINGS.pdf     # findings + screenshots in one printable file
```

To refresh the screenshots, start a **fresh** `pnpm dev` (the script edits seeded
campaigns to reproduce the bugs) and run `node scripts/capture-evidence.mjs`.

Conventions:
- **Locators are user-facing:** roles, labels, accessible names. MUI class
  names appear only inside page objects, where MUI exposes no accessible hook
  (error helper text, selected-value chips). No generated IDs, and no
  `data-testid`s were needed. MUI's sectioned date inputs and portal-rendered
  multi-selects are wrapped once in `CampaignFormPage`, so specs never deal with them.
- **Three browser engines.** Chromium, Firefox and WebKit run the same specs,
  with two documented exceptions: WebKit skips the UI sign-in spec, because it
  won't send the app's `Secure` cookie over `http://localhost` (production is
  HTTPS; every other WebKit test reuses a saved session), and accessibility
  runs once, in Chromium. Firefox surfaced a real automation problem: reading
  text from an element found by a combobox role query intermittently crashed
  the page, so the form object reads values via each field's visible label instead.
- **Wait for hydration before typing.** Next.js sends each form as HTML first,
  and React then takes it over. In WebKit on GitHub's slower runners, text typed
  in that gap was wiped (the Name field came back "required"). The page objects
  wait until React has attached to the form (`e2e/pages/hydration.ts`) before
  filling or submitting it.
- **No fixed waits** (`waitForTimeout`) anywhere. Every wait is a web-first assertion.
- **Self-contained data:** the app has one in-memory store per server and no
  reset hook. Each test creates its own uniquely named campaign and never edits
  seeded rows, so tests run fully parallel. The suite passed 3× repeated (83/83)
  across 5 workers with no flakes.
- **Timezone pinned** to UTC in the config, because the dashboard renders dates in
  UTC (findings, Observation A).

---

## 2. Why these workflows

I ranked workflows by **business impact × likelihood of breaking**, for an
advertiser-facing DSP:

| Workflow | Why it's high value | Spec |
|----------|---------------------|------|
| **Create a campaign** | The product's core job. It's also the widest form (12 fields, 3 custom widgets), so it covers most of the UI's input surface. The smoke test checks every field end-to-end: list row **and** the reloaded edit form. | `campaign-create.spec.ts` |
| **Edit a campaign** | Advertisers adjust live campaigns constantly. Saving writes data that controls when and where money is spent, so silent corruption here costs real money. This flow is where the two worst data bugs live. | `campaign-edit.spec.ts` |
| **Tenant isolation** | In a multi-advertiser product, one customer seeing another's budgets and targeting is a trust- and contract-level failure. It gets its own spec so it's never dropped as "just another edit test". | `access-control.spec.ts` |
| **Sign in / sign out / route guards** | The gate in front of everything else. It's cheap to test and a single regression blocks every user. | `auth.spec.ts` |

Validation tests (required fields, date order, ZIP format) are included because
they're cheap, catch the most common regressions in form-heavy apps, and
protect data quality downstream. I didn't automate low-risk static content
(home page marketing copy, footer).

---

## 3. What I'd add with more time

1. **API/contract layer.** Add a small seed/reset endpoint, or call the Server
   Actions directly, so preconditions take milliseconds instead of a UI
   round-trip. UI tests then exercise only the UI, and most validation rules move
   to fast API-level tests of the Zod schemas.
2. **Unit tests for the schemas** (`src/types/*.ts`) with Vitest. Table-driven
   boundary cases for budget, ZIP, dates and enums. These would have caught
   BUG-004 in milliseconds.
3. **Timezone matrix.** Run the date-related specs under `America/Los_Angeles`,
   `UTC` and `Asia/Tokyo` to lock down Observation A once it's fixed.
4. **Keyboard-only journeys:** create and edit a campaign without a mouse.
   (axe scans and a Tab-order check are already in.)
5. **Mobile viewport** for the campaign table, and WebKit sign-in over HTTPS
   (`next dev --experimental-https`) so the UI sign-in spec runs there too.
6. **Visual regression** of the dashboard table and form layouts (`toHaveScreenshot`).
7. **Session edge cases:** expired or tampered `SESSION_TOKEN` cookie (it's
   unsigned JSON today), concurrent edits from two tabs, back button after logout,
   double-submit while a save is in flight.
8. **Boundary data:** very long names, Unicode and emoji, budget `0` / huge
   values, all options selected, and many campaigns (table has no pagination).

---

## 4. Organizing hundreds of tests

- **Structure by feature/domain**, mirroring `src/features/`:
  `e2e/tests/{auth,campaigns,reporting,billing,…}/`. Each domain owns its page
  objects and data builders. Shared UI building blocks (MUI select, date field,
  table) become **component objects** that page objects compose, so a widget
  change is fixed in one place.
- **Tags drive selection, not folders:** `@smoke` (critical path, < 2 min),
  `@regression` (everything stable), `@known-bug`, plus area tags (`@campaigns`)
  and risk tags (`@security`, `@a11y`). Pipelines choose by tag.
- **Test pyramid.** Most rules go into unit and API tests. E2E stays for
  journeys that only make sense through the browser. When a UI test exists only to
  check a validation message, that's a sign it belongs lower in the pyramid.
- **Data:** builders/factories with unique IDs. Arrange through the API rather
  than the UI. One authenticated `storageState` per role, made once in a setup
  project. No test depends on another test's leftovers.
- **Scaling runtime:** Playwright **sharding** across CI machines
  (`--shard=i/n`) with blob reports merged into one HTML report, and
  `fullyParallel` kept on (made possible by isolated data).
- **Ownership and hygiene:** CODEOWNERS per domain folder, a flaky-test policy
  (quarantine tag, a ticket, a fix SLA, never a silent retry), lint rules for
  tests (`eslint-plugin-playwright`: no `waitForTimeout`, no focused tests), and
  a dashboard of slowest and flakiest tests.

---

## 5. CI/CD integration

A working GitHub Actions workflow is in
[`.github/workflows/e2e.yml`](.github/workflows/e2e.yml). It runs on every PR
and on pushes to `main`: install (pnpm, frozen lockfile) → typecheck → install
Chromium, Firefox and WebKit (retried up to 3 times, since a download hiccup
shouldn't fail a run) → **smoke** in Chromium (fail fast) → **full suite**
in all three browsers, including the axe scans → upload the HTML report and
the traces/videos of failures as artifacts. In CI the config turns on 1 retry
(flagging flakes instead of hiding them), `forbidOnly`, a JUnit reporter for
test-result widgets, and the `github` reporter, which shows each failing test
with its error message directly on the Actions run page.

Moving from one browser to three in CI surfaced two problems that never showed
on a fast laptop: the session-state folder didn't exist on a clean runner, and
WebKit on the slower runners lost typed text before React had hydrated the form.
Both are fixed at the cause (see Conventions), not hidden behind retries or waits.

A second workflow, [`mutation.yml`](.github/workflows/mutation.yml), runs the
mutation test on demand and every Monday. It's too slow for every push (a dev
server start plus a suite run per mutant), but a weekly run shows whether new
features are arriving without tests that would catch their regressions.

How I'd grow that into the delivery pipeline:

| Stage | Runs | Gate |
|-------|------|------|
| **PR** | lint + typecheck + unit + `@smoke` E2E (+ affected domains, via tags or changed paths) | Required check to merge, < 10 min |
| **Merge to main** | full regression, sharded, against a preview deploy | Blocks promotion to staging |
| **Post-deploy (staging/prod)** | `@smoke` against the live URL (`BASE_URL`) with dedicated test accounts | Triggers rollback / alert |
| **Nightly** | full suite × browsers × timezones + a11y + visual | Report to the team channel, tickets for new failures |

Plus: test against a **production build** once the lint error is fixed; use
**preview environments** per PR (e.g. Vercel) so E2E runs against real
infrastructure; keep secrets for test accounts in the CI secret store; publish
the merged HTML report so a failure is one click from its trace.

---

## 6. Decisions and assumptions

The brief was deliberately open, so these are the calls I made and why.

**Scope and approach**

| Decision | Why |
|----------|-----|
| **Left the application code unchanged.** Bugs are documented and covered by `@known-bug` tests instead of fixed. | The job here is to assess quality, not to rewrite the product. Fixing bugs quietly would also remove the evidence. Each `@known-bug` test asserts the *correct* behaviour and is wrapped in `test.fail()`, so it flips to "unexpectedly passed" the day the fix lands and someone has to remove the marker. |
| **Prioritised by business risk, not by page.** | Money (budgets, flight dates), data belonging to other customers, and sign-in come first. Marketing copy and the footer weren't automated. See [section 2](#2-why-these-workflows). |
| **Chromium, Firefox and WebKit on desktop; accessibility in Chromium only.** | The same specs run in all three engines. axe results don't depend on the engine, and Safari doesn't Tab to links by default, so one accessibility run is enough. Mobile viewports are on the [more-time list](#3-what-id-add-with-more-time). |
| **Mutation testing to prove the suite works.** | A green suite only shows the tests pass, not that they'd catch anything. Injecting realistic bugs (data leaks, auth bypass, silent data loss, broken validation) and checking each one fails the suite turns "I think these tests are good" into a number. |
| **Tests run against `pnpm dev`, not a production build.** | `pnpm build` fails on a lint error in the app. I didn't change app code to work around it (see the first row). The switch to `build && start` is a one-line config change once it's fixed. |
| **All test data is created through the UI, with unique names; seeded rows are never edited by the suite.** | The app has no API or reset hook and keeps data in memory. Unique data lets tests run in parallel and in any order. |
| **Locators use roles and labels, not CSS classes or test IDs.** | It's how users and assistive technology see the page, it survives styling changes, and it didn't require editing the app to add `data-testid`s. |
| **Browser timezone pinned to UTC.** | The dashboard shows dates in UTC (Observation A). Pinning makes results the same on every machine. The bug itself is documented, not hidden. |
| **Screenshot evidence is produced by a script** (`scripts/capture-evidence.mjs`), not by hand. | Anyone can regenerate it after a fix to confirm the change, and the screenshots can't drift from the steps in the findings. |

**Expected behaviour where the app didn't say.** The tests encode these
assumptions. If product disagrees, each one is a single assertion to change:

| Area | What the app does | What I assumed is correct | Reasoning |
|------|-------------------|--------------------------|-----------|
| Opening another customer's campaign | Shows it | **404 "not found"**, not 403 | A 403 confirms the campaign exists; a 404 leaks nothing. |
| End date equal to start date | Rejected | **Allowed** | The app's own error says end must be "on **or after**" start. A one-day flight is a normal ad buy. |
| ZIP+4 (`07102-1234`) | Rejected; accepts `07102-123` | **Accept 5 or 5+4 digits** | That's the USPS format. The current pattern looks like a typo (`{3}` instead of `{4}`). |
| Budget | Any text accepted | **Positive number only** | The field is labelled USD and anything downstream will do arithmetic on it. I didn't assume a minimum or maximum, because that's a business rule. |
| Password | Case-insensitive | **Case-sensitive** | Standard expectation. Case-folding cuts the password space. |
| Editing Devices | UI allows it; save ignores it | **Change is saved** | If a field shouldn't be editable, the UI must say so. Silently dropping input is the worst option. |
| Session | Trusted as written by the browser | **Server-issued and verified** | See BUG-006. |

**Severity scale used in the findings:** **High** means data is corrupted or
exposed, or an account can be taken over, with no workaround. **Medium** means
behaviour is wrong but visible, or there's a workaround. **Low** means cosmetic or
rare.

---

## 7. Before real customers use this

The brief asked me to treat this as code going to production. I would **not**
release the app in its current state. This is what I'd need to see first.

**Release blockers (must fix, and each fix verified by its test turning green):**

1. **BUG-006: forgeable sessions.** Replace the plain-JSON cookie with a signed
   (or server-stored) session, and check expiry on the server. Until this is
   fixed, every other access control is moot.
2. **BUG-002: cross-customer reads.** Check ownership on every read, not just on
   save. Then add an authorization test for **every** Server Action and route,
   called as the wrong user, not just the edit page.
3. **BUG-001: dates swapped on save** and **BUG-003: devices not saved.** Both
   silently corrupt the data that decides when and where ad budget is spent.
4. **The production build must pass** (`pnpm build`), and CI must test that
   build, not the dev server.
5. **Real data store and real auth.** The in-memory mock DB loses everything on
   restart and doesn't share data between server instances. Passwords are stored
   in plain text in source. Both are fine for a demo, not for customers.

**Should fix before launch (or ship with an agreed plan):**

- **BUG-004 validation.** Budget must be numeric, ZIP+4 accepted, same-day rule
  aligned with its message. Validation is shared with the server, so bad data
  reaches storage today.
- **BUG-005:** case-sensitive passwords, and the create page should send
  signed-out users to sign-in instead of failing after they've filled in the form.
- **Observation A:** store and display dates in one agreed timezone (the
  advertiser's account timezone is the usual choice).
- **Accessibility (Observation B):** fix the link-wrapped buttons, announce the
  sign-in error, and remove or implement "I forgot my password".
- **Basics I didn't see:** error monitoring and logging (the code uses
  `console.error`), rate limiting on sign-in, and a confirmation or success
  message after save.

**Testing still needed before I'd sign off (not done in this time box):**

- Unit tests for the validation schemas, and API-level authorization tests.
- Firefox, Safari/WebKit and a mobile viewport.
- An automated accessibility scan (axe) and a keyboard-only run of the main journeys.
- Session edge cases: expiry, logout in another tab, back button after logout,
  double-submit.
- Volume: the campaign table has no pagination, so check it with hundreds of
  campaigns.
- A security review of the real auth implementation once it exists.
- A post-deploy smoke run against the live environment, with alerting.

---

## About the application (original README)

## Getting Started

This is a NextJS proof of concept application developed for the JamLoop UI challenge.

- This project uses eslint to enforce unidirectional import rules, and file naming conventions.
- Material UI has been used as a component library. MUI has an extensive list of components and it's component interface lends itself really well to creating design systems. Are there better choices for NextJS? Potentially, but that's out of scope for this POC.
- Hook forms has been used for client-side form validation.
- Zod has been used to define entities and for server-side validation as well as a resolver for hook forms.
- Prettier and eslint is used for formatting and linting. 
- Project structure follows a derivative of Bulletproof React.

### Developing
First, run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
You can log in by using these two hard-coded customer accounts:

- 1@test.com/Test123
- 2@test.com/Test123

### Building
To run a production optimized build:

```bash
pnpm build
```

You can serve the production build locally by calling:

```bash
pnpm start
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Production-ready checklist

- Set up Storybook.
- Set up Husky and Commitizen to enforce commit message and code linting, formatting is done prior to commiting changes remotely.
- Set up import order eslint plugin to format and order imports (cleaner, feels nice).
- Improve documentation including how to effectively contribute to the repo, project structure, code conventions and standards etc.
  - This could potentially include component templates/scaffolding if necessary.
- Material UI components should be wrapped with project-defined components, this allows for easier customisation of consumption patterns as well as improve the ability to refactor in the future.
- Integrate with a real backend, instead of mocks. 
- Look at using a middleware for optimistic page permission evaluation. Right not it's all done server side, but some of that can be pushed to the client.
- Image optimization for static images to improve page load performance.
- Create clear and re-usable patterns for interacting with Forms and Server Actions/Client API calls.
- Create clear pattern for page metadata, including implementation of breadcrumbs.
- Set up testing, E2E using Cypress or Playwright, unit testing for component library/highly reusable items using React Testing Library and Vitest or Jest.
- Set up environment configuration.
