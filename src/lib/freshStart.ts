/**
 * One-time fresh start. The first time this build opens on a device it wipes
 * everything earlier versions left there (journal, trades, rules, studio
 * options, cached app shell, passcodes) so the app behaves like a brand-new
 * install. After that the flag stops it from ever running again, so data the
 * user creates from now on is never touched.
 */
const PREFIXES = ["rprotocol", "rstudio"];
const FLAG = "ritual:fresh-start:v1";

/** Pure helper: the stored keys that belong to earlier versions and should be removed. */
export function keysToWipe(keys: string[]): string[] {
  return keys.filter((k) => PREFIXES.some((p) => k.startsWith(p)));
}

/** localStorage is safe to use in this browser (some private modes throw on access). */
export function storageAvailable(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

export const freshStartDone = (): boolean => storageAvailable() && localStorage.getItem(FLAG) === "1";

export async function freshStart(): Promise<void> {
  if (!storageAvailable()) return;
  try {
    if (freshStartDone()) return;

    const before: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) before.push(k);
    }
    const doomed = keysToWipe(before);

    // Remove every key this origin holds — earlier versions used names we may not even list.
    try {
      localStorage.clear();
    } catch {
      /* fall through to targeted removal */
    }
    for (const k of doomed) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignore */
      }
    }
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }

    // Drop the old app-shell caches held by the service worker.
    if ("caches" in window) {
      try {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      } catch {
        /* ignore */
      }
    }

    // Mark the wipe complete before unregistering the old worker so a failure
    // below can never cause the wipe to run twice.
    try {
      localStorage.setItem(FLAG, "1");
    } catch {
      /* storage full: the clean state still applies for this session */
    }

    if ("serviceWorker" in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* storage unavailable: nothing to wipe */
  }
}
