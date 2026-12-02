/**
 * "@" mentions in comment composers: finding the name being typed, completing it, knowing who is
 * still mentioned when the comment is posted, and highlighting names in posted comments.
 */

export type Member = { id: string; name: string };

export type MentionQuery = { start: number; query: string };

const MAX_QUERY = 40;

/** The "@name" being typed just before the caret (start = index of "@"), or null. */
export function activeMentionQuery(text: string, caret: number): MentionQuery | null {
  const from = Math.max(0, caret - MAX_QUERY - 1);
  const at = text.lastIndexOf("@", caret - 1);
  if (at < from) return null;
  if (at > 0 && !/\s/.test(text[at - 1]!)) return null; // an e-mail address, not a mention
  const query = text.slice(at + 1, caret);
  if (query.includes("\n") || query.includes("@")) return null;
  return { start: at, query };
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/** Members whose name starts with, then contains, the query (accents ignored), at most `limit`. */
export function matchMembers(members: Member[], query: string, limit = 6): Member[] {
  const q = fold(query.trim());
  if (!q) return members.slice(0, limit);
  const starts = members.filter((m) =>
    fold(m.name)
      .split(/\s+/)
      .some((word) => word.startsWith(q)),
  );
  const contains = members.filter((m) => !starts.includes(m) && fold(m.name).includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/** Replace the typed "@query" with "@Name " and say where the caret goes. */
export function completeMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  name: string,
): { text: string; caret: number } {
  const insert = `@${name} `;
  const next = text.slice(0, mention.start) + insert + text.slice(caret);
  return { text: next, caret: mention.start + insert.length };
}

/** Ids of picked members whose "@Name" is still in the text when it is posted. */
export function mentionedIds(text: string, picked: Map<string, string>): string[] {
  const ids = new Set<string>();
  for (const [name, id] of picked) {
    if (text.includes(`@${name}`)) ids.add(id);
  }
  return [...ids];
}

export type Segment = { text: string; mention: boolean };

/** `text` cut into plain runs and "@Name" runs for names of people on the paper (longest first). */
export function mentionSegments(text: string, names: string[]): Segment[] {
  const sorted = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: Segment[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const startsWord = text[i] === "@" && (i === 0 || /\s/.test(text[i - 1]!));
    const name = startsWord ? sorted.find((n) => text.startsWith(n, i + 1)) : undefined;
    if (name) {
      if (plain) out.push({ text: plain, mention: false });
      plain = "";
      out.push({ text: `@${name}`, mention: true });
      i += name.length + 1;
    } else {
      plain += text[i];
      i += 1;
    }
  }
  if (plain) out.push({ text: plain, mention: false });
  return out;
}
