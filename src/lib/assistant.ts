import { CHECKLIST } from "../data/checklist";
import { RULES } from "../data/rules";
import type { AppData, Tab } from "../types";
import { dayKey, isWeekend, lastNDays } from "./date";
import { activeRules, chainStreak, dayOf, evaluateLimits, nextMove, nextUnwritten, rehearsalQueue, showedUp, tradesOn } from "./protocol";
import { ringsFor, vibeFor } from "./discipline";
import { readinessFor, readinessVsDiscipline } from "./readiness";
import { cleanVsMessy, gateOutcomes, verdictCounts } from "./verdict";

/* ───────────── What the assistant can do ───────────── */

export type AssistantAction =
  | { kind: "tab"; tab: Tab; label: string }
  | { kind: "sheet"; sheet: "gate" | "rehearse" | "trade" | "vibe" | "samples" | "calculator" | "rule" | "checkin"; ruleId?: string; label: string }
  | { kind: "breathe"; label: string }
  | { kind: "palette"; label: string }
  | { kind: "wrapped"; label: string }
  | { kind: "dismiss"; label: string };

export interface Reply {
  /** Short intent key; used for choosing tone/voice and for tests. */
  key: string;
  text: string;
  actions: AssistantAction[];
}

interface ReplyInput {
  data: AppData;
  now: number;
  /** Current tab, so "what's on this page?" can answer in context. */
  tab: Tab;
}

/* ───────────── Small analysis helpers ───────────── */

function tradeStats(data: AppData, now: number) {
  const window = lastNDays(30, dayKey(now));
  const recent = data.trades.filter((t) => window.includes(dayKey(t.ts)));
  const followed = recent.filter((t) => t.followedPlan === true).length;
  const answered = recent.filter((t) => t.followedPlan !== null).length;
  const win = recent.filter((t) => t.r > 0).length;
  const netR = recent.reduce((s, t) => s + t.r, 0);
  const badMoods = recent.filter((t) => t.mood === "FOMO" || t.mood === "Revenge" || t.mood === "Anxious").length;
  return { recent, followed, answered, win, netR, badMoods };
}

function rehearsedToday(data: AppData, now: number) {
  const day = dayOf(data, dayKey(now));
  const active = activeRules(data);
  const done = active.filter((r) => day.rehearsed.includes(r.id));
  return { done: done.length, total: active.length, completed: day.complete, remaining: active.filter((r) => !day.rehearsed.includes(r.id)) };
}

/* ───────────── The "brain" ───────────── */

export function answerQuestion(raw: string, { data, now, tab }: ReplyInput): Reply {
  const q = raw.trim().toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  const rings = ringsFor(data, dayKey(now), new Date(now));
  const vibe = vibeFor(data, now);
  const limits = evaluateLimits(tradesOn(data), data.settings);
  const stats = tradeStats(data, now);
  const reh = rehearsedToday(data, now);
  const chain = chainStreak(data);
  const unwritten = nextUnwritten(data);
  const queue = rehearsalQueue(data, now);
  const move = nextMove(data, new Set(), now);

  // 1. Greetings / identity
  if (/^(hi|hello|hey|yo|sup|good (morning|afternoon|evening)|what's up|whats up)\b/.test(q) || q === "") {
    return {
      key: "greeting",
      text: `Hey${data.profile?.name ? `, ${data.profile.name.split(" ")[0]}` : ""}. I'm your Ritual assistant. I can read your day, explain your state, or take you straight to The Gate. What do you need?`,
      actions: [
        { kind: "sheet", sheet: "gate", label: "Run The Gate" },
        { kind: "tab", tab: "today", label: "Show my day" },
      ],
    };
  }

  if (has("who are you", "what are you", "your name", "what do you do")) {
    return {
      key: "identity",
      text: "I'm the Ritual orb. I watch your day — rules, trades, limits, streaks — and help you stay inside your plan. I'm local and private: everything I know comes from your own data on this device.",
      actions: [{ kind: "tab", tab: "today", label: "Show my day" }],
    };
  }

  // 2. State of mind / vibe
  if (has("state", "mood", "vibe", "how am i", "how am i doing", "am i tilted", "tilt")) {
    return {
      key: "state",
      text: `You're ${vibe.label.toLowerCase()}. ${vibe.reasons.length ? vibe.reasons.join("; ") + "." : "No warning signs today."} Your discipline score is ${rings.score}.`,
      actions: [
        { kind: "sheet", sheet: "vibe", label: "Open my state" },
        ...(vibe.vibe === "heated" || vibe.vibe === "stop" ? [{ kind: "breathe" as const, label: "Breathe" }] : []),
      ],
    };
  }

  // 3. What should I do next
  if (has("what next", "whats next", "what's next", "what should i", "what do i do", "next move", "next step", "where do i start", "help me")) {
    const map: Record<string, { text: string; action: AssistantAction }> = {
      cooldown: { text: "You're cooling down. Let the timer run — breathing beats forcing it.", action: { kind: "breathe", label: "Breathe" } },
      stop: { text: "You've hit a daily limit. Today is done — step away and protect tomorrow.", action: { kind: "sheet", sheet: "vibe", label: "See what tripped" } },
      review: { text: "You have a trade waiting for a review. Answer the plan question so your stats stay honest.", action: { kind: "tab", tab: "journal", label: "Open journal" } },
      write: { text: `You haven't written your rules yet. Start with "${move.kind === "write" ? RULES.find((r) => r.id === move.rule.id)?.title ?? "your first rule" : "your first rule"}".`, action: { kind: "tab", tab: "playbook", label: "Write my rules" } },
      rehearse: { text: `Next up: rehearse ${reh.remaining[0]?.title ?? "your rules"}. ${reh.done}/${reh.total} done today.`, action: { kind: "sheet", sheet: "rehearse", label: "Rehearse now" } },
      check: { text: `Tick off your routine — ${CHECKLIST.find((c) => c.phase === "pre")?.text ?? "your checklist"}.`, action: { kind: "tab", tab: "today", label: "Show my day" } },
      log: { text: "The session is open and nothing is logged yet. If you take a setup, log it — if not, that's a win too.", action: { kind: "sheet", sheet: "trade", label: "Log a trade" } },
      done: { text: "You're clear. Rings are closed or the day is done — nothing is pulling at you.", action: { kind: "sheet", sheet: "vibe", label: "See my state" } },
    };
    const m = map[move.kind] ?? map.done;
    return { key: "next", text: m.text, actions: [m.action] };
  }

  // 4. Trades / stats
  if (has("how many trades", "trades today", "my trades", "open trades", "how am i trading")) {
    const ts = tradesOn(data, dayKey(now));
    return {
      key: "trades",
      text: ts.length
        ? `You've logged ${ts.length} trade${ts.length === 1 ? "" : "s"} today, net ${limits.netR >= 0 ? "+" : ""}${limits.netR.toFixed(2)}R. ${limits.count}/${data.settings.maxTrades} slots used.`
        : `No trades logged today. You've used 0/${data.settings.maxTrades} slots — a quiet day is still a disciplined day.`,
      actions: [{ kind: "tab", tab: "journal", label: "Open journal" }],
    };
  }

  if (has("win rate", "winrate", "how good am i", "stats", "performance", "results")) {
    return {
      key: "stats",
      text: stats.recent.length
        ? `Last 30 days: ${stats.recent.length} trades, ${stats.win} winners (${Math.round((stats.win / stats.recent.length) * 100)}%). Net ${stats.netR >= 0 ? "+" : ""}${stats.netR.toFixed(2)}R. ${stats.followed}/${stats.answered} answered the plan question, ${stats.followed} followed it.`
        : "No trades in the last 30 days yet. Log a few and I'll start spotting patterns.",
      actions: [{ kind: "tab", tab: "stats", label: "Open stats" }],
    };
  }

  // 5. Rules / rehearsal
  if (has("my rules", "rules", "how many rules", "playbook", "unwritten")) {
    const active = activeRules(data);
    return {
      key: "rules",
      text: active.length
        ? `You have ${active.length} active rule${active.length === 1 ? "" : "s"} and ${reh.done}/${reh.total} rehearsed today.${unwritten ? ` Next blank one: "${unwritten.title}".` : " Every rule is written — nice."}`
        : "No rules written yet. Write the ones you actually trade, then I can hold you to them.",
      actions: unwritten
        ? [{ kind: "sheet", sheet: "rule", ruleId: unwritten.id, label: "Write the next rule" }]
        : [{ kind: "tab", tab: "playbook", label: "Open playbook" }],
    };
  }

  if (has("rehearse", "rehearsal", "practiced", "rehearsed")) {
    return {
      key: "rehearse",
      text: reh.total
        ? `You've rehearsed ${reh.done}/${reh.total} rules today.${queue.length ? ` ${queue.length} still queued.` : " All clear."}`
        : "No rules to rehearse yet — write one in the playbook first.",
      actions: reh.total ? [{ kind: "sheet", sheet: "rehearse", label: queue.length ? "Continue rehearsal" : "Review rules" }] : [{ kind: "tab", tab: "playbook", label: "Open playbook" }],
    };
  }

  // 6. Limits / blockers
  if (has("limit", "limits", "can i trade", "should i trade", "am i stopped", "blocked", "done for the day")) {
    return {
      key: "limits",
      text: limits.tripped
        ? `You're at a limit: ${limits.trips.map((t) => t.text).join("; ")}. Today is done. Protect the capital, not the urge.`
        : `${limits.count}/${data.settings.maxTrades} trades used, net ${limits.netR >= 0 ? "+" : ""}${limits.netR.toFixed(2)}R. Loss streak ${limits.lossStreak}/${data.settings.maxConsecLosses}. You're inside your limits — but that doesn't mean you need to trade.`,
      actions: [{ kind: "sheet", sheet: "vibe", label: "See full state" }],
    };
  }

  // 7. Streak / chain
  if (has("streak", "chain", "consecutive", "days in a row")) {
    return {
      key: "streak",
      text: chain
        ? `Your chain is ${chain} day${chain === 1 ? "" : "s"} — that's showing up. Today: ${showedUp(data, dayKey(now)) ? "counted." : "not counted yet. One rehearsal keeps it alive."}`
        : "No chain yet. One small check-in today starts it.",
      actions: [{ kind: "tab", tab: "playbook", label: "Open playbook" }],
    };
  }

  // 11e. The Gate — did running it actually help?
  if (has("the gate", "did the gate", "gate results", "the gate did", "gate stats", "gate performance", "gate help", "how is the gate", "how did the gate", "gate for me", "what the gate")) {
    const g = gateOutcomes(data, 30);
    const total = g.cleared + g.broke + g.never;
    if (!total) {
      return { key: "gate", text: "You haven't run The Gate yet this month. It's the thirty seconds before you click — that's the whole point.", actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }] };
    }
    const line = g.cleared && g.broke
      ? `Setups that cleared averaged ${Math.round(g.clearedAvg * 100) / 100}R; the ones that broke averaged ${Math.round(g.brokeAvg * 100) / 100}R.`
      : "";
    const never = g.never ? ` ${g.never} trade${g.never === 1 ? "" : "s"} never went through the gate — I don't count those either way.` : "";
    return {
      key: "gate",
      text: `The Gate ran ${g.cleared + g.broke} time${g.cleared + g.broke === 1 ? "" : "s"} in 30 days: ${g.cleared} cleared, ${g.broke} broke. ${line}${never}`,
      actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }],
    };
  }

  // 8. Gate / breathing / cooldown
  // Only offer to *run* the gate when that is clearly what was asked. Questions
  // about what the gate has been doing are answered further down.
  if (has("gate") && !has("the gate", "did the gate", "gate results", "the gate did", "gate help", "gate performance", "gate stats")) {
    return {
      key: "gate",
      text: "The Gate grades a setup before you touch the button. It asks whether the plan still holds — an honest NO is a win.",
      actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }],
    };
  }
  if (has("breathe", "breathe", "breathing", "calm down", "relax", "cooldown", "cool down")) {
    return {
      key: "breathe",
      text: "Breathe opens the cooldown. Slow inhale, slow exhale. It's not a penalty — it's the gap between impulse and action.",
      actions: [{ kind: "breathe", label: "Start Breathe" }],
    };
  }

  // 9. Journal / stats / playbook navigation
  if (has("journal", "trades tab", "history")) {
    return { key: "journal", text: "Opening your journal — every trade, outcome, and note in one place.", actions: [{ kind: "tab", tab: "journal", label: "Open journal" }] };
  }
  if (has("playbook", "checklist")) {
    return { key: "playbook", text: "Opening your playbook — where your rules and rehearsal live.", actions: [{ kind: "tab", tab: "playbook", label: "Open playbook" }] };
  }
  if (has("settings", "settings", "preferences", "backup", "export")) {
    return { key: "settings", text: "Opening settings — backup, theme, notifications, and the rest.", actions: [{ kind: "tab", tab: "settings", label: "Open settings" }] };
  }

  // 10. Insight: mood pattern
  if (has("why do i", "pattern", "insight", "what should i improve", "advice", "tip")) {
    if (stats.recent.length < 3) return { key: "insight", text: "Not enough trades yet for a real pattern — log three and I'll look closer.", actions: [{ kind: "sheet", sheet: "trade", label: "Log a trade" }] };
    if (stats.badMoods >= Math.ceil(stats.recent.length / 3)) {
      return {
        key: "insight",
        text: `${stats.badMoods} of your last ${stats.recent.length} trades were tagged FOMO, Revenge, or Anxious. That's where your edge leaks. Next time, run The Gate before entering.`,
        actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }],
      };
    }
    if (stats.answered < stats.recent.length) {
      return {
        key: "insight",
        text: `${stats.recent.length - stats.answered} trades still don't have a plan answer. Unknown honesty drags every stat down — answer them in the journal.`,
        actions: [{ kind: "tab", tab: "journal", label: "Open journal" }],
      };
    }
    return {
      key: "insight",
      text: `Your recent trades are fairly clean — ${stats.followed}/${stats.answered} followed the plan. Keep the process tight; the R takes care of itself.`,
      actions: [{ kind: "tab", tab: "stats", label: "Open stats" }],
    };
  }

  // 11c. Day colours — how have I been showing up?
  if (has("my days", "day colours", "coloured days", "how have i been", "show me my days", "recent days", "day colour")) {
    const c = verdictCounts(data, 30);
    const split = cleanVsMessy(data, 30);
    const kept = c.kept;
    const broke = c.broke + c.slipped;
    const rested = c.rested;
    const parts: string[] = [];
    if (kept) parts.push(`${kept} day${kept === 1 ? "" : "s"} you kept every rule`);
    if (rested) parts.push(`${rested} you deliberately stood aside`);
    if (broke) parts.push(`${broke} where a rule broke`);
    if (!parts.length) {
      return { key: "days", text: "Not enough days logged yet to colour them in. Come back after a few sessions.", actions: [{ kind: "tab", tab: "stats", label: "Open stats" }] };
    }
    const money = kept || rested ? ` On the days you held the line or stood aside, you were ${split.clean >= 0 ? "up" : "down"} ${Math.abs(Math.round(split.clean * 100) / 100)}R.` : "";
    return {
      key: "days",
      text: `Last 30 days: ${parts.join(", ")}.${money}`,
      actions: [{ kind: "tab", tab: "stats", label: "See the colours" }],
    };
  }

  // 11d. Readiness — the morning check-in and what it predicts.
  if (has("readiness", "check in", "check-in", "how am i feeling", "slept", "sleep", "energy", "stress", "morning check", "checked in")) {
    const r = readinessFor(data);
    if (!r.checkin) {
      return {
        key: "readiness",
        text: "You haven't checked in this morning. Three questions — sleep, energy, stress — and the Orb will wear the result for the day.",
        actions: [{ kind: "sheet", sheet: "checkin", label: "Check in" }],
      };
    }
    const vs = readinessVsDiscipline(data, 30);
    const tail = vs.hiDays && vs.loDays ? ` On high-readiness days you broke ${vs.hiRate.toFixed(2)} rules a day, against ${vs.loRate.toFixed(2)} on the low ones.` : "";
    return {
      key: "readiness",
      text: `Readiness ${r.score}/100 — ${r.label}. ${r.advice}${tail}`,
      actions: [{ kind: "sheet", sheet: "checkin", label: "Update check-in" }],
    };
  }

  // 11. Today's overview (default-ish question words)
  if (has("today", "my day", "overview", "summary", "what's happening") && !has("my days", "day colour")) {
    return {
      key: "today",
      text: `Today: score ${rings.score} (${rings.mindLabel} · ${rings.routineLabel} · ${rings.controlLabel}). You're ${vibe.label.toLowerCase()}.${reh.remaining.length ? ` ${reh.remaining.length} rule${reh.remaining.length === 1 ? "" : "s"} still to rehearse.` : ""}`,
      actions: [{ kind: "tab", tab: "today", label: "Show my day" }],
    };
  }

  // 11b. Where am I / this page
  if (has("where am i", "this page", "what page")) {
    return { key: "page", text: `You're on the ${tab} page.`, actions: [{ kind: "tab", tab, label: `Stay on ${tab}` }] };
  }

  // 12. Fallback — still useful, suggests the best action
  return {
    key: "fallback",
    text: `I'm not sure I caught that. Try "what's next?", "my days", "my readiness", "the gate", or "open journal". Or just tap one of these.`,
    actions: [
      { kind: "sheet", sheet: "gate", label: "Run The Gate" },
      { kind: "tab", tab: "today", label: "Show my day" },
    ],
  };
}

/* ───────────── Proactive "insight of the moment" ───────────── */

export interface Insight {
  key: string;
  text: string;
  actions: AssistantAction[];
}

/** The single most useful thing to tell the user right now, if any. */
export function currentInsight(data: AppData, now: number): Insight | null {
  const today = dayKey(now);
  const rings = ringsFor(data, today, new Date(now));
  const vibe = vibeFor(data, now);
  const limits = evaluateLimits(tradesOn(data, today), data.settings);
  const reh = rehearsedToday(data, now);

  if (limits.tripped) {
    return { key: "stop", text: `You've hit a limit today. Step away — the account and the mind both need it.`, actions: [{ kind: "tab", tab: "today", label: "Show the stop banner" }] };
  }
  if (vibe.vibe === "heated" || vibe.vibe === "cooling") {
    return { key: "heated", text: `You're ${vibe.label.toLowerCase()}. ${vibe.reasons[0] ?? "Slow down for a minute."}`, actions: [{ kind: "breathe", label: "Breathe" }] };
  }
  if (reh.total > 0 && reh.done < reh.total) {
    return { key: "rehearse", text: `${reh.total - reh.done} rule${reh.total - reh.done === 1 ? "" : "s"} left to rehearse today. It's 10 seconds each.`, actions: [{ kind: "sheet", sheet: "rehearse", label: "Rehearse now" }] };
  }
  if (reh.total === 0) {
    return { key: "write", text: "You haven't written your rules yet. That's the first habit I can help you keep.", actions: [{ kind: "tab", tab: "playbook", label: "Open playbook" }] };
  }
  if (rings.score >= 90 && !isWeekend(today)) {
    return { key: "locked", text: `Rings closed? Score ${rings.score}. Locked in. Keep it airtight.`, actions: [{ kind: "tab", tab: "stats", label: "Open stats" }] };
  }
  return null;
}
