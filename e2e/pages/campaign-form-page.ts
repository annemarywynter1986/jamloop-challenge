import { expect, Locator, Page } from "@playwright/test";
import dayjs from "dayjs";
import { CampaignInput, pickerDate } from "../data/campaign-factory";
import { waitForHydration } from "./hydration";

type MultiSelect = "Publishers" | "Devices" | "Ages";

/**
 * Covers both the create and edit screens; they render the same
 * BaseCampaignForm and differ only in the submit button label.
 */
export class CampaignFormPage {
  readonly form: Locator;

  constructor(
    readonly page: Page,
    readonly mode: "create" | "edit",
  ) {
    this.form = page.locator(mode === "create" ? "#create-campaign-form" : "#update-campaign-form");
  }

  async gotoCreate() {
    await this.page.goto("/customer/campaigns/create");
    await expect(this.page.getByRole("heading", { name: "Create a new campaign" })).toBeVisible();
  }

  async gotoEdit(id: string) {
    await this.page.goto(`/customer/campaigns/${id}`);
  }

  field(label: string) {
    return this.form.getByLabel(label, { exact: true });
  }

  get submitButton() {
    return this.form.getByRole("button", {
      name: this.mode === "create" ? "Create Campaign" : "Save Campaign",
    });
  }

  /** MUI X date fields are sectioned inputs: select all, then type the digits. */
  async setDate(label: "Start Date" | "End Date", date: dayjs.Dayjs) {
    const input = this.field(label);
    await input.click();
    await input.press("ControlOrMeta+a");
    await input.pressSequentially(date.format("MMDDYYYY"));
    await expect(input).toHaveValue(pickerDate(date));
  }

  /** Makes the multi-select hold exactly `values`, toggling options as needed. */
  async setMultiSelect(label: MultiSelect, values: string[]) {
    await this.form.getByRole("combobox", { name: label }).click();
    const listbox = this.page.getByRole("listbox");
    await expect(listbox).toBeVisible();
    for (const option of await listbox.getByRole("option").all()) {
      const name = (await option.innerText()).trim();
      const selected = (await option.getAttribute("aria-selected")) === "true";
      if (selected !== values.includes(name)) await option.click();
    }
    await this.page.keyboard.press("Escape");
    await expect(listbox).toBeHidden();
  }

  async setGender(gender: CampaignInput["gender"]) {
    await this.form.getByRole("combobox", { name: "Gender" }).click();
    await this.page.getByRole("option", { name: gender, exact: true }).click();
  }

  async fill(c: Partial<CampaignInput>) {
    await waitForHydration(this.form);
    if (c.name !== undefined) await this.field("Name").fill(c.name);
    if (c.budget !== undefined) await this.field("Budget").fill(c.budget);
    if (c.startDate) await this.setDate("Start Date", c.startDate);
    if (c.endDate) await this.setDate("End Date", c.endDate);
    if (c.publishers) await this.setMultiSelect("Publishers", c.publishers);
    if (c.devices) await this.setMultiSelect("Devices", c.devices);
    if (c.gender) await this.setGender(c.gender);
    if (c.ages) await this.setMultiSelect("Ages", c.ages);
    if (c.country !== undefined) await this.field("Country").fill(c.country);
    if (c.state !== undefined) await this.field("State").fill(c.state);
    if (c.city !== undefined) await this.field("City").fill(c.city);
    if (c.zipCode !== undefined) await this.field("Zip Code").fill(c.zipCode);
  }

  async submit() {
    await waitForHydration(this.form);
    await this.submitButton.click();
  }

  /** Field-level and form-level validation messages currently shown. */
  errors() {
    return this.form.locator(".MuiFormHelperText-root.Mui-error");
  }

  /**
   * The MUI field wrapper found by its visible label. Read-back goes through
   * this instead of the combobox role: Firefox intermittently crashes the page
   * when text is read from an element resolved by a combobox role query.
   */
  private fieldBox(label: MultiSelect | "Gender") {
    return this.form
      .locator(".MuiFormControl-root")
      .filter({ has: this.page.locator("label", { hasText: new RegExp(`^${label}$`) }) });
  }

  /** Selected values, sorted: chip order follows click order, not meaning. */
  async chips(label: MultiSelect): Promise<string[]> {
    const labels = await this.fieldBox(label).locator(".MuiChip-label").allTextContents();
    return sorted(labels);
  }

  /**
   * Asserts the form shows `c`, i.e. the saved record round-tripped intact.
   * `dates: false` leaves dates to the tests that own them (BUG-001), so a
   * targeting test doesn't fail for an unrelated reason.
   */
  async expectValues(c: CampaignInput, { dates = true } = {}) {
    await expect(this.field("Name")).toHaveValue(c.name);
    await expect(this.field("Budget")).toHaveValue(c.budget);
    if (dates) {
      await expect(this.field("Start Date")).toHaveValue(pickerDate(c.startDate));
      await expect(this.field("End Date")).toHaveValue(pickerDate(c.endDate));
    }
    expect(await this.chips("Publishers")).toEqual(sorted(c.publishers));
    expect(await this.chips("Devices")).toEqual(sorted(c.devices));
    await expect(this.fieldBox("Gender").locator('[role="combobox"]')).toHaveText(c.gender);
    expect(await this.chips("Ages")).toEqual(sorted(c.ages));
    await expect(this.field("Country")).toHaveValue(c.country);
    await expect(this.field("State")).toHaveValue(c.state);
    await expect(this.field("City")).toHaveValue(c.city);
    await expect(this.field("Zip Code")).toHaveValue(c.zipCode);
  }
}

const sorted = (values: readonly string[]) => [...values].sort();
