import { test, expect, knownBug } from "../fixtures/test";
import { USERS } from "../data/users";
import { CampaignsListPage } from "../pages/campaigns-list-page";
import { CampaignFormPage } from "../pages/campaign-form-page";

const { customerOne, customerTwo } = USERS;

// Multi-tenant isolation: a customer must only ever see and change their own
// campaigns. Highest-impact risk in the app, so it gets its own spec.
test.describe("Campaign access control", () => {
  test.use({ storageState: customerTwo.storageState });

  test("dashboard lists only the signed-in customer's campaigns @smoke", async ({
    campaignsPage,
  }) => {
    await campaignsPage.goto();
    const names = await campaignsPage.campaignNames();

    expect(names).toEqual(expect.arrayContaining([...customerTwo.seededCampaigns]));
    for (const other of customerOne.seededCampaigns) expect(names).not.toContain(other);
  });

  test("another customer's campaign cannot be opened by URL @known-bug", async ({
    page,
    editForm,
  }) => {
    knownBug("BUG-002", "getCampaignById ignores the owner");
    await editForm.gotoEdit(customerOne.seededCampaignIds[0]);

    await expect(page.getByRole("heading", { name: "Oops!" })).toBeVisible({ timeout: 5_000 });
    await expect(editForm.form).toHaveCount(0);
  });

  test("another customer's campaign is not modified by a save from the wrong account", async ({
    browser,
    editForm,
  }) => {
    // Regression guard: the write path does check ownership today. If the
    // read-side fix for BUG-002 lands, this test still has to hold.
    const victimId = customerOne.seededCampaignIds[0];
    const victimName = customerOne.seededCampaigns[0];

    await editForm.gotoEdit(victimId);
    test.skip((await editForm.form.count()) === 0, "Form no longer exposed (BUG-002 fixed)");
    await editForm.fill({ name: `Hijacked ${Date.now()}` });
    await editForm.submit();

    const ownerContext = await browser.newContext({ storageState: customerOne.storageState });
    const ownerList = new CampaignsListPage(await ownerContext.newPage());
    await ownerList.goto();
    await expect(ownerList.link(victimName)).toBeVisible();
    expect((await ownerList.campaignNames()).some((n) => n.startsWith("Hijacked"))).toBe(false);

    await ownerList.open(victimName);
    await expect(new CampaignFormPage(ownerList.page, "edit").field("Name")).toHaveValue(victimName);
    await ownerContext.close();
  });
});
