import { useConnected, useOnRecovery } from "./connection";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "./react";
import { HostTerminalDialog } from "./HostTerminal";
import { Icon, type IconName } from "./Icon";
import { Markdown } from "./MarkdownView";
import { NewEntries, NewEntry } from "./NewEntry";
import { highlighter } from "./lazy";
import {
  MAX_UPLOAD,
  copyFileTo,
  createEmptyFile,
  FILES_OPEN,
  defaultFolder,
  moveFileTo,
  deletePath,
  downloadHostFile,
  listFolder,
  makeFolder,
  readDataUrl,
  readText,
  renameByRoute,
  renameInPlace,
  renamePlan,
  renameRouteMissing,
  renameSupport,
  terminalIsLocal,
  uploadFile,
  writeText,
  type FileEntry,
  type Folder,
  type RenameSupport,
  type TextFile,
} from "./ops";
import { selectedProfile } from "./sdk";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText, formatSize, httpStatus, relativeTime, language } from "./util";
import { canHighlightFile, fromEditor, linkTarget, sameBytes, toEditor } from "./fileText";
import { placeMenu } from "./menuPlace";
import { mediaKind, type MediaKind } from "./media";
import { drawMedia } from "./mediaView";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i;
const MARKDOWN = /\.(md|markdown|mdx)$/i;
const PREVIEW_IMAGE_MAX = 16 * 1024 * 1024;

interface Props {
  head: React.ReactNode;
  footer: React.ReactNode;
  onDetail: (open: boolean) => void;
}

/** The last folder shown, with the default folder it was reached from. */
const FILES_PLACE = "talaria:files-place";

export function FilesView({ head, footer, onDetail }: Props) {
  const [folder, setFolder] = useState<Folder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FileEntry | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<RenameSupport | null>(null);
  /** The terminal open on the Hermes host: the folder and bot it was opened for. */
  const [terminal, setTerminal] = useState<{ cwd: string; profile?: string } | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

  const connected = useConnected();
  const home = useRef<string | null>(null);
  /** The newest request for a folder: a slower answer to an earlier one is not shown over it. */
  const request = useRef(0);
  /** The folder on screen, for work that ends after the user has moved on. */
  const shown = useRef<string | null>(null);
  const open = useCallback(async (path?: string) => {
    const mine = ++request.current;
    try {
      const next = await listFolder(path);
      if (mine !== request.current) return;
      shown.current = next.path;
      setFolder(next);
      setError(null);
      setFilter("");
      try {
        window.localStorage.setItem(FILES_PLACE, JSON.stringify({ path: next.path, home: home.current }));
      } catch {
        // not remembered
      }
    } catch (e) {
      if (mine !== request.current) return;
      setError(errorText(e));
      if (path && httpStatus(e) === 404) open();
    }
  }, []);

  useOnRecovery(() => {
    if (!folder || error) void open(shown.current ?? home.current ?? undefined);
    if (!renaming) void renameSupport(selectedProfile()).then(setRenaming);
  });

  // Reopen the last folder, unless the default folder moved since (a changed terminal.cwd): then start there.
  useEffect(() => {
    let saved: { path?: string; home?: string } | null = null;
    let asked: string | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(FILES_PLACE) ?? "null");
      asked = window.localStorage.getItem(FILES_OPEN);
      window.localStorage.removeItem(FILES_OPEN);
    } catch {
      saved = null;
    }
    defaultFolder(selectedProfile())
      .then((cwd) => {
        home.current = cwd;
        open(asked ?? (saved?.path && saved.home === cwd ? saved.path : cwd));
      })
      .catch(() => open(asked ?? saved?.path));
    renameSupport(selectedProfile()).then(setRenaming);
  }, [open]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".tl-menu, .tl-row-more")) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const select = (entry: FileEntry | null) => {
    setSelected(entry);
    onDetail(!!entry);
  };

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    let failure: string | null = null;
    try {
      await action();
    } catch (e) {
      failure = errorText(e);
    }
    setBusy(null);
    // The folder shown now: the user may have opened another one while this ran.
    if (shown.current) await open(shown.current);
    // Said after the reread, which clears the message of whatever came before it.
    if (failure) setError(failure);
  };

  /** A link's entry carries the path it leads to: every change made by path would land there, not on the link. */
  const refusedForLink = (entry: FileEntry) => {
    const target = folder ? linkTarget(folder.path, entry) : null;
    if (target === null) return false;
    setMenu(null);
    setError(t.linkNoChange.replace("{name}", entry.name).replace("{path}", target));
    return true;
  };

  const upload = (files: File[]) => {
    if (!connected || busy || !folder) return;
    return run(t.uploading, async () => {
      const refused: string[] = [];
      for (const file of files) {
        if (file.size > MAX_UPLOAD) {
          refused.push(file.name);
          continue;
        }
        try {
          await uploadFile(folder.path, file);
        } catch (e) {
          if (httpStatus(e) === 409 && window.confirm(t.overwriteConfirm.replace("{name}", file.name))) {
            await uploadFile(folder.path, file, true);
          } else if (httpStatus(e) !== 409) {
            throw e;
          }
        }
      }
      if (refused.length) setError(t.uploadTooLarge.replace("{names}", refused.join(", ")));
    });
  };

  const newFolder = () => {
    const name = window.prompt(t.newFolderName)?.trim();
    if (!name || !folder) return;
    if (name.includes("/")) return setError(t.badName);
    run(t.newFolder, () => makeFolder(`${folder.path}/${name}`));
  };

  const newFile = () => {
    const name = window.prompt(t.newFileName)?.trim();
    if (!name || !folder) return;
    if (name.includes("/")) return setError(t.badName);
    const path = `${folder.path}/${name}`;
    run(t.newFile, async () => {
      await createEmptyFile(path);
      select({ name, path, is_directory: false, size: 0, mtime: Date.now() / 1000, mime_type: "text/plain" });
    });
  };

  /** Moves one file through this browser (download, upload, delete); refuses to overwrite. */
  const carry = async (entry: FileEntry, target: string, how: "copy" | "rename" | "move") => {
    try {
      if (how === "copy") await copyFileTo(entry, target);
      else await moveFileTo(entry, target);
    } catch (e) {
      if (httpStatus(e) === 409) throw new Error(t.targetExists);
      throw e;
    }
    if (how !== "copy" && selected?.path === entry.path) select(null);
  };

  // Hermes renames in place itself where it can for this bot (ops.ts, "Rename in place").
  const byRoute = renameByRoute(renaming, renameRouteMissing());

  /** Renames a file, a folder or a link in place through Hermes; a file is carried where it cannot. */
  const rename = (entry: FileEntry) => {
    if (!folder) return;
    const link = linkTarget(folder.path, entry) !== null;
    const plan = renamePlan(entry, link, byRoute);
    if (plan === "none" && entry.is_directory) {
      setMenu(null);
      return setError(t.renameNotHere);
    }
    // A file is carried; a link is refused there, with what it points to.
    if (plan !== "route") return transfer(entry, "rename");
    setMenu(null);
    const name = window.prompt(t.renameTo, entry.name)?.trim();
    if (!name || name === entry.name) return;
    if (name.includes("/")) return setError(t.badName);
    const folderPath = folder.path.replace(/\/$/, "") || "/";
    const base = folderPath === "/" ? "" : folderPath;
    // The entry's own path: a link's entry carries the path it leads to.
    const source = `${base}/${entry.name}`;
    run(t.rename, async () => {
      const profile = selectedProfile();
      const local = await terminalIsLocal(profile);
      const answer = local === true ? await renameInPlace(source, name, profile) : null;
      if (answer?.kind === "done") {
        if (selected && [entry.path, source].some((p) => selected.path === p || selected.path.startsWith(`${p}/`))) select(null);
        return;
      }
      if (answer?.kind === "taken") throw new Error(t.targetExists);
      // Not on this Hermes, filesystem or terminal after all: ask again what to offer.
      void renameSupport(profile).then(setRenaming);
      if (entry.is_directory || link) throw new Error(t.renameNotHere);
      if ((entry.size ?? 0) > MAX_UPLOAD) throw new Error(t.transferTooLarge);
      await carry(entry, `${base}/${name}`, "rename");
    });
  };

  /** Copy, rename or move one file through this browser; refuses to overwrite. */
  const transfer = (entry: FileEntry, how: "copy" | "rename" | "move") => {
    // A copy only reads through the link; a rename or a move would delete what it points at.
    if (how !== "copy" && refusedForLink(entry)) return;
    setMenu(null);
    if (!folder) return;
    if ((entry.size ?? 0) > MAX_UPLOAD) return setError(t.transferTooLarge);
    // The folder shown, not the entry's own: a link's path is somewhere else.
    const folderPath = folder.path.replace(/\/$/, "") || "/";
    let to: string | null = null;
    if (how === "rename") {
      const name = window.prompt(t.renameTo, entry.name)?.trim();
      if (!name || name === entry.name) return;
      if (name.includes("/")) return setError(t.badName);
      to = `${folderPath === "/" ? "" : folderPath}/${name}`;
    } else {
      const dot = entry.name.lastIndexOf(".");
      const suggestion =
        how === "copy"
          ? `${folderPath === "/" ? "" : folderPath}/${dot > 0 ? `${entry.name.slice(0, dot)} copy${entry.name.slice(dot)}` : `${entry.name} copy`}`
          : entry.path;
      to = window.prompt(how === "copy" ? t.copyTo : t.moveTo, suggestion)?.trim() ?? null;
      if (!to || to === entry.path) return;
      if (!to.startsWith("/")) return setError(t.absolutePath);
    }
    const target = to;
    run(how === "copy" ? t.copyFile : how === "rename" ? t.rename : t.moveFile, () => carry(entry, target, how));
  };

  const remove = (entry: FileEntry) => {
    if (refusedForLink(entry)) return;
    setMenu(null);
    const words = entry.is_directory ? t.deleteFolderConfirm : t.deleteFileConfirm;
    if (!window.confirm(words.replace("{name}", entry.name))) return;
    run(t.delete, async () => {
      await deletePath(entry.path, entry.is_directory);
      if (selected?.path === entry.path) select(null);
    });
  };

  const entries = (folder?.entries ?? []).filter(
    (entry) => !filter || entry.name.toLowerCase().includes(filter.toLowerCase()),
  );
  const crumbs = folder ? breadcrumbs(folder) : [];

  return (
    <>
      <aside className="tl-list">
        {head}
        <div className="tl-files-bar">
          <div className="tl-crumbs">
            {crumbs.map((crumb, index) => (
              <React.Fragment key={crumb.path}>
                {index > 0 && <span className="tl-crumb-sep">/</span>}
                <button className="tl-crumb" onClick={() => open(crumb.path)}>
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>
        <div className="tl-search">
          <input
            className="tl-field"
            type="search"
            placeholder={t.filterFiles}
            aria-label={t.filterFiles}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <div
          className="tl-list-body"
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files.length) upload(Array.from(e.dataTransfer.files));
          }}
        >
          <NewEntries>
            <NewEntry label={t.upload} icon="upload-simple" onClick={() => picker.current?.click()} disabled={!!busy || !folder} />
            <NewEntry label={t.newFile} icon="file-plus" onClick={newFile} disabled={!!busy || !folder} />
            <NewEntry label={t.newFolder} icon="folder-plus" onClick={newFolder} disabled={!!busy || !folder} />
            <NewEntry
              label={t.terminalOpen}
              icon="terminal-window"
              title={t.terminalOpenHint}
              onClick={() => folder && setTerminal({ cwd: folder.path, profile: selectedProfile() })}
              disabled={!folder}
            />
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                upload(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = "";
              }}
            />
          </NewEntries>
          {busy && <div className="tl-note">{busy}</div>}
          {connected && error && (
            <div className="tl-note tl-error" onClick={() => setError(null)}>
              {error}
            </div>
          )}
          {!folder && !error && <Skeleton />}
          {folder?.parent && (
            <button className="tl-row tl-file-row" onClick={() => open(folder.parent!)}>
              <span className="tl-file-icon">↰</span>
              <span className="tl-file-name">..</span>
            </button>
          )}
          {folder && entries.length === 0 && <div className="tl-note">{t.emptyFolder}</div>}
          {entries.map((entry) => {
            const link = folder ? linkTarget(folder.path, entry) : null;
            return (
            <div key={`${entry.name}\n${entry.path}`} className={`tl-row-wrap ${selected?.path === entry.path ? "tl-row-selected" : ""}`}>
              <button
                className="tl-row tl-file-row"
                aria-current={selected?.path === entry.path ? "true" : undefined}
                onClick={() => (entry.is_directory ? open(entry.path) : select(entry))}
                title={link === null ? entry.path : `${t.fileLink}: ${link}`}
              >
                <span className="tl-file-icon"><Icon name={entry.is_directory ? "folder" : fileGlyph(entry.name)} /></span>
                <span className="tl-file-name">{entry.name}</span>
                {link !== null && <span className="tl-file-link">{t.fileLink}</span>}
                <span className="tl-row-meta">
                  {entry.is_directory ? "" : formatSize(entry.size)} {relativeTime(entry.mtime)}
                </span>
              </button>
              <button
                className="tl-row-more"
                aria-label={`${t.more}: ${entry.name}`}
                title={t.more}
                aria-haspopup="menu"
                aria-expanded={menu === entry.name}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === entry.name ? null : entry.name);
                }}
              >
                <Icon name="dots-three" />
              </button>
              {menu === entry.name && (
                <div className="tl-menu" role="menu" ref={placeMenu}>
                  {!entry.is_directory && (
                    <>
                      <button role="menuitem" onClick={() => (setMenu(null), run(t.download, () => downloadHostFile(entry.path)))}>
                        {t.download}
                      </button>
                      <button role="menuitem" onClick={() => rename(entry)}>
                        {t.rename}
                      </button>
                      <button role="menuitem" onClick={() => transfer(entry, "copy")}>
                        {t.copyFile}
                      </button>
                      <button role="menuitem" onClick={() => transfer(entry, "move")}>
                        {t.moveFile}
                      </button>
                    </>
                  )}
                  {entry.is_directory && byRoute && (
                    <button role="menuitem" onClick={() => rename(entry)}>
                      {t.rename}
                    </button>
                  )}
                  <button role="menuitem" className="tl-danger" onClick={() => remove(entry)}>
                    {t.delete}
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
        <div className="tl-list-foot">{footer}</div>
      </aside>
      <section className="tl-chat">
        <div className="tl-chat-head">
          <button className="tl-back" onClick={() => select(null)}>
            <Icon name="caret-left" /> {t.files}
          </button>
          <span className="tl-chat-title">{selected?.name ?? t.files}</span>
          {selected && (
            <div className="tl-head-controls">
              <button className="tl-chip" onClick={() => run(t.download, () => downloadHostFile(selected.path))}>
                <span className="tl-chip-label">{t.download}</span>
              </button>
            </div>
          )}
        </div>
        {selected ? (
          <FilePreview key={selected.path} entry={selected} onSaved={() => shown.current && open(shown.current)} />
        ) : (
          <div className="tl-scroll">
            <div className="tl-hint">{t.pickFile}</div>
          </div>
        )}
      </section>
      {terminal && <HostTerminalDialog cwd={terminal.cwd} profile={terminal.profile} onClose={() => setTerminal(null)} />}
    </>
  );
}

function breadcrumbs(folder: Folder): { name: string; path: string }[] {
  const root = folder.locked_root ?? folder.root ?? "/";
  const rest = folder.path.startsWith(root) ? folder.path.slice(root.length) : folder.path;
  const crumbs = [{ name: root === "/" ? "/" : root.split("/").pop() || root, path: root }];
  let path = root.replace(/\/$/, "");
  for (const part of rest.split("/").filter(Boolean)) {
    path = `${path}/${part}`;
    crumbs.push({ name: part, path });
  }
  return crumbs;
}

function fileGlyph(name: string): IconName {
  if (IMAGE.test(name)) return "image";
  if (MARKDOWN.test(name)) return "file-text";
  return "file";
}

function FilePreview({ entry, onSaved }: { entry: FileEntry; onSaved: () => void }) {
  const [image, setImage] = useState<string | null>(null);
  const [text, setText] = useState<TextFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  /** Set at once, unlike the state: a second Ctrl+S before the next draw must not save twice. */
  const savingNow = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [raw, setRaw] = useState(false);
  const isImage = IMAGE.test(entry.name);
  const isMarkdown = MARKDOWN.test(entry.name);
  // Audio, video and PDFs are shown by the browser (FileMedia below), not read as text.
  const media = isImage ? null : mediaKind(entry.name);

  useEffect(() => {
    let cancelled = false;
    if (media) return;
    if (isImage) {
      if ((entry.size ?? 0) > PREVIEW_IMAGE_MAX) {
        setError(t.tooLargeToPreview);
        return;
      }
      readDataUrl(entry.path)
        .then((url) => !cancelled && setImage(url))
        .catch((e) => !cancelled && setError(errorText(e)));
    } else {
      readText(entry.path, entry.size)
        .then((file) => !cancelled && setText(file))
        .catch((e) => !cancelled && setError(errorText(e)));
    }
    return () => {
      cancelled = true;
    };
  }, [entry.path, isImage, media, entry.size]);

  const save = async () => {
    if (!text || !text.editable || savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    setError(null);
    try {
      // The server overwrites without asking: check that nobody changed the file meanwhile.
      const current = await readText(entry.path);
      if ((current.truncated || !sameBytes(current.bytes, text.bytes)) && !window.confirm(t.changedOnDisk)) return;
      await writeText(entry.path, fromEditor(draft, text.text));
      const fresh = await readText(entry.path);
      setText(fresh);
      setEditing(false);
      setNotice(t.saved);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  };

  const meta = [formatSize(entry.size ?? text?.byteSize), entry.mime_type || text?.mimeType, entry.mtime ? new Date(entry.mtime * 1000).toLocaleString(language) : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="tl-scroll">
      <div className="tl-file-view">
        <div className="tl-file-meta">
          <span>{meta}</span>
          <span className="tl-file-path">{entry.path}</span>
        </div>
        {error && <div className="tl-note tl-error">{error}</div>}
        {notice && (
          <div className="tl-note" onClick={() => setNotice(null)}>
            {notice}
          </div>
        )}
        {isImage && image && <img className="tl-file-image" src={image} alt={entry.name} />}
        {media && <FileMedia entry={entry} kind={media} />}
        {text && text.binary && <div className="tl-note">{t.binaryFile}</div>}
        {text && !text.binary && (
          <>
            <div className="tl-file-tools">
              {isMarkdown && !editing && (
                <button className="tl-inline-action" onClick={() => setRaw(!raw)}>
                  {raw ? t.rendered : t.source}
                </button>
              )}
              {!editing && text.editable && (
                <button className="tl-inline-action" onClick={() => (setDraft(toEditor(text.text)), setEditing(true), setNotice(null))}>
                  {t.edit}
                </button>
              )}
              {text.truncated ? (
                <span className="tl-file-sub">{t.truncatedFile}</span>
              ) : (
                !text.editable && <span className="tl-file-sub">{t.cannotEditSafely}</span>
              )}
            </div>
            {editing ? (
              <div className="tl-editor">
                <textarea
                  className="tl-editor-area"
                  value={draft}
                  spellCheck={false}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                      e.preventDefault();
                      save();
                    }
                  }}
                />
                <div className="tl-modal-actions">
                  <button className="tl-button" onClick={() => setEditing(false)} disabled={saving}>
                    {t.cancel}
                  </button>
                  <button className="tl-button tl-primary" onClick={save} disabled={saving || draft === toEditor(text.text)}>
                    {saving ? t.saving : t.save}
                  </button>
                </div>
              </div>
            ) : isMarkdown && !raw ? (
              <Markdown text={text.text} className="tl-file-md" />
            ) : (
              <CodeView text={text.text} language={text.language} />
            )}
          </>
        )}
        {!error && !image && !text && !media && <Skeleton kind="text" />}
      </div>
    </div>
  );
}

/** A sound or a video of the host's disk, in the browser's player, or a PDF in its viewer. */
function FileMedia({ entry, kind }: { entry: FileEntry; kind: MediaKind }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    // The listing's date and size name this copy of the file, so a rewritten one is fetched anew.
    const version = `${entry.mtime ?? ""}-${entry.size ?? ""}`;
    return drawMedia(node, entry.path, kind, { host: true, version }, { size: entry.size ?? undefined });
  }, [entry.path, entry.size, entry.mtime, kind]);
  return <div ref={box} className={`tl-file-media tl-file-media-${kind}`} />;
}

function CodeView({ text, language }: { text: string; language: string }) {
  const [coloured, setColoured] = useState<{ text: string; language: string; html: string } | null>(null);
  useLayoutEffect(() => {
    if (!language || !canHighlightFile(text)) return;
    let live = true;
    let timer: number | undefined;
    const colour = () => {
      highlighter().then((h) => {
        if (!live) return;
        const html = h.highlight(text, language);
        if (html) setColoured({ text, language, html });
      }).catch(() => {});
    };
    // Leave time for the browser to present the plain frame before colouring on the main thread.
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        timer = window.setTimeout(colour, 50);
      });
    });
    return () => {
      live = false;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [text, language]);
  const html = coloured?.text === text && coloured.language === language ? coloured.html : null;
  return (
    <pre className="tl-file-code">
      {html ? <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /> : <code>{text}</code>}
    </pre>
  );
}
