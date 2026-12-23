import type { ReactNode } from "react";

import { STEP_IDS, type StepId } from "@/lib/first-paper";

const INK = "var(--foreground)";
const ACCENT = "var(--editorial-accent)";
const RED = "var(--destructive)";

const LEFT = [0.96, 1, 0.92, 1, 0.98, 0.6];
const RIGHT = [1, 0.94, 1, 0.97, 1, 0.9, 1, 0.5];

/** Lines of "text" as grey bars; `widths` are shares of the column. */
function Lines({ x, y, width, widths }: { x: number; y: number; width: number; widths: number[] }) {
  return widths.map((share, index) => (
    <rect
      key={index}
      x={x}
      y={y + index * 11}
      width={width * share}
      height={4}
      fill={INK}
      opacity={0.28}
    />
  ));
}

function Layer({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <g
      style={{ opacity: show ? 1 : 0, transition: "opacity 320ms ease-out" }}
      className="motion-reduce:!transition-none"
    >
      {children}
    </g>
  );
}

/**
 * The sheet of paper that the eight steps fill in: a question mark on a blank page becomes a
 * title, gains references, a figure, a layout, text, checks and reviewers' marks, and ends as a
 * published paper. Decorative: every step is described in text next to it.
 */
export function JourneySheet({ step }: { step: StepId }) {
  const n = STEP_IDS.indexOf(step) + 1;
  return (
    <svg viewBox="0 0 360 440" className="h-auto w-full" aria-hidden focusable="false">
      {/* Published: copies behind the first one. */}
      <Layer show={n === 8}>
        <rect x={42} y={34} width={280} height={390} fill="var(--hero-demo-surface)" stroke={INK} />
        <rect x={31} y={25} width={280} height={390} fill="var(--hero-demo-surface)" stroke={INK} />
      </Layer>

      {/* References stick out of the page like bookmarks. */}
      <Layer show={n >= 2}>
        {[84, 122, 160].map((y, index) => (
          <g key={y}>
            <rect
              x={290}
              y={y}
              width={n === 8 ? 0 : 44}
              height={24}
              fill={index === 1 ? ACCENT : "var(--hero-demo-surface)"}
              stroke={index === 1 ? ACCENT : INK}
              style={{ transition: "width 320ms ease-out" }}
            />
            {n === 8 ? null : (
              <text
                x={319}
                y={y + 16}
                textAnchor="middle"
                fontSize={12}
                fontFamily="var(--font-serif-body)"
                fill={index === 1 ? "var(--background)" : INK}
              >
                {`[${index + 1}]`}
              </text>
            )}
          </g>
        ))}
      </Layer>

      <rect
        x={20}
        y={16}
        width={280}
        height={390}
        fill="var(--hero-demo-surface)"
        stroke={INK}
        strokeWidth={1.5}
      />

      <Layer show={n === 1}>
        <text
          x={160}
          y={268}
          textAnchor="middle"
          fontSize={210}
          fontWeight={900}
          fontFamily="var(--font-serif-display)"
          fill={ACCENT}
        >
          ?
        </text>
        <path d="M84 318 H236" stroke={INK} strokeWidth={1.5} strokeDasharray="4 5" />
      </Layer>

      {/* The question has become the title. */}
      <Layer show={n >= 2}>
        <rect x={62} y={40} width={196} height={9} fill={INK} />
        <rect x={92} y={56} width={136} height={9} fill={INK} />
        <rect x={122} y={74} width={76} height={4} fill={INK} opacity={0.45} />
      </Layer>

      <Layer show={n === 2 || n === 3}>
        {[176, 226, 276].map((y, index) => (
          <g key={y} opacity={n === 3 ? 0 : 1} style={{ transition: "opacity 320ms ease-out" }}>
            <text x={42} y={y + 5} fontSize={12} fontFamily="var(--font-serif-body)" fill={INK}>
              {`[${index + 1}]`}
            </text>
            <rect x={66} y={y - 4} width={170 - index * 22} height={4} fill={INK} opacity={0.5} />
            <rect x={66} y={y + 7} width={132 + index * 14} height={4} fill={INK} opacity={0.22} />
          </g>
        ))}
      </Layer>

      {/* The layout of the chosen venue: two columns. */}
      <Layer show={n === 4}>
        <g fill="none" stroke={ACCENT} strokeDasharray="5 4">
          <rect x={38} y={92} width={244} height={44} />
          <rect x={38} y={146} width={116} height={242} />
          <rect x={166} y={146} width={116} height={242} />
        </g>
      </Layer>

      {/* The main figure. */}
      <Layer show={n >= 3}>
        <g
          style={{
            transform: n === 3 ? "translate(-92px, 6px) scale(1.55)" : "none",
            transformOrigin: "166px 146px",
            transition: "transform 420ms ease-out",
          }}
          className="motion-reduce:!transition-none"
        >
          <path d="M176 152 V222 H276" fill="none" stroke={INK} strokeWidth={1.25} />
          {[24, 38, 33, 58].map((height, index) => (
            <rect
              key={index}
              x={184 + index * 23}
              y={221 - height}
              width={15}
              height={height}
              fill={index === 3 ? ACCENT : INK}
              opacity={index === 3 ? 1 : 0.32}
            />
          ))}
        </g>
      </Layer>

      <Layer show={n >= 5}>
        <Lines x={58} y={98} width={204} widths={[1, 0.97, 1, 0.7]} />
        <Lines x={38} y={150} width={116} widths={LEFT} />
        <rect x={38} y={226} width={62} height={6} fill={INK} opacity={0.75} />
        <Lines x={38} y={242} width={116} widths={[...RIGHT, 1, 0.94, 1, 0.8, 0.95]} />
        <Lines x={166} y={236} width={116} widths={[0.9, 0.6]} />
        <rect x={166} y={264} width={50} height={6} fill={INK} opacity={0.75} />
        <Lines x={166} y={280} width={116} widths={[...LEFT, 1, 0.9, 1, 0.7]} />
      </Layer>

      {/* Your own checks, in the margin. */}
      <Layer show={n === 6}>
        <g fill="none" stroke={ACCENT} strokeWidth={2.5} strokeLinecap="round">
          {[104, 160, 256, 318].map((y) => (
            <path key={y} d={`M24 ${y} l4 5 l7 -11`} />
          ))}
        </g>
      </Layer>

      {/* The reviewers' red pencil. */}
      <Layer show={n === 7}>
        <g fill="none" stroke={RED} strokeWidth={2} strokeLinecap="round">
          <ellipse cx={96} cy={266} rx={66} ry={15} transform="rotate(-3 96 266)" />
          <path d="M160 260 C 176 250, 170 330, 206 344" />
          <path d="M170 302 q5 -5 10 0 t10 0 t10 0 t10 0 t10 0 t10 0" />
          <path d="M38 154 H150" />
          <path d="M288 268 v44" />
        </g>
        <rect x={202} y={336} width={50} height={29} fill="var(--hero-demo-surface)" />
        <text
          x={210}
          y={358}
          fontSize={24}
          fontStyle="italic"
          fontWeight={700}
          fontFamily="var(--font-serif-display)"
          fill={RED}
        >
          ? !
        </text>
      </Layer>

      <Layer show={n === 8}>
        <rect x={20} y={16} width={280} height={14} fill={ACCENT} />
        <g transform="rotate(-9 228 352)">
          <rect
            x={168}
            y={332}
            width={120}
            height={38}
            fill="var(--hero-demo-surface)"
            stroke={ACCENT}
            strokeWidth={2.5}
          />
          <text
            x={228}
            y={358}
            textAnchor="middle"
            fontSize={21}
            fontWeight={900}
            letterSpacing={2}
            fontFamily="var(--font-serif-display)"
            fill={ACCENT}
          >
            DOI
          </text>
        </g>
      </Layer>
    </svg>
  );
}
