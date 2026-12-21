import React, { useRef, useState } from "./react";
import { Icon, type IconName } from "./Icon";
import { ActionMenu, rowAnchor } from "./RowMenu";
import { readMenu, move, tabsFor, type Tab, type Menu } from "./menu";
import { t } from "./strings";

const key = "talaria:main-menu";
function load() {
  try { return readMenu(localStorage.getItem(key)); } catch { return readMenu(null); }
}
let menu = load();
const listeners = new Set<() => void>();
function publish(next: Menu) {
  menu = next;
  listeners.forEach(fn => fn());
}
function save(next: Menu) {
  try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* This page still follows the choice. */ }
  publish(next);
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
if (typeof window !== "undefined") window.addEventListener("storage", e => { if (!e.key || e.key === key) publish(load()); });
const useMenu = () => React.useSyncExternalStore(subscribe, () => menu);
const labels = (): Record<Tab | "settings" | "more", [string, IconName, string?]> => ({
  chats: [t.tabChats, "chats", t.viewChats], inbox: [t.tabInbox, "envelope", t.inbox],
  files: [t.viewFiles, "folder"], jobs: [t.feed_routines, "clock"], boards: [t.viewBoards, "kanban"],
  more: [t.more, "dots-three"], settings: [t.tabSettings, "gear-six", t.system],
});
function toggle(tab: Tab) {
  save({ ...menu, hidden: menu.hidden.includes(tab) ? menu.hidden.filter(id => id !== tab) : [...menu.hidden, tab] });
}

export function MainTabs({ current, count, rooms, chats, select }: {
  current: Tab | null; count: number; rooms: boolean; chats: boolean;
  select: (tab: Tab | "settings") => void;
}) {
  const { shown, overflow } = tabsFor(useMenu(), current);
  const [anchor, setAnchor] = useState<ReturnType<typeof rowAnchor>>();
  const items = labels();
  const close = () => setAnchor(undefined);
  return <>
    <div className={current ? "tl-mode" : "tl-focus-items"} role={current ? "tablist" : undefined}>
      {shown.map(id => {
        const [label, icon, full] = items[id];
        const name = !current && id === "chats" ? t.allChats : full ?? label;
        const inbox = id === "inbox" || id === "more" && overflow.includes("inbox");
        const unread = id === "chats" ? chats : inbox && rooms;
        const tab = current && id !== "settings" && id !== "more";
        return <button key={id} role={tab ? "tab" : "button"} aria-selected={tab ? current === id : undefined}
          aria-haspopup={id === "more" ? "menu" : undefined} aria-expanded={id === "more" ? !!anchor : undefined}
          aria-label={inbox && count ? name + " · " + count : unread ? t.tabHasUnread.replace("{tab}", name) : name}
          className={!current ? "tl-focus-side-item" : current === id ? "tl-mode-on" : ""} title={name}
          onClick={e => id === "more" ? setAnchor(rowAnchor(e)) : select(id)}>
          <span className="tl-tab-icon"><Icon name={icon} />
            {inbox && count > 0 ? <span className="tl-inbox-count">{count > 99 ? "99+" : count}</span>
              : unread && <span className="tl-tab-dot" />}
          </span>
          <span className="tl-tab-label">{current ? label : name}</span>
        </button>;
      })}
    </div>
    {anchor && overflow.length > 0 && <ActionMenu anchor={anchor} close={close}>
      {overflow.map(id => <div key={id} className="tl-nav-row">
        <button role="menuitem" tabIndex={-1} onClick={() => { close(); select(id); }}>
          <Icon name={items[id][1]} />{items[id][0]}{id === "inbox" && count > 0 && " · " + count}
        </button>
        <button role="menuitem" tabIndex={-1} title={t.menuRestore} aria-label={t.menuRestore + " · " + items[id][0]}
          onClick={() => { close(); toggle(id); }}><Icon name="arrow-up" /></button>
      </div>)}
    </ActionMenu>}
  </>;
}

export function MenuEditor() {
  const model = useMenu();
  const items = labels();
  const [target, setTarget] = useState<Tab>();
  const drag = useRef<{ tab: Tab; start: number } | null>(null);
  function cancel() { drag.current = null; setTarget(undefined); }
  return <section className="tl-panel">
    <div className="tl-panel-title tl-env-heading">{t.mainMenu}
      <button className="tl-inline-action" onClick={() => save(readMenu(null))}>{t.menuReset}</button>
    </div>
    <div className="tl-mgmt-sub">{t.menuHint}</div>
    {model.order.map((id, i) => {
      const [label, icon] = items[id];
      return <div className="tl-nav-row" key={id} data-tab={id} data-drop={target === id}>
        <span className="tl-grip" aria-hidden="true" onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { tab: id, start: e.timeStamp };
        }} onPointerMove={e => {
          if (drag.current?.tab !== id || e.pointerType === "touch" && e.timeStamp - drag.current.start < 250) return;
          const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-tab]");
          setTarget(model.order.find(tab => tab === row?.dataset.tab));
        }} onPointerUp={() => {
          if (drag.current?.tab === id && target) save(move(model, id, model.order.indexOf(target)));
          cancel();
        }} onLostPointerCapture={cancel}>⠿</span>
        <span><Icon name={icon} /> {label}</span>
        {[-1, 1].map(step => {
          const action = (step < 0 ? t.menuUp : t.menuDown) + " · " + label;
          return <button key={step} disabled={!model.order[i + step]} className="tl-head-icon" aria-label={action}
            title={action} onClick={() => save(move(model, id, i + step))}>{step < 0 ? "↑" : "↓"}</button>;
        })}
        {id === "chats" ? <small>{t.menuAlways}</small> :
          <input className="tl-switch" type="checkbox" role="switch" checked={!model.hidden.includes(id)} aria-label={label}
            onChange={() => toggle(id)} />}
      </div>;
    })}
    <div className="tl-nav-row"><span><Icon name="gear-six" /> {t.tabSettings}</span><small>{t.menuLast}</small></div>
  </section>;
}
