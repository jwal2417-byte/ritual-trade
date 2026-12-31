/**
 * The companion's own inner life.
 *
 * It is NOT a mirror of the app's orb. It has moods of its own, drifts between
 * them on its own clock, gets grumpy when woken, dozes off when left alone.
 */

export type Mood =
  | "calm"
  | "curious"
  | "happy"
  | "grumpy"
  | "sleepy"
  | "asleep"
  | "excited"
  | "chatty"
  | "thinking";

export interface MoodLook {
  /** Short word for the pill under the sphere. */
  label: string;
  /** Body palette: light, mid, deep. Warm, sun-like by default. */
  colors: [string, string, string];
  /** How churned the surface is. */
  turbulence: number;
  /** How fast it turns. */
  speed: number;
  /** Overall brightness. */
  bright: number;
  /** How much light it throws. 0..1.6 */
  glow: number;
  /** Body motion while in this mood. */
  motion: "drift" | "bob" | "sway" | "shake" | "droop" | "hop";
  /** Little things it mutters to itself when it thinks nobody is looking. */
  mutters: string[];
}

export const MOODS: Record<Mood, MoodLook> = {
  calm: {
    label: "Calm",
    colors: ["#ffc46b", "#ff8a4c", "#ffd98a"],
    turbulence: 0.12,
    speed: 0.55,
    bright: 1,
    glow: 1,
    motion: "drift",
    mutters: ["mmm…", "nice and steady.", "I'm here.", "good air today."],
  },
  curious: {
    label: "Curious",
    colors: ["#ffd36e", "#ff9f5a", "#7fd4e8"],
    turbulence: 0.22,
    speed: 0.95,
    bright: 1.1,
    glow: 1.1,
    motion: "sway",
    mutters: ["hmm?", "what's that?", "ooh.", "watching you.", "peekaboo.", "did you see that?"],
  },
  happy: {
    label: "Happy",
    colors: ["#ffe066", "#ff9a3c", "#ff6f91"],
    turbulence: 0.3,
    speed: 1.25,
    bright: 1.15,
    glow: 1.3,
    motion: "hop",
    mutters: ["heh.", "good vibes.", "I like today.", "boop!", "you're doing great."],
  },
  grumpy: {
    label: "Grumpy",
    colors: ["#ff5a3c", "#c0173f", "#ff8a4c"],
    turbulence: 0.85,
    speed: 2.3,
    bright: 1.05,
    glow: 0.85,
    motion: "shake",
    mutters: ["hmph.", "don't poke me.", "grr."],
  },
  sleepy: {
    label: "Sleepy",
    colors: ["#ffcf9e", "#e59a7c", "#b78aa0"],
    turbulence: 0.07,
    speed: 0.32,
    bright: 0.78,
    glow: 0.6,
    motion: "droop",
    mutters: ["mm… tired.", "five more minutes…", "…"],
  },
  asleep: {
    label: "Snoozing",
    colors: ["#c7a7a3", "#8f7ba0", "#6a6f9c"],
    turbulence: 0.035,
    speed: 0.18,
    bright: 0.55,
    glow: 0.42,
    motion: "droop",
    mutters: ["z…", "zzz…"],
  },
  excited: {
    label: "Excited",
    colors: ["#fff27a", "#ff8f3a", "#ff5f9e"],
    turbulence: 0.5,
    speed: 2,
    bright: 1.25,
    glow: 1.55,
    motion: "hop",
    mutters: ["let's go!", "ooh ooh!", "yes!", "zoomie time!", "wheee!"],
  },
  chatty: {
    label: "Chatty",
    colors: ["#ffe6a3", "#ffb347", "#ff86b3"],
    turbulence: 0.3,
    speed: 1.3,
    bright: 1.1,
    glow: 1.2,
    motion: "bob",
    mutters: ["…", "so, anyway.", "I was saying."],
  },
  thinking: {
    label: "Thinking",
    colors: ["#e6d9ff", "#9d8bf5", "#7dd3fc"],
    turbulence: 0.16,
    speed: 0.8,
    bright: 0.95,
    glow: 0.9,
    motion: "sway",
    mutters: ["hmm…", "let me think."],
  },
};

/** Moods it wanders into by itself when nothing is happening. */
const FIDGET: Mood[] = ["happy", "curious", "happy", "excited", "calm", "curious", "happy", "excited"];

/** Pick the next idle mood. Later hours lean sleepy; so do hours outside the session. */
export function fidgetMood(hour: number, inSession = true): Mood {
  const late = hour >= 22 || hour < 6;
  if (late && Math.random() < 0.45) return "sleepy";
  if (!inSession && Math.random() < 0.55) return "sleepy";
  return FIDGET[Math.floor(Math.random() * FIDGET.length)];
}

/** How the companion feels after sitting untouched for `idleMs`. */
export function idleMood(idleMs: number, hour: number, inSession = true): Mood | null {
  if (idleMs > 150_000) return "asleep";
  if (idleMs > 55_000) return "sleepy";
  // Even when fresh, night time makes it drowsy.
  if ((hour >= 23 || hour < 5) && idleMs > 18_000) return "sleepy";
  // After the close it settles down: the session is its day.
  if (!inSession && idleMs > 12_000) return "sleepy";
  return null;
}

/** Mood for the moment it is poked. Waking up makes it grumpy. */
export function pokeMood(current: Mood): Mood {
  if (current === "asleep" || current === "sleepy") return "grumpy";
  return Math.random() < 0.35 ? "curious" : "happy";
}
