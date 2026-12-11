// A small RFB (VNC) viewer for a bot's screen, with no library: the protocol of RFC 6143, version
// 3.8, as Hermes's Bot Desktop serves it. Hermes's Xvnc offers the security type None only, behind
// the display ticket that opens the socket; the client picks the pixel format and the encodings.
// This one asks for 32-bit pixels laid out as the canvas wants them (red, green, blue, pad) and for
// Hextile, CopyRect and Raw, plus the DesktopSize and LastRect pseudo-encodings. Nothing here
// touches the page, so the protocol is tested on bytes alone.

/** Something the screen sent that this viewer cannot follow. The connection is over. */
export class RfbError extends Error {}

export const ENCODING_RAW = 0;
export const ENCODING_COPYRECT = 1;
export const ENCODING_HEXTILE = 5;
export const ENCODING_DESKTOP_SIZE = -223;
export const ENCODING_LAST_RECT = -224;
/** In the order the server should prefer them. */
export const ENCODINGS = [ENCODING_HEXTILE, ENCODING_COPYRECT, ENCODING_RAW, ENCODING_DESKTOP_SIZE, ENCODING_LAST_RECT];

const MAX_SIDE = 8192;
const MAX_PIXELS = 16 * 1024 * 1024;
const MAX_TEXT = 1024 * 1024;

export interface RfbHandlers {
  /** Bytes for the server, in order. */
  send(bytes: Uint8Array): void;
  /** The screen has a new size (and a new, black `pixels`); also the first size, after the handshake. */
  resize(width: number, height: number): void;
  /** One update has been drawn into `pixels`; the box holds every pixel it changed. */
  update(x: number, y: number, width: number, height: number): void;
}

type Reader = Generator<number, void, Uint8Array>;

/** Bytes as they arrive, read in the sizes the protocol asks for. */
class ByteQueue {
  private chunks: Uint8Array[] = [];
  private offset = 0;
  size = 0;

  push(chunk: Uint8Array) {
    if (chunk.length === 0) return;
    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  take(n: number): Uint8Array {
    const first = this.chunks[0];
    if (n === 0) return new Uint8Array(0);
    if (first.length - this.offset >= n) {
      const out = first.subarray(this.offset, this.offset + n);
      this.offset += n;
      this.size -= n;
      if (this.offset === first.length) {
        this.chunks.shift();
        this.offset = 0;
      }
      return out;
    }
    const out = new Uint8Array(n);
    let filled = 0;
    while (filled < n) {
      const chunk = this.chunks[0];
      const part = Math.min(n - filled, chunk.length - this.offset);
      out.set(chunk.subarray(this.offset, this.offset + part), filled);
      filled += part;
      this.offset += part;
      if (this.offset === chunk.length) {
        this.chunks.shift();
        this.offset = 0;
      }
    }
    this.size -= n;
    return out;
  }
}

const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const s32 = (b: Uint8Array, at: number) => (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3];
const latin1 = (b: Uint8Array) => String.fromCharCode(...b);
const utf8 = (b: Uint8Array) => new TextDecoder().decode(b);

function packet(size: number, write: (view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(size);
  write(new DataView(bytes.buffer));
  return bytes;
}

/** SetPixelFormat: 32 bits a pixel, depth 24, little-endian true colour, red in the lowest byte. */
export function setPixelFormat(): Uint8Array {
  return packet(20, (v) => {
    v.setUint8(0, 0);
    v.setUint8(4, 32);
    v.setUint8(5, 24);
    v.setUint8(6, 0);
    v.setUint8(7, 1);
    v.setUint16(8, 255);
    v.setUint16(10, 255);
    v.setUint16(12, 255);
    v.setUint8(14, 0);
    v.setUint8(15, 8);
    v.setUint8(16, 16);
  });
}

export function setEncodings(encodings: number[]): Uint8Array {
  return packet(4 + 4 * encodings.length, (v) => {
    v.setUint8(0, 2);
    v.setUint16(2, encodings.length);
    encodings.forEach((encoding, i) => v.setInt32(4 + 4 * i, encoding));
  });
}

export function updateRequest(incremental: boolean, x: number, y: number, width: number, height: number): Uint8Array {
  return packet(10, (v) => {
    v.setUint8(0, 3);
    v.setUint8(1, incremental ? 1 : 0);
    v.setUint16(2, x);
    v.setUint16(4, y);
    v.setUint16(6, width);
    v.setUint16(8, height);
  });
}

export function keyEvent(keysym: number, down: boolean): Uint8Array {
  return packet(8, (v) => {
    v.setUint8(0, 4);
    v.setUint8(1, down ? 1 : 0);
    v.setUint32(4, keysym >>> 0);
  });
}

/** `mask`: bit 0 the left button, 1 the middle, 2 the right, 3 and 4 the wheel up and down. */
export function pointerEvent(x: number, y: number, mask: number): Uint8Array {
  return packet(6, (v) => {
    v.setUint8(0, 5);
    v.setUint8(1, mask & 0xff);
    v.setUint16(2, x);
    v.setUint16(4, y);
  });
}

/**
 * One viewer's side of the protocol. `feed` takes bytes as they arrive (any split); updates are
 * drawn into `pixels`, RGBA, four bytes a pixel, row by row, ready for an ImageData of
 * `width` × `height`. A feed that throws has ended the session; later feeds throw again.
 */
export class RfbClient {
  width = 0;
  height = 0;
  name = "";
  pixels = new Uint8ClampedArray(0);
  /** The handshake is done and updates flow. */
  ready = false;
  private queue = new ByteQueue();
  private reader: Reader;
  private need: number;
  private failed: RfbError | null = null;

  constructor(private handlers: RfbHandlers) {
    this.reader = this.session();
    const first = this.reader.next();
    this.need = first.done ? 0 : first.value;
  }

  feed(chunk: Uint8Array) {
    if (this.failed) throw this.failed;
    this.queue.push(chunk);
    try {
      while (this.queue.size >= this.need) {
        const step = this.reader.next(this.queue.take(this.need));
        if (step.done) throw new RfbError("The screen ended the session");
        this.need = step.value;
      }
    } catch (e) {
      this.failed = e instanceof RfbError ? e : new RfbError(e instanceof Error ? e.message : String(e));
      throw this.failed;
    }
  }

  /**
   * Moves the pointer and sets the buttons. A point off the screen goes to its nearest edge, as a
   * drag that ends outside must still let go of the button.
   */
  pointer(x: number, y: number, mask: number) {
    if (!this.ready || this.failed || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const px = Math.min(this.width - 1, Math.max(0, Math.floor(x)));
    const py = Math.min(this.height - 1, Math.max(0, Math.floor(y)));
    this.handlers.send(pointerEvent(px, py, mask));
  }

  key(keysym: number, down: boolean) {
    if (!this.ready || this.failed) return;
    this.handlers.send(keyEvent(keysym, down));
  }

  private resize(width: number, height: number) {
    if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
      throw new RfbError(`Unsupported screen size ${width}×${height}`);
    }
    this.width = width;
    this.height = height;
    this.pixels = new Uint8ClampedArray(width * height * 4);
    // Black and opaque until the first update.
    for (let i = 3; i < this.pixels.length; i += 4) this.pixels[i] = 255;
    this.handlers.resize(width, height);
  }

  private *session(): Reader {
    const version = latin1(yield 12);
    const match = /^RFB (\d{3})\.(\d{3})\n$/.exec(version);
    if (!match || Number(match[1]) !== 3 || Number(match[2]) < 8) throw new RfbError("Unsupported RFB version");
    this.handlers.send(new TextEncoder().encode("RFB 003.008\n"));

    const count = (yield 1)[0];
    if (count === 0) throw new RfbError(yield* this.reason());
    const types = yield count;
    if (!types.includes(1)) throw new RfbError("The screen asks for a sign-in this viewer does not offer");
    this.handlers.send(Uint8Array.of(1));
    if (u32(yield 4, 0) !== 0) throw new RfbError(yield* this.reason());
    // Shared: others watching stay connected.
    this.handlers.send(Uint8Array.of(1));

    const init = yield 24;
    const nameLength = u32(init, 20);
    if (nameLength > 65536) throw new RfbError("Invalid screen name");
    this.name = utf8(yield nameLength);
    this.resize(u16(init, 0), u16(init, 2));
    this.handlers.send(setPixelFormat());
    this.handlers.send(setEncodings(ENCODINGS));
    this.handlers.send(updateRequest(false, 0, 0, this.width, this.height));
    this.ready = true;

    for (;;) {
      const type = (yield 1)[0];
      if (type === 0) yield* this.framebufferUpdate();
      else if (type === 1) {
        // SetColourMapEntries: not used with true colour, read past it.
        const head = yield 5;
        yield u16(head, 3) * 6;
      } else if (type === 2) {
        // Bell.
      } else if (type === 3) {
        // ServerCutText: Hermes's screen sends none; read past any.
        const length = Math.abs(s32(yield 7, 3));
        if (length > MAX_TEXT) throw new RfbError("Clipboard text too long");
        yield length;
      } else throw new RfbError(`Unexpected message ${type} from the screen`);
    }
  }

  /** The reason text after a refusal. */
  private *reason(): Generator<number, string, Uint8Array> {
    const length = u32(yield 4, 0);
    if (length > 65536) return "The screen refused the connection";
    return utf8(yield length) || "The screen refused the connection";
  }

  private *framebufferUpdate(): Reader {
    const count = u16(yield 3, 1);
    let resized = false;
    let left = Infinity;
    let top = Infinity;
    let right = 0;
    let bottom = 0;
    for (let i = 0; i < count; i++) {
      const head = yield 12;
      const x = u16(head, 0);
      const y = u16(head, 2);
      const w = u16(head, 4);
      const h = u16(head, 6);
      const encoding = s32(head, 8);
      if (encoding === ENCODING_LAST_RECT) break;
      if (encoding === ENCODING_DESKTOP_SIZE) {
        this.resize(w, h);
        resized = true;
        left = 0;
        top = 0;
        right = w;
        bottom = h;
        continue;
      }
      if (x + w > this.width || y + h > this.height) throw new RfbError("Update outside the screen");
      if (encoding === ENCODING_RAW) yield* this.raw(x, y, w, h);
      else if (encoding === ENCODING_COPYRECT) this.copy(yield 4, x, y, w, h);
      else if (encoding === ENCODING_HEXTILE) yield* this.hextile(x, y, w, h);
      else throw new RfbError(`Unexpected encoding ${encoding} from the screen`);
      if (w > 0 && h > 0) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + w);
        bottom = Math.max(bottom, y + h);
      }
    }
    if (right > left && bottom > top) this.handlers.update(left, top, right - left, bottom - top);
    // After a new size, the whole screen; otherwise only what changes.
    this.handlers.send(updateRequest(!resized, 0, 0, this.width, this.height));
  }

  /** `w` pixels as sent (R, G, B, pad) from `data` at `from`, into the screen at (x, y), made opaque. */
  private put(data: Uint8Array, from: number, x: number, y: number, w: number) {
    const out = this.pixels;
    let at = (y * this.width + x) * 4;
    for (let i = 0; i < w; i++, at += 4, from += 4) {
      out[at] = data[from];
      out[at + 1] = data[from + 1];
      out[at + 2] = data[from + 2];
      out[at + 3] = 255;
    }
  }

  private *raw(x: number, y: number, w: number, h: number): Reader {
    if (w === 0) return;
    // A row at a time, so a large update never waits whole in memory.
    for (let row = 0; row < h; row++) this.put(yield w * 4, 0, x, y + row, w);
  }

  private copy(source: Uint8Array, x: number, y: number, w: number, h: number) {
    const sx = u16(source, 0);
    const sy = u16(source, 2);
    if (sx + w > this.width || sy + h > this.height) throw new RfbError("Copy from outside the screen");
    const stride = this.width * 4;
    // Read every row before writing any: the two boxes may overlap.
    const rows: Uint8ClampedArray[] = [];
    for (let row = 0; row < h; row++) {
      const at = (sy + row) * stride + sx * 4;
      rows.push(this.pixels.slice(at, at + w * 4));
    }
    rows.forEach((line, row) => this.pixels.set(line, (y + row) * stride + x * 4));
  }

  private fill(x: number, y: number, w: number, h: number, colour: Uint8Array) {
    const out = this.pixels;
    for (let row = y; row < y + h; row++) {
      let at = (row * this.width + x) * 4;
      for (let col = 0; col < w; col++, at += 4) {
        out[at] = colour[0];
        out[at + 1] = colour[1];
        out[at + 2] = colour[2];
        out[at + 3] = 255;
      }
    }
  }

  private *hextile(x: number, y: number, w: number, h: number): Reader {
    // The colours carry from one tile to the next until a tile names new ones.
    let background = new Uint8Array(4);
    let foreground = new Uint8Array(4);
    for (let ty = y; ty < y + h; ty += 16) {
      const th = Math.min(16, y + h - ty);
      for (let tx = x; tx < x + w; tx += 16) {
        const tw = Math.min(16, x + w - tx);
        const flags = (yield 1)[0];
        if (flags & 1) {
          const data = yield tw * th * 4;
          for (let row = 0; row < th; row++) this.put(data, row * tw * 4, tx, ty + row, tw);
          continue;
        }
        if (flags & 2) background = (yield 4).slice();
        if (flags & 4) foreground = (yield 4).slice();
        this.fill(tx, ty, tw, th, background);
        if (!(flags & 8)) continue;
        const subrects = (yield 1)[0];
        if (subrects === 0) continue;
        const coloured = (flags & 16) !== 0;
        const size = coloured ? 6 : 2;
        const data = yield subrects * size;
        for (let i = 0; i < subrects; i++) {
          const at = i * size;
          const colour = coloured ? data.subarray(at, at + 4) : foreground;
          const xy = data[at + size - 2];
          const wh = data[at + size - 1];
          const sx = xy >> 4;
          const sy = xy & 15;
          const sw = (wh >> 4) + 1;
          const sh = (wh & 15) + 1;
          if (sx + sw > tw || sy + sh > th) throw new RfbError("Hextile part outside its tile");
          this.fill(tx + sx, ty + sy, sw, sh, colour);
        }
      }
    }
  }
}

// ---- Keys -----------------------------------------------------------------------------------------

/** X keysyms of the keys that are not characters, by `KeyboardEvent.key`. */
const NAMED_KEYS: Record<string, number> = {
  Backspace: 0xff08,
  Tab: 0xff09,
  Enter: 0xff0d,
  Escape: 0xff1b,
  Delete: 0xffff,
  Home: 0xff50,
  ArrowLeft: 0xff51,
  ArrowUp: 0xff52,
  ArrowRight: 0xff53,
  ArrowDown: 0xff54,
  PageUp: 0xff55,
  PageDown: 0xff56,
  End: 0xff57,
  Insert: 0xff63,
  ContextMenu: 0xff67,
  CapsLock: 0xffe5,
  NumLock: 0xff7f,
  ScrollLock: 0xff14,
  Pause: 0xff13,
  PrintScreen: 0xff61,
};
/** Modifiers: [left, right], the side by `KeyboardEvent.code`. */
const MODIFIERS: Record<string, [number, number]> = {
  Shift: [0xffe1, 0xffe2],
  Control: [0xffe3, 0xffe4],
  Alt: [0xffe9, 0xffea],
  AltGraph: [0xfe03, 0xfe03],
  Meta: [0xffeb, 0xffec],
  OS: [0xffeb, 0xffec],
};

/** The keysym of one character: Latin-1 as itself, anything else as Unicode. */
export function charKeysym(char: string): number {
  if (char === "\n" || char === "\r") return 0xff0d;
  if (char === "\t") return 0xff09;
  const point = char.codePointAt(0) ?? 0;
  return point < 0x100 ? point : 0x01000000 | point;
}

/** The keysym for a key event's `key` and `code`, or null for a key that means nothing on the screen (Dead, Unidentified). */
export function keysymFor(key: string, code = ""): number | null {
  const modifier = MODIFIERS[key];
  if (modifier) return code.endsWith("Right") ? modifier[1] : modifier[0];
  const named = NAMED_KEYS[key];
  if (named !== undefined) return named;
  const fn = /^F([1-9]|1[0-9]|2[0-4])$/.exec(key);
  if (fn) return 0xffbe + Number(fn[1]) - 1;
  if (key === "Spacebar") return 0x20;
  if (Array.from(key).length === 1) return charKeysym(key);
  return null;
}

/** The keys to press and release, in order, to type `text`. */
export function textKeysyms(text: string): number[] {
  return Array.from(text).map(charKeysym);
}
