import { useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { RULES } from "../data/rules";
import { loadDemo } from "../lib/demo";
import { fmtR } from "../lib/protocol";
import { sfx } from "../lib/sound";
import { setOnboarded, setSettings, useData, writeRule } from "../lib/store";
import { useActions } from "./actions";
import { Button, Field, inputClass } from "./ui";

const PAD = [
  { r: -1, label: "−1", tone: "from-[#ff5d7e] to-[#e8103f] text-white" },
  { r: 0, label: "BE", tone: "from-[#8f87a5] to-[#5d5672] text-white" },
  { r: 1, label: "+1", tone: "from-[#7dffce] to-[#2ee6a0] text-[#022818]" },
  { r: 2, label: "+2", tone: "from-[#3ef0b0] to-[#12c9c0] text-[#022818]" },
  { r: 3, label: "+3", tone: "from-[#45e3ff] to-[#6d8bff] text-[#04103a]" },
];

const RULE = RULES[0];

/** First run: limits, one rule in your own words, one trade. Under a minute. */
export function Onboarding() {
  const data = useData();
  const actions = useActions();
  const [step, setStep] = useState(0);
  const [s, setS] = useState({
    maxTrades: data.settings.maxTrades,
    maxLossR: data.settings.maxLossR,
    targetR: data.settings.targetR,
    sessionStart: data.settings.sessionStart,
    sessionEnd: data.settings.sessionEnd,
  });
  const [text, setText] = useState("");
  const [logged, setLogged] = useState(false);

  const finish = () => {
    setOnboarded(true);
    actions.close();
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Getting started" className="fixed inset-0 z-[45] flex flex-col overflow-y-auto bg-bg px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex items-center gap-2">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-gradient-to-r from-[#ffd76b] to-[#ff5c93]" : "bg-surface-2"}`} />
          ))}
        </div>

        {step === 0 && (
          <div className="mt-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">Step 1 of 3 · your limits</p>
            <h2 className="mt-2 font-display text-4xl font-extrabold leading-[1] tracking-tight">
              Where does the day <span className="serif text-gradient">stop?</span>
            </h2>
            <p className="mt-2 text-sm text-muted">These are the circuit breakers. When one trips, the app tells you to walk away.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Field label="Max trades a day">
                <input type="number" min={1} className={inputClass} value={s.maxTrades} onChange={(e) => setS({ ...s, maxTrades: Math.max(1, Number(e.target.value) || 1) })} />
              </Field>
              <Field label="Losses in a row">
                <input type="number" min={1} className={inputClass} value={data.settings.maxConsecLosses} onChange={(e) => setSettings({ maxConsecLosses: Math.max(1, Number(e.target.value) || 1) })} />
              </Field>
              <Field label="Daily loss limit (−R)">
                <input type="number" min={0.25} step={0.25} className={inputClass} value={s.maxLossR} onChange={(e) => setS({ ...s, maxLossR: Math.max(0.25, Number(e.target.value) || 1) })} />
              </Field>
              <Field label="Daily target (+R)">
                <input type="number" min={0.25} step={0.25} className={inputClass} value={s.targetR} onChange={(e) => setS({ ...s, targetR: Math.max(0.25, Number(e.target.value) || 1) })} />
              </Field>
              <Field label="Session starts">
                <input type="time" className={inputClass} value={s.sessionStart} onChange={(e) => setS({ ...s, sessionStart: e.target.value || s.sessionStart })} />
              </Field>
              <Field label="Session ends">
                <input type="time" className={inputClass} value={s.sessionEnd} onChange={(e) => setS({ ...s, sessionEnd: e.target.value || s.sessionEnd })} />
              </Field>
            </div>
            <Button
              variant="primary"
              size="xl"
              className="mt-6 w-full"
              onClick={() => {
                setSettings({ maxTrades: s.maxTrades, maxLossR: s.maxLossR, targetR: s.targetR, sessionStart: s.sessionStart, sessionEnd: s.sessionEnd });
                sfx.commit();
                setStep(1);
              }}
            >
              Continue <ArrowRight className="h-5 w-5" />
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="mt-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">Step 2 of 3 · one rule</p>
            <h2 className="mt-2 font-display text-4xl font-extrabold leading-[1] tracking-tight">
              Your first rule, in <span className="serif text-gradient">your words.</span>
            </h2>
            <p className="mt-2 text-sm text-muted">{RULE.question}</p>
            <textarea
              className={`${inputClass} mt-4 min-h-32 text-base`}
              placeholder="Write it the way you'd say it to a friend."
              value={text}
              maxLength={240}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
            <p className="mt-1 text-xs text-muted">{RULE.title} · you can rewrite it any time.</p>
            <Button
              variant="primary"
              size="xl"
              className="mt-5 w-full"
              disabled={!text.trim()}
              onClick={() => {
                writeRule(RULE.id, text);
                sfx.success();
                setStep(2);
              }}
            >
              Save my first rule <ArrowRight className="h-5 w-5" />
            </Button>
            <button type="button" className="mx-auto mt-3 block text-sm font-semibold text-muted" onClick={() => setStep(2)}>
              I'll write it later
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="mt-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">Step 3 of 3 · one trade</p>
            <h2 className="mt-2 font-display text-4xl font-extrabold leading-[1] tracking-tight">
              Log one trade. <span className="serif text-gradient">Or bring your history.</span>
            </h2>
            <p className="mt-2 text-sm text-muted">Tap the result in R. Or import your last trades from your broker — the mirror gets sharper with history.</p>
            <div className="mt-3 flex items-start gap-2 rounded-2xl border border-line bg-surface-2/60 px-3 py-2.5 text-xs text-muted">
              <span aria-hidden className="mt-0.5 shrink-0 rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-strong">What is R?</span>
              <span>
                <b className="text-ink">R is your risk unit.</b> If you risk $100 and the trade makes $200, that is <b className="text-ink">+2R</b>. If it loses $100, that is <b className="text-ink">−1R</b>. Everything here is measured in R, so trades of any size compare honestly.
              </span>
            </div>
            <div className="mt-4 grid grid-cols-6 gap-1.5">
              {PAD.map((p) => (
                <button
                  key={p.r}
                  type="button"
                  aria-label={`Log ${fmtR(p.r)}`}
                  onClick={() => {
                    sfx.tap();
                    actions.logTrade(p.r);
                    setLogged(true);
                  }}
                  className={`h-16 rounded-[20px] bg-gradient-to-b font-display text-xl font-extrabold tabular-nums shadow-lg transition active:scale-90 ${p.tone}`}
                >
                  {p.label}
                </button>
              ))}
              <button type="button" onClick={() => actions.open({ type: "trade" })} className="grid h-16 place-items-center rounded-[20px] border border-line bg-surface-2 text-muted" aria-label="Full form">
                ···
              </button>
            </div>
            {logged && <p className="mt-2 text-center text-sm font-semibold text-good">Logged. Answer the plan question, then come back and finish.</p>}
            <div className="mt-4 grid gap-2">
              <Button size="lg" onClick={() => actions.open({ type: "import" })}>
                <Sparkles className="h-4 w-4 text-accent" /> Import trades from a CSV
              </Button>
              <Button
                size="lg"
                onClick={() => {
                  loadDemo();
                  finish();
                }}
              >
                Explore with demo data
              </Button>
            </div>
            <Button variant="primary" size="xl" className="mt-4 w-full" onClick={finish}>
              {logged ? "Finish" : "Skip for now"} <ArrowRight className="h-5 w-5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
