import React, { useLayoutEffect } from "./react";
import { useDialog } from "./dialog";
import { EnvironmentTab } from "./EnvironmentTab";
import { t } from "./strings";

type Props = {
  profile: string;
  name: string;
  close: () => void;
  saved?: (name: string) => void;
  answer?: (value: string) => void;
};

export function ChatEnvironment({ profile, name, close, saved, answer }: Props) {
  const dialog = useDialog<HTMLDialogElement>(close);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>(name ? "#tl-env-value" : "#tl-env-name")?.focus();
    return () => node.close();
  }, [dialog]);
  useLayoutEffect(() => {
    const hide = () => { if (document.hidden) close(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", close);
    };
  }, [close]);
  return (
    <dialog ref={dialog} className="tl-modal tl-link-dialog tl-env-dialog"
      aria-label={answer ? t.secretTitle : t.envAdd} onCancel={close}
      onKeyDown={e => e.stopPropagation()}>
      <EnvironmentTab profile={profile} quick={{ name, saved, answer, close }} />
    </dialog>
  );
}
