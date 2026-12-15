// What a dialog does with the keyboard: Escape closes the one on top, focus starts inside it, stays
// inside while it is modal, and goes back to where it was when the dialog closes.
import { useEffect, useRef } from "./react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const NOT_TYPED = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]);

export interface KeyLike {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
  defaultPrevented?: boolean;
}

/**
 * What Escape means for the dialog on top. Not its business while an input method is composing:
 * that Escape closes the candidate list (229 is what a browser reports when it does not set
 * `isComposing`). With `guardFields`, the first Escape in a field being typed in only leaves the
 * field, so a slip of the hand does not throw away a form.
 */
export function escapeAction(event: KeyLike, typing: boolean, guardFields: boolean): "none" | "leave" | "close" {
  if (event.key !== "Escape" || event.defaultPrevented) return "none";
  if (event.isComposing || event.keyCode === 229) return "none";
  return typing && guardFields ? "leave" : "close";
}

/**
 * Where Tab goes from stop `at` of `count` (-1: focus is on none of them) so that it stays in the
 * dialog; null leaves the move to the browser.
 */
export function tabWrap(count: number, at: number, back: boolean): number | null {
  if (count === 0) return null;
  if (back) return at <= 0 ? count - 1 : null;
  return at === -1 || at === count - 1 ? 0 : null;
}

function isTyping(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return !NOT_TYPED.has(element.type);
  return element instanceof HTMLElement && element.isContentEditable;
}

/**
 * The select that has the keyboard: itself, or, where the page draws a select's list (the Font
 * menu, style.css), the entry of the open list that focus is on.
 */
const selectOf = (element: Element | null): HTMLSelectElement | null =>
  element instanceof HTMLSelectElement ? element : element instanceof HTMLOptionElement ? element.closest("select") : null;

/** Whether a select's list is open in the page. A browser that draws the list itself never says so. */
function listOpen(select: HTMLSelectElement | null): boolean {
  try {
    return !!select?.matches(":open");
  } catch {
    return false;
  }
}

/** The dialogs open now, the one on top last: only that one answers the keyboard. */
const open: object[] = [];

/**
 * Wires a dialog to the keyboard; put the returned ref on its element, with `tabIndex={-1}`.
 * `modal: false` is for a panel beside the page (a drawer): Escape and focus, but Tab may leave it.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void, options: { modal?: boolean; focus?: boolean; guardFields?: boolean; enabled?: boolean } = {}) {
  const ref = useRef<T | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const { modal = true, focus = true, guardFields = false, enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;
    const node = ref.current;
    const before = focus && document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = {};
    open.push(id);
    // A field that asked for focus keeps it; otherwise the dialog itself takes it, so Tab starts inside.
    if (focus && node && !node.contains(document.activeElement)) node.focus();

    const onKey = (event: KeyboardEvent) => {
      if (open[open.length - 1] !== id) return;
      const active = document.activeElement;
      const inside = !!node && !!active && node.contains(active);
      const select = selectOf(active);
      // An open list takes Escape first: the browser closes the list, and the dialog stays.
      if (event.key === "Escape" && listOpen(select)) return;
      if (event.key === "Tab" && modal && node) {
        const stops = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === active);
        // From an entry of an open list, Tab goes on from the select the list belongs to.
        const target = tabWrap(stops.length, inside ? stops.indexOf((select ?? active) as HTMLElement) : -1, event.shiftKey);
        if (stops.length === 0 || (!inside && target === null)) {
          event.preventDefault();
          node.focus();
        } else if (target !== null) {
          event.preventDefault();
          stops[target].focus();
        }
        return;
      }
      const action = escapeAction(event, inside && isTyping(active), guardFields);
      if (action === "none") return;
      event.preventDefault();
      if (action === "leave") node?.focus();
      else close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const at = open.indexOf(id);
      if (at >= 0) open.splice(at, 1);
      if (before && before !== document.body && document.contains(before)) before.focus();
    };
  }, [modal, focus, guardFields, enabled]);

  return ref;
}
