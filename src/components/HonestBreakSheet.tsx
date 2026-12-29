import { useState } from "react";
import { OctagonX } from "lucide-react";
import { fmtR } from "../lib/protocol";
import { sfx } from "../lib/sound";
import { addTrade } from "../lib/store";
import { cn } from "../utils/cn";
import { useActions } from "./actions";
import { Button, Sheet, inputClass } from "./ui";

const PAD = [
  { r: -1, label: "−1", tone: "from-[#ff5d7e] to-[#e8103f] text-white" },
  { r: 0, label: "BE", tone: "from-[#8f87a5] to-[#5d5672] text-white" },
  { r: 1, label: "+1", tone: "from-[#7dffce] to-[#2ee6a0] text-[#022818]" },
  { r: 2, label: "+2", tone: "from-[#3ef0b0] to-[#12c9c0] text-[#022818]" },
  { r: 3, label: "+3", tone: "from-[#45e3ff] to-[#6d8bff] text-[#04103a]" },
];

/**
 * The honest break: after a limit has tripped, taking another trade costs ten
 * seconds and a sentence. It is stored, and read back to you later.
 */
export function HonestBreakSheet() {
  const actions = useActions();
  const [reason, setReason] = useState("");
  const ready = reason.trim().length >= 4;

  const log = (r: number) => {
    if (!ready) return;
    sfx.tap();
    const trade = addTrade({ r, afterStopReason: reason.trim() });
    actions.open({ type: "postlog", tradeId: trade.id });
  };

  return (
    <Sheet
      title="Breaking a limit"
      onClose={actions.close}
      footer={
        <Button variant="ghost" size="lg" className="w-full" onClick={actions.close}>
          I've changed my mind — stop for the day
        </Button>
      }
    >
      <div className="flex items-center gap-3 rounded-2xl bg-bad-soft p-3">
        <OctagonX className="h-7 w-7 shrink-0 text-bad" />
        <p className="text-sm font-semibold text-bad">A limit has already tripped. The app won't pretend this is normal — but it will log it honestly.</p>
      </div>
      <p className="mt-4 text-sm text-muted">Before you log it, finish this sentence. You'll see it again in your Weekly Letter.</p>
      <textarea
        className={`${inputClass} mt-2 min-h-24`}
        placeholder="I am choosing to break my rule because…"
        value={reason}
        maxLength={280}
        onChange={(e) => setReason(e.target.value)}
        autoFocus
      />
      <div className="mt-3 grid grid-cols-6 gap-1.5">
        {PAD.map((p) => (
          <button
            key={p.r}
            type="button"
            aria-label={`Log ${fmtR(p.r)}`}
            disabled={!ready}
            onClick={() => log(p.r)}
            className={cn(
              "h-16 rounded-[20px] bg-gradient-to-b font-display text-xl font-extrabold tabular-nums shadow-lg transition active:scale-90",
              p.tone,
              !ready && "opacity-40 grayscale",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-muted">{ready ? "Tap the result to log it. It will be marked as taken after a stop." : "Write the sentence first — the pad unlocks when you do."}</p>
    </Sheet>
  );
}
