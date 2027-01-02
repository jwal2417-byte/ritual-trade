import { useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "installed" | "available" | "ios" | "manual";

let deferred: InstallPromptEvent | null = null;
let installed =
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  emit();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  installed = true;
  emit();
});

function installState(): InstallState {
  if (installed) return "installed";
  if (deferred) return "available";
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return "ios";
  return "manual";
}

export const useInstall = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, installState);

export async function promptInstall() {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  emit();
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const start = () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((reg) => {
      // Check for a newer worker on every load and whenever the app comes back to the foreground.
      reg.update().catch(() => {});
      const check = () => reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      // When a new worker takes over, reload once so the fresh shell is used immediately.
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloaded) return;
        reloaded = true;
        window.location.reload();
      });
    }).catch(() => {
      /* offline support unavailable on this host */
    });
  };
  // The entry script is deferred and may run after the load event (e.g. after a fresh start wipe),
  // so register right away in that case instead of waiting for a load that already happened.
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start);
}

export const notificationsSupported = () => "Notification" in window;

export async function requestNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  const result = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  return result === "granted";
}

export async function notify(title: string, body: string, tag: string) {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  const options = { body, tag, icon: "./icons/icon-192.png" };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    /* some browsers only allow service-worker notifications */
  }
}
