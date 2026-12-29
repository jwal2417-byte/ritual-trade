import { useEffect, useMemo, useState } from "react";
import { FileUp, Upload } from "lucide-react";
import { dayKey } from "../lib/date";
import { autoMap, buildImport, parseCSV, type ColumnMap } from "../lib/importer";
import { fmtR } from "../lib/protocol";
import { importTrades } from "../lib/store";
import { useActions } from "./actions";
import { Button, Field, Sheet, Toggle, inputClass } from "./ui";

const SAMPLE = `date,time,symbol,side,result_r,setup
2026-01-05,09:45,EURUSD,buy,1.5,ORB
2026-01-05,11:20,EURUSD,sell,-1,ORB
2026-01-06,10:05,GBPUSD,buy,2,Reclaim
2026-01-06,14:30,XAUUSD,sell,-1,Reclaim`;

const FIELDS: { key: keyof ColumnMap; label: string; hint?: string }[] = [
  { key: "date", label: "Date" },
  { key: "time", label: "Time (optional)" },
  { key: "pair", label: "Instrument" },
  { key: "side", label: "Side" },
  { key: "r", label: "Result in R" },
  { key: "pnl", label: "P&L (if no R)" },
  { key: "risk", label: "Risk, 1R (if no R)" },
  { key: "setup", label: "Setup (optional)" },
];

/**
 * Import closed trades from a broker or another journal. Most exports already
 * have the columns we need — pick the file, check the mapping, import.
 */
export function ImportSheet() {
  const actions = useActions();
  const [text, setText] = useState("");
  const [dayFirst, setDayFirst] = useState(false);
  const [pair, setPair] = useState("");
  const [map, setMap] = useState<ColumnMap | null>(null);

  const parsed = useMemo(() => (text.trim() ? parseCSV(text) : null), [text]);
  const sig = parsed ? parsed.headers.join("\u0001") : "";

  useEffect(() => {
    if (parsed && parsed.headers.length) setMap(autoMap(parsed.headers));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const result = useMemo(() => (parsed && map ? buildImport(parsed, map, { dayFirst, defaultPair: pair || "EURUSD" }) : null), [parsed, map, dayFirst, pair]);

  const readFile = async (file: File) => {
    try {
      setText(await file.text());
    } catch {
      actions.toast("Couldn't read that file");
    }
  };

  const doImport = () => {
    if (!result || !result.rows.length) return;
    const n = importTrades(result.rows.map((r) => ({ ...r, ts: r.ts })));
    actions.close();
    actions.toast(`Imported ${n} trades. Now the mirror can speak.`, { label: "Open stats", run: () => actions.go("stats") });
  };

  return (
    <Sheet
      title="Import trades"
      onClose={actions.close}
      footer={
        <Button variant="primary" size="xl" className="w-full" disabled={!result?.rows.length} onClick={doImport}>
          <FileUp className="h-6 w-6" /> Import {result?.rows.length ?? 0} {result?.rows.length === 1 ? "trade" : "trades"}
        </Button>
      }
    >
      {!parsed ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Export closed trades as CSV from your broker or journal — MT4/MT5, cTrader, TradingView, IBKR, Binance, Bybit, Zerodha Kite, TraderVue, Edgewonk — then drop the file here. Nothing is uploaded; it's read on this device.
          </p>
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-3xl border border-dashed border-line bg-surface-2 text-sm font-semibold">
            <Upload className="h-5 w-5" /> Choose a CSV file
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-center text-xs text-muted">or paste it below</p>
          <textarea
            className={`${inputClass} min-h-32 font-mono text-xs`}
            placeholder={SAMPLE}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Paste CSV"
          />
          <button type="button" className="mx-auto block text-xs font-semibold text-accent-strong" onClick={() => setText(SAMPLE)}>
            Try it with a sample
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-3 py-2 text-sm">
            <span>
              <b>{parsed.rows.length}</b> rows · <b>{parsed.headers.length}</b> columns
            </span>
            <button type="button" className="text-xs font-semibold text-muted underline" onClick={() => setText("")}>
              Change file
            </button>
          </div>

          {result?.error && <p className="rounded-2xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{result.error}</p>}

          <div className="grid grid-cols-2 gap-2.5">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <select
                  className={inputClass}
                  value={map?.[f.key] ?? -1}
                  onChange={(e) => map && setMap({ ...map, [f.key]: Number(e.target.value) })}
                >
                  <option value={-1}>— none —</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Default instrument">
              <input className={`${inputClass} uppercase`} value={pair} placeholder="EURUSD" maxLength={20} onChange={(e) => setPair(e.target.value)} />
            </Field>
            <div className="self-end">
              <Toggle checked={dayFirst} onChange={setDayFirst} label="Day comes first" hint="05/01 = 5 January" />
            </div>
          </div>

          {result && result.rows.length > 0 && (
            <div className="rounded-2xl border border-line p-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Preview · first {Math.min(5, result.rows.length)}</p>
              <ul className="space-y-1">
                {result.rows.slice(0, 5).map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 text-sm">
                    <span className="tabular-nums text-muted">{new Date(r.ts).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="font-semibold">{r.pair}</span>
                    <span className={r.r < 0 ? "font-bold text-bad" : "font-bold text-good"}>{fmtR(r.r)}</span>
                  </li>
                ))}
              </ul>
              {result.skipped > 0 && <p className="mt-2 text-xs text-muted">{result.skipped} rows skipped — a date or result couldn't be read.</p>}
              <p className="mt-2 text-xs text-muted">Imported trades arrive without plan or mood answers, so nothing is guessed. Review them in the Journal.</p>
            </div>
          )}
          <p className="text-center text-[11px] text-muted">Today is {dayKey()}. Dates are read in your device's timezone.</p>
        </div>
      )}
    </Sheet>
  );
}
