/**
 * Channel figures. TeslaTobi refreshed 14 December 2026 (Data API plus YouTube Analytics);
 * the TeslaTobi analytics window ends 11 December 2026, the latest day the API had
 * (90 days: 13 Sep to 11 Dec 2026). TeslaTobi subscribers are the public rounded figure.
 * TeslaTobi median and mean views per video (15 recent long-form videos) were not
 * re-pulled; they are still the 4 December 2026 pull (window ending 1 December 2026).
 * TeslaTobi gender is the standalone report (95.9% male, 4.1% female, 0.1% user-specified),
 * not the older split obtained by summing age-by-gender cells.
 * TechTalk-Tobi figures were not refreshed in this pull; they still use the 90-day
 * window ending 17 November 2026, not 28-day. Do not invent additional numbers.
 */
export const CHANNEL_STATS_AS_OF = "2026-12" as const;
export const CHANNEL_STATS_ANALYTICS_END = "2026-12-11" as const;

export const channelStats = {
  teslatobi: {
    subscribers: 11_300,
    totalViews: 4_328_470,
    views90d: 1_236_470,
    watchHours90d: 73_578,
    medianViews: 13_038,
    meanViews: 14_271,
    dachShare90d: 0.933,
    countries90d: [
      { code: "DE", share: 0.775 },
      { code: "AT", share: 0.088 },
      { code: "CH", share: 0.07 },
    ],
    gender90d: { male: 0.945, female: 0.054, userSpecified: 0.001 },
    age90d: [
      { band: "13-17", share: 0.01 },
      { band: "18-24", share: 0.009 },
      { band: "25-34", share: 0.078 },
      { band: "35-44", share: 0.22 },
      { band: "45-54", share: 0.263 },
      { band: "55-64", share: 0.257 },
      { band: "65+", share: 0.164 },
    ],
  },
  techtalktobi: {
    subscribers: 271,
    totalViews: 32_234,
    views90d: 25_346,
    watchHours90d: 418.5,
    medianViews: 522,
    meanViews: 2_786,
    gender90d: { male: 0.982, female: 0.017, userSpecified: 0.001 },
    age90d: [
      { band: "18-24", share: 0.02 },
      { band: "25-34", share: 0.259 },
      { band: "35-44", share: 0.377 },
      { band: "45-54", share: 0.248 },
      { band: "55-64", share: 0.08 },
      { band: "65+", share: 0.017 },
    ],
  },
} as const;

export type ChannelGender = (typeof channelStats.teslatobi)["gender90d"];
export type ChannelAgeBand = (typeof channelStats.teslatobi)["age90d"][number];
