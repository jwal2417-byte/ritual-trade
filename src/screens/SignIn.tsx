import { useEffect, useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { useActions } from "../components/actions";
import { Logo } from "../components/Logo";
import { Orb } from "../components/Orb";
import { Button, inputClass } from "../components/ui";
import { withPasscode } from "../lib/auth";
import type { Vibe } from "../lib/discipline";
import { loadDemo } from "../lib/demo";
import { restoreBackup } from "../lib/files";
import { getData, setOnboarded, setProfile } from "../lib/store";
import type { Profile } from "../types";

export function SignIn({ onDone }: { onDone: () => void }) {
  // No passcode and no sign-in lock: the welcome screen is the only entry point.
  return <Welcome onDone={onDone} />;
}

function Frame({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <div className="relative flex flex-1 flex-col items-center justify-center py-2 text-center">{children}</div>
      <div className="pb-safe relative">{footer}</div>
    </main>
  );
}

const MOODS: [Vibe, string][] = [
  ["calm", "Calm"],
  ["heated", "Heating up"],
  ["stop", "Stop"],
  ["cooling", "Cooling down"],
  ["locked", "Locked in"],
];

const FEATURES = ["◎ Discipline rings", "⚖️ The Gate", "📥 Broker import", "🌊 Urge button", "👻 Ghost trader", "✉️ Weekly letter", "🧬 Trader DNA", "🕒 Market clock"];

function Welcome({ onDone }: { onDone: () => void }) {
  const actions = useActions();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setMood((m) => (m + 1) % MOODS.length), 2600);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.vibe = MOODS[mood][0];
  }, [mood]);

  const create = async (demo: boolean) => {
    setBusy(true);
    const base: Profile = { name: name.trim() || "Trader", createdAt: Date.now() };
    const profile = await withPasscode(base, null);
    setProfile(profile);
    if (demo) loadDemo();
    else setOnboarded(false);
    onDone();
  };

  return (
    <Frame
      footer={
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create(false);
          }}
          className="glass space-y-2.5 rounded-[30px] p-3.5"
        >
          <input className={inputClass} placeholder="Your name (Trader)" aria-label="Your name" value={name} maxLength={30} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="primary" size="xl" className="w-full" disabled={busy}>
            Start my protocol
          </Button>
          <div className="flex gap-2">
            <Button size="md" className="min-h-12 flex-1" disabled={busy} onClick={() => void create(true)}>
              <Sparkles className="h-4 w-4 text-accent" /> Try with demo data
            </Button>
            <label className="inline-flex min-h-12 cursor-pointer items-center rounded-full bg-surface-2 px-4 text-sm font-semibold hover:brightness-110">
              Restore
              <span className="sr-only"> a backup</span>
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void restoreBackup(file).then(async (res) => {
                    if (!res.ok) return actions.toast(res.error);
                    if (!getData().profile) setProfile(await withPasscode({ name: name.trim() || "Trader", createdAt: Date.now() }, null));
                    else if (getData().profile?.passHash) setProfile(await withPasscode(getData().profile!, null));
                    onDone();
                  });
                }}
              />
            </label>
          </div>
        </form>
      }
    >
      <div className="relative">
        <Orb vibe={MOODS[mood][0]} size={168} />
      </div>
      <span key={mood} className="animate-pop glass mt-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold">
        {MOODS[mood][1]}
      </span>
      <p className="animate-rise mt-1 flex items-center gap-2 font-display text-base font-extrabold">
        <Logo className="h-6 w-6" /> Ritual
      </p>
      <h1 className="animate-rise mt-1.5 font-display text-[2.35rem] font-extrabold leading-[0.95] tracking-[-0.04em]" style={{ ["--i" as string]: 1 }}>
        Trade your rules,
        <br />
        <span className="serif text-gradient text-[1.15em] tracking-normal">not your mood.</span>
      </h1>
      <p className="animate-rise mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted" style={{ ["--i" as string]: 2 }}>
        No signals · No broker link · No data sold
      </p>
      <div className="no-scrollbar animate-rise relative mt-4 w-screen max-w-md overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]" style={{ ["--i" as string]: 2 }}>
        <ul className="flex w-max animate-[marquee_26s_linear_infinite] gap-2 motion-reduce:animate-none">
          {[...FEATURES, ...FEATURES].map((f, i) => (
            <li key={i} aria-hidden={i >= FEATURES.length} className="glass whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold">
              {f}
            </li>
          ))}
        </ul>
      </div>
    </Frame>
  );
}
