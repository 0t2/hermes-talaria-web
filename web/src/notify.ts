import type { NoticeTarget } from "./Notices";

let open: ((target: NoticeTarget) => void) | undefined;
export function onNotification(listener: (target: NoticeTarget) => void) {
  open = listener;
  return () => { open = undefined; };
}

// Browser notifications while the tab is in the background: a reply finished, something needs the
// user's answer, or a scheduled job delivered its report. Off until the user turns it on in the
// System window.
const KEY = "talaria:notify";

export type NotifyPermission = NotificationPermission | "unsupported";

export const notifyPermission = (): NotifyPermission => ("Notification" in window ? Notification.permission : "unsupported");

export async function requestNotify(): Promise<NotifyPermission> {
  if (!("Notification" in window)) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export const notifyEnabled = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export const setNotifyEnabled = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // private mode
  }
};

/** Whether `notify` would show anything now: worth asking before fetching text only a notification needs. */
export const willNotify = () => document.visibilityState !== "visible" && notifyEnabled() && notifyPermission() === "granted";

/**
 * Shows a notification only when the tab is hidden and the user asked for them. A click brings the
 * tab back, then opens the original target.
 */
export function notify(title: string, body: string, tag: string, target?: NoticeTarget) {
  if (!willNotify()) return;
  try {
    const n = new Notification(title, { body: body.replace(/\s+/g, " ").slice(0, 160), tag, silent: false });
    n.onclick = () => {
      window.focus();
      n.close();
      if (target) open?.(target);
    };
  } catch {
    // Some browsers allow notifications only from a service worker.
  }
}
