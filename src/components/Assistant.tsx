import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Send, Sparkles, X } from "lucide-react";
import { answerQuestion, currentInsight, type AssistantAction, type Reply } from "../lib/assistant";
import { onCompanion } from "../lib/companion";
import { dayKey } from "../lib/date";
import { ringsFor, vibeFor } from "../lib/discipline";
import { getData, useData } from "../lib/store";
import type { Tab } from "../types";
import { cn } from "../utils/cn";
import { useActions, useNow } from "./actions";
import { CompanionCanvas, type CompanionAction, type CompanionEmotion } from "./CompanionCanvas";

interface Msg {
  id: number;
  from: "companion" | "user";
  text: string;
  actions?: AssistantAction[];
}

const POS_KEY = "rprotocol:companion:pos";
const SEEN_KEY = "rprotocol:companion:seen";

interface Pos {
  x: number;
  y: number;
}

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

const SIZE = 132;

const ACTIONS: Record<string, string[]> = {
  neutral: ["what's next?", "my state", "open journal"],
  happy: ["what's next?", "streak", "tips"],
  wow: ["my state", "breathe", "stats"],
  alert: ["my state", "breathe", "limits"],
  think: ["tips", "streak", "today"],
  sleepy: ["what's next?", "today", "streak"],
};

export function Assistant({ tab }: { tab: Tab }) {
  const data = useData();
  const actions = useActions();
  const now = useNow(30_000);
  const vibe = useMemo(() => vibeFor(data, now), [data, now]);

  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState(false);
  const [pos, setPos] = useState<Pos | null>(() => loadPos());
  const [drag, setDrag] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [emotion, setEmotion] = useState<CompanionEmotion>("neutral");
  const [action, setAction] = useState<CompanionAction>("none");
  const [actionKey, setActionKey] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  const [looking, setLooking] = useState(0);

  const idRef = useRef(1);
  const bubbleTimer = useRef<number | null>(null);
  const emoTimer = useRef<number | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const play = useCallback((a: CompanionAction) => {
    setAction(a);
    setActionKey((k) => k + 1);
  }, []);

  const say = useCallback((text: string, ms = 5200) => {
    setBubble(text);
    if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const flashEmotion = useCallback((e: CompanionEmotion, ms = 2200) => {
    setEmotion(e);
    if (emoTimer.current) window.clearTimeout(emoTimer.current);
    emoTimer.current = window.setTimeout(() => setEmotion("neutral"), ms);
  }, []);

  // Ambient tell: the orb's mood shifts with your state.
  useEffect(() => {
    if (vibe.vibe === "heated") setEmotion("alert");
    else if (vibe.vibe === "cooling") setEmotion("sleepy");
    else if (vibe.vibe === "stop") setEmotion("alert");
    else if (vibe.vibe === "locked") setEmotion("happy");
    else setEmotion("neutral");
  }, [vibe.vibe]);

  const greeting = useCallback((): Msg => {
    const insight = currentInsight(data, now);
    const name = data.profile?.name?.split(" ")[0];
    const hello = name ? `Hey ${name} — I'm Orb.` : "Hey — I'm Orb.";
    return {
      id: idRef.current++,
      from: "companion",
      text: insight ? `${hello} ${insight.text}` : `${hello} Ask me about your day, your state, or your rules — or tap a suggestion below.`,
      actions: insight?.actions,
    };
  }, [data, now]);

  const openChat = useCallback(() => {
    setOpen(false);
    setChat(true);
    setMsgs((m) => (m.length ? m : [greeting()]));
    play("wave");
  }, [greeting, play]);

  // First time seen: wave hello and leave a note.
  useEffect(() => {
    if (seen) return;
    const t = window.setTimeout(() => {
      setSeen(true);
      localStorage.setItem(SEEN_KEY, "1");
      play("wave");
      const name = data.profile?.name?.split(" ")[0];
      say(
        name
          ? `Hey ${name} — I'm Orb, your Ritual companion. Tap me anytime.`
          : "Hey — I'm Orb, your Ritual companion. Tap me anytime.",
        7000,
      );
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
        case "sheet": {
          if (a.sheet === "rule") actions.open({ type: "rule", ruleId: a.ruleId! });
          else if (a.sheet === "rehearse") actions.open({ type: "rehearse" });
          else if (a.sheet === "trade") actions.open({ type: "trade" });
          else if (a.sheet === "gate") actions.open({ type: "gate" });
          else if (a.sheet === "vibe") actions.open({ type: "vibe" });
          else if (a.sheet === "samples") actions.open({ type: "samples" });
          else if (a.sheet === "calculator") actions.open({ type: "calculator" });
          break;
        }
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
          setChat(false);
          break;
      }
      setChat(false);
    },
    [actions],
  );

  const send = useCallback(
    (text: string) => {
      const q = text.trim();
      if (!q) return;
      setMsgs((m) => [...m, { id: idRef.current++, from: "user", text: q }]);
      setInput("");
      setTyping(true);
      setEmotion("think");
      play("bounce");
      window.setTimeout(() => {
        const reply: Reply = answerQuestion(q, { data: getData(), now: Date.now(), tab });
        setMsgs((m) => [...m, { id: idRef.current++, from: "companion", text: reply.text, actions: reply.actions }]);
        setTyping(false);
        setEmotion("neutral");
        play("hop");
      }, 380);
    },
    [tab, play],
  );

  // React to companion events from elsewhere in the app.
  useEffect(() => {
    const offAction = onCompanion("action", (a) => runAction(a));
    const offCelebrate = onCompanion("celebrate", (detail) => {
      flashEmotion("happy", 2600);
      play("hop");
      say(detail.label || "Nice.", 3800);
    });
    const offPoke = onCompanion("poke", () => {
      flashEmotion("wow", 1800);
      play("poke");
    });
    const offOpen = onCompanion("open", () => openChat());
    return () => {
      offAction();
      offCelebrate();
      offPoke();
      offOpen();
    };
  }, [runAction, flashEmotion, play, say, openChat]);

  useEffect(() => {
    if (chat) document.getElementById("companion-input")?.focus();
  }, [chat]);

  useEffect(() => {
    if (!chat && !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChat(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat, open]);

  // While the bubble is open, Orbit idles beside it; tap anywhere to dismiss.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const t = window.setTimeout(() => window.addEventListener("pointerdown", close), 60);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", close);
    };
  }, [open]);

  // ── Drag ────────────────────────────────────────────────────
  const dragRef = useRef<{ dx: number; dy: number; moved: boolean; sx: number; sy: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, moved: false, sx: e.clientX, sy: e.clientY };
    setDrag(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
    const x = clamp(e.clientX - d.dx, 4, window.innerWidth - SIZE - 4);
    const y = clamp(e.clientY - d.dy, 4, window.innerHeight - SIZE - 4);
    setPos({ x, y });
  };
  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(false);
    if (pos) savePos(pos);
    if (d && !d.moved) {
      if (chat) return;
      if (open) openChat();
      else {
        setOpen(true);
        setBubble(null);
        flashEmotion("happy", 1500);
        play("bounce");
      }
    }
  };

  // Subtle parallax: the orb's eyes follow the pointer a little.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const cx = pos ? pos.x + SIZE / 2 : window.innerWidth - 90;
      const dx = (e.clientX - cx) / 320;
      setLooking(clamp(Math.round(dx * 10) / 10, -1, 1));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [pos]);

  // Greeting line reflects the current state.
  const greetLine = () => {
    const name = data.profile?.name?.split(" ")[0];
    const hi = name ? `Hey ${name}` : "Hey";
    switch (vibe.vibe) {
      case "heated":
        return "Whoa — you're heating up. Want to breathe for a second?";
      case "stop":
        return "You've hit your stop. Today is done — I'll keep watch.";
      case "cooling":
        return "Cooling down. Keep it slow — I'm right here.";
      case "locked":
        return "Locked in. That's how it's done.";
      default:
        return `${hi} — I'm Orb. Tap to chat, or drag me anywhere.`;
    }
  };

  // Fixed anchor: bottom-right, above the tab bar on mobile.
  const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;
  const safeBottom = typeof window !== "undefined" ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom")) || 0 : 0;
  const anchor = { right: 10, bottom: (isMobile ? 102 : 22) + safeBottom };

  const place = (w: number, h: number) => {
    if (!pos) {
      return { right: anchor.right, bottom: anchor.bottom } as React.CSSProperties;
    }
    const x = clamp(pos.x + SIZE - w, 8, window.innerWidth - w - 8);
    const y = clamp(pos.y - h - 10, 8, window.innerHeight - h - 8);
    return { left: x, top: y } as React.CSSProperties;
  };

  const tailStyle = () => {
    if (!pos) return { right: `${anchor.right + SIZE / 2 - 12}px` } as React.CSSProperties;
    const left = clamp(pos.x + SIZE - 290, 8, window.innerWidth - 298);
    const orbCenterX = pos.x + SIZE / 2;
    return { left: `${orbCenterX - left - 6}px` } as React.CSSProperties;
  };

  // Everything that exists is a live companion.
  return (
    <>
      <button
        type="button"
        aria-label="Orb — your Ritual companion"
        aria-expanded={open || chat}
        onClick={() => {
          if (dragRef.current) return;
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setDrag(false);
        }}
        style={pos ? { left: pos.x, top: pos.y } : { right: anchor.right, bottom: anchor.bottom }}
        className={cn(
          "fixed z-50 flex touch-none select-none flex-col items-center",
          drag ? "cursor-grabbing" : "cursor-grab",
          "transition-transform duration-200 active:scale-95",
        )}
      >
        <span className="relative block" style={{ width: SIZE, height: SIZE }}>
          <CompanionCanvas vibe={vibe.vibe} emotion={emotion} action={action} actionKey={actionKey} size={SIZE} looking={looking} />
        </span>
        {/* live name plate — shows it's a "he", with a pulse dot */}
        <span className="-mt-3 flex items-center gap-1.5 rounded-full border border-line bg-solid/80 px-2.5 py-1 text-[11px] font-bold shadow-lg backdrop-blur">
          <span className="relative flex h-1.5 w-1.5">
            <span className={cn("absolute inline-flex h-full w-full rounded-full bg-accent opacity-75", !drag && "animate-ping")} />
            <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", vibe.vibe === "stop" ? "bg-[#ff1f4b]" : vibe.vibe === "heated" ? "bg-[#ff6a13]" : "bg-accent")} />
          </span>
          Orb · {vibe.vibe === "stop" ? "Stop" : vibe.vibe === "heated" ? "Heating up" : vibe.vibe === "locked" ? "Locked in" : vibe.vibe === "cooling" ? "Cooling" : "Calm"}
        </span>
      </button>

      {/* Bubble popover */}
      {open && !chat && (
        <div
          role="dialog"
          aria-label="Orb"
          style={place(290, 300)}
          onPointerDown={(e) => e.stopPropagation()}
          className="animate-rise fixed z-[56] w-[min(20rem,calc(100vw-1.5rem))]"
        >
          <div className="glass relative overflow-hidden rounded-[26px] !bg-solid/95 p-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-strong">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug">{bubble || greetLine()}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {vibe.label} · {ringsSummary(data, now)}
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
              {ACTIONS[emotion].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setChat(true);
                    const reply = answerQuestion(q, { data: getData(), now: Date.now(), tab });
                    setMsgs((m) => [...(m.length ? m : [greeting()]), { id: idRef.current++, from: "user", text: q }, { id: idRef.current++, from: "companion", text: reply.text, actions: reply.actions }]);
                    play("hop");
                  }}
                  className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold transition hover:bg-accent-soft active:scale-95"
                >
                  {q}
                </button>
              ))}
              <button
                type="button"
                onClick={openChat}
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-bg"
              >
                Ask me <ArrowUp className="h-3 w-3 rotate-45" />
              </button>
            </div>
          </div>
          {/* tail */}
          <span aria-hidden style={tailStyle()} className="absolute -bottom-1.5 h-3 w-3 rotate-45 rounded-[3px] border-b border-r border-line bg-solid" />
        </div>
      )}

      {/* Full conversation */}
      {chat && (
        <div
          role="dialog"
          aria-label="Orb — Ritual companion"
          style={place(380, 520)}
          className="glass fixed z-[56] flex max-h-[min(72dvh,32rem)] w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[28px] !bg-solid/95 shadow-2xl"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface-2">
              <CompanionCanvas vibe={vibe.vibe} emotion={emotion} action={action} actionKey={actionKey} size={44} looking={0} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-extrabold leading-none tracking-tight">Orb</p>
              <p className="mt-0.5 truncate text-[11px] text-muted">Your Ritual companion · {vibe.label.toLowerCase()}</p>
            </div>
            <button type="button" aria-label="Close chat" onClick={() => setChat(false)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {msgs.map((m) => (
              <div key={m.id} className={cn("flex", m.from === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-snug",
                    m.from === "user" ? "bg-ink text-bg" : "bg-surface-2 text-ink",
                  )}
                >
                  <p>{m.text}</p>
                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.actions.map((a) => (
                        <button
                          key={a.label}
                          type="button"
                          onClick={() => {
                            if (a.kind === "dismiss") return setChat(false);
                            runAction(a);
                          }}
                          className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-ink transition active:scale-95"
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
                <div className="flex items-center gap-1 rounded-2xl bg-surface-2 px-3.5 py-2.5">
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </div>
            )}
          </div>

          <form
            className="flex items-center gap-2 border-t border-line p-2.5"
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
              className="min-h-11 flex-1 rounded-full bg-surface-2 px-4 text-sm text-ink outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              aria-label="Send"
              className="btn-glow grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-95 disabled:opacity-40"
              disabled={!input.trim()}
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}

function ringsSummary(data: ReturnType<typeof getData>, now: number) {
  const r = ringsFor(data, dayKey(now), new Date(now));
  return `score ${r.score} · ${r.mindLabel}`;
}
