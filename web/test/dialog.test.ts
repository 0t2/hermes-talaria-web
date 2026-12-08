import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeAction, tabWrap } from "../src/dialog";

test("Escape closes a dialog, but not while an input method is composing", () => {
  assert.equal(escapeAction({ key: "Escape" }, false, false), "close");
  assert.equal(escapeAction({ key: "Escape" }, true, false), "close");
  assert.equal(escapeAction({ key: "Escape", isComposing: true }, true, false), "none");
  // What a browser sends for an input method's key when it leaves isComposing unset.
  assert.equal(escapeAction({ key: "Escape", keyCode: 229 }, true, true), "none");
  assert.equal(escapeAction({ key: "Enter" }, false, false), "none");
  // Something inside already took it (a menu, a field's own cancel).
  assert.equal(escapeAction({ key: "Escape", defaultPrevented: true }, false, false), "none");
});

test("in a guarded dialog the first Escape leaves the field and the next one closes", () => {
  assert.equal(escapeAction({ key: "Escape" }, true, true), "leave");
  assert.equal(escapeAction({ key: "Escape" }, false, true), "close");
});

test("Tab wraps at the ends of a dialog and is left alone in between", () => {
  assert.equal(tabWrap(3, 2, false), 0);
  assert.equal(tabWrap(3, 0, true), 2);
  assert.equal(tabWrap(3, 1, false), null);
  assert.equal(tabWrap(3, 1, true), null);
  // Focus on the dialog itself, or outside it: Tab goes to the first stop, Shift+Tab to the last.
  assert.equal(tabWrap(3, -1, false), 0);
  assert.equal(tabWrap(3, -1, true), 2);
  assert.equal(tabWrap(0, -1, false), null);
});
