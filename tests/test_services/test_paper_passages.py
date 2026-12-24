"""The passages of a paper that the chat model is shown for a question."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from src.services.paper_passages import MAX_PASSAGE_CHARS, cut_passages, find_passages, outline, quote
from src.services.paper_terms import SAME_MEANING

EVAL = Path(__file__).parents[2] / "eval" / "datasets" / "paper_passages"

PAPER = r"""\documentclass{article}
\title{Frogs at Night}
\begin{document}
\maketitle
\begin{abstract}
We listened to frogs.
\end{abstract}
\section{Methods}\label{sec:methods}
Two ponds were recorded with one microphone. % the cheap one
% A comment does not end the paragraph.
Each recording lasted an hour.

\subsection{Participants}
\label{sec:people}

We recruited 24 volunteers from a local club, and each of them scored the calls by ear without knowing
which pond they came from. Nobody left the study before its end, and all of them were paid.

\begin{table}
\caption{Calls per hour}

\begin{tabular}{lr}
North & 41 \\
\end{tabular}
\end{table}
\section{Limitations}
\input{more}
\end{document}
Notes to self, after the end.
"""


def test_a_paper_is_cut_into_paragraphs_and_tables_with_their_place():
    passages = cut_passages({"main.tex": PAPER, "more.tex": "\\section{Future work}\nMore ponds."})

    assert [(p.file, p.line, p.section) for p in passages] == [
        ("main.tex", 6, "Abstract"),
        ("main.tex", 9, "Methods"),
        ("main.tex", 16, "Methods / Participants"),
        ("main.tex", 19, "Methods / Participants"),
        ("more.tex", 2, "Future work"),
    ]
    assert passages[1].text == ("Two ponds were recorded with one microphone.\nEach recording lasted an hour.")
    assert "North & 41" in passages[3].text, "a blank line inside a table does not end it"


def test_a_quote_is_plain_text_and_the_caption_of_a_table():
    text = r"Frogs call at \emph{night}~\cite{doe2020}, and $p < 0.01$. " + "They are loud. " * 20
    [paragraph] = cut_passages({"main.tex": text})
    assert quote(paragraph).startswith("Frogs call at night, and $p < 0.01$. They are loud.")
    assert quote(paragraph).endswith("…") and len(quote(paragraph)) <= 160

    table = cut_passages({"main.tex": PAPER})[3]
    assert quote(table) == "Calls per hour"


def test_the_outline_also_names_sections_that_are_still_empty():
    assert outline({"main.tex": PAPER}, max_chars=600) == "Methods; Participants; Limitations"
    assert outline({"main.tex": PAPER}, max_chars=22) == "Methods; Limitations"
    assert outline({"main.tex": "No headings"}, max_chars=600) == ""


def test_text_on_the_line_of_the_document_environment_counts():
    assert [p.text for p in cut_passages({"main.tex": r"\begin{document}One line.\end{document}"})] == ["One line."]


def test_a_very_long_paragraph_is_cut_between_sentences():
    sentence = "The pond was quiet that night and nothing moved. "
    passages = cut_passages({"main.tex": "First.\n\n" + sentence * 100})

    assert len(passages) > 3
    assert all(len(p.text) <= MAX_PASSAGE_CHARS + len("First.\n") and p.text.endswith(".") for p in passages)
    assert {p.line for p in passages[1:]} == {3}


@pytest.mark.parametrize(
    ("question", "section"),
    [
        ("How many people took part?", "Methods / Participants"),
        ("Có bao nhiêu người tham gia?", "Methods / Participants"),
        ("co bao nhieu nguoi tham gia", "Methods / Participants"),
        ("who were the partcipants?", "Methods / Participants"),
        ("Bài này nói về gì?", "Abstract"),
        ("Dữ liệu được ghi lại bằng gì?", "Methods"),
    ],
)
def test_a_question_finds_its_passage_in_either_language(question, section):
    passages = cut_passages({"main.tex": PAPER})
    best = find_passages(question, passages, max_chars=250)
    assert section in [p.section for p in best]


def test_a_follow_up_is_read_with_the_question_before_it():
    passages = cut_passages({"main.tex": PAPER})
    assert find_passages("and why?", passages, max_chars=250) == []
    found = find_passages("and why?", passages, max_chars=250, earlier="Who were the volunteers?")
    assert "Methods / Participants" in [p.section for p in found]


def test_passages_stay_within_the_limit_and_in_reading_order():
    passages = cut_passages({"main.tex": PAPER})
    found = find_passages("ponds, volunteers and calls", passages, max_chars=400)
    assert sum(len(p.text) for p in found) <= 400
    assert found == sorted(found, key=passages.index)


def test_no_phrase_is_given_twice_on_a_line_of_the_word_list():
    for line in SAME_MEANING.strip().splitlines():
        phrases = [phrase.strip() for phrase in line.split("|")]
        assert len(phrases) == len(set(phrases)) > 1 and all(phrases), line


def test_most_questions_find_the_passage_that_answers_them():
    """96 questions, half in the other language than the paper. Two papers were not looked at while tuning."""

    def flat(text: str) -> str:
        return " ".join(text.split())

    papers = {
        folder.name: cut_passages({str(p.relative_to(folder)): p.read_text("utf-8") for p in folder.rglob("*.tex")})
        for folder in (EVAL / "papers").iterdir()
    }
    asked = [q for q in json.loads((EVAL / "questions.json").read_text("utf-8")) if q["answers"]]
    missed = []
    for q in asked:
        found = find_passages(q["question"], papers[q["paper"]], max_chars=6000)
        shown = flat("\n".join(p.text for p in found))
        if not any(flat(answer["text"]) in shown for answer in q["answers"]):
            missed.append(q["id"])
    assert len(missed) <= len(asked) * 0.05, missed


@pytest.mark.parametrize(
    "text",
    [
        "\\section{" * 20_000,
        "\\section[" * 30_000,
        "\\section{" + "{a}" * 60_000,
        "\\label{" * 40_000,
        "\\input{" * 40_000,
        "a" * 300_000,
        "ấ" * 150_000,
        " " * 300_000 + "x",
        "1." * 100_000,
        "%" * 200_000,
    ],
)
def test_hostile_text_is_read_quickly(text):
    start = time.perf_counter()
    passages = cut_passages({"main.tex": text})
    outline({"main.tex": text}, max_chars=600)
    find_passages("why was this model chosen? " + text[:2000], passages, max_chars=6000)
    assert time.perf_counter() - start < 2
