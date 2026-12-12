// Group chats in the sidebar: the list section and the dialog that starts one. Kept apart from
// RoomView (the open room), which loads only when a room is opened (App.tsx).
import { useConnected } from "./connection";
import React, { useMemo, useRef, useState } from "./react";
import { useDialog } from "./dialog";
import { BotAvatar } from "./BotList";
import { avatarInk, botColor, initialSize, botName, type Bot, type Roster } from "./bots";
import { createRoom, memberLabel, roomError, type Capabilities, type Member, type Room, type RoomsState } from "./groups";
import { t } from "./strings";
import { relativeTime, uuid } from "./util";

/** Mention words Hermes keeps for itself: no member may take them as a handle. */
export const RESERVED = new Set(["all", "everyone"]);

/** One row of a bot picker: making a group chat, and changing its members. */
export function PickRow({
  checked,
  disabled,
  onChange,
  disc,
  name,
  sub,
  why,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  disc?: React.ReactNode;
  name: string;
  sub?: string;
  why?: string | null;
}) {
  return (
    <label className={`tl-pick ${disabled ? "tl-pick-off" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
      {disc}
      <span className="tl-pick-name">{name}</span>
      {sub && <span className="tl-pick-sub">{sub}</span>}
      {why && <span className="tl-pick-why">{why}</span>}
    </label>
  );
}

export function useNames(roster: Roster) {
  return useMemo(() => {
    const byProfile = new Map<string, Bot>();
    for (const bot of roster.bots ?? []) byProfile.set(bot.name, bot);
    return {
      bot: (profile: string) => byProfile.get(profile),
      name: (profile: string) => {
        const bot = byProfile.get(profile);
        return bot ? botName(bot) : undefined;
      },
    };
  }, [roster.bots]);
}

export function MemberDisc({ member, roster, size = 28 }: { member: Member | undefined; roster: Roster; size?: number }) {
  const bot = member ? roster.bots?.find((b) => b.name === member.profile) : undefined;
  if (bot) return <BotAvatar bot={bot} avatars={roster.avatars} size={size} />;
  const name = member?.display_name || member?.handle || "?";
  return (
    <span
      className="tl-avatar"
      style={{ width: size, height: size, fontSize: initialSize(size), background: botColor({ name: member?.profile ?? name }), color: avatarInk(botColor({ name: member?.profile ?? name })) }}
      aria-hidden
    >
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

export const memberColor = (member: Member | undefined, roster: Roster) => {
  const bot = member ? roster.bots?.find((b) => b.name === member.profile) : undefined;
  return botColor(bot ?? { name: member?.profile ?? "" });
};

// ---- List section --------------------------------------------------------------------------------

/** Whether this Hermes can make a group chat now: the list's "New group chat" entry is shown only then. */
export const canCreateRoom = (rooms: RoomsState) =>
  !rooms.unsupported && !!rooms.caps && !!rooms.caps.driver && rooms.caps.methods.has("groups.create") && rooms.caps.seatable.length >= 2;

export function RoomsSection({
  rooms,
  roster,
  query,
  selected,
  onOpen,
}: {
  rooms: RoomsState;
  roster: Roster;
  query: string;
  selected: string | null;
  onOpen: (room: Room) => void;
}) {
  const names = useNames(roster);
  if (rooms.unsupported || !rooms.caps) return null;
  const list = (rooms.rooms ?? []).filter((room) => !query || room.name.toLowerCase().includes(query));
  if (query && list.length === 0) return null;
  // Nothing to list and no notice to give: the "New group chat" entry at the top of the list says it all.
  if (list.length === 0 && rooms.caps.driver && !rooms.error) return null;
  return (
    <>
      <div className="tl-group">{t.groupChats}</div>
      {!rooms.caps.driver && <div className="tl-note">{t.noWorker}</div>}
      {rooms.error && <div className="tl-note">{t.roomsStale}</div>}
      {list.map((room) => (
        <div key={room.room_id} className={`tl-row-wrap ${room.room_id === selected ? "tl-row-selected" : ""}`}>
          <button className="tl-row tl-bot-row" aria-current={room.room_id === selected ? "true" : undefined} onClick={() => onOpen(room)}>
            <span className="tl-discs">
              {room.members.slice(0, 3).map((member) => (
                <MemberDisc key={member.member_id} member={member} roster={roster} size={20} />
              ))}
            </span>
            <span className="tl-bot-text">
              <span className="tl-row-title">
                <span className="tl-bot-name">{room.name}</span>
                <span className="tl-row-meta">{room.updated_at ? relativeTime(room.updated_at) : ""}</span>
              </span>
              <span className="tl-snippet">
                {room.members.map((m) => memberLabel(room, m.member_id, names.name)).join(", ")}
              </span>
            </span>
          </button>
        </div>
      ))}
    </>
  );
}

// ---- New room ------------------------------------------------------------------------------------

export function NewRoomDialog({
  caps,
  roster,
  onClose,
  onCreated,
}: {
  caps: Capabilities;
  roster: Roster;
  onClose: () => void;
  onCreated: (room: Room) => void;
}) {
  const names = useNames(roster);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Minted up front: a retry after a timeout sends the same id and gets the same room.
  const roomId = useRef(uuid());

  const title = (profile: string) => names.name(profile) ?? profile;
  // The server's list is asked again when the bots change; until it answers, a deleted bot is already out.
  const seatable = caps.seatable.filter((profile) => !roster.names || roster.names.has(profile));
  const why = (profile: string): string | null => {
    if (RESERVED.has(profile.toLowerCase())) return t.reservedName;
    if (picked.some((p) => p !== profile && p.toLowerCase() === profile.toLowerCase())) return t.sameName;
    return null;
  };
  const toggle = (profile: string) => {
    roomId.current = uuid();
    const next = picked.includes(profile) ? picked.filter((p) => p !== profile) : [...picked, profile];
    setPicked(next);
    if (!nameTouched) setName(next.map(title).join(", ").slice(0, 200));
  };
  const valid = useConnected() && picked.length >= 2 && picked.length <= 6 && name.trim().length > 0 && picked.every((p) => !why(p));

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const room = await createRoom(
        roomId.current,
        name.trim().slice(0, 200),
        picked.map((profile) => ({ profile, title: names.name(profile) })),
      );
      onCreated(room);
    } catch (e) {
      setError(roomError(e));
    } finally {
      setBusy(false);
    }
  };

  const dialog = useDialog(() => !busy && onClose());
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal" role="dialog" aria-modal="true" aria-label={t.newRoom}>
        <div className="tl-modal-title">{t.newRoom}</div>
        <label className="tl-popover-label">{t.roomName}</label>
        <input
          className="tl-field"
          maxLength={200}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameTouched(true);
          }}
        />
        <div className="tl-popover-label">
          {t.pickMembers} ({picked.length})
        </div>
        <div className="tl-pick-list">
          {seatable.map((profile) => {
            const bot = names.bot(profile);
            const reason = picked.includes(profile) || RESERVED.has(profile.toLowerCase()) ? why(profile) : null;
            const disabled = RESERVED.has(profile.toLowerCase()) || (!picked.includes(profile) && picked.length >= 6);
            return (
              <PickRow
                key={profile}
                checked={picked.includes(profile)}
                disabled={disabled}
                onChange={() => toggle(profile)}
                disc={bot ? <BotAvatar bot={bot} avatars={roster.avatars} size={22} /> : null}
                name={title(profile)}
                sub={title(profile) !== profile ? profile : undefined}
                why={reason}
              />
            );
          })}
        </div>
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={submit} disabled={!valid || busy}>
            {busy ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}

