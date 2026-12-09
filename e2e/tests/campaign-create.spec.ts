import { test, expect, knownBug } from "../fixtures/test";
import { USERS } from "../data/users";
import { buildCampaign, tableDate } from "../data/campaign-factory";

test.use({ storageState: USERS.customerOne.storageState });

test.describe("Create campaign", () => {
  test("customer creates a campaign and every field is saved @smoke", async ({
    campaignsPage,
    createForm,
    editForm,
  }) => {
    const campaign = buildCampaign({
      publishers: ["Hulu", "ABC", "Fox Sports"],
      devices: ["CTV", "Mobile Device"],
      gender: "Male",
      ages: ["13 yrs - 19 yrs"],
    });

    await campaignsPage.goto();
    await campaignsPage.createButton.click();
    await expect(createForm.form).toBeVisible();
    await createForm.fill(campaign);
    await createForm.submit();

    await campaignsPage.waitForLoaded();
    expect(await campaignsPage.row(campaign.name)).toEqual({
      name: campaign.name,
      startDate: tableDate(campaign.startDate),
      endDate: tableDate(campaign.endDate),
      country: campaign.country,
      publishers: "Hulu, ABC, Fox Sports",
      devices: "CTV, Mobile Device",
    });

    // The list shows only some columns; the edit form proves the rest persisted.
    await campaignsPage.open(campaign.name);
    await editForm.expectValues(campaign);
  });

  test("submitting an empty form shows every required-field error", async ({ page, createForm }) => {
    await createForm.gotoCreate();
    await createForm.submit();

    await expect(createForm.errors()).toHaveText([
      "Name is required.",
      "Budget is required.",
      "Publishers is required.",
      "Devices is required.",
      "Ages is required.",
      "Country is required.",
      "State is required.",
      "City is required.",
      "Zip Code is required.",
    ]);
    await expect(page).toHaveURL(/\/create$/);
  });

  test("end date before start date is rejected", async ({ page, createForm }) => {
    const campaign = buildCampaign();
    await createForm.gotoCreate();
    await createForm.fill({ ...campaign, endDate: campaign.startDate.subtract(1, "day") });
    await createForm.submit();

    await expect(createForm.errors()).toHaveText(["End date must be on or after start date."]);
    await expect(page).toHaveURL(/\/create$/);
  });

  for (const zip of ["1234", "ABCDE", "071022"]) {
    test(`malformed zip code "${zip}" is rejected`, async ({ createForm }) => {
      await createForm.gotoCreate();
      await createForm.fill(buildCampaign({ zipCode: zip }));
      await createForm.submit();
      await expect(createForm.field("Zip Code")).toHaveAttribute("aria-invalid", "true");
    });
  }

  test("non-numeric budget is rejected @known-bug", async ({ campaignsPage, createForm }) => {
    knownBug("BUG-004", "budget accepts any text");
    await createForm.gotoCreate();
    await createForm.fill(buildCampaign({ budget: "abc" }));
    await createForm.submit();

    // Wait for whichever outcome happens, then say which one it was.
    const budgetInvalid = createForm.form.locator('input[name="budget"][aria-invalid="true"]');
    await expect(budgetInvalid.or(campaignsPage.table)).toBeVisible();
    await expect(campaignsPage.table, "campaign with budget 'abc' was saved").toHaveCount(0);
    await expect(budgetInvalid).toBeVisible();
  });

  test("ZIP+4 format (07102-1234) is accepted @known-bug", async ({ campaignsPage, createForm }) => {
    knownBug("BUG-004", "zip regex expects 3 digits after the hyphen");
    const campaign = buildCampaign({ zipCode: "07102-1234" });
    await createForm.gotoCreate();
    await createForm.fill(campaign);
    await createForm.submit();

    await campaignsPage.waitForLoaded();
    await expect(campaignsPage.link(campaign.name)).toBeVisible();
  });

  test("same-day start and end is accepted, as the error message promises @known-bug", async ({
    campaignsPage,
    createForm,
  }) => {
    knownBug("BUG-004", "'on or after' message but validation requires strictly after");
    const campaign = buildCampaign();
    await createForm.gotoCreate();
    await createForm.fill({ ...campaign, endDate: campaign.startDate });
    await createForm.submit();

    await campaignsPage.waitForLoaded();
    await expect(campaignsPage.link(campaign.name)).toBeVisible();
  });
});
