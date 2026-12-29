import type { AppData } from "../types";
import { chainStreak, fullStreak } from "./protocol";

export interface Milestone {
  id: string;
  label: string;
  body: string;
  check: (d: AppData) => boolean;
}

/** Identity moments, not points. Each one is celebrated once. */
export const MILESTONES: Milestone[] = [
  { id: "first-trade", label: "First trade logged", body: "The journal is open. That's the hardest entry.", check: (d) => d.trades.length >= 1 },
  { id: "ten-trades", label: "10 trades logged", body: "Enough to see a pattern forming.", check: (d) => d.trades.length >= 10 },
  { id: "fifty-trades", label: "50 trades", body: "Your data is starting to know you.", check: (d) => d.trades.length >= 50 },
  { id: "hundred-trades", label: "100 trades", body: "A hundred decisions on the record.", check: (d) => d.trades.length >= 100 },
  { id: "chain-7", label: "7-day chain", body: "A week of showing up. The habit has a spine.", check: (d) => chainStreak(d) >= 7 },
  { id: "chain-30", label: "30-day chain", body: "A month. Most people never get here.", check: (d) => chainStreak(d) >= 30 },
  { id: "chain-100", label: "100-day chain", body: "A hundred days. The Orb wears a ring of light for you.", check: (d) => chainStreak(d) >= 100 },
  { id: "chain-365", label: "365-day chain", body: "A year of discipline. A constellation for the Orb.", check: (d) => chainStreak(d) >= 365 },
  { id: "all-rules", label: "All 29 rules written", body: "Your whole playbook, in your own words.", check: (d) => Object.values(d.rules).filter((r) => r.trim()).length >= 29 },
  { id: "urges-10", label: "10 urges resisted", body: "Ten times you wanted to trade and didn't. That's the job.", check: (d) => d.urges.filter((u) => u.outcome === "resisted").length >= 10 },
  { id: "full-7", label: "7 full-protocol days", body: "Every rule rehearsed, seven days in a row.", check: (d) => fullStreak(d) >= 7 },
];

/** Milestones earned but not yet celebrated. */
export function freshMilestones(data: AppData): Milestone[] {
  return MILESTONES.filter((m) => !data.milestones.includes(m.id) && m.check(data));
}

/** How grown the Orb is: 0 plain, 1 a ring (30 days), 2 a second light (100), 3 a constellation (365). */
export function orbStage(data: AppData): 0 | 1 | 2 | 3 {
  const chain = chainStreak(data);
  if (chain >= 365) return 3;
  if (chain >= 100) return 2;
  if (chain >= 30) return 1;
  return 0;
}
