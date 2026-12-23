import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import {
  GOALS,
  ICORE_SHARES,
  MATERIALS,
  suggestVenue,
  VENUE_KINDS,
  type Goal,
  type Material,
} from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { ChoiceGroup } from "./choice-group";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";
import { VenueClocks } from "./venue-clocks";
import { VenuePath } from "./venue-path";

function VenueTable() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const columns = t.venueColumns;
  const facts = ["reviewed", "length", "goodFor"] as const;
  return (
    <>
      <table className="mt-10 block w-full font-body md:table">
        <thead className="sr-only md:not-sr-only md:table-header-group">
          <tr className="text-left font-sans-ui text-sm [&>th]:pb-2 [&>th]:font-semibold">
            <th scope="col">{columns.kind}</th>
            <th scope="col">{columns.path}</th>
            {facts.map((fact) => (
              <th key={fact} scope="col">
                {columns[fact]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block border-y border-foreground md:table-row-group">
          {VENUE_KINDS.map((kind) => {
            const venue = t.venues[kind];
            return (
              <tr
                key={kind}
                className="block border-t border-foreground/20 py-5 first:border-t-0 md:table-row md:py-0 md:[&>*]:py-5 md:[&>*]:pr-5 md:[&>*]:align-top"
              >
                <th scope="row" className="block text-left font-normal md:table-cell md:w-[27%]">
                  <span className="font-serif-display text-xl font-black">{venue.name}</span>
                  <span className="mt-1 block text-sm leading-snug text-muted-foreground">
                    {venue.what}
                  </span>
                </th>
                <td className="block py-3 md:table-cell">
                  <VenuePath kind={kind} />
                </td>
                {facts.map((fact) => (
                  <td key={fact} className="block text-[0.95rem] leading-snug md:table-cell">
                    <span className="mr-2 font-sans-ui text-sm font-semibold md:hidden">
                      {columns[fact]}
                    </span>
                    {venue[fact]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 font-sans-ui text-sm text-muted-foreground">{t.pathLegend}</p>
    </>
  );
}

function VenuePicker() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const [material, setMaterial] = useState<Material>("results");
  const [goal, setGoal] = useState<Goal>("meet");
  const { first, then } = suggestVenue(material, goal);

  return (
    <div className="mt-14 border-2 border-foreground bg-[var(--hero-demo-surface)] p-5 lg:p-8">
      <h3 className="font-serif-display text-2xl font-black tracking-tight">{t.picker.title}</h3>
      <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="space-y-6">
          <ChoiceGroup
            label={t.picker.material}
            options={MATERIALS.map((value) => ({ value, label: t.picker.materials[value] }))}
            value={material}
            onChange={setMaterial}
          />
          <ChoiceGroup
            label={t.picker.goal}
            options={GOALS.map((value) => ({ value, label: t.picker.goals[value] }))}
            value={goal}
            onChange={setGoal}
          />
        </div>
        <div aria-live="polite" className="border-l-4 border-[color:var(--editorial-accent)] pl-5">
          <p className="font-sans-ui text-sm font-semibold">{t.picker.first}</p>
          <p className="mt-1 font-serif-display text-4xl font-black tracking-tight">
            {t.venues[first].name}
          </p>
          <div className="mt-3">
            <VenuePath kind={first} />
          </div>
          <p className="mt-3 font-body leading-relaxed">{t.venues[first].why}</p>
          <p className="mt-4 font-body">
            <span className="mr-2 font-sans-ui text-sm font-semibold">{t.picker.then}</span>
            {t.venues[then].name}
          </p>
          <p className="mt-4 font-sans-ui text-xs text-muted-foreground">{t.picker.caveat}</p>
        </div>
      </div>
    </div>
  );
}

function RankPyramid() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale).ranks;
  const widest = Math.max(...ICORE_SHARES.map((r) => r.share));
  return (
    <div>
      <h3 className="font-serif-display text-2xl font-black tracking-tight">{t.title}</h3>
      <p className="mt-1 font-body text-muted-foreground">{t.lede}</p>
      <ol className="mt-6 space-y-0.5">
        {ICORE_SHARES.map(({ rank, share }, index) => (
          <li key={rank} className="grid grid-cols-[2.5rem_1fr] items-center gap-2">
            <span className="font-serif-display text-xl font-black">{rank}</span>
            <span className="relative flex h-11 items-center justify-center">
              <span
                aria-hidden
                className="absolute inset-y-0 bg-[color:var(--editorial-accent)]"
                style={{
                  width: `${(share / widest) * 100}%`,
                  opacity: [1, 0.62, 0.36, 0.2][index],
                }}
              />
              <span
                className={
                  index < 2
                    ? "absolute left-[calc(50%+16%)] pl-2 font-sans-ui text-sm"
                    : "relative font-sans-ui text-sm"
                }
              >
                {t.share(share.toFixed(1))}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 font-body text-sm leading-relaxed text-muted-foreground">{t.note}</p>
      <SourceLink ids={["icore"]} />
    </div>
  );
}

export function VenuesSection() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  return (
    <GuideChapter id="venues" title={t.venuesTitle} lede={t.venuesLede}>
      <VenueTable />
      <VenuePicker />
      <div className="mt-14 grid gap-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <VenueClocks />
        <RankPyramid />
      </div>
    </GuideChapter>
  );
}
