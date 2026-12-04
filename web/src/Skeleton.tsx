// Placeholders shaped like what is coming, with a soft shimmer, instead of the word "Loading".
import React from "./react";
import { t } from "./strings";

type Kind = "rows" | "chat" | "stats" | "text" | "line";

const WIDTHS = [72, 54, 86, 63, 78, 47, 69];

export function Skeleton({ kind = "rows", count }: { kind?: Kind; count?: number }) {
  const n = count ?? (kind === "rows" ? 5 : kind === "chat" ? 3 : kind === "text" ? 6 : 1);
  return (
    <div className={`tl-skeleton tl-skeleton-${kind}`} role="status" aria-label={t.loading} aria-busy="true">
      {kind === "rows" &&
        Array.from({ length: n }, (_, i) => (
          <div key={i} className="tl-sk-row" style={{ animationDelay: `${i * 70}ms` }}>
            <span className="tl-sk tl-sk-dot" />
            <span className="tl-sk-lines">
              <span className="tl-sk" style={{ width: `${WIDTHS[i % WIDTHS.length]}%` }} />
              <span className="tl-sk tl-sk-sub" style={{ width: `${WIDTHS[(i + 3) % WIDTHS.length] / 2}%` }} />
            </span>
          </div>
        ))}
      {kind === "chat" &&
        Array.from({ length: n }, (_, i) => (
          <div key={i} className="tl-sk-turn">
            <span className="tl-sk tl-sk-bubble" />
            <span className="tl-sk" style={{ width: "88%" }} />
            <span className="tl-sk" style={{ width: `${WIDTHS[i % WIDTHS.length]}%` }} />
            <span className="tl-sk" style={{ width: `${WIDTHS[(i + 2) % WIDTHS.length] - 20}%` }} />
          </div>
        ))}
      {kind === "stats" && (
        <>
          <div className="tl-sk-stats">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="tl-sk-stat">
                <span className="tl-sk tl-sk-sub" style={{ width: "45%" }} />
                <span className="tl-sk tl-sk-big" style={{ width: "70%" }} />
              </span>
            ))}
          </div>
          <div className="tl-sk-bars">
            {[38, 64, 52, 71, 80, 88, 76].map((h, i) => (
              <span key={i} className="tl-sk tl-sk-bar" style={{ height: `${h}%`, animationDelay: `${i * 90}ms` }} />
            ))}
          </div>
        </>
      )}
      {kind === "text" &&
        Array.from({ length: n }, (_, i) => <span key={i} className="tl-sk" style={{ width: `${WIDTHS[i % WIDTHS.length] + 10}%` }} />)}
      {kind === "line" && <span className="tl-sk tl-sk-field" />}
    </div>
  );
}
