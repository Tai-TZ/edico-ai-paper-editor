import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import {
  acceptInvite,
  CollabError,
  fetchInvite,
  type InviteDetails,
} from "@/lib/api/collaboration-api";
import { isAuthenticated } from "@/lib/auth-store";
import { collabCopy } from "@/lib/collab-i18n";
import { rememberPendingInvite } from "@/lib/pending-invite";

export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Invitation — Edico" }] }),
  component: InvitePage,
});

/** Opened from the invitation e-mail: shows who invited you to what, and joins the paper. */
function InvitePage() {
  const { token } = Route.useParams();
  const { locale } = useLocale();
  const t = collabCopy(locale);
  const navigate = useNavigate();
  const signedIn = isAuthenticated();
  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const message = (err: unknown) =>
    err instanceof CollabError ? t.errors[err.code] : toUserFacingMessage(err, locale);

  useEffect(() => {
    if (!signedIn) {
      rememberPendingInvite(token); // picked up on the projects page after sign-in
      return;
    }
    fetchInvite(token)
      .then(setDetails)
      .catch((err: unknown) =>
        setError(err instanceof CollabError ? collabCopy(locale).errors[err.code] : String(err)),
      );
  }, [token, signedIn, locale]);

  const accept = async () => {
    setJoining(true);
    setError(null);
    try {
      const { paper_id } = await acceptInvite(token);
      await navigate({ to: "/editor", search: { projectId: paper_id } });
    } catch (err: unknown) {
      setError(message(err));
      setJoining(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16">
      <p className="font-sans-ui text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
        Edico
      </p>
      <h1 className="mt-2 font-serif-display text-2xl font-bold tracking-tight text-foreground">
        {t.acceptTitle}
      </h1>

      {!signedIn ? (
        <div className="mt-4 space-y-4 text-sm">
          <p className="text-muted-foreground">{t.signInFirst}</p>
          <Link
            to="/signin"
            className="inline-flex items-center gap-2 border border-foreground bg-foreground px-4 py-2 text-xs uppercase tracking-[0.14em] text-background"
          >
            {t.signIn}
          </Link>
        </div>
      ) : error ? (
        <div className="mt-4 space-y-4 text-sm">
          <p className="text-destructive" role="alert">
            {error}
          </p>
          <Link to="/projects" className="text-xs text-muted-foreground underline">
            {t.backToProjects}
          </Link>
        </div>
      ) : !details ? (
        <Loader2 className="mt-6 h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
      ) : (
        <div className="mt-4 space-y-4 text-sm">
          <p className="text-foreground">
            {t.acceptBody(details.inviter || "Edico", details.paper_title, t.roles[details.role])}
          </p>
          <p className="text-xs text-muted-foreground">{t.roleHelp[details.role]}</p>
          {details.email_matches ? (
            <button
              type="button"
              onClick={() => void accept()}
              disabled={joining}
              className="inline-flex items-center gap-2 border border-foreground bg-foreground px-4 py-2 text-xs uppercase tracking-[0.14em] text-background disabled:opacity-60"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden />
              )}
              {joining ? t.accepting : t.acceptButton}
            </button>
          ) : (
            <p className="text-amber-800 dark:text-amber-300">{t.wrongAccount}</p>
          )}
        </div>
      )}
    </main>
  );
}
