import { test } from "node:test";
import assert from "node:assert/strict";
import {
  charKeysym,
  ENCODING_COPYRECT,
  ENCODING_DESKTOP_SIZE,
  ENCODING_HEXTILE,
  ENCODING_LAST_RECT,
  ENCODING_RAW,
  keysymFor,
  RfbClient,
  RfbError,
  textKeysyms,
} from "../src/rfb";

// Server bytes, built the way Hermes's Xvnc sends them (RFC 6143, version 3.8, security None).
const u8 = (...values: number[]) => Uint8Array.from(values);
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const ascii = (text: string) => Array.from(new TextEncoder().encode(text));
const rect = (x: number, y: number, w: number, h: number, encoding: number) => [...u16(x), ...u16(y), ...u16(w), ...u16(h), ...u32(encoding >>> 0)];
const px = (r: number, g: number, b: number) => [r, g, b, 0];

function serverInit(width: number, height: number, name = "hermes:default") {
  // Its own pixel format (16 bytes) is ignored: the client sets one.
  return u8(...u16(width), ...u16(height), ...new Array(16).fill(0), ...u32(name.length), ...ascii(name));
}

function client() {
  const sent: Uint8Array[] = [];
  const sizes: [number, number][] = [];
  const updates: number[][] = [];
  const rfb = new RfbClient({
    send: (bytes) => sent.push(bytes.slice()),
    resize: (w, h) => sizes.push([w, h]),
    update: (x, y, w, h) => updates.push([x, y, w, h]),
  });
  return { rfb, sent, sizes, updates };
}

/** A client past the handshake on a screen of `width` × `height`, its sent bytes cleared. */
function ready(width: number, height: number) {
  const c = client();
  c.rfb.feed(u8(...ascii("RFB 003.008\n"), 1, 1, ...u32(0)));
  c.rfb.feed(serverInit(width, height));
  c.sent.length = 0;
  return c;
}

const pixel = (rfb: RfbClient, x: number, y: number) => Array.from(rfb.pixels.subarray((y * rfb.width + x) * 4, (y * rfb.width + x) * 4 + 4));

test("the handshake picks 3.8, security None, a shared session, then the pixel format and encodings", () => {
  const { rfb, sent, sizes } = client();
  rfb.feed(u8(...ascii("RFB 003.008\n")));
  assert.deepEqual(sent.shift(), u8(...ascii("RFB 003.008\n")));
  rfb.feed(u8(1, 1));
  assert.deepEqual(sent.shift(), u8(1));
  rfb.feed(u8(...u32(0)));
  assert.deepEqual(sent.shift(), u8(1), "ClientInit asks to share the screen");
  assert.equal(rfb.ready, false);
  rfb.feed(serverInit(1440, 900));
  assert.equal(rfb.ready, true);
  assert.equal(rfb.name, "hermes:default");
  assert.deepEqual(sizes, [[1440, 900]]);
  assert.equal(rfb.pixels.length, 1440 * 900 * 4);
  // SetPixelFormat: 32 bpp, depth 24, little-endian, true colour, red at 0, green at 8, blue at 16.
  assert.deepEqual(sent[0], u8(0, 0, 0, 0, 32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 0, 8, 16, 0, 0, 0));
  // SetEncodings: Hextile, CopyRect, Raw, DesktopSize, LastRect.
  assert.deepEqual(
    sent[1],
    u8(2, 0, 0, 5, ...u32(ENCODING_HEXTILE), ...u32(ENCODING_COPYRECT), ...u32(ENCODING_RAW), ...u32(ENCODING_DESKTOP_SIZE >>> 0), ...u32(ENCODING_LAST_RECT >>> 0)),
  );
  // A full, non-incremental update first.
  assert.deepEqual(sent[2], u8(3, 0, 0, 0, 0, 0, ...u16(1440), ...u16(900)));
  assert.equal(sent.length, 3);
});

test("bytes split anywhere read the same as whole messages", () => {
  const whole = ready(4, 2);
  const update = u8(0, 0, ...u16(1), ...rect(1, 0, 2, 2, ENCODING_RAW), ...px(1, 2, 3), ...px(4, 5, 6), ...px(7, 8, 9), ...px(10, 11, 12));
  whole.rfb.feed(update);

  const split = client();
  const all = u8(...ascii("RFB 003.008\n"), 1, 1, ...u32(0), ...serverInit(4, 2), ...update);
  for (const byte of all) split.rfb.feed(u8(byte));
  assert.deepEqual(Array.from(split.rfb.pixels), Array.from(whole.rfb.pixels));
  assert.deepEqual(split.updates, whole.updates);
});

test("a raw rectangle is drawn opaque, and the next update asked for is incremental", () => {
  const { rfb, sent, updates } = ready(4, 2);
  rfb.feed(u8(0, 0, ...u16(1), ...rect(1, 0, 2, 2, ENCODING_RAW), ...px(255, 0, 0), ...px(0, 255, 0), ...px(0, 0, 255), ...px(9, 9, 9)));
  assert.deepEqual(pixel(rfb, 0, 0), [0, 0, 0, 255], "untouched pixels stay black");
  assert.deepEqual(pixel(rfb, 1, 0), [255, 0, 0, 255]);
  assert.deepEqual(pixel(rfb, 2, 0), [0, 255, 0, 255]);
  assert.deepEqual(pixel(rfb, 1, 1), [0, 0, 255, 255]);
  assert.deepEqual(pixel(rfb, 2, 1), [9, 9, 9, 255]);
  assert.deepEqual(updates, [[1, 0, 2, 2]]);
  assert.deepEqual(sent, [u8(3, 1, 0, 0, 0, 0, 0, 4, 0, 2)]);
});

test("CopyRect moves pixels, also onto the box it copies from", () => {
  const { rfb } = ready(3, 1);
  rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 3, 1, ENCODING_RAW), ...px(1, 1, 1), ...px(2, 2, 2), ...px(3, 3, 3)));
  // Two pixels one to the right: the source and the target overlap.
  rfb.feed(u8(0, 0, ...u16(1), ...rect(1, 0, 2, 1, ENCODING_COPYRECT), ...u16(0), ...u16(0)));
  assert.deepEqual([pixel(rfb, 0, 0)[0], pixel(rfb, 1, 0)[0], pixel(rfb, 2, 0)[0]], [1, 1, 2]);
});

test("Hextile: tiles of 16, background carried on, plain and coloured parts, and raw tiles", () => {
  const { rfb, updates } = ready(20, 18);
  const grey = px(50, 50, 50);
  const red = px(200, 0, 0);
  rfb.feed(
    u8(
      0, 0, ...u16(1), ...rect(0, 0, 20, 18, ENCODING_HEXTILE),
      // Tile (0,0) 16×16: grey background, red foreground, one part at (2,3) 4×2.
      2 | 4 | 8, ...grey, ...red, 1, (2 << 4) | 3, ((4 - 1) << 4) | (2 - 1),
      // Tile (16,0) 4×16: the same background, nothing on it.
      0,
      // Tile (0,16) 16×2: a coloured part at (15,1) 1×1.
      8 | 16, 1, ...px(0, 0, 99), (15 << 4) | 1, 0,
      // Tile (16,16) 4×2: raw.
      1, ...Array.from({ length: 8 }, (_, i) => px(i, i, i)).flat(),
    ),
  );
  assert.deepEqual(pixel(rfb, 0, 0), [50, 50, 50, 255]);
  assert.deepEqual(pixel(rfb, 2, 3), [200, 0, 0, 255]);
  assert.deepEqual(pixel(rfb, 5, 4), [200, 0, 0, 255]);
  assert.deepEqual(pixel(rfb, 6, 4), [50, 50, 50, 255]);
  assert.deepEqual(pixel(rfb, 2, 5), [50, 50, 50, 255]);
  assert.deepEqual(pixel(rfb, 19, 15), [50, 50, 50, 255], "the second tile kept the background");
  assert.deepEqual(pixel(rfb, 15, 17), [0, 0, 99, 255]);
  assert.deepEqual(pixel(rfb, 0, 17), [50, 50, 50, 255]);
  assert.deepEqual(pixel(rfb, 16, 16), [0, 0, 0, 255]);
  assert.deepEqual(pixel(rfb, 19, 17), [7, 7, 7, 255]);
  assert.deepEqual(updates, [[0, 0, 20, 18]]);
});

test("a part outside its tile ends the session", () => {
  const { rfb } = ready(16, 16);
  assert.throws(() => rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 4, 4, ENCODING_HEXTILE), 2 | 8 | 16, ...px(0, 0, 0), 1, ...px(1, 1, 1), 0x30, 0x10)), RfbError);
});

test("DesktopSize makes a new screen and asks for all of it", () => {
  const { rfb, sent, sizes, updates } = ready(4, 2);
  rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 8, 6, ENCODING_DESKTOP_SIZE)));
  assert.deepEqual(sizes, [[4, 2], [8, 6]]);
  assert.equal(rfb.pixels.length, 8 * 6 * 4);
  assert.deepEqual(updates, [[0, 0, 8, 6]]);
  assert.deepEqual(sent, [u8(3, 0, 0, 0, 0, 0, 0, 8, 0, 6)]);
});

test("LastRect ends an update of unknown length", () => {
  const { rfb, updates } = ready(2, 1);
  rfb.feed(u8(0, 0, 0xff, 0xff, ...rect(0, 0, 1, 1, ENCODING_RAW), ...px(5, 5, 5), ...rect(0, 0, 0, 0, ENCODING_LAST_RECT)));
  assert.deepEqual(updates, [[0, 0, 1, 1]]);
  // The next message is read as a message again: a bell, then another update.
  rfb.feed(u8(2, 0, 0, ...u16(1), ...rect(1, 0, 1, 1, ENCODING_RAW), ...px(6, 6, 6)));
  assert.deepEqual(pixel(rfb, 1, 0), [6, 6, 6, 255]);
});

test("clipboard text and colour maps are read past", () => {
  const { rfb } = ready(1, 1);
  rfb.feed(u8(3, 0, 0, 0, ...u32(5), ...ascii("hello"), 1, 0, 0, 0, 0, 1, 1, 2, 3, 4, 5, 6));
  rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 1, 1, ENCODING_RAW), ...px(8, 8, 8)));
  assert.deepEqual(pixel(rfb, 0, 0), [8, 8, 8, 255]);
});

test("a refusal says why, and the session stays over", () => {
  const { rfb } = client();
  assert.throws(() => rfb.feed(u8(...ascii("RFB 003.008\n"), 0, ...u32(4), ...ascii("busy"))), { message: "busy" });
  assert.throws(() => rfb.feed(u8(0)), { message: "busy" });

  const failed = client();
  assert.throws(() => failed.rfb.feed(u8(...ascii("RFB 003.008\n"), 1, 1, ...u32(1), ...u32(6), ...ascii("denied"))), { message: "denied" });
});

test("only security None is taken, and only RFB 3.8 or later", () => {
  assert.throws(() => client().rfb.feed(u8(...ascii("RFB 003.008\n"), 1, 2)), RfbError);
  assert.throws(() => client().rfb.feed(u8(...ascii("RFB 003.003\n"))), RfbError);
  const newer = client();
  newer.rfb.feed(u8(...ascii("RFB 003.889\n")));
  assert.deepEqual(newer.sent[0], u8(...ascii("RFB 003.008\n")));
});

test("updates outside the screen and unknown encodings end the session", () => {
  assert.throws(() => ready(4, 4).rfb.feed(u8(0, 0, ...u16(1), ...rect(2, 2, 4, 4, ENCODING_RAW))), RfbError);
  assert.throws(() => ready(4, 4).rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 1, 1, 16))), RfbError);
  assert.throws(() => ready(4, 4).rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 4, 1, ENCODING_COPYRECT), ...u16(2), ...u16(0))), RfbError);
  assert.throws(() => ready(4, 4).rfb.feed(u8(9)), RfbError);
});

test("sizes, names and clipboard texts past their limits end the session", () => {
  const handshake = u8(...ascii("RFB 003.008\n"), 1, 1, ...u32(0));
  const init = (head: number[]) => {
    const c = client();
    c.rfb.feed(handshake);
    return () => c.rfb.feed(u8(...head));
  };
  const size = (w: number, h: number) => [...u16(w), ...u16(h), ...new Array(16).fill(0), ...u32(0)];
  assert.throws(init(size(0, 0)), RfbError);
  assert.throws(init(size(8193, 1)), RfbError);
  assert.throws(init(size(8192, 8192)), RfbError, "more pixels than allowed");
  assert.doesNotThrow(init(size(8192, 2048)));
  assert.throws(init([...u16(4), ...u16(4), ...new Array(16).fill(0), ...u32(65537)]), RfbError);
  assert.throws(() => ready(4, 4).rfb.feed(u8(0, 0, ...u16(1), ...rect(0, 0, 9000, 10, ENCODING_DESKTOP_SIZE))), RfbError);
  assert.throws(() => ready(1, 1).rfb.feed(u8(3, 0, 0, 0, ...u32(1024 * 1024 + 1))), RfbError);
});

test("pointer and key events, after the handshake, kept on the screen", () => {
  const early = client();
  early.rfb.pointer(1, 1, 1);
  early.rfb.key(0x61, true);
  assert.equal(early.sent.length, 0);

  const { rfb, sent } = ready(100, 50);
  rfb.pointer(10.7, 20.2, 1);
  // A drag let go of outside the screen still lets go, at the nearest edge.
  rfb.pointer(100, 10, 0);
  rfb.pointer(-1, 60, 0);
  rfb.pointer(NaN, 1, 0);
  rfb.key(0xff0d, true);
  rfb.key(0x010020ac, false);
  assert.deepEqual(sent, [
    u8(5, 1, 0, 10, 0, 20),
    u8(5, 0, 0, 99, 0, 10),
    u8(5, 0, 0, 0, 0, 49),
    u8(4, 1, 0, 0, 0, 0, 0xff, 0x0d),
    u8(4, 0, 0, 0, 0x01, 0x00, 0x20, 0xac),
  ]);
});

test("keys become X keysyms", () => {
  assert.equal(keysymFor("a", "KeyA"), 0x61);
  assert.equal(keysymFor("A", "KeyA"), 0x41);
  assert.equal(keysymFor(" ", "Space"), 0x20);
  assert.equal(keysymFor("é"), 0xe9);
  assert.equal(keysymFor("€"), 0x010020ac);
  assert.equal(keysymFor("Enter"), 0xff0d);
  assert.equal(keysymFor("Escape"), 0xff1b);
  assert.equal(keysymFor("ArrowLeft"), 0xff51);
  assert.equal(keysymFor("F1"), 0xffbe);
  assert.equal(keysymFor("F12"), 0xffc9);
  assert.equal(keysymFor("Shift", "ShiftLeft"), 0xffe1);
  assert.equal(keysymFor("Shift", "ShiftRight"), 0xffe2);
  assert.equal(keysymFor("Control", "ControlLeft"), 0xffe3);
  assert.equal(keysymFor("Meta", "MetaLeft"), 0xffeb);
  assert.equal(keysymFor("Dead"), null);
  assert.equal(keysymFor("Unidentified"), null);
  assert.equal(charKeysym("\n"), 0xff0d);
  assert.deepEqual(textKeysyms("hé😀"), [0x68, 0xe9, 0x0101f600]);
});
