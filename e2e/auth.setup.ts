import { test as setup, expect } from "@playwright/test";
import { LoginPage } from "./pages/login-page";
import { USERS } from "./data/users";

// Log in once per account and reuse the session cookie across tests.
for (const user of Object.values(USERS)) {
  setup(`authenticate ${user.username}`, async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(user.username, user.password);
    await expect(page).toHaveURL(/\/customer\/campaigns$/);
    await page.context().storageState({ path: user.storageState });
  });
}
