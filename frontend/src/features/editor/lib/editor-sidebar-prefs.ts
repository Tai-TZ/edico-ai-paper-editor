const EDITOR_SIDEBAR_STORAGE_KEY = "edico-editor-sidebar-expanded";

/** Narrower than this, an open sidebar leaves too little room for the text and the PDF. */
const ROOM_FOR_SIDEBAR_PX = 1024;

export function readSidebarExpanded(): boolean {
  if (typeof window === "undefined") return true;
  if (window.innerWidth < ROOM_FOR_SIDEBAR_PX) return false;
  return window.localStorage.getItem(EDITOR_SIDEBAR_STORAGE_KEY) !== "collapsed";
}

export { EDITOR_SIDEBAR_STORAGE_KEY };
