// Captures the screenshots referenced in QUALITY_FINDINGS.md.
// Run against a freshly started dev server (it edits seeded campaigns):
//   pnpm dev            # in one terminal
//   node scripts/capture-evidence.mjs
import { chromium } from "@playwright/test";
import dayjs from "dayjs";
import { mkdir } from "node:fs/promises";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = "docs/evidence";
const ONE = { username: "1@test.com", password: "Test123" };
const TWO = { username: "2@test.com", password: "Test123" };

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

async function newPage(timezoneId = "UTC") {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    timezoneId,
    viewport: { width: 1280, height: 900 },
  });
  return context.newPage();
}

// Hides the Next.js dev-mode overlay so it doesn't cover the evidence.
const shot = (page, name) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true, style: "nextjs-portal { display: none !important; }" });

// Outline the element that carries the evidence, so the screenshot reads at a glance.
const mark = (locator) =>
  locator.evaluateAll((els) => els.forEach((el) => (el.style.outline = "3px solid #e00")));

async function login(page, { username, password }) {
  await page.goto("/login");
  const form = page.locator("#login-form");
  await form.getByLabel("Username").fill(username);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign In" }).click();
}

const table = (page) => page.getByRole("table", { name: "Campaigns Table" });
const row = (page, name) =>
  table(page).getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

async function openCampaign(page, name) {
  await row(page, name).getByRole("link", { name, exact: true }).click();
  await page.getByRole("heading", { name: "Edit campaign" }).waitFor();
}

async function setDate(form, label, date) {
  const input = form.getByLabel(label, { exact: true });
  await input.click();
  await input.press("ControlOrMeta+a");
  await input.pressSequentially(date.format("MMDDYYYY"));
}

async function toggleOption(page, form, label, option) {
  await form.getByRole("combobox", { name: label }).click();
  await page.getByRole("listbox").getByRole("option", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

async function fillValidCampaign(page, form, overrides = {}) {
  const start = dayjs().add(7, "day").startOf("day");
  const c = { budget: "2500", start, end: start.add(14, "day"), zip: "07102", ...overrides };
  await form.getByLabel("Name", { exact: true }).fill(c.name);
  await form.getByLabel("Budget", { exact: true }).fill(c.budget);
  await setDate(form, "Start Date", c.start);
  await setDate(form, "End Date", c.end);
  await toggleOption(page, form, "Publishers", "Hulu");
  await toggleOption(page, form, "Devices", "CTV");
  await form.getByRole("combobox", { name: "Gender" }).click();
  await page.getByRole("option", { name: "Female", exact: true }).click();
  await toggleOption(page, form, "Ages", "20 yrs - 35 yrs");
  await form.getByLabel("Country", { exact: true }).fill("United States");
  await form.getByLabel("State", { exact: true }).fill("New Jersey");
  await form.getByLabel("City", { exact: true }).fill("Newark");
  await form.getByLabel("Zip Code", { exact: true }).fill(c.zip);
}

const errors = (form) => form.locator(".MuiFormHelperText-root.Mui-error");

// BUG-001: saving swaps start and end dates.
{
  const page = await newPage();
  await login(page, ONE);
  await table(page).waitFor();
  await mark(row(page, "Campaign Two"));
  await shot(page, "bug-001-1-before-save");

  await openCampaign(page, "Campaign Two");
  const form = page.locator("#update-campaign-form");
  await form.getByLabel("Budget", { exact: true }).fill("3600");
  await form.getByRole("button", { name: "Save Campaign" }).click();
  await page.waitForURL(/\/customer\/campaigns$/);
  await mark(row(page, "Campaign Two"));
  await shot(page, "bug-001-2-after-save-dates-swapped");

  await openCampaign(page, "Campaign Two");
  await form.getByRole("button", { name: "Save Campaign" }).click();
  await errors(form).first().waitFor();
  await mark(errors(form));
  await shot(page, "bug-001-3-resave-blocked");
  await page.context().close();
}

// BUG-002: customer two opens customer one's campaign by URL.
{
  const page = await newPage();
  await login(page, TWO);
  await table(page).waitFor();
  await mark(table(page));
  await shot(page, "bug-002-1-customer-two-list");

  await page.goto("/customer/campaigns/1");
  await page.getByRole("heading", { name: "Edit campaign" }).waitFor();
  await mark(page.locator("#update-campaign-form").getByLabel("Name", { exact: true }));
  await shot(page, "bug-002-2-customer-one-campaign-exposed");
  await page.context().close();
}

// BUG-003: device changes are discarded.
{
  const page = await newPage();
  await login(page, ONE);
  await table(page).waitFor();
  await openCampaign(page, "Campaign One");
  const form = page.locator("#update-campaign-form");
  await toggleOption(page, form, "Devices", "CTV");
  await mark(form.getByRole("combobox", { name: "Devices" }));
  await shot(page, "bug-003-1-ctv-added");

  await form.getByRole("button", { name: "Save Campaign" }).click();
  await page.waitForURL(/\/customer\/campaigns$/);
  await mark(row(page, "Campaign One").getByRole("cell").nth(5));
  await shot(page, "bug-003-2-devices-unchanged");
  await page.context().close();
}

// BUG-004: validation gaps.
{
  const page = await newPage();
  await login(page, ONE);
  await table(page).waitFor();
  const form = page.locator("#create-campaign-form");
  const submit = form.getByRole("button", { name: "Create Campaign" });

  const name = `Evidence Budget abc ${Date.now()}`;
  await page.goto("/customer/campaigns/create");
  await fillValidCampaign(page, form, { name, budget: "abc" });
  await submit.click();
  await page.waitForURL(/\/customer\/campaigns$/);
  await openCampaign(page, name);
  await mark(page.locator("#update-campaign-form").getByLabel("Budget", { exact: true }));
  await shot(page, "bug-004-1-budget-abc-saved");

  await page.goto("/customer/campaigns/create");
  await fillValidCampaign(page, form, { name: `Evidence ZIP+4 ${Date.now()}`, zip: "07102-1234" });
  await submit.click();
  await errors(form).first().waitFor();
  await mark(errors(form));
  await shot(page, "bug-004-2-zip-plus-4-rejected");

  const day = dayjs().add(7, "day").startOf("day");
  await page.goto("/customer/campaigns/create");
  await fillValidCampaign(page, form, { name: `Evidence same day ${Date.now()}`, start: day, end: day });
  await submit.click();
  await errors(form).first().waitFor();
  await mark(errors(form));
  await shot(page, "bug-004-3-same-day-rejected");
  await page.context().close();
}

// BUG-005: case-insensitive password, unprotected create page.
{
  const page = await newPage();
  await login(page, { username: ONE.username, password: "TEST123" });
  await table(page).waitFor();
  await shot(page, "bug-005-1-signed-in-with-TEST123");
  await page.context().close();

  const anon = await newPage();
  await anon.goto("/customer/campaigns/create");
  const form = anon.locator("#create-campaign-form");
  await fillValidCampaign(anon, form, { name: `Evidence anonymous ${Date.now()}` });
  await form.getByRole("button", { name: "Create Campaign" }).click();
  const message = anon.getByText(/Something went wrong/);
  await message.waitFor();
  await mark(message);
  await shot(anon, "bug-005-2-anonymous-create-generic-error");
  await anon.context().close();
}

// BUG-006: a hand-written, unsigned session cookie signs in as customer one.
{
  const page = await newPage();
  const forged = { id: "1", roles: ["customer"], firstName: "Forged", lastName: "Session", expires: "2099-01-01T00:00:00.000Z" };
  await page.context().addCookies([
    { name: "SESSION_TOKEN", value: encodeURIComponent(JSON.stringify(forged)), url: BASE_URL },
  ]);
  await page.goto("/customer/campaigns");
  await table(page).waitFor();
  await mark(table(page));
  await shot(page, "bug-006-1-forged-cookie-dashboard");
  await page.context().close();
}

// Observation A: list date is the UTC day, one day behind for Asia/Tokyo.
{
  const page = await newPage("Asia/Tokyo");
  await login(page, ONE);
  await table(page).waitFor();
  const name = `Evidence Tokyo ${Date.now()}`;
  await page.goto("/customer/campaigns/create");
  await fillValidCampaign(page, page.locator("#create-campaign-form"), { name });
  await page.locator("#create-campaign-form").getByRole("button", { name: "Create Campaign" }).click();
  await page.waitForURL(/\/customer\/campaigns$/);
  await mark(row(page, name));
  await shot(page, "obs-a-1-tokyo-list-date");
  await openCampaign(page, name);
  await mark(page.locator("#update-campaign-form").getByLabel("Start Date", { exact: true }));
  await shot(page, "obs-a-2-tokyo-form-date");
  await page.context().close();
}

await browser.close();
console.log(`Screenshots written to ${OUT}/`);
