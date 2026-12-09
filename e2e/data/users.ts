// Hard-coded accounts seeded in src/lib/mock-db.ts.
export const USERS = {
  customerOne: {
    username: "1@test.com",
    password: "Test123",
    storageState: "playwright/.auth/customer-one.json",
    seededCampaigns: ["Campaign One", "Campaign Two", "Campaign Five"],
    seededCampaignIds: ["1", "2", "5"],
  },
  customerTwo: {
    username: "2@test.com",
    password: "Test123",
    storageState: "playwright/.auth/customer-two.json",
    seededCampaigns: ["Campaign Three", "Campaign Four"],
    seededCampaignIds: ["3", "4"],
  },
} as const;

export type UserKey = keyof typeof USERS;
