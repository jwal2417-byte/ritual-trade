import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { answerQuestion, currentInsight, type AssistantAction, type Reply } from "../lib/assistant";
import { vibeFor } from "../lib/discipline";
import { getData, useData } from "../lib/store";
import type { Tab } from "../types";
import { cn } from "../utils/cn";
import { useActions, useNow } from "./actions";
import { Orb } from "./Orb";

interface Msg {
  id: number;
  from: "assistant" | "user";
  text: string;
  actions?: AssistantAction[];
}

const POS_KEY = "rprotocol:assistant:pos";
const DISMISS_KEY = "rprotocol:assistant:dismissed";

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

export function Assistant({ tab }: { tab: Tab }) {
  const data = useData();
  const actions = useActions();
  const now = useNow(30_000);
  const vibe = useMemo(() => vibeFor(data, now), [data, now]);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === "1");
  const [pos, setPos] = useState<Pos | null>(() => loadPos());
  const [drag, setDrag] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const idRef = useRef(1);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // The first thing the assistant says when you open it.
  const hello = useCallback((): Msg => {
    const insight = currentInsight(data, now);
    return {
      id: idRef.current++,
      from: "assistant",
      text: insight ? insight.text : "I'm here. Ask me about your day, your state, or your rules — or tap a suggestion.",
      actions: insight?.actions,
    };
  }, [data, now]);

  const openPanel = useCallback(() => {
    setOpen(true);
    setMsgs((m) => (m.length ? m : [hello()]));
  }, [hello]);

  // Route an action returned by the assistant.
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
          dismiss();
          break;
      }
      setOpen(false);
    },
    [actions],
  );

  const dismiss = useCallback(() => {
    localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
    setOpen(false);
  }, []);

  const send = useCallback(
    (text: string) => {
      const q = text.trim();
      if (!q) return;
      setMsgs((m) => [...m, { id: idRef.current++, from: "user", text: q }]);
      setInput("");
      setTyping(true);
      window.setTimeout(() => {
        const reply: Reply = answerQuestion(q, { data: getData(), now: Date.now(), tab });
        setMsgs((m) => [...m, { id: idRef.current++, from: "assistant", text: reply.text, actions: reply.actions }]);
        setTyping(false);
      }, 260);
    },
    [data, tab],
  );

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Escape closes the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // ── Drag handling ───────────────────────────────────────────
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    setDrag(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const w = 72;
    const x = clamp(e.clientX - dragRef.current.dx, 8, window.innerWidth - w - 8);
    const y = clamp(e.clientY - dragRef.current.dy, 8, window.innerHeight - w - 8);
    setPos({ x, y });
  };
  const onPointerUp = () => {
    dragRef.current = null;
    setDrag(false);
    if (pos) savePos(pos);
  };

  if (dismissed) return null;

  // Default anchor: bottom-right, above the mobile tab bar.
  const style = pos
    ? { left: pos.x, top: pos.y }
    : undefined;

  return (
    <>
      {/* Floating orb button */}
      <button
        type="button"
        aria-label="Open Ritual assistant"
        onClick={openPanel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={style ?? { right: 16, bottom: 92 }}
        className={cn(
          "fixed z-50 grid h-[4.5rem] w-[4.5rem] cursor-grab touch-none place-items-center rounded-full",
          drag ? "cursor-grabbing" : "cursor-grab",
          !pos && "sm:bottom-8 sm:right-6 lg:bottom-6 lg:right-6",
          "transition-transform duration-200 active:scale-95",
        )}
      >
        <span className="absolute inset-0 rounded-full opacity-50 blur-xl" style={{ background: "radial-gradient(circle, var(--a1), transparent 70%)" }} aria-hidden />
        <span className="glass grid h-full w-full place-items-center overflow-hidden rounded-full !bg-surface-solid/90 ring-1 ring-line">
          <Orb vibe={vibe.vibe} size={54} />
        </span>
        <span className="absolute -right-0.5 -top-0.5 grid h-5 w-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-ink shadow ring-2 ring-bg">
          !
        </span>
      </button>

      {/* Chat panel */}
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Ritual assistant"
          style={pos ? { left: Math.min(pos.x, Math.max(8, window.innerWidth - 344)), top: Math.max(8, pos.y - 440) } : { right: 16, bottom: 100 }}
          className="glass fixed z-[55] flex max-h-[min(70dvh,26rem)] w-[min(20rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl !bg-surface-solid/95 shadow-2xl lg:bottom-6 lg:right-[7.5rem]"
        >
          <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full">
              <Orb vibe={vibe.vibe} size={34} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-extrabold tracking-tight">Ritual assistant</p>
              <p className="text-[11px] text-muted">{vibe.label} · private to this device</p>
            </div>
            <button type="button" aria-label="Dismiss assistant" onClick={dismiss} title="Hide for now" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {msgs.map((m) => (
              <div key={m.id} className={cn("flex", m.from === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-snug",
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
                          onClick={() => runAction(a)}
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
                <div className="rounded-2xl bg-surface-2 px-3.5 py-2 text-sm text-muted">…</div>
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
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your day…"
              aria-label="Ask the assistant"
              className="min-h-10 flex-1 rounded-full bg-surface-2 px-4 text-sm text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink transition active:scale-95 disabled:opacity-40" disabled={!input.trim()}>
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
