// Which bot's (profile's) chats this page shows, picked here instead of in the dashboard's sidebar,
// which Talaria covers. The roster is the native `profiles.list`; picking one sets `?profile=`, the
// same URL scope the dashboard's own switcher writes, and reloads so every list reads it afresh.
// Dashboard plugins are installed per profile, so only profiles whose native
// `/api/dashboard/plugins?profile=` lists Talaria are offered: any other would drop the page.
import React, { useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { BotAvatar } from "./BotList";
import { botName, type Bot, type Roster } from "./bots";
import { useDismiss } from "./ChatHeader";
import { sdk, selectedProfile } from "./sdk";
import { t } from "./strings";

/** Whether `profile`'s dashboard has Talaria installed and enabled. */
function hasTalaria(profile: string): Promise<boolean> {
  return sdk
    .fetchJSON<{ name?: string }[]>(`/api/dashboard/plugins?profile=${encodeURIComponent(profile)}`)
    .then((plugins) => Array.isArray(plugins) && plugins.some((p) => p.name === "talaria"))
    .catch(() => false);
}

export function ProfileSwitch({ roster, dashboardHref }: { roster: Roster; dashboardHref: string }) {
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

  // Profile name -> whether it has Talaria; read again each time the roster changes.
  const [usable, setUsable] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let live = true;
    const names = (roster.bots ?? []).map((b) => b.name);
    Promise.all(names.map((name) => hasTalaria(name).then((ok) => [name, ok] as const))).then((rows) => {
      if (live) setUsable(Object.fromEntries(rows));
    });
    return () => {
      live = false;
    };
  }, [roster.bots]);

  const all = roster.bots ?? [];
  const currentName = selectedProfile() ?? all.find((b) => b.is_default)?.name;
  const bots = all.filter((b) => b.name === currentName || usable[b.name]);
  const current: Bot | undefined = currentName ? bots.find((b) => b.name === currentName) ?? { name: currentName } : undefined;

  const pick = (name: string) => {
    setOpen(false);
    if (name === currentName) return;
    const url = new URL(window.location.href);
    url.searchParams.set("profile", name);
    window.location.assign(url.toString());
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
