import { dayKey } from "./date";
import { STORAGE_KEY, getData, sanitizeData, update } from "./store";
import { normalizeSymbol } from "./charts";
import { studioStorage, useOptions, patchOptions, type StudioOptions } from "./studio-options";
import type { AppData } from "../types";
export type StudioData = AppData & { studio: StudioOptions };
export const getStudio = (): StudioData => ({ ...getData(), studio: studioStorage.getSnapshot() });
export const useStudio = (): StudioData => ({ ...getData(), studio: useOptions() });
export const patchStudio = (fn: (s: StudioOptions) => StudioOptions): boolean => patchOptions(fn);
export const restoreOptions = (source: unknown) => studioStorage.save({ studio: sanitizeStudio(source) });
export function sanitizeStudio(x: unknown): StudioOptions {
  const raw = x && typeof x === "object" ? x as Partial<StudioOptions> : {};
  const base = studioStorage.getSnapshot();
  const next = { ...base, ...raw };
  next.symbols = Array.isArray(raw.symbols) ? [...new Set(raw.symbols.filter(s => typeof s === "string").map(normalizeSymbol).filter(Boolean))].slice(0, 20) : [];
  next.charts = Object.fromEntries(Object.entries(raw.charts && typeof raw.charts === "object" ? raw.charts : {}).filter(([k, v]) => typeof v === "string" && typeof k === "string" && /^https:\/\//i.test(v) && v.length <= 2000 && !/\s/.test(v)).map(([k, v]) => [normalizeSymbol(k), v]).filter(([k]) => !!k));
  next.restDays = Array.isArray(raw.restDays) ? [...new Set(raw.restDays.filter(d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)))].slice(-400) : [];
  next.rulesHistory = raw.rulesHistory && typeof raw.rulesHistory === "object" ? raw.rulesHistory : {};
  next.reviews = Array.isArray(raw.reviews) ? raw.reviews : [];
  next.pauses = raw.pauses && typeof raw.pauses === "object" ? raw.pauses : {};
  next.stack = typeof raw.stack === "string" ? raw.stack.slice(0, 160) : "";
  next.offlineBrief = typeof raw.offlineBrief === "string" ? raw.offlineBrief.slice(0, 250) : "";
  next.newsUrl = typeof raw.newsUrl === "string" ? raw.newsUrl.slice(0, 2000) : "";
  next.newsModeUrl = typeof raw.newsModeUrl === "string" ? raw.newsModeUrl.slice(0, 2000) : "";
  next.timeZone = typeof raw.timeZone === "string" ? raw.timeZone.slice(0, 80) : "";
  next.pre = typeof raw.pre === "string" ? raw.pre.slice(0, 300) : undefined;
  next.debrief = typeof raw.debrief === "string" ? raw.debrief.slice(0, 1200) : undefined;
  next.lastBackup = typeof raw.lastBackup === "string" ? raw.lastBackup.slice(0, 30) : undefined;
  next.goals = raw.goals && typeof raw.goals === "object" ? raw.goals : undefined;
  next.simulated = typeof raw.simulated === "number" ? Math.max(0, raw.simulated) : 0;
  return next;
}
export function migrateLegacy(parsed: unknown, rawText = ""): StudioData | null {
  const p = parsed && typeof parsed === "object" ? parsed as { app?: string; data?: unknown } : null;
  if (!p || (p.app !== "ritual" && !("trades" in p && "settings" in p))) return null;
  const source = p.app === "ritual" ? p.data : p;
  if (!source || typeof source !== "object") return null;
  if (rawText && localStorage.getItem(`${STORAGE_KEY}:migrated`) === rawText) return null;
  const d = sanitizeData(source);
  const studio: StudioOptions = { ...studioStorage.getSnapshot(), simulated: d.trades.length, rulesHistory: Object.fromEntries(Object.entries(d.rules).filter(([, t]) => t.trim()).map(([id, text]) => [id, [{ text, ts: d.profile?.createdAt ?? Date.now() }]])) };
  return { ...d, trades: d.trades.map(t => ({ ...t, id: `legacy-${t.id}` })), studio };
}
export function restoreLegacy(d: StudioData): boolean {
  const old = getStudio();
  if (!restoreOptions(d.studio)) return false;
  if (!update(() => d)) { studioStorage.save({ studio: old.studio }); return false; }
  return true;
}
export function balancesAt(d: StudioData, start = 10000, riskPct = 1) {
  let equity = start; let peak = start; let worst = 0;
  return [...d.trades].sort((a, b) => a.ts - b.ts).map(t => {
    equity *= 1 + (t.r * riskPct) / 100;
    peak = Math.max(peak, equity); worst = Math.min(worst, equity / peak - 1);
    return { ts: t.ts, equity: Math.round(equity * 100) / 100, drawdown: worst * 100, t };
  });
}
export function livePreview(d: AppData, r: number) { return d.settings.balance * d.settings.riskPct * r / 100; }
export function currentRuleHistory(id: string) { return studioStorage.getSnapshot().rulesHistory[id] ?? []; }
export function isRestDay(d: StudioData) { return d.studio.restDays.includes(dayKey()); }
