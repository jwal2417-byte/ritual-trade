import { useState } from "react";
import { Card, CardTitle } from "./ui";
import { useActions } from "./actions";
import { BLOCKS, WEEKDAYS, breakCauseStats, ledger, readinessSplit, ruleRoi, sequence, setupStats, stopMovedStats, tiltCurve, timeHeatmap, tradeNumberStats, whatIf } from "../lib/insights";
import { fmtR } from "../lib/protocol";
import { useData } from "../lib/store";
import { cn } from "../utils/cn";

/** All the insight cards for Stats. Each one stays quiet until there's data to mean something. */

export function RuleRoiCard() {
  const data = useData();
  const rows = ruleRoi(data);
  return (
    <Card i={7}>
      <CardTitle aside={<span className="text-xs text-muted">by rule</span>}>What each rule is worth</CardTitle>
      {rows.length ? (
        <ul className="mt-2 space-y-2">
          {rows.slice(0, 4).map((r) => (
            <li key={r.id} className="rounded-2xl bg-surface-2 p-3">
              <p className="text-sm font-semibold leading-snug">{r.text.length > 120 ? r.text.slice(0, 117) + "…" : r.text}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-bold text-bad">{fmtR(r.costR)} when broken</span>
                <span className="text-muted">{r.breaks}× broken</span>
                {r.avgKept !== null && <span className="text-muted">on-plan avg {fmtR(r.avgKept)}</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">When you mark a trade “broke it”, name the rule. Then this card tells you what that rule costs you.</p>
      )}
    </Card>
  );
}

export function TiltCard() {
  const data = useData();
  const buckets = tiltCurve(ledger(data));
  const max = Math.max(0.5, ...buckets.map((b) => Math.abs(b.avgR)));
  const hasData = buckets.some((b) => b.n > 0);
  return (
    <Card i={6}>
      <CardTitle>After a loss</CardTitle>
      <p className="text-xs text-muted">Average R by minutes since your last loss, same day</p>
      {hasData ? (
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {buckets.map((b) => (
            <div key={b.label} className="flex flex-col items-center gap-1">
              <div className="flex h-24 w-full items-end justify-center">
                <div
                  className={cn("w-full rounded-t-lg", b.avgR >= 0 ? "bg-gradient-to-t from-[#12c98a] to-[#45e3ff]" : "bg-gradient-to-t from-[#e8103f] to-[#ff8a9e]")}
                  style={{ height: `${b.n ? Math.max(6, (Math.abs(b.avgR) / max) * 100) : 0}%` }}
                />
              </div>
              <span className={cn("font-display text-sm font-extrabold tabular-nums", b.n === 0 ? "text-muted" : b.avgR >= 0 ? "text-good" : "text-bad")}>{b.n ? fmtR(b.avgR) : "–"}</span>
              <span className="text-[10px] font-semibold text-muted">{b.label}</span>
              <span className="text-[10px] text-muted">{b.n} trades</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">Log a loss, then the trade after it, and this shows how long your edge takes to come back.</p>
      )}
    </Card>
  );
}

export function HeatmapCard() {
  const data = useData();
  const h = timeHeatmap(ledger(data));
  const hasData = h.cells.some((c) => c.n > 0);
  return (
    <Card i={6}>
      <CardTitle>When you lose money</CardTitle>
      <p className="text-xs text-muted">Net R by weekday and time of day</p>
      {hasData ? (
        <>
          <div className="mt-3 overflow-x-auto">
            <div className="grid min-w-[280px] grid-cols-[36px_repeat(4,1fr)] gap-1">
              <span />
              {BLOCKS.map((b) => (
                <span key={b} className="text-center text-[10px] font-semibold text-muted">
                  {b}
                </span>
              ))}
              {WEEKDAYS.map((d, day) => (
                <div key={d} className="contents">
                  <span className="flex items-center text-[10px] font-semibold text-muted">{d}</span>
                  {[0, 1, 2, 3].map((block) => {
                    const c = h.cells.find((x) => x.day === day && x.block === block)!;
                    const a = c.n ? Math.min(0.85, 0.18 + (Math.abs(c.netR) / (h.max || 1)) * 0.7) : 0;
                    return (
                      <div
                        key={block}
                        title={c.n ? `${WEEKDAYS[day]} ${BLOCKS[block]} · ${c.n} trades · ${fmtR(c.netR)}` : "no trades"}
                        className="grid h-9 place-items-center rounded-lg border border-line text-[10px] font-bold tabular-nums"
                        style={{
                          background: c.n ? (c.netR >= 0 ? `rgba(47,240,168,${a})` : `rgba(255,80,110,${a})`) : "var(--surface-2)",
                          color: c.n && Math.abs(c.netR) > h.max * 0.55 ? "#fff" : undefined,
                        }}
                      >
                        {c.n ? fmtR(c.netR) : ""}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          {h.worst && h.best && h.worst.netR < 0 && (
            <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-sm">
              Worst window: <b>{WEEKDAYS[h.worst.day]} {BLOCKS[h.worst.block]}</b> ({fmtR(h.worst.netR)} over {h.worst.n}). Best: <b>{WEEKDAYS[h.best.day]} {BLOCKS[h.best.block]}</b> ({fmtR(h.best.netR)}).
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">A few weeks of trades and this shows the hours that cost you money.</p>
      )}
    </Card>
  );
}

export function SequenceCard() {
  const data = useData();
  const s = sequence(ledger(data));
  const rows = [
    { label: "After a win", v: s.afterWin, n: s.afterWinN },
    { label: "After a loss", v: s.afterLoss, n: s.afterLossN },
    { label: "After two losses", v: s.afterTwo, n: 0 },
  ].filter((r) => r.v !== null);
  return (
    <Card i={6}>
      <CardTitle>The trade after</CardTitle>
      <p className="text-xs text-muted">Average R depending on what just happened</p>
      {rows.length ? (
        <div className="mt-3 space-y-2">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between rounded-2xl bg-surface-2 px-3 py-2">
              <span className="text-sm font-semibold">{r.label}</span>
              <span className={cn("font-display text-2xl font-extrabold tabular-nums", (r.v ?? 0) >= 0 ? "text-good" : "text-bad")}>{r.v === null ? "–" : fmtR(r.v)}</span>
            </div>
          ))}
          {s.within15 > 0 && (
            <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
              <b className="text-ink">{s.within15}</b> trades were taken within 15 minutes of a loss. Those are the ones to look at.
            </p>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">Log a few trades back to back and this compares trading after a win with trading after a loss.</p>
      )}
    </Card>
  );
}

export function ReadinessCard() {
  const data = useData();
  const r = readinessSplit(data);
  const hasData = r.lowN + r.highN > 0;
  return (
    <Card i={6}>
      <CardTitle aside={<span className="text-xs text-muted">{data.checkins.length} check-ins</span>}>Body vs. results</CardTitle>
      <p className="text-xs text-muted">Average R on low-readiness days vs. good ones</p>
      {hasData ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] font-semibold text-muted">Readiness under 45</p>
            <p className={cn("font-display text-3xl font-extrabold tabular-nums", (r.low ?? 0) >= 0 ? "text-good" : "text-bad")}>{r.low === null ? "–" : fmtR(r.low)}</p>
            <p className="text-[11px] text-muted">{r.lowN} trades</p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] font-semibold text-muted">Readiness 45 and up</p>
            <p className={cn("font-display text-3xl font-extrabold tabular-nums", (r.high ?? 0) >= 0 ? "text-good" : "text-bad")}>{r.high === null ? "–" : fmtR(r.high)}</p>
            <p className="text-[11px] text-muted">{r.highN} trades</p>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">Do the optional morning check-in for a week and this compares your tired days with your sharp ones.</p>
      )}
    </Card>
  );
}

export function SetupCard() {
  const data = useData();
  const rows = setupStats(ledger(data));
  if (!rows.length) return null;
  return (
    <Card i={6}>
      <CardTitle>Setups</CardTitle>
      <p className="text-xs text-muted">Which of your plays actually pays</p>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-2 rounded-2xl bg-surface-2 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{r.name}</span>
              <span className="text-[11px] text-muted">{r.n} trades · {r.winRate}% wins</span>
            </span>
            <span className={cn("font-display text-xl font-extrabold tabular-nums", r.netR >= 0 ? "text-good" : "text-bad")}>{fmtR(r.netR)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function WhatIfCard() {
  const data = useData();
  const trades = ledger(data);
  const [n, setN] = useState(1);
  const base = whatIf(trades, 0);
  const alt = whatIf(trades, n);
  const diff = Math.round((alt - base) * 100) / 100;
  return (
    <Card i={6}>
      <CardTitle>What if you stopped earlier?</CardTitle>
      <p className="text-xs text-muted">Net R if you had closed the laptop after a losing streak</p>
      <div className="mt-3 flex items-center gap-3">
        <span className="text-xs font-semibold text-muted">After</span>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Losses in a row">
          {[1, 2, 3, 4].map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={n === k}
              onClick={() => setN(k)}
              className={cn("h-10 w-10 rounded-full font-display text-lg font-extrabold transition active:scale-90", n === k ? "btn-glow text-[#241100]" : "bg-surface-2 text-muted")}
            >
              {k}
            </button>
          ))}
        </div>
        <span className="text-xs font-semibold text-muted">loss{n > 1 ? "es" : ""} in a row</span>
      </div>
      <div className="mt-3 flex items-end justify-between rounded-2xl bg-surface-2 p-3">
        <div>
          <p className="text-[11px] font-semibold text-muted">Actual</p>
          <p className="font-display text-2xl font-extrabold tabular-nums">{fmtR(base)}</p>
        </div>
        <div className="text-center text-xs font-bold text-muted">→</div>
        <div className="text-right">
          <p className="text-[11px] font-semibold text-muted">With the rule</p>
          <p className={cn("font-display text-3xl font-extrabold tabular-nums", alt >= base ? "text-good" : "text-bad")}>{fmtR(alt)}</p>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">
        {diff === 0 ? "Same result. Your losses didn't chain." : diff > 0 ? `That one rule would have been worth ${fmtR(diff)} across your history.` : `Stopping then would have cost ${fmtR(-diff)} — the streak broke anyway.`}
      </p>
    </Card>
  );
}

export function AutoTagsCard() {
  const data = useData();
  const rows = tradeNumberStats(ledger(data));
  const moved = stopMovedStats(ledger(data));
  const has = rows.length > 1 || moved.planned > 0;
  if (!has) return null;
  return (
    <Card i={6}>
      <CardTitle>Auto-tags</CardTitle>
      <p className="text-xs text-muted">Things the app notices without being asked</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {rows.slice(0, 4).map((r) => (
          <span key={r.n} className="rounded-2xl bg-surface-2 px-3 py-2 text-xs font-semibold">
            Trade #{r.n}: <span className={r.avgR >= 0 ? "text-good" : "text-bad"}>{fmtR(r.avgR)}</span> <span className="text-muted">· {r.count}</span>
          </span>
        ))}
      </div>
      {moved.planned > 0 && (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-sm">
          You moved your invalidation on <b>{moved.moved}</b> of <b>{moved.planned}</b> planned trades{moved.moved ? ` — they came to ${fmtR(moved.movedNetR)}.` : "."}
        </p>
      )}
    </Card>
  );
}

export function WeeklyLetterButton() {
  const actions = useActions();
  return (
    <button
      type="button"
      onClick={() => actions.open({ type: "letter" })}
      className="animate-rise flex w-full items-center justify-between gap-3 rounded-[26px] border border-line bg-gradient-to-r from-[#ffd76b]/10 via-[#ff5c93]/10 to-[#8b5cf6]/10 px-5 py-4 text-left"
    >
      <span>
        <span className="block font-display text-lg font-bold">Your Weekly Letter</span>
        <span className="text-xs text-muted">A page written to you, not a dashboard</span>
      </span>
      <span className="text-sm font-bold text-accent-strong">Read →</span>
    </button>
  );
}

export function BreakCauseCard() {
  const data = useData();
  const rows = breakCauseStats(ledger(data));
  const breaks = ledger(data).filter((t) => t.followedPlan === false).length;
  if (!breaks) return null;
  return (
    <Card i={6}>
      <CardTitle aside={<span className="text-xs text-muted">{rows.length ? `${rows.length} causes named` : "no cause named yet"}</span>}>
        Why the rules broke
      </CardTitle>
      {rows.length ? (
        <ul className="mt-2 space-y-2">
          {rows.slice(0, 5).map((r) => (
            <li key={r.cause} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2">
              <span className="text-sm font-semibold">{r.cause}</span>
              <span className="flex items-center gap-2 text-xs">
                <span className="text-muted">{r.count}×</span>
                <span className={cn("font-bold tabular-nums", r.netR < 0 ? "text-bad" : "text-good")}>{fmtR(r.netR)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">
          You have {breaks} rule break{breaks === 1 ? "" : "s"} on record. Name the trigger next time and this card ranks the causes — then you can design the real one out.
        </p>
      )}
      {rows.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          Fix the top cause first. It is the cheapest R in your journal.
        </p>
      )}
    </Card>
  );
}
