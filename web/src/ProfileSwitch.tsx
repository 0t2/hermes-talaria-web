// Each picker is controlled by its own page. Only Settings changes Talaria's default.
import React from "./react";
import { BotAvatar } from "./BotList";
import { botName, type Roster } from "./bots";
import { t } from "./strings";

export function ProfileSwitch({ roster, profile, onPick, label = t.switchBot }: {
  roster: Roster;
  profile: string;
  onPick: (name: string) => void;
  label?: string;
}) {
  const bots = roster.bots ?? [];
  const bot = bots.find(b => b.name === profile);
  return (
    <label className="tl-profile-picker">
      {label}
      {bot && <BotAvatar bot={bot} avatars={roster.avatars} size={20} />}
      <select className="tl-field" value={profile} aria-label={label} onChange={e => onPick(e.currentTarget.value)}>
        {!bot && <option value={profile}>{profile}</option>}
        {bots.map(b => <option key={b.name} value={b.name}>{botName(b)}</option>)}
      </select>
    </label>
  );
}
