import type { AppData, Trade } from "../types";
import { dayKey } from "./date";
import { round2 } from "./protocol";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => (xs.length ? round2(sum(xs) / xs.length) : null);

/** Trades on the ledger currently selected (live, or the paper/backtest one). */
export function ledger(data: AppData): Trade[] {
  return data.memory.account === "sim" ? data.trades.filter((t) => t.account === "sim") : data.trades.filter((t) => t.account !== "sim");
}

/* ───────────── Rule ROI ───────────── */

export interface RuleRoi {
  id: string;
  text: string;
  breaks: number;
  costR: number;
  avgBroken: number;
  avgKept: number | null;
}

/** What each written rule is worth: the cost of breaking it, next to your on-plan average. */
export function ruleRoi(data: AppData): RuleRoi[] {
  const trades = ledger(data);
  const kept = mean(trades.filter((t) => t.followedPlan === true).map((t) => t.r));
  const by = new Map<string, Trade[]>();
  trades.forEach((t) => {
    if (t.followedPlan === false && t.brokeRule) by.set(t.brokeRule, [...(by.get(t.brokeRule) ?? []), t]);
  });
  return [...by.entries()]
    .map(([id, ts]) => ({
      id,
      text: data.rules[id]?.trim() ?? id,
      breaks: ts.length,
      costR: round2(sum(ts.map((t) => t.r))),
      avgBroken: round2(sum(ts.map((t) => t.r)) / ts.length),
      avgKept: kept,
    }))
    .sort((a, b) => a.costR - b.costR);
}

/* ───────────── The tilt curve ───────────── */

export interface TiltBucket {
  label: string;
  n: number;
  avgR: number;
}

/** Average R by minutes since your last loss, same day. */
export function tiltCurve(trades: Trade[]): TiltBucket[] {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  const bounds = [5, 15, 30, 60, Infinity];
  const labels = ["0–5m", "5–15m", "15–30m", "30–60m", "60m+"];
  const buckets: number[][] = bounds.map(() => []);
  let lastLoss = 0;
  for (const t of sorted) {
    if (lastLoss && dayKey(lastLoss) === dayKey(t.ts)) {
      const mins = (t.ts - lastLoss) / 60_000;
      const i = bounds.findIndex((b) => mins < b);
      if (i >= 0) buckets[i].push(t.r);
    }
    if (t.r < 0) lastLoss = t.ts;
  }
  return labels.map((label, i) => ({ label, n: buckets[i].length, avgR: mean(buckets[i]) ?? 0 }));
}

/* ───────────── Time heatmap ───────────── */

export interface HeatCell {
  day: number;
  block: number;
  n: number;
  netR: number;
}

export const BLOCKS = ["00–06", "06–12", "12–18", "18–24"];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function timeHeatmap(trades: Trade[]) {
  const cells: HeatCell[] = [];
  let max = 0;
  for (let d = 0; d < 7; d++) {
    for (let b = 0; b < 4; b++) {
      const ts = trades.filter((t) => {
        const dt = new Date(t.ts);
        return dt.getDay() === d && Math.floor(dt.getHours() / 6) === b;
      });
      const cell = { day: d, block: b, n: ts.length, netR: round2(sum(ts.map((t) => t.r))) };
      max = Math.max(max, Math.abs(cell.netR));
      cells.push(cell);
    }
  }
  const ranked = cells.filter((c) => c.n >= 2).sort((a, b) => a.netR - b.netR);
  return { cells, max, worst: ranked[0] ?? null, best: ranked[ranked.length - 1] ?? null };
}

/* ───────────── Sequence effect ───────────── */

export function sequence(trades: Trade[]) {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  const afterWin: number[] = [];
  const afterLoss: number[] = [];
  const afterTwo: number[] = [];
  let lossStreak = 0;
  let prev = 0;
  let lastLoss = 0;
  let within15 = 0;
  for (const t of sorted) {
    if (prev > 0) afterWin.push(t.r);
    if (prev < 0) afterLoss.push(t.r);
    if (lossStreak >= 2) afterTwo.push(t.r);
    if (lastLoss && dayKey(lastLoss) === dayKey(t.ts) && t.ts - lastLoss <= 15 * 60_000) within15 += 1;
    lossStreak = t.r < 0 ? lossStreak + 1 : 0;
    prev = t.r > 0 ? 1 : t.r < 0 ? -1 : 0;
    if (t.r < 0) lastLoss = t.ts;
  }
  return {
    afterWin: mean(afterWin),
    afterLoss: mean(afterLoss),
    afterTwo: mean(afterTwo),
    within15,
    afterWinN: afterWin.length,
    afterLossN: afterLoss.length,
  };
}

/* ───────────── Readiness vs result ───────────── */

export function readinessScore(c: { sleep: number; energy: number; stress: number }): number {
  // 1–5 each; stress is inverted. 15 is a perfect morning.
  return Math.round(((c.sleep + c.energy + (6 - c.stress)) / 15) * 100);
}

export function readinessSplit(data: AppData) {
  const byDay = new Map<string, number>();
  data.checkins.forEach((c) => {
    const k = dayKey(c.ts);
    if (!byDay.has(k)) byDay.set(k, readinessScore(c));
  });
  const low: number[] = [];
  const high: number[] = [];
  ledger(data).forEach((t) => {
    const s = byDay.get(dayKey(t.ts));
    if (s === undefined) return;
    (s < 45 ? low : high).push(t.r);
  });
  return { low: mean(low), high: mean(high), lowN: low.length, highN: high.length };
}

/* ───────────── Setups ───────────── */

export function setupStats(trades: Trade[]) {
  const by = new Map<string, Trade[]>();
  trades.forEach((t) => {
    if (!t.setup) return;
    by.set(t.setup, [...(by.get(t.setup) ?? []), t]);
  });
  return [...by.entries()]
    .map(([name, ts]) => ({
      name,
      n: ts.length,
      netR: round2(sum(ts.map((t) => t.r))),
      avgR: round2(sum(ts.map((t) => t.r)) / ts.length),
      winRate: Math.round((ts.filter((t) => t.r > 0).length / ts.length) * 100),
    }))
    .sort((a, b) => b.netR - a.netR);
}

/* ───────────── What-if ───────────── */

/** Net R if you had stopped for the day after `afterLosses` losses in a row. */
export function whatIf(trades: Trade[], afterLosses: number): number {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  let day = "";
  let streak = 0;
  let net = 0;
  for (const t of sorted) {
    const k = dayKey(t.ts);
    if (k !== day) {
      day = k;
      streak = 0;
    }
    if (afterLosses > 0 && streak >= afterLosses) continue;
    net += t.r;
    streak = t.r < 0 ? streak + 1 : 0;
  }
  return round2(net);
}

/* ───────────── Auto-tags ───────────── */

/** Average R by which trade of the day it was (1st, 2nd, 3rd…). */
export function tradeNumberStats(trades: Trade[]) {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  const by = new Map<number, number[]>();
  const seen = new Map<string, number>();
  for (const t of sorted) {
    const k = dayKey(t.ts);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    by.set(n, [...(by.get(n) ?? []), t.r]);
  }
  return [...by.entries()]
    .map(([n, rs]) => ({ n, count: rs.length, avgR: round2(sum(rs) / rs.length) }))
    .sort((a, b) => a.n - b.n)
    .slice(0, 5);
}

/* ───────────── Stop moved ───────────── */

export function stopMovedStats(trades: Trade[]) {
  const planned = trades.filter((t) => t.plan);
  const moved = planned.filter((t) => t.stopMoved);
  return { planned: planned.length, moved: moved.length, movedNetR: round2(sum(moved.map((t) => t.r))) };
}

/* ───────────── Break-cause autopsy ───────────── */

export interface BreakCauseStat {
  cause: string;
  count: number;
  netR: number;
  avgR: number;
}

/**
 * Why the rules broke, ranked. A named trigger turns a rule break into an
 * incident with a cause, which is the only kind you can actually design out.
 */
export function breakCauseStats(trades: Trade[]): BreakCauseStat[] {
  const by = new Map<string, Trade[]>();
  trades.filter((t) => t.followedPlan === false && t.breakCause).forEach((t) => {
    by.set(t.breakCause!, [...(by.get(t.breakCause!) ?? []), t]);
  });
  return [...by.entries()]
    .map(([cause, ts]) => ({
      cause,
      count: ts.length,
      netR: round2(sum(ts.map((t) => t.r))),
      avgR: round2(sum(ts.map((t) => t.r)) / ts.length),
    }))
    .sort((a, b) => b.count - a.count || a.netR - b.netR);
}
