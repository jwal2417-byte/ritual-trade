import type { AppData, CheckIn } from "../types";
import { dayKey, lastNDays } from "./date";

/**
 * Readiness.
 *
 * A morning check-in turns three felt things — sleep, energy, stress — into
 * one number, and that number becomes the mood the Orb wears for the day.
 *
 * The point is not the number. The point is that a trader can finally see
 * the join between "I slept badly" and "I broke a rule". Every journal sorts
 * by date; this one can sort by state.
 */

export interface Readiness {
  /** 0–100. */
  score: number;
  /** One word for the state. */
  label: string;
  /** What to do about it, in one line. */
  advice: string;
  /** Which inputs dragged the score down most. */
  weakest: "sleep" | "energy" | "stress" | null;
  checkin: CheckIn | null;
}

export function checkinFor(data: AppData, day = dayKey()): CheckIn | null {
  const found = data.checkins.filter((c) => c.day === day);
  return found.length ? found[found.length - 1] : null;
}

/** Sleep: 8h is the sweet spot. 4h is a red flag. */
const sleepScore = (h: number) => {
  if (h >= 7.5) return 100;
  if (h >= 6.5) return 84;
  if (h >= 5.5) return 66;
  if (h >= 4.5) return 46;
  if (h >= 3.5) return 26;
  return 10;
};

/** Energy: 5 is great, 1 is flat. */
const energyScore = (e: number) => ((Math.max(1, Math.min(5, e)) - 1) / 4) * 100;

/** Stress: 1 is calm, 5 is maxed. */
const stressScore = (s: number) => (1 - (Math.max(1, Math.min(5, s)) - 1) / 4) * 100;

export function readinessFor(data: AppData, day = dayKey()): Readiness {
  const checkin = checkinFor(data, day);
  if (!checkin) {
    return { score: 0, label: "Not checked in", advice: "Answer three questions before the session opens.", weakest: null, checkin: null };
  }
  const s = sleepScore(checkin.sleep);
  const e = energyScore(checkin.energy);
  const t = stressScore(checkin.stress);
  const score = Math.round(0.35 * s + 0.4 * e + 0.25 * t);

  const weakest: Readiness["weakest"] =
    s <= e && s <= t ? "sleep" : e <= t ? "energy" : "stress";

  let label: string;
  let advice: string;
  if (score >= 82) {
    label = "Sharp";
    advice = "You're in a good place. Take the setups you planned, not the ones you find.";
  } else if (score >= 62) {
    label = "Ready enough";
    advice = "Good enough to work. Keep size normal and let the plan do the heavy lifting.";
  } else if (score >= 42) {
    label = "Running on fumes";
    advice = "Thin the size or cut the session. One bad trade can undo a whole good week.";
  } else {
    label = "Not fit to trade";
    advice = "Today is a rest day, not a punishment. Standing aside is a decision, not a failure.";
  }

  return { score, label, advice, weakest, checkin };
}

/**
 * The join: on days you felt good, do you actually break fewer rules?
 * This is the single most persuasive number in the whole app, because it is
 * computed from the trader's own data and it is about behaviour.
 */
export function readinessVsDiscipline(data: AppData, days = 30) {
  const today = dayKey();
  const window = lastNDays(days, today);
  let hiBreaks = 0;
  let hiDays = 0;
  let loBreaks = 0;
  let loDays = 0;
  for (const day of window) {
    const c = checkinFor(data, day);
    if (!c) continue;
    const r = readinessFor(data, day);
    const breaks = data.trades.filter((t) => dayKey(t.ts) === day && (t.followedPlan === false || t.afterStop)).length;
    if (r.score >= 62) {
      hiDays += 1;
      hiBreaks += breaks;
    } else {
      loDays += 1;
      loBreaks += breaks;
    }
  }
  return {
    hiDays,
    hiBreaks,
    loDays,
    loBreaks,
    hiRate: hiDays ? hiBreaks / hiDays : 0,
    loRate: loDays ? loBreaks / loDays : 0,
  };
}
