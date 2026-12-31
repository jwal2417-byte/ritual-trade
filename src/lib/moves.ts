import { safeHttps } from "./news";
import { getStudio } from "./studio";

/**
 * Which high-impact move was just logged? Trades are always in R, so the
 * pair only matters as a reminder of what it was. Never claims causality.
 */
export function findMove(pair: string, ts: number, withinMs = 2 * 3600_000) {
  const wanted = pair.trim().toUpperCase();
  if (!wanted) return null;
  const studio = getStudio().studio;
  const key = `rstudio:news:v1:${localDate(ts)}:${studio.newsUrl}`;
  try {
    const snap = JSON.parse(localStorage.getItem(key) ?? "null") as { events?: { impact?: string; date?: string; title?: string; symbols?: string[]; countries?: string[] }[] } | null;
    const hit = snap?.events?.find(
      (e) =>
        e.impact === "high" &&
        typeof e.title === "string" &&
        (e.symbols ?? []).some((s) => s.toUpperCase() === wanted || s.toUpperCase().endsWith(wanted)) &&
        Math.abs(Date.parse(e.date ?? "") - ts) <= withinMs,
    );
    return hit && typeof hit.title === "string" ? hit.title.slice(0, 200) : null;
  } catch {
    return null;
  }
}

function localDate(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Never trust a stored value when rendering: only https links are opened. */
export const safeChartUrl = (url: string | undefined) => safeHttps(url) ?? "";
