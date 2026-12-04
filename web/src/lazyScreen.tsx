// Screens loaded on first use, and a boundary that keeps a failed load from taking the whole tab down.
// A chunk can fail to arrive (a network blip, or the plugin replaced while the tab is open: chunk names
// are hashed), and React.lazy keeps that failure for good, so a retry needs a new React.lazy.
import React from "./react";
import { t } from "./strings";

/** Resets for the screens whose load failed; Retry runs them so the next render imports again. */
const failed = new Set<() => void>();

/** A screen loaded the first time it renders; after a failed load, ScreenBoundary's Retry imports it again. */
export function lazyScreen<P extends object>(load: () => Promise<React.ComponentType<P>>): React.FC<P> {
  const make = () =>
    React.lazy(() =>
      load().then(
        (component) => ({ default: component }),
        (e) => {
          failed.add(reset);
          throw e;
        },
      ),
    );
  let current = make();
  function reset() {
    current = make();
  }
  // Reads `current` on each render, so a reset takes effect without the parent knowing.
  const Screen: React.FC<P> = (props) => React.createElement(current as React.ComponentType<P>, props);
  return Screen;
}

interface BoundaryProps {
  children?: React.ReactNode;
  /** When it changes (another room or tool), a shown failure is cleared and the new screen tried. */
  resetKey?: unknown;
}

/** Shows a short note with Retry in place of a screen that failed, instead of unmounting Talaria. */
export class ScreenBoundary extends React.Component<BoundaryProps, { error: unknown }> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("failed") };
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.retry();
  }

  retry = () => {
    for (const reset of failed) reset();
    failed.clear();
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="tl-note tl-error" role="alert">
        {t.screenLoadFailed}{" "}
        <button className="tl-link" onClick={this.retry}>
          {t.retry}
        </button>
      </div>
    );
  }
}
