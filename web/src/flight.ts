// One run of a piece of work at a time: callers that ask while it is under way share its outcome.

/**
 * `run` starts the work, or hands back the run already under way for the same `scope`. A new scope
 * (another chat was opened, say) starts its own run and stops handing out the old one.
 */
export class Flight<T> {
  private current: { scope: number; promise: Promise<T> } | null = null;

  run(scope: number, start: () => Promise<T>): Promise<T> {
    if (this.current?.scope === scope) return this.current.promise;
    const entry = { scope, promise: start() };
    this.current = entry;
    const done = () => {
      if (this.current === entry) this.current = null;
    };
    entry.promise.then(done, done);
    return entry.promise;
  }

  /** The run under way for `scope`, if there is one. */
  pending(scope: number): Promise<T> | null {
    return this.current?.scope === scope ? this.current.promise : null;
  }
}
