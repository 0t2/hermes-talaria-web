// The chat to reopen next time, per profile. Only where the chat is (its stored id, and the profile
// it lives in when that is a bot's) is kept here: sign-in stays with the dashboard. Storage can be
// missing or refused (private windows), so every access is allowed to fail.
import { selectedProfile } from "./sdk";

export interface LastChat {
  id: string;
  /** Set for a bot's Bot Chat: the bot's profile. */
  bot?: string;
  /** Set when `id` is a group chat's room id. */
  room?: boolean;
}

const key = () => `talaria:last-chat:${selectedProfile() ?? ""}`;

export function readLastChat(): LastChat | null {
  try {
    const value = window.localStorage.getItem(key());
    if (!value) return null;
    // Earlier versions stored the bare id.
    if (!value.startsWith("{")) return { id: value };
    const parsed = JSON.parse(value) as LastChat;
    return typeof parsed?.id === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastChat(chat: LastChat | null) {
  try {
    if (chat) window.localStorage.setItem(key(), JSON.stringify(chat));
    else window.localStorage.removeItem(key());
  } catch {
    // Not remembered; the next visit starts at a new chat.
  }
}
