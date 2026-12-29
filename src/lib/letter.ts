import type { AppData, Trade } from "../types";
import { ghostTrader } from "./analysis";
import { dayKey, fromKey, lastNDays } from "./date";
import { ledger, ruleRoi } from "./insights";
import { chainStreak, fmtR, round2 } from "./protocol";

export interface Letter {
  period: string;
  greeting: string;
  paras: string[];
  question: string;
  number: { value: string; label: string };
  signature: string;
}

/**
 * The Weekly Letter: a page written to you, not a dashboard.
 * Deterministic — same week, same letter — and honest about small samples.
 */
export function weeklyLetter(data: AppData, now = Date.now()): Letter {
  const days = lastNDays(7, dayKey(now));
  const week = new Set(days);
  const trades = ledger(data).filter((t) => week.has(dayKey(t.ts)));
  const name = data.profile?.name ?? "Trader";
  const kept = trades.filter((t) => t.followedPlan === true);
  const broke = trades.filter((t) => t.followedPlan === false);
  const answered = kept.length + broke.length;
  const net = round2(trades.reduce((s, t) => s + t.r, 0));
  const pct = answered ? Math.round((kept.length / answered) * 100) : null;
  const chain = chainStreak(data);
  const urges = data.urges.filter((u) => week.has(dayKey(u.ts)) && u.outcome === "resisted").length;
  const rehearsed = days.reduce((s, k) => s + (data.days[k]?.rehearsed.length ?? 0), 0);
  const ghost = ghostTrader(data);
  const roi = ruleRoi(data).filter((r) => broke.some((t) => t.brokeRule === r.id))[0];

  const byDay = new Map<string, number>();
  trades.forEach((t) => byDay.set(dayKey(t.ts), round2((byDay.get(dayKey(t.ts)) ?? 0) + t.r)));
  const ranked = [...byDay.entries()].sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];

  const period = `${fromKey(days[0]).toLocaleDateString([], { month: "short", day: "numeric" })} – ${fromKey(days[6]).toLocaleDateString([], { month: "short", day: "numeric" })}`;
  const paras: string[] = [];

  if (!trades.length) {
    paras.push(`No trades logged this week. That can be discipline, or it can be a week that got away from you — only you know which. Either way, the page is blank, not closed.`);
    paras.push(
      urges
        ? `You resisted the urge ${urges} ${urges === 1 ? "time" : "times"}. That counts more than a green week, even if nothing in the app shouts about it.`
        : `Open the playbook once before Monday. One rule, in your own words, is enough to start the week with a spine.`,
    );
  } else {
    paras.push(
      `${trades.length} ${trades.length === 1 ? "trade" : "trades"} this week, ${fmtR(net)} in total. ` +
        (pct === null
          ? `You haven't answered the plan question on them yet — that's the one thing the app can't do for you.`
          : pct >= 80
            ? `You followed your plan on ${pct}% of the ones you answered. That is the number that makes the rest of this letter short.`
            : `You followed your plan on ${pct}% of the ones you answered. Not a failure — a leak, and leaks are findable.`),
    );

    if (broke.length && pct !== null && pct < 80) {
      const cost = round2(broke.reduce((s, t) => s + t.r, 0));
      paras.push(
        roi
          ? `The rule you broke most was “${roi.text.length > 90 ? roi.text.slice(0, 87) + "…" : roi.text}”. Across the week, the trades where you broke it came to ${fmtR(roi.costR)}. ${roi.avgKept !== null ? `Your on-plan average is ${fmtR(roi.avgKept)} a trade.` : ""}`
          : `The off-plan trades came to ${fmtR(cost)} between them. Name the rule next time you log one — a rule with a name is harder to break twice.`,
      );
    }

    if (ghost.gap > 0.5) {
      paras.push(`Your ghost — the you who only took on-plan trades and stopped when a limit tripped — finished the week ${fmtR(ghost.gap)} ahead. Not a fantasy. Same entries, same market, fewer clicks.`);
    } else if (ghost.skipped === 0 && answered > 0) {
      paras.push(`The ghost didn't skip a single trade. You traded your plan all week; the gap is zero. That's the whole point of the thing.`);
    }

    if (best && worst && ranked.length >= 2 && best[0] !== worst[0]) {
      paras.push(`${new Date(fromKey(best[0])).toLocaleDateString([], { weekday: "long" })} was your best day (${fmtR(best[1])}). ${new Date(fromKey(worst[0])).toLocaleDateString([], { weekday: "long" })} was the one to study (${fmtR(worst[1])}). Not to feel bad about — to read.`);
    }
  }

  if (urges) paras.push(`You wanted to trade and didn't, ${urges} ${urges === 1 ? "time" : "times"}. Most journals wouldn't notice. This one does.`);
  if (rehearsed) paras.push(`${rehearsed} ${rehearsed === 1 ? "rehearsal" : "rehearsals"} this week. Repetition is the only thing that makes a rule faster than an impulse.`);

  const question = broke.length
    ? `Which rule did you break — and what was happening in the ten minutes before?`
    : trades.length
      ? `What did you do this week that you want to be able to do again on Monday?`
      : `What would make next week worth writing about?`;

  return {
    period,
    greeting: `Dear ${name},`,
    paras,
    question,
    number: {
      value: pct === null ? fmtR(net) : `${pct}%`,
      label: pct === null ? "net result" : "plan followed",
    },
    signature: chain > 1 ? `— your ${chain}-day chain, and the Orb` : `— the Orb`,
  };
}

/** Small helper used by the Today card: is there anything worth writing about? */
export function letterHasNews(data: AppData, now = Date.now()): boolean {
  const week = new Set(lastNDays(7, dayKey(now)));
  return ledger(data).some((t: Trade) => week.has(dayKey(t.ts))) || data.urges.some((u) => week.has(dayKey(u.ts)));
}
