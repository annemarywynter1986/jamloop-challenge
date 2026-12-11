import AxeBuilder from "@axe-core/playwright";
import { Page } from "@playwright/test";
import { test, expect, knownBug } from "../fixtures/test";
import { USERS } from "../data/users";

// Automated WCAG 2.1 A/AA scan of every page and of the states users hit when
// something goes wrong (error messages, open dropdowns). axe catches only part
// of WCAG, so the keyboard test below covers a problem it misses.
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  // Map to a readable summary so a failure names the rule and the elements.
  expect(
    violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}

test.describe("Accessibility @a11y", () => {
  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("home page has no WCAG A/AA violations", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Sign In" }).first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test("login page, including the error state, has no WCAG A/AA violations", async ({
      loginPage,
    }) => {
      await loginPage.goto();
      await expectNoAxeViolations(loginPage.page);

      await loginPage.login(USERS.customerOne.username, "WrongPassword1");
      await expect(loginPage.fieldError("Username or password is incorrect.")).toBeVisible();
      await expectNoAxeViolations(loginPage.page);
    });

    test("each login control is one Tab stop @known-bug", async ({ page, loginPage }) => {
      knownBug("Observation B", "buttons nested inside links take two Tab presses");
      await loginPage.goto();

      // Walk the page with Tab and record what receives focus.
      const stops: string[] = [];
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        stops.push(
          await page.evaluate(() => {
            const el = document.activeElement!;
            const text = el === document.body ? "" : (el.textContent ?? "").trim();
            return `${el.tagName.toLowerCase()}:${text || el.getAttribute("name")}`;
          }),
        );
      }
      // A link followed by a button with the same text is one control focused twice.
      const doubled = stops.filter((stop, i) => {
        const next = stops[i + 1];
        return stop.startsWith("a:") && next?.startsWith("button:") && stop.slice(2) === next.slice(7);
      });
      expect(doubled, `focus order: ${stops.join(" → ")}`).toEqual([]);
    });
  });

  test.describe("signed in", () => {
    test.use({ storageState: USERS.customerOne.storageState });

    test("campaign dashboard has no WCAG A/AA violations", async ({ campaignsPage }) => {
      await campaignsPage.goto();
      await expectNoAxeViolations(campaignsPage.page);
    });

    test("create form, with validation errors and an open dropdown, has no WCAG A/AA violations", async ({
      page,
      createForm,
    }) => {
      await createForm.gotoCreate();
      await expectNoAxeViolations(page);

      await createForm.submit();
      await expect(createForm.errors().first()).toBeVisible();
      await expectNoAxeViolations(page);

      await createForm.form.getByRole("combobox", { name: "Publishers" }).click();
      await expect(page.getByRole("listbox")).toBeVisible();
      // Let MUI's open transition finish, or axe measures half-faded colours.
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
      await expectNoAxeViolations(page);
    });

    test("edit form has no WCAG A/AA violations", async ({ page, editForm }) => {
      await editForm.gotoEdit(USERS.customerOne.seededCampaignIds[0]);
      await expect(editForm.form).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
});
