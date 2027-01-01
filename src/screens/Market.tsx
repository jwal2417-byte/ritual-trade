import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Cloud, CloudOff, ExternalLink, Plus, RefreshCw, Search, Settings2, X } from "lucide-react";
import { dayKey, fmtTime } from "../lib/date";
import { canonical, chartHref, configuredChart, configuredHost, normalizeSymbol, relatedSymbols } from "../lib/charts";
import { fetchNews, loadPractice, newsDay, normalizeNews, type Impact, type NewsEvent, type NewsSnapshot } from "../lib/news";

import { getStudio, patchStudio, useStudio } from "../lib/studio";
import { Button, Card, Field, Sheet, inputClass } from "../components/ui";
import { cn } from "../utils/cn";
import { useActions, useOnline } from "../components/actions";
import { MiniOrb } from "../components/MiniOrb";

const EMPTY_NEWS = (): NewsSnapshot => ({ date: dayKey(), events: [], kind: "sample", fetchedAt: 0, sources: [] });
const cacheKeyFor = (date: string, feedUrl: string) => `rstudio:news:v1:${date}:${feedUrl}`;
const readSnapshot = (date: string, feedUrl: string): NewsSnapshot | null => {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKeyFor(date, feedUrl)) ?? "null") as NewsSnapshot | null;
    if (c && c.kind && Array.isArray(c.events) && Number.isFinite(c.fetchedAt)) return { ...c, date: c.date || date };
  } catch { /* an unreadable cache should never replace the feed */ }
  return null;
};
const writeSnapshot = (snap: NewsSnapshot, feedUrl: string): boolean => {
  try { localStorage.setItem(cacheKeyFor(snap.date, feedUrl), JSON.stringify(snap)); return true; } catch { return false; }
};

/**
 * Every fetch outcome is an explicit snapshot. A failed fetch can never be mistaken for live data.
 * Practice events are rolled to today, so the sample calendar is never empty.
 */
async function pullSnapshot(urls: string[], date: string, timeZone: string, online: boolean, signal?: AbortSignal): Promise<{ snap: NewsSnapshot; note: string }> {
  const firstUrl = urls[0] ?? "";
  const fromPractice = async (note: string): Promise<{ snap: NewsSnapshot; note: string }> => {
    const all = await loadPractice(signal);
    const events = all.filter(e => newsDay(Date.parse(e.date), timeZone) === date);
    return { snap: { ...EMPTY_NEWS(), date, events, kind: "sample", fetchedAt: Date.now() }, note };
  };
  if (!online) {
    const cached = readSnapshot(date, firstUrl);
    if (cached) return { snap: cached, note: "Offline — showing the last saved calendar for this date." };
    try { return await fromPractice("Offline — practice events only. Saved calendars need a connection once to download."); }
    catch {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      return { snap: { ...EMPTY_NEWS(), date, fetchedAt: Date.now() }, note: "Offline — no calendar is saved for this date yet. Open News once while online." };
    }
  }
  let note = "";
  let data: unknown;
  let source: NewsSnapshot["sources"] = [];
  let cached = readSnapshot(date, firstUrl);
  for (const url of urls) {
    try { data = await fetchNews(url, signal); source = [{ id: "calendar", name: configuredHost(url), url }]; break; }
    catch (reason) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      if (!note) note = reason instanceof Error ? reason.message : "Calendar source unavailable.";
      cached = readSnapshot(date, url);
    }
  }
  if (data === undefined) {
    if (cached) return { snap: cached, note: note || "Source unreachable — showing the last saved calendar." };
    return fromPractice(urls.length ? `${note} Showing practice events instead.` : "No calendar link saved — showing clearly labelled practice events.");
  }
  const raw = data as Partial<NewsSnapshot> | null;
  const events = normalizeNews(raw);
  if (raw && typeof raw.date === "string" && raw.date === date && (raw.kind === "imported" || raw.kind === "sample" || raw.kind === "synced") && Number.isFinite(raw.fetchedAt)) {
    const snap: NewsSnapshot = { ...(raw as NewsSnapshot), date, events, sources: raw.sources ?? source };
    return { snap, note };
  }
  const current = events.filter(e => newsDay(Date.parse(e.date), timeZone) === date);
  const firstDay = events.length ? newsDay(Date.parse(events[0].date), timeZone) : date;
  const snap: NewsSnapshot = { date: firstDay, events, kind: urls.length && events.length ? "synced" : "sample", fetchedAt: Date.now(), sources: source };
  return { snap, note: current.length || !events.length ? note : `${events.length} events loaded. Showing ${firstDay} — pick another day above.` };
}

export function MarketPulse({ onGate }: { onGate: () => void }) {
  const d = useStudio();
  const actions = useActions();
  const online = useOnline();
  const [news, setNews] = useState<NewsSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [impact, setImpact] = useState<Impact | "all">("all");
  const [date, setDate] = useState(dayKey());
  const [query, setQuery] = useState("");
  const [watched, setWatched] = useState(false);
  const [view, setView] = useState<"all" | "high" | "trending" | "brief">("all");
  const [expand, setExpand] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sourceDraft, setSourceDraft] = useState(d.studio.newsUrl);
  const [modeDraft, setModeDraft] = useState(d.studio.newsModeUrl);
  const [symbolDraft, setSymbolDraft] = useState(d.studio.symbols[0] ?? "EURUSD");
  const [urlDraft, setUrlDraft] = useState(() => configuredChart(d.studio, d.studio.symbols[0] ?? "EURUSD") ?? "");
  const timeZone = d.studio.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time";
  const liveKey = `${d.studio.newsUrl}|${d.studio.newsModeUrl}`;
  const liveUrls = useMemo(() => liveKey.split("|").filter(Boolean), [liveKey]);
  const request = useRef(0);
  const lastToday = useRef(dayKey());

  const load = useCallback(async (signal?: AbortSignal) => {
    const id = ++request.current;
    setBusy(true);
    try {
      const { snap, note } = await pullSnapshot(liveUrls, date, timeZone, online, signal);
      if (signal?.aborted || id !== request.current) return;
      setNews(snap);
      setError(note);
      // Cache whatever we can show (live or practice) so Today's headline and offline runs agree with this screen.
      if ((snap.kind === "synced" || snap.kind === "imported") && snap.events.length && !writeSnapshot(snap, liveUrls[0] ?? "")) setError("Calendar shown, but this browser's storage is full. Use Save brief for a file copy.");
    } catch (reason) {
      if (signal?.aborted || id !== request.current) return;
      const cached = readSnapshot(date, liveUrls[0] ?? "");
      setNews(cached);
      setError(cached ? "Source unreachable — showing the last saved calendar." : reason instanceof Error && reason.message.includes("calendar") ? reason.message : "No calendar could be loaded. Open News once while online.");
    } finally { if (!signal?.aborted && id === request.current) setBusy(false); }
  }, [date, liveUrls, online, timeZone]);

  useEffect(() => { const ac = new AbortController(); void load(ac.signal); return () => ac.abort(); }, [load]);
  // When the day rolls over while the tab is open, follow it (unless the user picked another day).
  useEffect(() => {
    const t = setInterval(() => { const k = dayKey(); if (k !== lastToday.current) { lastToday.current = k; setDate(k); } }, 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const resume = () => void load();
    const sync = (e: StorageEvent) => { if (e.key === cacheKeyFor(date, liveUrls[0] ?? "") && e.newValue) void load(); };
    window.addEventListener("online", resume); window.addEventListener("storage", sync);
    return () => { window.removeEventListener("online", resume); window.removeEventListener("storage", sync); };
  }, [date, liveUrls, load]);

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5 * 60_000);
    return () => clearInterval(t);
  }, [load]);

  const events = useMemo(() => (news?.events ?? []).filter(e => newsDay(Date.parse(e.date), timeZone) === date), [date, news, timeZone]);
  const instruments = (e: NewsEvent) => [...new Set([...(e.symbols ?? []), ...relatedSymbols(e.countries)])];
  const matched = (e: NewsEvent) => { const all = instruments(e); return d.studio.symbols.length === 0 ? all : all.filter(s => d.studio.symbols.some(w => canonical(w) === canonical(s))); };
  const filtered = events.filter(e => (impact === "all" || e.impact === impact) && (!watched || matched(e).length > 0) && (!query.trim() || (e.title + e.countries.join(" ") + instruments(e).join(" ")).toLowerCase().includes(query.toLowerCase())));
  const counts = { high: events.filter(e => e.impact === "high").length, medium: events.filter(e => e.impact === "medium").length, low: events.filter(e => e.impact === "low").length };
  const shown = view === "high"
    ? filtered.filter(e => e.impact === "high")
    : view === "trending"
      ? [...filtered].sort((a, b) => (b.actual ? 1 : 0) - (a.actual ? 1 : 0) || Math.abs(Date.parse(b.date) - Date.now()) - Math.abs(Date.parse(a.date) - Date.now()))
      : view === "brief"
        ? filtered.filter(e => e.impact !== "low")
        : filtered;
  const briefLine = view === "brief"
    ? (counts.high ? `${counts.high} high-impact event${counts.high > 1 ? "s" : ""} today — stand aside around them.` : counts.medium ? "Medium-impact news only — trades allowed, expect a wobble." : "News is clear — no scheduled events for today.")
    : null;
  const upcoming = events.filter(e => !e.actual && Date.parse(e.date) >= Date.now());
  const live = liveUrls.length > 0 && news?.kind === "synced";
  const known = news?.kind === "imported" ? "Custom calendar" : live ? "Live calendar" : news?.kind === "sample" ? "Practice data — not live" : "Preparing calendar";
  const now = new Date();
  const times = [0, 1, 2].map(k => { const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, 12); return dayKey(day); });
  const dayLabel = (key: string) => key === dayKey() ? "Today" : new Intl.DateTimeFormat([], { weekday: "short", day: "numeric", month: "short" }).format(new Date(key + "T12:00:00"));
  const configure = () => {
    const a = sourceDraft.trim(); const b = modeDraft.trim();
    if ((a && !/^https:\/\//.test(a)) || (b && !/^https:\/\//.test(b))) { setError("Use https:// calendar addresses or leave blank for sample data."); return; }
    patchStudio(s=>({ ...s, newsUrl: a, newsModeUrl: b }));
    setSettingsOpen(false);
  };
  const downloadBrief = () => {
    const rows=shown.map(e=>`${fmtTime(Date.parse(e.date))} — ${e.title} [${e.impact}] · actual ${e.actual ?? "–"} / estimate ${e.estimate ?? "–"} / prior ${e.previous ?? "–"}\n${e.sources?.[0]?.url ?? ""}`);
    const text=`Ritual Studio · ${date} · ${known}\n${error ? "Feed status: " + error : ""}\nTimes in ${timeZone}. Impact is classified by the source.\n\n${rows.join("\n\n")}`;
    const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"})); const a=document.createElement("a"); a.href=url; a.download=`ritual-news-${date}.txt`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const addSymbol = () => {
    const s = normalizeSymbol(symbolDraft); if (!s) return;
    const entered = /^https:\/\//.test(urlDraft.trim()) ? urlDraft.trim() : "";
    if (urlDraft.trim() && !entered) { setError("Chart links must begin with https://."); return; }
    patchStudio(v=>({ ...v, symbols: [...new Set([...v.symbols, s])].slice(0, 20), charts: { ...v.charts, ...(entered && !configuredChart(v, s) ? { [s]: entered } : {}) } }));
    const next=nextSymbol(getStudio().studio.symbols, s); setSymbolDraft(next); setUrlDraft(configuredChart(getStudio().studio, next) ?? ""); setError("");
  };
  const changeSymbol = () => setUrlDraft(configuredChart(getStudio().studio, symbolDraft) ?? "");
  const inspectChart = () => {
    if (!online) { actions.toast("A chart link needs an internet connection."); return; }
    // Optional discipline guard: on a live high-impact print, run The Gate before the first chart opens.
    const liveHigh = live && events.some(e => e.impact === "high");
    if (d.studio.highOnlyGate && liveHigh) {
      actions.toast("High-impact print live — The Gate first.");
      onGate();
      return;
    }
    window.open(chartHref(symbolDraft, getStudio().studio), "_blank", "noopener,noreferrer");
  };

  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold text-muted">MARKET</p><h1 className="font-display text-4xl font-bold tracking-tight lg:text-5xl">Know what’s moving.</h1><p className="mt-1.5 text-sm text-muted">Choose a catalyst. Open a chart. Keep the decision yours.</p></div>
      <Button variant="secondary" size="sm" onClick={() => setSettingsOpen(true)}><Settings2 className="h-4 w-4" />Sources &amp; charts</Button>
    </header>
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted" aria-live="polite">
      <span className={cn("inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1", !live && "bg-surface-2")}>{online ? <Cloud className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />} {online ? "Online" : "Offline"} · {known}</span>
      {news?.updatedAt && <span>Snapshot · {fmtTime(news.updatedAt)}</span>}
      {news?.fetchedAt && <span>Checked {fmtTime(news.fetchedAt)}</span>}
      <span className="ml-auto normal-case">{timeZone}</span>
    </div>
    {error && <div role="status" className="rounded-2xl border border-line px-4 py-2 text-sm"><b>Still usable.</b> {error}{!online && <span> News only syncs online.</span>}</div>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Event impact">
      {([["all", "All events", events.length], ["high", "High impact", counts.high], ["medium", "Medium impact", counts.medium], ["low", "Low impact", counts.low]] as const).map(([k, label, count]) => <button key={k} type="button" aria-pressed={impact === k} onClick={() => setImpact(k)} className={cn("rounded-2xl border px-4 py-3 text-left transition", impact === k ? "border-accent bg-surface-2" : "border-line hover:bg-surface-2")}><span className="text-xs text-muted">{label}</span><span className="mt-1 block font-display text-3xl font-bold tabular-nums">{count}</span></button>)}
    </div>
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Market views">
      {([["all", "All", events.length], ["high", "High impact", counts.high], ["trending", "Trending", 0], ["brief", "Morning brief", 0]] as const).map(([k, label, n]) => (
        <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
          className={cn("inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition",
            view === k ? "border-transparent btn-glow text-white" : "border-line text-muted hover:text-ink")}>
          {k === "high" ? <MiniOrb size={16} done={n > 0} /> : <MiniOrb size={14} calm />}
          {label}{k !== "trending" && k !== "brief" && n > 0 ? ` · ${n}` : ""}
        </button>
      ))}
    </div>
    <Card className="!rounded-2xl">
      <div className="flex flex-wrap items-center gap-2">
        {times.map(k => <button key={k} type="button" aria-pressed={date === k} onClick={() => setDate(k)} className={cn("min-h-10 rounded-full px-3 text-sm", date === k ? "btn-glow font-semibold" : "text-muted hover:bg-surface-2")}>{dayLabel(k)}</button>)}
        <Button size="sm" variant="ghost" onClick={() => void load()} disabled={busy} aria-label="Refresh news"><RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} /></Button>
        <label className="flex min-h-10 items-center gap-1.5 text-xs"><input type="checkbox" checked={watched} onChange={e => setWatched(e.target.checked)} /> Match my watchlist</label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="relative min-w-44 flex-1"><span className="sr-only">Search events</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input className={cn(inputClass, "pl-9")} type="search" placeholder="Search events or currencies" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="min-w-36"><span className="sr-only">Calendar date</span><input className={inputClass} type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></label>
      </div>
    </Card>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <section aria-label="Market calendar">
        {briefLine && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-line bg-surface-2/60 px-4 py-3 text-sm">
            <MiniOrb size={18} done={counts.high > 0} calm={!counts.high} />
            <p><b>Morning brief ·</b> {briefLine}</p>
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <h2 className="font-display text-xl font-semibold">{shown.length} {shown.length === 1 ? "event" : "events"} <span className="text-sm font-normal text-muted">{date}</span></h2>
          <button type="button" onClick={downloadBrief} className="rounded-full bg-surface-2 px-3 py-2 text-xs font-semibold">Save brief</button>
        </div>
        {busy && !news ? (
          <div className="space-y-2" aria-hidden>{[0, 1, 2].map(i => <div key={i} className="h-20 animate-pulse rounded-2xl bg-surface-2" />)}</div>
        ) : shown.length === 0 ? (
          <Card className="!rounded-2xl">
            <p className="font-semibold">Nothing to show here.</p>
            <p className="mt-1 text-sm text-muted">Clear a filter or change the date.{!liveUrls.length && " Practice events are clearly labelled and not live. Add a public calendar in Sources & charts for current events."}{watched && d.studio.symbols.length === 0 && " Add a symbol under Chart access first, or switch off Match my watchlist."}</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {shown.map(e => <EventCard key={e.id} e={e} open={expand === e.id} onToggle={() => setExpand(expand === e.id ? null : e.id)} matched={matched(e)} online={online} onOpen={(sym) => { setSymbolDraft(sym); setUrlDraft(configuredChart(getStudio().studio, sym) ?? ""); window.open(chartHref(sym, getStudio().studio), "_blank", "noopener,noreferrer"); }} />)}
          </div>
        )}
      </section>
      <aside className="space-y-3 lg:sticky lg:top-8">
        <Card className="!rounded-2xl">
          <h2 className="font-display text-xl font-semibold">Chart access</h2>
          <p className="mt-1 text-xs text-muted">Add symbols once. They stay on this device.</p>
          <Field label="Instrument or company"><input className={cn(inputClass, "mt-2")} value={symbolDraft} onChange={e => setSymbolDraft(e.target.value)} onBlur={changeSymbol} placeholder="EURUSD or AAPL" list="market-symbols" /></Field>
          <datalist id="market-symbols">{["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "US500", "US30", "NAS100", "BTCUSD", ...Object.keys(d.studio.charts), ...d.studio.symbols].filter((s, i, all) => all.indexOf(s) === i).map(s => <option key={s} value={s} />)}</datalist>
          <Field label="Chart URL — optional" hint="A https link from your chart provider. Leave blank to use a TradingView chart."><input className={cn(inputClass, "mt-2")} type="url" placeholder="Paste a chart link" value={urlDraft} onChange={e => setUrlDraft(e.target.value)} /></Field>
          <div className="mt-2"><Button size="sm" variant="outline" onClick={addSymbol}><Plus className="h-4 w-4" /> Save property</Button></div>
          <Button className="mt-2 w-full" variant="primary" onClick={inspectChart} disabled={!online}>Open {normalizeSymbol(symbolDraft) || "chart"} <ExternalLink className="h-4 w-4" /></Button>
          {d.studio.symbols.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{d.studio.symbols.map(s => <span key={s} className="inline-flex items-center gap-1 rounded-full bg-surface-2 pl-3 pr-1 text-sm"><button type="button" className="min-h-9 font-semibold" onClick={() => { setSymbolDraft(s); setUrlDraft(configuredChart(d.studio, s) ?? ""); }}>{s}</button><button type="button" aria-label={`Remove ${s}`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-surface" onClick={() => patchStudio(v => ({ ...v, symbols: v.symbols.filter(x => x !== s) }))}><X className="h-3.5 w-3.5" /></button></span>)}</div>}
          {!online && <p className="mt-2 text-xs text-muted">Opening an external chart requires a connection.</p>}
        </Card>
        <Card className="!rounded-2xl">
          <h2 className="font-display text-lg font-semibold">Before you react</h2>
          <p className="mt-1 text-sm text-muted">{upcoming.length ? `Next scheduled: ${upcoming[0].title}, ${fmtTime(Date.parse(upcoming[0].date))}.` : "No upcoming events are shown for this day."}</p>
          <p className="mt-2 text-xs text-muted">Impact is the calendar's label, not a forecast of price. Offline shows the last saved snapshot.</p>
          <Button className="mt-3" variant="secondary" size="sm" onClick={onGate}>Check the setup <ChevronRight className="h-4 w-4" /></Button>
        </Card>
      </aside>
    </div>
    {settingsOpen && <Sheet title="Sources & chart properties" onClose={() => setSettingsOpen(false)} footer={<Button variant="primary" className="w-full" onClick={configure}>Save sources</Button>}>
      <p className="text-sm text-muted">No account or Open Market credentials. Only public calendar URLs are supported here. A broker-only feed may require your own proxy; the app has no proxy or private feed built in.</p>
      <div className="mt-4 space-y-4"><Field label="Public calendar URL — optional" hint="JSON endpoint with a public CORS policy. Leave blank for clearly labelled practice events."><input type="url" className={inputClass} value={sourceDraft} onChange={e => setSourceDraft(e.target.value)} placeholder="https://your-calendar.example/events.json" /></Field><Field label="Optional weekend / mode feed" hint="Used if the first returns no events. Same-day date snapshots are editable offline in Settings."><input type="url" className={inputClass} value={modeDraft} onChange={e => setModeDraft(e.target.value)} /></Field></div>
      <p className="mt-4 text-xs text-muted">Your connection must permit cross-origin reads. Direct Open Market chart-page links, when you have them, can be saved per symbol in Chart access. Without a match, Ritual opens a clearly identified external chart; it does not launch the app or change orders.</p>
      <div className="mt-4 flex items-center gap-3"><input type="checkbox" id="news-gate" checked={d.studio.highOnlyGate} onChange={e => patchStudio(s => ({ ...s, highOnlyGate: e.target.checked }))} /><label htmlFor="news-gate" className="text-sm">On a live high-impact event, open The Gate before the first chart</label></div>
    </Sheet>}
  </div>;
}

const IMPACT_STYLE: Record<Impact, string> = {
  high: "border-bad/40 bg-bad/10 text-bad",
  medium: "border-[#f59e0b]/50 bg-[#f59e0b]/10 text-[#b45309] dark:text-[#fbbf24]",
  low: "border-line bg-surface-2 text-muted",
};

function EventCard({ e, open, onToggle, matched, online, onOpen }: { e: NewsEvent; open: boolean; onToggle: () => void; matched: string[]; online: boolean; onOpen: (sym: string) => void }) {
  return (
    <article className="rounded-2xl border border-line bg-surface/70 p-4 transition hover:bg-surface">
      <div className="flex items-start gap-3">
        <time dateTime={e.date} className="w-12 shrink-0 font-display text-lg font-semibold tabular-nums">{fmtTime(Date.parse(e.date))}</time>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start gap-2">
            <h3 className="min-w-40 flex-1 text-base font-semibold leading-snug"><button type="button" aria-expanded={open} onClick={onToggle} className="text-left">{e.title}<ChevronRight className={cn("ml-1 inline h-4 w-4 text-muted transition-transform", open && "rotate-90")} /></button></h3>
            <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize", IMPACT_STYLE[e.impact])}>{e.impact}</span>
          </div>
          <p className="mt-1 text-xs text-muted">{e.countries.join(" · ") || "Market"}</p>
          {matched.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1.5">{matched.slice(0, 8).map(s => <button key={s} type="button" disabled={!online} title={online ? `Open ${s} chart` : "Charts need a connection"} onClick={() => onOpen(s)} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface-2 px-2.5 text-xs font-semibold hover:bg-surface disabled:opacity-50">{s}<ExternalLink className="h-3 w-3" /></button>)}</div>}
        </div>
      </div>
      {open && <div className="mt-3 border-t border-line pt-3">
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs"><div><dt className="inline text-muted">Actual </dt><dd className="inline font-semibold">{e.actual ?? "—"}</dd></div><div><dt className="inline text-muted">Estimate </dt><dd className="inline font-semibold">{e.estimate ?? "—"}</dd></div><div><dt className="inline text-muted">Previous </dt><dd className="inline">{e.previous ?? "—"}</dd></div>{e.unit && <div><dt className="inline text-muted">Unit </dt><dd className="inline">{e.unit}</dd></div>}</dl>
        {e.sources?.length ? <div className="mt-2 flex flex-wrap gap-3 text-xs">{e.sources.map((src, i) => <a key={i} href={src.url} rel="noreferrer noopener" target="_blank" className="text-muted underline decoration-line underline-offset-2 hover:text-ink">{src.name} ↗</a>)}</div> : <p className="mt-2 text-xs text-muted">No article link was supplied by the calendar source.</p>}
      </div>}
    </article>
  );
}

function nextSymbol(taken: string[], current: string) {
  const presets = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "US500", "AAPL"];
  return presets.find(s => s !== current && !taken.includes(s)) ?? "";
}
