// Rows in the same scroll box can share one observer. An inner scroll box clips the document
// viewport, so apply the look-ahead margin to that box.
const observers = new WeakMap<Element | Document, IntersectionObserver>();
const watching = new WeakMap<Element, (near: boolean) => void>();

/** Watch a row entering and leaving the area in which its contents should be ready. */
export function watchViewport(node: Element, change: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    change(true);
    return () => {};
  }
  const root = node.closest(".tl-scroll, .tl-mgmt-body");
  let observer = observers.get(root ?? document);
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target.isConnected) watching.get(target)?.(isIntersecting);
      }
    }, { root, rootMargin: "360px 0px" });
    observers.set(root ?? document, observer);
  }
  watching.set(node, change);
  observer.observe(node);
  return () => {
    if (watching.get(node) !== change) return;
    watching.delete(node);
    observer.unobserve(node);
  };
}

/** A file-list probe runs only once, even if the row later leaves and re-enters. */
export function nearViewport(node: Element, run: () => void): () => void {
  let stop = () => {};
  stop = watchViewport(node, (near) => {
    if (!near) return;
    stop();
    run();
  });
  return stop;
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
