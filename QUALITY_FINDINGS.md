# Quality Findings

Exploratory testing of the JamLoop campaign manager, run against `pnpm dev`
(Next.js 15.1.6) in Chromium on 2026-12-09. Every finding below was reproduced
in the browser, has screenshot evidence in [`docs/evidence/`](docs/evidence)
(re-capture with `node scripts/capture-evidence.mjs`; PDF copy: [`docs/QUALITY_FINDINGS.pdf`](docs/QUALITY_FINDINGS.pdf)), and has an automated test tagged `@known-bug` that
asserts the **correct** behaviour (see [README](README.md#known-bug-tests)).

| ID | Finding | Severity | Test |
|----|---------|----------|------|
| BUG-001 | Saving a campaign swaps its start and end dates | **High** | `campaign-edit.spec.ts` |
| BUG-002 | Any signed-in customer can open another customer's campaign by URL | **High** | `access-control.spec.ts` |
| BUG-003 | Changes to target devices are silently discarded on save | Medium | `campaign-edit.spec.ts` |
| BUG-004 | Campaign form validation gaps: budget, ZIP+4, same-day dates | Medium | `campaign-create.spec.ts` |
| BUG-005 | Authentication gaps: case-insensitive password, unprotected create page | Medium | `auth.spec.ts` |
| BUG-006 | Anyone can sign in as any customer by writing their own session cookie | **High** | `access-control.spec.ts` |

Further observations (timezone, accessibility, testability) follow the six
findings. BUG-006 was found during a second review on 2026-12-11.

---

## BUG-001 — Saving a campaign swaps its start and end dates

**Severity:** High

**Description**
Every save on the Edit Campaign page writes the start date into the end date
and the end date into the start date, even when the user never touched the date
fields. The record is then invalid (end before start), so the next attempt to
save it fails validation. The customer has to notice the swap and correct both
dates before they can make any further change.

Root cause: `MockDb.updateCampaign` (`src/lib/mock-db.ts`) assigns
`startDate: campaign.endDate` and `endDate: campaign.startDate`.

**Steps to reproduce**
1. Sign in as `1@test.com` / `Test123`.
2. Note the dates of **Campaign Two** in the list (e.g. start 2026-12-11, end 2026-12-14).
3. Open **Campaign Two**, change the Budget to `3600`, click **Save Campaign**.
4. Look at Campaign Two's row in the list.
5. Open Campaign Two again and click **Save Campaign** without changing anything.

**Expected behavior**
Dates are unchanged after step 3. Step 5 saves successfully.

**Actual behavior**
After step 3 the list shows start 2026-12-14 and end 2026-12-11 (swapped).
Step 5 is blocked with "End date must be on or after start date."

**Why High:** it silently corrupts campaign scheduling data on the most common
edit action. For a CTV ad platform, flight dates decide when budget is spent.

**Evidence**

![Before: Campaign Two with its seeded dates (start before end).](docs/evidence/bug-001-1-before-save.png)
*Before: Campaign Two with its seeded dates (start before end).*

![After changing only the budget: start and end are swapped.](docs/evidence/bug-001-2-after-save-dates-swapped.png)
*After changing only the budget: start and end are swapped.*

![Re-saving without changes is blocked by the date validation.](docs/evidence/bug-001-3-resave-blocked.png)
*Re-saving without changes is blocked by the date validation.*

---

## BUG-002 — Any signed-in customer can open another customer's campaign by URL

**Severity:** High

**Description**
The edit page loads a campaign by ID without checking who owns it.
`getCampaignById(id, _userId)` receives the user ID but never uses it. Campaign
IDs are sequential integers, so any customer can read every other customer's
campaign (name, budget, targeting, geography) by changing the number in the URL.

The write path *does* check ownership, so a save from the wrong account leaves
the record unchanged. But it then redirects to the dashboard exactly as a
successful save would, so the user is told nothing.

Side note: this same unused parameter is the ESLint error that makes
`pnpm build` fail (see Observation C), so the production build has been
pointing at this bug all along.

**Steps to reproduce**
1. Sign in as `2@test.com` / `Test123`. The list shows only Campaign Three and Campaign Four.
2. Go to `http://localhost:3000/customer/campaigns/1`.
3. Change the Name and click **Save Campaign**.
4. Sign in as `1@test.com` and open Campaign One.

**Expected behavior**
Step 2 shows the "not found" page (404, so the campaign's existence isn't leaked).

**Actual behavior**
Step 2 shows Customer One's **Campaign One** with all of its data.
Step 3 redirects to the dashboard as though it succeeded. Step 4 shows the
rename was not applied.

**Why High:** cross-tenant data exposure between advertisers. Budgets and
targeting are commercially sensitive.

**Evidence**

![Customer Two's dashboard: only Campaign Three and Campaign Four.](docs/evidence/bug-002-1-customer-two-list.png)
*Customer Two's dashboard: only Campaign Three and Campaign Four.*

![Same session at /customer/campaigns/1: Customer One's Campaign One, fully loaded.](docs/evidence/bug-002-2-customer-one-campaign-exposed.png)
*Same session at /customer/campaigns/1: Customer One's Campaign One, fully loaded.*

---

## BUG-003 — Changes to target devices are silently discarded on save

**Severity:** Medium

**Description**
On the Edit page, adding or removing a Device (CTV / Web Browser / Mobile Device)
looks like it works. The save succeeds and the user is redirected, but the stored
devices never change. `updateCampaign` explicitly keeps `devices: existing.devices`.
Every other field, including publishers, saves correctly.

**Steps to reproduce**
1. Sign in as `1@test.com`.
2. Open **Campaign One** (Devices: Web Browser).
3. In **Devices**, also select **CTV**. Click **Save Campaign**.
4. Check the Devices column for Campaign One.

**Expected behavior**
Devices shows "Web Browser, CTV".

**Actual behavior**
Devices still shows "Web Browser". No error or warning is shown.

**Why Medium and not High:** the dashboard shows the old value straight away, so
an attentive user can spot it. Still, the user is given no indication of failure,
and device targeting drives where the ad is served.

**Evidence**

![CTV added to Campaign One's Devices before saving.](docs/evidence/bug-003-1-ctv-added.png)
*CTV added to Campaign One's Devices before saving.*

![After the save: Devices still shows only Web Browser. (The dates are also swapped, which is BUG-001.)](docs/evidence/bug-003-2-devices-unchanged.png)
*After the save: Devices still shows only Web Browser. (The dates are also swapped, which is BUG-001.)*

---

## BUG-004 — Campaign form validation gaps

**Severity:** Medium

**Description**
Three validation rules on the create/edit form don't do what they claim:

| Field | Rule in code | Effect |
|-------|-------------|--------|
| Budget | `.regex(/[0-9]*/)`, unanchored, matches the empty string | Any text is accepted: `abc`, `-500`, `$1,000` |
| Zip Code | `/^[0-9]{5}(?:-[0-9]{3})?$/` | Real ZIP+4 (`07102-1234`) is **rejected**; the non-existent `07102-123` is accepted. The error just says "Invalid". |
| End Date | `endDate > startDate` | Same-day campaigns are rejected while the message says end must be "on **or after**" start |

**Steps to reproduce**
1. Sign in as `1@test.com`, click **Create Campaign**.
2. Fill in every field validly, but set Budget to `abc`. Submit.
3. Create another, with Zip Code `07102-1234`. Submit.
4. Create another, with End Date equal to Start Date. Submit.

**Expected behavior**
2: Budget rejected with a clear message. 3: accepted. 4: accepted (matching the message), or the message reworded.

**Actual behavior**
2: Campaign saved with budget "abc". 3: Rejected with "Invalid". 4: Rejected with "End date must be on or after start date."

**Note:** validation is shared between client and server (the same Zod schema),
so the server accepts the bad budget too. Anything downstream that parses budget
as a number will get garbage.

**Evidence**

![Campaign created with budget "abc" and reopened: the value was stored.](docs/evidence/bug-004-1-budget-abc-saved.png)
*Campaign created with budget "abc" and reopened: the value was stored.*

![A valid ZIP+4 (07102-1234) is rejected with a bare "Invalid".](docs/evidence/bug-004-2-zip-plus-4-rejected.png)
*A valid ZIP+4 (07102-1234) is rejected with a bare "Invalid".*

![Same-day start and end are rejected, though the message says "on or after".](docs/evidence/bug-004-3-same-day-rejected.png)
*Same-day start and end are rejected, though the message says "on or after".*

---

## BUG-005 — Authentication gaps

**Severity:** Medium

**Description**
Two related problems:

1. **Passwords are compared case-insensitively.** `MockAuthService.login` does
   `user.password.toLowerCase() !== password.toLowerCase()`, so `TEST123`,
   `test123` and `tEsT123` all work for `Test123`. That shrinks the password space
   and is not how users expect passwords to behave.
2. **The Create Campaign page doesn't require a session.** `/customer/campaigns`
   redirects anonymous visitors to login, but `/customer/campaigns/create` renders
   the full form. An anonymous user can fill it all in, then gets the generic
   "Something went wrong… try again soon" error. The redirect that
   `assertSession()` raises is caught by the action's `catch` block, so the user
   is never sent to login and loses everything they typed.

**Steps to reproduce**
1. Sign in with `1@test.com` / `TEST123`.
2. Sign out. Visit `http://localhost:3000/customer/campaigns/create` directly.
3. Fill in every field and click **Create Campaign**.

**Expected behavior**
1: "Username or password is incorrect." 2: redirect to `/login`.

**Actual behavior**
1: Signed in. 2: The form renders. 3: "Something went wrong, your campaign
couldn't be created right now. Please try again soon." The user stays on the page
with no route to sign in.

**Evidence**

![Signed in as 1@test.com with the password TEST123 (real password: Test123).](docs/evidence/bug-005-1-signed-in-with-TEST123.png)
*Signed in as 1@test.com with the password TEST123 (real password: Test123).*

![Signed out: the create form renders, and submitting it gives a generic error with no route to sign in.](docs/evidence/bug-005-2-anonymous-create-generic-error.png)
*Signed out: the create form renders, and submitting it gives a generic error with no route to sign in.*

---

## BUG-006 — Anyone can sign in as any customer by writing their own session cookie

**Severity:** High (the most serious finding: full account takeover, no password needed)

**Description**
After sign-in the app stores the session as plain JSON in the `SESSION_TOKEN`
cookie, for example `{"id":"1","roles":["customer"],...,"expires":"..."}`. The
token is not signed or encrypted, and the server never checks it against
anything it issued: `getSession()` (`src/utils/auth.ts`) just runs
`JSON.parse` on the cookie and trusts the `id` inside. User IDs are sequential
(`"1"`, `"2"`), so anyone can write a cookie for any customer and act as them:
read, create and edit their campaigns. The `expires` value is also never
checked on the server, so a token can claim to be valid until 2099.

`httpOnly` and `secure` on the cookie don't help, because the attacker sets the
cookie in their own browser. The code comment in `mock-auth-service.ts`
acknowledges a real app would use a signed JWT. This finding records what
happens until that is done.

**Steps to reproduce**
1. Open a fresh browser profile. Do not sign in.
2. In DevTools → Application → Cookies → `http://localhost:3000`, add a cookie
   named `SESSION_TOKEN` with the value
   `{"id":"1","roles":["customer"],"firstName":"X","lastName":"Y","expires":"2099-01-01T00:00:00.000Z"}`.
3. Go to `http://localhost:3000/customer/campaigns`.

(Command-line equivalent: `curl -b 'SESSION_TOKEN=<url-encoded JSON above>' http://localhost:3000/customer/campaigns`
returns Customer One's campaign list.)

**Expected behavior**
The server rejects a token it did not issue (bad signature or unknown session)
and redirects to `/login`.

**Actual behavior**
The dashboard opens as Customer One, showing Campaign One, Two and Five, with
full edit access. No password was entered.

**Why High:** any visitor can take over any advertiser account and change
budgets, dates and targeting. It also makes the owner check on save (which
BUG-002 relies on) worthless, because the attacker simply *is* the owner.

**Evidence**

![No sign-in, hand-written cookie with id 1: Customer One's dashboard opens.](docs/evidence/bug-006-1-forged-cookie-dashboard.png)
*No sign-in, hand-written cookie with id 1: Customer One's dashboard opens.*

---

## Further observations

### A. Dashboard dates are off by one day for users east of UTC (Low–Medium)

The list renders dates with `date.toISOString().slice(0, 10)`, which is the **UTC**
date, while the date picker works in the browser's local zone. For a user in,
say, `Asia/Tokyo`, a campaign set to start **Dec 18** shows as **2026-12-17** on
the dashboard and Dec 18 on the edit form. US users don't see it (local midnight
is still the same UTC day), which is why it's easy to miss.

*Repro:* run Chromium with `timezoneId: "Asia/Tokyo"` (or change the OS timezone),
create a campaign starting Dec 18 and compare the list with the edit form.
*Suite impact:* `playwright.config.ts` pins `timezoneId: "UTC"` so results are
deterministic. A timezone matrix is on the "more time" list in the README.

**Evidence**

![Browser in Asia/Tokyo: the new campaign starting Dec 18 is listed as 2026-12-17.](docs/evidence/obs-a-1-tokyo-list-date.png)
*Browser in Asia/Tokyo: the new campaign starting Dec 18 is listed as 2026-12-17.*

![The same campaign's edit form shows the correct start date, 12/18/2026.](docs/evidence/obs-a-2-tokyo-form-date.png)
*The same campaign's edit form shows the correct start date, 12/18/2026.*

### B. Accessibility

- **Buttons nested inside links** (`<Link><Button/></Link>`) for *Sign In*,
  *Campaigns*, *Create a campaign* and *Create Campaign*. This is invalid HTML
  (interactive content inside `<a>`). Each control takes **two Tab presses**
  (link, then button), and screen readers announce it twice.
  **axe reports zero WCAG A/AA violations on every page** (`accessibility.spec.ts`),
  so this only shows up with a keyboard. A `@known-bug` test walks the login page
  with Tab and fails on `a:Sign In → button:Sign In`.
- **Login error isn't announced.** "Username or password is incorrect." has no
  `role="alert"` / `aria-live` and isn't linked to a field via
  `aria-describedby`, so screen-reader users get no feedback after a failed
  sign-in.
- **"I forgot my password" goes nowhere.** It has `href=""`, which just reloads
  the login page.
- **Error copy:** the ZIP error is a bare "Invalid", with no hint at the expected
  format.

### C. Testability and automation challenges

- **The production build fails.** `pnpm build` stops on an ESLint error
  (`'_userId' is defined but never used` in `src/lib/mock-db.ts`). CI can't
  test a production bundle until that's fixed, so this suite runs against
  `next dev`. That works, but it's slower on first page compile and not identical
  to production.
- **No way to reset or seed data.** All state lives in one in-memory object per
  server process, with no API or test hook to reset it. Tests can't start from a
  known state, so the suite isolates itself by creating uniquely named campaigns
  and never mutating seeded rows. Restarting the server is the only reset.
- **Seed dates are relative to server start** (`dayjs()` at module load). A dev
  server left running past midnight has seeded campaigns whose start date is in
  the past, which the `disablePast` pickers then flag.
- **No `data-testid`s, and MUI generates IDs** (`:R319lejttttad7:`). The suite
  uses accessible roles and labels, which is the better practice anyway. But
  duplicate names (two "Sign In" buttons on `/login`) force scoping by form ID.
- **MUI X date fields** are sectioned inputs: `fill()` doesn't work, you have to
  focus, select all and type digits. **MUI multi-selects** render in a portal and
  need an explicit Escape to close. Both are wrapped once in the page object.
- **Server Actions instead of an HTTP API.** Without REST endpoints, there's no
  cheap way to arrange data or run API-level checks. Every precondition has to be
  set up through the UI, which is the biggest drag on suite speed.
