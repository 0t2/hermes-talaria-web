import { onPhoto } from "./photoBounds";
import React, { useRef, useState } from "./react";
import { Icon } from "./Icon";
import { useDialog } from "./dialog";
import { t } from "./strings";
import type { Pending } from "./attachments";

type Photo = Extract<Pending, {kind: "image"}>;
type Point = { x: number; y: number };
const fit = { scale: 1, x: 0, y: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Each slide owns its gestures. Changing the image resets both pan and zoom. */
function Slide({ photo, move, close }: { photo: Photo; close: () => void; move: (step: number) => void }) {
  const [view, set] = useState(fit);
  const pointers = useRef(new Map<number, Point>()).current;
  const start = useRef<Point | null>(null);
  const dragged = useRef(false);
  const tap = useRef({ time: 0, x: 0, y: 0 });
  const image = useRef<HTMLImageElement>(null);

  function zoom(scale: number, x = view.x, y = view.y) {
    const img = image.current!;
    const limit = (size: number, offset: number) => {
      const max = size * (scale - 1) / 2;
      return Math.max(-max, Math.min(max, offset));
    };
    scale = Math.max(1, Math.min(6, scale));
    set({ scale, x: limit(img.clientWidth, x), y: limit(img.clientHeight, y) });
  }

  return <div className="tl-draft-slide"
    onPointerDown={e => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const point = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, point);
      dragged.current = false;
      start.current = pointers.size === 1 ? point : null;
      if (!start.current) tap.current.time = 0;
    }}
    onPointerMove={e => {
      const was = pointers.get(e.pointerId);
      if (!was) return;
      const now = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, now);
      if (start.current && distance(start.current, now) >= 10) dragged.current = true;
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) zoom(view.scale * distance(other, now) / Math.max(1, distance(other, was)));
      else if (view.scale > 1) zoom(view.scale, view.x + now.x - was.x, view.y + now.y - was.y);
    }}
    onPointerCancel={e => { pointers.delete(e.pointerId); start.current = null; }}
    onPointerUp={e => {
      if (!pointers.delete(e.pointerId) || !start.current) return;
      const here = { x: e.clientX, y: e.clientY };
      const down = start.current;
      const dx = here.x - down.x, dy = here.y - down.y;
      start.current = null;
      if (view.scale === 1 && Math.abs(dx) > Math.max(45, Math.abs(dy))) move(dx < 0 ? 1 : -1);
      else if (!dragged.current && Math.hypot(dx, dy) < 10) {
        if (!onPhoto(image.current!, down) && !onPhoto(image.current!, here)) return close();
        if (tap.current.time && e.timeStamp - tap.current.time < 350 && distance(tap.current, here) < 32) {
          zoom(view.scale === 1 ? 2 : 1);
          tap.current.time = 0;
        } else tap.current = { time: e.timeStamp, ...here };
      }
    }}>
    <img ref={image} draggable={false} alt={photo.name} src={photo.dataUrl}
      style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} />
    <div className="tl-draft-zoom" onPointerDown={e => e.stopPropagation()}>
      <button type="button" disabled={view.scale === 1} aria-label={t.zoomOut} onClick={() => zoom(view.scale / 1.5)}>−</button>
      <button type="button" onClick={() => zoom(1)}>{Math.round(view.scale * 100)}%</button>
      <button type="button" disabled={view.scale === 6} aria-label={t.zoomIn} onClick={() => zoom(view.scale * 1.5)}>+</button>
    </div>
  </div>;
}

export function DraftGallery({ photos, index, select, close }: {
  photos: Photo[]; index: number; select: (id: string) => void; close: () => void;
}) {
  const dialog = useDialog(close);
  const photo = photos[index];
  function move(step: number) {
    const next = photos[index + step];
    if (next) select(next.id);
  }
  return <div className="tl-modal-back tl-draft-gallery" role="dialog" aria-modal="true" ref={dialog} tabIndex={-1}
    aria-label={t.preview} onKeyDown={e => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }
      if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
    }}>
    <Slide key={photo.id} photo={photo} move={move} close={close} />
    <header>
      <span aria-live="polite">{index + 1} / {photos.length}　{photo.name}</span>
      <button type="button" onClick={close} aria-label={t.close}><Icon name="x" /></button>
    </header>
    {[-1, 1].map(step => photos[index + step] &&
      <button type="button" className={step < 0 ? "tl-draft-prev" : "tl-draft-next"} key={step}
        aria-label={t.preview + " " + photos[index + step].name} onClick={() => move(step)}>
        <Icon name={step < 0 ? "caret-left" : "caret-right"} />
      </button>)}
  </div>;
}
