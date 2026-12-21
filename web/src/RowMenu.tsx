import React, { useLayoutEffect, useRef } from "./react";
import { Icon, type IconName } from "./Icon";
import { menuPosition } from "./menuPlace";
import { t } from "./strings";

export function rowAnchor(event: React.MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
  const trigger = event.currentTarget;
  const box = trigger.getBoundingClientRect();
  return { trigger, x: event.clientX || box.left, y: event.clientY || box.bottom };
}

export type RowAction = "new" | "manage" | "rename" | "pin" | "unread" | "copy" | "move" | "archive" | "delete";

interface Props {
  anchor: ReturnType<typeof rowAnchor>;
  agent?: boolean;
  pinned: boolean;
  unread?: boolean;
  archived?: boolean;
  canMove?: boolean;
  id?: string;
  close: () => void;
  choose: (action: RowAction) => void;
}

export function RowMenu({ anchor, agent, pinned, unread, archived, canMove, id, close, choose }: Props) {
  const item = (action: RowAction, icon: IconName, label: string) =>
    <button role="menuitem" tabIndex={-1} className={action === "delete" ? "tl-danger" : undefined}
      onClick={() => { close(); choose(action); }}><Icon name={icon} />{label}</button>;
  return <ActionMenu anchor={anchor} close={close}>
    {agent ? item("new", "chat-plus", t.newTopic) : item("rename", "pencil-simple", t.rename)}
    {!archived && item("pin", "push-pin", pinned ? t.unpin : t.pin)}
    {id && !archived && item("unread", unread ? "checks" : "envelope", unread ? t.markRead : t.markUnread)}
    {agent && item("manage", "gear-six", t.manage)}
    {id && item("copy", "copy", t.copyId)}
    {canMove && item("move", "folder-simple", t.moveToProject)}
    {!agent && <><hr />{item("archive", "archive", archived ? t.unarchive : t.archive)}
      {item("delete", "trash", t.delete)}</>}
  </ActionMenu>;
}

export function ActionMenu({ anchor, close, children }: Pick<Props, "anchor" | "close"> & { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(close);
  dismiss.current = close;
  useLayoutEffect(() => {
    const menu = ref.current!;
    const { left, top } = menuPosition(anchor.x, anchor.y, menu.offsetWidth, menu.offsetHeight, innerWidth, innerHeight);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.querySelector("button")?.focus({ preventScroll: true });
    const leave = () => dismiss.current();
    const outside = (e: Event) => { if (!menu.contains(e.target as Node)) leave(); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", leave);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", leave);
    };
  }, [anchor]);
  function keys(e: React.KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Tab") {
      e.stopPropagation();
      anchor.trigger.focus({ preventScroll: true });
      close();
      return;
    }
    const rows = Array.from(ref.current!.querySelectorAll("button"));
    const index = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? index + 1 : e.key === "ArrowUp" ? index - 1 :
      e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    rows[(next + rows.length) % rows.length].focus();
  }
  return <div ref={ref} role="menu" className="tl-menu tl-row-menu" onKeyDown={keys} onContextMenu={e => e.preventDefault()}>
    {children}
  </div>;
}
