import { mapApiHttpErrorFromResponse, networkErrorMsg } from "@/lib/api/api-errors";
import { resolveApiBase } from "@/lib/api/base-url";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { UiLanguage } from "@/lib/locale-store";

/** The most the server reads. The main file comes first, and the title and abstract are at its top. */
const MAX_SOURCE_CHARS = 500_000;

async function post(path: string, body: unknown, locale: UiLanguage, signal?: AbortSignal) {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${resolveApiBase()}/cover-letter/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(networkErrorMsg(locale), { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  return res;
}

/** Title and abstract of the LaTeX as plain text; "" for what it does not have. */
export async function readPaperFacts(
  latex: string,
  locale: UiLanguage,
  signal?: AbortSignal,
): Promise<{ title: string; abstract: string }> {
  const body = { latex_content: latex.slice(0, MAX_SOURCE_CHARS) };
  return (await post("facts", body, locale, signal)).json();
}

/** The letter as a Word file. */
export async function letterAsWord(text: string, locale: UiLanguage): Promise<Blob> {
  return (await post("docx", { text }, locale)).blob();
}
