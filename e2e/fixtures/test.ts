import { test as base, expect } from "@playwright/test";
import { LoginPage } from "../pages/login-page";
import { CampaignsListPage } from "../pages/campaigns-list-page";
import { CampaignFormPage } from "../pages/campaign-form-page";
import { CampaignInput } from "../data/campaign-factory";

interface Fixtures {
  loginPage: LoginPage;
  campaignsPage: CampaignsListPage;
  createForm: CampaignFormPage;
  editForm: CampaignFormPage;
  /** Creates a campaign through the UI and returns its id from the list link. */
  createCampaign: (campaign: CampaignInput) => Promise<string>;
}

export const test = base.extend<Fixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  campaignsPage: async ({ page }, use) => use(new CampaignsListPage(page)),
  createForm: async ({ page }, use) => use(new CampaignFormPage(page, "create")),
  editForm: async ({ page }, use) => use(new CampaignFormPage(page, "edit")),

  // The app has no API or seeding hook, so arranging data means driving the
  // real create flow. Kept in one place so it can switch to an API call later.
  createCampaign: async ({ createForm, campaignsPage }, use) => {
    await use(async (campaign) => {
      await createForm.gotoCreate();
      await createForm.fill(campaign);
      await createForm.submit();
      await campaignsPage.waitForLoaded();
      const href = await campaignsPage.link(campaign.name).getAttribute("href");
      const id = href?.split("/").pop();
      if (!id) throw new Error(`No link found for campaign "${campaign.name}"`);
      return id;
    });
  },
});

export { expect };

/**
 * Marks a test as documenting a known defect. The test asserts the CORRECT
 * behaviour; `test.fail()` keeps the suite green while the bug exists and
 * turns red ("expected to fail but passed") the moment it is fixed, prompting
 * removal of the marker. Findings are described in QUALITY_FINDINGS.md.
 */
export function knownBug(id: string, summary: string) {
  test.info().annotations.push({ type: "known-bug", description: `${id}: ${summary}` });
  test.fail();
}
