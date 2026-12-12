// Rows in the same scroll box can share one observer. An inner scroll box clips the document
// viewport, so apply the look-ahead margin to that box.
const observers = new WeakMap<Element | Document, IntersectionObserver>();
const waiting = new WeakMap<Element, () => void>();

/** Run once as a row approaches the viewport. The returned cleanup drops an unseen row. */
export function nearViewport(node: Element, run: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    run();
    return () => {};
  }
  const root = node.closest(".tl-scroll, .tl-mgmt-body");
  let observer = observers.get(root ?? document);
  if (!observer) {
    observer = new IntersectionObserver((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        const start = waiting.get(target);
        waiting.delete(target);
        observer.unobserve(target);
        if (target.isConnected) start?.();
      }
    }, { root, rootMargin: "360px 0px" });
    observers.set(root ?? document, observer);
  }
  waiting.set(node, run);
  observer.observe(node);
  return () => {
    if (waiting.get(node) !== run) return;
    waiting.delete(node);
    observer.unobserve(node);
  };
}

/** Limit simultaneous reads. Cancelling a queued read removes it immediately. Once started,
 * the read passes the same signal to fetch, and keeps its slot until fetch settles. */
export function limitReads(concurrency: number) {
  let active = 0;
  const queue = new Set<() => void>();
  return function schedule<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      signal.throwIfAborted();
      const cancel = () => {
        queue.delete(start);
        reject(signal.reason);
      };
      const start = async () => {
        queue.delete(start);
        signal.removeEventListener("abort", cancel);
        active++;
        try {
          const value = await read();
          signal.throwIfAborted();
          resolve(value);
        } catch (error) {
          reject(error);
        } finally {
          active--;
          queue.values().next().value?.();
        }
      };
      if (active < concurrency) void start();
      else {
        queue.add(start);
        signal.addEventListener("abort", cancel, { once: true });
      }
    });
  };
}
