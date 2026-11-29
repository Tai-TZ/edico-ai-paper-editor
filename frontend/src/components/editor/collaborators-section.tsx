import { Loader2, LogOut, Mail, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import {
  CollabError,
  changeCollaboratorRole,
  fetchCollaborators,
  inviteCollaborator,
  removeCollaborator,
  revokeInvite,
  type CollaboratorRole,
  type CollaboratorsResponse,
} from "@/lib/api/collaboration-api";
import { getSession } from "@/lib/auth-store";
import { collabCopy } from "@/lib/collab-i18n";

const ROLES: CollaboratorRole[] = ["editor", "commenter", "viewer"];
const SMALL_BTN =
  "inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50";

/** People on a paper: the owner manages invitations and roles; others see who is on it and can leave. */
export function CollaboratorsSection({
  paperId,
  onLeft,
}: {
  paperId: string;
  /** Called after you leave a paper someone else owns. */
  onLeft?: () => void;
}) {
  const { locale } = useLocale();
  const t = collabCopy(locale);
  const [data, setData] = useState<CollaboratorsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CollaboratorRole>("editor");
  const [busy, setBusy] = useState(false);
  const me = getSession()?.id;
  const isOwner = data?.your_role === "owner";

  const message = useCallback(
    (err: unknown) =>
      err instanceof CollabError ? t.errors[err.code] : toUserFacingMessage(err, locale),
    [locale, t],
  );

  const load = useCallback(() => {
    fetchCollaborators(paperId)
      .then(setData)
      .catch((err: unknown) => setError(message(err)));
  }, [paperId, message]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      if (done) setNotice(done);
      load();
    } catch (err: unknown) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const invite = () =>
    act(async () => {
      const address = email.trim();
      const result = await inviteCollaborator(paperId, address, role);
      setDevLink(result.dev_invite_url);
      setEmail("");
      setNotice(t.invited(address));
    });

  const leave = () => {
    if (!me || !window.confirm(t.confirmLeave)) return;
    void act(async () => {
      await removeCollaborator(paperId, me);
      onLeft?.();
    });
  };

  const date = (iso: string) => new Date(iso).toLocaleDateString(locale);
  const used = (data?.collaborators.length ?? 0) + (data?.invites.length ?? 0);

  return (
    <section aria-labelledby="collaborators-title" className="space-y-3">
      <div>
        <h3 id="collaborators-title" className="text-sm font-semibold text-foreground">
          {t.peopleTitle}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.peopleDescription}</p>
      </div>

      {!data && !error ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
      ) : null}

      {data ? (
        <ul className="divide-y divide-border/60 rounded border border-border/70 text-xs">
          <li className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="min-w-0 truncate text-foreground">
              {data.owner.name}
              {data.owner.user_id === me ? (
                <span className="text-muted-foreground"> ({t.you})</span>
              ) : null}
              {data.owner.email ? (
                <span className="ml-1 text-muted-foreground">· {data.owner.email}</span>
              ) : null}
            </span>
            <span className="shrink-0 text-muted-foreground">{t.owner}</span>
          </li>
          {data.collaborators.map((person) => (
            <li key={person.user_id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 truncate text-foreground">
                {person.name}
                {person.user_id === me ? (
                  <span className="text-muted-foreground"> ({t.you})</span>
                ) : null}
                {person.email ? (
                  <span className="ml-1 text-muted-foreground">· {person.email}</span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {isOwner ? (
                  <>
                    <label className="sr-only" htmlFor={`role-${person.user_id}`}>
                      {t.changeRole(person.name)}
                    </label>
                    <select
                      id={`role-${person.user_id}`}
                      value={person.role}
                      disabled={busy}
                      onChange={(e) =>
                        void act(() =>
                          changeCollaboratorRole(
                            paperId,
                            person.user_id,
                            e.target.value as CollaboratorRole,
                          ),
                        )
                      }
                      className="rounded border border-border/60 bg-background px-1.5 py-0.5 text-[11px]"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {t.roles[r]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      aria-label={t.remove(person.name)}
                      title={t.remove(person.name)}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(t.confirmRemove(person.name))) {
                          void act(() => removeCollaborator(paperId, person.user_id));
                        }
                      }}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </>
                ) : (
                  <span className="text-muted-foreground">{t.roles[person.role]}</span>
                )}
              </span>
            </li>
          ))}
          {data.invites.map((inv) => (
            <li key={inv.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="flex min-w-0 items-center gap-1.5 truncate text-muted-foreground">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {inv.email} · {t.roles[inv.role]} · {t.pending}, {t.expires(date(inv.expires_at))}
              </span>
              <button
                type="button"
                className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                aria-label={t.revoke}
                title={t.revoke}
                disabled={busy}
                onClick={() => void act(() => revokeInvite(paperId, inv.id))}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {isOwner && data ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (email.trim()) void invite();
          }}
        >
          <div className="flex flex-wrap gap-2">
            <label htmlFor="invite-email" className="sr-only">
              {t.emailLabel}
            </label>
            <input
              id="invite-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              autoComplete="off"
              className="min-w-0 flex-1 rounded border border-border/60 bg-background px-2 py-1.5 text-xs"
            />
            <label htmlFor="invite-role" className="sr-only">
              {t.roleLabel}
            </label>
            <select
              id="invite-role"
              value={role}
              onChange={(e) => setRole(e.target.value as CollaboratorRole)}
              className="rounded border border-border/60 bg-background px-1.5 py-1 text-xs"
              title={t.roleHelp[role]}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t.roles[r]}
                </option>
              ))}
            </select>
            <button type="submit" className={SMALL_BTN} disabled={busy || !email.trim()}>
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              ) : (
                <UserPlus className="h-3 w-3" aria-hidden />
              )}
              {busy ? t.inviting : t.invite}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t.roleHelp[role]} · {t.seats(used, data.limit)}
          </p>
        </form>
      ) : null}

      {data && !isOwner ? (
        <button type="button" className={SMALL_BTN} onClick={leave} disabled={busy}>
          <LogOut className="h-3 w-3" aria-hidden />
          {t.leave}
        </button>
      ) : null}

      {notice ? (
        <p className="text-xs text-foreground" role="status">
          {notice}
        </p>
      ) : null}
      {devLink ? (
        <p className="break-all text-[11px] text-muted-foreground">
          {t.devLink} <code className="font-mono">{devLink}</code>
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
