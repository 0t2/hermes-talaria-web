// The way to make a new thing in a list: a row across the top of that list, a plus and the words,
// the same in every tab (New chat, New job, New task, New bot, New group chat, and the files' three).
import { useConnected } from "./connection";
import { Icon, type IconName } from "./Icon";
import React from "./react";

/** Holds a list's entries: one fills the row, several share it and wrap whole. */
export function NewEntries({ children }: { children: React.ReactNode }) {
  return <div className="tl-new-row">{children}</div>;
}

export function NewEntry({
  label,
  onClick,
  icon = "plus",
  disabled,
  pressed,
  title,
}: {
  label: string;
  onClick: () => void;
  icon?: IconName;
  disabled?: boolean;
  /** For an entry that opens a form in place and closes it again. */
  pressed?: boolean;
  title?: string;
}) {
  const connected = useConnected();
  return (
    <button className={`tl-row tl-new-entry ${pressed ? "tl-new-entry-on" : ""}`} onClick={onClick} disabled={disabled || !connected} aria-pressed={pressed} title={title}>
      <Icon name={icon} />
      <span className="tl-row-title">{label}</span>
    </button>
  );
}
