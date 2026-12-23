import type { VenueKind } from "@/lib/first-paper";

const INK = "var(--foreground)";
const ACCENT = "var(--editorial-accent)";

/** Review rounds between the author and the readers; `light` ones are dashed. */
const ROUNDS: Record<VenueKind, { rounds: number; light?: boolean; end: "talk" | "page" }> = {
  workshop: { rounds: 1, light: true, end: "talk" },
  conference: { rounds: 1, end: "talk" },
  journal: { rounds: 3, end: "page" },
  software: { rounds: 1, end: "page" },
  preprint: { rounds: 0, end: "page" },
};

function Page({ x, code }: { x: number; code?: boolean }) {
  return (
    <g fill="none" stroke={INK} strokeWidth={1.5}>
      <rect x={x} y={8} width={18} height={24} fill="var(--hero-demo-surface)" />
      {code ? (
        <path d={`M${x + 7} 15 l-4 5 l4 5 M${x + 11} 15 l4 5 l-4 5`} />
      ) : (
        <path d={`M${x + 4} 15 h10 M${x + 4} 20 h10 M${x + 4} 25 h6`} />
      )}
    </g>
  );
}

/** The way from your desk to the readers, as a small drawing. Described in the row's text. */
export function VenuePath({ kind }: { kind: VenueKind }) {
  const { rounds, light, end } = ROUNDS[kind];
  const first = 86 - (rounds - 1) * 12;
  return (
    <svg viewBox="0 0 172 40" className="h-10 w-[10.75rem]" aria-hidden focusable="false">
      <path d="M26 20 H138" stroke={INK} strokeWidth={1.5} />
      <path d="M133 15 l6 5 l-6 5" fill="none" stroke={INK} strokeWidth={1.5} />
      <Page x={4} code={kind === "software"} />
      {Array.from({ length: rounds }, (_, index) => (
        <circle
          key={index}
          cx={first + index * 24}
          cy={20}
          r={10}
          fill="var(--background)"
          stroke={ACCENT}
          strokeWidth={2.5}
          strokeDasharray={light ? "4 3.5" : undefined}
        />
      ))}
      {end === "page" ? (
        <Page x={148} />
      ) : (
        <g fill="none" stroke={INK} strokeWidth={1.5}>
          <circle cx={157} cy={12} r={4.5} fill="var(--hero-demo-surface)" />
          <path d="M148 27 q0 -8 9 -8 t9 8" />
          <path d="M146 28 H168 V34 H146 Z" fill="var(--hero-demo-surface)" />
        </g>
      )}
    </svg>
  );
}
