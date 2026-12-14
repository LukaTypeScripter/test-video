// State names for the picker's labels. The engine races states by USPS code (US_STATE_CODES).
import { US_STATE_CODES } from "@engine/domain/contracts/generator.ts";

export type StateCode = (typeof US_STATE_CODES)[number];

export const STATE_NAMES: Record<StateCode, string> = {
  AK: "Alaska", AL: "Alabama", AR: "Arkansas", AZ: "Arizona", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", IA: "Iowa",
  ID: "Idaho", IL: "Illinois", IN: "Indiana", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  MA: "Massachusetts", MD: "Maryland", ME: "Maine", MI: "Michigan", MN: "Minnesota", MO: "Missouri",
  MS: "Mississippi", MT: "Montana", NC: "North Carolina", ND: "North Dakota", NE: "Nebraska",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NV: "Nevada", NY: "New York", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VA: "Virginia", VT: "Vermont",
  WA: "Washington", WI: "Wisconsin", WV: "West Virginia", WY: "Wyoming",
};

/** Census regions: quick picks for a themed race. */
export const REGIONS: { name: string; states: StateCode[] }[] = [
  { name: "Northeast", states: ["CT", "MA", "ME", "NH", "NJ", "NY", "PA", "RI", "VT"] },
  { name: "Midwest", states: ["IA", "IL", "IN", "KS", "MI", "MN", "MO", "ND", "NE", "OH", "SD", "WI"] },
  { name: "South", states: ["AL", "AR", "DE", "FL", "GA", "KY", "LA", "MD", "MS", "NC", "OK", "SC", "TN", "TX", "VA", "WV"] },
  { name: "West", states: ["AK", "AZ", "CA", "CO", "HI", "ID", "MT", "NM", "NV", "OR", "UT", "WA", "WY"] },
];

/** Codes in the engine's roster order, without repeats. */
export function inRosterOrder(codes: Iterable<string>): StateCode[] {
  const chosen = new Set(codes);
  return US_STATE_CODES.filter((code) => chosen.has(code));
}

export const ALL_STATES: readonly StateCode[] = US_STATE_CODES;
