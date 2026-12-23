import type { ReactNode } from "react";

/** One chapter of the guide: heading, short introduction, figure. */
export function GuideChapter({
  id,
  title,
  lede,
  children,
}: {
  id: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-28 border-t border-foreground py-14 lg:py-20"
    >
      <h2
        id={`${id}-title`}
        className="max-w-3xl font-serif-display text-3xl font-black leading-tight tracking-tight text-balance lg:text-[2.75rem]"
      >
        {title}
      </h2>
      <p className="mt-4 max-w-2xl font-body text-lg leading-relaxed text-muted-foreground">
        {lede}
      </p>
      {children}
    </section>
  );
}
