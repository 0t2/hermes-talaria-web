import type { watchPageRefresh } from "./pageRefresh";
import type { ConnectionState } from "./gateway";
import type { Language } from "./languages";
import React, { useEffect, useRef } from "./react";

export type Link = "starting" | "ready" | "signedOut" | "offline" | "socket";

// A refused sign-in has its own recovery path. A slow first dial is not itself an outage.
export function connectionState(socket: ConnectionState, offline: boolean, signedOut: string | null): Link {
  if (signedOut) return "signedOut";
  if (offline) return "offline";
  if (socket === "reconnecting") return "socket";
  return socket === "open" ? "ready" : "starting";
}

export function installLink(language: Language) {
  const path = language === "en" ? "README.md" : `docs/README.${language}.md`;
  return `https://github.com/0t2/hermes-talaria-web/blob/main/${path}#hermes-connection`;
}

export const Connection = React.createContext<Link>("starting");
export const useConnected = () => React.useContext(Connection) === "ready";

/** Refresh reads that failed while disconnected, leaving dialogs and drafts in place. */
export function useOnRecovery(refresh: () => void) {
  const link = React.useContext(Connection);
  const interrupted = useRef(false);
  useEffect(() => {
    if (link === "ready") {
      if (interrupted.current) refresh();
      interrupted.current = false;
    } else if (link !== "starting") {
      interrupted.current = true;
    }
  }, [link, refresh]);
}

/** Schedule recovery through the list's existing watcher so it shares one read with
 * pending changes, including when the socket reconnects in a background tab. */
export function useListRecovery() {
  const watcher = useRef<ReturnType<typeof watchPageRefresh> | null>(null);
  useOnRecovery(() => watcher.current?.now());
  return watcher;
}
