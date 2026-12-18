import { t } from "./strings";

/** Keep browser modality and focus return, even on top of another Talaria dialog.
 * The text may come from a server or file name. Never interpret it as markup. */
function ask(message: string, kind: "notice" | "confirm" | "input", initial = "", confirm?: string): Promise<string | null> {
  const root = document.querySelector(".tl-root");
  if (!root) return Promise.resolve(null);
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "tl-modal tl-link-dialog tl-question-dialog";
    dialog.setAttribute("aria-label", message);
    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = message;
    const input = document.createElement("input");
    const actions = document.createElement("div");
    actions.className = "tl-modal-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "tl-button";
    cancel.textContent = t.cancel;
    const submit = document.createElement("button");
    submit.className = "tl-button tl-primary";
    submit.textContent = kind === "notice" ? t.close : confirm ?? t.confirmAction;
    if (kind === "input") {
      input.className = "tl-field";
      input.value = initial;
      input.autocomplete = "off";
      label.append(input);
    }
    if (kind !== "notice") actions.append(cancel);
    actions.append(submit);
    form.append(label, actions);
    dialog.append(form);
    root.append(dialog);

    // Do not keep a question alive when its parent closes (e.g. a private form on tab hide).
    const parent = document.activeElement?.closest(".tl-modal");
    const removed = new MutationObserver(() => {
      if (!dialog.isConnected || parent?.isConnected === false) dismiss();
    });
    const dismiss = (answer: string | null = null) => {
      removed.disconnect();
      window.removeEventListener("pagehide", hide);
      dialog.close();
      dialog.remove();
      resolve(answer);
    };
    const hide = () => dismiss();
    removed.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("pagehide", hide);
    dialog.onkeydown = event => event.stopPropagation();
    dialog.oncancel = event => { event.preventDefault(); dismiss(); };
    cancel.onclick = hide;
    form.onsubmit = event => { event.preventDefault(); dismiss(input.value); };
    dialog.showModal();
    if (kind === "input") input.select();
    else (kind === "notice" ? submit : cancel).focus();
  });
}

export const askText = (message: string, initial?: string) => ask(message, "input", initial);
export const askConfirm = async (message: string, label?: string) => (await ask(message, "confirm", "", label)) !== null;
export const showNotice = (message: string) => ask(message, "notice");
