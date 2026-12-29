import type { Side } from "../types";

export interface Parsed {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

/** Small, tolerant CSV reader: quotes, escaped quotes, , ; and tab. */
export function parseCSV(text: string): Parsed {
  const clean = text.replace(/^\ufeff/, "").trim();
  if (!clean) return { headers: [], rows: [], delimiter: "," };
  const firstLine = clean.split(/\r?\n/)[0] ?? "";
  const delimiter = ["\t", ";", ","].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0].d;

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const headers = (rows.shift() ?? []).map((h) => h.trim());
  return { headers, rows: rows.filter((r) => r.some((c) => c.trim() !== "")), delimiter };
}

export interface ColumnMap {
  date: number;
  time: number;
  pair: number;
  side: number;
  r: number;
  pnl: number;
  risk: number;
  setup: number;
}

const NONE: ColumnMap = { date: -1, time: -1, pair: -1, side: -1, r: -1, pnl: -1, risk: -1, setup: -1 };

const has = (h: string, ...words: string[]) => words.some((w) => h === w || h.includes(w));

/** Guess which column is which from the header names. */
export function autoMap(headers: string[]): ColumnMap {
  const out = { ...NONE };
  const lower = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  lower.forEach((h, i) => {
    const dateish = has(h, "date", "closed", "close time", "exit time", "opened", "open time", "timestamp", "datetime");
    const timeonly = !dateish && (h === "time" || h === "time of day" || h.endsWith(" time"));
    if (out.date < 0 && dateish) out.date = i;
    else if (out.time < 0 && timeonly) out.time = i;
    if (out.pair < 0 && has(h, "symbol", "instrument", "pair", "ticker", "asset", "market", "contract")) out.pair = i;
    if (out.side < 0 && has(h, "side", "direction", "action", "buy sell")) out.side = i;
    if (out.r < 0 && (h === "r" || has(h, "result r", "r multiple", "r_multiple", "net r", "result", "r outcome"))) out.r = i;
    if (out.pnl < 0 && has(h, "pnl", "profit", "p l", "net p", "gain", "loss")) out.pnl = i;
    if (out.risk < 0 && has(h, "risk", "1r", "r value", "stop risk")) out.risk = i;
    if (out.setup < 0 && has(h, "setup", "strategy", "pattern", "tag", "playbook")) out.setup = i;
  });
  return out;
}

function parseTs(dateStr: string, timeStr: string, dayFirst: boolean): number | null {
  const d = dateStr.trim();
  if (!d) return null;
  const t = timeStr.trim();
  // ISO or "YYYY-MM-DD HH:MM"
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) {
    const iso = d.includes("T") ? d : `${d}T${t || "00:00"}`;
    const ms = Date.parse(iso.replace(" ", "T"));
    if (!Number.isNaN(ms)) return ms;
  }
  const m = d.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (m) {
    let a = Number(m[1]);
    let b = Number(m[2]);
    const y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
    const swap = dayFirst ? a <= 12 && b <= 12 : a <= 12 && b > 12;
    if (swap) [a, b] = [b, a];
    const [hh, mm] = (t.match(/^(\d{1,2}):(\d{2})/) ?? [0, 0, 0]).slice(1).map(Number);
    const dt = new Date(y, b - 1, a, hh || 0, mm || 0);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const ms = Date.parse(`${d} ${t}`.trim());
  return Number.isNaN(ms) ? null : ms;
}

const sideOf = (s: string): Side | null => {
  const x = s.trim().toLowerCase();
  if (!x) return null;
  if (["buy", "long", "b", "bid"].includes(x) || x.startsWith("buy") || x.startsWith("long")) return "buy";
  if (["sell", "short", "s", "ask"].includes(x) || x.startsWith("sell") || x.startsWith("short")) return "sell";
  return null;
};

const numberOf = (s: string): number | null => {
  if (!s) return null;
  // "1,234.50", "−0.5R", "$-12.40", "(12.40)"
  let x = s.replace(/[^\d.,\-()]/g, "").trim();
  const negParen = /^\(.*\)$/.test(x);
  x = x.replace(/[()]/g, "").replace(/,/g, "");
  const n = Number(x);
  if (!Number.isFinite(n)) return null;
  return negParen ? -n : n;
};

export interface ImportRow {
  ts: number;
  r: number;
  pair: string;
  side: Side | null;
  setup?: string;
}

export interface ImportResult {
  rows: ImportRow[];
  skipped: number;
  error?: string;
}

export function buildImport(parsed: Parsed, map: ColumnMap, opts: { dayFirst: boolean; defaultPair: string }): ImportResult {
  if (map.date < 0) return { rows: [], skipped: 0, error: "Pick the date column." };
  if (map.r < 0 && (map.pnl < 0 || map.risk < 0)) {
    return { rows: [], skipped: 0, error: "Pick a result-in-R column, or both P&L and risk so R can be worked out." };
  }
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const raw of parsed.rows) {
    const ts = parseTs(raw[map.date] ?? "", map.time >= 0 ? (raw[map.time] ?? "") : "", opts.dayFirst);
    if (ts === null) {
      skipped++;
      continue;
    }
    let r: number | null = map.r >= 0 ? numberOf(raw[map.r] ?? "") : null;
    if (r === null && map.pnl >= 0 && map.risk >= 0) {
      const pnl = numberOf(raw[map.pnl] ?? "");
      const risk = numberOf(raw[map.risk] ?? "");
      if (pnl !== null && risk) r = pnl / risk;
    }
    if (r === null) {
      skipped++;
      continue;
    }
    rows.push({
      ts,
      r: Math.round(r * 100) / 100,
      pair: (map.pair >= 0 ? raw[map.pair] : "")?.trim().toUpperCase() || opts.defaultPair.toUpperCase() || "EURUSD",
      side: map.side >= 0 ? sideOf(raw[map.side] ?? "") : null,
      setup: map.setup >= 0 ? raw[map.setup]?.trim().slice(0, 24) || undefined : undefined,
    });
  }
  return { rows: rows.sort((a, b) => a.ts - b.ts), skipped };
}
