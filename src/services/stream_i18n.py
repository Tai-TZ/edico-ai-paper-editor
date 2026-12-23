"""Locale-aware labels for chat stream SSE state events."""

from __future__ import annotations

from typing import Literal

UiLocale = Literal["vi", "en"]


def resolve_locale(value: str | None) -> UiLocale:
    if (value or "").strip().lower() == "en":
        return "en"
    return "vi"


_TASK_LABELS: dict[UiLocale, dict[str, str]] = {
    "vi": {
        "style": "Biên tập văn phong",
        "edit": "Chỉnh sửa LaTeX",
        "structure": "Phân tích cấu trúc",
        "logic": "Kiểm tra logic",
        "citation": "Kiểm tra trích dẫn",
        "template": "Dựng khung IMRAD",
        "chat": "Trả lời câu hỏi",
        "ask": "Hỏi tài liệu",
        "research": "Nghiên cứu sâu",
    },
    "en": {
        "style": "Style edit",
        "edit": "LaTeX edit",
        "structure": "Structure analysis",
        "logic": "Logic check",
        "citation": "Citation check",
        "template": "IMRAD template",
        "chat": "Chat reply",
        "ask": "Literature question",
        "research": "Deep research",
    },
}

_STATE: dict[UiLocale, dict[str, str]] = {
    "vi": {
        "intent_analyze": "Phân tích yêu cầu",
        "intent_detail_active": "Đang xác định tác vụ…",
        "intent_done": "Đã xác định ý định",
        "parse_done": "Đọc bản thảo",
        "scope_edit": "Xác định phạm vi chỉnh sửa",
        "scope_style": "Xác định phạm vi biên tập",
        "plan_edit": "Lập kế hoạch chỉnh sửa",
        "plan_style": "Chuẩn bị biên tập",
        "llm_edit_active": "Đang chỉnh sửa LaTeX",
        "llm_edit_done": "Hoàn tất chỉnh sửa",
        "llm_style_active": "Đang biên tập văn phong",
        "llm_style_done": "Hoàn tất biên tập",
        "llm_chat_active": "Đang trả lời",
        "llm_chat_done": "Hoàn tất trả lời",
        "llm_boot": "Khởi động LLM…",
        "llm_processing": "LLM đang xử lý",
        "integrity_done": "Kiểm tra integrity guard",
        "structure_scan": "Quét cấu trúc IMRAD",
        "structure_active": "Đang phân tích cấu trúc IMRAD",
        "structure_done": "Hoàn tất phân tích cấu trúc",
        "scope_suffix": "phạm vi",
        "no_sections": "Không có section",
        "integrity_blocking": "vấn đề cần xem lại",
        "integrity_ok": "Không phát hiện thay đổi số liệu",
        "parts_word": "phần",
        "citations_word": "trích dẫn",
        "chars_word": "ký tự",
        "selected_span": "Đoạn đã chọn",
        "full_main": "Toàn bộ main.tex",
        "section_prefix": "Phần",
        "request_guard_blocked": "Yêu cầu không được hỗ trợ",
        "processing": "Đang xử lý",
        "suggestions_word": "gợi ý",
        "logic_waiting": "Đang chờ model LLM",
        "logic_done": "Hoàn tất logic audit",
        "logic_issues": "vấn đề (comment-only)",
        "logic_busy": (
            "Một logic audit khác đang chạy trên dự án này (panel hoặc chấm điểm). Hủy hoặc đợi xong rồi thử lại."
        ),
        "citation_scan": "Quét trích dẫn",
        "citation_active": "Đang kiểm tra trích dẫn",
        "citation_lookup": "Tra cứu metadata",
        "citation_done": "Hoàn tất kiểm tra trích dẫn",
        "citation_verified": "xác minh",
        "finalize": "Hoàn tất",
        "edit_applied": "Đã cập nhật main.tex. Xem diff rồi chọn Accept hoặc Reject.",
        "style_applied": "Đã biên tập xong. Xem diff rồi chọn Accept hoặc Reject.",
        "no_change": "Không có thay đổi.",
        "activity_edit": "Sửa trực tiếp main.tex",
        "activity_style": "Biên tập main.tex",
        "activity_style_selection": "Biên tập đoạn đã chọn",
        "whole_manuscript": "toàn bản thảo",
        "words_word": "từ",
        "ask_plan": "Chọn từ khóa tìm kiếm",
        "ask_search": "Tìm bài báo",
        "ask_papers": "bài dùng được",
        "ask_answer": "Đọc tóm tắt và trả lời",
        "ask_no_sources": (
            "Không tìm thấy bài báo nào phù hợp nên tôi không trả lời theo trí nhớ. "
            "Hãy thử hỏi rộng hơn, hoặc bỏ bộ lọc năm."
        ),
        "ask_no_sources_library": (
            "Không có tài liệu nào trong .bib của dự án nói về câu hỏi này. Hãy thử tìm trong tất cả bài báo."
        ),
        "ask_empty_library": (
            "File .bib của dự án chưa có tài liệu nào kèm DOI hoặc mã arXiv, nên tôi không có gì để đọc. "
            "Hãy thêm DOI, hoặc tìm trong tất cả bài báo."
        ),
        "ask_too_many": "Bạn đã hỏi tài liệu 20 lần trong 10 phút. Hãy đợi vài phút rồi hỏi tiếp.",
        "ask_search_busy": "OpenAlex đã hết lượt tìm miễn phí hôm nay. Hãy thử lại sau.",
        "ask_search_down": "Chưa kết nối được OpenAlex để tìm bài báo. Hãy thử lại sau ít phút.",
        "research_plan": "Chia chủ đề thành câu hỏi con",
        "research_write": "Đọc tóm tắt và viết báo cáo",
        "research_too_many": "Bạn đã chạy Nghiên cứu sâu 5 lần trong một giờ. Hãy đợi rồi chạy tiếp, hoặc dùng /ask.",
        "research_out_of_time": (
            "Nghiên cứu sâu đã dừng ở giới hạn 3 phút trước khi viết được gì. Hãy thử chủ đề hẹp hơn, hoặc đổi model."
        ),
        "research_cut_short": "Báo cáo dừng ở đây vì đã hết giới hạn 3 phút.",
    },
    "en": {
        "intent_analyze": "Analyzing request",
        "intent_detail_active": "Detecting task…",
        "intent_done": "Intent classified",
        "parse_done": "Reading manuscript",
        "scope_edit": "Resolving edit scope",
        "scope_style": "Resolving style scope",
        "plan_edit": "Planning edit",
        "plan_style": "Preparing style edit",
        "llm_edit_active": "Editing LaTeX",
        "llm_edit_done": "Edit complete",
        "llm_style_active": "Polishing style",
        "llm_style_done": "Style edit complete",
        "llm_chat_active": "Answering",
        "llm_chat_done": "Reply complete",
        "llm_boot": "Starting LLM…",
        "llm_processing": "LLM processing",
        "integrity_done": "Integrity guard check",
        "structure_scan": "Scanning IMRAD structure",
        "structure_active": "Analyzing IMRAD structure",
        "structure_done": "Structure analysis complete",
        "scope_suffix": "scope",
        "no_sections": "No sections",
        "integrity_blocking": "issues to review",
        "integrity_ok": "No numeric drift detected",
        "parts_word": "sections",
        "citations_word": "citations",
        "chars_word": "characters",
        "selected_span": "Selected span",
        "full_main": "Entire main.tex",
        "section_prefix": "Section",
        "request_guard_blocked": "Request not supported",
        "processing": "Processing",
        "suggestions_word": "suggestions",
        "logic_waiting": "Waiting for the LLM",
        "logic_done": "Logic audit complete",
        "logic_issues": "issues (comment-only)",
        "logic_busy": (
            "Another logic audit is running on this project (panel or scoring). Cancel it or wait, then try again."
        ),
        "citation_scan": "Scanning citations",
        "citation_active": "Checking citations",
        "citation_lookup": "Looking up metadata",
        "citation_done": "Citation check complete",
        "citation_verified": "verified",
        "finalize": "Done",
        "edit_applied": "Updated. Review the diff, then Accept or Reject it.",
        "style_applied": "Style edit ready. Review the diff, then Accept or Reject it.",
        "no_change": "No changes.",
        "activity_edit": "Editing main.tex",
        "activity_style": "Style edit of main.tex",
        "activity_style_selection": "Style edit of the selection",
        "whole_manuscript": "whole manuscript",
        "words_word": "words",
        "ask_plan": "Choosing search terms",
        "ask_search": "Finding papers",
        "ask_papers": "usable papers",
        "ask_answer": "Reading abstracts and answering",
        "ask_no_sources": (
            "No paper matched, so I will not answer from memory. Try a broader question, or remove the year filter."
        ),
        "ask_no_sources_library": (
            "No reference in the project's .bib covers this question. Try searching all papers instead."
        ),
        "ask_empty_library": (
            "No entry in the project's .bib has a DOI or arXiv ID, so there is nothing for me to read. "
            "Add DOIs, or search all papers."
        ),
        "ask_too_many": "You have asked 20 literature questions in 10 minutes. Wait a few minutes, then ask again.",
        "ask_search_busy": "The free OpenAlex search limit for today is used up. Try again later.",
        "ask_search_down": "OpenAlex could not be reached to find papers. Try again in a few minutes.",
        "research_plan": "Splitting the topic into questions",
        "research_write": "Reading abstracts and writing the report",
        "research_too_many": "You have run deep research 5 times in an hour. Wait before the next run, or use /ask.",
        "research_out_of_time": (
            "Deep research stopped at its 3 minute limit before anything was written. "
            "Try a narrower topic, or another model."
        ),
        "research_cut_short": "The report ends here because it reached the 3 minute limit.",
    },
}

_METADATA_LABELS: dict[UiLocale, dict[str, str]] = {
    "vi": {
        "title": "Tiêu đề · \\title{...}",
        "author": "Tác giả · \\author{...}",
        "abstract": "Abstract · \\begin{abstract}",
    },
    "en": {
        "title": "Title · \\title{...}",
        "author": "Author · \\author{...}",
        "abstract": "Abstract · \\begin{abstract}",
    },
}


def task_label(locale: UiLocale, task: str) -> str:
    return _TASK_LABELS[locale].get(task, task)


def state_label(locale: UiLocale, key: str) -> str:
    return _STATE[locale].get(key, key)


def metadata_label(locale: UiLocale, section_key: str) -> str | None:
    return _METADATA_LABELS[locale].get(section_key.lower())


# The edit planner writes its scope labels in Vietnamese; plans keep them, the screen may not.
_SCOPE_LABELS_EN = {
    _METADATA_LABELS["vi"]["title"]: _METADATA_LABELS["en"]["title"],
    _METADATA_LABELS["vi"]["author"]: _METADATA_LABELS["en"]["author"],
    _STATE["vi"]["selected_span"]: _STATE["en"]["selected_span"],
    _STATE["vi"]["full_main"]: _STATE["en"]["full_main"],
    "Phạm vi chỉnh sửa": "Edit scope",
}


def localize_scope_label(locale: UiLocale, label: str) -> str:
    if locale == "vi":
        return label
    section_prefix = f"{_STATE['vi']['section_prefix']} "
    if label.startswith(section_prefix):
        return f"{_STATE[locale]['section_prefix']} {label.removeprefix(section_prefix)}"
    return _SCOPE_LABELS_EN.get(label, label)


def scope_detail(
    locale: UiLocale,
    prepared: dict,
    *,
    active_file: str = "main.tex",
    main_file: str = "main.tex",
) -> tuple[str, str]:
    section = str(prepared.get("section") or "").strip()
    scope_label = str(prepared.get("scope_label") or "").strip()
    if scope_label:
        return section, localize_scope_label(locale, scope_label)

    section_key = section.lower()
    meta = metadata_label(locale, section_key)
    if meta:
        return section, meta

    text = str(prepared.get("original_text") or "")
    word_count = len(text.split())
    apply_mode = prepared.get("apply_mode", "document")
    s = _STATE[locale]
    wc = f"{word_count:,}".replace(",", ".")
    if section:
        return section, f"{s['section_prefix']} {section} · ~{wc} {s['words_word']}"
    if apply_mode == "document":
        fname = active_file if active_file != main_file else main_file
        label = s["full_main"] if fname == main_file else fname
        return "", f"{label} · ~{wc} {s['words_word']}"
    return "", f"{s['selected_span']} · ~{wc} {s['words_word']}"


def parse_detail(locale: UiLocale, sections: int, citations: int, chars: int) -> str:
    s = _STATE[locale]
    wc = f"{chars:,}".replace(",", ".")
    return f"{sections} {s['parts_word']} · {citations} {s['citations_word']} · {wc} {s['chars_word']}"
