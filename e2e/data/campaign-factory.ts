import dayjs from "dayjs";

export interface CampaignInput {
  name: string;
  budget: string;
  startDate: dayjs.Dayjs;
  endDate: dayjs.Dayjs;
  publishers: string[];
  devices: string[];
  gender: "Male" | "Female" | "Any";
  ages: string[];
  country: string;
  state: string;
  city: string;
  zipCode: string;
}

/**
 * Builds a valid campaign with a unique name. Dates sit in the future so the
 * pickers' `disablePast` rule never interferes, whatever day the suite runs.
 */
export function buildCampaign(overrides: Partial<CampaignInput> = {}): CampaignInput {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const start = dayjs().add(7, "day").startOf("day");

  return {
    name: `E2E Campaign ${suffix}`,
    budget: "2500",
    startDate: start,
    endDate: start.add(14, "day"),
    publishers: ["Hulu", "Discovery"],
    devices: ["CTV"],
    gender: "Female",
    ages: ["20 yrs - 35 yrs", "36 yrs - 50 yrs"],
    country: "United States",
    state: "New Jersey",
    city: "Newark",
    zipCode: "07102",
    ...overrides,
  };
}

/** Format used by the campaigns table (`toISOString().slice(0, 10)`). */
export const tableDate = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD");

/** Format shown in the MUI date picker input. */
export const pickerDate = (d: dayjs.Dayjs) => d.format("MM/DD/YYYY");
