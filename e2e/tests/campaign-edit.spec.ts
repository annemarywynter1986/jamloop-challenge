import { test, expect, knownBug } from "../fixtures/test";
import { USERS } from "../data/users";
import { buildCampaign, tableDate } from "../data/campaign-factory";

test.use({ storageState: USERS.customerOne.storageState });

// Every test edits a campaign it created itself, never the seeded rows, so
// tests stay independent in the shared in-memory store.
test.describe("Edit campaign", () => {
  test("renaming a campaign is saved and reflected in the list @smoke", async ({
    campaignsPage,
    editForm,
    createCampaign,
  }) => {
    const campaign = buildCampaign();
    await createCampaign(campaign);
    const renamed = `${campaign.name} (renamed)`;

    await campaignsPage.open(campaign.name);
    await editForm.fill({ name: renamed, budget: "9000" });
    await editForm.submit();

    await campaignsPage.waitForLoaded();
    await expect(campaignsPage.link(renamed)).toBeVisible();
    await expect(campaignsPage.link(campaign.name)).toHaveCount(0);
    await campaignsPage.open(renamed);
    await expect(editForm.field("Budget")).toHaveValue("9000");
  });

  test("targeting changes (publishers, demographic, geography) are saved", async ({
    campaignsPage,
    editForm,
    createCampaign,
  }) => {
    const campaign = buildCampaign();
    await createCampaign(campaign);
    const changes = {
      publishers: ["TLC", "Fox News"],
      gender: "Any" as const,
      ages: ["51+ yrs"],
      state: "California",
      city: "Los Angeles",
      zipCode: "90001",
    };

    await campaignsPage.open(campaign.name);
    await editForm.fill(changes);
    await editForm.submit();

    await campaignsPage.waitForLoaded();
    await campaignsPage.open(campaign.name);
    await editForm.expectValues({ ...campaign, ...changes }, { dates: false });
  });

  test("validation runs on edit too", async ({ page, campaignsPage, editForm, createCampaign }) => {
    const campaign = buildCampaign();
    await createCampaign(campaign);

    await campaignsPage.open(campaign.name);
    await editForm.fill({ name: "", publishers: [] });
    await editForm.submit();

    await expect(editForm.errors()).toHaveText(["Name is required.", "Publishers is required."]);
    await expect(page).toHaveURL(/\/customer\/campaigns\/\d+$/);
  });

  test("saving without touching the dates keeps them unchanged @known-bug", async ({
    campaignsPage,
    editForm,
    createCampaign,
  }) => {
    knownBug("BUG-001", "update swaps startDate and endDate");
    const campaign = buildCampaign();
    await createCampaign(campaign);

    await campaignsPage.open(campaign.name);
    await editForm.fill({ budget: "3000" });
    await editForm.submit();

    await campaignsPage.waitForLoaded();
    const row = await campaignsPage.row(campaign.name);
    expect.soft(row.startDate).toBe(tableDate(campaign.startDate));
    expect.soft(row.endDate).toBe(tableDate(campaign.endDate));
  });

  test("a saved campaign can be saved again without errors @known-bug", async ({
    page,
    campaignsPage,
    editForm,
    createCampaign,
  }) => {
    knownBug("BUG-001", "swapped dates make the record fail its own validation");
    const campaign = buildCampaign();
    await createCampaign(campaign);

    for (const budget of ["3000", "3500"]) {
      await campaignsPage.open(campaign.name);
      await editForm.fill({ budget });
      await editForm.submit();
      await expect(page).toHaveURL(/\/customer\/campaigns$/, { timeout: 5_000 });
    }
  });

  test("changing target devices is saved @known-bug", async ({
    campaignsPage,
    editForm,
    createCampaign,
  }) => {
    knownBug("BUG-003", "update discards the submitted devices");
    const campaign = buildCampaign({ devices: ["CTV"] });
    await createCampaign(campaign);

    await campaignsPage.open(campaign.name);
    await editForm.fill({ devices: ["CTV", "Web Browser"] });
    await editForm.submit();

    await campaignsPage.waitForLoaded();
    expect((await campaignsPage.row(campaign.name)).devices).toBe("CTV, Web Browser");
  });

  test("unknown campaign id shows the not-found page", async ({ page, editForm }) => {
    await editForm.gotoEdit("999999");
    await expect(page.getByRole("heading", { name: "Oops!" })).toBeVisible();
    await expect(editForm.form).toHaveCount(0);
  });
});
