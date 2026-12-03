"""Deterministic reference formatting: BibTeX → IEEE / APA 7 / Vancouver."""

from __future__ import annotations

import pytest

from src.services.citations.formatter import (
    format_references,
    initials,
    latex_to_text,
    parse_name,
    parse_names,
    thebibliography_block,
)
from src.services.parser.latex import parse_bib_records

BIB = r"""
@article{vaswani2017,
  author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and
            Gomez, Aidan N. and Kaiser, {\L}ukasz and Polosukhin, Illia},
  title = {Attention Is All You Need},
  journal = {Advances in Neural Information Processing Systems},
  volume = {30}, number = {1}, pages = {5998--6008}, year = {2017}, month = dec,
  doi = {https://doi.org/10.5555/3295222.3295349}
}
@inproceedings{he2016,
  author = {Kaiming He and Xiangyu Zhang and Shaoqing Ren and Jian Sun},
  title = {Deep Residual Learning for Image Recognition},
  booktitle = {Proc. IEEE Conf. Computer Vision and Pattern Recognition},
  pages = {770--778}, year = {2016}
}
@book{knuth1984, author = {Donald E. Knuth}, title = {The {\TeX}book}, publisher = {Addison-Wesley},
  address = {Reading, MA}, year = {1984}, edition = {2}}
@misc{who2021, author = {{World Health Organization}}, title = {Global report on {COVID-19}}, year = {2021},
  url = {https://who.int/report}}
@phdthesis{beethoven2001, author = {Ludwig van Beethoven and Jean-Paul Sartre}, title = {On \& Off},
  school = {MIT}, year = {2001}}
@article{uncited, author = {Zed, Alpha}, title = {Never Cited}, journal = {J. Unused}, year = {2020}}
"""
ORDER = ["he2016", "vaswani2017", "knuth1984", "who2021", "beethoven2001"]


@pytest.fixture
def records():
    return parse_bib_records(BIB)


def _by_key(refs):
    return {ref.key: ref for ref in refs}


def test_parse_bib_records_keeps_every_field(records):
    vaswani = next(r for r in records if r["key"] == "vaswani2017")
    assert vaswani["type"] == "article"
    assert vaswani["fields"]["volume"] == "30"
    assert vaswani["fields"]["pages"] == "5998--6008"


def test_name_forms():
    assert parse_name("Vaswani, Ashish").family == "Vaswani"
    beethoven = parse_name("Ludwig van Beethoven")
    assert (beethoven.given, beethoven.family) == ("Ludwig", "van Beethoven")
    jr = parse_name("King, Jr, Martin Luther")
    assert (jr.family, jr.suffix, jr.given) == ("King", "Jr", "Martin Luther")
    corp = parse_name("{World Health Organization}")
    assert corp.corporate and corp.family == "World Health Organization"
    assert parse_names("A. Smith and others")[-1].others
    # " and " inside braces is part of a corporate name, not a separator.
    assert len(parse_names("{Barnes and Noble} and Doe, John")) == 2


def test_initials():
    assert initials("Jean-Paul Marie") == "J.-P. M."
    assert initials("Jean-Paul Marie", dots=False) == "JPM"
    assert initials("Aidan N.") == "A. N."


def test_latex_to_text_decodes_accents_logos_and_dashes():
    assert latex_to_text(r"Kaiser, {\L}ukasz") == "Kaiser, Łukasz"
    assert latex_to_text(r"The {\TeX}book") == "The TeXbook"
    assert latex_to_text("12--20") == "12–20"


def test_ieee(records):
    refs = format_references(records, "ieee", ORDER)
    assert [r.label for r in refs] == ["[1]", "[2]", "[3]", "[4]", "[5]"]
    by = _by_key(refs)
    assert by["he2016"].text == (
        "K. He, X. Zhang, S. Ren, and J. Sun, “Deep Residual Learning for Image Recognition,” in "
        "Proc. IEEE Conf. Computer Vision and Pattern Recognition, 2016, pp. 770–778."
    )
    # More than six authors collapse to "et al."; the doi.org prefix is stripped.
    assert by["vaswani2017"].text == (
        "A. Vaswani et al., “Attention Is All You Need,” Advances in Neural Information Processing Systems, "
        "vol. 30, no. 1, pp. 5998–6008, Dec. 2017. doi: 10.5555/3295222.3295349."
    )
    assert by["knuth1984"].text == "D. E. Knuth, The TeXbook, 2nd ed. Reading, MA: Addison-Wesley, 1984."
    assert by["beethoven2001"].text == "L. van Beethoven and J.-P. Sartre, “On & Off,” Ph.D. dissertation, MIT, 2001."
    assert "uncited" not in by


def test_apa_sorts_alphabetically_and_formats(records):
    refs = format_references(records, "apa", ORDER)
    assert [r.key for r in refs] == ["he2016", "knuth1984", "beethoven2001", "vaswani2017", "who2021"]
    assert all(r.label == "" for r in refs)
    by = _by_key(refs)
    assert by["vaswani2017"].text.startswith(
        "Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, Ł., & Polosukhin, I. (2017)."
    )
    assert by["vaswani2017"].text.endswith(
        "Advances in Neural Information Processing Systems, 30(1), 5998–6008. https://doi.org/10.5555/3295222.3295349"
    )
    assert by["knuth1984"].text == "Knuth, D. E. (1984). The TeXbook (2nd ed.). Addison-Wesley."
    assert (
        by["beethoven2001"].text == "van Beethoven, L., & Sartre, J.-P. (2001). On & Off [Doctoral dissertation, MIT]."
    )
    assert by["who2021"].text == "World Health Organization. (2021). Global report on COVID-19. https://who.int/report"
    # Journal and volume are italic in APA.
    italic = [p["text"] for p in by["vaswani2017"].parts if p["italic"]]
    assert "Advances in Neural Information Processing Systems" in italic[0]


def test_vancouver(records):
    refs = format_references(records, "vancouver", ORDER)
    by = _by_key(refs)
    assert by["vaswani2017"].label == "2."
    assert by["vaswani2017"].text == (
        "Vaswani A, Shazeer N, Parmar N, Uszkoreit J, Jones L, Gomez AN, et al. Attention Is All You Need. "
        "Advances in Neural Information Processing Systems. 2017;30(1):5998–6008. doi:10.5555/3295222.3295349"
    )
    assert by["who2021"].text == (
        "World Health Organization. Global report on COVID-19 [Internet]. 2021. Available from: https://who.int/report"
    )
    assert by["beethoven2001"].text == "van Beethoven L, Sartre JP. On & Off [dissertation]. MIT; 2001."


def test_include_uncited_appends_after_cited(records):
    refs = format_references(records, "ieee", ["he2016"], include_uncited=True)
    assert refs[0].key == "he2016" and refs[0].cited
    assert {r.key for r in refs[1:]} == {"vaswani2017", "knuth1984", "who2021", "beethoven2001", "uncited"}
    assert not any(r.cited for r in refs[1:])


def test_missing_fields_are_reported_never_invented():
    recs = parse_bib_records("@article{bare, title={Only a Title}}")
    (ref,) = format_references(recs, "ieee", ["bare"])
    assert set(ref.warnings) == {"author", "year", "journal"}
    assert ref.text == "“Only a Title,”."
    assert "vol." not in ref.text and "20" not in ref.text


def test_latex_output_escapes_and_italicises(records):
    refs = format_references(records, "ieee", ["he2016", "beethoven2001"])
    block = thebibliography_block(refs)
    assert block.startswith(r"\begin{thebibliography}{9}")
    assert r"\bibitem{he2016} K. He" in block
    assert r"\emph{Proc. IEEE Conf. Computer Vision and Pattern Recognition}" in block
    assert "pp. 770--778" in block
    assert r"On \& Off" in block
    assert block.endswith(r"\end{thebibliography}")


def test_no_references_gives_empty_block():
    assert thebibliography_block([]) == ""


@pytest.mark.parametrize("style", ["ieee", "apa", "vancouver"])
def test_malformed_doi_is_not_printed_and_is_reported(style):
    recs = parse_bib_records(
        "@article{x, author={Doe, Jane}, title={T}, journal={J}, year={2020}, doi={see publisher site}}"
    )
    (ref,) = format_references(recs, style, ["x"])
    assert "publisher site" not in ref.text and "doi.org" not in ref.text
    assert "doi" in ref.warnings


def test_long_whitespace_fields_render_quickly():
    import time

    recs = parse_bib_records("@misc{w, title={" + "T" + " " * 20_000 + "}}")
    start = time.perf_counter()
    format_references(recs, "ieee", ["w"])
    assert time.perf_counter() - start < 1.0


@pytest.mark.parametrize(
    "title, expected",
    [
        ("Deep Residual Learning for Image Recognition", "Deep residual learning for image recognition"),
        (
            "BERT: Pre-Training of Deep Bidirectional Transformers",
            "BERT: Pre-training of deep bidirectional transformers",
        ),
        (
            "Rainfall Prediction in {Vietnam} Using LSTM Networks",
            "Rainfall prediction in {Vietnam} using LSTM networks",
        ),
        ("A Study of $O(n^2)$ Algorithms? Yes Indeed", "A study of $O(n^2)$ algorithms? Yes indeed"),
        ("iPhone Usage and COVID-19 Data", "iPhone usage and COVID-19 data"),
        ("What Do I Know About McCarthy's Theory", "What do I know about McCarthy's theory"),
        ("State-of-the-Art Results in X-Ray Imaging", "State-of-the-art results in x-ray imaging"),
        ("deep {L}earning with \\emph{Small} Data", "Deep {L}earning with \\emph{Small} data"),
    ],
)
def test_sentence_case_keeps_protected_words(title, expected):
    from src.services.citations.formatter import sentence_case_latex

    assert sentence_case_latex(title) == expected


def test_sentence_case_applies_to_apa_and_vancouver_only():
    from src.services.citations.formatter import format_references

    records = parse_bib_records(
        "@article{a, author={Doe, Jane}, title={Deep Learning in {Vietnam}}, journal={Journal of AI}, year={2020}}"
    )
    apa = format_references(records, "apa", ["a"], sentence_case=True)[0].text
    assert "Deep learning in Vietnam." in apa and "Journal of AI" in apa  # journal names keep their case
    assert "Deep Learning in Vietnam" in format_references(records, "apa", ["a"])[0].text  # off by default
    assert "Deep learning in Vietnam." in format_references(records, "vancouver", ["a"], sentence_case=True)[0].text
    assert "Deep Learning in Vietnam" in format_references(records, "ieee", ["a"], sentence_case=True)[0].text
