import React, { useState } from "./react";
import { deleteSession, type SessionRow } from "./api";
import { askConfirm, showNotice } from "./question";
import { selectedProfile } from "./sdk";
import { t } from "./strings";
import { message } from "./util";
import { draftKey } from "./workspace";

/** Keep in-flight deletions visible across list changes. Only confirmation can
 * change the open conversation: a late response must never replace a new draft. */
export function useChatDeletion(
  start: (profile: string, id: string) => void,
  removed: (profile: string, id: string) => void,
) {
  const [pending, setPending] = useState(new Set<string>());
  const busy = (id: string, profile = selectedProfile()) => pending.has(draftKey(profile, id));
  const remove = async (row: SessionRow, profile = selectedProfile()) => {
    const title = row.title || row.preview || t.untitled;
    if (busy(row.id, profile) || !await askConfirm(t.deleteConfirm.replace("{title}", title))) return false;
    const key = draftKey(profile, row.id);
    const owner = profile ?? "default";
    setPending(prev => new Set(prev).add(key));
    try {
      start(owner, row.id);
      await deleteSession(row.id, profile);
      removed(owner, row.id);
      return true;
    } catch (e) {
      const reason = (e as { status?: number }).status === 409 ? t.busyChat : message(e);
      void showNotice(title + "\n" + reason);
      return false;
    } finally {
      setPending(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };
  return { busy, remove };
}

export type ChatDeletion = ReturnType<typeof useChatDeletion>;

export function Deleting() {
  return <span className="tl-deleting" role="status"><span className="tl-spinner" aria-hidden />{t.deleting}</span>;
}
