import { resolveApiBase } from "./base-url";
import { mapApiHttpErrorFromResponse } from "./api-errors";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { UiLanguage } from "@/lib/locale-store";

const API_BASE = resolveApiBase();

export type ReferenceStyle = "ieee" | "apa" | "vancouver";

export const REFERENCE_STYLES: readonly ReferenceStyle[] = ["ieee", "apa", "vancouver"];

export type FormattedReference = {
  key: string;
  entry_type: string;
  label: string;
  text: string;
  latex: string;
  parts: { text: string; italic: boolean }[];
  warnings: string[];
  cited: boolean;
};

export type CitationFormatResponse = {
  style: ReferenceStyle;
  bibtex_style: string;
  references: FormattedReference[];
  thebibliography: string;
  missing_keys: string[];
};

export type FormatReferencesOptions = {
  style: ReferenceStyle;
  /** Every .tex of the project concatenated (main file first): sets the order of first citation. */
  latexContent: string;
  bibContent: string;
  includeUncited?: boolean;
  locale?: UiLanguage;
  signal?: AbortSignal;
};

/** Deterministic IEEE / APA / Vancouver formatting of the project's bibliography (no LLM). */
export async function formatReferences({
  style,
  latexContent,
  bibContent,
  includeUncited = false,
  locale,
  signal,
}: FormatReferencesOptions): Promise<CitationFormatResponse> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/citations/format`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        style,
        latex_content: latexContent,
        bib_content: bibContent,
        include_uncited: includeUncited,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  return (await res.json()) as CitationFormatResponse;
}

/** The researcher profile's citation style, when it is one this formatter supports. */
export function referenceStyleFromProfile(value: unknown): ReferenceStyle {
  return REFERENCE_STYLES.includes(value as ReferenceStyle) ? (value as ReferenceStyle) : "ieee";
}

/** Plain-text reference list, one entry per line, with its label ("[1]", "1.") when the style numbers them. */
export function referencesAsText(references: FormattedReference[]): string {
  return references.map((ref) => (ref.label ? `${ref.label} ${ref.text}` : ref.text)).join("\n");
}
