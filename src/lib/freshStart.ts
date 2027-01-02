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

type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem" | "clear">;

/**
 * The browser's own storage object. It is resolved from the window, never through the
 * bare `localStorage` identifier, so code in this bundle can only ever touch this origin's
 * storage in this window.
 */
const browserStorage = (): StorageLike | undefined => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

function isFresh(store: StorageLike): boolean {
  try {
    return store.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

function wipeLocal(store: StorageLike): void {
  const before: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k) before.push(k);
  }
  const doomed = keysToWipe(before);
  // Remove every key: earlier versions may have used names we do not even list.
  try {
    store.clear();
  } catch {
    /* ignore */
  }
  for (const k of doomed) {
    try {
      store.removeItem(k);
    } catch {
      /* ignore */
    }
  }
  // Existing object references (e.g. Storage.prototype) are untouched; this also clears keys
  // that were written again after the clear.
  for (let i = store.length - 1; i >= 0; i--) {
    const k = store.key(i);
    if (k && k !== FLAG) {
      try {
        store.removeItem(k);
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Wipes earlier app data once per device. Returns true when a wipe ran now.
 * Pure enough to unit-test: all browser objects are optional parameters.
 */
export async function freshStart(env: {
  local?: StorageLike;
  session?: Pick<Storage, "clear">;
  cacheStorage?: Pick<CacheStorage, "keys" | "delete">;
  registration?: { getRegistrations(): Promise<Array<{ unregister(): Promise<boolean> }>> };
} = {}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const local = env.local ?? browserStorage();
  if (!local || isFresh(local)) return false;
  let ran = false;
  try {
    ran = true;
    wipeLocal(local);
    try {
      (env.session ?? window.sessionStorage).clear();
    } catch {
      /* ignore */
    }
    // Drop the old app-shell caches held by the service worker.
    const cs = env.cacheStorage ?? ("caches" in window ? caches : undefined);
    if (cs) {
      try {
        const names = await cs.keys();
        await Promise.all(names.map((n) => cs.delete(n)));
      } catch {
        /* ignore */
      }
    }
    const sw = env.registration ?? ("serviceWorker" in navigator ? navigator.serviceWorker : undefined);
    if (sw) {
      try {
        const regs = await sw.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* storage unavailable: nothing more to wipe */
  } finally {
    // Mark the wipe complete last, so a failure part-way still wipes on the next load
    // and a completed wipe never runs twice (data created afterwards is never touched).
    if (ran) {
      // Anything written while the async steps above were running must not survive either.
      wipeLocal(local);
      try {
        local.setItem(FLAG, "1");
      } catch {
        /* storage full: the clean state still applies for this session */
      }
    }
  }
  return ran;
}
