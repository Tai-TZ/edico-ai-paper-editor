import { useLocale } from "@/components/locale-context";
import type { CollabPeer, CollabStatus } from "@/features/editor/state/useCollabSync";
import { collabCopy } from "@/lib/collab-i18n";

/** Live-editing badge and who else is on the paper (initials, colour, their open file on hover). */
export function CollabPresence({ status, peers }: { status: CollabStatus; peers: CollabPeer[] }) {
  const { locale } = useLocale();
  const t = collabCopy(locale);
  if (status === "off") return null;
  const tone =
    status === "live"
      ? "bg-emerald-500"
      : status === "denied"
        ? "bg-destructive"
        : "bg-amber-500 animate-pulse";
  return (
    <div className="flex shrink-0 items-center gap-2" aria-live="polite">
      <span
        className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
        title={t.liveHelp[status]}
      >
        <span className={`h-2 w-2 rounded-full ${tone}`} aria-hidden />
        {t.live[status]}
      </span>
      {peers.length ? (
        <ul className="flex -space-x-1.5" aria-label={t.peersLabel(peers.length)}>
          {peers.slice(0, 5).map((peer) => (
            <li
              key={peer.userId}
              className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-background text-[10px] font-semibold text-white"
              style={{ backgroundColor: peer.color }}
              title={peer.file ? t.peerIn(peer.name, peer.file) : peer.name}
            >
              {initials(peer.name)}
            </li>
          ))}
          {peers.length > 5 ? (
            <li className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] text-muted-foreground">
              +{peers.length - 5}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "")
  ).toUpperCase();
}
