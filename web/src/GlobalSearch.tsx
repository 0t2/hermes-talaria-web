import React, { useEffect, useRef, useState } from "./react";
import { searchSessions, type SearchHit } from "./api";
import { listJobs, type CronJob } from "./ops";
import { botName, type Bot } from "./bots";
import { useDialog } from "./dialog";
import { Icon, type IconName } from "./Icon";
import { t } from "./strings";
import { message } from "./util";
import { pickedProfile } from "./noticeFeed";
import { draftKey, matchesWords } from "./workspace";

export interface Destination {
  group: string;
  icon?: IconName;
  label: string;
  keywords?: string;
  open: () => void;
}

type Match = SearchHit & { profile: string; project?: string };

interface Props {
  initial: string;
  commands: Destination[];
  bots: Bot[] | null;
  recent: Match[];
  onChat: (id: string, profile: string, search?: string) => void;
  onBot: (bot: Bot) => void;
  onJob: (job: CronJob) => void;
  onClose: () => void;
}

export function GlobalSearch({ initial, commands, bots, recent, onChat, onBot, onJob, onClose }: Props) {
  const dialog = useDialog(onClose);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initial);
  const [at, setAt] = useState(0);
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [jobError, setJobError] = useState("");
  const [error, setError] = useState("");
  const [hits, setHits] = useState<Match[] | null>(null);
  const words = query.trim();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    input.current?.focus();
    let live = true;
    listJobs().then((rows) => live && setJobs(rows)).catch((e) => live && setJobError(message(e)));
    return () => { live = false; };
  }, []);
  const picked = pickedProfile();
  const profiles = JSON.stringify(bots?.map(bot => bot.name) ?? [picked]);
  useEffect(() => {
    if (words.length < 2) return;
    let live = true;
    const work = (JSON.parse(profiles) as string[]).values();
    const found: Match[] = [];
    const failed: string[] = [];
    async function worker() {
      for (const profile of work) {
        if (!live) return;
        try {
          const rows = await searchSessions(words, profile === picked ? undefined : profile);
          for (const hit of rows) found.push({ ...hit, profile });
        } catch (e) { failed.push(profile + " · " + message(e)); }
      }
    }
    const timer = window.setTimeout(async () => {
      await Promise.all([worker(), worker(), worker()]);
      if (!live) return;
      setHits(found);
      setError(failed.join(", "));
    }, 220);
    return () => { live = false; window.clearTimeout(timer); };
  }, [words, picked, profiles]);
  const names = new Map((bots ?? []).map(bot => [bot.name, botName(bot)]));
  const results: Destination[] = [];
  const seen = new Set<string>();
  const time = (hit: Match) => hit.last_active ?? hit.started_at ?? 0;
  const addChat = (hit: Match) => {
    const id = hit.session_id || hit.id;
    if (!id) return;
    const key = draftKey(hit.profile, id);
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      group: names.get(hit.profile) ?? hit.profile,
      label: hit.title || hit.preview || hit.snippet || t.untitled,
      open: () => onChat(id, hit.profile, words),
    });
  };
  const matches = (d: Destination) => matchesWords(words, d.group, d.label, d.keywords ?? "");
  const quick = commands.filter(d => d.group === t.work_go);
  if (!words) {
    results.push(...quick);
    recent.slice().sort((a, b) => time(b) - time(a)).slice(0, 5).forEach(addChat);
  }
  results.push(...[
    ...commands.filter(d => words || d.group !== t.work_go),
    ...(bots ?? []).map(bot => ({
      group: t.settingsBots, label: botName(bot), keywords: bot.name, open: () => onBot(bot),
    })),
    ...jobs.map(job => ({
      group: t.schedules, label: [job.name, job.profile].filter(Boolean).join(" · "), open: () => onJob(job),
    })),
  ].filter(matches));
  if (words) {
    const local = recent.filter(hit => matchesWords(words, hit.title ?? "", hit.preview ?? "", hit.project ?? "", hit.profile, names.get(hit.profile) ?? ""));
    [...local, ...(hits ?? [])].sort((a, b) => time(b) - time(a)).forEach(addChat);
  }
  const busy = words.length >= 2 && !hits && !error;
  const choose = (d: Destination) => { onClose(); d.open(); };
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-jump" role="dialog" aria-modal="true" aria-label={t.work_search}>
        <div className="tl-mgmt-head">
          <input ref={input} type="search" className="tl-field" placeholder={t.work_search} aria-label={t.work_search}
            role="combobox" aria-expanded="true" aria-controls="tl-results" aria-autocomplete="list"
            aria-activedescendant={results[at] ? `tl-jump-${at}` : undefined} value={query}
            onChange={(e) => {
              if (e.target.value.trim() !== words) { setHits(null); setError(""); }
              setQuery(e.target.value);
              setAt(0);
              body.current?.scrollTo(0, 0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || !results.length) return;
              if (e.key === "Enter" && results[at]) { e.preventDefault(); choose(results[at]); }
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const next = (at + results.length + (e.key === "ArrowDown" ? 1 : -1)) % results.length;
              setAt(next);
              document.getElementById(`tl-jump-${next}`)?.scrollIntoView({ block: "nearest" });
            }} />
          <button className="tl-mgmt-close" aria-label={t.close} title={t.close} onClick={onClose}><Icon name="x" /></button>
        </div>
        <div ref={body} className="tl-mgmt-body">
          <div id="tl-results" role="listbox" aria-label={t.work_go}>
            {results.map((d, i) => (
              <button key={i} id={`tl-jump-${i}`} role="option" aria-selected={at === i} tabIndex={-1}
                className="tl-jump-row" onClick={() => choose(d)}>
                {d.icon && <Icon name={d.icon} />}<span>{d.label}</span>
                {d.group !== t.work_go && <small>{d.group}</small>}
              </button>
            ))}
          </div>
          {busy && <div className="tl-note" role="status">{t.searching}</div>}
          {!busy && !results.length && !error && <div className="tl-note">{t.noResults}</div>}
          {error && <div className="tl-note tl-error">{t.viewChats} · {error}</div>}
          {jobError && <div className="tl-note tl-error">{t.viewJobs} · {jobError}</div>}
        </div>
      </div>
    </div>
  );
}
