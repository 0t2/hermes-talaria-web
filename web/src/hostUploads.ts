import { terminalUploadSettings } from "./mgmt";
import { backendIsLocal, listFolder, makeFolder, uploadFile } from "./ops";
import { httpStatus } from "./util";
import { t } from "./strings";

const child = (folder: string, name: string) => folder.replace(/\/+$/, "") + "/" + name;
type Mount = { host: string; agent: string };

/** Use only a writable host bind mount, preferring /workspace as Android does. */
export function dockerMount(volumes: unknown): Mount | undefined {
  if (typeof volumes === "string") {
    try { volumes = JSON.parse(volumes); } catch { return; }
  }
  if (!Array.isArray(volumes)) return;
  let first: Mount | undefined;
  for (const spec of volumes) {
    if (typeof spec !== "string") continue;
    const match = /^((?:\/|~\/|[a-zA-Z]:[\\/])[^:]*):(\/[^:]*)(?::([^:]+))?$/.exec(spec.trim());
    if (!match || match[3]?.split(",").some((mode) => mode.trim() === "ro")) continue;
    const mount = { host: match[1], agent: match[2] };
    if (mount.agent === "/workspace") return mount;
    first ??= mount;
  }
  return first;
}

async function destination(profile?: string) {
  const { backend, volumes } = await terminalUploadSettings(profile);
  let root: Mount | undefined;
  if (backendIsLocal(backend)) {
    const { path } = await listFolder();
    if (path) root = { host: path, agent: path };
  } else if (String(backend).trim().toLowerCase() === "docker") {
    root = dockerMount(volumes);
  }
  if (!root) throw new Error(t.hostUploadUnavailable);
  const host = child(root.host, "talaria-uploads");
  await makeFolder(host);
  return { host, agent: child(root.agent, "talaria-uploads") };
}

export function uploadName(name: string, attempt: number) {
  const clean = name.replace(/[\x00-\x1f\x7f\\\/`]/g, "_").trim();
  const safe = !clean || clean === "." || clean === ".." ? "file" : clean;
  if (!attempt) return safe;
  const dot = safe.lastIndexOf(".");
  const split = dot > 0 ? dot : safe.length;
  return safe.slice(0, split) + " (" + attempt + ")" + safe.slice(split);
}

/** A reconnect or failure staging a later file can retry the same pending item. */
const uploaded = new WeakMap<File, { profile?: string; path: string }>();

export async function uploadForChat(file: File, profile?: string): Promise<string> {
  const prior = uploaded.get(file);
  if (prior && prior.profile === profile) return prior.path;
  const folder = await destination(profile);
  for (let attempt = 0; ; attempt++) {
    const name = uploadName(file.name, attempt);
    const source = name === file.name ? file : new File([file], name, { type: file.type });
    try {
      await uploadFile(folder.host, source, false);
      const path = child(folder.agent, name);
      uploaded.set(file, { profile, path });
      return path;
    } catch (error) {
      if (attempt >= 20 || httpStatus(error) !== 409) throw error;
    }
  }
}
