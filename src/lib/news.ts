import { dayKey } from "./date";

export type Impact = "high" | "medium" | "low";

export interface NewsEvent {
  id: string;
  title: string;
  countries: string[];
  impact: Impact;
  actual: string | null;
  estimate: string | null;
  previous: string | null;
  unit?: string;
  date: string;
  symbols?: string[];
  sources?: { name: string; url: string }[];
  start?: number;
}
export interface NewsSnapshot {
  date: string;
  events: NewsEvent[];
  kind: "sample" | "imported" | "synced";
  fetchedAt: number;
  updatedAt?: number;
  sources: { id: string; name: string; url: string }[];
}

const SAFE_URL = /^https:\/\//i;
export const safeHttps = (x: unknown): string | null => typeof x === "string" && SAFE_URL.test(x) && !/\s/.test(x) && x.length <= 2000 ? x : null;

/** Accepts the public ForexFactory weekly JSON shape, a compact event list, or Studio's snapshot format. */
export function normalizeNews(raw: unknown): NewsEvent[] {
  const obj = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const events = Array.isArray(raw) ? raw : [obj.events, obj.thisWeek].find(Array.isArray) ?? [];
  return events.map((e: Record<string, unknown>, i: number): NewsEvent | null => {
    if (!e || typeof e !== "object") return null;
    const date = typeof e.date === "string" ? Date.parse(e.date) : NaN;
    if (!Number.isFinite(date) || typeof e.title !== "string" || !e.title.trim()) return null;
    const impactText = String(e.impact ?? "").toLowerCase();
    const impact: Impact = /high|red/.test(impactText) ? "high" : /medium|orange/.test(impactText) ? "medium" : /low|yellow|gray|unknown/.test(impactText) ? "low" : /medium/.test(impactText) ? "medium" : "low";
    const val = (x: unknown) => x === null || x === undefined || x === "" ? null : String(x).slice(0, 48);
    const sources = Array.isArray(e.sources) ? e.sources.flatMap(s => {
      const link = safeHttps(s?.url);
      return link && typeof s?.name === "string" ? [{ name: s.name.slice(0, 90), url: link }] : [];
    }) : [];
    const urls = Array.isArray(e.urls) ? e.urls : [];
    // Only keep links that actually point at the supplied article URL. Never follow a JavaScript/data URL.
    urls.forEach((u, k) => { if (safeHttps(u)) sources.push({ name: `Source ${k + 1}`, url: u }); });
    return {
      id: typeof e.id === "string" ? e.id : `calendar-${i}-${date}`, title: e.title.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 220),
      countries: (Array.isArray(e.countries) ? e.countries : Array.isArray(e.country) ? e.country : []).filter((x): x is string => typeof x === "string").slice(0, 6),
      impact, actual: val(e.actual), estimate: val(e.estimate), previous: val(e.previous), unit: val(e.unit) ?? "", date: new Date(date).toISOString(),
      symbols: (Array.isArray(e.symbols) ? e.symbols : []).filter((x): x is string => typeof x === "string").map(s => s.toUpperCase().slice(0, 18)).slice(0, 12),
      sources: sources.filter((s, j) => sources.findIndex(t => t.url === s.url) === j).slice(0, 4),
    };
  }).filter((e): e is NewsEvent => e !== null).slice(0, 500);
}

export function newsDay(ts: number, zone: string) {
  // "en-CA" formats as YYYY-MM-DD. Some engines fall back to a locale-specific
  // pattern, so the parts are read explicitly — the day key must be stable.
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ts);
    const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "0";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

export function fetchNews(url: string, signal?: AbortSignal): Promise<unknown> {
  // Let the browser enforce CORS. Never put API keys in this URL or ship them in the app bundle.
  const clean = safeHttps(url);
  if (!clean) throw new Error("Use a public https:// calendar feed. Private addresses aren't supported.");
  return fetch(clean, { signal, headers: { Accept: "application/json" } }).then(r => {
    if (!r.ok) throw new Error(`Calendar returned ${r.status}. Check the link, CORS access, or rate limit.`);
    return r.text().then(text => {
      try { return JSON.parse(text); } catch { throw new Error("The calendar link didn't return JSON. The previous snapshot is still saved."); }
    });
  });
}

export function isLiveSample(n: NewsSnapshot | null): boolean { return n?.kind === "sample"; }

/* ───────────── Practice calendar ───────────── */

export const SAMPLE_FEED = "./news/fixture.json";
const SAMPLE_CACHE = "rstudio:sample:v1";

/** Local time on a day key, e.g. at("2027-01-05", 15, 30). */
const at = (key: string, h: number, m: number) => {
  const [y, mo, d] = key.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime();
};

/**
 * Practice events always land on today / tomorrow / the next day, so the
 * sample calendar never goes stale. The original fixture times are kept as
 * the time-of-day; the date is rolled forward at load.
 */
export function practiceEvents(base: NewsEvent[], today: string, zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local"): NewsEvent[] {
  const add = (key: string, n: number) => {
    const d = new Date(key + "T12:00:00");
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // The window rolls forward: yesterday, today, tomorrow and the day after.
  const days = [-1, 0, 1, 2];
  const now = new Date();
  const hh = now.getHours();
  // The lead high-impact print lands today at a realistic release time.
  const todayHigh = hh < 14 ? at(today, 15, 30) : hh < 20 ? at(today, 20, 30) : at(today, 23, 30);
  const out: NewsEvent[] = [];
  // Two events a day across yesterday → the day after tomorrow. The lead high-impact
  // print always lands today; the rest keep the fixture's own clock times.
  const slots = [-1, 0, 0, 1, 1, 2, 2, 2];
  base.forEach((e, i) => {
    const src = new Date(e.date);
    const key = add(today, slots[i % slots.length]);
    // Keep the fixture's own clock time, but never earlier than 07:00 local — a print
    // that lands before the day starts would vanish into the previous day's bucket.
    const hh = Math.max(7, src.getHours());
    const ts = i === 0 ? todayHigh : at(key, hh, src.getMinutes());
    // Guard the bucket: the calendar counts a print by the day it lands on in the
    // viewer's own zone, so pull it back inside the day if the shift moved it out.
    const fixed = newsDay(ts, zone) === key ? ts : at(key, 9, 30);
    out.push({ ...e, date: new Date(fixed).toISOString(), actual: null });
  });
  // Guarantee a populated day: if the fixture is short, top up with a clearly labelled practice print.
  const perDay = (key: string) => out.filter((e) => newsDay(Date.parse(e.date), zone) === key).length;
  const hasHigh = (key: string) => out.some((e) => e.impact === "high" && newsDay(Date.parse(e.date), zone) === key);
  const filler: { title: string; impact: Impact; hour: number; minute: number }[] = [
    { title: "Fed speakers · SAMPLE", impact: "medium", hour: 18, minute: 0 },
    { title: "ECB speakers · SAMPLE", impact: "low", hour: 14, minute: 30 },
    { title: "BoE minutes · SAMPLE", impact: "medium", hour: 11, minute: 30 },
    { title: "US trade balance · SAMPLE", impact: "low", hour: 13, minute: 0 },
    { title: "Retail sales · SAMPLE", impact: "high", hour: 12, minute: 30 },
    { title: "Oil inventories · SAMPLE", impact: "medium", hour: 16, minute: 30 },
  ];
  let f = 0;
  for (const d of days) {
    const key = add(today, d);
    let guard = 0;
    // Every day in the window gets at least two prints and at least one high-impact print,
    // so no date picker lands on an empty day and the "High impact" view always has something to show.
    while ((perDay(key) < 2 || !hasHigh(key)) && f < filler.length && guard < filler.length) {
      const fill = filler[f++];
      const ts = at(key, fill.hour, fill.minute);
      out.push({
        id: `ritual-practice-${key}-${f}`,
        title: fill.title,
        countries: ["US"],
        impact: fill.impact,
        actual: null,
        estimate: null,
        previous: null,
        unit: "",
        date: new Date(ts).toISOString(),
        symbols: ["EURUSD", "US500"],
        sources: [],
      });
      guard += 1;
    }
  }
  return out.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export function isPracticeDay(events: NewsEvent[], date: string, zone: string): boolean {
  return events.some((e) => e.date && newsDay(Date.parse(e.date), zone) === date);
}

/** Reads the bundled practice calendar, rolled to today. Cached briefly in storage for offline use. */
export async function loadPractice(signal?: AbortSignal, zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local"): Promise<NewsEvent[]> {
  const today = dayKey();
  try {
    const r = await fetch(SAMPLE_FEED, { signal, cache: "no-cache" });
    if (!r.ok) throw new Error("sample unavailable");
    const data = (await r.json()) as { events?: unknown };
    const base = normalizeNews(data.events);
    const events = practiceEvents(base, today, zone);
    try { localStorage.setItem(SAMPLE_CACHE, JSON.stringify({ day: today, events })); } catch { /* full storage is fine here */ }
    return events;
  } catch {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    try {
      const c = JSON.parse(localStorage.getItem(SAMPLE_CACHE) ?? "null") as { day: string; events: NewsEvent[] } | null;
      if (c && c.day === today && Array.isArray(c.events)) return c.events;
    } catch { /* ignore */ }
    return practiceEvents([], today, zone);
  }
}
