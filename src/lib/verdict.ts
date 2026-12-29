import { CHECKLIST } from "../data/checklist";
import type { AppData, Trade } from "../types";
import { dayKey, isWeekend, lastNDays } from "./date";
import { activeRules, dayOf, tradesOn } from "./protocol";
import { ringsFor } from "./discipline";

/**
 * Day verdicts.
 *
 * Every day gets exactly one colour, and the colour is about *behaviour*,
 * never about money. A day you deliberately stayed out counts as discipline,
 * not as a gap. That distinction is the whole point: it rewards the thing the
 * app is trying to teach, and it stops the app from ever feeling like a
 * P&L screen with a streak bolted on.
 *
 *   kept    — every rule you had was respected
 *   slipped — one rule broken, and you noticed / stopped
 *   broke   — rules kept breaking; the day went sideways
 *   rested  — you chose to stay out
 *   open   — the day is still in play
 */

export type Verdict = "kept" | "slipped" | "broke" | "rested" | "open";

export interface DayVerdict {
  key: string;
  verdict: Verdict;
  /** Short human label, e.g. "Kept every rule". */
  label: string;
  /** One line of context — the single most useful fact about the day. */
  note: string;
  /** Rule ids broken that day (the "most broken rule" lives here). */
  breaks: string[];
  /** Trades taken that day. */
  trades: number;
  /** True when the day produced no trades but still counted as discipline. */
  stayedOut: boolean;
}

/** A trade counts as a break only if we actually know it was one. */
export function isBreak(t: Trade): boolean {
  return t.followedPlan === false || t.afterStop === true;
}

/**
 * The gate verdict for a trade, if we know it.
 * "never gated" is explicitly not a pass and explicitly not a break — it is
 * simply unknown, and the app never pretends otherwise.
 */
export function gateVerdict(t: Trade): "cleared" | "broke" | "never" {
  return t.gate ?? "never";
}

const VERDICT_META: Record<Verdict, { label: string; dot: string; ring: string }> = {
  kept: { label: "Kept every rule", dot: "#22c55e", ring: "rgba(34,197,94,0.55)" },
  slipped: { label: "One slip", dot: "#f59e0b", ring: "rgba(245,158,11,0.5)" },
  broke: { label: "Broke down", dot: "#ef4444", ring: "rgba(239,68,68,0.5)" },
  rested: { label: "Stayed out", dot: "#38bdf8", ring: "rgba(56,189,248,0.5)" },
  open: { label: "Still open", dot: "#a78bfa", ring: "rgba(167,139,250,0.45)" },
};

export function verdictMeta(v: Verdict) {
  return VERDICT_META[v];
}

/**
 * The verdict for one day.
 *
 * Rules of the judgement:
 *  - No trades + you showed up + you did the reps  → rested (discipline)
 *  - No trades + you did nothing                   → open/missed (not punished, not credited)
 *  - Trades + zero known breaks                    → kept
 *  - Trades + one break                            → slipped
 *  - Trades + two or more breaks                   → broke
 */
export function verdictFor(data: AppData, key: string, today = dayKey()): DayVerdict {
  const day = dayOf(data, key);
  const trades = tradesOn(data, key);
  const breaks = trades.filter(isBreak);
  const active = activeRules(data);
  const didReps = day.rehearsed.length > 0 || day.checks.length > 0;

  const base = { key, breaks: breaks.map((t) => t.id), trades: trades.length };

  /* The day is still in play. */
  if (key === today && !trades.length) {
    return {
      ...base,
      verdict: "open",
      label: VERDICT_META.open.label,
      note: didReps ? "You're set up. The day is still yours." : "The day hasn't started yet.",
      stayedOut: false,
    };
  }

  /* No trades. Did you still do the work? That is discipline, not a gap. */
  if (!trades.length) {
    if (didReps) {
      const rehearsed = day.rehearsed.length;
      const note = active.length
        ? `${rehearsed}/${active.length} rules rehearsed and no trade taken. That counts.`
        : "Prep done and no trade taken. That counts.";
      return { ...base, verdict: "rested", label: VERDICT_META.rested.label, note, stayedOut: true };
    }
    if (data.settings.weekendsOff && isWeekend(key)) {
      return { ...base, verdict: "rested", label: VERDICT_META.rested.label, note: "Weekend. Market closed, protocol off.", stayedOut: true };
    }
    return {
      ...base,
      verdict: "open",
      label: "Nothing logged",
      note: "No reps, no trades. Nothing to judge — yet.",
      stayedOut: false,
    };
  }

  /* There were trades. How many rules did they break? */
  if (breaks.length === 0) {
    const note = `Clean session. ${trades.length} trade${trades.length === 1 ? "" : "s"}, no rule broken.`;
    return { ...base, verdict: "kept", label: VERDICT_META.kept.label, note, stayedOut: false };
  }
  if (breaks.length === 1) {
    const note = `One rule broken across ${trades.length} trade${trades.length === 1 ? "" : "s"}. You caught it.`;
    return { ...base, verdict: "slipped", label: VERDICT_META.slipped.label, note, stayedOut: false };
  }
  const note = `${breaks.length} rule breaks across ${trades.length} trades. The plan lost the argument.`;
  return { ...base, verdict: "broke", label: VERDICT_META.broke.label, note, stayedOut: false };
}

/** Verdicts for a run of days, oldest first. */
export function verdictsFor(data: AppData, days: number, today = dayKey()): DayVerdict[] {
  return lastNDays(days, today)
    .map((k) => verdictFor(data, k, today))
    .reverse();
}

/**
 * The rule that gets broken most often across a window. This is the single
 * highest-leverage fact the app can show a trader — fixing one recurring
 * break beats any number of generic tips.
 */
export function mostBrokenRule(data: AppData, days = 30): { id: string; count: number } | null {
  const window = new Set(lastNDays(days));
  const tally = new Map<string, number>();
  for (const t of data.trades) {
    if (!window.has(dayKey(t.ts))) continue;
    if (!isBreak(t)) continue;
    const id = breakReason(t);
    if (!id) continue;
    tally.set(id, (tally.get(id) ?? 0) + 1);
  }
  let best: { id: string; count: number } | null = null;
  for (const [id, count] of tally) if (!best || count > best.count) best = { id, count };
  return best;
}

/** Which of the app's rules a broken trade most likely violated. */
function breakReason(t: Trade): string | null {
  if (t.afterStop) return "after-stop";
  if (t.followedPlan === false) return "plan";
  return null;
}

/**
 * P&L split by day colour. This is the payoff for the whole idea: the number
 * every trader already watches, but sorted by *behaviour* instead of by luck.
 */
export function rByVerdict(data: AppData, days = 30): Record<Verdict, number> {
  const out: Record<Verdict, number> = { kept: 0, slipped: 0, broke: 0, rested: 0, open: 0 };
  const today = dayKey();
  const counts: Record<Verdict, number> = { kept: 0, slipped: 0, broke: 0, rested: 0, open: 0 };
  for (const key of lastNDays(days, today)) {
    const v = verdictFor(data, key, today);
    counts[v.verdict] += 1;
    out[v.verdict] += tradesOn(data, key).reduce((s, t) => s + t.r, 0);
  }
  void counts;
  return out;
}

/** How many days of each colour in a window. */
export function verdictCounts(data: AppData, days = 30): Record<Verdict, number> {
  const out: Record<Verdict, number> = { kept: 0, slipped: 0, broke: 0, rested: 0, open: 0 };
  const today = dayKey();
  for (const key of lastNDays(days, today)) out[verdictFor(data, key, today).verdict] += 1;
  return out;
}

/**
 * The insight worth saying out loud: on days you kept every rule, what
 * happened to your P&L? Most traders have never seen this number, because
 * every journal they own sorts by date.
 */
export function cleanVsMessy(data: AppData, days = 30): { clean: number; messy: number; cleanDays: number; messyDays: number } {
  const today = dayKey();
  let clean = 0;
  let messy = 0;
  let cleanDays = 0;
  let messyDays = 0;
  for (const key of lastNDays(days, today)) {
    const v = verdictFor(data, key, today);
    const r = tradesOn(data, key).reduce((s, t) => s + t.r, 0);
    if (v.verdict === "kept" || v.verdict === "rested") {
      clean += r;
      cleanDays += 1;
    } else if (v.verdict === "slipped" || v.verdict === "broke") {
      messy += r;
      messyDays += 1;
    }
  }
  return { clean, messy, cleanDays, messyDays };
}

/** Checklist coverage for one day — used by the day report. */
export function checklistProgress(data: AppData, key: string) {
  const day = dayOf(data, key);
  const total = CHECKLIST.length;
  const done = CHECKLIST.filter((c) => day.checks.includes(c.id)).length;
  return { done, total, pct: total ? done / total : 0 };
}

/** Rehearsal progress for one day. */
export function rehearsalProgress(data: AppData, key: string) {
  const day = dayOf(data, key);
  const active = activeRules(data);
  const done = active.filter((r) => day.rehearsed.includes(r.id)).length;
  return { done, total: active.length, complete: day.complete };
}

/**
 * How the gate performed over a window.
 *
 * The point of splitting "broke" out from "never gated" is that a trader who
 * never ran the gate was never tempted by it. Counting those as breaks would
 * punish a trader for a missing habit; counting them as passes would flatter
 * them. Both are lies, so the app reports all three and lets them decide.
 */
export function gateBreakdown(data: AppData, days = 30) {
  const today = dayKey();
  const window = new Set(lastNDays(days, today));
  const out = { cleared: 0, broke: 0, never: 0, clearedR: 0, brokeR: 0, neverR: 0 };
  for (const t of data.trades) {
    if (!window.has(dayKey(t.ts))) continue;
    const v = gateVerdict(t);
    out[v] += 1;
    if (v === "cleared") out.clearedR += t.r;
    else if (v === "broke") out.brokeR += t.r;
    else out.neverR += t.r;
  }
  return out;
}

/**
 * The join that motivates the whole app: does running the gate actually
 * change what happens? Compared on the trader's own numbers.
 */
export function gateOutcomes(data: AppData, days = 30) {
  const g = gateBreakdown(data, days);
  const avg = (r: number, n: number) => (n ? r / n : 0);
  return {
    ...g,
    clearedAvg: avg(g.clearedR, g.cleared),
    brokeAvg: avg(g.brokeR, g.broke),
    neverAvg: avg(g.neverR, g.never),
  };
}

export { ringsFor };
