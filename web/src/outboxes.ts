import type { Pending } from "./attachments";
import type { SentMark } from "./chatFlow";

export interface Waiting {
  id: string;
  text: string;
  attachments: Pending[];
}

/** A message whose prompt.submit lost its answer, with the files it carried. */
export interface Unsent {
  text: string;
  attachments: Pending[];
}

export type Unconfirmed = Unsent & SentMark & { submissionId?: string; key?: string };
// Hermes echoes the submission id but omits pictures from pending rows. Keep only
// this tab's own previews, keyed within the original profile and conversation.
export type QueuedPhotos = { images: Extract<Pending, { kind: "image" }>[]; submitted: boolean };
// session.steer may be acknowledged without ever appearing in pending or replay.
export type LocalSteers = { runtime: string; generation: number; epoch: string; texts: string[] };
export type Outbox = { steers?: LocalSteers; photos: Map<string, QueuedPhotos>; steering?: string; waiting: Waiting[]; held: boolean; unsure: Unconfirmed[]; unsent: Unsent[] };
const emptyOutbox = (): Outbox => ({ photos: new Map(), waiting: [], held: false, unsure: [], unsent: [] });

/** One map per signed-in tab. A captured box remains the destination for late upload results. */
export class Outboxes {
  private boxes = new Map<string, Outbox>();

  at(key: string) {
    let box = this.boxes.get(key);
    if (!box) this.boxes.set(key, box = emptyOutbox());
    return box;
  }

  select(old: string, next: string, created: boolean) {
    const box = this.at(old);
    if (created && old !== next) {
      this.boxes.delete(old);
      this.boxes.set(next, box);
    } else if (box.waiting.length) {
      box.held = true;
    }
  }

  counts() {
    const counts = new Map<string, number>();
    for (const [key, box] of this.boxes) {
      const count = box.waiting.length + box.unsent.length + box.unsure.length;
      if (count) counts.set(key, count);
    }
    return counts;
  }
}
