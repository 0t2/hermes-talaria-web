import { useCallback, useEffect, useRef, useState } from "./react";
import { parseCatalog, type Catalog } from "./commands";
import type { Gateway } from "./gateway";
import { useListRecovery } from "./connection";
import { watchPageRefresh } from "./pageRefresh";
import { chatProfile } from "./sdk";

/** The sidebar and slash menu can wait for the reader. Keep their reads out of chat recovery. */
export function useChatUpdates(gateway: Gateway, onListChanged: () => void) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const refresh = useRef(onListChanged);
  refresh.current = onListChanged;
  const list = useListRecovery();
  const menu = useRef<ReturnType<typeof watchPageRefresh> | null>(null);

  useEffect(() => {
    // A frozen tab can miss a change altogether. After a long absence, read regardless.
    const sidebar = watchPageRefresh(() => refresh.current(), { afterHiddenMs: 30_000 });
    list.current = sidebar;
    let issued = 0;
    const commands = watchPageRefresh(() => {
      const profile = chatProfile();
      const mine = ++issued;
      gateway.call("commands.catalog", { profile }, 60_000).then((reply) => {
        if (mine === issued && profile === chatProfile()) setCatalog(parseCatalog(reply));
      }).catch(() => {});
    });
    // A remembered Bot Chat can change the profile while connecting. Read once on the
    // first successful connection, even if the gateway needs to retry that connection.
    const open = () => {
      if (menu.current || list.current !== sidebar) return;
      menu.current = commands;
      commands.now();
    };
    const off = gateway.onState((state) => { if (state === "open") open(); });
    gateway.connect().then(open, () => {});
    return () => {
      off();
      issued++;
      sidebar.stop();
      commands.stop();
      list.current = menu.current = null;
    };
  }, [gateway, list]);

  // The socket listeners do not need to re-subscribe when the list or the catalog changes.
  const listChanged = useCallback(() => list.current?.now(), []);
  const listChangedSoon = useCallback(() => list.current?.soon(1000), []);
  const loadCatalog = useCallback(() => { setCatalog(null); menu.current?.now(); }, []);
  return { catalog, listChanged, listChangedSoon, loadCatalog };
}
