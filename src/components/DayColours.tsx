import { useMemo } from "react";
import { CalendarCheck, ShieldCheck } from "lucide-react";
import { Card, CardTitle } from "./ui";
import { useData } from "../lib/store";
import { dayKey, lastNDays, weekdayShort } from "../lib/date";
import { fmtR } from "../lib/protocol";
import { cleanVsMessy, gateOutcomes, verdictCounts, verdictFor, verdictMeta, verdictsFor, type Verdict } from "../lib/verdict";
import { cn } from "../utils/cn";

const ORDER: Verdict[] = ["kept", "slipped", "broke", "rested", "open"];

/**
 * Day colours.
 *
 * A strip of the last N days, each one a single colour decided by behaviour.
 * This is the app's centre of gravity: it answers "how did I show up?" before
 * it ever answers "how much did I make?".
 */
export function DayColours({ days = 30 }: { days?: number }) {
  const data = useData();
  const today = dayKey();
  const list = useMemo(() => verdictsFor(data, days, today), [data, days, today]);
  const counts = useMemo(() => verdictCounts(data, days), [data, days]);
  const split = useMemo(() => cleanVsMessy(data, days), [data, days]);
  const mostBroken = useMemo(() => {
    // Count breaks per verdict to find the rule that keeps biting.
    const tally = new Map<string, number>();
    for (const t of data.trades) {
      if (!lastNDays(days, today).includes(dayKey(t.ts))) continue;
      if (t.followedPlan === false || t.afterStop) {
        const id = t.afterStop ? "Traded after your stop" : "Broke the plan";
        tally.set(id, (tally.get(id) ?? 0) + 1);
      }
    }
    let best: { id: string; count: number } | null = null;
    for (const [id, c] of tally) if (!best || c > best.count) best = { id, count: c };
    return best;
  }, [data.trades, days, today]);

  const hasDays = list.some((v) => v.verdict !== "open" || v.trades > 0 || v.stayedOut);

  return (
    <Card i={0}>
      <CardTitle aside={<span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted">last {days} days</span>}>
        Your days, coloured
      </CardTitle>

      {!hasDays ? (
        <p className="text-sm text-muted">
          Every day you log will get a colour — based on your rules, never on your P&amp;L.
        </p>
      ) : (
        <>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {list.map((v) => {
              const meta = verdictMeta(v.verdict);
              return (
                <span
                  key={v.key}
                  title={`${weekdayShort(v.key)} — ${meta.label}`}
                  className="h-7 w-2.5 rounded-full"
                  style={{ background: meta.dot, opacity: v.verdict === "open" ? 0.28 : 0.92 }}
                />
              );
            })}
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {ORDER.filter((k) => counts[k] > 0).map((k) => {
              const meta = verdictMeta(k);
              return (
                <li key={k} className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: meta.dot }} />
                  {meta.label}
                  <span className="tabular-nums text-ink">{counts[k]}</span>
                </li>
              );
            })}
          </ul>

          {/* The payoff: what your P&L looked like on clean days vs messy ones. */}
          {(split.cleanDays > 0 || split.messyDays > 0) && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#22c55e]/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#16a34a]">
                  <ShieldCheck className="h-3.5 w-3.5" /> Rules kept
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums">{fmtR(Math.round(split.clean * 10) / 10)}</p>
                <p className="text-[11px] text-muted">
                  {split.cleanDays} day{split.cleanDays === 1 ? "" : "s"} you held the line or stood aside
                </p>
              </div>
              <div className="rounded-2xl bg-[#ef4444]/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#dc2626]">
                  <ShieldCheck className="h-3.5 w-3.5" /> Rules broken
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums">{fmtR(Math.round(split.messy * 10) / 10)}</p>
                <p className="text-[11px] text-muted">
                  {split.messyDays} day{split.messyDays === 1 ? "" : "s"} the plan lost the argument
                </p>
              </div>
            </div>
          )}

          {mostBroken && mostBroken.count > 1 && (
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-surface-2/70 p-3 text-xs leading-snug">
              <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>{mostBroken.id}</strong> is your repeat offence — {mostBroken.count} times in {days} days. Fix this one
                thing and the rest of the app gets easier.
              </span>
            </p>
          )}
        </>
      )}
    </Card>
  );
}

/**
 * Today's verdict, stated plainly. Sits at the top of Today so the first
 * thing you read is how you behaved, not what you earned.
 */
export function TodayVerdict() {
  const data = useData();
  const today = dayKey();
  const v = verdictFor(data, today, today);
  const meta = verdictMeta(v.verdict);

  return (
    <div
      className="flex items-center gap-3 rounded-2xl border border-line/60 p-3"
      style={{ background: `linear-gradient(100deg, ${meta.ring}22, transparent 70%)` }}
    >
      <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: meta.dot }} />
      <div className="min-w-0">
        <p className="font-display text-sm font-extrabold leading-tight">{meta.label}</p>
        <p className="mt-0.5 text-xs leading-snug text-muted">{v.note}</p>
      </div>
    </div>
  );
}

/**
 * A small legend the user can actually learn from: the day's colour, its
 * meaning, and the sentence that explains it.
 */
export function VerdictKey() {
  return (
    <div className="space-y-2">
      {ORDER.map((k) => {
        const meta = verdictMeta(k);
        return (
          <div key={k} className="flex items-start gap-2.5">
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: meta.dot }} />
            <div>
              <p className="text-sm font-bold leading-tight">{meta.label}</p>
              <p className="text-xs text-muted">
                {k === "kept" && "Every rule you had was respected."}
                {k === "slipped" && "One rule broke. You caught it."}
                {k === "broke" && "Rules kept breaking. The day went sideways."}
                {k === "rested" && "You stayed out on purpose. That is discipline, not a gap."}
                {k === "open" && "The day is still in play."}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * What The Gate is actually doing for you. Three buckets — cleared, broke,
 * never ran — and the average result of each. "Never gated" is shown as
 * unknown, not as a failure and not as a pass.
 */
export function GateOutcomes({ days = 30 }: { days?: number }) {
  const data = useData();
  const g = useMemo(() => gateOutcomes(data, days), [data, days]);
  const total = g.cleared + g.broke + g.never;
  if (!total) return null;

  const rows = [
    { key: "cleared", label: "Cleared the gate", n: g.cleared, r: g.clearedAvg, dot: "#22c55e" },
    { key: "broke", label: "Broke the gate", n: g.broke, r: g.brokeAvg, dot: "#ef4444" },
    { key: "never", label: "Never gated", n: g.never, r: g.neverAvg, dot: "#94a3b8" },
  ];

  return (
    <Card i={1}>
      <CardTitle aside={<span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted">last {days} days</span>}>
        What The Gate did for you
      </CardTitle>
      <p className="text-xs text-muted">
        Never gated is not counted as a pass and not counted as a break. It is simply unknown.
      </p>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 rounded-2xl bg-surface-2/60 px-3 py-2.5">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: row.dot }} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-tight">{row.label}</span>
              <span className="block text-[11px] text-muted">{row.n} trade{row.n === 1 ? "" : "s"}</span>
            </span>
            <span
              className={cn(
                "font-display text-lg font-extrabold tabular-nums",
                row.key === "never" ? "text-muted" : row.r > 0 ? "text-good" : row.r < 0 ? "text-bad" : "",
              )}
            >
              {row.key === "never" ? "—" : fmtR(Math.round(row.r * 100) / 100)}
            </span>
            <span className="w-16 text-right text-[10px] font-semibold text-muted">
              {row.key === "never" ? "unknown" : "avg per trade"}
            </span>
          </li>
        ))}
      </ul>
      {g.cleared > 0 && g.broke > 0 && (
        <p className="mt-3 text-xs leading-snug text-muted">
          On your own numbers, setups that cleared the gate averaged{" "}
          <strong className="text-ink">{fmtR(Math.round(g.clearedAvg * 100) / 100)}</strong> against{" "}
          <strong className="text-ink">{fmtR(Math.round(g.brokeAvg * 100) / 100)}</strong> for the ones that did not.
        </p>
      )}
    </Card>
  );
}

export { cn };
