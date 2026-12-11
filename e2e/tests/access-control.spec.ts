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

  test("a hand-made session cookie does not sign anyone in @known-bug", async ({
    browser,
    baseURL,
  }) => {
    knownBug("BUG-006", "session cookie is unsigned JSON and trusted as-is");
    // No password involved: the attacker writes the cookie themselves.
    const forged = {
      id: "1",
      roles: ["customer"],
      firstName: "Forged",
      lastName: "Session",
      expires: "2099-01-01T00:00:00.000Z",
    };
    const context = await browser.newContext({ storageState: undefined });
    await context.addCookies([
      { name: "SESSION_TOKEN", value: encodeURIComponent(JSON.stringify(forged)), url: baseURL! },
    ]);
    const list = new CampaignsListPage(await context.newPage());
    await list.page.goto("/customer/campaigns");

    await expect(list.page).toHaveURL(/\/login$/, { timeout: 5_000 });
    await expect(list.table).toHaveCount(0);
    await context.close();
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
