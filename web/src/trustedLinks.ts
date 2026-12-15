// Chat links are inert until clicked. Always apply protocol and private-host checks before trust.
const KEY = "talaria:trusted-link-hosts";

export function chatLink(href: string): URL | null {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function trustableHost(url: URL): string | null {
  return url.protocol === "https:" && !url.username && !url.password && !privateHost(url.hostname) ? url.host : null;
}

export function trustedDomains(): string[] {
  try {
    const hosts: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(hosts) ? hosts.filter((host) => typeof host === "string") : [];
  } catch {
    return [];
  }
}

export function setTrusted(host: string, trusted: boolean) {
  const next = new Set(trustedDomains());
  if (trusted) next.add(host);
  else next.delete(host);
  try {
    if (next.size) localStorage.setItem(KEY, JSON.stringify([...next].sort()));
    else localStorage.removeItem(KEY);
  } catch {
    // With storage disabled the next click will ask again.
  }
}

export function linkAction(url: URL): "block" | "open" | "ask" {
  if (privateHost(url.hostname)) return "block";
  const host = trustableHost(url);
  return host && trustedDomains().includes(host) ? "open" : "ask";
}

function privateHost(host: string): boolean {
  // A trailing dot names the same host ("localhost." is localhost).
  const name = host.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/, "");
  if (name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local") || !name.includes(".") && !name.includes(":")) return true;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(name);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (name.includes(":")) return name === "::1" || name === "::" || name.startsWith("fe80") || name.startsWith("fc") || name.startsWith("fd") || name.startsWith("::ffff:");
  return false;
}
