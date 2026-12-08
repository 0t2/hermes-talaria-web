// Which bot's (profile's) chats this page shows, picked here instead of in the dashboard's sidebar,
// which Talaria covers. The roster is the native `profiles.list`; the pick rides on every call as
// the native `profile` param (sdk.ts `selectedProfile`), and the page reloads so every list reads it afresh.
// Only the fallback from a deleted bot stays on the page: App rebuilds its screens instead (`onFallback`).
import React, { useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { BotAvatar } from "./BotList";
import { botName, type Bot, type Roster } from "./bots";
import { useDismiss } from "./ChatHeader";
import { selectedProfile, setSelectedProfile } from "./sdk";
import { t } from "./strings";

export function ProfileSwitch({
  roster,
  dashboardHref,
  onFallback,
}: {
  roster: Roster;
  dashboardHref: string;
  /** The picked bot was deleted and the default one is picked instead: read everything again. */
  onFallback: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);

  // One read for the label; a fresh one each time the menu opens.
  useEffect(() => {
    if (!roster.bots) roster.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (open) roster.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const bots = roster.bots ?? [];
  const currentName = selectedProfile() ?? bots.find((b) => b.is_default)?.name;
  const current: Bot | undefined = currentName ? bots.find((b) => b.name === currentName) ?? { name: currentName } : undefined;

  // A picked bot that was since deleted (not merely hidden): back to the default one, or every list
  // would fail. The page stays: the pick holds for this page even where storage is blocked.
  useEffect(() => {
    const fallback = bots.find((b) => b.is_default)?.name;
    if (!roster.names || !currentName || !fallback || roster.names.has(currentName)) return;
    setSelectedProfile(fallback);
    onFallback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster.names]);

  const pick = (name: string) => {
    setOpen(false);
    if (name === currentName) return;
    setSelectedProfile(name);
    window.location.reload();
  };

  return (
    <div className="tl-profile-switch" ref={ref}>
      <button
        className="tl-profile-button"
        title={t.switchBot}
        aria-label={t.switchBot}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {current && <BotAvatar bot={current} avatars={roster.avatars} size={20} />}
        <span className="tl-profile-name">{current ? botName(current) : "…"}</span>
        <Icon name="caret-up-down" />
      </button>
      {open && (
        <div className="tl-menu tl-profile-menu" role="menu">
          {bots.map((bot) => (
            <button key={bot.name} role="menuitemradio" aria-checked={bot.name === currentName} onClick={() => pick(bot.name)}>
              <BotAvatar bot={bot} avatars={roster.avatars} size={20} />
              <span className="tl-profile-name">{botName(bot)}</span>
              {bot.name === currentName && <Icon name="check" />}
            </button>
          ))}
          <div className="tl-menu-sep" />
          <a className="tl-profile-dashboard" href={dashboardHref}>
            <Icon name="arrow-left" /> {t.dashboard}
          </a>
        </div>
      )}
    </div>
  );
}
