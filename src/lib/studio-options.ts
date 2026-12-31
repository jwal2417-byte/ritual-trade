import { useSyncExternalStore } from "react";
import { uid } from "./id";

/* Kept apart from the trading ledger so changing a chart property never writes a trade. */
export type StudioOptions = {
  symbols: string[];
  charts: Record<string, string>;
  highOnlyGate: boolean;
  timeZone: string;
  pre?: string;
  debrief?: string;
  lastBackup?: string;
  goals?: { plan: number; cap: number };
  restDays: string[];
  rulesHistory: Record<string, { text: string; ts: number }[]>;
  reviews: { id: string; ts: number; win: string; miss: string; next: string; steps: boolean }[];
  pauses: Record<string, { until: string; message: string; ts: number }>;
  stack: string;
  offlineBrief: string;
  newsUrl: string;
  newsModeUrl: string;
  simulated: number;
};
const KEY = import.meta.env.MODE === "test" ? "rstudio:test:options:v1" : "rstudio:options:v1";
const BLANK = (): StudioOptions => ({ symbols: [], charts: {}, highOnlyGate: false, timeZone: "", restDays: [], rulesHistory: {}, reviews: [], pauses: {}, stack: "", offlineBrief: "", newsUrl: "", newsModeUrl: "", simulated: 0 });
const memory = () => typeof window === "undefined" ? true : document.documentElement.dataset.rstudioMemory === "true";
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown) => typeof x === "string";
// Only this device's allowlisted settings are restored. Never put credentials or feed keys into these fields.
function read(): StudioOptions {
  const base = BLANK();
  if (memory()) return base;
  try {
    const obj = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    if (!isObject(obj)) return base;
    const symbols = Array.isArray(obj.symbols) ? obj.symbols.filter(s => str(s) && /^[A-Z0-9._/:-]{1,24}$/i.test(s)).map(s => s.toUpperCase()).slice(0, 20) : base.symbols;
    const charts: Record<string, string> = {};
    if (isObject(obj.charts)) for (const [k, v] of Object.entries(obj.charts)) if (typeof v === "string" && /^(https:\/\/|intent:\/\/|openmarket:\/\/|market:\/\/|[a-z][a-z0-9+.-]*:\/\/)/i.test(v) && k.length <= 24 && v.length < 2000 && !/[\u0000-\u001f]/.test(v)) charts[k] = v;
    return {
      ...base,
      symbols, charts, highOnlyGate: obj.highOnlyGate === true, timeZone: typeof obj.timeZone === "string" && obj.timeZone.length < 80 ? obj.timeZone : "",
      pre: str(obj.pre) ? obj.pre.slice(0, 300) : undefined, debrief: str(obj.debrief) ? obj.debrief.slice(0, 1200) : undefined, lastBackup: str(obj.lastBackup) ? obj.lastBackup.slice(0, 30) : undefined,
      goals: isObject(obj.goals) && typeof obj.goals.plan === "number" && typeof obj.goals.cap === "number" && obj.goals.plan >= 0 && obj.goals.plan <= 100 && obj.goals.cap >= 1 && obj.goals.cap <= 10 ? { plan: Math.round(obj.goals.plan), cap: Math.round(obj.goals.cap) } : undefined,
      restDays: Array.isArray(obj.restDays) ? obj.restDays.filter(s => str(s) && /^\d{4}-\d{2}-\d{2}$/.test(s)).slice(-400) : [],
      rulesHistory: isObject(obj.rulesHistory) ? Object.fromEntries(Object.entries(obj.rulesHistory).filter(([, list]) => Array.isArray(list)).map(([k, list]) => [k, (list as unknown[]).filter(isObject).filter(r => str(r.text) && typeof r.ts === "number").map(r => ({ text: (r.text as string).slice(0, 300), ts: r.ts as number })).slice(-3)])) : {},
      reviews: Array.isArray(obj.reviews) ? obj.reviews.filter(isObject).filter(r => str(r.win) && str(r.miss) && str(r.next) && typeof r.ts === "number").map(r => ({ id: str(r.id) ? r.id! : uid(), ts: r.ts as number, win: (r.win as string).slice(0, 1200), miss: (r.miss as string).slice(0, 1200), next: (r.next as string).slice(0, 1200), steps: r.steps === true })).slice(-60) : [],
      pauses: isObject(obj.pauses) ? Object.fromEntries(Object.entries(obj.pauses).filter(([, v]) => isObject(v) && str(v.until) && str(v.message)).slice(0, 20).map(([k, v]) => [k, { until: (v as StudioOptions["pauses"][string]).until.slice(0, 10), message: (v as StudioOptions["pauses"][string]).message.slice(0, 200), ts: typeof (v as StudioOptions["pauses"][string]).ts === "number" ? (v as StudioOptions["pauses"][string]).ts : 0 }])) : {},
      stack: str(obj.stack) ? obj.stack.slice(0, 160) : "", offlineBrief: str(obj.offlineBrief) ? obj.offlineBrief.slice(0, 250) : "", newsUrl: str(obj.newsUrl) ? obj.newsUrl.slice(0, 2000) : "", newsModeUrl: str(obj.newsModeUrl) ? obj.newsModeUrl.slice(0, 2000) : "", simulated: typeof obj.simulated === "number" && obj.simulated > 0 ? Math.round(obj.simulated) : 0,
    };
  } catch { return base; }
}
const listenersChanged = () => listeners.forEach(f => f());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
let state = read();
const listeners = new Set<() => void>();export const studioStorage = {
  getSnapshot: () => state,
  subscribe,
  save: (d: unknown): boolean => {
    const next = d && typeof d === "object" && "studio" in d ? (d as { studio: StudioOptions }).studio : null;
    if (!next || next === state) return true;
    if (!memory()) try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { return false; }
    state = next;
    listenersChanged();
    return true;
  },
  replace: read,
  clear: () => {
    if (memory()) { state = BLANK(); listenersChanged(); return; }
    try { localStorage.removeItem(KEY); state = BLANK(); listenersChanged(); } catch { /* ignore */ }
  },
};
export function useOptions() { return useSyncExternalStore(subscribe, () => state); }
export function patchOptions(fn: (d: StudioOptions) => StudioOptions): boolean {
  return studioStorage.save({ studio: fn({ ...state }) });
}
if (typeof window !== "undefined") window.addEventListener("storage", (e) => {
  if (e.key === KEY) { state = read(); listenersChanged(); }
});
