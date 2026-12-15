import React, { useEffect, useRef, useState } from "./react";
import { searchSessions, type SearchHit } from "./api";
import { listJobs, type CronJob } from "./ops";
import { botName, type Bot } from "./bots";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { t } from "./strings";
import { message } from "./util";
import { matchesWords } from "./workspace";

export interface Destination {
  group: string;
  label: string;
  keywords?: string;
  open: () => void;
}

interface Props {
  commands: Destination[];
  bots: Bot[] | null;
  onChat: (id: string) => void;
  onBot: (name: string) => void;
  onJob: (job: CronJob) => void;
  onClose: () => void;
}

export function GlobalSearch({ commands, bots, onChat, onBot, onJob, onClose }: Props) {
  const dialog = useDialog(onClose);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [jobError, setJobError] = useState("");
  const [error, setError] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const words = query.trim();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    input.current?.focus();
    let live = true;
    listJobs().then((rows) => live && setJobs(rows)).catch((e) => live && setJobError(message(e)));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (words.length < 2) return;
    let live = true;
    const timer = window.setTimeout(() => {
      searchSessions(words).then((rows) => live && setHits(rows)).catch((e) => live && setError(message(e)));
    }, 220);
    return () => { live = false; window.clearTimeout(timer); };
  }, [words]);
  const results: Destination[] = [
    ...commands,
    ...(bots ?? []).map((bot) => ({
      group: t.settingsBots, label: botName(bot), keywords: bot.name, open: () => onBot(bot.name),
    })),
    ...jobs.map((job) => ({
      group: t.schedules, label: [job.name, job.profile].filter(Boolean).join(" · "), open: () => onJob(job),
    })),
  ].filter((d: Destination) => matchesWords(words, d.group, d.label, d.keywords ?? ""));
  const seen = new Set<string>();
  for (const hit of hits ?? []) {
    if (seen.has(hit.session_id)) continue;
    seen.add(hit.session_id);
    results.push({ group: t.viewChats, label: hit.title || hit.preview || hit.snippet || t.untitled, open: () => onChat(hit.session_id) });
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
                <span>{d.label}</span><small>{d.group}</small>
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
