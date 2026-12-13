// Only the REST rows of the open chat. Gateway replay and live bubbles are laid over these
// afterwards, so a late history read never writes directly to the live transcript.
import { useCallback, useEffect, useRef, useState } from "./react";
import { loadMessages, PAGE_SIZE, type MessageRow } from "./api";
import { buildTranscript, type Item } from "./transcript";
import { message } from "./util";

/** Return whether there may be older rows, or undefined to preserve the previous answer. */
export function mergeNewest(rows: Map<number, MessageRow>, messages: MessageRow[]) {
  // No overlap means there's a gap in the history. A queued prompt can also be withdrawn
  // and rewritten under a new id inside an otherwise continuous page.
  const ids = new Set(messages.map((row) => row.id));
  if (!messages.some((row) => rows.has(row.id))) rows.clear();
  else {
    const oldest = Math.min(...ids);
    for (const id of rows.keys()) if (id >= oldest && !ids.has(id)) rows.delete(id);
  }
  for (const row of messages) rows.set(row.id, row);
  if (rows.size === ids.size) return messages.length >= PAGE_SIZE;
}

/** A full but repeated page must not keep pagination or a branch read going forever. */
export function mergeOlder(rows: Map<number, MessageRow>, messages: MessageRow[]) {
  const before = rows.size;
  for (const row of messages) rows.set(row.id, row);
  return messages.length >= PAGE_SIZE && rows.size > before;
}

/** A branch needs the entire parent. Keep these extra pages out of the chat on screen. */
export async function branchRows(id: string, held: ReadonlyMap<number, MessageRow>, signal: AbortSignal, profile: string) {
  const all = new Map(held);
  for (;;) {
    signal.throwIfAborted();
    const page = await loadMessages(id, all.size, signal, profile);
    signal.throwIfAborted();
    if (!mergeOlder(all, page.messages)) return [...all.values()];
  }
}

export function useChatHistory(storedId: { current: string | null }, setError: (error: string) => void) {
  const [history, setHistory] = useState<Item[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const historyRef = useRef<Item[]>([]);
  const rows = useRef(new Map<number, MessageRow>());
  const older = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const historySignal = useCallback(() => (controller.current ??= new AbortController()).signal, []);

  const discard = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    rows.current.clear();
    historyRef.current = [];
    older.current = false;
  }, []);
  useEffect(() => discard, [discard]);

  const [historyReady, setHistoryReady] = useState(false);
  const resetHistory = useCallback(() => {
    discard();
    setHistoryReady(false);
    setHistory(historyRef.current);
    setHasOlder(false);
    setLoadingOlder(false);
  }, [discard]);

  const rebuild = useCallback(() => {
    // Settle can need the new rows before React's next render.
    historyRef.current = buildTranscript([...rows.current.values()]);
    setHistory(historyRef.current);
  }, []);

  const reloadNewest = useCallback(async (id: string) => {
    const signal = historySignal();
    const page = await loadMessages(id, 0, signal).catch((error) => {
      if (signal.aborted) return null;
      throw error;
    });
    if (!page || signal.aborted) return false;
    storedId.current = page.sessionId;
    const more = mergeNewest(rows.current, page.messages);
    if (more !== undefined) setHasOlder(more);
    rebuild();
    setHistoryReady(true);
    return true;
  }, [historySignal, rebuild, storedId]);

  const loadOlder = useCallback(async () => {
    const id = storedId.current;
    if (!id || older.current) return;
    const signal = historySignal();
    older.current = true;
    setLoadingOlder(true);
    try {
      const page = await loadMessages(id, rows.current.size, signal);
      if (signal.aborted) return;
      setHasOlder(mergeOlder(rows.current, page.messages));
      rebuild();
    } catch (e) {
      if (!signal.aborted) setError(message(e));
    } finally {
      if (!signal.aborted) {
        older.current = false;
        setLoadingOlder(false);
      }
    }
  }, [historySignal, rebuild, setError, storedId]);

  return { historyReady, history, historyRef, rows, hasOlder, loadingOlder, loadOlder, reloadNewest, resetHistory, rebuild, historySignal };
}
