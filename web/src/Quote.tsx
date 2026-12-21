import React, { useState } from "./react";
import { reportPreview } from "./reports";
import { Icon } from "./Icon";
import { t } from "./strings";

// Keep one lossless representation in drafts, retries, the queue and the gateway.
// Only fold a complete leading block. Never treat examples in a code fence as replies.
export function splitQuotes(text: string, composing = false) {
  const blocks: string[] = [];
  let start = 0;
  while (text.startsWith("> ", start)) {
    const end = text.indexOf("\n\n", start);
    if (end < 0 && composing) break;
    const block = text.slice(start, end < 0 ? undefined : end);
    if (!block.split("\n").every(line => line.startsWith("> "))) break;
    blocks.push(block);
    start = end < 0 ? text.length : end + 2;
  }
  return { blocks, prefix: text.slice(0, start), body: text.slice(start) };
}

function QuoteCard({ block, remove }: { block: string; remove?: () => void }) {
  const [open, setOpen] = useState(false);
  const text = block.replace(/^> /gm, "");
  return <div className="tl-quote">
    <button className="tl-quote-body" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <strong>{t.quote} <Icon name="caret-down" /></strong>
      <span>{open ? text : (reportPreview(text.slice(0, 512)) || text.slice(0, 512)).replace(/\s+/g, " ")}</span>
    </button>
    {remove && <button type="button" className="tl-quote-remove" title={t.remove + " · " + t.quote} aria-label={t.remove + " · " + t.quote} onClick={remove}>
      <Icon name="x" />
    </button>}
  </div>;
}

export function QuoteCards({ blocks, remove }: { blocks: string[]; remove?: (index: number) => void }) {
  if (!blocks.length) return null;
  return <div className="tl-quotes">
    {blocks.map((block, index) => <QuoteCard key={index + block} block={block} remove={remove && (() => remove(index))} />)}
  </div>;
}
