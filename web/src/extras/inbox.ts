// Imported only when the private inbox is opened. Never feed private content to Markdown,
// search, chat history or diagnostic logging.
import type { sdk } from "../sdk";
import type { Folder } from "../ops";

type Transport = Pick<typeof sdk, "fetchJSON" | "authedFetch">;
export interface Device { key: CryptoKey; id: string }
export interface Letter { title: string; text?: string; file?: string; exp: number; once: boolean; id: string }
export interface Row { path: string; exp: number; id: string; time: number }
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const max = 9 * 1024 * 1024;
const now = () => Math.floor(Date.now() / 1000);
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function parseKey(code: string): Promise<Device> {
  if (!/^talaria1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(code)) throw Error();
  const raw = bytes(code.slice(9));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  const id = Array.from(hash.slice(0, 12), (n) => n.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  raw.fill(0);
  return { id, key };
}

export function rowFor(folder: string, kid: string, name: string, time = 0): Row | null {
  const match = /^([a-f0-9]{24})\.([0-9]{10})\.([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.jwe$/.exec(name);
  return match && match[1] === kid ? { path: folder + "/" + name, exp: Number(match[2]), id: match[3], time } : null;
}

export async function decrypt(device: Device, row: Row, compact: string): Promise<Letter> {
  const parts = compact.split(".");
  const [header, empty, iv, ct, tag] = parts;
  const expected = btoa('{"alg":"dir","enc":"A256GCM","kid":"' + device.id + '"}').replace(/=/g, "");
  if (compact.length > max || parts.length !== 5 || header !== expected || empty || iv.length !== 16 ||
      !ct || tag.length !== 22 || !parts.every((s) => !/[^A-Za-z0-9_-]/.test(s))) throw Error();
  const body = bytes(ct);
  const sealed = new Uint8Array(body.length + 16);
  sealed.set(body);
  sealed.set(bytes(tag), body.length);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv), additionalData: encoder.encode(header) }, device.key, sealed);
  const value = JSON.parse(decoder.decode(plain));
  if (value.exp !== row.exp || value.id !== row.id || !Number.isInteger(value.iat) || value.exp <= value.iat ||
      value.exp - value.iat > 604800 || typeof value.once !== "boolean" || typeof value.title !== "string" ||
      encoder.encode(value.title).length > 160) throw Error();
  const size = typeof value.text === "string" && value.file === undefined ? encoder.encode(value.text).length :
    typeof value.file === "string" && value.text === undefined ? bytes(value.file).length : 0;
  if (size < 1 || size > 1048576) throw Error();
  return value;
}

// A picker must not reveal the title or consume a one-time message during selection.
export function prepareChoice(letter: Letter, valid: (value: string) => boolean, accept: () => Promise<void>) {
  const value = letter.text?.replace(/\r?\n$/, "");
  if (!value || !valid(value)) return { exp: letter.exp };
  return {
    exp: letter.exp,
    use: async () => {
      if (letter.exp <= now()) throw Error();
      await accept();
      if (letter.exp <= now()) throw Error();
      return value;
    },
  };
}
export type Choice = ReturnType<typeof prepareChoice>;

// IndexedDB structured cloning preserves the non-extractable key. Scope it to the signed-in user.
function storage(user: string, change?: Device | null): Promise<Device | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("talaria-inbox-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("devices");
    open.onerror = () => reject(Error());
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("devices", change === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("devices");
      if (change === null) store.delete(user);
      else if (change) store.add(change, user);
      const result = store.get(user);
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(Error());
      db.close();
    };
  });
}

async function account(api: Transport) {
  const me = await api.fetchJSON<{ user_id: string }>("/api/auth/me", { cache: "no-store" });
  if (!me.user_id) throw Error();
  return me.user_id;
}

export async function connect(api: Transport) {
  const user = await account(api);
  const device = await storage(user);
  const check = async () => { if (await account(api) !== user) throw Error(); };
  const remove = async (row: Row) => {
    await check();
    const result = await api.fetchJSON<{ ok: boolean }>("/api/files", { method: "DELETE",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: row.path, recursive: false }) });
    if (result.ok !== true) throw Error();
  };
  const read = async (row: Row) => {
    if (!device) throw Error();
    await check();
    const response = await api.authedFetch("/api/files/download?path=" + encodeURIComponent(row.path), { cache: "no-store" });
    const size = Number(response.headers.get("Content-Length"));
    if (!response.ok || size > max || !response.body) throw Error();
    const reader = response.body.getReader();
    let compact = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (compact.length + value.length > max) { await reader.cancel(); throw Error(); }
      compact += decoder.decode(value);
    }
    return decrypt(device, row, compact);
  };
  return {
    fingerprint: device?.id.slice(0, 16),
    pair: async (code: string) => { await check(); await storage(user, await parseKey(code.trim())); },
    forget: async () => { await storage(user, null); },
    list: async () => {
      if (!device) return [];
      const root = await api.fetchJSON<Folder>("/api/files", { cache: "no-store" });
      const name = "Talaria-Inbox-v1";
      const folder = root.path.replace(/\/$/, "") + "/" + name;
      if (!root.entries.some((e) => e.name === name && e.is_directory && e.path === folder && !e.broken_link)) return [];
      const page = await api.fetchJSON<Folder>("/api/files?path=" + encodeURIComponent(folder), { cache: "no-store" });
      if (page.path !== folder) throw Error();
      const rows: Row[] = [];
      let cleaned = 0;
      for (const entry of page.entries) {
        if (entry.is_directory || entry.broken_link || (entry.size ?? 0) > max) continue;
        const row = rowFor(folder, device.id, entry.name, entry.mtime ?? 0);
        if (!row || row.path !== entry.path) continue;
        if (row.exp > now()) rows.push(row);
        else if (cleaned++ < 5) {
          // Authenticate expiry and id before deleting. Unrelated files must be left alone.
          try { await read(row); await remove(row); } catch { /* retry on a later visit */ }
        }
      }
      return rows.sort((a, b) => b.time - a.time);
    },
    choose: async (row: Row, valid: (value: string) => boolean) => {
      const letter = await read(row);
      await check();
      return prepareChoice(letter, valid, async () => {
        if (letter.once) await remove(row);
        await check();
      });
    },
    open: async (row: Row) => {
      const message = await read(row);
      if (message.once || message.exp <= now()) await remove(row);
      else await check();
      if (message.exp <= now()) throw Error();
      return message;
    },
    remove,
    save: (message: Letter) => {
      const blob = new Blob([message.file ? bytes(message.file) : message.text ?? ""], { type: "application/octet-stream" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = message.file ? "talaria.bin" : "talaria.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
  };
}
export type Mailbox = Awaited<ReturnType<typeof connect>>;
