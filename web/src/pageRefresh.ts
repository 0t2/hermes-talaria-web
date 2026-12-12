// Only for reads that update a view. Chat delivery, socket recovery and user actions must
// continue while the page is in the background.
interface RefreshOptions {
  /** After a longer absence a frozen tab may have missed even the change event. */
  afterHiddenMs?: number;
  /** A scheduled report can still need a browser notification in the background. */
  background?: () => boolean;
}

/** Fold changes while hidden into a single read on return, including a back-forward cache restore. */
export function watchPageRefresh(read: () => void, options: RefreshOptions = {}) {
  let hiddenAt = document.hidden ? Date.now() : null;
  let parked = false;
  let stopped = false;
  let dirty = false;
  let timer: number | undefined;

  function cancel() {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  }

  const paused = () => parked || (document.hidden && !options.background?.());

  function now() {
    cancel();
    if (stopped) return;
    dirty = paused();
    if (!dirty) read();
  }

  /** The first change starts the wait. More changes during it cost no extra read. */
  function soon(ms: number) {
    if (stopped || timer !== undefined) return;
    if (paused()) dirty = true;
    else timer = window.setTimeout(now, ms);
  }

  /** Wait for the end of a burst instead, e.g. a job starting and ending. */
  function after(ms: number) {
    cancel();
    soon(ms);
  }

  function visibility() {
    if (document.hidden || parked) {
      hiddenAt ??= Date.now();
      if (timer !== undefined && paused()) {
        cancel();
        dirty = true;
      }
    } else if (hiddenAt !== null) {
      const away = Date.now() - hiddenAt;
      hiddenAt = null;
      if (dirty || (options.afterHiddenMs !== undefined && away >= options.afterHiddenMs)) now();
    }
  }
  function hide() {
    parked = true;
    visibility();
  }
  function show() {
    parked = false;
    visibility();
  }
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", show);
  function stop() {
    stopped = true;
    cancel();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", show);
  }
  return { now, soon, after, stop };
}
