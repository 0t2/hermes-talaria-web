import { useCallback, useMemo, useRef, useState } from "./react";
import type { Pending } from "./attachments";
import { chatProfile, selectedProfile } from "./sdk";
import { draftKey, draftsFor, hasTopicDraft, editDraft, emptyDraft, type Drafts } from "./workspace";

type Change<T> = T | ((current: T) => T);

// The map is owned by the tab, above the screens keyed by the default agent.
// Only the active composer and selection reset when a different agent is picked.
export function useTabDrafts() {
  return useState<Drafts>(() => new Map());
}

export function useDrafts([drafts, update]: ReturnType<typeof useTabDrafts>) {
  const [selected, select] = useState<string | null>(null);
  // Async file preparation and dictation can outlive a switch. Bind them to the
  // original composer, even when its first send gives it a stored session id.
  const current = useRef({ key: draftKey(selectedProfile(), null) });
  const [composer, show] = useState(current.current);
  const setSelected = useCallback((id: string | null, created = false) => {
    const key = draftKey(chatProfile(), id);
    if (created) {
      const old = current.current.key;
      current.current.key = key;
      update((prev) => {
        if (!prev.has(old) || old === key) return prev;
        const next = new Map(prev);
        next.set(key, prev.get(old)!);
        next.delete(old);
        return next;
      });
    } else {
      current.current = { key };
      show(current.current);
    }
    select(id);
  }, []);
  const setDraft = useCallback((value: Change<string>, target = current.current) => {
    const key = target.key;
    update((prev) => editDraft(prev, key, (d) => ({ ...d, draft: typeof value === "function" ? value(d.draft) : value })));
  }, []);
  const setPending = useCallback((value: Change<Pending[]>, target = current.current) => {
    const key = target.key;
    update((prev) => editDraft(prev, key, (d) => ({ ...d, pending: typeof value === "function" ? value(d.pending) : value })));
  }, []);
  const input = useMemo(() => ({
    setDraft: (value: Change<string>) => setDraft(value, composer),
    setPending: (value: Change<Pending[]>) => setPending(value, composer),
  }), [composer, setDraft, setPending]);
  const draftIds = useMemo(() => draftsFor(drafts, selectedProfile()), [drafts]);
  return { hasNewDraft: (profile: string) => hasTopicDraft(drafts, profile), current, selected, setSelected, ...drafts.get(composer.key) ?? emptyDraft, setDraft, setPending, input, draftIds };
}
