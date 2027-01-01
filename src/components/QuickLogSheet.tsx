import { useEffect, useRef, useState } from "react";
import { Ellipsis, Mic } from "lucide-react";
import { fmtR } from "../lib/protocol";
import { sfx } from "../lib/sound";
import { addTrade, getData } from "../lib/store";
import { listenOnce, parseVoice, voiceSupported } from "../lib/voice";
import { cn } from "../utils/cn";
import { useActions } from "./actions";
import { Sheet } from "./ui";

const PAD = [
  { r: -1, label: "−1", tone: "from-[#ff5d7e] to-[#e8103f] text-white" },
  { r: 0, label: "BE", tone: "from-[#8f87a5] to-[#5d5672] text-white" },
  { r: 1, label: "+1", tone: "from-[#7dffce] to-[#2ee6a0] text-[#022818]" },
  { r: 2, label: "+2", tone: "from-[#3ef0b0] to-[#12c9c0] text-[#022818]" },
  { r: 3, label: "+3", tone: "from-[#45e3ff] to-[#6d8bff] text-[#04103a]" },
];

/**
 * The one-second log pad. Tap a result to log it; hold it to open the full
 * form with that result already filled in.
 */
export function QuickLogSheet() {
  const actions = useActions();
  const [listening, setListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  // Keys 1–5 log the five results without leaving the keyboard — from anywhere in
  // the app, not just while the pad is open. A scalper logs between two ticks.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const i = ["1", "2", "3", "4", "5"].indexOf(e.key);
      if (i < 0) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      // A sheet is already open: let the pad handle it, don't stack another log.
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      sfx.tap();
      actions.logTrade(PAD[i].r);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);

  const speak = () => {
    if (listening) {
      stop.current?.();
      return;
    }
    setListening(true);
    stop.current = listenOnce(
      (text) => {
        const draft = parseVoice(text);
        if (draft.r === null) {
          actions.toast(`Heard “${text}” — no result in R. Try “lost one R on nifty”.`);
          return;
        }
        const gate = getData().memory.nextGrade;
        const fromGate = !!gate && Date.now() - gate.ts < 4 * 3600_000;
        const trade = addTrade({ r: draft.r, pair: draft.pair, side: draft.side, mood: draft.mood, followedPlan: draft.followedPlan, fromGate });
        actions.open({ type: "postlog", tradeId: trade.id });
      },
      () => setListening(false),
    );
  };

  return (
    <Sheet title="Log a trade" onClose={actions.close}>
      <p className="text-sm text-muted">Tap the result in R. Hold a button to add details and a screenshot.</p>
      <div className="mt-4 grid grid-cols-6 gap-1.5">
        {PAD.map((p) => (
          <PadButton key={p.r} r={p.r} label={p.label} tone={p.tone} />
        ))}
        <button
          type="button"
          aria-label="Open the full form"
          onClick={() => actions.open({ type: "trade" })}
          className="grid h-20 place-items-center rounded-[22px] border border-line bg-surface-2 text-muted active:scale-90"
        >
          <Ellipsis className="h-6 w-6" />
        </button>
      </div>
      {voiceSupported() && (
        <button
          type="button"
          onClick={speak}
          className={cn("mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-surface-2 text-sm font-bold transition", listening && "btn-glow text-[#241100]")}
        >
          <Mic className="h-4 w-4" /> {listening ? "Listening… say it" : "Speak it instead"}
        </button>
      )}
      <p className="mt-4 text-center text-xs text-muted">Pair, side and time are filled from your last trade. You can change them after.</p>
    </Sheet>
  );
}

function PadButton({ r, label, tone }: { r: number; label: string; tone: string }) {
  const actions = useActions();
  const timer = useRef<number | null>(null);
  const fired = useRef(false);

  const start = () => {
    fired.current = false;
    timer.current = window.setTimeout(() => {
      fired.current = true;
      actions.open({ type: "trade", r });
    }, 450);
  };
  const end = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (!fired.current) {
      sfx.tap();
      actions.logTrade(r);
    }
  };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  return (
    <button
      type="button"
      aria-label={`Log ${fmtR(r)}, hold for details`}
      onPointerDown={start}
      onPointerUp={end}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`h-20 select-none rounded-[22px] bg-gradient-to-b font-display text-2xl font-extrabold tabular-nums shadow-lg transition active:scale-90 ${tone}`}
    >
      {label}
    </button>
  );
}
