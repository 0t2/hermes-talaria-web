// A single submission attempt in one live chat. The caller binds the profile once, including
// for cleanup, and can retry with the same submission id if Hermes forgot the runtime id.
import { base64Of, readAsDataUrl, type Pending } from "./attachments";
import { ConnectionLost } from "./gateway";

export interface Submission {
  id: string;
  /** A connection lost before prompt.submit cannot have delivered the message. */
  submitted: boolean;
}

interface Prompt {
  session: string;
  text: string;
  attachments: readonly Pending[];
  queued: boolean;
  progress: Submission;
  current: () => boolean;
  upload?: (file: File) => Promise<string>;
}

type Call = (method: string, params: Record<string, unknown>, timeoutMs?: number) => Promise<any>;

/** Stage pictures for this prompt only. Files travel as references at the end of its text. */
export async function submitPrompt(call: Call, { session, text, attachments, queued, progress, current, upload }: Prompt) {
  progress.submitted = false;
  const staged: { path: string; mime: string }[] = [];
  const refs: string[] = [];
  const checkChat = () => {
    if (!current()) throw new ConnectionLost("Chat changed");
  };
  try {
    for (const file of attachments) {
      if (file.kind !== "host") continue;
      checkChat();
      if (!upload) throw new Error("Missing file upload handler");
      refs.push("`" + await upload(file.source) + "`");
    }
    for (const file of attachments) {
      if (file.kind === "host") continue;
      checkChat();
      if (file.kind === "image") {
        const reply = await call(
          "image.attach_bytes",
          { session_id: session, content_base64: base64Of(file.dataUrl), filename: file.name },
          120_000,
        );
        if (typeof reply?.path === "string") staged.push({ path: reply.path, mime: /^data:([^;,]+)/.exec(file.dataUrl)?.[1] ?? "image/png" });
      } else {
        const dataUrl = await readAsDataUrl(file.file);
        checkChat();
        const reply = await call("file.attach", { session_id: session, name: file.name, data_url: dataUrl }, 120_000);
        if (typeof reply?.ref_text === "string") refs.push(reply.ref_text);
      }
    }
    checkChat();
    progress.submitted = true;
    return await call("prompt.submit", {
      session_id: session,
      text: [text, ...refs].filter(Boolean).join("\n"),
      queued: queued || undefined,
      submission_id: progress.id,
      attachments: staged.length ? staged : undefined,
    });
  } catch (e) {
    for (const { path } of staged) call("image.detach", { session_id: session, path }).catch(() => {});
    throw e;
  }
}
