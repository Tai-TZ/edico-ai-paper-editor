import { useHydrated } from "@tanstack/react-router";

import { editorEntryPath } from "@/lib/require-auth";

/**
 * `editorEntryPath` for a link on a page the server renders. The server does not know the session,
 * so until hydration the link goes to `/projects`, which sends guests on to sign-in.
 */
export function useEditorEntryPath() {
  return useHydrated() ? editorEntryPath() : "/projects";
}
