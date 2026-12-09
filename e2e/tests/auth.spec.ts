import { test, expect, knownBug } from "../fixtures/test";
import { USERS } from "../data/users";

const { customerOne } = USERS;

test.describe("Authentication", () => {
  test("customer signs in and lands on their campaign dashboard @smoke", async ({
    page,
    loginPage,
    campaignsPage,
  }) => {
    await loginPage.goto();
    await loginPage.login(customerOne.username, customerOne.password);

    await campaignsPage.waitForLoaded();
    await expect(campaignsPage.heading).toBeVisible();
    await expect(campaignsPage.logoutButton).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In" })).toHaveCount(0);
    expect(await campaignsPage.campaignNames()).toEqual(
      expect.arrayContaining([...customerOne.seededCampaigns]),
    );
  });

  test("wrong password shows a generic error and stays on login", async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.login(customerOne.username, "WrongPassword1");

    await expect(loginPage.fieldError("Username or password is incorrect.")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("unknown user gets the same message as a wrong password (no account enumeration)", async ({
    loginPage,
  }) => {
    await loginPage.goto();
    await loginPage.login("nobody@test.com", customerOne.password);

    await expect(loginPage.fieldError("Username or password is incorrect.")).toBeVisible();
  });

  test("client-side validation blocks malformed credentials", async ({ loginPage }) => {
    await loginPage.goto();
    await loginPage.login("not-an-email", "");

    await expect(loginPage.fieldError("Username must be a valid email.")).toBeVisible();
    await expect(loginPage.fieldError("Password is required.")).toBeVisible();
  });

  test("campaign dashboard redirects anonymous visitors to login @smoke", async ({ page }) => {
    await page.goto("/customer/campaigns");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("logging out ends the session", async ({ page, loginPage, campaignsPage }) => {
    await loginPage.goto();
    await loginPage.login(customerOne.username, customerOne.password);
    await campaignsPage.waitForLoaded();

    await campaignsPage.logoutButton.click();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();

    await page.goto("/customer/campaigns");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("password check is case-sensitive @known-bug", async ({ loginPage, campaignsPage }) => {
    knownBug("BUG-005", "passwords are compared case-insensitively");
    await loginPage.goto();
    await loginPage.login(customerOne.username, customerOne.password.toUpperCase());

    const rejected = loginPage.fieldError("Username or password is incorrect.");
    await expect(rejected.or(campaignsPage.heading)).toBeVisible();
    await expect(campaignsPage.heading, "signed in with the wrong-case password").toBeHidden();
    await expect(rejected).toBeVisible();
  });

  test("create-campaign page redirects anonymous visitors to login @known-bug", async ({ page }) => {
    knownBug("BUG-005", "create page renders without a session");
    await page.goto("/customer/campaigns/create");
    await expect(page).toHaveURL(/\/login$/, { timeout: 5_000 });
  });
});
