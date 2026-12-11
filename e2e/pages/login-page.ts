import { expect, Locator, Page } from "@playwright/test";
import { waitForHydration } from "./hydration";

export class LoginPage {
  readonly form: Locator;
  readonly username: Locator;
  readonly password: Locator;
  readonly submit: Locator;

  constructor(readonly page: Page) {
    this.form = page.locator("#login-form");
    this.username = this.form.getByLabel("Username");
    this.password = this.form.getByLabel("Password");
    // Scoped to the form: the header also renders a "Sign In" button.
    this.submit = this.form.getByRole("button", { name: "Sign In" });
  }

  async goto() {
    await this.page.goto("/login");
    await expect(this.page.getByRole("heading", { name: "Welcome back!" })).toBeVisible();
  }

  async login(username: string, password: string) {
    await waitForHydration(this.form);
    await this.username.fill(username);
    await this.password.fill(password);
    await this.submit.click();
  }

  fieldError(text: string | RegExp) {
    return this.form.locator(".MuiFormHelperText-root.Mui-error", { hasText: text });
  }
}
