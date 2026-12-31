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
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: zone || undefined }).format(ts); }
  catch { return new Intl.DateTimeFormat("en-CA").format(ts); }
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
