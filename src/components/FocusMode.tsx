import { useEffect } from "react";
import { ShieldCheck, Wind, X } from "lucide-react";
import { dayKey } from "../lib/date";
import { ringsFor } from "../lib/discipline";
import { evaluateLimits, fmtR, tradesOn } from "../lib/protocol";
import { sfx } from "../lib/sound";
import { useData } from "../lib/store";
import { useActions, useNow } from "./actions";
import { Companion } from "./Companion";

const PAD = [
  { r: -1, label: "−1", tone: "from-[#ff5d7e] to-[#e8103f] text-white" },
  { r: 0, label: "BE", tone: "from-[#8f87a5] to-[#5d5672] text-white" },
  { r: 1, label: "+1", tone: "from-[#7dffce] to-[#2ee6a0] text-[#022818]" },
  { r: 2, label: "+2", tone: "from-[#3ef0b0] to-[#12c9c0] text-[#022818]" },
  { r: 3, label: "+3", tone: "from-[#45e3ff] to-[#6d8bff] text-[#04103a]" },
];

/** The cockpit: during session hours, only the Orb, the score and the log pad. */
export function FocusMode({ onClose }: { onClose: () => void }) {
  const data = useData();
  const actions = useActions();
  const now = useNow(30_000);
  const today = dayKey(now);
  const limits = evaluateLimits(tradesOn(data, today), data.settings);
  const score = ringsFor(data, today, new Date(now)).score;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Focus mode" className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-bg px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">Focus</p>
          <button type="button" onClick={onClose} aria-label="Exit focus mode" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <Companion mood="calm" size={132} />
          <p className="mt-2 font-display text-6xl font-extrabold leading-none tracking-tighter tabular-nums">{score}</p>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">discipline score</p>
          <p className="mt-2 text-sm text-muted">
            <b className={limits.netR < 0 ? "text-bad" : limits.netR > 0 ? "text-good" : ""}>{fmtR(limits.netR)}</b> · {limits.count}/{data.settings.maxTrades} trades
          </p>
        </div>

        {limits.tripped && (
          <div className="mt-4 rounded-3xl bg-gradient-to-br from-[#ff1f4b] to-[#8a0028] px-4 py-3 text-center text-white">
            <p className="font-display text-2xl font-extrabold">STOP TRADING</p>
            <p className="text-xs text-white/85">{limits.trips.map((t) => t.text).join(" · ")}</p>
          </div>
        )}

        <div className="mt-5 grid grid-cols-6 gap-1.5">
          {PAD.map((p) => (
            <button
              key={p.r}
              type="button"
              aria-label={`Log ${fmtR(p.r)}`}
              onClick={() => {
                sfx.tap();
                actions.logTrade(p.r);
              }}
              className={`h-20 rounded-[22px] bg-gradient-to-b font-display text-2xl font-extrabold tabular-nums shadow-lg transition active:scale-90 ${p.tone}`}
            >
              {p.label}
            </button>
          ))}
          <button type="button" onClick={() => actions.open({ type: "trade" })} className="grid h-20 place-items-center rounded-[22px] border border-line bg-surface-2 text-muted active:scale-90" aria-label="Full form">
            ···
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={actions.breathe} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface-2 text-sm font-bold">
            <Wind className="h-4 w-4" /> Breathe
          </button>
          <button type="button" onClick={() => actions.open({ type: "gate" })} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4" /> The Gate
          </button>
        </div>
        <p className="mt-4 text-center text-xs text-muted">Esc to exit · Log, Breathe and Gate are one tap away</p>
      </div>
    </div>
  );
}
