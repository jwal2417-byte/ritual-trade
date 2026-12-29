import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { setPendingPlan, useData } from "../lib/store";
import { useActions } from "./actions";
import { Button, Field, Sheet, inputClass } from "./ui";

/**
 * The pre-commitment ticket: written before the entry, so the exit isn't a
 * decision made under pressure. It attaches to the next trade you log.
 */
export function PreCommitSheet() {
  const data = useData();
  const actions = useActions();
  const [pair, setPair] = useState(data.memory.lastPair ?? "EURUSD");
  const [inv, setInv] = useState("");
  const [target, setTarget] = useState("");
  const [why, setWhy] = useState("");
  const [setup, setSetup] = useState("");
  const valid = inv.trim() !== "" && target.trim() !== "";

  const save = () => {
    if (!valid) return;
    setPendingPlan({ inv: inv.trim(), target: target.trim(), why: why.trim(), setup: setup.trim() || undefined, ts: Date.now() });
    actions.close();
    actions.toast("Plan locked. It'll attach to the trade you log.", { label: "Log it now", run: () => actions.open({ type: "trade" }) });
  };

  return (
    <Sheet
      title="Before you enter"
      onClose={actions.close}
      footer={
        <Button variant="primary" size="xl" className="w-full" disabled={!valid} onClick={save}>
          <ShieldCheck className="h-6 w-6" /> Lock the plan
        </Button>
      }
    >
      <p className="text-sm text-muted">Decide now, while you're calm. After the entry, the app will ask whether you honoured it.</p>
      <div className="mt-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pair / instrument">
            <input className={`${inputClass} uppercase`} value={pair} maxLength={20} onChange={(e) => setPair(e.target.value)} />
          </Field>
          <Field label="Setup (optional)">
            <input className={inputClass} value={setup} maxLength={24} placeholder="ORB, VWAP…" onChange={(e) => setSetup(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Invalidation — where you're wrong">
            <input className={inputClass} inputMode="decimal" value={inv} placeholder="e.g. 1.0840" onChange={(e) => setInv(e.target.value)} />
          </Field>
          <Field label="Target">
            <input className={inputClass} inputMode="decimal" value={target} placeholder="e.g. 1.0910" onChange={(e) => setTarget(e.target.value)} />
          </Field>
        </div>
        <Field label="What would make you wrong? (optional)" hint="One sentence, in your own words.">
          <textarea className={`${inputClass} min-h-20`} value={why} maxLength={280} placeholder="If price closes back below the range, the idea is dead." onChange={(e) => setWhy(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
