import { useState } from "react";
import { dayKey } from "../lib/date";
import { readinessScore } from "../lib/insights";
import { saveCheckIn, useData } from "../lib/store";
import { cn } from "../utils/cn";
import { useActions } from "./actions";
import { Button, Sheet } from "./ui";

const ROWS: { key: "sleep" | "energy" | "stress"; label: string; low: string; high: string }[] = [
  { key: "sleep", label: "Sleep", low: "Rough", high: "Deep" },
  { key: "energy", label: "Energy", low: "Flat", high: "Sharp" },
  { key: "stress", label: "Stress", low: "Calm", high: "Wired" },
];

/** Optional morning check-in: sleep, energy, stress. Feeds the readiness split in Stats. */
export function CheckInSheet() {
  const data = useData();
  const actions = useActions();
  const today = data.checkins.find((c) => dayKey(c.ts) === dayKey());
  const [v, setV] = useState({ sleep: today?.sleep ?? 3, energy: today?.energy ?? 3, stress: today?.stress ?? 3 });

  const score = readinessScore(v);

  return (
    <Sheet
      title="Morning check-in"
      onClose={actions.close}
      footer={
        <Button
          variant="primary"
          size="xl"
          className="w-full"
          onClick={() => {
            saveCheckIn(v);
            actions.close();
            actions.toast(`Readiness ${score}. Have a clean session.`);
          }}
        >
          Save check-in
        </Button>
      }
    >
      <p className="text-sm text-muted">Ten seconds, once in the morning. Over time it shows which days you trade well — and which you shouldn't.</p>
      <div className="mt-4 space-y-4">
        {ROWS.map((r) => (
          <div key={r.key}>
            <p className="mb-1.5 text-xs font-semibold text-muted">{r.label}</p>
            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={r.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={v[r.key] === n}
                  aria-label={`${r.label} ${n} of 5`}
                  onClick={() => setV((x) => ({ ...x, [r.key]: n }))}
                  className={cn("min-h-12 rounded-2xl font-display text-lg font-extrabold transition active:scale-95", v[r.key] === n ? "btn-glow text-[#241100]" : "bg-surface-2 text-muted")}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>{r.low}</span>
              <span>{r.high}</span>
            </div>
          </div>
        ))}
        <div className="rounded-2xl bg-surface-2 p-3 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Readiness today</p>
          <p className="font-display text-4xl font-extrabold tracking-tight text-gradient">{score}</p>
        </div>
      </div>
    </Sheet>
  );
}
