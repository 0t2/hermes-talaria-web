import type { ServerRequest } from "./gateway";

export const vaultRequests = ["vault.save_login", "vault.unlock_prompt", "vault.code"];
export const credentialRequest = (method: string) => method === "secret" || vaultRequests.includes(method);

// Require a bare origin. Do not accept a path masquerading as a different site's login.
export function siteOrigin(value: unknown): string | null {
  if (typeof value !== "string" || !/^https:\/\/[^/\\?#@\s]+\/?$/i.test(value)) return null;
  try { return new URL(value).origin; } catch { return null; }
}

export function loginSecret(identifier: string, password: string) {
  identifier = identifier.trim();
  if (!identifier || !password) throw Error();
  return { identifier, password };
}

export function loginParams(profile: string, site: string, identifier: string, password: string) {
  const origin = siteOrigin(site.trim());
  if (!profile || !origin) throw Error();
  const account = loginSecret(identifier, password);
  const identifier_type = account.identifier.includes("@") ? "email" : /^\+[\d ()-]+$/.test(account.identifier) ? "phone" : "username";
  return { profile, kind: "login", origin, label: new URL(origin).host, secret: { ...account, identifier_type } };
}

export function websiteLogins(raw: unknown) {
  if (!Array.isArray(raw)) throw Error();
  return raw.flatMap(row => row?.kind === "login" && typeof row.id === "string" && row.id && typeof row.origin === "string"
    ? [{ id: row.id as string, origin: row.origin as string, label: typeof row.label === "string" ? row.label as string : "" }] : []);
}

export function canAnswer(request: ServerRequest, runtime: string | null, pending: ServerRequest[]) {
  return !!runtime && (!request.params.session_id || request.params.session_id === runtime) && pending.includes(request);
}
