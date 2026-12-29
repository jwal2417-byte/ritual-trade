import { useMemo, useState } from "react";
import { BatteryCharging, Brain, Moon, Wind } from "lucide-react";
import { readinessFor } from "../lib/readiness";
import { sfx } from "../lib/sound";
import { saveCheckIn, useData } from "../lib/store";
import { cn } from "../utils/cn";
import { useActions } from "./actions";
import { Orb } from "./Orb";
import { Button, Sheet } from "./ui";

/**
 * The morning check-in.
 *
 * Three felt things, asked once, before the market has a chance to tell you
 * how you feel. The answers produce a readiness score, and the score decides
 * what the Orb looks like for the rest of the day.
 *
 * It is deliberately short. Anything longer than this gets skipped, and a
 * skipped check-in is worth nothing.
 */

function Slider({
  label,
  icon: Icon,
  value,
  min,
  max,
  step = 1,
  suffix,
  hints,
  onChange,
}: {
  label: string;
  icon: typeof Moon;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  hints: [string, string];
  onChange: (v: number) => void;
}) {
  return (
    <div className="rounded-3xl bg-surface-2/70 p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-accent" />
        <p className="font-display text-sm font-extrabold">{label}</p>
        <span className="ml-auto font-display text-lg font-extrabold tabular-nums">
          {value}
          {suffix}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="w-14 shrink-0 text-[10px] font-semibold leading-tight text-muted">{hints[0]}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-surface-1 accent-accent"
        />
        <span className="w-14 shrink-0 text-right text-[10px] font-semibold leading-tight text-muted">{hints[1]}</span>
      </div>
    </div>
  );
}

export function CheckInSheet() {
  const data = useData();
  const actions = useActions();
  const existing = readinessFor(data).checkin;

  const [sleep, setSleep] = useState(existing?.sleep ?? 7);
  const [energy, setEnergy] = useState(existing?.energy ?? 3);
  const [stress, setStress] = useState(existing?.stress ?? 3);

  /* Preview the readiness live so the slider changes are felt, not just read. */
  const preview = useMemo(() => {
    const s = sleep >= 7.5 ? 100 : sleep >= 6.5 ? 84 : sleep >= 5.5 ? 66 : sleep >= 4.5 ? 46 : sleep >= 3.5 ? 26 : 10;
    const e = ((Math.max(1, Math.min(5, energy)) - 1) / 4) * 100;
    const t = (1 - (Math.max(1, Math.min(5, stress)) - 1) / 4) * 100;
    return Math.round(0.35 * s + 0.4 * e + 0.25 * t);
  }, [sleep, energy, stress]);

  const vibe = preview >= 82 ? "locked" : preview >= 62 ? "calm" : preview >= 42 ? "cooling" : "stop";

  const save = () => {
    saveCheckIn({ sleep, energy, stress });
    sfx.tap();
    navigator.vibrate?.(12);
    actions.close();
    actions.toast(preview >= 62 ? "Checked in. The Orb knows." : "Checked in. Take it gently today.");
  };

  return (
    <Sheet
      title="How are you showing up?"
      onClose={actions.close}
      footer={
        <Button variant="primary" size="xl" className="w-full" onClick={save}>
          Save check-in
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-4 rounded-3xl bg-gradient-to-br from-[#38d9ff]/15 via-[#8b5cf6]/12 to-[#ff5c93]/12 p-4">
          <Orb vibe={vibe} size={72} />
          <div className="min-w-0">
            <p className="font-display text-3xl font-extrabold leading-none tabular-nums">
              {preview}
              <span className="ml-1 text-sm font-bold text-muted">/100</span>
            </p>
            <p className="mt-1 text-xs font-bold uppercase tracking-wider text-muted">Readiness</p>
          </div>
          <p className="ml-auto max-w-[45%] text-xs leading-snug text-muted">
            {preview >= 82
              ? "Sharp. Take the setups you planned."
              : preview >= 62
                ? "Good enough to work. Keep size normal."
                : preview >= 42
                  ? "Running on fumes. Thin the size or cut the session."
                  : "Not fit to trade. Standing aside is a decision."}
          </p>
        </div>

        <Slider label="Sleep" icon={Moon} value={sleep} min={0} max={12} step={0.5} suffix="h" hints={["none", "rested"]} onChange={setSleep} />
        <Slider label="Energy" icon={BatteryCharging} value={energy} min={1} max={5} suffix="/5" hints={["flat", "charged"]} onChange={setEnergy} />
        <Slider label="Stress" icon={Wind} value={stress} min={1} max={5} suffix="/5" hints={["calm", "maxed"]} onChange={setStress} />

        <p className="flex items-start gap-2 rounded-2xl bg-surface-2/70 p-3 text-xs leading-snug">
          <Brain className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>
            This is not a score to beat. It is context the app can use later — over time you will see which state your
            rule breaks come from.
          </span>
        </p>

        {existing && (
          <button
            type="button"
            onClick={() => {
              saveCheckIn({ sleep: existing.sleep, energy: existing.energy, stress: existing.stress });
              actions.close();
            }}
            className={cn("w-full text-center text-[11px] font-semibold text-muted hover:text-ink")}
          >
            Restore this morning's answers
          </button>
        )}
      </div>
    </Sheet>
  );
}
