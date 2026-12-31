import { dayKey, fmtTime } from "./date";
import { fetchNews, normalizeNews, newsDay, type Impact, type NewsEvent, type NewsSnapshot } from "./news";
import { getStudio } from "./studio";

export type Headline = {
  level: "clear" | "low" | "medium" | "high";
  title: string;
  detail: string;
  events: NewsEvent[];
  next?: NewsEvent;
};

const RANK: Record<Impact, number> = { low: 1, medium: 2, high: 3 };

const readCached = (date: string, feedUrl: string): NewsSnapshot | null => {
  try {
    const c = JSON.parse(localStorage.getItem(`rstudio:news:v1:${date}:${feedUrl}`) ?? "null") as NewsSnapshot | null;
    if (c && Array.isArray(c.events) && Number.isFinite(c.fetchedAt)) return c;
  } catch { /* ignore */ }
  return null;
};

function messageFor(events: NewsEvent[], now: number): Headline {
  const upcoming = events.filter((e) => !e.actual && e.date && Date.parse(e.date) >= now).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const next = upcoming[0];
  const worst = events.reduce<Impact | null>((m, e) => (m === null || RANK[e.impact] > RANK[m] ? e.impact : m), null);
  if (!events.length) {
    return { level: "clear", title: "News is clear", detail: "No scheduled events for today. No news heading your way — proceed with your setup.", events };
  }
  if (worst === "high") {
    const top = events.filter((e) => e.impact === "high");
    const soon = top.find((e) => e.date && Math.abs(Date.parse(e.date) - now) <= 90 * 60_000);
    return {
      level: "high",
      title: "High impact news ahead",
      detail: soon
        ? `${soon.title} at ${fmtTime(Date.parse(soon.date))}. Stand aside around it — not a trade window.`
        : `${top.length} high-impact event${top.length > 1 ? "s" : ""} today. ${next ? `Next: ${next.title} at ${fmtTime(Date.parse(next.date))}.` : "Keep stops tight and size down."}`,
      events,
      next,
    };
  }
  if (worst === "medium") {
    return {
      level: "medium",
      title: "Medium-impact news",
      detail: "Not as important as a high-impact print. Trades are allowed — just leave room for a wobble.",
      events,
      next,
    };
  }
  return { level: "low", title: "Light news day", detail: "Only low-impact events. Calm enough to follow your plan.", events, next };
}

/** Recompute from a snapshot (sync path, no network). */
export function headlineFrom(snap: NewsSnapshot | null, now = Date.now()): Headline {
  const date = dayKey(now);
  const events = (snap?.events ?? []).filter((e) => e.date && newsDay(Date.parse(e.date), getStudio().studio.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Local") === date);
  return messageFor(events, now);
}

/** Cached today's calendar, else null. */
export function cachedHeadline(now = Date.now()): Headline {
  const s = getStudio().studio;
  const snap = readCached(dayKey(now), s.newsUrl) ?? readCached(dayKey(now), "");
  return headlineFrom(snap, now);
}

/** Try the live calendar once, falling back to cache. Cheap and safe to call on check-in. */
export async function liveHeadline(now = Date.now()): Promise<Headline> {
  const s = getStudio().studio;
  const date = dayKey(now);
  const tz = s.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
  const urls = [s.newsUrl, s.newsModeUrl].filter(Boolean);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return cachedHeadline(now);
  for (const url of urls) {
    try {
      const data = await fetchNews(url);
      const events = normalizeNews(data).filter((e) => e.date && newsDay(Date.parse(e.date), tz) === date);
      return messageFor(events, now);
    } catch { /* try next / cache */ }
  }
  return cachedHeadline(now);
}
