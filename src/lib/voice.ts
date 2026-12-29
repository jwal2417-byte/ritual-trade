import type { Mood, Side } from "../types";

export interface VoiceDraft {
  r: number | null;
  pair?: string;
  side?: Side;
  mood?: Mood;
  followedPlan?: boolean;
}

const PAIRS = [
  "eurusd", "gbpusd", "usdjpy", "audusd", "usdcad", "nzdusd", "eurjpy", "gbpjpy", "xauusd", "xagusd",
  "btcusd", "ethusd", "nas100", "us30", "spx500", "nifty", "banknifty", "eurusd", "gbpusd", "usdmxn",
];

const NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/**
 * Turn "lost one R on nifty, revenge trade, broke my rule" into a draft.
 * Deliberately simple: the trader confirms the result by tapping after.
 */
export function parseVoice(text: string): VoiceDraft {
  const t = ` ${text.toLowerCase().replace(/[.,!?]/g, " ")} `;
  const out: VoiceDraft = { r: null };

  // number (digit or word), optional "r"
  const digit = t.match(/(-?\d+(?:\.\d+)?)/);
  let n: number | null = digit ? Number(digit[1]) : null;
  if (n === null) {
    for (const [w, v] of Object.entries(NUM)) {
      if (new RegExp(`\\b${w}\\b`).test(t)) {
        n = v;
        break;
      }
    }
  }
  const flat = /\b(be|break even|breakeven|flat|scratch|even)\b/.test(t);
  if (flat) out.r = 0;
  else if (n !== null) {
    const neg = /\b(lost|loss|down|minus|negative|red|stopped)\b/.test(t);
    const pos = /\b(made|won|win|up|plus|gained|green|banked)\b/.test(t);
    out.r = neg ? -Math.abs(n) : pos ? Math.abs(n) : n;
  }

  const found = PAIRS.find((p) => t.includes(p));
  if (found) out.pair = found.toUpperCase();

  if (/\b(buy|long|longed)\b/.test(t)) out.side = "buy";
  if (/\b(sell|short|shorted)\b/.test(t)) out.side = "sell";

  if (/\brevenge\b/.test(t)) out.mood = "Revenge";
  else if (/\bfomo\b/.test(t)) out.mood = "FOMO";
  else if (/\b(anxious|nervous|scared)\b/.test(t)) out.mood = "Anxious";
  else if (/\bcalm\b/.test(t)) out.mood = "Calm";
  else if (/\b(focused|focus)\b/.test(t)) out.mood = "Focused";

  if (/\b(broke|broke it|off plan|rule break|didn't follow|did not follow)\b/.test(t)) out.followedPlan = false;
  else if (/\b(followed|on plan|by the book|as planned)\b/.test(t)) out.followedPlan = true;

  return out;
}

export const voiceSupported = () =>
  typeof window !== "undefined" &&
  Boolean((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

export function listenOnce(onText: (text: string) => void, onEnd: () => void): () => void {
  const w = window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) {
    onEnd();
    return () => {};
  }
  const rec = new Ctor();
  rec.lang = navigator.language || "en-US";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e: { results: { 0: { 0: { transcript: string } } } }) => {
    const text = e.results?.[0]?.[0]?.transcript;
    if (text) onText(text);
  };
  rec.onerror = () => onEnd();
  rec.onend = () => onEnd();
  try {
    rec.start();
  } catch {
    onEnd();
  }
  return () => {
    try {
      rec.stop();
    } catch {
      /* ignore */
    }
  };
}
