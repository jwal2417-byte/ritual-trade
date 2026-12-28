import type { Tab } from "../types";
import type { AssistantAction } from "./assistant";

/**
 * Tiny event bridge between the app and the companion.
 * The companion listens for actions coming from its quick replies, and for
 * moments worth reacting to (wins, pokes).
 */
export interface CompanionEvents {
  /** Run an assistant action from wherever it was triggered. */
  action: CustomEvent<AssistantAction>;
  /** Something happened the companion should react to. */
  celebrate: CustomEvent<{ label?: string }>;
  /** The user poked or tapped the orb. */
  poke: CustomEvent<{ x?: number; y?: number }>;
  /** Open the chat panel. */
  open: CustomEvent<{ tab?: Tab }>;
}

export type CompanionEventName = keyof CompanionEvents;

export function emitCompanion<K extends CompanionEventName>(name: K, detail: CompanionEvents[K]["detail"]) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function onCompanion<K extends CompanionEventName>(name: K, handler: (detail: CompanionEvents[K]["detail"]) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<CompanionEvents[K]["detail"]>).detail);
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}
