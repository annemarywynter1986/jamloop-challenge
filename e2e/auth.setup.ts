import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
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
    // The app marks the session cookie `Secure`. Chromium and Firefox send
    // Secure cookies to http://localhost, WebKit doesn't, so the saved state is
    // relaxed to plain HTTP for the local and CI server. Production is HTTPS.
    const state = await page.context().storageState();
    for (const cookie of state.cookies) cookie.secure = false;
    await mkdir(dirname(user.storageState), { recursive: true });
    await writeFile(user.storageState, JSON.stringify(state, null, 2));
  });
}
