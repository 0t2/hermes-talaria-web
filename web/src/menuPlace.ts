// A row menu opens below its row. Near the bottom of a list that would put it outside the list or
// the window, where it cannot be seen or scrolled to: there it opens above the row instead.

/** A `ref` for a `.tl-menu` inside a row. */
export function placeMenu(menu: HTMLElement | null) {
  if (!menu) return;
  menu.classList.remove("tl-menu-up");
  const box = menu.getBoundingClientRect();
  let bottom = window.innerHeight;
  let top = 0;
  for (let el = menu.parentElement; el; el = el.parentElement) {
    if (/auto|scroll|hidden/.test(getComputedStyle(el).overflowY)) {
      const clip = el.getBoundingClientRect();
      bottom = Math.min(bottom, clip.bottom);
      top = Math.max(top, clip.top);
      break;
    }
  }
  const row = menu.parentElement?.getBoundingClientRect();
  if (box.bottom > bottom && row && row.top - box.height >= top) menu.classList.add("tl-menu-up");
}

/** Keep a pointer menu inside the viewport, including near the bottom of the list. */
export function menuPosition(x: number, y: number, width: number, height: number, vw: number, vh: number) {
  return { left: Math.max(8, Math.min(x, vw - width - 8)), top: Math.max(8, Math.min(y, vh - height - 8)) };
}
