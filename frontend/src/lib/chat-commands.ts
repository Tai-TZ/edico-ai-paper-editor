import type { UiLanguage } from "@/lib/researcher-profile";
import { getChatSlashCommands, getSlashDefaultMessage } from "@/lib/chat-commands-i18n";

export type ChatSlashTask =
  "style" | "structure" | "logic" | "citation" | "chat" | "edit" | "template" | "ask" | "research";

export type SlashCommandDef = {
  /** Shown in menu and used for filter prefix (may include spaces, e.g. "logic full"). */
  command: string;
  task: ChatSlashTask;
  description: string;
  /** Extra line: engine, thời gian, gợi ý UI. */
  detail?: string;
  /** Text inserted into the composer (defaults to `/${command} `). */
  insertText?: string;
};

const COMMAND_TO_TASK: Record<string, ChatSlashTask> = {
  logic: "logic",
  structure: "structure",
  citation: "citation",
  citations: "citation",
  edit: "edit",
  chat: "chat",
  ask: "ask",
  research: "research",
};

/** Prefix after `/` while picking a command, or null when menu should hide. */
export function getSlashCommandQuery(input: string): string | null {
  if (!input.startsWith("/")) return null;

  const spaceIdx = input.indexOf(" ");
  if (spaceIdx !== -1) {
    const cmd = input.slice(1, spaceIdx).toLowerCase();
    if (COMMAND_TO_TASK[cmd]) return null;
    return null;
  }

  return input.slice(1);
}

export function filterSlashCommands(query: string, locale: UiLanguage = "vi"): SlashCommandDef[] {
  const commands = getChatSlashCommands(locale);
  const q = query.toLowerCase().trim();
  if (!q) return commands;
  return commands.filter((c) => {
    const cmd = c.command.toLowerCase();
    return cmd.startsWith(q) || cmd.includes(q);
  });
}

export function slashCommandInsert(cmd: SlashCommandDef): string {
  return cmd.insertText ?? `/${cmd.command} `;
}

const CASUAL_GREETING_RE =
  /^(?:h+u+l+o+|hello(?:\s+(?:there|everyone|bao))?|hi(?:\s+(?:there|everyone|bao))?|hey|chào(?:\s+(?:bạn|ban|nhé|nhe|anh|chị|chi|em|mọi\s+người|moi\s+nguoi))?|chao|xin\s*chào|yo|hú|hu|hì|helo|good\s*(?:morning|afternoon|evening)|thanks?|thank\s*you|cảm\s*ơn|cam\s*on|ok(?:ay)?|oke|ừ|uh|ah|test|thử|thu)\s*[!?.…]*$/i;

const CASUAL_ACKNOWLEDGMENT_RE =
  /^(?:rất\s+tốt|rat\s+tot|good(?:\s+(?:job|work))?|nice|great|perfect|tuyệt|tuyet|ổn|on|được|duoc)\s*[!?.…]*$/i;

const CASUAL_CONVERSATIONAL_RE =
  /^(?:bạn\s+là\s+ai|who\s+are\s+you|what\s+can\s+you\s+do|giúp\s+tôi\s+gì|help\s+me|what\s+can\s+you\s+help(?:\s+me)?\s+with|bạn\s+biết\s+gì)\s*\?*$/i;

/** Greetings / small talk — must not trigger quick-edit or edit follow-up heuristics. */
export function isCasualChatMessage(message: string): boolean {
  const q = message.trim();
  if (!q) return true;
  if (CASUAL_GREETING_RE.test(q)) return true;
  if (CASUAL_ACKNOWLEDGMENT_RE.test(q)) return true;
  return CASUAL_CONVERSATIONAL_RE.test(q);
}

const MANUSCRIPT_SECTION_RE =
  /abstract|tóm\s*tắt|introduction|giới\s*thiệu|method|phương\s*pháp|result|kết\s*quả|discussion|thảo\s*luận|conclusion|kết\s*luận|section|phần|đoạn/i;

const SHORTEN_RE =
  /rút\s*gọn|shorten|condense|trim\s+down|cut\s+down|cắt\s*bớt|làm\s*ngắn|giảm\s*độ\s*dài|make\s+(?:it\s+)?shorter/i;

const EXPAND_RE = /mở\s*rộng|expand|lengthen|làm\s*dài|extend|make\s+(?:it\s+)?longer/i;

const EDIT_VERB_RE =
  /\bsửa\b|\bchỉnh\b|\bedit\b|\bfix\b|\bupdate\b|\bchange\b|viết\s+lại|rewrite|rephrase|đổi|thay/i;

const HELP_ME_EDIT_RE =
  /giúp\s+tôi\s+(?:rút|sửa|chỉnh|viết|đổi|thay|bổ|thêm|xóa|bỏ|làm)|help\s+me\s+(?:shorten|edit|fix|rewrite|update|change|trim|condense|expand)/i;

/** "Why did you change the introduction?" wants a reason, not another change. */
const ASKS_WHY_RE =
  /^(?:why(?!\s+(?:not|don'?t)\b)|explain|giải\s+thích|(?:tại|vì)\s+sao(?!\s+không(?:\s|$)))(?=\s|$)/i;

/** Infer edit task from natural-language manuscript requests (no slash command). */
export function inferManuscriptEditTask(message: string): ChatSlashTask | null {
  const q = message.trim();
  if (!q || ASKS_WHY_RE.test(q)) return null;
  if (SHORTEN_RE.test(q) || EXPAND_RE.test(q)) return "edit";
  if (HELP_ME_EDIT_RE.test(q)) return "edit";
  if (MANUSCRIPT_SECTION_RE.test(q) && EDIT_VERB_RE.test(q)) return "edit";
  return null;
}

export function parseChatSlashCommand(
  raw: string,
  locale: UiLanguage = "vi",
): {
  task: ChatSlashTask | null;
  message: string;
  command: string | null;
  logicAuditScope?: "selected" | "full";
} {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) {
    return { task: null, message: trimmed, command: null };
  }

  const body = trimmed.slice(1);
  const bodyLower = body.toLowerCase();
  const commands = [...getChatSlashCommands(locale)].sort(
    (a, b) => b.command.length - a.command.length,
  );

  let cmdPart = "";
  let text = "";
  for (const def of commands) {
    const cmd = def.command.toLowerCase();
    if (bodyLower === cmd) {
      cmdPart = cmd;
      text = "";
      break;
    }
    if (bodyLower.startsWith(`${cmd} `)) {
      cmdPart = cmd;
      text = body.slice(def.command.length).trim();
      break;
    }
  }

  if (!cmdPart) {
    const spaceIdx = body.indexOf(" ");
    cmdPart = (spaceIdx === -1 ? body : body.slice(0, spaceIdx)).toLowerCase();
    text = spaceIdx === -1 ? "" : body.slice(spaceIdx + 1).trim();
  }

  const logicAuditScope =
    cmdPart === "logic full"
      ? ("full" as const)
      : cmdPart.startsWith("logic")
        ? ("selected" as const)
        : undefined;

  const baseCmd = cmdPart.split(" ")[0];
  const task = COMMAND_TO_TASK[baseCmd] ?? COMMAND_TO_TASK[cmdPart] ?? null;

  if (!task) {
    return { task: null, message: trimmed, command: null };
  }

  return {
    task,
    message: text || getSlashDefaultMessage(locale, task) || "",
    command: cmdPart,
    ...(logicAuditScope ? { logicAuditScope } : {}),
  };
}
