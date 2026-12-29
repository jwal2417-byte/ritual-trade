import { useEffect, useState } from "react";
import { Wind } from "lucide-react";
import { sfx } from "../lib/sound";
import { logUrge } from "../lib/store";
import { useActions } from "./actions";
import { Button, Sheet } from "./ui";

const TOTAL = 90;

/**
 * "I wanted to trade and didn't."
 * Ninety seconds of breathing, then one honest question. Resisting is a rep.
 */
export function UrgeSheet() {
  const actions = useActions();
  const [left, setLeft] = useState(TOTAL);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (left === 0) setDone(true);
  }, [left]);

  const passed = () => {
    logUrge("resisted");
    sfx.success();
    actions.close();
    actions.toast("Urge logged. Resisting is a rep.");
  };

  const still = () => {
    logUrge("setup");
    actions.close();
    actions.open({ type: "gate" });
  };

  const pct = 1 - left / TOTAL;

  return (
    <Sheet
      title="The urge"
      onClose={actions.close}
      footer={
        done ? (
          <div className="grid grid-cols-2 gap-2">
            <Button size="xl" variant="primary" onClick={passed}>
              It passed
            </Button>
            <Button size="xl" onClick={still}>
              Still want it
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="lg" className="w-full" onClick={passed}>
            It already passed
          </Button>
        )
      }
    >
      <div className="flex flex-col items-center py-4 text-center">
        <div className="relative grid h-44 w-44 place-items-center">
          <span
            aria-hidden
            className="absolute inset-0 rounded-full bg-gradient-to-br from-[#22d3ee] via-[#6366f1] to-[#a855f7] opacity-30 blur-2xl"
            style={{ transform: `scale(${0.7 + pct * 0.35})` }}
          />
          <span className="absolute inset-0 rounded-full border border-line" />
          <span
            aria-hidden
            className="absolute inset-0 rounded-full"
            style={{
              background: `conic-gradient(from -90deg, rgba(94,234,255,.85) ${pct * 360}deg, transparent 0)`,
              mask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
              WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
            }}
          />
          <div className="relative">
            <Wind className="mx-auto h-7 w-7 text-[#7dd3fc]" />
            <p className="font-display text-5xl font-extrabold tabular-nums tracking-tighter">{left}</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">seconds</p>
          </div>
        </div>
        <p className="mt-4 font-display text-xl font-bold">You wanted to trade. You didn't — yet.</p>
        <p className="mt-1 max-w-sm text-sm text-muted">Urges peak and pass. Breathe out slowly. In about a minute and a half, this will feel smaller.</p>
        {left === 0 && <p className="mt-3 text-sm font-semibold text-accent-strong">Time's up. Still want it?</p>}
      </div>
    </Sheet>
  );
}
