// Slash commands: the server's catalogue, and what a typed line turns into.
// Rules: hermes-talaria docs/features/chat-controls.md, chat/Commands.kt.

export interface CommandEntry {
  name: string;
  description: string;
  skill: boolean;
  usage: number;
}

export interface Catalog {
  entries: CommandEntry[];
  canon: Record<string, string>;
  skills: Set<string>;
  unavailable: Set<string>;
}

// Leaving the chat or clearing it is done with the page's own controls.
const HIDDEN = new Set(["/new", "/quit", "/exit", "/clear", "/reset"]);

export function parseCatalog(reply: any): Catalog {
  const commands: Record<string, { desktop?: unknown }> = reply?.commands ?? {};
  const skillInfo: Record<string, { usage?: number }> = reply?.skills ?? {};
  const skills = new Set(Object.keys(skillInfo).map((name) => name.toLowerCase()));
  const seen = new Set<string>();
  const entries: CommandEntry[] = [];
  const add = (name: string, description: string) => {
    const key = name.toLowerCase();
    if (seen.has(key) || HIDDEN.has(key)) return;
    // A command with a `desktop` entry needs a desktop window to run.
    const meta = commands[name] ?? commands[key];
    if (meta && meta.desktop !== undefined && meta.desktop !== null) return;
    seen.add(key);
    entries.push({
      name,
      description: description ?? "",
      skill: skills.has(key),
      usage: skillInfo[name]?.usage ?? skillInfo[key]?.usage ?? 0,
    });
  };
  for (const category of reply?.categories ?? []) {
    for (const pair of category?.pairs ?? []) if (Array.isArray(pair)) add(String(pair[0]), String(pair[1] ?? ""));
  }
  for (const pair of reply?.pairs ?? []) if (Array.isArray(pair)) add(String(pair[0]), String(pair[1] ?? ""));
  const unavailable = new Set(Object.keys(commands).filter(name => commands[name]?.desktop != null).map(name => name.toLowerCase()));
  return { entries, canon: reply?.canon ?? {}, skills, unavailable };
}

// Only a standalone name can prefill the composer. No arguments from a reply are carried over.
const LOCAL = new Set(["/model", "/compact", "/compress", "/stop", "/env", "/queue", "/q", "/steer"]);
export function replyCommand(text: string, catalog?: Catalog | null): "draft" | "restart" | "unavailable" | null {
  if (!/^\/[a-z0-9_-]+$/i.test(text)) return null;
  const typed = text.toLowerCase();
  const name = catalog?.canon[typed]?.toLowerCase() ?? typed;
  const command = typedCommand(text, catalog ?? null);
  if (command) return command === "/restart" ? "restart" : "draft";
  return HIDDEN.has(name) || catalog?.unavailable.has(name) ? "unavailable" : null;
}

/** Entries for the menu while the draft is `/word` with no space yet. Skills by use, then name. */
export function matchCommands(catalog: Catalog | null, draft: string): CommandEntry[] {
  if (!catalog || !/^\/[^\s/]*$/.test(draft)) return [];
  const word = draft.slice(1).toLowerCase();
  const starts = catalog.entries.filter((entry) => entry.name.slice(1).toLowerCase().startsWith(word));
  const contains = word
    ? catalog.entries.filter(
        (entry) => !starts.includes(entry) && entry.name.slice(1).toLowerCase().includes(word),
      )
    : [];
  const rank = (a: CommandEntry, b: CommandEntry) =>
    Number(a.skill) - Number(b.skill) || b.usage - a.usage || a.name.localeCompare(b.name);
  return [...starts.sort(rank), ...contains.sort(rank)].slice(0, 40);
}

export type LocalCommand =
  | { kind: "stop" }
  | { kind: "model" }
  | { kind: "compress"; focus: string }
  | { kind: "queue"; text: string }
  | { kind: "steer"; text: string }
  | { kind: "server"; name: string; arg: string; line: string; skill: boolean };

/** Only an exact name or alias gets a badge and command dispatch. */
export function typedCommand(line: string, catalog: Catalog | null): string | undefined {
  const typed = line.trimStart().split(/\s/, 1)[0].toLowerCase();
  if (!/^\/[^/]+$/.test(typed)) return;
  if (typed === "/restart") return typed;
  const name = catalog?.canon[typed]?.toLowerCase() ?? typed;
  if (LOCAL.has(name) || catalog?.entries.some(e => e.name.toLowerCase() === name)) return name;
}

export function routeCommand(line: string, catalog: Catalog | null): LocalCommand {
  const space = line.search(/\s/);
  const typed = (space < 0 ? line : line.slice(0, space)).toLowerCase();
  const arg = space < 0 ? "" : line.slice(space + 1).trim();
  const name = catalog?.canon[typed] ?? typed;
  if (name === "/stop") return { kind: "stop" };
  if (name === "/model" && !arg) return { kind: "model" };
  if (name === "/compress" || name === "/compact" || typed === "/compact") return { kind: "compress", focus: arg };
  if ((name === "/queue" || typed === "/q") && arg) return { kind: "queue", text: arg };
  if (name === "/steer" && arg) return { kind: "steer", text: arg };
  return { kind: "server", name, arg, line, skill: catalog?.skills.has(name) ?? false };
}

/** Reserved locally even for malformed arguments. Never echo a pasted assignment. */
export function envCommand(text: string): string | null {
  const line = text.trim();
  if (!/^\/env(?=$|\s|=)/i.test(line)) return null;
  const name = line.slice(4).trim();
  return /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(name) ? name.toUpperCase() : "";
}
