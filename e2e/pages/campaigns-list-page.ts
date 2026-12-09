import { expect, Locator, Page } from "@playwright/test";

export interface CampaignRow {
  name: string;
  startDate: string;
  endDate: string;
  country: string;
  publishers: string;
  devices: string;
}

export class CampaignsListPage {
  readonly heading: Locator;
  readonly table: Locator;
  readonly createButton: Locator;
  readonly logoutButton: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Campaigns", exact: true });
    this.table = page.getByRole("table", { name: "Campaigns Table" });
    this.createButton = page.getByRole("button", { name: "Create Campaign" });
    this.logoutButton = page.getByRole("button", { name: "Log Out" });
  }

  async goto() {
    await this.page.goto("/customer/campaigns");
    await this.waitForLoaded();
  }

  async waitForLoaded() {
    await expect(this.page).toHaveURL(/\/customer\/campaigns$/);
    await expect(this.table).toBeVisible();
  }

  async campaignNames(): Promise<string[]> {
    return this.table.locator("tbody tr td:first-child").allInnerTexts();
  }

  link(name: string) {
    return this.table.getByRole("link", { name, exact: true });
  }

  async row(name: string): Promise<CampaignRow> {
    // `has` resolves relative to each row, so the inner locator must not be
    // rooted at the table.
    const row = this.table
      .getByRole("row")
      .filter({ has: this.page.getByRole("link", { name, exact: true }) });
    await expect(row).toHaveCount(1);
    const [, startDate, endDate, country, publishers, devices] = await row
      .getByRole("cell")
      .allInnerTexts();
    return { name, startDate, endDate, country, publishers, devices };
  }

  async open(name: string) {
    await this.link(name).click();
    await expect(this.page.getByRole("heading", { name: "Edit campaign" })).toBeVisible();
  }
}
