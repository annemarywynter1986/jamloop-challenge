# Mutation test report

Generated 2026-12-11T20:12:04.497Z by `node scripts/mutation-test.mjs`.
Suite under test: the regression suite in Chromium (`--grep-invert @known-bug`), 25 tests, green on the unmodified app.

**Mutation score: 13/13**

| ID | Risk | Injected regression | Result | Caught by |
|----|------|---------------------|--------|-----------|
| M1 | Tenant data leak | Dashboard stops filtering campaigns by owner (`src/lib/mock-db.ts`) | ✅ killed | "dashboard lists only the signed-in customer's campaigns @smoke" |
| M2 | Tenant data tampering | Save no longer checks the campaign belongs to the user (`src/lib/mock-db.ts`) | ✅ killed | "another customer's campaign is not modified by a save from the wrong account" |
| M3 | Auth bypass | Any password is accepted for a known user (`src/lib/mock-auth-service.ts`) | ✅ killed | "login page, including the error state, has no WCAG A/AA violations"<br>"wrong password shows a generic error and stays on login" |
| M4 | Account enumeration | Unknown usernames get a different error from wrong passwords (`src/features/auth/actions/login-action.ts`) | ✅ killed | "unknown user gets the same message as a wrong password (no account enumeration)" |
| M5 | Auth bypass | Protected pages no longer send signed-out visitors to /login (`src/utils/auth.ts`) | ✅ killed | "campaign dashboard redirects anonymous visitors to login @smoke"<br>"logging out ends the session" |
| M6 | Session not ended | Log out no longer clears the session cookie (`src/actions/logout-action.ts`) | ✅ killed | "logging out ends the session" |
| M7 | Silent data loss | Create reports success but never stores the campaign (`src/lib/mock-db.ts`) | ✅ killed | "customer creates a campaign and every field is saved @smoke"<br>"renaming a campaign is saved and reflected in the list @smoke"<br>"targeting changes (publishers, demographic, geography) are saved"<br>"validation runs on edit too" |
| M8 | Silent data loss | Edit reports success but ignores the submitted values (`src/lib/mock-db.ts`) | ✅ killed | "renaming a campaign is saved and reflected in the list @smoke"<br>"targeting changes (publishers, demographic, geography) are saved" |
| M9 | Invalid campaign saved | End-before-start date check removed (`src/types/campaign.ts`) | ✅ killed | "end date before start date is rejected" |
| M10 | Invalid campaign saved | Required text fields can be left empty (`src/utils/validation.ts`) | ✅ killed | "submitting an empty form shows every required-field error"<br>"validation runs on edit too" |
| M11 | Invalid campaign saved | ZIP code format check removed (`src/types/target-geography.ts`) | ✅ killed | "malformed zip code "1234" is rejected"<br>"malformed zip code "ABCDE" is rejected"<br>"malformed zip code "071022" is rejected" |
| M12 | Wrong data shown | Dashboard Devices column shows publishers (`src/app/customer/campaigns/page.tsx`) | ✅ killed | "customer creates a campaign and every field is saved @smoke" |
| M13 | Wrong data shown | Dashboard start date rendered in a different format (`src/app/customer/campaigns/page.tsx`) | ✅ killed | "customer creates a campaign and every field is saved @smoke" |

## How to read this

- Each mutant is one deliberate, realistic bug, chosen from the risks in the
  README ("Why these workflows"). **Killed** means at least one test failed, so
  the suite would have blocked that regression. **Survived** means the suite
  stayed green: a gap to close.
- This checks the suite guards the risks it claims to. It isn't exhaustive; a
  tool like Stryker would generate far more mutants.
- Known-bug tests are excluded on purpose: they're expected to fail already,
  so they can't signal a new regression.
