import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

import {
  activeMentionQuery,
  completeMention,
  matchMembers,
  mentionedIds,
  type Member,
  type MentionQuery,
} from "@/lib/mentions";

/**
 * "@" completion for a comment textarea: typing "@" and part of a name lists the people on the
 * paper; Enter or Tab picks one. `mentions()` gives the ids still named in the text when posting.
 */
export function useMentionInput(
  members: Member[],
  value: string,
  setValue: (next: string) => void,
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const picked = useRef(new Map<string, string>());
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const options = query && members.length ? matchMembers(members, query.query) : [];

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const { value: next, selectionStart } = event.target;
    setValue(next);
    setQuery(activeMentionQuery(next, selectionStart));
    setActive(0);
  };

  const pick = (member: Member) => {
    const textarea = ref.current;
    if (!query || !textarea) return;
    const done = completeMention(value, query, textarea.selectionStart, member.name);
    picked.current.set(member.name, member.id);
    setValue(done.text);
    setQuery(null);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(done.caret, done.caret);
    });
  };

  /** Handles list navigation; returns true when the key was used (the caller skips its own). */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!options.length) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + options.length) % options.length);
      return true;
    }
    if ((event.key === "Enter" && !event.metaKey && !event.ctrlKey) || event.key === "Tab") {
      event.preventDefault();
      pick(options[Math.min(active, options.length - 1)]!);
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setQuery(null);
      return true;
    }
    return false;
  };

  return {
    ref,
    onChange,
    onKeyDown,
    options,
    active,
    pick,
    mentions: () => mentionedIds(value, picked.current),
    reset: () => picked.current.clear(),
  };
}
