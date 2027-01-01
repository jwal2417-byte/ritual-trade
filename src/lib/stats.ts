import { CHECKLIST } from "../data/checklist";
import type { AppData, Mood, Trade } from "../types";
import { dayKey, lastNDays } from "./date";
import { fmtR, round2 } from "./protocol";

const avg = (xs: number[]) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export interface CurvePoint {
  trade: Trade;
  cum: number;
  broke: boolean;
}

export interface DaySummary {
  key: string;
  count: number;
  netR: number;
  breaks: number;
}

export function computeStats(trades: Trade[]) {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  const wins = sorted.filter((t) => t.r > 0).length;
  const losses = sorted.filter((t) => t.r < 0).length;
  const followed = sorted.filter((t) => t.followedPlan === true);
  const broke = sorted.filter((t) => t.followedPlan === false);
  const answered = followed.length + broke.length;

  let cum = 0;
  const curve: CurvePoint[] = sorted.map((trade) => {
    cum = round2(cum + trade.r);
    return { trade, cum, broke: trade.followedPlan === false };
  });

  const week: DaySummary[] = lastNDays(7).map((key) => {
    const day = sorted.filter((t) => dayKey(t.ts) === key);
    return {
      key,
      count: day.length,
      netR: round2(day.reduce((s, t) => s + t.r, 0)),
      breaks: day.filter((t) => t.followedPlan === false).length,
    };
  });

  /* ── Professional edge metrics (R-based) ──
     Every metric below is expressed in R so it stays comparable across
     account sizes. Sample size travels with each number: five trades
     proves nothing, and the UI says so. */
  const rs = sorted.map((t) => t.r);
  const winRs = rs.filter((r) => r > 0);
  const lossRs = rs.filter((r) => r < 0);
  const grossWin = round2(winRs.reduce((a, b) => a + b, 0));
  const grossLoss = round2(Math.abs(lossRs.reduce((a, b) => a + b, 0)));
  const avgWin = avg(winRs);
  const avgLoss = avg(lossRs);
  const expectancy = avg(rs);
  const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? null : null;
  const payoff = avgWin !== null && avgLoss !== null && avgLoss !== 0 ? round2(Math.abs(avgWin / avgLoss)) : null;
  // Peak-to-trough drawdown on the R curve (R units, not percent).
  let peak = 0;
  let maxDrawdown = 0;
  let maxDrawdownAt = 0;
  curve.forEach((p) => {
    peak = Math.max(peak, p.cum);
    const dd = round2(peak - p.cum);
    if (dd > maxDrawdown) { maxDrawdown = dd; maxDrawdownAt = p.trade.ts; }
  });
  // Longest run of consecutive losses.
  let lossStreak = 0;
  let longestLossStreak = 0;
  rs.forEach((r) => {
    if (r < 0) { lossStreak += 1; longestLossStreak = Math.max(longestLossStreak, lossStreak); }
    else lossStreak = 0;
  });
  // Standard deviation of R → System Quality Number (Tharp).
  const stdR = rs.length > 1 ? Math.sqrt(rs.reduce((a, r) => a + (r - (expectancy ?? 0)) ** 2, 0) / (rs.length - 1)) : null;
  const sqn = stdR !== null && stdR > 0 && expectancy !== null ? round2((expectancy / stdR) * Math.sqrt(rs.length)) : null;
  // R distribution buckets for the histogram.
  const buckets = [
    { label: "≤ −2R", lo: -Infinity, hi: -2 },
    { label: "−2 to −1", lo: -2, hi: -1 },
    { label: "−1 to 0", lo: -1, hi: 0 },
    { label: "0 to +1", lo: 0, hi: 1 },
    { label: "+1 to +2", lo: 1, hi: 2 },
    { label: "≥ +2R", lo: 2, hi: Infinity },
  ].map((b) => ({ label: b.label, count: rs.filter((r) => (b.lo === -Infinity ? r <= b.hi : r > b.lo) && (b.hi === Infinity ? true : r <= b.hi)).length }));

  return {
    total: sorted.length,
    wins,
    losses,
    breakeven: sorted.length - wins - losses,
    winRate: sorted.length ? Math.round((wins / sorted.length) * 100) : null,
    netR: cum,
    followedPct: answered ? Math.round((followed.length / answered) * 100) : null,
    unanswered: sorted.length - answered,
    avgFollowed: avg(followed.map((t) => t.r)),
    avgBroke: avg(broke.map((t) => t.r)),
    followedCount: followed.length,
    brokeCount: broke.length,
    curve,
    week,
    /* edge metrics */
    expectancy,
    avgWin,
    avgLoss,
    profitFactor,
    payoff,
    grossWin,
    grossLoss,
    maxDrawdown: maxDrawdown || null,
    maxDrawdownAt: maxDrawdown ? maxDrawdownAt : null,
    longestLossStreak: longestLossStreak || null,
    sqn,
    buckets,
    /** Below 20 trades the numbers are noise. The UI says so instead of pretending. */
    sampleReliable: sorted.length >= 20,
  };
}

export type Stats = ReturnType<typeof computeStats>;

export interface Insight {
  title: string;
  body: string;
}

/** Personal patterns, only surfaced once there's enough data to mean something. */
export function computeInsights(data: AppData): Insight[] {
  const out: Insight[] = [];
  const s = computeStats(data.trades);

  if (s.followedCount >= 3 && s.brokeCount >= 2 && s.avgFollowed !== null && s.avgBroke !== null) {
    out.push({
      title: "The price of breaking the plan",
      body: `On-plan trades average ${fmtR(s.avgFollowed)}. Off-plan trades average ${fmtR(s.avgBroke)}.`,
    });
  }

  const moodAvg = (moods: Mood[]) => data.trades.filter((t) => t.mood && moods.includes(t.mood)).map((t) => t.r);
  const steady = moodAvg(["Calm", "Focused"]);
  const hot = moodAvg(["FOMO", "Revenge", "Anxious"]);
  if (steady.length >= 3 && hot.length >= 2) {
    out.push({
      title: "Your mood has a P&L",
      body: `Calm or focused: ${fmtR(avg(steady)!)} per trade. FOMO, revenge or anxious: ${fmtR(avg(hot)!)}.`,
    });
  }

  const byPair = new Map<string, number[]>();
  data.trades.forEach((t) => byPair.set(t.pair, [...(byPair.get(t.pair) ?? []), t.r]));
  const pairs = [...byPair.entries()].filter(([, rs]) => rs.length >= 3).map(([p, rs]) => [p, avg(rs)!] as const);
  if (pairs.length >= 2) {
    pairs.sort((a, b) => b[1] - a[1]);
    const [best, worst] = [pairs[0], pairs[pairs.length - 1]];
    out.push({ title: "Where your edge lives", body: `${best[0]} averages ${fmtR(best[1])}. ${worst[0]} averages ${fmtR(worst[1])}.` });
  }

  const activeDays = lastNDays(14).filter((k) => (data.days[k]?.checks.length ?? 0) > 0);
  if (activeDays.length >= 3) {
    const misses = CHECKLIST.map((c) => ({ c, n: activeDays.filter((k) => !data.days[k]!.checks.includes(c.id)).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (misses.n > 0) {
      out.push({
        title: "Your weakest link",
        body: `“${misses.c.text}” was skipped on ${misses.n} of your last ${activeDays.length} checklist days.`,
      });
    }
  }

  const resisted = data.urges.filter((u) => u.outcome === "resisted").length;
  if (resisted >= 2) {
    out.push({ title: "Urges survived", body: `${resisted} times you felt the pull and didn't click.` });
  }

  return out;
}
