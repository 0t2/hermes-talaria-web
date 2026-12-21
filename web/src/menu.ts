// Keep keyboard shortcuts and routes independent from the order on screen.
export const homeTabs = ["chats", "inbox", "files", "jobs", "boards"] as const;
export type Tab = typeof homeTabs[number];
export interface Menu { order: Tab[]; hidden: Tab[] }

export function readMenu(raw: string | null): Menu {
  let value: Partial<Menu> | null = null;
  try { value = JSON.parse(raw || "null"); } catch { /* Use the defaults. */ }
  const saved = Array.isArray(value?.order) ? value.order : [];
  const order = [...new Set([...saved.filter(id => homeTabs.includes(id)), ...homeTabs])];
  return { order, hidden: order.filter(id => id !== "chats" && Array.isArray(value?.hidden) && value.hidden.includes(id)) };
}

export function move(menu: Menu, tab: Tab, index: number): Menu {
  if (index < 0 || index >= menu.order.length) return menu;
  const order = menu.order.filter(id => id !== tab);
  order.splice(index, 0, tab);
  return { ...menu, order };
}

export function tabsFor(menu: Menu, current: Tab | null) {
  const overflow = menu.order.filter(id => id !== current && menu.hidden.includes(id));
  const shown: (Tab | "more" | "settings")[] = menu.order.filter(id => !overflow.includes(id));
  if (overflow.length) shown.push("more");
  shown.push("settings");
  return { shown, overflow };
}
