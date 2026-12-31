import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useActions, useNow } from "./components/actions";
import { ActionsProvider } from "./components/AppActions";
import { Assistant } from "./components/Assistant";
import { FocusMode } from "./components/FocusMode";
import { Onboarding } from "./components/Onboarding";
import { Shell } from "./components/Shell";
import { reminders } from "./data/notifications";
import { isUnlocked, markUnlocked } from "./lib/auth";
import { dayKey, fromKey, minutesOfDay } from "./lib/date";
import { hasDemo } from "./lib/demo";
import { vibeFor } from "./lib/discipline";
import { freshMilestones } from "./lib/milestones";
import { notify } from "./lib/pwa";
import { chainStreak, evaluateLimits, showedUp, tradesOn } from "./lib/protocol";
import { rollReward, stopRespectedReward } from "./lib/rewards";
import { STORAGE_KEY, finishCooldown, getData, markMilestones, recordOpen, sanitizeData, update, useData } from "./lib/store";
import { Journal, type JournalFilter } from "./screens/Journal";
import { Playbook } from "./screens/Playbook";
import { MarketPulse } from "./screens/Market";
import { Settings } from "./screens/Settings";
import { SignIn } from "./screens/SignIn";
import { Stats } from "./screens/Stats";
import { Today } from "./screens/Today";
import type { Tab, ThemePref } from "./types";

const TABS: Tab[] = ["today", "market", "playbook", "journal", "stats", "settings"];
const readTab = (): Tab => {
  const t = window.location.hash.replace(/^#\/?/, "") as Tab;
  return TABS.includes(t) ? t : "today";
};

function useTheme(theme: ThemePref) {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#08060f" : "#faf5ef");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

/** The living backdrop: aurora colours follow your state of mind. */
function Ambient() {
  const data = useData();
  const now = useNow(data.cooldown ? 1000 : 30_000);
  const { vibe } = vibeFor(data, now);
  useEffect(() => {
    document.documentElement.dataset.vibe = data.profile ? vibe : "calm";
  }, [vibe, data.profile]);
  return (
    <>
      <div className="aurora" aria-hidden>
        <i />
        <i />
        <i />
        <div className="grain" />
      </div>
    </>
  );
}

export default function App() {
  const data = useData();
  const [tab, setTab] = useState<Tab>(readTab);
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const [filter, setFilter] = useState<JournalFilter>("all");
  const [focus, setFocus] = useState(false);
  useTheme(data.settings.theme);

  useEffect(() => {
    const onHash = () => {
      const apply = () => {
        setTab(readTab());
        window.scrollTo(0, 0);
      };
      if (document.startViewTransition) document.startViewTransition(() => flushSync(apply));
      else apply();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((t: Tab) => {
    window.location.hash = `/${t}`;
  }, []);

  // A "To review" deep link shouldn't stick after leaving the journal.
  useEffect(() => {
    if (tab !== "journal") setFilter("all");
  }, [tab]);

  const unlock = useCallback(() => setUnlocked(true), []);
  const lock = useCallback(() => {
    markUnlocked(false);
    setUnlocked(false);
  }, []);
  const review = () => {
    setFilter("review");
    go("journal");
  };

  const signedIn = Boolean(data.profile) && (!data.profile?.passHash || unlocked);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [signedIn]);

  return (
    <>
      <Ambient />
      <ActionsProvider key={signedIn ? "in" : "out"} go={go}>
        {!signedIn ? (
          <SignIn onDone={unlock} />
        ) : (
          <>
            <Background />
            <Migration />
            <Shell tab={tab} go={go} onLock={lock}>
              {tab === "today" && <Today onReview={review} onFocus={() => setFocus(true)} />}
              {tab === "market" && <MarketWithGate />}
              {tab === "playbook" && <Playbook />}
              {tab === "journal" && <Journal filter={filter} setFilter={setFilter} />}
              {tab === "stats" && <Stats onReview={review} />}
              {tab === "settings" && <Settings onLock={lock} />}
            </Shell>
            <Assistant tab={tab} />
            <Milestones />
            <Shortcuts onFocus={() => setFocus(true)} />
            {focus && <FocusMode onClose={() => setFocus(false)} />}
            {data.onboarded === false && <Onboarding />}
          </>
        )}
      </ActionsProvider>
    </>
  );
}

/** App-wide effects: launch bookkeeping, cooldown completion, reminders, deep links. */
function Background() {
  const data = useData();
  const actions = useActions();

  useEffect(() => {
    recordOpen();
    actions.reward(stopRespectedReward());

    // Home-screen shortcuts: ?action=gate | rehearse | log | breathe
    const action = new URLSearchParams(window.location.search).get("action");
    if (action) {
      if (action === "news") actions.go("market");
      if (action === "log") actions.open({ type: "quicklog" });
      if (action === "rehearse") actions.open({ type: "rehearse" });
      if (action === "gate") actions.open({ type: "gate" });
      if (action === "urge") actions.open({ type: "urge" });
      if (action === "breathe") actions.breathe();
      const next = window.location.pathname + (action === "news" ? "#/market" : window.location.hash);
      window.history.replaceState(null, "", next);
    }
  }, [actions]);

  // Coming back after three days or more: a welcome, not a lecture.
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    const today = dayKey();
    const prior = Object.keys(getData().opens)
      .filter((k) => k < today)
      .sort();
    if (!prior.length) return;
    const gap = Math.round((fromKey(today).getTime() - fromKey(prior[prior.length - 1]).getTime()) / 86_400_000);
    if (gap >= 3) actions.open({ type: "comeback", days: gap });
  }, [actions]);

  const endsAt = data.cooldown?.endsAt;
  useEffect(() => {
    if (!endsAt) return;
    const done = () => {
      if (getData().cooldown?.endsAt !== endsAt) return;
      finishCooldown();
      navigator.vibrate?.([120, 60, 120]);
      actions.toast("Cooldown done. Still want it back?", { label: "Run The Gate", run: () => actions.open({ type: "gate" }) });
      const { settings } = getData();
      if (document.hidden && settings.notifications) {
        void notify(`${settings.cooldownMin} minutes done.`, "Still want it back? That's revenge talking. Run The Gate first.", "rp-cooldown");
      }
      actions.reward(rollReward("cooldown"));
    };
    const t = setTimeout(done, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(t);
  }, [endsAt, actions]);

  const notifications = data.settings.notifications;
  useEffect(() => {
    if (!notifications) return;
    const KEY = "rprotocol:fired";
    const tick = () => {
      const d = getData();
      const now = new Date();
      const today = dayKey(now);
      const weekday = now.getDay();
      const weekend = weekday === 0 || weekday === 6;
      if (weekend && d.settings.weekendsOff) return;
      const mins = minutesOfDay(now);
      let fired: { day?: string; ids?: string[] } = {};
      try {
        fired = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      } catch {
        /* start fresh */
      }
      const ids = fired.day === today ? (fired.ids ?? []) : [];
      const stopped = evaluateLimits(tradesOn(d, today), d.settings).tripped;
      const due = reminders(d)
        .filter((r) => r.days.includes(weekday))
        .filter((r) => mins >= r.minutes && mins < r.minutes + 10 && !ids.includes(r.id))
        .filter((r) => !(stopped && (r.id === "pre" || r.id === "mid")))
        .map((r) => ({ id: r.id as string, title: r.title, body: r.body }));
      const chain = chainStreak(d);
      if (mins >= 20 * 60 && mins < 20 * 60 + 10 && chain > 0 && !showedUp(d, today) && !ids.includes("chain")) {
        due.push({ id: "chain", title: `Your ${chain}-day chain ends at midnight.`, body: "One rule rehearsed keeps it. Ten seconds." });
      }
      if (!due.length) return;
      due.forEach((n) => void notify(n.title, n.body, `rp-${n.id}`));
      localStorage.setItem(KEY, JSON.stringify({ day: today, ids: [...ids, ...due.map((n) => n.id)] }));
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [notifications]);

  return null;
}

/** Celebrates identity moments once each, in the order they were earned. */
function Milestones() {
  const data = useData();
  const actions = useActions();
  useEffect(() => {
    if (hasDemo(data)) return;
    const fresh = freshMilestones(data);
    if (!fresh.length) return;
    markMilestones(fresh.map((m) => m.id));
    fresh.forEach((m, i) => {
      window.setTimeout(() => actions.toast(`${m.label} — ${m.body}`), i * 1400);
    });
  }, [data, actions]);
  return null;
}

/** Keyboard-first: G gate · L log · N new trade · U urge · B breathe · R rehearse · W letter · F focus · C market */
function MarketWithGate() {
  const actions = useActions();
  return <MarketPulse onGate={() => actions.open({ type: "gate" })} />;
}

function Shortcuts({ onFocus }: { onFocus: () => void }) {
  const actions = useActions();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (k === "g") actions.open({ type: "gate" });
      else if (k === "l") actions.open({ type: "quicklog" });
      else if (k === "n") actions.open({ type: "trade" });
      else if (k === "u") actions.open({ type: "urge" });
      else if (k === "b") actions.breathe();
      else if (k === "r") actions.open({ type: "rehearse" });
      else if (k === "w") actions.open({ type: "letter" });
      else if (k === "f") onFocus();
      else if (k === "c") actions.go("market");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, onFocus]);
  return null;
}

/** Ask before restoring an existing on-device Ritual dataset into this app. */
function Migration() {
  const actions = useActions();
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const raw = localStorage.getItem("rprotocol:v1");
    if (!raw || localStorage.getItem(`${STORAGE_KEY}:migrated`) === raw) return;
    let original: ReturnType<typeof sanitizeData>;
    try { original = sanitizeData(JSON.parse(raw)); } catch { return; }
    if (!original.profile || !original.trades.length) return;
    actions.confirm({
      title: "Import your original Ritual?",
      body: `Your original stays untouched. This app can add ${original.trades.length} on-device trades. Existing trades aren't replaced, and you can import again later.`,
      confirmLabel: "Add original trades",
      onConfirm: () => {
        const next = getData();
        const merged = sanitizeData({ ...next, trades: [...next.trades, ...original.trades.map(t => ({ ...t, id: `import-${t.id}` }))], rules: { ...original.rules, ...next.rules }, settings: next.settings, days: { ...original.days, ...next.days }, urges: [...next.urges, ...original.urges], gates: [...next.gates, ...original.gates], checkins: [...next.checkins, ...original.checkins], opens: { ...original.opens, ...next.opens }, cooldown: next.cooldown, freezes: [...new Set([...next.freezes, ...original.freezes])] });
        const originalTrades = new Set(original.trades.map(t => `import-${t.id}`));
        update(() => merged);
        const after = getData();
        if (![...originalTrades].every(id => after.trades.some(t => t.id === id))) { actions.toast("Import couldn't save. Your original is untouched."); return; }
        actions.toast(`Added ${original.trades.length} original trades`);
        try { localStorage.setItem(`${STORAGE_KEY}:migrated`, raw); } catch { /* don't repeat the import while the original is still in storage */ }
      },
    });
  }, [actions]);
  return null;
}
