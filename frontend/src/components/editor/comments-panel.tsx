import { Check, CornerDownRight, LocateFixed, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import type { CommentThread, PaperComment } from "@/lib/api/comments-api";
import type { CollabCopy } from "@/lib/collab-i18n";
import type { CommentDraft, CommentRange } from "@/features/editor/state/useComments";
import { mentionSegments, type Member } from "@/lib/mentions";

import { useMentionInput } from "./use-mention-input";

type Props = {
  copy: CollabCopy;
  locale: string;
  threads: CommentThread[];
  canComment: boolean;
  live: boolean;
  error: boolean;
  activeFile: string;
  draft: CommentDraft | null;
  ranges: Map<string, CommentRange>;
  focusedId: string | null;
  onFocus: (id: string | null) => void;
  onJump: (thread: CommentThread, range: CommentRange) => void;
  onPost: (body: string, suggestion?: string, mentions?: string[]) => Promise<boolean>;
  /** People who can be mentioned with "@" (the paper's members, without the reader). */
  members: Member[];
  /** Every member's name, the reader included, for highlighting mentions. */
  memberNames: string[];
  /** The reader may edit the paper, so suggestions can be applied. */
  canApply: boolean;
  onApplySuggestion: (thread: CommentThread) => void;
  onCancelDraft: () => void;
  onReply: (threadId: string, body: string, mentions?: string[]) => Promise<boolean>;
  onEdit: (id: string, body: string) => Promise<boolean>;
  onResolve: (id: string, resolved: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
};

const inputClass =
  "w-full resize-y rounded border border-border/60 bg-background px-2 py-1.5 text-xs leading-relaxed";
const primaryButton =
  "rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50";
const quietButton =
  "rounded px-2 py-1 text-[11px] text-muted-foreground transition hover:bg-secondary hover:text-foreground";
const iconButton =
  "rounded p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground";

function when(iso: string | null, locale: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(locale === "vi" ? "vi-VN" : "en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
}

/** The "@" suggestions under a composer. */
function MentionList({
  options,
  active,
  onPick,
}: {
  options: Member[];
  active: number;
  onPick: (member: Member) => void;
}) {
  if (!options.length) return null;
  return (
    <ul
      role="listbox"
      className="absolute left-0 right-0 top-full z-20 mt-0.5 overflow-hidden rounded border border-border bg-popover py-0.5 text-xs shadow-md"
    >
      {options.map((member, index) => (
        <li
          key={member.id}
          role="option"
          aria-selected={index === active}
          className={`cursor-pointer px-2 py-1 ${index === active ? "bg-secondary text-foreground" : "text-muted-foreground"}`}
          // mousedown, not click: the textarea must keep focus.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(member);
          }}
        >
          @{member.name}
        </li>
      ))}
    </ul>
  );
}

function Composer({
  placeholder,
  submitLabel,
  busyLabel,
  cancelLabel,
  initial = "",
  autoFocus = false,
  members = [],
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  cancelLabel?: string;
  initial?: string;
  autoFocus?: boolean;
  /** People "@" can mention (none: mentions are off, as when editing). */
  members?: Member[];
  onSubmit: (body: string, mentions: string[]) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const mention = useMentionInput(members, body, setBody);
  const submit = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const ok = await onSubmit(body.trim(), mention.mentions());
    setBusy(false);
    if (ok) {
      setBody("");
      mention.reset();
    }
  };
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="relative">
        <textarea
          ref={mention.ref}
          className={inputClass}
          rows={2}
          value={body}
          maxLength={5000}
          placeholder={placeholder}
          aria-label={placeholder}
          // The composer opens on an explicit "Comment" click: put the cursor in it.
          autoFocus={autoFocus}
          onChange={mention.onChange}
          onKeyDown={(e) => {
            if (mention.onKeyDown(e)) return;
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
            if (e.key === "Escape" && onCancel) onCancel();
          }}
        />
        <MentionList options={mention.options} active={mention.active} onPick={mention.pick} />
      </div>
      <div className="flex justify-end gap-1.5">
        {onCancel ? (
          <button type="button" className={quietButton} onClick={onCancel}>
            {cancelLabel}
          </button>
        ) : null}
        <button type="submit" className={primaryButton} disabled={busy || !body.trim()}>
          {busy ? busyLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}

/** The new-thread composer: a comment, optionally with replacement text for the passage. */
function DraftComposer({
  copy,
  quote,
  members,
  onSubmit,
  onCancel,
}: {
  copy: CollabCopy;
  quote: string;
  members: Member[];
  onSubmit: (body: string, suggestion: string | undefined, mentions: string[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const c = copy.comments;
  const [body, setBody] = useState("");
  const mention = useMentionInput(members, body, setBody);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState(quote);
  const [busy, setBusy] = useState(false);
  const canSuggest = quote.length > 0 && quote.length <= 2000;
  const ready = suggesting ? suggestion !== quote : Boolean(body.trim());
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    const ok = await onSubmit(body.trim(), suggesting ? suggestion : undefined, mention.mentions());
    setBusy(false);
    if (ok) setBody("");
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
    if (e.key === "Escape") onCancel();
  };
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label
        className="flex items-start gap-2 text-[11px]"
        title={canSuggest ? c.suggestHint : c.tooLongToSuggest}
      >
        <input
          type="checkbox"
          className="mt-0.5"
          checked={suggesting}
          disabled={!canSuggest}
          onChange={(e) => setSuggesting(e.target.checked)}
        />
        <span>
          {c.suggestToggle}
          <span className="block text-muted-foreground">
            {canSuggest ? c.suggestHint : c.tooLongToSuggest}
          </span>
        </span>
      </label>
      {suggesting ? (
        <textarea
          className={`${inputClass} font-mono`}
          rows={3}
          value={suggestion}
          maxLength={20000}
          aria-label={c.suggestionLabel}
          placeholder={c.deletes}
          // Opening the suggestion puts the cursor in the text to change.
          autoFocus
          onChange={(e) => setSuggestion(e.target.value)}
          onKeyDown={keys}
        />
      ) : null}
      <div className="relative">
        <textarea
          ref={mention.ref}
          className={inputClass}
          rows={2}
          value={body}
          maxLength={5000}
          placeholder={c.placeholder}
          aria-label={c.placeholder}
          // The composer opens on an explicit "Comment" click: put the cursor in it.
          autoFocus={!suggesting}
          onChange={mention.onChange}
          onKeyDown={(e) => {
            if (!mention.onKeyDown(e)) keys(e);
          }}
        />
        <MentionList options={mention.options} active={mention.active} onPick={mention.pick} />
      </div>
      <div className="flex justify-end gap-1.5">
        <button type="button" className={quietButton} onClick={onCancel}>
          {c.cancel}
        </button>
        <button type="submit" className={primaryButton} disabled={busy || !ready}>
          {busy ? c.posting : c.post}
        </button>
      </div>
    </form>
  );
}

/** The replacement text a thread proposes, and Apply for people who can edit. */
function SuggestionBlock({
  thread,
  copy,
  canApply,
  gone,
  onApply,
}: {
  thread: CommentThread;
  copy: CollabCopy;
  canApply: boolean;
  gone: boolean;
  onApply: (thread: CommentThread) => void;
}) {
  const c = copy.comments;
  return (
    <div className="space-y-1 rounded border border-emerald-600/30 bg-emerald-500/5 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
          {c.suggested}
        </span>
        {canApply && !thread.resolved ? (
          <button
            type="button"
            className={primaryButton}
            disabled={gone}
            title={gone ? c.applyStale : c.applyTitle}
            onClick={() => onApply(thread)}
          >
            {c.apply}
          </button>
        ) : null}
      </div>
      <p className="line-clamp-6 whitespace-pre-wrap break-words font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
        {thread.suggestion ? thread.suggestion : <em>{c.deletes}</em>}
      </p>
    </div>
  );
}

function CommentBody({
  comment,
  copy,
  locale,
  memberNames,
  onEdit,
  onDelete,
}: {
  comment: PaperComment;
  copy: CollabCopy;
  locale: string;
  memberNames: string[];
  onEdit: (id: string, body: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const c = copy.comments;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-[11px]">
          <span className="font-medium text-foreground">
            {comment.author?.name ?? c.formerMember}
          </span>
          <span className="ml-1.5 text-muted-foreground">{when(comment.created_at, locale)}</span>
        </p>
        <span className="flex shrink-0 items-center">
          {comment.can_edit && !editing ? (
            <button
              type="button"
              className={iconButton}
              onClick={() => setEditing(true)}
              aria-label={c.edit}
              title={c.edit}
            >
              <Pencil className="h-3 w-3" aria-hidden />
            </button>
          ) : null}
          {comment.can_delete ? (
            <button
              type="button"
              className={iconButton}
              onClick={() => {
                if (window.confirm(c.confirmDelete)) void onDelete(comment.id);
              }}
              aria-label={c.delete}
              title={c.delete}
            >
              <Trash2 className="h-3 w-3" aria-hidden />
            </button>
          ) : null}
        </span>
      </div>
      {editing ? (
        <Composer
          placeholder={c.placeholder}
          submitLabel={c.save}
          busyLabel={c.posting}
          cancelLabel={c.cancel}
          initial={comment.body}
          autoFocus
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            const ok = await onEdit(comment.id, body);
            if (ok) setEditing(false);
            return ok;
          }}
        />
      ) : comment.body ? (
        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
          {mentionSegments(comment.body, memberNames).map((part, i) =>
            part.mention ? (
              <span key={i} className="rounded bg-primary/10 px-0.5 font-medium text-primary">
                {part.text}
              </span>
            ) : (
              part.text
            ),
          )}
        </p>
      ) : null}
    </div>
  );
}

export function CommentsPanel({
  copy,
  locale,
  threads,
  canComment,
  live,
  error,
  activeFile,
  draft,
  ranges,
  focusedId,
  onFocus,
  onJump,
  onPost,
  members,
  memberNames,
  canApply,
  onApplySuggestion,
  onCancelDraft,
  onReply,
  onEdit,
  onResolve,
  onDelete,
}: Props) {
  const c = copy.comments;
  const [showResolved, setShowResolved] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const open = threads.filter((t) => !t.resolved);
  const resolved = threads.filter((t) => t.resolved);
  const shown = showResolved ? [...open, ...resolved] : open;

  return (
    <section aria-labelledby="comments-title" className="space-y-3">
      <h2 id="comments-title" className="tools-section-title">
        {c.tab}
      </h2>
      {!live ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">{c.notLive}</p>
      ) : null}
      {!canComment ? <p className="text-[11px] text-muted-foreground">{c.readOnly}</p> : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {c.failed}
        </p>
      ) : null}

      {draft && canComment ? (
        <div className="space-y-2 rounded border border-primary/40 bg-card p-2.5">
          <p className="text-[11px] text-muted-foreground">
            {c.composerLabel} <span className="font-mono">{draft.file}</span>
          </p>
          <blockquote className="line-clamp-3 border-l-2 border-amber-500 pl-2 font-mono text-[11px] text-muted-foreground">
            {draft.quote}
          </blockquote>
          <DraftComposer
            key={`${draft.file}:${draft.start}:${draft.end}`}
            copy={copy}
            quote={draft.quote}
            members={members}
            onSubmit={onPost}
            onCancel={onCancelDraft}
          />
        </div>
      ) : null}

      {!threads.length && !draft ? (
        <p className="text-xs leading-relaxed text-muted-foreground">{c.empty}</p>
      ) : null}

      <ul className="space-y-2">
        {shown.map((thread) => {
          const range = ranges.get(thread.id);
          const inActiveFile = thread.file === activeFile;
          const gone =
            inActiveFile && range === null && Boolean(thread.anchor_start || thread.quote);
          const focused = focusedId === thread.id;
          return (
            <li
              key={thread.id}
              className={`space-y-2 rounded border bg-card p-2.5 ${
                focused ? "border-primary/60" : "border-border/70"
              } ${thread.resolved ? "opacity-70" : ""}`}
              onMouseEnter={() => onFocus(thread.id)}
              onMouseLeave={() => onFocus(null)}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => onJump(thread, range ?? null)}
                  title={c.jump}
                >
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <LocateFixed className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="truncate font-mono">{thread.file}</span>
                    {thread.resolved ? <span>· {c.resolved}</span> : null}
                  </span>
                  {thread.quote ? (
                    <span
                      className={`mt-1 line-clamp-2 border-l-2 pl-2 font-mono text-[11px] ${
                        gone
                          ? "border-border text-muted-foreground line-through"
                          : "border-amber-500 text-muted-foreground"
                      }`}
                    >
                      {thread.quote}
                    </span>
                  ) : null}
                  {gone ? (
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {c.passageGone}
                    </span>
                  ) : null}
                </button>
                {thread.can_resolve ? (
                  <button
                    type="button"
                    className={iconButton}
                    onClick={() => void onResolve(thread.id, !thread.resolved)}
                    aria-label={thread.resolved ? c.reopen : c.resolve}
                    title={thread.resolved ? c.reopen : c.resolve}
                  >
                    {thread.resolved ? (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-hidden />
                    )}
                  </button>
                ) : null}
              </div>
              {thread.suggestion !== null ? (
                <SuggestionBlock
                  thread={thread}
                  copy={copy}
                  canApply={canApply}
                  gone={gone}
                  onApply={onApplySuggestion}
                />
              ) : null}
              <CommentBody
                comment={thread}
                copy={copy}
                locale={locale}
                memberNames={memberNames}
                onEdit={onEdit}
                onDelete={onDelete}
              />
              {thread.replies.length ? (
                <ul className="space-y-2 border-l border-border/70 pl-2.5">
                  {thread.replies.map((reply) => (
                    <li key={reply.id}>
                      <CommentBody
                        comment={reply}
                        copy={copy}
                        locale={locale}
                        memberNames={memberNames}
                        onEdit={onEdit}
                        onDelete={onDelete}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              {canComment && !thread.resolved ? (
                replyingTo === thread.id ? (
                  <Composer
                    placeholder={c.replyPlaceholder}
                    submitLabel={c.reply}
                    busyLabel={c.posting}
                    cancelLabel={c.cancel}
                    autoFocus
                    members={members}
                    onCancel={() => setReplyingTo(null)}
                    onSubmit={async (body, mentions) => {
                      const ok = await onReply(thread.id, body, mentions);
                      if (ok) setReplyingTo(null);
                      return ok;
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className={`${quietButton} inline-flex items-center gap-1`}
                    onClick={() => setReplyingTo(thread.id)}
                  >
                    <CornerDownRight className="h-3 w-3" aria-hidden />
                    {c.reply}
                  </button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>

      {resolved.length ? (
        <button type="button" className={quietButton} onClick={() => setShowResolved((v) => !v)}>
          {showResolved ? c.hideResolved : c.showResolved(resolved.length)}
        </button>
      ) : null}
    </section>
  );
}
