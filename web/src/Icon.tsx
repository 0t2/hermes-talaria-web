// Icons from Phosphor (MIT, @phosphor-icons/core), regular weight. Each SVG is bundled as text
// (build.mjs: loader ".svg": "text"), so only the icons named here are shipped, and the open-source
// licences page lists the package. They draw in currentColor at 1em: size them with font-size.
import React from "./react";
import search from "@phosphor-icons/core/assets/regular/magnifying-glass.svg";
import list from "@phosphor-icons/core/assets/regular/list.svg";
import pushPin from "@phosphor-icons/core/assets/regular/push-pin.svg";
import archive from "@phosphor-icons/core/assets/regular/archive.svg";
import trash from "@phosphor-icons/core/assets/regular/trash.svg";
import copy from "@phosphor-icons/core/assets/regular/copy.svg";
import envelope from "@phosphor-icons/core/assets/regular/envelope.svg";
import folderSimple from "@phosphor-icons/core/assets/regular/folder-simple.svg";
import gearSix from "@phosphor-icons/core/assets/regular/gear-six.svg";
import dotsThree from "@phosphor-icons/core/assets/regular/dots-three.svg";
import moon from "@phosphor-icons/core/assets/regular/moon.svg";
import sun from "@phosphor-icons/core/assets/regular/sun.svg";
import kanban from "@phosphor-icons/core/assets/regular/kanban.svg";
import hash from "@phosphor-icons/core/assets/regular/hash.svg";
import caretLeft from "@phosphor-icons/core/assets/regular/caret-left.svg";
import caretDown from "@phosphor-icons/core/assets/regular/caret-down.svg";
import caretRight from "@phosphor-icons/core/assets/regular/caret-right.svg";
import x from "@phosphor-icons/core/assets/regular/x.svg";
import arrowSquareOut from "@phosphor-icons/core/assets/regular/arrow-square-out.svg";
import image from "@phosphor-icons/core/assets/regular/image.svg";
import eye from "@phosphor-icons/core/assets/regular/eye.svg";
import fileText from "@phosphor-icons/core/assets/regular/file-text.svg";
import arrowsIn from "@phosphor-icons/core/assets/regular/arrows-in.svg";
import arrowsOut from "@phosphor-icons/core/assets/regular/arrows-out.svg";
import arrowLeft from "@phosphor-icons/core/assets/regular/arrow-left.svg";
import check from "@phosphor-icons/core/assets/regular/check.svg";
import paperclip from "@phosphor-icons/core/assets/regular/paperclip.svg";
import downloadSimple from "@phosphor-icons/core/assets/regular/download-simple.svg";
import folder from "@phosphor-icons/core/assets/regular/folder.svg";
import caretUpDown from "@phosphor-icons/core/assets/regular/caret-up-down.svg";
import folderPlus from "@phosphor-icons/core/assets/regular/folder-plus.svg";
import folderOpen from "@phosphor-icons/core/assets/regular/folder-open.svg";
import pencilSimple from "@phosphor-icons/core/assets/regular/pencil-simple.svg";
import sidebarSimple from "@phosphor-icons/core/assets/regular/sidebar-simple.svg";
import circleDashed from "@phosphor-icons/core/assets/regular/circle-dashed.svg";
import plus from "@phosphor-icons/core/assets/regular/plus.svg";
import chats from "@phosphor-icons/core/assets/regular/chats.svg";
import file from "@phosphor-icons/core/assets/regular/file.svg";
import files from "@phosphor-icons/core/assets/regular/files.svg";
import bell from "@phosphor-icons/core/assets/regular/bell.svg";
import clock from "@phosphor-icons/core/assets/regular/clock.svg";
import handPalm from "@phosphor-icons/core/assets/regular/hand-palm.svg";
import chatCircle from "@phosphor-icons/core/assets/regular/chat-circle.svg";
import usersThree from "@phosphor-icons/core/assets/regular/users-three.svg";
import checks from "@phosphor-icons/core/assets/regular/checks.svg";
import brain from "@phosphor-icons/core/assets/regular/brain.svg";
import lightning from "@phosphor-icons/core/assets/regular/lightning.svg";
import uploadSimple from "@phosphor-icons/core/assets/regular/upload-simple.svg";
import filePlus from "@phosphor-icons/core/assets/regular/file-plus.svg";
import robot from "@phosphor-icons/core/assets/regular/robot.svg";
import terminalWindow from "@phosphor-icons/core/assets/regular/terminal-window.svg";
import microphone from "@phosphor-icons/core/assets/regular/microphone.svg";
import arrowUp from "@phosphor-icons/core/assets/regular/arrow-up.svg";
import stop from "@phosphor-icons/core/assets/regular/stop.svg";
import play from "@phosphor-icons/core/assets/regular/play.svg";
import arrowRight from "@phosphor-icons/core/assets/regular/arrow-right.svg";
import arrowClockwise from "@phosphor-icons/core/assets/regular/arrow-clockwise.svg";

// Match the Android new-chat glyph at both toolbar and row sizes.
const chatPlus = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5H19A2.5 2.5 0 0 1 21.5 6V15A2.5 2.5 0 0 1 19 17.5H9L3 21.5V17A2.5 2.5 0 0 1 2.5 15V6A2.5 2.5 0 0 1 5 3.5ZM12 7V14M8.5 10.5H15.5"/></svg>';

const ICONS = {
  "chat-plus": chatPlus,
  "search": search,
  "list": list,
  "push-pin": pushPin,
  "archive": archive,
  "trash": trash,
  "copy": copy,
  "envelope": envelope,
  "folder-simple": folderSimple,
  "gear-six": gearSix,
  "dots-three": dotsThree,
  "moon": moon,
  "sun": sun,
  "kanban": kanban,
  "hash": hash,
  "caret-left": caretLeft,
  "caret-down": caretDown,
  "caret-right": caretRight,
  "x": x,
  "arrow-square-out": arrowSquareOut,
  "image": image,
  "eye": eye,
  "file-text": fileText,
  "arrows-in": arrowsIn,
  "arrows-out": arrowsOut,
  "arrow-left": arrowLeft,
  "check": check,
  "paperclip": paperclip,
  "download-simple": downloadSimple,
  "folder": folder,
  "caret-up-down": caretUpDown,
  "folder-plus": folderPlus,
  "folder-open": folderOpen,
  "pencil-simple": pencilSimple,
  "sidebar-simple": sidebarSimple,
  "circle-dashed": circleDashed,
  "plus": plus,
  "chats": chats,
  "file": file,
  "files": files,
  "bell": bell,
  "clock": clock,
  "hand-palm": handPalm,
  "chat-circle": chatCircle,
  "users-three": usersThree,
  "checks": checks,
  "brain": brain,
  "lightning": lightning,
  "upload-simple": uploadSimple,
  "file-plus": filePlus,
  "robot": robot,
  "terminal-window": terminalWindow,
  "microphone": microphone,
  "arrow-up": arrowUp,
  "stop": stop,
  "play": play,
  "arrow-right": arrowRight,
  "arrow-clockwise": arrowClockwise,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className, label }: { name: IconName; className?: string; label?: string }) {
  return (
    <span
      className={`tl-icon ${className ?? ""}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // Safe: the markup is one of the bundled Phosphor files above, never text from elsewhere.
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
