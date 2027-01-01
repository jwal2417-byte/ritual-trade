import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, List, NotebookPen, Plus, Search, Upload, X } from "lucide-react";
import { useActions } from "../components/actions";
import { ActionDock } from "../components/ActionDock";
import { CalendarView } from "../components/Calendar";
import { ReplayCard } from "../components/ReplayCard";
import { SwipeRow } from "../components/TradeRow";
import { Button, Card, EmptyState, PageTitle, Segmented, TextLink, inputClass } from "../components/ui";
import { dayKey, fmtDay, fromKey } from "../lib/date";
import { loadDemo } from "../lib/demo";
import { fmtR, replayCandidate, round2 } from "../lib/protocol";
import { computeStats } from "../lib/stats";
import { ledger } from "../lib/insights";
import { setAccount, useData } from "../lib/store";
import type { Trade } from "../types";
import { cn } from "../utils/cn";

export type JournalFilter = "all" | "wins" | "losses" | "breaks" | "review";

const FILTERS: { id: JournalFilter; label: string; match: (t: Trade) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "wins", label: "Wins", match: (t) => t.r > 0 },
  { id: "losses", label: "Losses", match: (t) => t.r < 0 },
  { id: "breaks", label: "Rule breaks", match: (t) => t.followedPlan === false },
  { id: "review", label: "To review", match: (t) => t.followedPlan === null },
];

const PAGE = 40;

export function Journal({ filter, setFilter }: { filter: JournalFilter; setFilter: (f: JournalFilter) => void }) {
  const data = useData();
  const actions = useActions();
  const [view, setView] = useState<"feed" | "calendar">("feed");
  const [query, setQuery] = useState("");
  const [setup, setSetup] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  const all = [...ledger(data)].sort((a, b) => b.ts - a.ts);
  const canReplay = Boolean(replayCandidate(data));
  const q = query.trim().toLowerCase();
  // Setups you have actually traded, most used first — a review filter only works if it matches your real vocabulary.
  const setups = useMemo(() => {
    const counts = new Map<string, number>();
    all.forEach((t) => { if (t.setup) counts.set(t.setup, (counts.get(t.setup) ?? 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  }, [all]);
  const inRange = (t: Trade) => {
    if (from && dayKey(t.ts) < from) return false;
    if (to && dayKey(t.ts) > to) return false;
    return true;
  };
  const matches = all.filter(
    (t) =>
      FILTERS.find((f) => f.id === filter)!.match(t) &&
      (!setup || t.setup === setup) &&
      inRange(t) &&
      (!q || [t.pair, t.notes, t.mood, t.grade, t.side, t.setup, t.breakCause].some((v) => v?.toLowerCase().includes(q))),
  );
  const shown = matches.slice(0, limit);
  const month = computeStats(all.filter((t) => dayKey(t.ts).slice(0, 7) === dayKey().slice(0, 7)));

  const groups: [string, Trade[]][] = [];
  shown.forEach((t) => {
    const key = dayKey(t.ts);
    const last = groups[groups.length - 1];
    if (last?.[0] === key) last[1].push(t);
    else groups.push([key, [t]]);
  });

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((n) => n + PAGE), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length]);

  const log = () => actions.open({ type: "trade" });
  const clear = () => {
    setQuery("");
    setSetup("");
    setFrom("");
    setTo("");
    setFilter("all");
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10.5rem)] w-full max-w-3xl flex-col lg:min-h-0">
      <PageTitle
        title="Trade"
        accent="journal"
        sub={`${all.length} ${all.length === 1 ? "trade" : "trades"} recorded`}
        action={
          <div className="hidden gap-2 lg:flex">
            <Button variant="secondary" onClick={() => actions.open({ type: "import" })}>
              <Upload className="h-4 w-4" /> Import
            </Button>
            <Button variant="primary" onClick={log}>
              <Plus className="h-4 w-4" /> Log trade
            </Button>
          </div>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Ledger</span>
        <div className="flex rounded-full bg-surface-2 p-1">
          {(["live", "sim"] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAccount(a)}
              className={cn("rounded-full px-3 py-1 text-xs font-bold transition", (data.memory.account ?? "live") === a ? "btn-glow text-[#241100]" : "text-muted")}
            >
              {a === "live" ? "Live" : "Sim / paper"}
            </button>
          ))}
        </div>
      </div>

      {!all.length ? (
        <EmptyState icon={<NotebookPen className="h-7 w-7" />} title="Your ledger starts here" body="The first honest entry is the hardest. All it needs is the result in R.">
          <Button variant="primary" size="lg" onClick={log}>
            Log my first trade
          </Button>
          <Button variant="secondary" onClick={() => actions.open({ type: "import" })}>
            <Upload className="h-4 w-4" /> Import from a CSV
          </Button>
          <Button variant="secondary" onClick={loadDemo}>
            Explore with demo data
          </Button>
          <TextLink onClick={() => actions.open({ type: "rehearse" })}>Not trading yet? Rehearse a rule</TextLink>
        </EmptyState>
      ) : (
        <>
          <Segmented
            label="Journal view"
            value={view}
            onChange={setView}
            options={[
              {
                value: "feed",
                label: (
                  <span className="flex items-center justify-center gap-1.5">
                    <List className="h-4 w-4" /> Feed
                  </span>
                ),
              },
              {
                value: "calendar",
                label: (
                  <span className="flex items-center justify-center gap-1.5">
                    <CalendarDays className="h-4 w-4" /> Calendar
                  </span>
                ),
              },
            ]}
          />

          {view === "calendar" ? (
            <div className="mt-3">
              <CalendarView />
            </div>
          ) : (
            <>
              <div className="animate-rise mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: "This month", value: fmtR(month.netR), bg: month.netR >= 0 ? "from-[#0d9f6e] to-[#0ea5e9]" : "from-[#e8103f] to-[#ff7a45]" },
                  { label: "Win rate", value: month.winRate === null ? "–" : `${month.winRate}%`, bg: "from-[#ea6a0c] to-[#e8336f]", title: "Wins ÷ all trades this month" },
                  { label: "On plan", value: month.followedPct === null ? "–" : `${month.followedPct}%`, bg: "from-[#8b5cf6] to-[#4f46e5]" },
                ].map((k) => (
                  <div key={k.label} className={cn("rounded-[22px] bg-gradient-to-br px-3 py-2.5 text-white shadow-lg", k.bg)}>
                    <p className="text-[11px] font-semibold text-white/80" title={k.title}>{k.label}</p>
                    <p className="font-display text-2xl font-extrabold tabular-nums">{k.value}</p>
                  </div>
                ))}
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted" />
                <input type="search" aria-label="Search journal" placeholder="Search pair, note, mood…" value={query} onChange={(e) => setQuery(e.target.value)} className={cn(inputClass, "glass !rounded-full !pl-11")} />
              </div>
              <div role="tablist" aria-label="Filter" className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={cn("min-h-11 shrink-0 rounded-full px-4 text-sm font-bold transition active:scale-95", filter === f.id ? "btn-glow" : "glass text-muted")}
                  >
                    {f.label}
                    {f.id !== "all" && <span className="ml-1 tabular-nums opacity-70">{all.filter(f.match).length}</span>}
                  </button>
                ))}
              </div>

              {/* Setup and date range: a review you cannot slice is a review you cannot do. */}
              {(setups.length > 1 || from || to) && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {setups.length > 1 && (
                    <label className="relative">
                      <span className="sr-only">Filter by setup</span>
                      <select
                        value={setup}
                        onChange={(e) => setSetup(e.target.value)}
                        className={cn(inputClass, "glass !rounded-full !py-2 text-xs font-semibold", !setup && "text-muted")}
                      >
                        <option value="">All setups</option>
                        {setups.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="relative">
                    <span className="sr-only">From date</span>
                    <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={cn(inputClass, "glass !rounded-full !py-2 text-xs")} />
                  </label>
                  <span className="text-xs text-muted">to</span>
                  <label className="relative">
                    <span className="sr-only">To date</span>
                    <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={cn(inputClass, "glass !rounded-full !py-2 text-xs")} />
                  </label>
                  {(setup || from || to) && (
                    <button type="button" onClick={() => { setSetup(""); setFrom(""); setTo(""); }} className="min-h-9 rounded-full bg-surface-2 px-3 text-xs font-semibold text-muted">
                      Clear
                    </button>
                  )}
                </div>
              )}

              <div className="mt-2 space-y-3">
                {!matches.length && (
                  <>
                    <EmptyState
                      icon={<Search className="h-7 w-7" />}
                      title={filter === "review" && !q ? "Every trade is reviewed" : filter === "breaks" && !q ? "No rule breaks" : "Nothing matches"}
                      body={filter === "review" && !q ? "Honest ledger. Nothing left to confess." : filter === "breaks" && !q ? "Keep it that way." : `No trades match ${q ? `“${query}”` : "this filter"}. Your latest ones are below.`}
                    >
                      <Button variant="secondary" onClick={clear}>
                        <X className="h-4 w-4" /> Clear filters
                      </Button>
                    </EmptyState>
                    {(filter === "review" || filter === "breaks") && !q && canReplay ? (
                      <ReplayCard />
                    ) : (
                      <Card className="!py-1">
                        <ul className="divide-y divide-line">
                          {all.slice(0, 3).map((t) => (
                            <li key={t.id}>
                              <SwipeRow trade={t} />
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                  </>
                )}

                {groups.map(([key, trades], g) => {
                  const net = round2(trades.reduce((s, t) => s + t.r, 0));
                  return (
                    <Card key={key} i={Math.min(g, 6)} className="!pb-1 !pt-3">
                      <div className="flex items-baseline justify-between">
                        <h2 className="font-display font-bold">{fmtDay(key)}</h2>
                        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums", net > 0 ? "bg-good/15 text-good" : net < 0 ? "bg-bad-soft text-bad" : "bg-surface-2 text-muted")}>{fmtR(net)}</span>
                      </div>
                      <ul className="divide-y divide-line">
                        {trades.map((t) => (
                          <li key={t.id}>
                            <SwipeRow trade={t} />
                          </li>
                        ))}
                      </ul>
                    </Card>
                  );
                })}

                {matches.length > shown.length && <div ref={sentinel} className="h-8" />}

                {matches.length > 0 && matches.length <= shown.length && (
                  <>
                    <p className="pt-2 text-center text-xs text-muted">
                      {filter === "all" && !q ? `That's every trade since ${fromKey(dayKey(all[all.length - 1].ts)).toLocaleDateString([], { day: "numeric", month: "long" })}. ` : "End of matches. "}
                      {canReplay ? "Now learn from one." : "Replay unlocks tomorrow, once today's trades have cooled."}
                    </p>
                    <ReplayCard />
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}

      {all.length > 0 && (
        <ActionDock>
          <Button variant="primary" size="xl" className="w-full" onClick={log}>
            <Plus className="h-6 w-6" strokeWidth={3} /> Log trade
          </Button>
        </ActionDock>
      )}
    </div>
  );
}
