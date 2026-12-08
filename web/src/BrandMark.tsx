// The Talaria wing, the same artwork as the Android app's launcher icon
// (hermes-talaria app/src/main/res/drawable/ic_launcher_foreground.xml, docs/images/icon.svg).
import React from "./react";
import { Icon } from "./Icon";
import { NoticeBell } from "./Notices";
import { t } from "./strings";

const WING =
  "M30,438 L35,388 L48,330 L95,284 L436,28 L352,174 L110,321 L45,405 L42,438 Z M45,410 L105,337 L140,314 L400,194 L310,292 L125,355 L48,416 Z M52,416 L120,367 L170,349 L337,315 L262,369 L130,387 L55,420 Z M50,424 L125,397 L160,393 L252,392 L188,423 L65,427 L42,436 L30,438 Z";

/** The launcher icon: the wing on its sand tile. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="tl-brand-mark" viewBox="0 0 108 108" width={size} height={size} aria-hidden="true">
      <rect width="108" height="108" rx="24" fill="#D9D2BE" />
      <g transform="translate(-1.62 -4.17) scale(0.1108) translate(270 280)">
        <path fill="#2B2A26" d={WING} />
        <path fill="#B5483A" d="M27,446 L43,446 L43,462 L27,462 Z" />
      </g>
    </svg>
  );
}

let brandHome: (() => void) | null = null;
/** What clicking the name does: the app sets it to "back to the chats". */
export function setBrandHome(action: (() => void) | null) {
  brandHome = action;
}

let sideCollapse: (() => void) | null = null;
let sideFolded = false;
/** What the fold button beside the name does. While the column is folded and only slid out for a
 *  moment (hover), the same button pins it open again. */
export function setSideCollapse(action: (() => void) | null, folded = false) {
  sideCollapse = action;
  sideFolded = folded;
}

/** The name in a list's header, with the mark. Clicking it goes back to the chats. Beside it, the
 *  notification bell and the button that folds the side column away (shown on wide screens only). */
export function Brand() {
  return (
    <>
      <button type="button" className="tl-brand" onClick={() => brandHome?.()} title={t.viewChats}>
        <BrandMark />
        Talaria
      </button>
      <NoticeBell />
      <button
        type="button"
        className="tl-head-icon tl-side-collapse"
        title={sideFolded ? t.expandSidebar : t.collapseSidebar}
        aria-label={sideFolded ? t.expandSidebar : t.collapseSidebar}
        onClick={() => sideCollapse?.()}
      >
        <Icon name="sidebar-simple" />
      </button>
    </>
  );
}
