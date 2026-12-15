import { afterEach, beforeEach, mock, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { drawAgentFiles, readImageDataUrl, watchAttachment } from "../src/agentFiles";
import { nearViewport } from "../src/nearViewport";

// Give each test control of viewport changes and time. No layout is needed: the previously
// displayed box has a known size, and the frame can take and lose focus.
const watched = new Set<Box>();
let visit: (node: Box, near: boolean) => void;
class Observer {
  constructor(callback: IntersectionObserverCallback) {
    visit = (node, near) => {
      const target: Element = node.element;
      callback([{ target, isIntersecting: near } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    };
  }
  observe(node: Box) { watched.add(node); }
  unobserve(node: Box) { watched.delete(node); }
}
class Box {
  constructor(readonly tag = "span") {}
  readonly element = this as unknown as HTMLElement;
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly classList = { add() {}, toggle() {}, remove() {} };
  className = "";
  src = "";
  srcdoc = "";
  children: Box[] = [];
  isConnected = true;
  get firstElementChild() { return this.children[0]; }
  getBoundingClientRect() { return { width: 210, height: 147.5 }; }
  closest() { return null; }
  setAttribute() {}
  removeAttribute(name: string) { if (name === "src") this.src = ""; }
  decode() { return Promise.resolve(); }
  addEventListener() {}
  append(...children: Box[]) { this.children.push(...children); }
  appendChild(child: Box) { this.append(child); }
  replaceChildren(child: Box) { this.disconnect(); this.children = [child]; }
  disconnect() {
    for (const child of this.children) {
      child.isConnected = false;
      child.disconnect();
    }
  }
  querySelector(tag: string): Box | undefined {
    if (this.tag === tag) return this;
    for (const child of this.children) {
      const match = child.querySelector(tag);
      if (match) return match;
    }
  }
  contains(target: Box): boolean { return this === target || this.children.some((child) => child.contains(target)); }
}

const listeners = new Map<string, () => void>();
const events = {
  addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
  removeEventListener: (type: string) => listeners.delete(type),
};
Object.assign(globalThis, { ...events, IntersectionObserver: Observer, getComputedStyle: () => ({ getPropertyValue: () => "" }) });
Object.assign(document, { ...events, createElement: (tag: string) => new Box(tag), querySelector: () => null });
const realFetch = globalThis.fetch;
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function delayImages(t: TestContext) {
  const images: Box[] = [];
  const decodes: { image: Box; finish: () => void; fail: () => void }[] = [];
  t.mock.method(document, "createElement", (tag: string) => {
    const box = new Box(tag);
    if (tag === "img") images.push(box);
    return box;
  });
  t.mock.method(Box.prototype, "decode", function (this: Box) {
    return new Promise<void>((finish, fail) => decodes.push({ image: this, finish, fail }));
  });
  return { decodes, sources: () => images.map((image) => image.src).filter(Boolean) };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
  assert.equal(watched.size, 0);
  assert.equal(listeners.size, 0);
});

test("a short excursion keeps the same picture, a longer one keeps only its dimensions", async () => {
  const slot = new Box();
  let reads = 0;
  globalThis.fetch = async () => {
    reads++;
    return Response.json({ dataUrl: "data:image/png;base64,YQ==" });
  };
  const stop = watchAttachment(slot.element, "chart.png", "chart.png", "one", "work");
  visit(slot, true);
  await settle();
  const original = slot.firstElementChild;
  assert.equal(original.tag, "button");
  assert.equal(original.className, "tl-image-button");
  assert.equal(original.firstElementChild.tag, "img");
  visit(slot, false);
  mock.timers.tick(500);
  visit(slot, true);
  mock.timers.tick(2000);
  assert.equal(slot.firstElementChild, original);
  visit(slot, false);
  mock.timers.tick(1000);
  assert.equal(original.isConnected, false);
  assert.deepEqual(slot.firstElementChild.style, { width: "210px", height: "147.5px" });
  visit(slot, true);
  await settle();
  assert.notEqual(slot.firstElementChild, original);
  assert.equal(slot.firstElementChild.firstElementChild.src, original.firstElementChild.src);
  assert.equal(reads, 1);
  stop();
});

test("an interrupted read cannot paint over a new picture in the same slot", async () => {
  const slot = new Box();
  const reads: { url: string; signal: AbortSignal; finish: (dataUrl: string) => void }[] = [];
  globalThis.fetch = (url, init) => new Promise<Response>((resolve) => {
    const finish = (dataUrl: string) => resolve(Response.json({ dataUrl }));
    reads.push({ url: String(url), signal: init!.signal!, finish });
  });
  const stop = watchAttachment(slot.element, "logo.png", "logo.png", "first", "work");
  visit(slot, true);
  visit(slot, false);
  assert.equal(reads[0].signal.aborted, true);
  visit(slot, true);
  assert.equal(reads[1].signal.aborted, false);
  stop();
  assert.equal(reads[1].signal.aborted, true);
  const close = watchAttachment(slot.element, "logo.png", "logo.png", "second", "home");
  visit(slot, true);
  assert.match(reads[2].url, /profile=home&session_id=second/);
  reads[2].finish("data:image/png;base64,Yg==");
  await settle();
  reads[0].finish("data:image/png;base64,YQ==");
  reads[1].finish("data:image/png;base64,YQ==");
  await settle();
  assert.equal(slot.firstElementChild.firstElementChild.src, "data:image/png;base64,Yg==");
  close();
});

test("leaving during decode clears the source and a late result cannot replace the retry", async (t) => {
  const { decodes } = delayImages(t);
  const slot = new Box();
  let reads = 0;
  const dataUrl = "data:image/png;base64,Yw==";
  globalThis.fetch = async () => {
    reads++;
    return Response.json({ dataUrl });
  };
  const stop = watchAttachment(slot.element, "slow.png", "slow.png", "one", "work");
  visit(slot, true);
  await settle();
  assert.equal(decodes[0].image.src, dataUrl);
  visit(slot, false);
  assert.equal(decodes[0].image.src, "");
  visit(slot, true);
  await settle();
  assert.equal(reads, 1);
  assert.equal(slot.firstElementChild.className, "tl-file-chip");
  decodes[1].finish();
  await settle();
  assert.equal(slot.firstElementChild.firstElementChild, decodes[1].image);
  decodes[0].finish();
  await settle();
  assert.equal(slot.firstElementChild.firstElementChild, decodes[1].image);
  stop();
  assert.equal(decodes[1].image.src, dataUrl, "a completed decode no longer listens for abort");
});

test("cached and inline images share two decode slots before src is assigned", async (t) => {
  const { decodes, sources } = delayImages(t);
  const urls = ["a", "b", "c", "d", "e"].map((s) => "data:image/png;base64," + btoa(s));
  let reads = 0;
  globalThis.fetch = async () => {
    reads++;
    return Response.json({ dataUrl: urls[0] });
  };
  await readImageDataUrl("cached.png", "one", undefined, "work");
  const slots = urls.map(() => new Box());
  const stops = slots.map((slot, i) => watchAttachment(slot.element, i ? urls[i] : "cached.png", "photo", "one", "work"));
  visit(slots[0], true);
  await settle();
  for (const slot of slots.slice(1)) visit(slot, true);
  assert.deepEqual(sources(), urls.slice(0, 2));
  assert.equal(decodes.length, 2);
  visit(slots[2], false);
  decodes[0].fail();
  await settle();
  assert.equal(decodes[2].image.src, urls[3], "a failed decode frees its slot and skips a cancelled one");
  assert.equal(decodes.length, 3);
  decodes[1].finish();
  await settle();
  assert.equal(decodes[3].image.src, urls[4]);
  decodes[2].finish();
  decodes[3].finish();
  await settle();
  assert.ok(!sources().includes(urls[2]));
  assert.equal(reads, 1);
  for (const stop of stops) stop();
});

test("a focused preview survives scrolling, then releases its frame and restores its own page", async () => {
  const slot = new Box();
  Object.assign(slot.dataset, { path: "chart.html", preview: "1" });
  const root = { querySelectorAll: () => [slot] } as unknown as HTMLElement;
  let reads = 0;
  globalThis.fetch = async () => Response.json({ dataUrl: "data:text/html;base64," + btoa("revision " + ++reads) });
  const stop = drawAgentFiles(root, "one", "work");
  visit(slot, true);
  await settle();
  const original = slot.querySelector("iframe")!;
  original.style.height = "330px";
  Object.assign(document, { activeElement: original });
  visit(slot, false);
  mock.timers.tick(2000);
  assert.equal(slot.querySelector("iframe"), original);
  Object.assign(document, { activeElement: null });
  // Focus can return to the body without a focusin event.
  mock.timers.tick(1000);
  assert.equal(slot.querySelector("iframe"), undefined);
  assert.equal(listeners.size, 0);
  visit(slot, true);
  await settle();
  const restored = slot.querySelector("iframe")!;
  assert.notEqual(restored, original);
  assert.equal(restored.style.height, "330px");
  assert.match(restored.srcdoc, /revision 1/);
  assert.equal(reads, 1);
  stop();
  assert.equal(slot.firstElementChild.className, "tl-file-chip");
  assert.equal(restored.isConnected, false);
  assert.equal(listeners.size, 0);
  // A new reply that names the same file may have rewritten it.
  const close = drawAgentFiles(root, "one", "work");
  visit(slot, true);
  await settle();
  assert.match(slot.querySelector("iframe")!.srcdoc, /revision 2/);
  slot.disconnect();
  close();
});

test("a file-list probe sharing the observer still runs just once", () => {
  const slot = new Box();
  let calls = 0;
  const stop = nearViewport(slot.element, () => calls++);
  visit(slot, false);
  assert.equal(calls, 0);
  visit(slot, true);
  visit(slot, false);
  visit(slot, true);
  assert.equal(calls, 1);
  stop();
});
