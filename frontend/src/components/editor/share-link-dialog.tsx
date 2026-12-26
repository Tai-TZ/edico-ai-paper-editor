import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { editorCopy } from "@/lib/editor-i18n";
import type { PaperRole } from "@/lib/project-store";
import { CollaboratorsSection } from "./collaborators-section";
import {
  buildShareUrl,
  disablePaperShare,
  enablePaperShare,
  fetchPaperShareStatus,
  type PaperShareStatus,
} from "@/lib/api/share-api";

type ShareLinkDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paperId: string;
  onStatusChange?: (status: PaperShareStatus) => void;
  /** Your role on the paper: only the owner manages the public link and invitations. */
  role?: PaperRole;
  /** You left a paper someone else owns. */
  onLeft?: () => void;
};

export function ShareLinkDialog({
  open,
  onOpenChange,
  paperId,
  onStatusChange,
  role = "owner",
  onLeft,
}: ShareLinkDialogProps) {
  const isOwner = role === "owner";
  const { locale } = useLocale();
  const t = editorCopy(locale).share;
  const [status, setStatus] = useState<PaperShareStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const applyStatus = useCallback(
    (next: PaperShareStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange],
  );

  useEffect(() => {
    if (!open || !paperId || !isOwner) return;
    setLoading(true);
    setError(null);
    fetchPaperShareStatus(paperId)
      .then(applyStatus)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t.loadError);
      })
      .finally(() => setLoading(false));
  }, [open, paperId, applyStatus, t.loadError, isOwner]);

  const shareUrl = status?.token ? buildShareUrl(status.token) : "";

  const handleEnable = async () => {
    setWorking(true);
    setError(null);
    try {
      const next = await enablePaperShare(paperId);
      applyStatus(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.createError);
    } finally {
      setWorking(false);
    }
  };

  const handleDisable = async () => {
    setWorking(true);
    setError(null);
    try {
      await disablePaperShare(paperId);
      applyStatus({ enabled: false, token: null, created_at: null });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.disableError);
    } finally {
      setWorking(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t.copyError);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="share-dialog-content max-w-[34rem] gap-0 overflow-hidden border border-border p-0 shadow-lg">
        <div className="share-dialog-header border-b border-border px-6 py-5 pr-14">
          <DialogTitle className="text-xl font-semibold tracking-tight">{t.title}</DialogTitle>
          <DialogDescription className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
            {t.description}
          </DialogDescription>
        </div>

        <div className="share-dialog-body max-h-[70vh] space-y-6 overflow-y-auto px-6 py-5">
          {open ? <CollaboratorsSection paperId={paperId} onLeft={onLeft} /> : null}
          {!isOwner ? null : loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            </div>
          ) : (
            <div className="space-y-5">
              {error ? (
                <p className="rounded-none border border-[color:var(--destructive)]/35 bg-[color:var(--destructive)]/5 px-4 py-3 text-sm text-[color:var(--destructive)]">
                  {error}
                </p>
              ) : null}

              {status?.enabled && shareUrl ? (
                <>
                  <div>
                    <label htmlFor="share-link" className="mb-1.5 block text-sm font-medium">
                      {t.viewOnlyLink}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="share-link"
                        readOnly
                        value={shareUrl}
                        onFocus={(event) => event.currentTarget.select()}
                        className="h-11 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        {copied ? (
                          <Check className="h-4 w-4" aria-hidden />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden />
                        )}
                        {copied ? t.copied : t.copyLink}
                      </button>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {t.viewOnlyHint} {t.stableLinkHint}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
                    <p className="text-sm text-muted-foreground">{t.disableHint}</p>
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void handleDisable()}
                      className="min-h-11 shrink-0 text-sm text-muted-foreground underline underline-offset-4 transition hover:text-[color:var(--editorial-accent)] disabled:opacity-50"
                    >
                      {t.disableSharing}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    <li>{t.bulletPermanent}</li>
                    <li>{t.bulletLive}</li>
                  </ul>
                  <button
                    type="button"
                    disabled={working}
                    onClick={() => void handleEnable()}
                    className="inline-flex w-full items-center justify-center gap-2 border border-primary bg-primary px-4 py-3 font-sans-ui text-xs text-primary-foreground transition disabled:opacity-50 rounded-md hover:bg-primary/90"
                  >
                    {working ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Link2 className="h-4 w-4" aria-hidden />
                    )}
                    {t.createLink}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
