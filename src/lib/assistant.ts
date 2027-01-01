import { CHECKLIST } from "../data/checklist";
import { RULES } from "../data/rules";
import type { AppData, Tab } from "../types";
import { dayKey, isWeekend, lastNDays } from "./date";
import { activeRules, chainStreak, dayOf, evaluateLimits, nextMove, nextUnwritten, rehearsalQueue, ruleOfDay, showedUp, tradesOn } from "./protocol";
import { ringsFor, vibeFor } from "./discipline";

/* ───────────── What the assistant can do ───────────── */

export type AssistantAction =
  | { kind: "tab"; tab: Tab; label: string }
  | { kind: "sheet"; sheet: "gate" | "rehearse" | "trade" | "vibe" | "samples" | "calculator" | "rule" | "precommit" | "urge" | "import" | "letter" | "checkin" | "quicklog"; ruleId?: string; label: string }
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

  if (has("weekly letter", "the letter", "my letter", "review my week", "my week in words")) {
    return {
      key: "letter",
      text: "I wrote you a page, not a dashboard — three observations and one question about this week.",
      actions: [{ kind: "sheet", sheet: "letter", label: "Read the letter" }],
    };
  }
  if (has("rule of the day", "today's rule", "todays rule", "one rule")) {
    const r = ruleOfDay(data, now);
    return r
      ? { key: "ruleofday", text: `Rule of the day: “${r.text}”`, actions: [{ kind: "tab", tab: "playbook", label: "Open playbook" }] }
      : { key: "ruleofday", text: "Your playbook is empty. Write one rule and I'll start quoting it back to you every morning.", actions: [{ kind: "tab", tab: "playbook", label: "Write a rule" }] };
  }
  if (has("check-in", "checkin", "check in", "readiness", "how did i sleep", "how i slept")) {
    return {
      key: "checkin",
      text: "Ten seconds: sleep, energy, stress. After a week it shows which days you trade well — and which you shouldn't.",
      actions: [{ kind: "sheet", sheet: "checkin", label: "Morning check-in" }],
    };
  }
  if (has("import", "broker", "csv", "mt5", "mt4", "tradingview", "zerodha", "binance")) {
    return {
      key: "import",
      text: "Bring your closed trades in from a CSV. Most broker exports map themselves — you check the columns and press import. Nothing leaves this device.",
      actions: [{ kind: "sheet", sheet: "import", label: "Import trades" }],
    };
  }
  if (has("urge", "wanted to trade", "craving", "itch")) {
    return {
      key: "urge",
      text: "Wanted to trade and didn't? That's a rep, not a missed opportunity. Tap it, breathe for ninety seconds, then decide.",
      actions: [{ kind: "sheet", sheet: "urge", label: "Log the urge" }],
    };
  }
  if (has("before i enter", "pre-commit", "precommit", "commitment ticket", "invalidation", "before i click")) {
    return {
      key: "precommit",
      text: "Write the invalidation and the target before you click. After the exit I'll ask whether you honoured it — and remember if you moved your stop.",
      actions: [{ kind: "sheet", sheet: "precommit", label: "Lock a plan" }],
    };
  }
  // 1b. The vocabulary — beginners need the words explained, not more numbers.
  if (has("what is r", "whats r", "what does r mean", "meaning of r", "what is 1r", "risk multiple", "what is a stop", "what is the gate", "what is a rule break", "what is breakeven", "what is a chain", "what is the score")) {
    const terms: { match: string[]; text: string; action: AssistantAction }[] = [
      {
        match: ["what is r", "whats r", "what does r mean", "meaning of r", "what is 1r", "risk multiple"],
        text: "R is your risk unit. If you risk $100 and the trade makes $200, that's +2R. If it loses $100, that's −1R. Every number in this app is in R, so you can compare trades of any size.",
        action: { kind: "tab", tab: "journal", label: "See it in my journal" },
      },
      {
        match: ["what is a stop"],
        text: "A stop is where you exit when you're wrong. You decide it before the entry — never after. The size of that stop is what turns money into R.",
        action: { kind: "sheet", sheet: "gate", label: "Check my setup" },
      },
      {
        match: ["what is the gate"],
        text: "The Gate asks eight questions before you enter: setup, bias, level, trigger, stop, reward, news, and state of mind. Miss a deal-breaker and it says no — and no is a win.",
        action: { kind: "sheet", sheet: "gate", label: "Run The Gate" },
      },
      {
        match: ["what is a rule break"],
        text: "A rule break is a trade you took without the plan it needed — chasing, moving your stop, or trading outside your session. Marking one honestly costs you nothing but the illusion.",
        action: { kind: "tab", tab: "journal", label: "Review my trades" },
      },
      {
        match: ["what is breakeven"],
        text: "Breakeven is a trade that closed at exactly zero R. It still counts: you took a risk, held discipline, and left with the account unchanged.",
        action: { kind: "tab", tab: "stats", label: "See my stats" },
      },
      {
        match: ["what is a chain"],
        text: "The chain is your consecutive days of showing up — rehearsals, check-ins, or a logged trade. One small rep keeps it alive. Weekends rest when you set that.",
        action: { kind: "tab", tab: "playbook", label: "Open playbook" },
      },
      {
        match: ["what is the score"],
        text: "The score combines three rings: Mind (calm and focus), Routine (your checklist), and Control (staying inside your limits). It rates today's discipline, not your P&L.",
        action: { kind: "tab", tab: "today", label: "Show my rings" },
      },
    ];
    const hit = terms.find((t) => has(...t.match));
    if (hit) return { key: "term", text: hit.text, actions: [hit.action] };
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

  // 8. Gate / breathing / cooldown
  if (has("gate")) {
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

  // 11. Today's overview (default-ish question words)
  if (has("today", "my day", "overview", "summary", "what's happening")) {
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
    text: `I'm not sure I caught that. Try "what's next?", "my state", "how am I trading?", or "open journal". Or just tap one of these.`,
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

/* ───────────── AI-enhanced reasoning (offline-first) ───────────── */

export type IntelligenceKind = "summary" | "advice" | "forecast" | "why";

/** Builds a data-backed answer that feels like a real analyst wrote it. */
export function thinkAbout(_q: string, { data, now }: ReplyInput, kind: IntelligenceKind): string {
  const today = dayKey(now);
  const recent = tradesOn(data, today).slice(-10);
  const vibe = vibeFor(data, now);
  const limits = evaluateLimits(recent, data.settings);
  const streak = chainStreak(data);
  const reh = rehearsedToday(data, now);
  const rule = ruleOfDay(data, now);
  const rings = ringsFor(data, today, new Date(now));
  const issues: string[] = [];
  if (vibe.vibe === "heated" || vibe.vibe === "stop") issues.push("emotional heat");
  if (limits.tripped) issues.push("daily limit hit");
  if (reh.done < reh.total) issues.push("rules not rehearsed");
  if (!recent.length && !isWeekend(today)) issues.push("no trades logged today");
  const issueText = issues.length ? issues.join(" · ") : "discipline looks clean";
  switch (kind) {
    case "summary":
      return `Snapshot: ${recent.length} trade${recent.length !== 1 ? "s" : ""} today, streak ${streak} day${streak === 1 ? "" : "s"}. ${issueText}. ${rule ? `Your rule of the day: “${rule.text}”.` : ""}`;
    case "advice":
      if (limits.tripped) return "Daily limit tripped. The strongest move now is no move. Come back tomorrow with a cooler head.";
      if (vibe.vibe === "heated") return "You're running hot. Take the 90-second breathe and only come back if the setup still exists after that.";
      if (reh.done < reh.total) return `Before you trade, rehearse ${reh.total - reh.done} rule${reh.total - reh.done === 1 ? "" : "s"}. Memory beats willpower.`.trim();
      return "Your state looks clean. Stay patient — take only the setups that match your rules and current news.";
    case "forecast":
      return `Today so far: ${rings.score}% discipline score. If you keep following plan and avoid high-impact news windows, the next sessions should track your baseline. No prediction — just probability.`.trim();
    case "why":
      return issues.length
        ? `Because ${issues.join(" and ")}. Each one is a drag on edge. Fix those first, then look for setups.`
        : "Because your routine is intact — rules rehearsed, state calm, limits respected. That's the edge.";
  }
}

/**
 * Returns a smart local reply. If an API key is configured, it could be replaced
 * with an LLM call; this version never sends data anywhere and works offline.
 */
export function smartReply(raw: string, input: ReplyInput): Reply {
  const q = raw.toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));
  if (has("why", "explain")) return { key: "ai-why", text: thinkAbout(q, input, "why"), actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }] };
  if (has("advice", "what should i do", "recommend")) return { key: "ai-advice", text: thinkAbout(q, input, "advice"), actions: [{ kind: "sheet", sheet: "gate", label: "Run The Gate" }] };
  if (has("forecast", "predict", "expect", "will happen")) return { key: "ai-forecast", text: thinkAbout(q, input, "forecast"), actions: [{ kind: "tab", tab: "stats", label: "See stats" }] };
  if (has("summary", "how am i doing", "status")) return { key: "ai-summary", text: thinkAbout(q, input, "summary"), actions: [{ kind: "tab", tab: "today", label: "Open today" }] };
  // fallback to existing parser
  return answerQuestion(raw, input);
}
