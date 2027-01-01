import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowUp, Send, X } from "lucide-react";
import { currentInsight, smartReply, type AssistantAction, type Reply } from "../lib/assistant";
import { onCompanion } from "../lib/companion";
import { dayKey, fromKey } from "../lib/date";
import { ringsFor, vibeFor } from "../lib/discipline";
import { currentPhase } from "../lib/protocol";
import { orbStage } from "../lib/milestones";
import { getData, useData } from "../lib/store";
import type { Tab } from "../types";
import { cn } from "../utils/cn";
import { useActions, useNow } from "./actions";
import { Companion } from "./Companion";
import { MiniOrb } from "./MiniOrb";
import { MOODS, fidgetMood, idleMood, pokeMood, type Mood } from "../lib/companionLife";
import { type Emotion as Expression } from "./Orb";

interface Msg {
  id: number;
  from: "companion" | "user";
  text: string;
  actions?: AssistantAction[];
}

interface Pos {
  x: number;
  y: number;
}

const POS_KEY = "rprotocol:companion:pos";
const SEEN_KEY = "rprotocol:companion:seen";
const SIZE = 104;
const EDGE = 8;

function loadPos(): Pos | null {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Pos;
    if (typeof p.x === "number" && typeof p.y === "number") return p;
  } catch {
    /* ignore */
  }
  return null;
}

function savePos(p: Pos) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Quick replies offered under the bubble, by mood. */
const CHIPS: Record<Expression, string[]> = {
  neutral: ["what's next?", "my state", "open journal"],
  happy: ["what's next?", "streak", "stats"],
  wow: ["my state", "breathe", "stats"],
  alert: ["my state", "breathe", "limits"],
  think: ["tips", "streak", "today"],
  sleepy: ["what's next?", "today", "streak"],
};

const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

export function Assistant({ tab }: { tab: Tab }) {
  const data = useData();
  const actions = useActions();
  const now = useNow(30_000);
  const vibe = useMemo(() => vibeFor(data, now), [data, now]);

  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState(false);
  const [pos, setPos] = useState<Pos | null>(() => loadPos());
  const [dragging, setDragging] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [expression, setExpression] = useState<Expression>("neutral");
  const [bubble, setBubble] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  // The companion's own life — nothing to do with the app's state.
  const [mood, setMood] = useState<Mood>("calm");
  const [mutter, setMutter] = useState<string | null>(null);
  const moodUntil = useRef(0);
  const nextFidget = useRef(0);
  const lastTouch = useRef(Date.now());

  const idRef = useRef(1);
  const orbRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const bubbleTimer = useRef<number | null>(null);
  const emoTimer = useRef<number | null>(null);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [poke, setPoke] = useState(0);


  const say = useCallback((text: string, ms = 5200) => {
    setBubble(text);
    if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const flash = useCallback((e: Expression, ms = 2200) => {
    setExpression(e);
    if (emoTimer.current) window.clearTimeout(emoTimer.current);
    emoTimer.current = window.setTimeout(() => setExpression("neutral"), ms);
  }, []);

  /** Feel something for a moment, then let it drift back on its own. */
  const feel = useCallback((m: Mood, ms: number) => {
    lastTouch.current = Date.now();
    moodUntil.current = Date.now() + ms;
    setMood(m);
  }, []);

  /** Poked: happy if awake, grumpy if woken up. */
  const nudge = useCallback(() => {
    lastTouch.current = Date.now();
    moodUntil.current = Date.now() + 1700;
    setMood((m) => pokeMood(m));
  }, []);

  // Its own clock: wanders between calm, curious and happy; gets sleepy, then sleeps.
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      if (now < moodUntil.current) return;
      if (chat) {
        setMood(typing ? "thinking" : "chatty");
        return;
      }
      if (open) {
        setMood("happy");
        return;
      }
      const hour = new Date(now).getHours();
      const inSession = currentPhase(getData().settings, new Date(now)) === "in";
      const auto = idleMood(now - lastTouch.current, hour, inSession);
      if (auto) {
        setMood(auto);
        return;
      }
      if (now > nextFidget.current) {
        setMood(fidgetMood(hour, inSession));
        nextFidget.current = now + 2500 + Math.random() * 4500;
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [chat, open, typing]);

  // It remembers how long you've been away.
  const remembered = useRef(false);
  useEffect(() => {
    if (remembered.current) return;
    remembered.current = true;
    const today = dayKey();
    const prior = Object.keys(data.opens)
      .filter((k) => k < today)
      .sort();
    if (!prior.length) return;
    const last = prior[prior.length - 1];
    const gap = Math.round((fromKey(today).getTime() - fromKey(last).getTime()) / 86_400_000);
    if (gap >= 3) {
      setMood("sleepy");
      moodUntil.current = Date.now() + 6000;
      say("oh… you're back.");
    }
  }, [data.opens, say]);

  // Now and then it mutters something to itself.
  useEffect(() => {
    if (open || chat) {
      setMutter(null);
      return;
    }
    const lines = MOODS[mood].mutters;
    if (!lines.length) return;
    let hide = 0;
    const show = window.setTimeout(
      () => {
        if (Math.random() < 0.35) { return; }
        setMutter(lines[Math.floor(Math.random() * lines.length)]);
        hide = window.setTimeout(() => setMutter(null), 2600);
      },
      6000 + Math.random() * 12000,
    );
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
      setMutter(null);
    };
  }, [mood, open, chat]);

  // Ambient: the face follows your state of mind.
  useEffect(() => {
    const base: Record<typeof vibe.vibe, Expression> = { calm: "neutral", locked: "happy", heated: "alert", stop: "alert", cooling: "sleepy" };
    setExpression(base[vibe.vibe]);
  }, [vibe.vibe]);


  const greetLine = useCallback(() => {
    const name = data.profile?.name?.split(" ")[0];
    const hi = name ? `Hey ${name}` : "Hey";
    switch (vibe.vibe) {
      case "heated":
        return "You're heating up. Want to breathe for a second?";
      case "stop":
        return "You've hit your stop. Today is done. I'll keep watch.";
      case "cooling":
        return "Cooling down. Keep it slow. I'm right here.";
      case "locked":
        return "Rings closed. That's how it's done.";
      default:
        return `${hi} — I'm Orb. Tap me to chat, or drag me anywhere.`;
    }
  }, [data.profile?.name, vibe.vibe]);

  const greeting = useCallback((): Msg => {
    const insight = currentInsight(data, now);
    const name = data.profile?.name?.split(" ")[0];
    const hello = name ? `Hey ${name} — I'm Orb.` : "Hey — I'm Orb.";
    return {
      id: idRef.current++,
      from: "companion",
      text: insight ? `${hello} ${insight.text}` : `${hello} Ask me about your day, your state, or your rules. Or tap a suggestion below.`,
      actions: insight?.actions,
    };
  }, [data, now]);

  const measure = useCallback(() => {
    const r = orbRef.current?.getBoundingClientRect();
    if (r) setAnchor(r);
  }, []);

  const openBubble = useCallback(() => {
    measure();
    setChat(false);
    setOpen(true);
    setBubble(null);
    flash("happy", 1500);
  }, [measure, flash]);

  const openChat = useCallback(() => {
    measure();
    setOpen(false);
    setChat(true);
    setMsgs((m) => (m.length ? m : [greeting()]));
    flash("think", 900);
    lastTouch.current = Date.now();
    moodUntil.current = 0;
    setMood("thinking");
  }, [greeting, measure, flash]);

  // First visit: a short hello.
  useEffect(() => {
    if (localStorage.getItem(SEEN_KEY)) return;
    const t = window.setTimeout(() => {
      localStorage.setItem(SEEN_KEY, "1");
      const name = data.profile?.name?.split(" ")[0];
      say(name ? `Hey ${name} — I'm Orb, your Ritual companion. Tap me anytime.` : "Hey — I'm Orb, your Ritual companion. Tap me anytime.", 7000);
    }, 900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runAction = useCallback(
    (a: AssistantAction) => {
      switch (a.kind) {
        case "tab":
          actions.go(a.tab);
          break;
        case "sheet":
          if (a.sheet === "rule") actions.open({ type: "rule", ruleId: a.ruleId! });
          else if (a.sheet === "rehearse") actions.open({ type: "rehearse" });
          else if (a.sheet === "trade") actions.open({ type: "trade" });
          else if (a.sheet === "gate") actions.open({ type: "gate" });
          else if (a.sheet === "vibe") actions.open({ type: "vibe" });
          else if (a.sheet === "samples") actions.open({ type: "samples" });
          else if (a.sheet === "calculator") actions.open({ type: "calculator" });
          else if (a.sheet === "precommit") actions.open({ type: "precommit" });
          else if (a.sheet === "urge") actions.open({ type: "urge" });
          else if (a.sheet === "import") actions.open({ type: "import" });
          else if (a.sheet === "letter") actions.open({ type: "letter" });
          else if (a.sheet === "checkin") actions.open({ type: "checkin" });
          else if (a.sheet === "quicklog") actions.open({ type: "quicklog" });
          break;
        case "breathe":
          actions.breathe();
          break;
        case "palette":
          actions.palette();
          break;
        case "wrapped":
          actions.wrapped();
          break;
        case "dismiss":
          break;
      }
      setChat(false);
    },
    [actions],
  );

  const send = useCallback(
    (text: string) => {
      const q = text.trim();
      if (!q || typing) return;
      setMsgs((m) => [...(m.length ? m : [greeting()]), { id: idRef.current++, from: "user", text: q }]);
      setInput("");
      setTyping(true);
      setExpression("think");
      window.setTimeout(() => {
        const reply: Reply = smartReply(q, { data: getData(), now: Date.now(), tab });
        setMsgs((m) => [...m, { id: idRef.current++, from: "companion", text: reply.text, actions: reply.actions }]);
        setTyping(false);
        setExpression("neutral");
        feel("chatty", 1700);
      }, 420);
    },
    [tab, typing, greeting, data],
  );

  // Keep the newest message in view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, typing]);

  // Focus the input when the chat opens.
  useEffect(() => {
    if (chat) document.getElementById("companion-input")?.focus();
  }, [chat]);

  // React to companion events from elsewhere in the app.
  useEffect(() => {
    const offAction = onCompanion("action", (a) => runAction(a));
    const offCelebrate = onCompanion("celebrate", (detail) => {
      flash("happy", 2600);
      feel("excited", 2600);
      say(detail.label || "Nice.", 3800);
    });
    const offPoke = onCompanion("poke", () => {
      flash("wow", 1800);
      nudge();
      setPoke((k) => k + 1);
    });
    const offOpen = onCompanion("open", () => openChat());
    return () => {
      offAction();
      offCelebrate();
      offPoke();
      offOpen();
    };
  }, [runAction, flash, say, openChat, feel, nudge]);

  // Escape closes whatever is open.
  useEffect(() => {
    if (!chat && !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChat(false);
        setOpen(false);
        orbRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat, open]);

  // Tapping outside the bubble closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (bubbleRef.current?.contains(t) || orbRef.current?.contains(t)) return;
      setOpen(false);
    };
    const t = window.setTimeout(() => window.addEventListener("pointerdown", onDown), 60);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  // ── Drag ────────────────────────────────────────────────────
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(true);
      setOpen(false);
      setChat(false);
    }
    const x = clamp(e.clientX - d.dx, EDGE, window.innerWidth - SIZE - EDGE);
    const y = clamp(e.clientY - d.dy, EDGE, window.innerHeight - SIZE - EDGE);
    setPos({ x, y });
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d?.moved) {
      suppressClick.current = true;
      if (pos) savePos(pos);
    }
  };
  // Persist the position once a drag ends.
  useEffect(() => {
    if (pos && !dragging) savePos(pos);
  }, [pos, dragging]);

  // Click (or Enter/Space on the focused orb): open the bubble, or the chat if the bubble is up.
  const onPipClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (open) openChat();
    else if (chat) setChat(false);
    else {
      openBubble();
      setExpression("happy");
    }
    nudge();
    setPoke((k) => k + 1);
  };

  // ── Placement ───────────────────────────────────────────────
  // On mobile the orb must clear the tab bar, and the action dock when a screen pins one.
  // --action-dock-h is published by the ActionDock, so the orb always sits above it.
  const dockLift = isDesktop() ? 0 : Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--action-dock-h")) || 0;
  const orbStyle: CSSProperties = pos ? { left: pos.x, top: pos.y } : isDesktop() ? { left: 44, bottom: 176 } : { right: 14, bottom: 102 + dockLift };

  /** Position a panel next to the orb: above it if there is room, otherwise below. */
  const placeNear = (w: number, h: number): { style: CSSProperties; above: boolean; tailX: number } => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!anchor) return { style: { right: 14, bottom: 150 }, above: true, tailX: w - 40 };
    const left = clamp(anchor.left + anchor.width / 2 - w / 2, EDGE, vw - w - EDGE);
    const above = anchor.top - h - 14 >= EDGE;
    const top = above ? anchor.top - h - 14 : clamp(anchor.bottom + 14, EDGE, vh - h - EDGE);
    return { style: { left, top }, above, tailX: clamp(anchor.left + anchor.width / 2 - left - 8, 18, w - 34) };
  };

  const bubblePlace = placeNear(320, 200);

  const chatStyle: CSSProperties =
    window.innerWidth < 640
      ? { left: EDGE + 4, right: EDGE + 4, bottom: 96, maxHeight: "min(70dvh, 34rem)" }
      : { ...placeNear(380, 480).style, maxHeight: "min(72dvh, 34rem)" };

  const label = vibe.label;
  const chips = CHIPS[expression];

  return (
    <>
      <button
        ref={orbRef}
        type="button"
        aria-label={`Orb, your Ritual companion. Currently ${MOODS[mood].label.toLowerCase()}. Press to chat.`}
        aria-expanded={open || chat}
        aria-haspopup="dialog"
        style={orbStyle}
        onClick={onPipClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
        className={cn(
          "fixed z-50 flex touch-none select-none flex-col items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent",
          dragging ? "cursor-grabbing" : "cursor-grab",
          "transition-transform duration-200 active:scale-95",
        )}
      >
        {mutter && !open && !chat && (
          <span className="companion-mutter">
            {mutter}
          </span>
        )}
        <span className="relative block" style={{ width: SIZE, height: SIZE }}>
          <Companion mood={mood} size={SIZE} stage={orbStage(data)} />
          {poke > 0 && <PokeRing key={poke} />}
        </span>
        <span className="-mt-2 flex items-center gap-1.5 rounded-full border border-line bg-solid/90 px-2.5 py-1 text-[11px] font-bold shadow-lg backdrop-blur">
          <MiniOrb size={12} color={MOODS[mood].colors[1]} className="orb-puppy" />
          Orb · {MOODS[mood].label}
        </span>
      </button>

      {open && !chat && (
        <div
          ref={bubbleRef}
          role="dialog"
          aria-label="Orb quick answers"
          style={bubblePlace.style}
          className="animate-rise fixed z-[56] w-[min(20rem,calc(100vw-1rem))]"
        >
          <div className="glass relative rounded-[26px] !bg-solid/95 p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2">
                <Companion mood={mood} size={36} light={false} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug">{bubble || greetLine()}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {label} · {scoreLine(data, now)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {chips.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    measure();
                    setOpen(false);
                    setChat(true);
                    const reply = smartReply(q, { data: getData(), now: Date.now(), tab });
                    setMsgs((m) => [
                      ...(m.length ? m : [greeting()]),
                      { id: idRef.current++, from: "user", text: q },
                      { id: idRef.current++, from: "companion", text: reply.text, actions: reply.actions },
                    ]);
                  }}
                  className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold transition hover:bg-accent-soft active:scale-95"
                >
                  {q}
                </button>
              ))}
              <button
                type="button"
                onClick={openChat}
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-bg transition active:scale-95"
              >
                Ask me <ArrowUp className="h-3 w-3 rotate-45" />
              </button>
            </div>
          </div>
          <span
            aria-hidden
            style={{ left: bubblePlace.tailX }}
            className={cn("absolute h-3 w-3 rotate-45 rounded-[3px] border-line bg-solid", bubblePlace.above ? "-bottom-1.5 border-b border-r" : "-top-1.5 border-l border-t")}
          />
        </div>
      )}

      {chat && (
        <div
          role="dialog"
          aria-label="Chat with Orb"
          style={chatStyle}
          className="glass fixed z-[56] flex w-[min(24rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-[28px] !bg-solid/95 shadow-2xl"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2">
              <Companion mood={mood} size={48} light={false} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-extrabold leading-none tracking-tight">Orb</p>
              <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-muted">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                Your Ritual companion · {MOODS[mood].label.toLowerCase()} · AI on-device
              </p>
            </div>
            <button type="button" aria-label="Close chat" onClick={() => setChat(false)} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={logRef} role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {msgs.length === 0 && (
              <p className="text-center text-xs text-muted">Ask Orb about your day, your rules or your state.</p>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={cn("flex", m.from === "user" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm leading-snug", m.from === "user" ? "rounded-br-md bg-ink text-bg" : "rounded-bl-md bg-surface-2 text-ink")}>
                  <p>{m.text}</p>
                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.actions.map((a) => (
                        <button
                          key={a.label}
                          type="button"
                          onClick={() => runAction(a)}
                          className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink transition active:scale-95"
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {typing && (
              <div className="flex justify-start">
                <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-surface-2 px-3.5 py-3" aria-label="Orb is typing">
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-line px-3 pt-2.5">
            {CHIPS[expression].map((q) => (
              <button key={q} type="button" onClick={() => send(q)} className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold transition hover:bg-accent-soft">
                {q}
              </button>
            ))}
          </div>

          <form
            className="flex items-center gap-2 p-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              id="companion-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Orb anything…"
              aria-label="Ask Orb"
              autoComplete="off"
              className="min-h-11 flex-1 rounded-full bg-surface-2 px-4 text-sm text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
            />
            <button
              type="submit"
              aria-label="Send"
              className="btn-glow grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-95 disabled:opacity-40"
              disabled={!input.trim() || typing}
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}

/** A soft ring that pulses outward each time the orb is tapped or poked. */
function PokeRing() {
  return <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent/60" style={{ animation: "ping-soft 0.8s cubic-bezier(0,0,0.2,1) 1" }} />;
}

function scoreLine(data: ReturnType<typeof getData>, now: number) {
  const r = ringsFor(data, dayKey(now), new Date(now));
  return `score ${r.score} · ${r.mindLabel}`;
}
