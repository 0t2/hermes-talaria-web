import { useConnected } from "./connection";
import React, { useEffect, useState } from "./react";
import { Icon } from "./Icon";
import { avatarInk, botColor, initialSize, botMeta, botName, botSections, type Bot, type Roster } from "./bots";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { message, relativeTime } from "./util";
import { placeMenu } from "./menuPlace";
import { NewEntries, NewEntry } from "./NewEntry";

export function BotAvatar({ bot, avatars, size = 32 }: { bot: Bot; avatars: Record<string, string>; size?: number }) {
  const src = avatars[bot.name];
  const style = { width: size, height: size, fontSize: initialSize(size) };
  return src ? (
    <img className="tl-avatar" src={src} alt="" style={style} />
  ) : (
    <span className="tl-avatar" style={{ ...style, background: botColor(bot), color: avatarInk(botColor(bot)) }} aria-hidden>
      {Array.from(botName(bot))[0]?.toUpperCase()}
    </span>
  );
}

interface Props {
  roster: Roster;
  selectedBot: string | null;
  onOpenBot: (bot: Bot) => void;
  onManage: (bot: Bot) => void;
  head: React.ReactNode;
  footer: React.ReactNode;
  /** The group chats, drawn above the bots; filtered by the same search. */
  rooms?: (query: string) => React.ReactNode;
  onNew: () => void;
  /** Absent when this Hermes cannot make a group chat. */
  onNewRoom?: () => void;
}

export function BotList({ roster, selectedBot, onOpenBot, onManage, head, footer, rooms, onNew, onNewRoom }: Props) {
  const connected = useConnected();
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".tl-menu, .tl-row-more")) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const words = query.trim().toLowerCase();
  const all = (roster.bots ?? []).filter(
    (bot) =>
      !words ||
      [botName(bot), bot.name, bot.description ?? ""].some((text) => text.toLowerCase().includes(words)),
  );
  const { pinned, recent, others } = botSections(all);

  const pin = async (bot: Bot) => {
    setMenu(null);
    setActionError(null);
    try {
      await roster.setPinned(bot, !botMeta(bot).pinned);
    } catch (e) {
      setActionError(`${t.pinFailed} ${message(e)}`);
    }
  };

  const renderBot = (bot: Bot) => {
    const isRunning = roster.running.has(bot.name);
    const preview = bot.canonical_session?.preview?.trim();
    return (
      <div key={bot.name} className={`tl-row-wrap ${bot.name === selectedBot ? "tl-row-selected" : ""}`}>
        <button className="tl-row tl-bot-row" disabled={!connected && !bot.canonical_session} aria-current={bot.name === selectedBot ? "true" : undefined} onClick={() => onOpenBot(bot)}>
          <BotAvatar bot={bot} avatars={roster.avatars} />
          <span className="tl-bot-text">
            <span className="tl-row-title">
              <span className="tl-bot-name">{botName(bot)}</span>
              <span className="tl-row-meta">
                {bot.canonical_session?.last_active ? relativeTime(bot.canonical_session.last_active) : ""}
              </span>
            </span>
            <span className="tl-snippet">
              {isRunning ? (
                <span className="tl-running">
                  <span className="tl-spinner" /> {t.running}
                </span>
              ) : (
                preview || bot.description || bot.model || ""
              )}
            </span>
          </span>
        </button>
        <button
          className="tl-row-more"
          aria-label={`${t.more}: ${botName(bot)}`}
          title={t.more}
          aria-haspopup="menu"
          aria-expanded={menu === bot.name}
          onClick={(e) => {
            e.stopPropagation();
            setMenu(menu === bot.name ? null : bot.name);
          }}
        >
          <Icon name="dots-three" />
        </button>
        {menu === bot.name && (
          <div className="tl-menu" role="menu" ref={placeMenu}>
            <button role="menuitem" onClick={() => pin(bot)}>
              {botMeta(bot).pinned ? t.unpin : t.pin}
            </button>
            <button role="menuitem" onClick={() => (setMenu(null), onManage(bot))}>
              {t.manage}
            </button>
          </div>
        )}
      </div>
    );
  };

  const section = (label: string, list: Bot[]) =>
    list.length > 0 && (
      <>
        <div className="tl-group">{label}</div>
        {list.map(renderBot)}
      </>
    );

  return (
    <aside className="tl-list">
      {head}
      <div className="tl-search">
        <input
          className="tl-field"
          type="search"
          placeholder={t.searchBots}
          aria-label={t.searchBots}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
        />
      </div>
      <div className="tl-list-body">
        {actionError && (
          <div className="tl-note tl-error" onClick={() => setActionError(null)}>
            {actionError}
          </div>
        )}
        {!words && (
          <NewEntries>
            <NewEntry label={t.newBot} onClick={onNew} />
            {onNewRoom && <NewEntry label={t.newRoom} onClick={onNewRoom} />}
          </NewEntries>
        )}
        {rooms?.(words)}
        {roster.bots === null && !roster.error && <Skeleton />}
        {connected && roster.error && !roster.bots && <div className="tl-note tl-error">{roster.error}</div>}
        {roster.bots && all.length === 0 && <div className="tl-note">{words ? t.noResults : t.botsEmpty}</div>}
        {section(t.pinned, pinned)}
        {section(t.recent, recent)}
        {section(pinned.length || recent.length ? t.otherBots : t.viewBots, others)}
      </div>
      <div className="tl-list-foot">{footer}</div>
    </aside>
  );
}
