// Pictures and files picked, pasted or dropped into the composer. Nothing is sent until the user
// sends the message; then pictures are staged with `image.attach_bytes` (they ride the next
// prompt) and files with `file.attach` (whose `@file:` reference goes into the text).

export const MAX_IMAGES = 4;
export const MAX_FILES = 4;
export const MAX_HOST_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_SIDE = 1568;
export const LONG_PASTE = 3000;

/** Only a picture needs an immediate preview. Other files are read one at a time at submission. */
export type Pending = { id: string; name: string; size: number } & (
  | { kind: "image"; dataUrl: string }
  | { kind: "file"; file: File }
  | { kind: "host"; source: File }
);

let next = 0;

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

/** Re-encodes a picture as JPEG with its longest side at most 1568 px, as the Android app does. */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("unsupported image"));
      element.src = url;
    });
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    // JPEG has no transparency: paint white under it rather than black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type AddResult = { added: Pending[]; refused: string[]; tooLarge: string[] };

export async function prepare(files: File[], held: Pending[]): Promise<AddResult> {
  const added: Pending[] = [];
  const refused: string[] = [];
  const tooLarge: string[] = [];
  let images = held.filter((p) => p.kind === "image").length;
  let others = held.filter((p) => p.kind !== "image").length;
  for (const file of files) {
    const isImage = /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type);
    try {
      if (isImage) {
        if (images >= MAX_IMAGES) throw new Error("too many");
        const dataUrl = await shrinkImage(file);
        added.push({ id: `a${next++}`, kind: "image", name: renameJpeg(file.name), dataUrl, size: file.size });
        images++;
      } else {
        if (file.size > MAX_HOST_BYTES) {
          tooLarge.push(file.name);
          continue;
        }
        if (others >= MAX_FILES) throw new Error("too many");
        const item = { id: `a${next++}`, name: file.name || "file", size: file.size };
        if (file.size > MAX_FILE_BYTES) added.push({ ...item, kind: "host", source: file });
        else added.push({ ...item, kind: "file", file });
        others++;
      }
    } catch {
      refused.push(file.name || "file");
    }
  }
  return { added, refused, tooLarge };
}

function renameJpeg(name: string): string {
  const base = (name || "image").replace(/\.[^.]+$/, "");
  return `${base}.jpg`;
}

/** A paste longer than 3000 characters becomes a text file instead of filling the box. */
export function pasteAsFile(text: string): File {
  const stamp = new Date().toISOString().replace("T", "_").replace(/:/g, "-").replace("Z", "").replace(".", "-");
  const tag = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
  return new File([text], `pasted_content_${stamp}_${tag}.txt`, { type: "text/plain" });
}

export function base64Of(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}
